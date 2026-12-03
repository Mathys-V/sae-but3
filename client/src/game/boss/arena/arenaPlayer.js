import {
  actionUsesMouse,
  getActionKaplayKeys,
  useKeybindingsStore,
} from "../../../store/keybindingsStore.js";
import { ARENA_H, ARENA_W, CEILING_Y, FLOOR_Y, LEFT_WALL, RIGHT_WALL } from "./bossArenaConfig.js";
import { spawnFloatingText, spawnImpactRing, triggerArenaShake } from "./arenaEffects.js";
import { playBossSfx } from "../bossAudio.js";

function buildBossKeyCache(bindings) {
  return {
    moveLeft: getActionKaplayKeys(bindings, "general", "moveLeft"),
    moveRight: getActionKaplayKeys(bindings, "general", "moveRight"),
    moveUp: getActionKaplayKeys(bindings, "general", "moveUp"),
    moveDown: getActionKaplayKeys(bindings, "general", "moveDown"),
    shoot: getActionKaplayKeys(bindings, "boss", "shoot"),
    jump: getActionKaplayKeys(bindings, "boss", "jump"),
    dash: getActionKaplayKeys(bindings, "boss", "dash"),
    special: getActionKaplayKeys(bindings, "boss", "special"),
    shootMouseLeft: actionUsesMouse(bindings, "boss", "shoot", "MouseLeft"),
    shootMouseRight: actionUsesMouse(bindings, "boss", "shoot", "MouseRight"),
    dashMouseRight: actionUsesMouse(bindings, "boss", "dash", "MouseRight"),
    dashMouseLeft: actionUsesMouse(bindings, "boss", "dash", "MouseLeft"),
  };
}

function isHeld(k, keys) {
  return keys.some((key) => k.isKeyDown(key));
}

function wasPressed(k, keys) {
  return keys.some((key) => k.isKeyPressed(key));
}

function spawnBulletImpactDamage(k, target, damage, isSuper) {
  if (typeof target.hitBeacon === "function") {
    target.hitBeacon(damage);
    return;
  }
  if (typeof target.takeBossDamage === "function") {
    target.takeBossDamage(damage, isSuper);
  }
}

function fireArenaProjectile(k, origin, dirVec, isSuper, onShootNetwork) {
  const speed = isSuper ? 760 : 640;
  const damage = isSuper ? 105 : 10;
  const color = isSuper ? [253, 224, 71] : [103, 232, 249];
  const angleDeg = (Math.atan2(dirVec.y, dirVec.x) * 180) / Math.PI;

  playBossSfx(isSuper ? "special" : "hit", isSuper ? 0.8 : 0.45);
  onShootNetwork?.({ x: origin.x, y: origin.y, dx: dirVec.x, dy: dirVec.y, isSuper });

  const bullet = k.add([
    k.sprite(isSuper ? "proj-super-ects" : "proj-player-bolt"),
    k.pos(origin.x, origin.y),
    k.anchor("center"),
    k.rotate(angleDeg),
    k.scale(isSuper ? 1.35 : 1.25),
    k.area({
      shape: new k.Rect(k.vec2(0, 0), isSuper ? 22 : 16, isSuper ? 14 : 10),
    }),
    k.z(62),
    "player-projectile",
  ]);

  let alive = true;
  const destroyBullet = () => {
    alive = false;
    if (bullet.exists()) k.destroy(bullet);
  };

  bullet.onUpdate(() => {
    if (!alive) return;
    bullet.pos.x += dirVec.x * speed * k.dt();
    bullet.pos.y += dirVec.y * speed * k.dt();
    if (
      bullet.pos.x < 0 ||
      bullet.pos.x > ARENA_W ||
      bullet.pos.y < 0 ||
      bullet.pos.y > ARENA_H
    ) {
      destroyBullet();
    }
  });

  bullet.onCollide("boss-parry-orb", (orb) => {
    if (!alive || orb.parried) return;
    if (typeof orb.reflectToBoss === "function") {
      orb.reflectToBoss();
    }
    if (!isSuper) destroyBullet();
  });

  bullet.onCollide("boss-drone", (drone) => {
    if (!alive) return;
    spawnImpactRing(k, bullet.pos, color);
    drone.hitDrone?.(damage);
    if (!isSuper) destroyBullet();
  });

  bullet.onCollide("phase3-beacon", (beacon) => {
    if (!alive) return;
    spawnImpactRing(k, bullet.pos, color);
    spawnBulletImpactDamage(k, beacon, damage, isSuper);
    if (!isSuper) destroyBullet();
  });

  bullet.onCollide("doyen-boss", (boss) => {
    if (!alive) return;
    spawnImpactRing(k, bullet.pos, color);
    spawnBulletImpactDamage(k, boss, damage, isSuper);
    if (!isSuper) destroyBullet();
  });
}

function updateDownedVisual(player, state) {
  player.opacity = 0.5;
  player.color = state.k.rgb(248, 113, 113);
}

/**
 * Instancie l'étudiant jouable dans l'arène 2D (Phase 3 nage + Phase 4 plateforme),
 * compatible Clavier+Souris ET 100 % Clavier via keybindingsStore.
 */
export function setupArenaPlayer(k, state, callbacks) {
  const player = k.add([
    k.sprite("diver-idle"),
    k.pos(ARENA_W * 0.25, FLOOR_Y - 36),
    k.scale(2.15),
    k.anchor("center"),
    k.color(255, 255, 255),
    k.opacity(1),
    k.area({ shape: new k.Rect(k.vec2(0, 0), 14, 15) }),
    k.body(),
    k.z(50),
    "arena-player",
  ]);
  player.play("idle");

  let keys = buildBossKeyCache(useKeybindingsStore.getState().bindings);
  const unsubKeys = useKeybindingsStore.subscribe((storeState) => {
    keys = buildBossKeyCache(storeState.bindings);
  });

  let mouseCanvasPos = null;
  const updateMousePos = (e) => {
    const rect = k.canvas?.getBoundingClientRect?.();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    mouseCanvasPos = k.vec2(
      ((e.clientX - rect.left) / rect.width) * ARENA_W,
      ((e.clientY - rect.top) / rect.height) * ARENA_H,
    );
  };
  k.canvas?.addEventListener("pointermove", updateMousePos, { passive: true });
  k.canvas?.addEventListener("pointerdown", updateMousePos, { passive: true });

  player.onDestroy(() => {
    unsubKeys();
    k.canvas?.removeEventListener("pointermove", updateMousePos);
    k.canvas?.removeEventListener("pointerdown", updateMousePos);
  });

  player._dropThroughTimer = 0;

  const pState = {
    mode: "swim", // "swim" | "platform"
    spriteMode: "idle",
    facingX: 1,
    jumpsLeft: 2,
    dashTimer: 0,
    dashCooldown: 0,
    dashDir: k.vec2(1, 0),
    invulnTimer: 0,
    shootCooldown: 0,
    downed: false,
    k,
  };

  player.setPhysicsMode = (mode) => {
    pState.mode = mode;
    if (mode === "swim") {
      player.gravityScale = 0;
      pState.spriteMode = "idle";
      player.use(k.sprite("diver-idle"));
      player.play("idle");
      return;
    }
    player.gravityScale = 1;
    pState.jumpsLeft = 2;
    pState.spriteMode = "walk";
    player.use(k.sprite("diver-walk"));
    player.play("walk");
  };

  player.setDownedState = (isDowned) => {
    pState.downed = isDowned;
    if (isDowned) {
      updateDownedVisual(player, pState);
    } else {
      player.opacity = 1;
      player.color = k.rgb(255, 255, 255);
      pState.invulnTimer = 1.6;
    }
  };

  player.takeDamage = (amount) => {
    if (pState.invulnTimer > 0 || pState.dashTimer > 0 || pState.downed) return;
    pState.invulnTimer = 0.95;
    playBossSfx("hurt", 0.72);
    triggerArenaShake(k, 5);
    spawnFloatingText(k, player.pos.add(0, -26), `-${amount} PV`, [248, 113, 113], 15);
    callbacks.onPlayerHurt(amount);
  };

  player.onCollide("boss-hazard", (haz) => {
    player.takeDamage(haz.damage || 18);
  });

  player.onCollide("boss-parry-orb", (orb) => {
    if (!orb.parried) {
      player.takeDamage(orb.damage || 15);
      if (orb.exists()) k.destroy(orb);
    }
  });

  player.onCollide("ects-pickup", (coin) => {
    if (!coin.exists()) return;
    k.destroy(coin);
    playBossSfx("correct", 0.6);
    state.ects = Math.min(3, (state.ects || 0) + 1);
    spawnFloatingText(k, player.pos.add(0, -30), "+1 ECTS ★", [253, 224, 71], 15);
    callbacks.syncHud();
  });

  player.onCollide("coffee-pickup", (cup) => {
    if (!cup.exists()) return;
    k.destroy(cup);
    playBossSfx("correct", 0.65);
    state.playerHp = Math.min(state.playerMaxHp, state.playerHp + 22);
    spawnFloatingText(k, player.pos.add(0, -30), "+22 PV CAFÉ ☕", [110, 231, 183], 15);
    callbacks.syncHud();
  });

  const resolveAimDirection = () => {
    const usesMouse =
      (keys.shootMouseLeft || keys.shootMouseRight) && mouseCanvasPos !== null;
    if (usesMouse) {
      const diff = mouseCanvasPos.sub(player.pos);
      if (diff.len() > 8) {
        return diff.unit();
      }
    }
    let dx = 0;
    let dy = 0;
    if (isHeld(k, keys.moveLeft)) dx -= 1;
    if (isHeld(k, keys.moveRight)) dx += 1;
    if (isHeld(k, keys.moveUp)) dy -= 1;
    if (isHeld(k, keys.moveDown)) dy += 1;
    if (dx === 0 && dy === 0) return k.vec2(pState.facingX, 0);
    return k.vec2(dx, dy).unit();
  };

  const tryStartDash = (inputX, inputY) => {
    if (pState.dashCooldown > 0 || pState.dashTimer > 0) return;
    const keyDash = wasPressed(k, keys.dash);
    const mouseDash =
      (keys.dashMouseRight && k.isMousePressed("right")) ||
      (keys.dashMouseLeft && k.isMousePressed("left"));
    if (!keyDash && !mouseDash) return;
    pState.dashTimer = 0.2;
    pState.dashCooldown = 1.6;
    pState.invulnTimer = Math.max(pState.invulnTimer, 0.28);
    const hasDir = inputX !== 0 || inputY !== 0;
    const dashY = pState.mode === "swim" ? inputY : 0;
    pState.dashDir = hasDir
      ? k.vec2(inputX, dashY).unit()
      : k.vec2(pState.facingX, 0);
    playBossSfx("dash", 0.55);
    spawnImpactRing(k, player.pos, [165, 243, 252]);
  };

  const handleCombatInputs = () => {
    if (pState.shootCooldown <= 0) {
      const mouseFire =
        (keys.shootMouseLeft && k.isMouseDown("left")) ||
        (keys.shootMouseRight && k.isMouseDown("right"));
      const keyFire = isHeld(k, keys.shoot);
      if (mouseFire || keyFire) {
        const aimDir = resolveAimDirection();
        pState.facingX = aimDir.x < 0 ? -1 : 1;
        player.flipX = pState.facingX < 0;
        fireArenaProjectile(k, player.pos.add(aimDir.scale(20)), aimDir, false, callbacks.onShootNetwork);
        pState.shootCooldown = 0.42;
      }
    }

    if (state.ects >= 3 && wasPressed(k, keys.special)) {
      const aimDir = resolveAimDirection();
      state.ects = 0;
      fireArenaProjectile(k, player.pos.add(aimDir.scale(22)), aimDir, true, callbacks.onShootNetwork);
      spawnFloatingText(k, player.pos.add(0, -34), "SOUTENANCE PARFAITE !", [253, 224, 71], 18);
      callbacks.syncHud();
    }
  };

  const updateSwimMotion = (dt, dx, dy) => {
    const isMoving = dx !== 0 || dy !== 0 || pState.dashTimer > 0;
    const nextSpriteMode = isMoving ? "swim" : "idle";
    if (pState.spriteMode !== nextSpriteMode) {
      pState.spriteMode = nextSpriteMode;
      player.use(k.sprite(isMoving ? "diver-swim" : "diver-idle"));
      player.play(nextSpriteMode);
    }

    if (pState.dashTimer > 0) {
      player.pos.x += pState.dashDir.x * 640 * dt;
      player.pos.y += pState.dashDir.y * 640 * dt;
    } else {
      const vec = dx !== 0 || dy !== 0 ? k.vec2(dx, dy).unit().scale(295 * dt) : k.vec2(0, 0);
      player.pos.x += vec.x;
      player.pos.y += vec.y;
    }
    if (player.vel) {
      player.vel.x = 0;
      player.vel.y = 0;
    }
  };

  const updatePlatformMotion = (dt, dx) => {
    if (player.isGrounded()) {
      pState.jumpsLeft = 2;
    }

    if (pState.dashTimer > 0) {
      player.pos.x += pState.dashDir.x * 690 * dt;
      if (player.vel) player.vel.y = 0;
    } else {
      player.pos.x += dx * 320 * dt;
    }

    const jumpTriggered = wasPressed(k, keys.jump) || wasPressed(k, keys.moveUp);
    if (jumpTriggered && pState.jumpsLeft > 0) {
      player.jump(710);
      pState.jumpsLeft -= 1;
      playBossSfx("click", 0.55);
      spawnImpactRing(k, player.pos.add(0, 14), [226, 232, 240]);
    }

    if (isHeld(k, keys.moveDown) && player.isGrounded() && player.pos.y < FLOOR_Y - 40) {
      player._dropThroughTimer = 0.25;
    }
    if ((player._dropThroughTimer || 0) > 0) {
      player._dropThroughTimer = Math.max(0, player._dropThroughTimer - dt);
    }
  };

  const updateTimersAndBlink = (dt) => {
    pState.dashTimer = Math.max(0, pState.dashTimer - dt);
    pState.dashCooldown = Math.max(0, pState.dashCooldown - dt);
    pState.invulnTimer = Math.max(0, pState.invulnTimer - dt);
    pState.shootCooldown = Math.max(0, pState.shootCooldown - dt);
    if (pState.invulnTimer > 0) {
      player.opacity = Math.floor(k.time() * 16) % 2 === 0 ? 0.45 : 1;
    } else {
      player.opacity = 1;
    }
  };

  const readMovementAxes = () => {
    let dx = 0;
    let dy = 0;
    if (isHeld(k, keys.moveLeft)) dx -= 1;
    if (isHeld(k, keys.moveRight)) dx += 1;
    if (isHeld(k, keys.moveUp)) dy -= 1;
    if (isHeld(k, keys.moveDown)) dy += 1;
    return { dx, dy };
  };

  const applyMotionAndBounds = (dt, dx, dy) => {
    if (pState.mode === "swim") {
      updateSwimMotion(dt, dx, dy);
      player.pos.y = k.clamp(player.pos.y, CEILING_Y + 20, FLOOR_Y - 18);
    } else {
      updatePlatformMotion(dt, dx);
      if (player.pos.y < CEILING_Y + 20) player.pos.y = CEILING_Y + 20;
      if (player.pos.y > FLOOR_Y + 12) player.pos.y = FLOOR_Y - 16;
    }
    player.pos.x = k.clamp(player.pos.x, LEFT_WALL + 14, RIGHT_WALL - 14);
  };

  player.onUpdate(() => {
    if (state.paused || pState.downed) {
      if (player.vel && state.paused) {
        player.vel.x = 0;
        player.vel.y = 0;
      }
      return;
    }

    const dt = k.dt();
    updateTimersAndBlink(dt);

    const { dx, dy } = readMovementAxes();
    if (dx !== 0) {
      pState.facingX = dx < 0 ? -1 : 1;
      player.flipX = pState.facingX < 0;
    }

    tryStartDash(dx, dy);
    applyMotionAndBounds(dt, dx, dy);
    handleCombatInputs();
  });

  return player;
}
