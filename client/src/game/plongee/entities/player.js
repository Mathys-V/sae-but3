import { stats, triggerNotification } from "./stats.js";
import { broadcastLocalAction, broadcastBarrelSync } from "../core/multiplayer.js";
import { clearActiveRun, saveProgression } from "../core/statsStorage.js";
import { spawnFloatingText, triggerScreenShake } from "../core/effects.js";
import { playDiveSfx } from "../core/audio.js";
import {
  SOS_BUBBLE_DURATION_SEC,
  computeReviveRestoreStats,
} from "../core/difficultyScaling.js";
import {
  applyEnemyImpactFeedback,
  rollHarpoonDamage,
  spawnHarpoonSlashFX,
} from "../core/combatJuice.js";
import {
  actionUsesMouse,
  getActionKaplayKeys,
  useKeybindingsStore,
} from "../../../store/keybindingsStore.js";

/**
 * Instancie et configure l'entité du joueur (plongeur) avec son modèle physique,
 * ses animations adaptatives (marche, nage, attaque), son système de survie (O2, PV),
 * la gestion des dégâts/i-frames et ses contrôles au clavier/souris.
 *
 * @param {import("kaplay").KaplayCtx} k - Instance du contexte Kaplay.
 * @param {number} startX - Position X initiale d'apparition (sur la barque ou dans l'eau).
 * @param {number} startY - Position Y initiale d'apparition.
 * @returns {import("kaplay").GameObj} L'entité joueur initialisée.
 */
export function setupPlayer(k, startX, startY) {
  const WATER_LEVEL = 0;

  const initialIsUnderwater = startY > WATER_LEVEL;
  const initialSprite = initialIsUnderwater ? "diver-idle" : "diver-idle-boat";

  const player = k.add([
    k.sprite(initialSprite),
    k.pos(startX, startY),
    k.scale(2),
    k.area({ shape: new k.Rect(k.vec2(0, 0), 14, 14) }),
    k.body(),
    k.anchor("center"),
    k.z(9),
    "player",
  ]);

  if (initialIsUnderwater) {
    player.play("idle");
  }

  // Persistance de la direction du joueur
  let facingLeft = false;
  let isAttacking = false;
  let isInvincible = false;
  let invulnerableTimer = 0;
  let isDying = false;
  let currentAnim = initialIsUnderwater ? "idle" : "idle-boat";

  // Dash sous-marin (cooldown strict de 10 secondes)
  const DASH_COOLDOWN = 10;
  const DASH_DURATION = 0.22;
  const DASH_SPEED_MULT = 2.6;
  let dashTimer = 0;
  let dashCooldown = 0;
  let dashDir = k.vec2(1, 0);
  stats.dashCooldownRemaining = 0;

  const spawnDashBubble = (pos) => {
    const bubble = k.add([
      k.circle(k.rand(3, 6)),
      k.pos(pos.add(k.rand(-8, 8), k.rand(-8, 8))),
      k.color(165, 243, 252),
      k.opacity(0.85),
      k.z(35),
    ]);
    bubble.onUpdate(() => {
      bubble.pos.y -= 35 * k.dt();
      bubble.opacity -= 2.4 * k.dt();
      if (bubble.opacity <= 0) k.destroy(bubble);
    });
  };

  // Cache réactif des touches Kaplay (évite les allocations répétées à 60 FPS)
  const buildCachedKeys = (b) => ({
    moveLeft: getActionKaplayKeys(b, "general", "moveLeft"),
    moveRight: getActionKaplayKeys(b, "general", "moveRight"),
    moveUp: getActionKaplayKeys(b, "general", "moveUp"),
    moveDown: getActionKaplayKeys(b, "general", "moveDown"),
    attack: getActionKaplayKeys(b, "plongee", "attack"),
    dash: getActionKaplayKeys(b, "plongee", "dash"),
    interact: getActionKaplayKeys(b, "plongee", "interact"),
    sosRespawn: getActionKaplayKeys(b, "plongee", "sosRespawn"),
    attackMouseLeft: actionUsesMouse(b, "plongee", "attack", "MouseLeft"),
    attackMouseRight: actionUsesMouse(b, "plongee", "attack", "MouseRight"),
  });

  let cachedKeys = buildCachedKeys(useKeybindingsStore.getState().bindings);
  const unsubscribeKeys = useKeybindingsStore.subscribe((state) => {
    cachedKeys = buildCachedKeys(state.bindings);
  });

  // Coordonnée X réelle de la souris dans l'espace canvas (0..1024), même si le canvas est redimensionné en CSS
  let lastCanvasMouseX = null;
  const updateCanvasMouseX = (e) => {
    const rect = k.canvas?.getBoundingClientRect?.();
    if (!rect || rect.width <= 0) return;
    lastCanvasMouseX = ((e.clientX - rect.left) / rect.width) * k.width();
  };
  k.canvas?.addEventListener("pointermove", updateCanvasMouseX, { passive: true });
  k.canvas?.addEventListener("pointerdown", updateCanvasMouseX, { passive: true });

  let lastRevivePingTime = -10;

  const handleLocalReviveEvent = () => {
    if (!stats.isSosDowned || !player.exists()) return;
    const restored = computeReviveRestoreStats(stats.maxHp, stats.maxO2);
    stats.isSosDowned = false;
    stats.sosRemainingSec = 0;
    stats.sosBeingRevived = false;
    stats.sosReviveProgress = 0;
    stats.sosReviverPseudo = "";
    stats.hp = restored.hp;
    stats.o2 = restored.o2;
    isInvincible = true;
    invulnerableTimer = 2.0;
    player.opacity = 1;
    playDiveSfx(k, "sfx-air-bubble", 0.9);
    spawnFloatingText(k, player.pos.add(0, -26), "REANIME ! (35% PV / 40% AIR)", [110, 231, 183]);
  };
  const handleLocalReviveProgress = (e) => {
    if (!stats.isSosDowned || !player.exists()) return;
    lastRevivePingTime = k.time();
    stats.sosBeingRevived = true;
    stats.sosReviveProgress = Math.max(0, Math.min(1, Number(e?.detail?.progress) || 0));
    stats.sosReviverPseudo = String(e?.detail?.byPseudo || "Allie");
  };
  window.addEventListener("plongee-local-revived", handleLocalReviveEvent);
  window.addEventListener("plongee-local-revive-progress", handleLocalReviveProgress);

  const heldKeys = new Set();
  const codeToKey = new Map();
  const normalizeDomKey = (rawKey) => {
    const kLow = String(rawKey || "").toLowerCase();
    const special = {
      " ": "space",
      arrowup: "up",
      arrowdown: "down",
      arrowleft: "left",
      arrowright: "right",
    };
    return special[kLow] || kLow;
  };
  const onSafeKeyDown = (e) => {
    const kName = normalizeDomKey(e.key);
    if (!kName) return;
    heldKeys.add(kName);
    if (e.code) codeToKey.set(e.code, kName);
  };
  const onSafeKeyUp = (e) => {
    const kName = normalizeDomKey(e.key);
    if (kName) heldKeys.delete(kName);
    if (e.code && codeToKey.has(e.code)) {
      heldKeys.delete(codeToKey.get(e.code));
      codeToKey.delete(e.code);
    }
  };
  const clearHeldKeys = () => {
    heldKeys.clear();
    codeToKey.clear();
  };
  const onVisibilityChange = () => {
    if (document.hidden) clearHeldKeys();
  };
  window.addEventListener("keydown", onSafeKeyDown, true);
  window.addEventListener("keyup", onSafeKeyUp, true);
  window.addEventListener("blur", clearHeldKeys);
  document.addEventListener("visibilitychange", onVisibilityChange);

  player.onDestroy(() => {
    unsubscribeKeys();
    window.removeEventListener("keydown", onSafeKeyDown, true);
    window.removeEventListener("keyup", onSafeKeyUp, true);
    window.removeEventListener("blur", clearHeldKeys);
    document.removeEventListener("visibilitychange", onVisibilityChange);
    window.removeEventListener("plongee-local-revived", handleLocalReviveEvent);
    window.removeEventListener("plongee-local-revive-progress", handleLocalReviveProgress);
    k.canvas?.removeEventListener("pointermove", updateCanvasMouseX);
    k.canvas?.removeEventListener("pointerdown", updateCanvasMouseX);
  });

  const isActionHeld = (actionName) => {
    if (stats.isUserPaused) return false;
    return cachedKeys[actionName].some((key) => heldKeys.has(String(key).toLowerCase()));
  };

  const getCurrentInputVector = () => {
    let dx = 0;
    let dy = 0;
    if (isActionHeld("moveLeft")) dx -= 1;
    if (isActionHeld("moveRight")) dx += 1;
    if (isActionHeld("moveUp")) dy -= 1;
    if (isActionHeld("moveDown")) dy += 1;
    if (dx === 0 && dy === 0) return k.vec2(facingLeft ? -1 : 1, 0);
    return k.vec2(dx, dy).unit();
  };

  const triggerDash = () => {
    if (
      isDying ||
      dashCooldown > 0 ||
      stats.isPlayerOnBoat ||
      player.pos.y <= WATER_LEVEL + 12
    ) {
      return;
    }
    const maxDashCd = stats.dashCooldownMax || DASH_COOLDOWN;
    dashDir = getCurrentInputVector();
    dashTimer = DASH_DURATION;
    dashCooldown = maxDashCd;
    stats.dashCooldownRemaining = maxDashCd;
    isInvincible = true;
    invulnerableTimer = Math.max(invulnerableTimer, DASH_DURATION + 0.05);

    playDiveSfx(k, "sfx-dash", 0.7);
    for (let i = 0; i < 6; i++) spawnDashBubble(player.pos);
  };

  const updateDash = (dt) => {
    if (dashCooldown > 0) {
      dashCooldown = Math.max(0, dashCooldown - dt);
      stats.dashCooldownRemaining = dashCooldown;
    }
    if (dashTimer > 0) {
      if (player.pos.y <= WATER_LEVEL) {
        dashTimer = 0;
        return;
      }
      dashTimer = Math.max(0, dashTimer - dt);
      const speed = (stats.speed || 250) * DASH_SPEED_MULT;
      player.move(dashDir.scale(speed));
      if (Math.random() < 0.55) spawnDashBubble(player.pos);
    }
  };

  const setFacing = (left) => {
    facingLeft = left;
    player.flipX = left;
  };

  const isMoving = () => {
    return (
      isActionHeld("moveLeft") ||
      isActionHeld("moveRight") ||
      isActionHeld("moveUp") ||
      isActionHeld("moveDown")
    );
  };

  const getTargetAnim = (moving, isUnderwater) => {
    if (moving) {
      return isUnderwater
        ? { anim: "swim", sprite: "diver-swim" }
        : { anim: "walk", sprite: "diver-walk" };
    }
    return isUnderwater
      ? { anim: "idle", sprite: "diver-idle" }
      : { anim: "idle-boat", sprite: "diver-idle-boat" };
  };

  const updateMovementAnimation = () => {
    if (isAttacking || isDying) return;

    const moving = isMoving();
    const isUnderwater = player.pos.y > WATER_LEVEL;
    const target = getTargetAnim(moving, isUnderwater);

    if (currentAnim !== target.anim) {
      player.use(k.sprite(target.sprite));
      if (target.anim !== "idle-boat") {
        player.play(target.anim);
      }
      currentAnim = target.anim;
    }

    player.flipX = facingLeft;
  };

  const enterSosBubble = () => {
    if (stats.isSosDowned || isDying) return;
    stats.isSosDowned = true;
    stats.sosRemainingSec = SOS_BUBBLE_DURATION_SEC;
    stats.sosBeingRevived = false;
    stats.sosReviveProgress = 0;
    stats.sosReviverPseudo = "";
    isInvincible = true;
    invulnerableTimer = 0;
    triggerNotification(
      `🆘 BULLE SOS (${SOS_BUBBLE_DURATION_SEC}s) ! Un coéquipier doit maintenir (${"E"}) (${10}s) !`,
      [56, 189, 248],
      4,
    );
    broadcastLocalAction("sos_downed", {
      hp: 0,
      x: Math.round(player.pos.x),
      y: Math.round(player.pos.y),
    });
  };

  const handleFatalHp = () => {
    if (stats.hp > 0) return;
    if (stats.isMultiplayer && player.pos.y > WATER_LEVEL) {
      enterSosBubble();
    } else {
      player.die();
    }
  };

  // SYSTÈME DE DÉGÂTS ET DE MORT CENTRALISÉ (Avec 1.0s d'invulnérabilité / i-frames)
  player.takeDamage = (amount, isSuffocation = false) => {
    if (isDying || stats.isSosDowned) return;

    if (isSuffocation) {
      stats.hp = Math.max(0, stats.hp - amount);
      handleFatalHp();
      return;
    }

    if (isInvincible) return;

    // Déclenchement d'1 seconde d'invulnérabilité pour éviter d'être enchaîné
    isInvincible = true;
    invulnerableTimer = 1.0;
    stats.huntCombo = 0;

    stats.hp = Math.max(0, stats.hp - amount);
    k.shake(amount > 20 ? 8 : 4);
    playDiveSfx(k, "sfx-hurt", 0.8);

    player.color = k.rgb(255, 80, 80);
    window.dispatchEvent(new CustomEvent("plongee-local-hurt"));
    broadcastLocalAction("hurt", { hp: stats.hp, amount });
    k.wait(0.15, () => {
      const tint = player.baseTint || [255, 255, 255];
      player.color = k.rgb(tint[0], tint[1], tint[2]);
    });

    handleFatalHp();
  };

  player.die = () => {
    if (isDying) return;
    isDying = true;
    isInvincible = true;
    invulnerableTimer = 0;

    playDiveSfx(k, "sfx-death", 0.9);

    // Réinitialisation survie et perte du butin personnel
    stats.hp = stats.maxHp;
    stats.o2 = stats.maxO2;
    broadcastLocalAction("death");
    stats.inventory = [];
    clearActiveRun();
    saveProgression(stats);

    // Téléportation immédiate sur la barque au centre parfait (x = 0, y = -58)
    player.pos = k.vec2(0, -58);
    if (player.vel) {
      player.vel.x = 0;
      player.vel.y = 0;
    }
    player.gravityScale = 1;
    if (player.resetSolidsHistory) {
      player.resetSolidsHistory(0, -58);
    }

    currentAnim = "idle-boat";
    player.use(k.sprite("diver-idle-boat"));
    player.flipX = false;
    facingLeft = false;

    // Notification HUD centrale
    triggerNotification("Vous avez sombré ! Sac perdu...", [248, 113, 113], 3.5);

    // Régénération complète du Boss Requin en cas de mort du joueur en solo
    // (en multijoueur, l'hôte réinitialise le boss uniquement si plus aucun plongeur n'est en Zone 3)
    if (!stats.bossDefeated && !stats.isMultiplayer) {
      const bosses = k.get("requin-boss");
      for (const b of bosses) {
        if (b.hp && stats.bossMaxHp) {
          b.setHP(stats.bossMaxHp);
          stats.bossHp = stats.bossMaxHp;
          if (b.state !== "patrol") b.enterState("patrol");
        }
      }
      stats.bossActive = false;
    }

    let flashes = 0;
    const blinkLoop = k.loop(0.15, () => {
      if (!player.exists()) {
        blinkLoop.cancel();
        return;
      }
      player.opacity = player.opacity === 1 ? 0.35 : 1;
      flashes++;
      if (flashes >= 12) {
        blinkLoop.cancel();
        player.opacity = 1;
        isInvincible = false;
        isDying = false;
        updateMovementAnimation();
      }
    });

    window.dispatchEvent(new CustomEvent("plongee-inventory-updated"));
  };

  const updateInvulnerability = (dt) => {
    if (invulnerableTimer <= 0) return;
    invulnerableTimer -= dt;
    player.opacity = Math.floor(invulnerableTimer * 10) % 2 === 0 ? 0.35 : 1;

    if (invulnerableTimer <= 0) {
      invulnerableTimer = 0;
      isInvincible = false;
      player.opacity = 1;
    }
  };

  let needsAirRefillChime = false;
  const updateEnvironmentAndVitals = (dt) => {
    if (player.pos.y > WATER_LEVEL) {
      player.gravityScale = 0;
      if (player.vel) {
        player.vel.x *= 0.9;
        player.vel.y *= 0.9;
      }
      stats.o2 = Math.max(0, stats.o2 - dt);
      if (stats.o2 < stats.maxO2 - 6) {
        needsAirRefillChime = true;
      }
      if (stats.o2 <= 0) {
        player.takeDamage(12 * dt, true);
      }
    } else {
      player.gravityScale = 1;
      stats.o2 = Math.min(stats.maxO2, stats.o2 + dt * 25);
      stats.hp = Math.min(stats.maxHp, stats.hp + dt * 8);
      if (needsAirRefillChime && stats.o2 >= stats.maxO2 - 0.1) {
        needsAirRefillChime = false;
        playDiveSfx(k, "sfx-air-bubble", 0.55);
        spawnFloatingText(k, player.pos.add(0, -28), "AIR 100%", [103, 232, 249]);
      }
    }
  };

  let cachedBarrel = null;
  let cachedFisherman = null;

  const getCachedBarrel = () => {
    if (!cachedBarrel?.exists?.()) {
      cachedBarrel = k.get("inventory-barrel")[0] || null;
    }
    return cachedBarrel;
  };

  const getCachedFisherman = () => {
    if (!cachedFisherman?.exists?.()) {
      cachedFisherman = k.get("fisherman")[0] || null;
    }
    return cachedFisherman;
  };

  const checkBoatInteractions = (isOnBoat) => {
    if (!isOnBoat) return null;
    const barrel = getCachedBarrel();
    const fisherman = getCachedFisherman();

    const distBarrel = barrel ? Math.abs(player.pos.x - barrel.pos.x) : 999;
    const fishermanVisualX = fisherman ? fisherman.pos.x - 25 : 999;
    const distFisherman = fisherman ? Math.abs(player.pos.x - fishermanVisualX) : 999;

    if (distBarrel < 48 && distBarrel < distFisherman) {
      return "barrel";
    }
    if (distFisherman < 48 && distFisherman < distBarrel) {
      return "fisherman";
    }
    return null;
  };

  const updateSosBubble = (dt) => {
    player.gravityScale = 0;
    player.pos.y = Math.max(WATER_LEVEL + 16, player.pos.y - 26 * dt);
    player.opacity = 0.58 + 0.25 * Math.sin(k.time() * 7);
    if (stats.sosBeingRevived && k.time() - lastRevivePingTime > 0.65) {
      stats.sosBeingRevived = false;
      stats.sosReviveProgress = 0;
      stats.sosReviverPseudo = "";
    }
    if (!stats.sosBeingRevived) {
      stats.sosRemainingSec = Math.max(0, stats.sosRemainingSec - dt);
    }
    if (cachedKeys.sosRespawn.some((key) => k.isKeyPressed(key))) {
      stats.sosRemainingSec = 0;
    }
    if (stats.sosRemainingSec <= 0) {
      stats.isSosDowned = false;
      stats.sosBeingRevived = false;
      stats.sosReviveProgress = 0;
      player.die();
    }
  };

  const applyDirectionalInputs = () => {
    if (isActionHeld("moveLeft")) handleMovement(-stats.speed, 0);
    if (isActionHeld("moveRight")) handleMovement(stats.speed, 0);
    if (isActionHeld("moveDown")) handleMovement(0, stats.speed);
    if (!isActionHeld("moveUp")) return;
    handleMovement(0, -stats.speed);
    if (player.pos.y > WATER_LEVEL && player.pos.y < WATER_LEVEL + 40) {
      player.jump(650);
    }
    if (player.isGrounded()) {
      player.jump(500);
    }
  };

  // GESTION DE LA PHYSIQUE, DES DÉPLACEMENTS DYNAMIQUES, DE LA SURVIE ET DES INTERACTIONS
  k.onUpdate(() => {
    if (isDying) return;
    const dt = k.dt();

    if (stats.isSosDowned) {
      updateSosBubble(dt);
      return;
    }

    updateInvulnerability(dt);
    updateDash(dt);
    applyDirectionalInputs();

    const isOnBoat = player.pos.y <= WATER_LEVEL + 40 && Math.abs(player.pos.x) < 250;
    stats.isPlayerOnBoat = isOnBoat;

    updateEnvironmentAndVitals(dt);
    stats.currentInteraction = checkBoatInteractions(isOnBoat);

    player.flipX = facingLeft;
    updateMovementAnimation();
  });

  const handleMovement = (x, y) => {
    if (isDying) return;

    if (player.pos.y > WATER_LEVEL) {
      player.move(x, y);
    } else if (x !== 0) {
      player.move(x, 0);
    }

    if (!isAttacking) {
      if (x < 0) setFacing(true);
      if (x > 0) setFacing(false);
    }

    updateMovementAnimation();
  };

  const handleIndestructibleHit = (target) => {
    if (!target?.exists?.()) return;
    const now = k.time();
    if (now - (target.lastIndestructibleAt ?? -10) < 0.6) return;
    target.lastIndestructibleAt = now;
    playDiveSfx(k, "sfx-crate-hit", 0.42);
    spawnFloatingText(k, target.pos, "INDESTRUCTIBLE", [203, 213, 225]);
    const spark = k.add([
      k.circle(6),
      k.pos(target.pos.add(k.rand(-10, 10), k.rand(-10, 10))),
      k.anchor("center"),
      k.color(226, 232, 240),
      k.opacity(0.9),
      k.z(62),
    ]);
    spark.onUpdate(() => {
      spark.opacity -= 5.5 * k.dt();
      if (spark.opacity <= 0) k.destroy(spark);
    });
  };

  // Fonctions d'assistance pour le combat de mêlée (réduction de la complexité cognitive Sonar S3776)
  const applyDamageToTarget = (target, attackDir) => {
    const baseDmg = stats.damage || 15;
    if (typeof target.hitByHarpoon === "function") {
      target.hitByHarpoon(baseDmg);
      return;
    }
    if (target.is("indestructible")) {
      handleIndestructibleHit(target);
      return;
    }
    if (!target.hurt) return;
    if (target.is("enemy")) {
      const { dmg, isCrit } = rollHarpoonDamage(baseDmg);
      applyEnemyImpactFeedback(k, target, attackDir, dmg, isCrit);
    } else if (target.is("npc")) {
      target.hurt(0);
      broadcastLocalAction("npc_hit");
    }
  };

  const destroyEnemyProjectile = (proj) => {
    if (proj?.exists()) {
      playDiveSfx(k, "sfx-hit", 0.75);
      k.destroy(proj);
    }
  };

  const hitNearbyTargets = (tags, hitCenter, maxDist, hitCallback) => {
    for (const tag of tags) {
      for (const entity of k.get(tag)) {
        if (entity.pos && hitCenter.dist(entity.pos) <= maxDist) {
          hitCallback(entity);
        }
      }
    }
  };

  // ÉTAPE 1 : COMBAT DE MÊLÉE (COUP DE HARPON / ESTOC — SOURIS OU 100 % CLAVIER)
  const attack = ({ aimWithMouse = false } = {}) => {
    if (isAttacking || isDying || stats.isSosDowned || stats.isUserPaused) return;
    isAttacking = true;

    playDiveSfx(k, "sfx-attack", 0.65);

    if (aimWithMouse) {
      const playerScreenX = k.toScreen ? k.toScreen(player.pos).x : k.width() / 2;
      const targetScreenX =
        lastCanvasMouseX !== null ? lastCanvasMouseX : (k.mousePos?.()?.x ?? playerScreenX);
      if (Math.abs(targetScreenX - playerScreenX) > 0.5) {
        setFacing(targetScreenX < playerScreenX);
      }
    }

    const isUnderwater = player.pos.y > WATER_LEVEL;
    const attackSprite = isUnderwater
      ? "diver-attack-underwater"
      : "diver-attack";

    currentAnim = "attack";
    broadcastLocalAction("attack", { dir: facingLeft ? -1 : 1 });
    player.use(k.sprite(attackSprite));
    player.play("attack");
    player.flipX = facingLeft;

    const attackDir = facingLeft ? -1 : 1;
    spawnHarpoonSlashFX(k, player.pos, attackDir);

    const hitCenter = k.vec2(player.pos.x + attackDir * 36, player.pos.y);
    const hitTargets = new Set();

    const harpoonHitbox = k.add([
      k.rect(46, 28),
      k.pos(hitCenter),
      k.anchor("center"),
      k.area(),
      k.opacity(0),
      "harpoon",
    ]);

    const hitTarget = (target) => {
      if (!target || hitTargets.has(target)) return;
      hitTargets.add(target);
      if (!target.is("indestructible")) {
        playDiveSfx(k, "sfx-hit", 0.78);
      }
      applyDamageToTarget(target, attackDir);
    };

    harpoonHitbox.onCollide("enemy", hitTarget);
    harpoonHitbox.onCollide("npc", hitTarget);
    harpoonHitbox.onCollide("breakable", hitTarget);
    harpoonHitbox.onCollide("treasure-chest", hitTarget);
    harpoonHitbox.onCollide("indestructible", hitTarget);
    harpoonHitbox.onCollide("enemy-projectile", destroyEnemyProjectile);

    hitNearbyTargets(
      ["enemy", "npc", "breakable", "treasure-chest", "indestructible"],
      hitCenter,
      38,
      hitTarget,
    );

    k.wait(0.2, () => {
      if (harpoonHitbox.exists()) {
        k.destroy(harpoonHitbox);
      }
    });

    // Sécurité de fin d'animation d'attaque (0.35s)
    k.wait(0.35, () => {
      if (isAttacking) {
        isAttacking = false;
        currentAnim = null;
        updateMovementAnimation();
      }
    });
  };

  // Enregistrement unique de la fin d'animation de l'attaque pour éviter toute fuite d'écouteurs
  player.onAnimEnd((anim) => {
    if (anim === "attack") {
      isAttacking = false;
      currentAnim = null;
      updateMovementAnimation();
    }
  });

  k.onMousePress("left", () => {
    if (stats.isUserPaused) return;
    if (cachedKeys.attackMouseLeft) {
      attack({ aimWithMouse: true });
    }
  });
  k.onMousePress("right", () => {
    if (stats.isUserPaused) return;
    if (cachedKeys.attackMouseRight) {
      attack({ aimWithMouse: true });
    }
  });

  const depositBagIntoBarrel = (barrel) => {
    const personalItems = stats.inventory || [];
    if (personalItems.length === 0) {
      triggerNotification("Sac vide : plonge pour récolter !", [251, 191, 36], 2.8);
      return;
    }

    if (!stats.barrelInventory) stats.barrelInventory = [];

    for (const item of personalItems) {
      const existing = stats.barrelInventory.find((b) => b.id === item.id);
      if (existing) {
        existing.qty = (existing.qty || 1) + (item.qty || 1);
      } else {
        stats.barrelInventory.push({ ...item });
      }
    }

    const count = personalItems.reduce((sum, i) => sum + (i.qty || 1), 0);
    stats.inventory = [];

    if (barrel) {
      barrel.use(k.sprite("barrel-full"));
      barrel.use(k.scale(2.8));
    }

    playDiveSfx(k, "sfx-deposit", 0.8);

    triggerNotification(`+${count} butin(s) déposé(s) au Tonneau !`, [56, 189, 248], 2.8);
    window.dispatchEvent(new CustomEvent("plongee-inventory-updated"));
    broadcastBarrelSync(stats.barrelInventory);
  };

  const triggerBoatInteraction = () => {
    if (!stats.isPlayerOnBoat) return;

    if (stats.currentInteraction === "barrel") {
      depositBagIntoBarrel(getCachedBarrel());
    } else if (stats.currentInteraction === "fisherman") {
      window.dispatchEvent(new CustomEvent("plongee-open-shop"));
    }
  };

  // ÉCOUTEUR CLAVIER DYNAMIQUE (Attaque sans souris, Dash, Interaction — 2 colonnes configurables)
  k.onKeyPress((key) => {
    if (stats.isUserPaused) return;
    if (cachedKeys.attack.includes(key)) {
      attack({ aimWithMouse: false });
    }
    if (cachedKeys.dash.includes(key)) {
      triggerDash();
    }
    if (cachedKeys.interact.includes(key)) {
      triggerBoatInteraction();
    }
  });

  // COLLISIONS : Dégâts au contact des ennemis (premier contact & contact continu)
  const handleEnemyHit = (enemy) => {
    if (!enemy?.exists() || isInvincible || isDying) return;
    const enemyDmg = enemy.damage || 15;
    player.takeDamage(enemyDmg);
    spawnFloatingText(k, player.pos, `-${enemyDmg}`, [248, 113, 113]);
    triggerScreenShake(k, enemy.is?.("boss") ? 7 : 4);

    if (enemy.pos && player.pos) {
      let pushDir = player.pos.sub(enemy.pos);
      if (pushDir.len() < 0.001) {
        pushDir = k.vec2(1, 0);
      } else {
        pushDir = pushDir.unit();
      }
      if (player.move) {
        player.move(pushDir.scale(220));
      }
    }
  };

  // Détection du premier contact (ennemis + dangers environnementaux)
  player.onCollide("enemy", handleEnemyHit);
  player.onCollide("hazard", handleEnemyHit);

  // Détection du contact continu
  player.onCollideUpdate("enemy", handleEnemyHit);
  player.onCollideUpdate("hazard", handleEnemyHit);

  // COLLISIONS : Ramassage des loots
  player.onCollide("loot", (lootObj) => {
    if (lootObj.collect) {
      lootObj.collect();
    }
  });

  k.onKeyRelease(() => {
    updateMovementAnimation();
  });

  return player;
}
