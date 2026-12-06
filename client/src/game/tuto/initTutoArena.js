import kaplay from "kaplay";
import {
  actionUsesMouse,
  getActionKaplayKeys,
  useKeybindingsStore,
} from "../../store/keybindingsStore.js";
import { playBossSfx } from "../boss/bossAudio.js";
import { spawnFloatingText, spawnImpactRing } from "../boss/arena/arenaEffects.js";

const ARENA_W = 800;
const ARENA_H = 600;
const FLOOR_Y = 532;
const LEFT_WALL = 32;
const RIGHT_WALL = ARENA_W - 32;

const TUTO_PLATFORMS = [
  { x: 76, y: 448, w: 196, h: 18 },
  { x: 302, y: 368, w: 196, h: 18 },
  { x: 528, y: 448, w: 196, h: 18 },
];

const DOYEN_FRAME_BY_STAGE = {
  dialogue_intro: 0,
  phase_move: 0,
  dialogue_combat: 1,
  phase_combat: 1,
  dialogue_audit: 2,
  phase_audit: 2,
  dialogue_outro: 3,
  phase_portal: 3,
  completed: 3,
};

const PLAYER_ANIM_SPRITE = {
  idle: "tuto-idle",
  run: "tuto-run",
  jump: "tuto-jump",
  attack: "tuto-attack",
};

function loadTutoAssets(k) {
  k.loadFont("Silkscreen", "/assets/plongee/fonts/Silkscreen-Regular.ttf");

  k.loadSprite("bg-salle-tuto", "/assets/tuto/bg_salle_tuto.png");
  k.loadSprite("platform-desk", "/assets/boss/platform_desk.png");
  k.loadSprite("ects-coin", "/assets/boss/ects_coin.png");
  k.loadSprite("proj-player-bolt", "/assets/boss/proj_player_bolt.png");
  k.loadSprite("tuto-target-bug", "/assets/tuto/tuto_target_bug.png");

  k.loadSprite("doyen-tuto", "/assets/tuto/doyen_404_tuto_sheet.png", {
    sliceX: 4,
    sliceY: 1,
  });

  k.loadSprite("tuto-idle", "/assets/tuto/player/woodcutter_idle.png", {
    sliceX: 4,
    sliceY: 1,
    anims: { idle: { from: 0, to: 3, loop: true, speed: 6 } },
  });
  k.loadSprite("tuto-run", "/assets/tuto/player/woodcutter_run.png", {
    sliceX: 6,
    sliceY: 1,
    anims: { run: { from: 0, to: 5, loop: true, speed: 10 } },
  });
  k.loadSprite("tuto-jump", "/assets/tuto/player/woodcutter_jump.png", {
    sliceX: 6,
    sliceY: 1,
    anims: { jump: { from: 0, to: 5, loop: false, speed: 10 } },
  });
  k.loadSprite("tuto-attack", "/assets/tuto/player/woodcutter_attack.png", {
    sliceX: 6,
    sliceY: 1,
    anims: { attack: { from: 0, to: 5, loop: false, speed: 16 } },
  });

  k.loadSprite("tuto-portal-gold", "/assets/tuto/tuto_portal_gold.png", {
    sliceX: 4,
    sliceY: 1,
    anims: { spin: { from: 0, to: 3, loop: true, speed: 8 } },
  });
}

function isHeld(k, keys) {
  return keys.some((key) => k.isKeyDown(key));
}

function wasPressed(k, keys) {
  return keys.some((key) => k.isKeyPressed(key));
}

function buildTutoKeysCache(bindings) {
  const jumpKeys = [
    ...getActionKaplayKeys(bindings, "boss", "jump"),
    ...getActionKaplayKeys(bindings, "general", "moveUp"),
  ];
  const shootKeys = [
    ...getActionKaplayKeys(bindings, "boss", "shoot"),
    ...getActionKaplayKeys(bindings, "plongee", "attack"),
  ];

  return {
    moveLeft: getActionKaplayKeys(bindings, "general", "moveLeft"),
    moveRight: getActionKaplayKeys(bindings, "general", "moveRight"),
    moveDown: getActionKaplayKeys(bindings, "general", "moveDown"),
    jump: [...new Set(jumpKeys)],
    shoot: [...new Set(shootKeys)],
    shootMouseLeft: actionUsesMouse(bindings, "boss", "shoot", "MouseLeft"),
  };
}

function buildRoomGeometry(k, state) {
  k.add([k.sprite("bg-salle-tuto"), k.pos(0, 0), k.z(0)]);

  k.add([
    k.rect(ARENA_W, ARENA_H - FLOOR_Y),
    k.pos(0, FLOOR_Y),
    k.opacity(0),
    k.area(),
    k.body({ isStatic: true }),
    k.z(10),
    "tuto-floor",
  ]);

  for (const plat of TUTO_PLATFORMS) {
    const platObj = k.add([
      k.sprite("platform-desk"),
      k.pos(plat.x, plat.y),
      k.area({ shape: new k.Rect(k.vec2(0, 0), plat.w, plat.h) }),
      k.body({ isStatic: true }),
      k.z(20),
      "tuto-platform",
    ]);

    platObj.onBeforePhysicsResolve((col) => {
      const target = col.target;
      if (!target) return;
      if (state.stage === "phase_portal" || (target._dropThroughTimer || 0) > 0) {
        col.preventResolution();
        return;
      }
      const velY = target.vel ? target.vel.y : 0;
      const prevFeetY = target.pos.y - velY * k.dt();
      if (velY < -5 || prevFeetY > plat.y + 12) {
        col.preventResolution();
      }
    });
  }
}

function createDoyenGuideActor(k, state) {
  const actor = k.add([
    k.sprite("doyen-tuto", { frame: 0 }),
    k.pos(ARENA_W / 2, 168),
    k.anchor("center"),
    k.scale(1.15),
    k.z(25),
    "tuto-doyen-guide",
  ]);

  actor.onUpdate(() => {
    actor.pos.y = 168 + Math.sin(k.time() * 2.4) * 5;
    const targetFrame = DOYEN_FRAME_BY_STAGE[state.stage] ?? 0;
    if (actor.frame !== targetFrame) {
      actor.frame = targetFrame;
    }
  });

  return actor;
}

function fireTutorialBolt(k, origin, dirVec) {
  playBossSfx("hit", 0.42);
  const angleDeg = (Math.atan2(dirVec.y, dirVec.x) * 180) / Math.PI;
  const bolt = k.add([
    k.sprite("proj-player-bolt"),
    k.pos(origin.x, origin.y),
    k.anchor("center"),
    k.rotate(angleDeg),
    k.scale(1.3),
    k.area({ shape: new k.Rect(k.vec2(0, 0), 18, 12) }),
    k.z(60),
    "tuto-player-bolt",
  ]);

  let alive = true;
  const destroyBolt = () => {
    alive = false;
    if (bolt.exists()) k.destroy(bolt);
  };

  bolt.onUpdate(() => {
    if (!alive) return;
    bolt.pos.x += dirVec.x * 620 * k.dt();
    bolt.pos.y += dirVec.y * 620 * k.dt();
    if (bolt.pos.x < 0 || bolt.pos.x > ARENA_W || bolt.pos.y < 0 || bolt.pos.y > ARENA_H) {
      destroyBolt();
    }
  });

  bolt.onCollide("tuto-target-bug", (target) => {
    if (!alive || typeof target.hitDummy !== "function") return;
    destroyBolt();
    target.hitDummy();
  });
}

function setupTutoPlayer(k, state) {
  let keys = buildTutoKeysCache(useKeybindingsStore.getState().bindings);
  const unsubscribe = useKeybindingsStore.subscribe((next) => {
    keys = buildTutoKeysCache(next.bindings);
  });

  let mouseArenaPos = null;
  const updateMousePos = (e) => {
    const rect = k.canvas?.getBoundingClientRect?.();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    mouseArenaPos = k.vec2(
      ((e.clientX - rect.left) / rect.width) * ARENA_W,
      ((e.clientY - rect.top) / rect.height) * ARENA_H,
    );
  };
  k.canvas?.addEventListener("pointermove", updateMousePos, { passive: true });
  k.canvas?.addEventListener("pointerdown", updateMousePos, { passive: true });

  const player = k.add([
    k.sprite("tuto-idle", { anim: "idle" }),
    k.pos(110, FLOOR_Y),
    k.anchor("bot"),
    k.scale(1.35),
    k.area({ shape: new k.Rect(k.vec2(0, 0), 22, 34) }),
    k.body(),
    k.z(50),
    "tuto-player",
  ]);

  player._dropThroughTimer = 0;
  let facingX = 1;
  let currentAnim = "idle";
  let shootCooldown = 0;
  let attackAnimTimer = 0;

  const setAnim = (name) => {
    if (currentAnim === name) return;
    currentAnim = name;
    const spriteKey = PLAYER_ANIM_SPRITE[name] || "tuto-idle";
    player.use(k.sprite(spriteKey));
    player.play(name);
    player.flipX = facingX < 0;
  };

  const computeAimDirection = (useMousePos) => {
    if (!useMousePos || !mouseArenaPos) return k.vec2(facingX, 0);
    const chestPos = player.pos.add(0, -24);
    const diff = mouseArenaPos.sub(chestPos);
    if (diff.len() < 8) return k.vec2(facingX, 0);
    return diff.unit();
  };

  const canShootNow = () =>
    state.stage === "phase_combat" || state.stage === "phase_portal";

  const triggerShoot = (useMousePos) => {
    if (!canShootNow() || shootCooldown > 0) return;
    shootCooldown = 0.28;
    attackAnimTimer = 0.26;
    const dir = computeAimDirection(useMousePos);
    facingX = dir.x < 0 ? -1 : 1;
    player.flipX = facingX < 0;
    const origin = player.pos.add(facingX * 14, -24);
    fireTutorialBolt(k, origin, dir);
  };

  if (k.onMousePress) {
    k.onMousePress("left", () => {
      if (state.controlsLocked || state.paused) return;
      if (keys.shootMouseLeft) triggerShoot(true);
    });
  }

  player.onUpdate(() => {
    const dt = k.dt();
    shootCooldown = Math.max(0, shootCooldown - dt);
    attackAnimTimer = Math.max(0, attackAnimTimer - dt);
    player._dropThroughTimer = Math.max(0, player._dropThroughTimer - dt);

    if (state.controlsLocked || state.paused) {
      if (player.vel) player.vel.x = 0;
      setAnim("idle");
      return;
    }

    let dx = 0;
    if (isHeld(k, keys.moveLeft)) dx -= 1;
    if (isHeld(k, keys.moveRight)) dx += 1;

    if (dx !== 0) {
      facingX = dx < 0 ? -1 : 1;
      player.flipX = facingX < 0;
    }

    player.move(dx * 270, 0);
    if (wasPressed(k, keys.jump) && player.isGrounded()) {
      player.jump(720);
      playBossSfx("click", 0.25);
      spawnImpactRing(k, player.pos, [226, 232, 240], 18);
    }
    if (isHeld(k, keys.moveDown) && player.isGrounded() && player.pos.y < FLOOR_Y - 10) {
      player._dropThroughTimer = 0.28;
    }
    if (isHeld(k, keys.shoot)) {
      triggerShoot(false);
    }

    if (attackAnimTimer > 0) {
      setAnim("attack");
    } else if (!player.isGrounded()) {
      setAnim("jump");
    } else {
      setAnim(dx === 0 ? "idle" : "run");
    }

    player.pos.x = k.clamp(player.pos.x, LEFT_WALL + 14, RIGHT_WALL - 14);
    if (player.pos.y > FLOOR_Y + 24) {
      player.pos.y = FLOOR_Y;
    }
  });

  const cleanup = () => {
    unsubscribe();
    k.canvas?.removeEventListener("pointermove", updateMousePos);
    k.canvas?.removeEventListener("pointerdown", updateMousePos);
  };

  return { player, cleanup };
}

function clearStageProps(k) {
  for (const obj of k.get("tuto-prop")) {
    if (obj.exists()) k.destroy(obj);
  }
  for (const bolt of k.get("tuto-player-bolt")) {
    if (bolt.exists()) k.destroy(bolt);
  }
}

function spawnPhaseMoveStage(k, state, callbacks) {
  const coinSpots = TUTO_PLATFORMS.map((plat) => ({
    x: plat.x + Math.round(plat.w / 2),
    y: plat.y - 28,
  }));
  let collected = 0;
  state.progress = { coins: 0 };
  callbacks.onProgressUpdate?.({ ...state.progress });

  for (const spot of coinSpots) {
    const coin = k.add([
      k.sprite("ects-coin"),
      k.pos(spot.x, spot.y),
      k.anchor("center"),
      k.scale(1.25),
      k.area({ shape: new k.Rect(k.vec2(0, 0), 26, 26) }),
      k.z(45),
      "tuto-prop",
      "tuto-coin",
    ]);

    coin.onUpdate(() => {
      coin.pos.y = spot.y + Math.sin(k.time() * 4 + spot.x) * 4;
    });

    coin.onCollide("tuto-player", () => {
      if (!coin.exists()) return;
      k.destroy(coin);
      collected += 1;
      state.progress = { coins: collected };
      playBossSfx("correct", 0.48);
      spawnImpactRing(k, coin.pos, [253, 224, 71], 24);
      spawnFloatingText(k, coin.pos.add(0, -18), `+1 EVILCOIN (${collected}/3)`, [253, 224, 71], 14);
      callbacks.onProgressUpdate?.({ ...state.progress });

      if (collected >= 3) {
        callbacks.onPhaseComplete?.("phase_move");
      }
    });
  }
}

function spawnTrainingDummy(k, spot, onDestroyed) {
  let hp = 2;
  const dummy = k.add([
    k.sprite("tuto-target-bug"),
    k.pos(spot.x, spot.y),
    k.anchor("center"),
    k.scale(1.15),
    k.area({ shape: new k.Rect(k.vec2(0, 0), 38, 42) }),
    k.z(44),
    "tuto-prop",
    "tuto-target-bug",
  ]);

  dummy.onUpdate(() => {
    dummy.pos.y = spot.y + Math.sin(k.time() * 3.2 + spot.x) * 3;
  });

  dummy.hitDummy = () => {
    hp -= 1;
    playBossSfx("hit", 0.55);
    spawnImpactRing(k, dummy.pos, [167, 139, 250], 22);
    if (hp > 0) {
      dummy.opacity = 0.65;
      spawnFloatingText(k, dummy.pos.add(0, -22), "TOUCHE ! (1/2)", [196, 181, 253], 13);
      return;
    }
    k.destroy(dummy);
    playBossSfx("correct", 0.5);
    spawnImpactRing(k, dummy.pos, [253, 224, 71], 36);
    spawnFloatingText(k, dummy.pos.add(0, -24), "BUG NEUTRALISÉ ★", [253, 224, 71], 14);
    onDestroyed();
  };
}

function spawnPhaseCombatStage(k, state, callbacks) {
  state.progress = { targetsDestroyed: 0 };
  callbacks.onProgressUpdate?.({ ...state.progress });

  const dummySpots = [
    { x: 400, y: 368 - 28 },
    { x: 626, y: 448 - 28 },
  ];
  for (const spot of dummySpots) {
    spawnTrainingDummy(k, spot, () => {
      state.progress.targetsDestroyed += 1;
      callbacks.onProgressUpdate?.({ ...state.progress });
      if (state.progress.targetsDestroyed >= 2) {
        callbacks.onPhaseComplete?.("phase_combat");
      }
    });
  }
}

function spawnPhasePortalStage(k, state, callbacks, player) {
  if (player.pos.x > 540) {
    player.pos.x = 150;
  }

  const portal = k.add([
    k.sprite("tuto-portal-gold", { anim: "spin" }),
    k.pos(680, FLOOR_Y - 40),
    k.anchor("center"),
    k.scale(1.15),
    k.area({ shape: new k.Rect(k.vec2(0, 0), 40, 68) }),
    k.z(44),
    "tuto-prop",
    "tuto-portal",
  ]);

  k.add([
    k.text("PORTAIL DORÉ", { font: "Silkscreen", size: 11 }),
    k.pos(680, FLOOR_Y - 96),
    k.anchor("center"),
    k.color(253, 224, 71),
    k.z(45),
    "tuto-prop",
  ]);

  let completed = false;
  portal.onCollide("tuto-player", () => {
    if (completed) return;
    completed = true;
    playBossSfx("victory", 0.65);
    spawnImpactRing(k, portal.pos, [253, 224, 71], 44);
    callbacks.onPhaseComplete?.("phase_portal");
  });
}

/**
 * Initialise la scène Kaplay interactive du Tutoriel (Proposition A, sans dash).
 */
export function initTutoArena(canvas, callbacks = {}) {
  const k = kaplay({
    canvas,
    width: ARENA_W,
    height: ARENA_H,
    background: [15, 23, 42],
    global: false,
    touchToMouse: true,
    crisp: true,
  });

  loadTutoAssets(k);

  const state = {
    stage: "dialogue_intro",
    controlsLocked: true,
    paused: false,
    progress: {},
  };

  let cleanupPlayer = null;
  let setStageHandler = null;
  let setPausedHandler = null;

  k.scene("tuto", () => {
    k.setGravity(1650);
    buildRoomGeometry(k, state);
    createDoyenGuideActor(k, state);

    const playerBundle = setupTutoPlayer(k, state);
    cleanupPlayer = playerBundle.cleanup;
    const player = playerBundle.player;

    const applyStage = (nextStage) => {
      state.stage = nextStage;
      state.controlsLocked =
        nextStage.startsWith("dialogue_") ||
        nextStage === "phase_audit" ||
        nextStage === "completed";

      clearStageProps(k);

      if (nextStage === "phase_move") {
        spawnPhaseMoveStage(k, state, callbacks);
      } else if (nextStage === "phase_combat") {
        spawnPhaseCombatStage(k, state, callbacks);
      } else if (nextStage === "phase_portal") {
        spawnPhasePortalStage(k, state, callbacks, player);
      }
    };

    setStageHandler = (e) => {
      if (e.detail) applyStage(e.detail);
    };
    setPausedHandler = (e) => {
      state.paused = Boolean(e.detail);
    };

    window.addEventListener("tuto-set-stage", setStageHandler);
    window.addEventListener("tuto-set-paused", setPausedHandler);
    applyStage("dialogue_intro");
  });

  k.go("tuto");

  return () => {
    if (setStageHandler) window.removeEventListener("tuto-set-stage", setStageHandler);
    if (setPausedHandler) window.removeEventListener("tuto-set-paused", setPausedHandler);
    cleanupPlayer?.();
    try {
      k.quit();
    } catch {
      /* ignore kaplay quit error */
    }
  };
}
