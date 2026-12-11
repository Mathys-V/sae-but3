import { spawnLootItem } from "../items.js";
import { stats, triggerNotification } from "../stats.js";
import { playDiveSfx } from "../../core/audio.js";
import { isRemoteEnemyClient } from "../../core/enemySyncRegistry.js";

// ==========================================
// EFFETS VISUELS D'IMPACT / DÉGÂTS UNIVERSELS PIXEL ART
// (Fournit un retour d'impact spectaculaire sur TOUS les monstres)
// ==========================================
/**
 * Déclenche des particules d'impact rouges et un flash blanc lors d'un coup réussi.
 * @param {import("kaplay").KaplayCtx} k - Instance du contexte Kaplay.
 * @param {import("kaplay").Vec2} pos - Coordonnées mondiales du point d'impact.
 */
export function spawnDamageHitFX(k, pos) {
  if (!pos) return;
  // Particules d'éclaboussures de dégâts et bulles d'impact en pixel art
  for (let i = 0; i < 8; i++) {
    const isBubble = i >= 5;
    const fx = k.add([
      isBubble ? k.circle(k.rand(2.5, 4.5)) : k.rect(k.rand(3, 6), k.rand(3, 6)),
      k.pos(pos.add(k.rand(-12, 12), k.rand(-12, 12))),
      k.color(isBubble ? k.rgb(186, 230, 253) : k.rgb(239, 68, 68)),
      k.opacity(0.92),
      k.z(60),
    ]);
    const vel = isBubble
      ? k.vec2(k.rand(-45, 45), k.rand(-110, -45))
      : k.vec2(k.rand(-95, 95), k.rand(-105, 15));
    fx.onUpdate(() => {
      fx.pos = fx.pos.add(vel.scale(k.dt()));
      fx.opacity -= 2.4 * k.dt();
      if (fx.opacity <= 0) k.destroy(fx);
    });
  }

  // Éclair blanc d'impact pixelisé immédiat
  const flash = k.add([
    k.rect(16, 16),
    k.pos(pos),
    k.anchor("center"),
    k.rotate(45),
    k.color(255, 255, 255),
    k.opacity(0.9),
    k.z(61),
  ]);
  flash.onUpdate(() => {
    flash.opacity -= 9 * k.dt();
    if (flash.opacity <= 0) k.destroy(flash);
  });
}

/**
 * Met à jour le sprite et l'animation d'une entité en préservant ou en ajustant son orientation (flipX).
 * Résout le comportement par défaut de Kaplay qui réinitialise flipX à false lors de obj.use(k.sprite(...)).
 *
 * @param {import("kaplay").GameObj} obj - Entité cible.
 * @param {import("kaplay").KaplayCtx} k - Instance du contexte Kaplay.
 * @param {string} spriteName - Nom de l'asset sprite à appliquer.
 * @param {string} [animName] - Nom de l'animation à jouer.
 * @param {boolean} [forcedFlipX] - Orientation horizontale forcée (ex: face au joueur).
 */
const DEATH_COLLISION_IGNORE = ["player", "harpoon", "enemy", "enemy-projectile", "solid", "loot"];

/**
 * Désactive les collisions d'une créature mourante sans appeler `unuse("area")` en plein milieu
 * de la boucle de collision Kaplay `yn()`, ce qui prévient le crash `worldArea is not a function`.
 *
 * @param {import("kaplay").GameObj} entity - Créature entrant dans l'état "death".
 */
export function disableEntityCollisions(entity) {
  if (!entity?.exists?.()) return;
  entity.untag("enemy");
  entity.collisionIgnore = DEATH_COLLISION_IGNORE;
}

export function enterDeathStateOnce(entity) {
  if (!entity?.exists?.() || entity._deathHandled || entity.state === "death") return;
  entity._deathHandled = true;
  entity.enterState("death");
}

export function setEntitySprite(obj, k, spriteName, animName, forcedFlipX = undefined) {
  if (!obj?.exists()) return;
  const targetFlip = forcedFlipX !== undefined ? forcedFlipX : obj.flipX;
  obj.use(k.sprite(spriteName));
  obj.flipX = targetFlip;
  if (animName) {
    obj.play(animName);
  }
}

// ==========================================
// 1. LE BOSS REQUIN - BOSS FINAL UNIQUE
// Sprite : requin-boss (64x64, 9 frames)
// Habitat : Zone 3 strictly (7 050 m à 11 800 m)
// ==========================================
function spawnBossWindupBubbles(k, pos) {
  for (let i = 0; i < 4; i++) {
    const b = k.add([
      k.circle(k.rand(3, 5.5)),
      k.pos(pos.add(k.rand(-28, 28), k.rand(-18, 18))),
      k.color(253, 186, 116),
      k.opacity(0.9),
      k.z(35),
    ]);
    const vel = k.vec2(k.rand(-40, 40), k.rand(-60, -20));
    b.onUpdate(() => {
      b.pos = b.pos.add(vel.scale(k.dt()));
      b.opacity -= 2.2 * k.dt();
      if (b.opacity <= 0) k.destroy(b);
    });
  }
}

function getBossDefaultTint(k) {
  return stats.bossEnraged ? k.rgb(255, 195, 195) : k.rgb(255, 255, 255);
}

/**
 * Fait apparaître le Boss Requin, ennemi ultime des abysses (600 PV).
 * Possède 2 phases (< 50 % PV = Léviathan Enragé), un télégraphe de charge avec fenêtre d'esquive,
 * une phase d'essoufflement après la charge et une réinitialisation automatique si le joueur fuit la Zone 3.
 *
 * @param {import("kaplay").KaplayCtx} k - Instance du contexte Kaplay.
 * @param {number} startX - Position X initiale.
 * @param {number} startY - Position Y initiale.
 * @param {import("kaplay").GameObj} player - Référence du joueur cible.
 * @returns {import("kaplay").GameObj} Entité du boss requin.
 */
const _cachedDivers = [];
let _lastDiverCacheMs = 0;

function getCachedDivers(k, player) {
  const now = typeof performance !== "undefined" ? performance.now() : Date.now();
  if (now - _lastDiverCacheMs < 80) {
    return _cachedDivers;
  }
  _lastDiverCacheMs = now;
  _cachedDivers.length = 0;
  if (player?.pos && !stats.isSosDowned) {
    _cachedDivers.push(player.pos);
  }
  if (stats.isMultiplayer) {
    for (const rp of k.get("remote-player")) {
      if (rp?.exists?.() && rp.pos && !rp.sosDowned) {
        _cachedDivers.push(rp.pos);
      }
    }
  }
  return _cachedDivers;
}

export function resolveNearestDiverPos(k, entityPos, player, minY = -Infinity, maxY = Infinity) {
  const divers = getCachedDivers(k, player);
  let nearest = null;
  let bestDistSq = Infinity;
  for (const pos of divers) {
    if (pos.y < minY || pos.y > maxY) continue;
    const dx = pos.x - entityPos.x;
    const dy = pos.y - entityPos.y;
    const distSq = dx * dx + dy * dy;
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      nearest = pos;
    }
  }
  return nearest;
}

function stepChaseNearestDiver(k, entity, player, {
  minY = -Infinity,
  maxY = Infinity,
  chaseSpeed,
  attackDist,
  attackState = "attack",
  patrolState = "walk",
  clampMinY,
  clampMaxY,
}) {
  if (isRemoteEnemyClient() || !entity.exists()) return;
  const targetPos = resolveNearestDiverPos(k, entity.pos, player, minY, maxY);
  if (!targetPos) {
    entity.enterState(patrolState);
    return;
  }
  const dist = entity.pos.dist(targetPos);
  if (dist < attackDist && !entity.attackCooldown) {
    entity.enterState(attackState);
    return;
  }
  if (dist > 18) {
    let dir = targetPos.sub(entity.pos);
    dir = dir.len() < 0.001 ? k.vec2(1, 0) : dir.unit();
    entity.move(dir.scale(chaseSpeed));
    if (Math.abs(targetPos.x - entity.pos.x) > 14) {
      entity.flipX = dir.x < 0;
    }
  }
  entity.pos.y = k.clamp(entity.pos.y, clampMinY, clampMaxY);
}

export function spawnBossRequin(k, startX, startY, player) {
  const PATROL_SPEED = 140;
  const CHASE_SPEED = 240;
  const CHARGE_SPEED = 460;
  const ZONE3_MIN_Y = 7050;
  const ZONE3_MAX_Y = 11800;
  const isBossGuest = () => isRemoteEnemyClient();

  _cachedDivers.length = 0;
  _lastDiverCacheMs = 0;

  stats.bossHp = 600;
  stats.bossMaxHp = 600;
  stats.bossActive = false;
  stats.bossDefeated = false;
  stats.bossEnraged = false;

  let enragedTriggered = false;
  let isCharging = false;
  let chargeDir = k.vec2(0, 0);

  const boss = k.add([
    k.sprite("requin-boss-move"),
    k.pos(startX, startY),
    k.scale(4.2), // Boss Géant impressionnant
    k.anchor("center"),
    k.rotate(0),
    // Hitbox calibrée sur le corps opaque du Boss Requin (64x46 px, offsetY -1)
    k.area({ shape: new k.Rect(k.vec2(0, 0), 54, 34), offset: k.vec2(0, -1) }),
    k.z(35),
    k.health(600),
    k.state("patrol", ["patrol", "chase", "windup", "charge", "recover", "attack", "hurt", "death"]),
    k.timer(),
    "enemy",
    "boss",
    "requin-boss",
    {
      dirX: 1,
      damage: 32,
      chargeDamage: 42,
      attackCooldown: false,
      netTargetPos: null,
    },
  ]);

  boss.play("move");

  const updateGuestBoss = () => {
    if (boss.netTargetPos) {
      const dt = Math.min(0.05, Math.max(0.001, k.dt()));
      const t = 1 - Math.exp(-18 * dt);
      boss.pos = boss.pos.lerp(boss.netTargetPos, t);
      stats.bossPos = { x: boss.pos.x, y: boss.pos.y };
    }
    stats.bossEnraged = boss.hp() > 0 && boss.hp() <= stats.bossMaxHp * 0.5;
  };

  const resetBossIfIdle = () => {
    if (boss.hp() < stats.bossMaxHp) {
      boss.setHP(stats.bossMaxHp);
      stats.bossHp = stats.bossMaxHp;
    }
    enragedTriggered = false;
    stats.bossEnraged = false;
    boss.color = k.rgb(255, 255, 255);
    if (boss.state !== "patrol") {
      boss.enterState("patrol");
    }
  };

  boss.onUpdate(() => {
    stats.bossHp = boss.hp();
    stats.bossPos = { x: boss.pos.x, y: boss.pos.y };

    const isLocalPlayerInZone3 =
      player?.pos?.y >= ZONE3_MIN_Y - 100 &&
      !stats.bossDefeated;

    // La barre de vie du Boss n'apparaît que lorsqu'il est à l'écran / proche du joueur en Zone 3
    const isOnScreen =
      isLocalPlayerInZone3 &&
      Math.abs(boss.pos.x - player.pos.x) < 560 &&
      Math.abs(boss.pos.y - player.pos.y) < 420;
    stats.bossActive = isOnScreen ? !stats.bossDefeated : false;

    if (isBossGuest()) {
      updateGuestBoss();
      return;
    }

    const isAnyDiverInZone3 =
      !stats.bossDefeated &&
      resolveNearestDiverPos(k, boss.pos, player, ZONE3_MIN_Y - 100) !== null;

    if (!isAnyDiverInZone3 && !stats.bossDefeated) {
      resetBossIfIdle();
      return;
    }

    // Déclenchement Phase 2 Enragée sous 50 % de PV
    if (!enragedTriggered && boss.hp() > 0 && boss.hp() <= stats.bossMaxHp * 0.5) {
      enragedTriggered = true;
      stats.bossEnraged = true;
      triggerNotification("ALERTE : LE LEVIATHAN ENTRE EN RAGE !", [248, 113, 113], 3.2);
      k.shake(12);
      playDiveSfx(k, "sfx-zone-change", 0.75);
      if (!["windup", "recover", "death"].includes(boss.state)) {
        boss.color = k.rgb(255, 195, 195);
      }
    }
  });

  // ÉTAT : PATROUILLE MENAÇANTE
  boss.onStateEnter("patrol", () => {
    setEntitySprite(boss, k, "requin-boss-move", "move", boss.dirX < 0);
    boss.color = getBossDefaultTint(k);
  });

  boss.onStateUpdate("patrol", () => {
    if (isBossGuest()) return;
    boss.move(PATROL_SPEED * boss.dirX, 0);

    if (boss.pos.x < -7200 || boss.pos.x > 7200) {
      boss.dirX *= -1;
      boss.flipX = boss.dirX < 0;
    }

    boss.pos.y = k.clamp(boss.pos.y, ZONE3_MIN_Y, ZONE3_MAX_Y);

    const targetPos = resolveNearestDiverPos(k, boss.pos, player, 7000);
    if (targetPos && boss.pos.dist(targetPos) < 850) {
      boss.enterState("chase");
    }
  });

  // ÉTAT : POURSUITE ACTIVE DU JOUEUR
  boss.onStateEnter("chase", () => {
    setEntitySprite(boss, k, "requin-boss-move", "move");
    boss.color = getBossDefaultTint(k);
    if (isBossGuest()) return;

    const delay = stats.bossEnraged ? k.rand(1.9, 3.0) : k.rand(2.5, 4.0);
    boss.wait(delay, () => {
      const targetPos = resolveNearestDiverPos(k, boss.pos, player, 7000);
      if (boss.state === "chase" && targetPos && boss.pos.dist(targetPos) < 750) {
        boss.enterState("windup");
      }
    });
  });

  boss.onStateUpdate("chase", () => {
    if (isBossGuest() || !boss.exists()) return;
    const targetPos = resolveNearestDiverPos(k, boss.pos, player, 7000);
    if (!targetPos) {
      boss.enterState("patrol");
      return;
    }

    const dist = boss.pos.dist(targetPos);
    if (dist > 18) {
      let dir = targetPos.sub(boss.pos);
      dir = dir.len() < 0.001 ? k.vec2(1, 0) : dir.unit();
      const activeChaseSpeed = stats.bossEnraged ? CHASE_SPEED * 1.22 : CHASE_SPEED;
      boss.move(dir.scale(activeChaseSpeed));
      if (Math.abs(targetPos.x - boss.pos.x) > 14) {
        boss.flipX = dir.x < 0;
      }
    }

    boss.pos.y = k.clamp(boss.pos.y, ZONE3_MIN_Y, ZONE3_MAX_Y);

    if (dist < 110 && !boss.attackCooldown) {
      boss.enterState("attack");
    }
  });

  // ÉTAT : TÉLÉGRAPHE DE CHARGE (0.45 s pour anticiper l'esquive au Dash)
  boss.onStateEnter("windup", () => {
    if (isBossGuest()) {
      setEntitySprite(boss, k, "requin-boss-move", "move", boss.flipX);
      boss.color = k.rgb(255, 150, 60);
      return;
    }
    const targetPos = resolveNearestDiverPos(k, boss.pos, player, 7000);
    if (!targetPos) {
      boss.enterState("chase");
      return;
    }
    const dir = targetPos.sub(boss.pos);
    chargeDir = dir.len() < 0.001 ? k.vec2(1, 0) : dir.unit();
    setEntitySprite(boss, k, "requin-boss-move", "move", chargeDir.x < 0);
    boss.color = k.rgb(255, 150, 60);
    playDiveSfx(k, "sfx-air-bubble", 0.65);
    spawnBossWindupBubbles(k, boss.pos);

    boss.wait(0.45, () => {
      if (boss.state === "windup" && boss.exists()) {
        boss.enterState("charge");
      }
    });
  });

  boss.onStateUpdate("windup", () => {
    if (isBossGuest() || !boss.exists()) return;
    boss.move(chargeDir.scale(-70));
    boss.pos.y = k.clamp(boss.pos.y + Math.sin(k.time() * 45) * 1.5, ZONE3_MIN_Y, ZONE3_MAX_Y);
  });

  // ÉTAT : CHARGE DÉVASTATRICE
  boss.onStateEnter("charge", () => {
    if (isBossGuest()) {
      boss.color = getBossDefaultTint(k);
      setEntitySprite(boss, k, "requin-boss-attack", "attack", boss.flipX);
      return;
    }
    const targetPos = resolveNearestDiverPos(k, boss.pos, player, 7000);
    if (targetPos) {
      isCharging = true;
      boss.color = getBossDefaultTint(k);
      setEntitySprite(boss, k, "requin-boss-attack", "attack", chargeDir.x < 0);

      boss.wait(0.95, () => {
        isCharging = false;
        if (boss.state === "charge" && boss.exists()) {
          boss.enterState("recover");
        }
      });
    } else {
      boss.enterState("chase");
    }
  });

  boss.onStateUpdate("charge", () => {
    if (isBossGuest() || !boss.exists() || !isCharging) return;
    const activeChargeSpeed = stats.bossEnraged ? CHARGE_SPEED * 1.18 : CHARGE_SPEED;
    boss.move(chargeDir.scale(activeChargeSpeed));
    boss.pos.y = k.clamp(boss.pos.y, ZONE3_MIN_Y, ZONE3_MAX_Y);
    if (player?.pos && boss.pos.dist(player.pos) < 130) {
      player.takeDamage?.(boss.chargeDamage || 42);
    }
  });

  // ÉTAT : ESSOUFFLEMENT (1.0 s d'ouverture après la charge pour contre-attaquer)
  boss.onStateEnter("recover", () => {
    setEntitySprite(boss, k, "requin-boss-move", "move", isBossGuest() ? boss.flipX : chargeDir.x < 0);
    boss.color = k.rgb(185, 225, 255);
    if (isBossGuest()) return;

    boss.wait(1.0, () => {
      if (boss.state === "recover" && boss.exists()) {
        boss.color = getBossDefaultTint(k);
        boss.enterState("chase");
      }
    });
  });

  boss.onStateUpdate("recover", () => {
    if (isBossGuest() || !boss.exists()) return;
    boss.move(chargeDir.scale(40));
    boss.pos.y = k.clamp(boss.pos.y, ZONE3_MIN_Y, ZONE3_MAX_Y);
  });

  // ÉTAT : ATTAQUE MORSURE
  boss.onStateEnter("attack", () => {
    if (isBossGuest()) {
      setEntitySprite(boss, k, "requin-boss-attack", "attack", boss.flipX);
      return;
    }
    const targetPos = resolveNearestDiverPos(k, boss.pos, player, 7000);
    const facePlayer = targetPos ? targetPos.x < boss.pos.x : boss.flipX;
    setEntitySprite(boss, k, "requin-boss-attack", "attack", facePlayer);
    boss.attackCooldown = true;

    if (player?.pos && boss.pos.dist(player.pos) < 135) {
      player.takeDamage?.(boss.damage);
    }

    boss.wait(0.65, () => {
      if (boss.state === "attack" && boss.exists()) {
        boss.enterState("chase");
      }
    });

    boss.wait(1.8, () => {
      boss.attackCooldown = false;
    });
  });

  // ÉTAT : DÉGÂTS REÇUS (Flash rouge & blanc vif, impact de bulles/sang, recul)
  boss.on("hurt", () => {
    if (boss.state === "death" || !boss.exists()) return;
    spawnDamageHitFX(k, boss.pos);
    k.shake(6);

    boss.color = k.rgb(255, 60, 60);
    boss.wait(0.12, () => {
      if (boss.exists() && boss.state !== "windup" && boss.state !== "recover") {
        boss.color = k.rgb(255, 200, 200);
      }
    });
    boss.wait(0.25, () => {
      if (boss.exists() && boss.state !== "windup" && boss.state !== "recover") {
        boss.color = getBossDefaultTint(k);
      }
    });

    if (player?.pos) {
      const pushDir = boss.pos.sub(player.pos);
      if (pushDir.len() >= 0.001) {
        boss.pos = boss.pos.add(pushDir.unit().scale(15));
      }
    }
  });

  // ÉTAT : MORT DU BOSS FINAL -> VICTOIRE !
  boss.on("death", () => enterDeathStateOnce(boss));
  boss.onStateEnter("death", () => {
    disableEntityCollisions(boss);
    k.shake(16);
    spawnDamageHitFX(k, boss.pos);

    stats.bossActive = false;
    stats.bossEnraged = false;
    stats.bossDefeated = true;
    stats.isTimerRunning = false;
    stats.finalTime = stats.gameTimer;
    window.dispatchEvent(new CustomEvent("plongee-boss-killed-local", { detail: { time: stats.finalTime } }));

    let destroyed = false;
    const finishDeath = () => {
      if (destroyed) return;
      destroyed = true;

      const dropPos = boss.pos ? k.vec2(boss.pos.x, boss.pos.y) : null;
      k.destroy(boss);

      if (dropPos) {
        spawnLootItem(k, dropPos, "shark_king_tooth", "requin-boss");
        spawnLootItem(k, dropPos.add(-40, 20), "shark_tooth", null, true);
        spawnLootItem(k, dropPos.add(40, -20), "shark_tooth", null, true);
      }

      // Événement victoire vers React
      window.dispatchEvent(
        new CustomEvent("plongee-victory", {
          detail: { time: stats.finalTime },
        }),
      );
    };

    // Animation dynamique : le requin géant se renverse et sombre dans les abysses
    let deathTimer = 0;
    const deathDuration = 1.6;
    boss.onUpdate(() => {
      if (!boss.exists() || boss.state !== "death") return;
      deathTimer += k.dt();
      boss.angle = k.lerp(0, 180, Math.min(1, deathTimer * 1.8));
      boss.pos.y += 35 * k.dt();
      boss.opacity = Math.max(0, 1 - deathTimer / deathDuration);

      if (deathTimer >= deathDuration) {
        finishDeath();
      }
    });

    boss.wait(deathDuration + 0.1, finishDeath);
  });

  boss.enterState("patrol");
  return boss;
}

// ==========================================
// 1b & 1c. REQUINS PRÉDATEURS DE LA ZONE 3 (Factory commune Anti-Duplication)
// ==========================================
/**
 * Usine générique de fabrication des requins prédateurs de la Zone 3.
 * Factorise la logique de patrouille, de poursuite agressive et d'attaque pour éliminer la duplication.
 *
 * @param {import("kaplay").KaplayCtx} k - Instance du contexte Kaplay.
 * @param {number} startX - Position X initiale.
 * @param {number} startY - Position Y initiale.
 * @param {import("kaplay").GameObj} player - Référence du joueur cible.
 * @param {object} config - Configuration spécifique de l'espèce de requin.
 * @returns {import("kaplay").GameObj} Entité requin instanciée.
 */
function createZone3Shark(k, startX, startY, player, config) {
  const {
    speciesTag,
    moveSprite,
    attackSprite,
    hp,
    damage,
    patrolSpeed,
    chaseSpeed,
    aggroDist,
    hitboxW = 52,
    hitboxH = 26,
    hitboxOffsetY = -1,
  } = config;
  const MIN_Y = 7050;
  const MAX_Y = 11800;

  const requin = k.add([
    k.sprite(moveSprite),
    k.pos(startX, startY),
    k.scale(2.4),
    k.anchor("center"),
    k.rotate(0),
    k.area({ shape: new k.Rect(k.vec2(0, 0), hitboxW, hitboxH), offset: k.vec2(0, hitboxOffsetY) }),
    k.body({ isStatic: true }),
    k.health(hp),
    k.state("patrol", ["patrol", "chase", "attack", "hurt", "death"]),
    k.timer(),
    "enemy",
    "requin",
    speciesTag,
    { dirX: 1, damage, attackCooldown: false },
  ]);

  requin.play("move");

  requin.onStateEnter("patrol", () => {
    setEntitySprite(requin, k, moveSprite, "move", requin.dirX < 0);
  });

  requin.onStateUpdate("patrol", () => {
    if (!requin.exists()) return;
    requin.move(patrolSpeed * requin.dirX, 0);

    if (requin.pos.x < -7800 || requin.pos.x > 7800) {
      requin.dirX *= -1;
      requin.flipX = requin.dirX < 0;
    }

    requin.pos.y = k.clamp(requin.pos.y, MIN_Y, MAX_Y);

    if (isRemoteEnemyClient()) return;
    const targetPos = resolveNearestDiverPos(k, requin.pos, player, 7000);
    if (targetPos && requin.pos.dist(targetPos) < aggroDist) {
      requin.enterState("chase");
    }
  });

  requin.onStateEnter("chase", () => {
    setEntitySprite(requin, k, moveSprite, "move");
  });

  requin.onStateUpdate("chase", () => {
    stepChaseNearestDiver(k, requin, player, {
      minY: 7000,
      chaseSpeed,
      attackDist: 80,
      patrolState: "patrol",
      clampMinY: MIN_Y,
      clampMaxY: MAX_Y,
    });
  });

  requin.onStateEnter("attack", () => {
    const targetPos = resolveNearestDiverPos(k, requin.pos, player, 7000);
    const facePlayer = targetPos ? targetPos.x < requin.pos.x : requin.flipX;
    setEntitySprite(requin, k, attackSprite, "attack", facePlayer);
    requin.attackCooldown = true;

    if (player?.pos && requin.pos.dist(player.pos) < 90) {
      player?.takeDamage?.(requin.damage);
    }

    requin.wait(0.65, () => {
      if (requin.state !== "death" && requin.exists()) {
        requin.enterState("chase");
      }
    });

    requin.wait(1.6, () => {
      requin.attackCooldown = false;
    });
  });

  requin.on("hurt", () => {
    if (requin.state === "death" || !requin.exists()) return;
    spawnDamageHitFX(k, requin.pos);
    k.shake(4);

    requin.color = k.rgb(255, 60, 60);
    requin.wait(0.12, () => {
      if (requin.exists()) requin.color = k.rgb(255, 200, 200);
    });
    requin.wait(0.24, () => {
      if (requin.exists()) requin.color = k.rgb(255, 255, 255);
    });

    if (player?.pos) {
      let pushDir = requin.pos.sub(player.pos);
      if (pushDir.len() >= 0.001) {
        pushDir = pushDir.unit();
        requin.pos = requin.pos.add(pushDir.scale(18));
      }
    }
  });

  requin.on("death", () => enterDeathStateOnce(requin));
  requin.onStateEnter("death", () => {
    disableEntityCollisions(requin);
    k.shake(6);
    spawnDamageHitFX(k, requin.pos);

    let destroyed = false;
    const finishDeath = () => {
      if (destroyed) return;
      destroyed = true;
      const dropPos = requin.pos ? k.vec2(requin.pos.x, requin.pos.y) : null;
      k.destroy(requin);
      if (dropPos) spawnLootItem(k, dropPos, "shark_tooth", speciesTag);
    };

    let deathTimer = 0;
    const deathDuration = 1.1;
    requin.onUpdate(() => {
      if (!requin.exists() || requin.state !== "death") return;
      deathTimer += k.dt();
      requin.angle = k.lerp(0, 180, Math.min(1, deathTimer * 2));
      requin.pos.y += 40 * k.dt();
      requin.opacity = Math.max(0, 1 - deathTimer / deathDuration);

      if (deathTimer >= deathDuration) {
        finishDeath();
      }
    });

    requin.wait(deathDuration + 0.1, finishDeath);
  });

  requin.enterState("patrol");
  return requin;
}

/**
 * Fait apparaître un Requin-Marteau blindé dans la Zone 3.
 * Titan très résistant (170 PV) qui traque le plongeur à portée d'aggro.
 *
 * @param {import("kaplay").KaplayCtx} k - Instance du contexte Kaplay.
 * @param {number} startX - Position X initiale.
 * @param {number} startY - Position Y initiale.
 * @param {import("kaplay").GameObj} player - Référence du joueur cible.
 * @returns {import("kaplay").GameObj} Entité du requin-marteau.
 */
export function spawnRequinMarteau(k, startX, startY, player) {
  return createZone3Shark(k, startX, startY, player, {
    speciesTag: "requin-marteau",
    moveSprite: "requin-marteau-move",
    attackSprite: "requin-marteau-attack",
    hp: 170,
    damage: 20,
    patrolSpeed: 85,
    chaseSpeed: 175,
    aggroDist: 600,
    hitboxW: 52,
    hitboxH: 26,
    hitboxOffsetY: -1,
  });
}

/**
 * Fait apparaître un Requin-Tigre traqueur féroce dans la Zone 3.
 * Prédateur très rapide et agressif avec une longue portée de détection.
 *
 * @param {import("kaplay").KaplayCtx} k - Instance du contexte Kaplay.
 * @param {number} startX - Position X initiale.
 * @param {number} startY - Position Y initiale.
 * @param {import("kaplay").GameObj} player - Référence du joueur cible.
 * @returns {import("kaplay").GameObj} Entité du requin-tigre.
 */
export function spawnRequinTigre(k, startX, startY, player) {
  return createZone3Shark(k, startX, startY, player, {
    speciesTag: "requin-tigre",
    moveSprite: "requin-tigre-move",
    attackSprite: "requin-tigre-attack",
    hp: 100,
    damage: 24,
    patrolSpeed: 125,
    chaseSpeed: 255,
    aggroDist: 650,
    hitboxW: 52,
    hitboxH: 24,
    hitboxOffsetY: -3,
  });
}

// ==========================================
// 2. SIRÈNE ÉPÉE & BOUCLIER (Zone 2 - Guerrière Robuste : Équilibrée & Défensive)
// ==========================================
/**
 * Fait apparaître une Guerrière Sirène avec épée et bouclier dans la Zone 2.
 * Ennemi de mêlée équilibré combinant défense et attaques d'estoc.
 *
 * @param {import("kaplay").KaplayCtx} k - Instance du contexte Kaplay.
 * @param {number} startX - Position X initiale.
 * @param {number} startY - Position Y initiale.
 * @param {import("kaplay").GameObj} player - Référence du joueur cible.
 * @returns {import("kaplay").GameObj} Entité de la sirène guerrière.
 */
export function spawnSireneEpee(k, startX, startY, player) {
  const PATROL_SPEED = 65;
  const CHASE_SPEED = 155;
  const MIN_Y = 3050;
  const MAX_Y = 6950;
  const AGGRO_DIST = 550;

  const sirene = k.add([
    k.sprite("sirene-epee-idle"),
    k.pos(startX, startY),
    k.scale(2.2),
    k.anchor("center"),
    // Hitbox calibrée sur le buste et la queue de la sirène guerrière (25x42 px)
    k.area({ shape: new k.Rect(k.vec2(0, 0), 22, 38) }),
    k.body({ isStatic: true }),
    k.health(80), // Protégée par son bouclier
    k.state("idle", ["idle", "walk", "chase", "attack", "hurt", "death"]),
    k.timer(),
    "enemy",
    "sirene-epee",
    { dirX: 1, damage: 18 },
  ]);

  sirene.onStateEnter("idle", () => {
    setEntitySprite(sirene, k, "sirene-epee-idle", "idle");
    sirene.wait(k.rand(1, 2.5), () => {
      if (sirene.state === "idle") sirene.enterState("walk");
    });
  });

  sirene.onStateUpdate("idle", () => {
    if (isRemoteEnemyClient()) return;
    const targetPos = resolveNearestDiverPos(k, sirene.pos, player, 3000, 7000);
    if (targetPos && sirene.pos.dist(targetPos) < AGGRO_DIST) {
      sirene.enterState("chase");
    }
  });

  sirene.onStateEnter("walk", () => {
    sirene.dirX = k.chance(0.5) ? 1 : -1;
    setEntitySprite(sirene, k, "sirene-epee-walk", "walk", sirene.dirX < 0);
    sirene.wait(k.rand(2, 4), () => {
      if (sirene.state === "walk") sirene.enterState("idle");
    });
  });

  sirene.onStateUpdate("walk", () => {
    sirene.move(PATROL_SPEED * sirene.dirX, 0);

    if (sirene.pos.x < -7800 || sirene.pos.x > 7800) {
      sirene.dirX *= -1;
      sirene.flipX = sirene.dirX < 0;
    }

    sirene.pos.y = k.clamp(sirene.pos.y, MIN_Y, MAX_Y);

    if (isRemoteEnemyClient()) return;
    const targetPos = resolveNearestDiverPos(k, sirene.pos, player, 3000, 7000);
    if (targetPos && sirene.pos.dist(targetPos) < AGGRO_DIST) {
      sirene.enterState("chase");
    }
  });

  // ÉTAT : POURSUITE AGGRESSIVE
  sirene.onStateEnter("chase", () => {
    setEntitySprite(sirene, k, "sirene-epee-walk", "walk");
  });

  sirene.onStateUpdate("chase", () => {
    stepChaseNearestDiver(k, sirene, player, {
      minY: 3000,
      maxY: 7000,
      chaseSpeed: CHASE_SPEED,
      attackDist: 75,
      clampMinY: MIN_Y,
      clampMaxY: MAX_Y,
    });
  });

  sirene.onStateEnter("attack", () => {
    const targetPos = resolveNearestDiverPos(k, sirene.pos, player, 3000, 7000);
    const facePlayer = targetPos ? targetPos.x < sirene.pos.x : sirene.flipX;
    setEntitySprite(sirene, k, "sirene-epee-attack", "attack", facePlayer);
    if (player?.pos && sirene.pos.dist(player.pos) < 85) {
      player?.takeDamage?.(sirene.damage);
    }
    sirene.wait(0.6, () => {
      if (sirene.state !== "death" && sirene.exists()) {
        sirene.enterState("chase");
      }
    });
  });

  sirene.on("hurt", () => {
    if (sirene.state === "death" || !sirene.exists()) return;
    spawnDamageHitFX(k, sirene.pos);
    sirene.enterState("hurt");
  });

  sirene.onStateEnter("hurt", () => {
    setEntitySprite(sirene, k, "sirene-epee-hurt", "hurt");
    sirene.wait(0.25, () => {
      if (sirene.state !== "death" && sirene.exists()) {
        sirene.enterState("chase");
      }
    });
  });

  sirene.on("death", () => enterDeathStateOnce(sirene));
  sirene.onStateEnter("death", () => {
    disableEntityCollisions(sirene);
    setEntitySprite(sirene, k, "sirene-epee-death", "death");

    let destroyed = false;
    const finishDeath = () => {
      if (destroyed) return;
      destroyed = true;
      const dropPos = sirene.pos ? k.vec2(sirene.pos.x, sirene.pos.y) : null;
      k.destroy(sirene);
      if (dropPos) spawnLootItem(k, dropPos, "siren_scale");
    };

    sirene.onAnimEnd((anim) => {
      if (anim === "death") finishDeath();
    });
    sirene.wait(0.8, finishDeath);
  });

  sirene.enterState("idle");
  return sirene;
}

// ==========================================
// 3. PROJECTILE MAGIQUE DE LA SIRÈNE MAGE
// Vitesse modérée (160 px/s) pour laisser le temps d'esquiver
// ==========================================
/**
 * Instancie une orbe magique guidée tirée par une Sirène Mage.
 * @param {import("kaplay").KaplayCtx} k - Instance du contexte Kaplay.
 * @param {import("kaplay").Vec2} startPos - Origine du tir.
 * @param {import("kaplay").Vec2} targetPos - Position cible du joueur.
 * @param {number} [damage=22] - Dégâts infligés au joueur à l'impact.
 * @returns {import("kaplay").GameObj | null} Entité du projectile ou null si paramètres invalides.
 */
export function spawnSireneProjectile(k, startPos, targetPos, damage = 22) {
  if (!startPos || !targetPos) return null;
  let dir = targetPos.sub(startPos);
  if (dir.len() < 0.001) {
    dir = k.vec2(1, 0);
  } else {
    dir = dir.unit();
  }
  const SPEED = 160;

  const proj = k.add([
    k.sprite("sirene-mage-projectile"),
    k.pos(startPos),
    k.scale(3.5),
    k.anchor("center"),
    k.area({ shape: new k.Rect(k.vec2(0, 0), 6, 6) }),
    k.color(210, 140, 255),
    k.outline(1, k.rgb(255, 230, 255)),
    k.z(45),
    "enemy-projectile",
    {
      dir,
      damage,
      aliveTime: 0,
      exploded: false,
    },
  ]);

  proj.onUpdate(() => {
    if (!proj.exists()) return;
    proj.aliveTime += k.dt();
    proj.move(proj.dir.scale(SPEED));
    // Ondulation aquatique visible
    proj.pos.y += Math.sin(proj.aliveTime * 8) * 0.35;

    // Disparaît après 3.5 secondes
    if (proj.aliveTime > 3.5) {
      k.destroy(proj);
    }
  });

  proj.onCollide("player", (p) => {
    if (!proj.exists() || proj.exploded) return;
    proj.exploded = true;
    p?.takeDamage?.(damage);
    k.destroy(proj);
  });

  return proj;
}

// ==========================================
// 3. SIRÈNE MAGE (Zone 2 & Zone 3 - Canon de verre : Fragile au corps-à-corps, Sorts puissants à distance)
// ==========================================
/**
 * Fait apparaître une Sirène Mage capable d'attaquer à distance dans les Zones 2 ou 3.
 * Canon de verre à faible constitution projetant des orbes magiques.
 *
 * @param {import("kaplay").KaplayCtx} k - Instance du contexte Kaplay.
 * @param {number} startX - Position X initiale.
 * @param {number} startY - Position Y initiale.
 * @param {import("kaplay").GameObj} player - Référence du joueur cible.
 * @returns {import("kaplay").GameObj} Entité de la sirène mage.
 */
export function spawnSireneMage(k, startX, startY, player) {
  const PATROL_SPEED = 50;
  const CHASE_SPEED = 115;
  const minY = startY < 7000 ? 3050 : 7050;
  const maxY = startY < 7000 ? 6950 : 11800;
  const AGGRO_DIST = 550;

  const mage = k.add([
    k.sprite("sirene-mage-idle"),
    k.pos(startX, startY),
    k.scale(2.2),
    k.anchor("center"),
    // Hitbox calibrée sur le buste et la queue de la sirène mage (23x42 px)
    k.area({ shape: new k.Rect(k.vec2(0, 0), 20, 38) }),
    k.body({ isStatic: true }),
    k.health(42), // Fragile en PV
    k.state("idle", ["idle", "walk", "chase", "attack", "hurt", "death"]),
    k.timer(),
    "enemy",
    "sirene-mage",
    { dirX: 1, damage: 10, projectileDamage: 25 },
  ]);

  mage.onStateEnter("idle", () => {
    setEntitySprite(mage, k, "sirene-mage-idle", "idle");
    mage.wait(k.rand(1.5, 3), () => {
      if (mage.state === "idle" && mage.exists()) mage.enterState("walk");
    });
  });

  mage.onStateUpdate("idle", () => {
    if (isRemoteEnemyClient() || !mage.exists()) return;
    const targetPos = resolveNearestDiverPos(k, mage.pos, player, minY, maxY);
    if (targetPos && mage.pos.dist(targetPos) < AGGRO_DIST) {
      mage.enterState("chase");
    }
  });

  mage.onStateEnter("walk", () => {
    mage.dirX = k.chance(0.5) ? 1 : -1;
    setEntitySprite(mage, k, "sirene-mage-walk", "walk", mage.dirX < 0);
    mage.wait(k.rand(2, 4), () => {
      if (mage.state === "walk" && mage.exists()) mage.enterState("idle");
    });
  });

  mage.onStateUpdate("walk", () => {
    if (!mage.exists()) return;
    mage.move(PATROL_SPEED * mage.dirX, 0);

    if (mage.pos.x < -7800 || mage.pos.x > 7800) {
      mage.dirX *= -1;
      mage.flipX = mage.dirX < 0;
    }

    mage.pos.y = k.clamp(mage.pos.y, minY, maxY);

    if (isRemoteEnemyClient()) return;
    const targetPos = resolveNearestDiverPos(k, mage.pos, player, minY, maxY);
    if (targetPos && mage.pos.dist(targetPos) < AGGRO_DIST) {
      mage.enterState("chase");
    }
  });

  mage.onStateEnter("chase", () => {
    setEntitySprite(mage, k, "sirene-mage-walk", "walk");
  });

  mage.onStateUpdate("chase", () => {
    stepChaseNearestDiver(k, mage, player, {
      minY,
      maxY,
      chaseSpeed: CHASE_SPEED,
      attackDist: 200,
      clampMinY: minY,
      clampMaxY: maxY,
    });
  });

  mage.onStateEnter("attack", () => {
    const initialTarget = resolveNearestDiverPos(k, mage.pos, player, minY, maxY);
    const facePlayer = initialTarget ? initialTarget.x < mage.pos.x : mage.flipX;
    setEntitySprite(mage, k, "sirene-mage-attack", "attack", facePlayer);
    if (isRemoteEnemyClient()) return;

    // Incantation avec délai visible (0.35s) : le projectile se charge et part à vitesse modérée
    mage.wait(0.35, () => {
      if (mage.state !== "attack" && mage.state !== "death" && !mage.exists()) return;
      const targetPos = resolveNearestDiverPos(k, mage.pos, player, minY, maxY);
      if (targetPos && mage.exists()) {
        const attackDir = mage.flipX ? -1 : 1;
        const staffPos = mage.pos.add(attackDir * 24, -10);
        spawnSireneProjectile(k, staffPos, targetPos, mage.projectileDamage || 25);
      }
    });

    mage.wait(0.95, () => {
      if (mage.state !== "death" && mage.exists()) {
        mage.enterState("chase");
      }
    });
  });

  mage.on("hurt", () => {
    if (mage.state === "death" || !mage.exists()) return;
    spawnDamageHitFX(k, mage.pos);
    mage.enterState("hurt");
  });

  mage.onStateEnter("hurt", () => {
    setEntitySprite(mage, k, "sirene-mage-hurt", "hurt");
    mage.wait(0.25, () => {
      if (mage.state !== "death" && mage.exists()) {
        mage.enterState("chase");
      }
    });
  });

  mage.on("death", () => enterDeathStateOnce(mage));
  mage.onStateEnter("death", () => {
    disableEntityCollisions(mage);
    setEntitySprite(mage, k, "sirene-mage-death", "death");

    let destroyed = false;
    const finishDeath = () => {
      if (destroyed) return;
      destroyed = true;
      const dropPos = mage.pos ? k.vec2(mage.pos.x, mage.pos.y) : null;
      k.destroy(mage);
      if (dropPos) spawnLootItem(k, dropPos, "magic_pearl");
    };

    mage.onAnimEnd((anim) => {
      if (anim === "death") finishDeath();
    });
    mage.wait(0.8, finishDeath);
  });

  mage.enterState("idle");
  return mage;
}

// ==========================================
// 4. LE POISSON EXPLOSIF (Zone 2 & Zone 3 - Kamikaze : Très peu de PV, Dégâts d'explosion dévastateurs)
// ==========================================
/**
 * Fait apparaître un Poisson Explosif kamikaze dans les Zones 2 ou 3.
 * Créature fragile qui s'approche rapidement et s'autodétruit en infligeant 35 dégâts.
 *
 * @param {import("kaplay").KaplayCtx} k - Instance du contexte Kaplay.
 * @param {number} startX - Position X initiale.
 * @param {number} startY - Position Y initiale.
 * @param {import("kaplay").GameObj} player - Référence du joueur cible.
 * @returns {import("kaplay").GameObj} Entité du poisson explosif.
 */
export function spawnPoissonExplosif(k, startX, startY, player) {
  const DRIFT_SPEED = 25;
  const CHASE_SPEED = 140;
  const minY = startY < 7000 ? 3050 : 7050;
  const maxY = startY < 7000 ? 6950 : 11800;
  const AGGRO_DIST = 450;

  const poisson = k.add([
    k.sprite("poisson-explosif-idle"),
    k.pos(startX, startY),
    k.scale(2),
    k.anchor("center"),
    // Hitbox calibrée sur le poisson explosif (19x15 px, offsetY -1)
    k.area({ shape: new k.Rect(k.vec2(0, 0), 18, 14), offset: k.vec2(0, -1) }),
    k.body({ isStatic: true }),
    k.health(25), // Très fragile : neutralisable avant qu'il n'explose
    k.state("drift", ["drift", "chase", "explode", "hurt", "death"]),
    k.timer(),
    "enemy",
    "poisson-explosif",
    { dirX: 1, dirY: 0, damage: 35 }, // Punitif en cas de détonation
  ]);

  poisson.onStateEnter("drift", () => {
    poisson.dirX = k.rand(-0.6, 0.6);
    poisson.dirY = k.rand(-0.3, 0.3);
    setEntitySprite(poisson, k, "poisson-explosif-walk", "walk", poisson.dirX < 0);
    poisson.wait(k.rand(3, 6), () => {
      if (poisson.state === "drift") poisson.enterState("drift");
    });
  });

  poisson.onStateUpdate("drift", () => {
    poisson.move(DRIFT_SPEED * poisson.dirX, DRIFT_SPEED * poisson.dirY);

    if (poisson.pos.x < -7800 || poisson.pos.x > 7800) {
      poisson.dirX *= -1;
      poisson.flipX = poisson.dirX < 0;
    }

    poisson.pos.y = k.clamp(poisson.pos.y, minY, maxY);

    if (isRemoteEnemyClient()) return;
    const targetPos = resolveNearestDiverPos(k, poisson.pos, player, minY, maxY);
    if (targetPos && poisson.pos.dist(targetPos) < AGGRO_DIST) {
      poisson.enterState("chase");
    }
  });

  poisson.onStateEnter("chase", () => {
    setEntitySprite(poisson, k, "poisson-explosif-walk", "walk");
  });

  poisson.onStateUpdate("chase", () => {
    stepChaseNearestDiver(k, poisson, player, {
      minY,
      maxY,
      chaseSpeed: CHASE_SPEED,
      attackDist: 45,
      attackState: "explode",
      patrolState: "drift",
      clampMinY: minY,
      clampMaxY: maxY,
    });
  });

  poisson.onStateEnter("explode", () => {
    poisson.untag("enemy");
    const targetPos = resolveNearestDiverPos(k, poisson.pos, player, minY, maxY);
    const facePlayer = targetPos ? targetPos.x < poisson.pos.x : poisson.flipX;
    setEntitySprite(poisson, k, "poisson-explosif-death", "death", facePlayer);
    k.shake(6);

    if (player?.pos && poisson.pos.dist(player.pos) < 85) {
      player?.takeDamage?.(poisson.damage);
    }

    let destroyed = false;
    const finishDeath = () => {
      if (destroyed) return;
      destroyed = true;
      const dropPos = poisson.pos ? k.vec2(poisson.pos.x, poisson.pos.y) : null;
      k.destroy(poisson);
      if (dropPos) spawnLootItem(k, dropPos, "explosive_dust");
    };

    poisson.onAnimEnd((anim) => {
      if (anim === "death") finishDeath();
    });
    poisson.wait(0.8, finishDeath);
  });

  poisson.on("hurt", () => {
    if (poisson.state === "death" || poisson.state === "explode" || !poisson.exists()) return;
    spawnDamageHitFX(k, poisson.pos);
    poisson.enterState("hurt");
  });

  poisson.onStateEnter("hurt", () => {
    setEntitySprite(poisson, k, "poisson-explosif-hurt", "hurt");
    poisson.wait(0.2, () => {
      if (poisson.state !== "death" && poisson.state !== "explode" && poisson.exists()) {
        poisson.enterState("chase");
      }
    });
  });

  poisson.on("death", () => {
    if (poisson.state === "death" || poisson.state === "explode" || !poisson.exists()) return;
    poisson.enterState("explode");
  });

  poisson.enterState("drift");
  return poisson;
}

// ==========================================
// 5. MONSTRE À LA LANCE (Zone 3 - Lancier Abyssal Lourd : Vitesse mesurée, Dégâts d'estoc mortels)
// ==========================================
/**
 * Fait apparaître un Lancier Abyssal Lourd dans la Zone 3.
 * Guerrier d'élite muni d'un trident infligeant de lourds dégâts au corps-à-corps.
 *
 * @param {import("kaplay").KaplayCtx} k - Instance du contexte Kaplay.
 * @param {number} startX - Position X initiale.
 * @param {number} startY - Position Y initiale.
 * @param {import("kaplay").GameObj} player - Référence du joueur cible.
 * @returns {import("kaplay").GameObj} Entité du lancier abyssal.
 */
export function spawnMonstreLance(k, startX, startY, player) {
  const PATROL_SPEED = 65;
  const CHASE_SPEED = 165;
  const MIN_Y = 7050;
  const MAX_Y = 11800;
  const AGGRO_DIST = 550;

  const lancier = k.add([
    k.sprite("monstre-lance-idle"),
    k.pos(startX, startY),
    k.scale(2.2),
    k.anchor("center"),
    // Hitbox calibrée sur tout le corps du lancier y compris les jambes (37x36 px, offsetY +5)
    k.area({ shape: new k.Rect(k.vec2(0, 0), 28, 34), offset: k.vec2(0, 5) }),
    k.body({ isStatic: true }),
    k.health(95),
    k.state("idle", ["idle", "walk", "chase", "attack", "hurt", "death"]),
    k.timer(),
    "enemy",
    "monstre-lance",
    { dirX: 1, damage: 32 }, // Frappe lourde et transperçante
  ]);

  lancier.onStateEnter("idle", () => {
    setEntitySprite(lancier, k, "monstre-lance-idle", "idle");
    lancier.wait(k.rand(1, 3), () => {
      if (lancier.state === "idle" && lancier.exists()) lancier.enterState("walk");
    });
  });

  lancier.onStateUpdate("idle", () => {
    if (isRemoteEnemyClient() || !lancier.exists()) return;
    const targetPos = resolveNearestDiverPos(k, lancier.pos, player, MIN_Y, MAX_Y);
    if (targetPos && lancier.pos.dist(targetPos) < AGGRO_DIST) {
      lancier.enterState("chase");
    }
  });

  lancier.onStateEnter("walk", () => {
    lancier.dirX = k.chance(0.5) ? 1 : -1;
    setEntitySprite(lancier, k, "monstre-lance-walk", "walk", lancier.dirX < 0);
    lancier.wait(k.rand(2, 4), () => {
      if (lancier.state === "walk" && lancier.exists()) lancier.enterState("idle");
    });
  });

  lancier.onStateUpdate("walk", () => {
    if (!lancier.exists()) return;
    lancier.move(PATROL_SPEED * lancier.dirX, 0);

    if (lancier.pos.x < -7800 || lancier.pos.x > 7800) {
      lancier.dirX *= -1;
      lancier.flipX = lancier.dirX < 0;
    }

    lancier.pos.y = k.clamp(lancier.pos.y, MIN_Y, MAX_Y);

    if (isRemoteEnemyClient()) return;
    const targetPos = resolveNearestDiverPos(k, lancier.pos, player, MIN_Y, MAX_Y);
    if (targetPos && lancier.pos.dist(targetPos) < AGGRO_DIST) {
      lancier.enterState("chase");
    }
  });

  lancier.onStateEnter("chase", () => {
    setEntitySprite(lancier, k, "monstre-lance-walk", "walk");
  });

  lancier.onStateUpdate("chase", () => {
    stepChaseNearestDiver(k, lancier, player, {
      minY: MIN_Y,
      maxY: MAX_Y,
      chaseSpeed: CHASE_SPEED,
      attackDist: 85,
      clampMinY: MIN_Y,
      clampMaxY: MAX_Y,
    });
  });

  lancier.onStateEnter("attack", () => {
    const targetPos = resolveNearestDiverPos(k, lancier.pos, player, MIN_Y, MAX_Y);
    const facePlayer = targetPos ? targetPos.x < lancier.pos.x : lancier.flipX;
    setEntitySprite(lancier, k, "monstre-lance-attack", "attack", facePlayer);

    if (player?.pos && lancier.pos.dist(player.pos) < 95) {
      player?.takeDamage?.(lancier.damage);
    }

    lancier.wait(0.6, () => {
      if (lancier.state !== "death" && lancier.exists()) {
        lancier.enterState("chase");
      }
    });
  });

  lancier.on("hurt", () => {
    if (lancier.state === "death" || !lancier.exists()) return;
    spawnDamageHitFX(k, lancier.pos);
    lancier.enterState("hurt");
  });

  lancier.onStateEnter("hurt", () => {
    setEntitySprite(lancier, k, "monstre-lance-hurt", "hurt");
    lancier.wait(0.25, () => {
      if (lancier.state !== "death" && lancier.exists()) {
        lancier.enterState("chase");
      }
    });
  });

  lancier.on("death", () => enterDeathStateOnce(lancier));
  lancier.onStateEnter("death", () => {
    disableEntityCollisions(lancier);
    setEntitySprite(lancier, k, "monstre-lance-death", "death");

    let destroyed = false;
    const finishDeath = () => {
      if (destroyed) return;
      destroyed = true;
      const dropPos = lancier.pos ? k.vec2(lancier.pos.x, lancier.pos.y) : null;
      k.destroy(lancier);
      if (dropPos) spawnLootItem(k, dropPos, "trident_tip");
    };

    lancier.onAnimEnd((anim) => {
      if (anim === "death") finishDeath();
    });
    lancier.wait(0.8, finishDeath);
  });

  lancier.enterState("idle");
  return lancier;
}

// ==========================================
// 6. LA PIEUVRE (Zone 2 - Colosse Tentaculaire : Beaucoup de PV, Vitesse mesurée, Dégâts contrôlés)
// ==========================================
/**
 * Fait apparaître une Pieuvre géante dans la Zone 2.
 * Colosse tentaculaire doté d'une grande réserve de points de vie (75 PV).
 *
 * @param {import("kaplay").KaplayCtx} k - Instance du contexte Kaplay.
 * @param {number} startX - Position X initiale.
 * @param {number} startY - Position Y initiale.
 * @param {import("kaplay").GameObj} player - Référence du joueur cible.
 * @returns {import("kaplay").GameObj} Entité de la pieuvre géante.
 */
export function spawnPieuvre(k, startX, startY, player) {
  const PATROL_SPEED = 55;
  const CHASE_SPEED = 130;
  const MIN_Y = 3050;
  const MAX_Y = 6950;
  const AGGRO_DIST = 550;

  const pieuvre = k.add([
    k.sprite("pieuvre-idle"),
    k.pos(startX, startY),
    k.scale(2.2),
    k.anchor("center"),
    // Hitbox calibrée sur le corps et les tentacules de la pieuvre (35x32 px, offsetY +1)
    k.area({ shape: new k.Rect(k.vec2(0, 0), 30, 28), offset: k.vec2(0, 1) }),
    k.body({ isStatic: true }),
    k.health(115), // Gros réservoir de points de vie
    k.state("idle", ["idle", "walk", "chase", "attack", "hurt", "death"]),
    k.timer(),
    "enemy",
    "pieuvre",
    { dirX: 1, dirY: 0, damage: 14 },
  ]);

  pieuvre.onStateEnter("idle", () => {
    setEntitySprite(pieuvre, k, "pieuvre-idle", "idle");
    pieuvre.wait(k.rand(1, 3), () => {
      if (pieuvre.state === "idle" && pieuvre.exists()) pieuvre.enterState("walk");
    });
  });

  pieuvre.onStateUpdate("idle", () => {
    if (isRemoteEnemyClient() || !pieuvre.exists()) return;
    const targetPos = resolveNearestDiverPos(k, pieuvre.pos, player, MIN_Y, MAX_Y);
    if (targetPos && pieuvre.pos.dist(targetPos) < AGGRO_DIST) {
      pieuvre.enterState("chase");
    }
  });

  pieuvre.onStateEnter("walk", () => {
    pieuvre.dirX = k.rand(-1, 1);
    pieuvre.dirY = k.rand(-0.4, 0.4);
    setEntitySprite(pieuvre, k, "pieuvre-walk", "walk", pieuvre.dirX < 0);
    pieuvre.wait(k.rand(2, 4), () => {
      if (pieuvre.state === "walk" && pieuvre.exists()) pieuvre.enterState("idle");
    });
  });

  pieuvre.onStateUpdate("walk", () => {
    if (!pieuvre.exists()) return;
    pieuvre.move(PATROL_SPEED * pieuvre.dirX, PATROL_SPEED * pieuvre.dirY);

    if (pieuvre.pos.x < -7800 || pieuvre.pos.x > 7800) {
      pieuvre.dirX *= -1;
      pieuvre.flipX = pieuvre.dirX < 0;
    }

    pieuvre.pos.y = k.clamp(pieuvre.pos.y, MIN_Y, MAX_Y);

    if (isRemoteEnemyClient()) return;
    const targetPos = resolveNearestDiverPos(k, pieuvre.pos, player, MIN_Y, MAX_Y);
    if (targetPos && pieuvre.pos.dist(targetPos) < AGGRO_DIST) {
      pieuvre.enterState("chase");
    }
  });

  pieuvre.onStateEnter("chase", () => {
    setEntitySprite(pieuvre, k, "pieuvre-walk", "walk");
  });

  pieuvre.onStateUpdate("chase", () => {
    stepChaseNearestDiver(k, pieuvre, player, {
      minY: MIN_Y,
      maxY: MAX_Y,
      chaseSpeed: CHASE_SPEED,
      attackDist: 75,
      clampMinY: MIN_Y,
      clampMaxY: MAX_Y,
    });
  });

  pieuvre.onStateEnter("attack", () => {
    const targetPos = resolveNearestDiverPos(k, pieuvre.pos, player, MIN_Y, MAX_Y);
    const facePlayer = targetPos ? targetPos.x < pieuvre.pos.x : pieuvre.flipX;
    setEntitySprite(pieuvre, k, "pieuvre-attack", "attack", facePlayer);
    if (player?.pos && pieuvre.pos.dist(player.pos) < 85) {
      player?.takeDamage?.(pieuvre.damage);
    }
    pieuvre.wait(0.6, () => {
      if (pieuvre.state !== "death" && pieuvre.exists()) {
        pieuvre.enterState("chase");
      }
    });
  });

  pieuvre.on("hurt", () => {
    if (pieuvre.state === "death" || !pieuvre.exists()) return;
    spawnDamageHitFX(k, pieuvre.pos);
    pieuvre.enterState("hurt");
  });

  pieuvre.onStateEnter("hurt", () => {
    setEntitySprite(pieuvre, k, "pieuvre-hurt", "hurt");
    pieuvre.wait(0.25, () => {
      if (pieuvre.state !== "death" && pieuvre.exists()) {
        pieuvre.enterState("chase");
      }
    });
  });

  pieuvre.on("death", () => enterDeathStateOnce(pieuvre));
  pieuvre.onStateEnter("death", () => {
    disableEntityCollisions(pieuvre);
    setEntitySprite(pieuvre, k, "pieuvre-death", "death");

    let destroyed = false;
    const finishDeath = () => {
      if (destroyed) return;
      destroyed = true;
      const dropPos = pieuvre.pos ? k.vec2(pieuvre.pos.x, pieuvre.pos.y) : null;
      k.destroy(pieuvre);
      if (dropPos) spawnLootItem(k, dropPos, "pieuvre_tentacle");
    };

    pieuvre.onAnimEnd((anim) => {
      if (anim === "death") finishDeath();
    });
    pieuvre.wait(0.8, finishDeath);
  });

  pieuvre.enterState("idle");
  return pieuvre;
}

// ==========================================
// 7. LE POISSON-LANTERNE (Zone 2 & 3 - Chasseur Véloce des Abysses : Très Rapide, Moins de Dégâts)
// ==========================================
/**
 * Fait apparaître un Poisson-Lanterne dans les Zones 2 ou 3.
 * Chasseur rapide des ténèbres abyssales guidé par sa bioluminescence.
 *
 * @param {import("kaplay").KaplayCtx} k - Instance du contexte Kaplay.
 * @param {number} startX - Position X initiale.
 * @param {number} startY - Position Y initiale.
 * @param {import("kaplay").GameObj} player - Référence du joueur cible.
 * @returns {import("kaplay").GameObj} Entité du poisson-lanterne.
 */
export function spawnPoissonLanterne(k, startX, startY, player) {
  const PATROL_SPEED = 85;
  const CHASE_SPEED = 215;
  const minY = startY < 7000 ? 3050 : 7050;
  const maxY = startY < 7000 ? 6950 : 11800;
  const AGGRO_DIST = 550;

  const lanterne = k.add([
    k.sprite("lanterne-idle"),
    k.pos(startX, startY),
    k.scale(2),
    k.anchor("center"),
    // Hitbox calibrée sur le corps du poisson-lanterne (30x20 px, offsetY +1.5)
    k.area({ shape: new k.Rect(k.vec2(0, 0), 26, 18), offset: k.vec2(0, 1.5) }),
    k.body({ isStatic: true }),
    k.health(45),
    k.state("idle", ["idle", "walk", "chase", "attack", "hurt", "death"]),
    k.timer(),
    "enemy",
    "poisson-lanterne",
    { dirX: 1, damage: 13 },
  ]);

  lanterne.onStateEnter("idle", () => {
    setEntitySprite(lanterne, k, "lanterne-idle", "idle");
    lanterne.wait(k.rand(1, 3), () => {
      if (lanterne.state === "idle" && lanterne.exists()) lanterne.enterState("walk");
    });
  });

  lanterne.onStateUpdate("idle", () => {
    if (isRemoteEnemyClient() || !lanterne.exists()) return;
    const targetPos = resolveNearestDiverPos(k, lanterne.pos, player, minY, maxY);
    if (targetPos && lanterne.pos.dist(targetPos) < AGGRO_DIST) {
      lanterne.enterState("chase");
    }
  });

  lanterne.onStateEnter("walk", () => {
    lanterne.dirX = k.chance(0.5) ? 1 : -1;
    setEntitySprite(lanterne, k, "lanterne-walk", "walk", lanterne.dirX < 0);
    lanterne.wait(k.rand(2, 5), () => {
      if (lanterne.state === "walk" && lanterne.exists()) lanterne.enterState("idle");
    });
  });

  lanterne.onStateUpdate("walk", () => {
    if (!lanterne.exists()) return;
    lanterne.move(PATROL_SPEED * lanterne.dirX, 0);

    if (lanterne.pos.x < -7800 || lanterne.pos.x > 7800) {
      lanterne.dirX *= -1;
      lanterne.flipX = lanterne.dirX < 0;
    }

    lanterne.pos.y = k.clamp(lanterne.pos.y, minY, maxY);

    if (isRemoteEnemyClient()) return;
    const targetPos = resolveNearestDiverPos(k, lanterne.pos, player, minY, maxY);
    if (targetPos && lanterne.pos.dist(targetPos) < AGGRO_DIST) {
      lanterne.enterState("chase");
    }
  });

  lanterne.onStateEnter("chase", () => {
    setEntitySprite(lanterne, k, "lanterne-walk", "walk");
  });

  lanterne.onStateUpdate("chase", () => {
    stepChaseNearestDiver(k, lanterne, player, {
      minY,
      maxY,
      chaseSpeed: CHASE_SPEED,
      attackDist: 65,
      clampMinY: minY,
      clampMaxY: maxY,
    });
  });

  lanterne.onStateEnter("attack", () => {
    const targetPos = resolveNearestDiverPos(k, lanterne.pos, player, minY, maxY);
    const facePlayer = targetPos ? targetPos.x < lanterne.pos.x : lanterne.flipX;
    setEntitySprite(lanterne, k, "lanterne-attack", "attack", facePlayer);
    if (player?.pos && lanterne.pos.dist(player.pos) < 75) {
      player?.takeDamage?.(lanterne.damage);
    }
    lanterne.wait(0.6, () => {
      if (lanterne.state !== "death" && lanterne.exists()) {
        lanterne.enterState("chase");
      }
    });
  });

  lanterne.on("hurt", () => {
    if (lanterne.state === "death" || !lanterne.exists()) return;
    spawnDamageHitFX(k, lanterne.pos);
    lanterne.enterState("hurt");
  });

  lanterne.onStateEnter("hurt", () => {
    setEntitySprite(lanterne, k, "lanterne-hurt", "hurt");
    lanterne.wait(0.25, () => {
      if (lanterne.state !== "death" && lanterne.exists()) {
        lanterne.enterState("chase");
      }
    });
  });

  lanterne.on("death", () => enterDeathStateOnce(lanterne));
  lanterne.onStateEnter("death", () => {
    disableEntityCollisions(lanterne);
    setEntitySprite(lanterne, k, "lanterne-death", "death");

    let destroyed = false;
    const finishDeath = () => {
      if (destroyed) return;
      destroyed = true;
      const dropPos = lanterne.pos ? k.vec2(lanterne.pos.x, lanterne.pos.y) : null;
      k.destroy(lanterne);
      if (dropPos) spawnLootItem(k, dropPos, "lantern");
    };

    lanterne.onAnimEnd((anim) => {
      if (anim === "death") finishDeath();
    });
    lanterne.wait(0.8, finishDeath);
  });

  lanterne.enterState("idle");
  return lanterne;
}

// ==========================================
// 8. MINES NAVALES FLOTTANTES (Dangers 100% Fixes)
// ==========================================
/**
 * Instancie une mine navale statique explosive.
 * Déclenche une secousse d'écran et des dégâts majeurs au contact du joueur.
 *
 * @param {import("kaplay").KaplayCtx} k - Instance du contexte Kaplay.
 * @param {number} startX - Position X initiale.
 * @param {number} startY - Position Y initiale.
 * @param {boolean} [isBig=false] - Indique s'il s'agit d'une mine lourde (45 dégâts au lieu de 25).
 * @returns {import("kaplay").GameObj} Entité de la mine navale.
 */
export function spawnMine(k, startX, startY, isBig = false) {
  const spriteName = isBig ? "mine-big" : "mine";
  const damage = isBig ? 45 : 25;

  const mine = k.add([
    k.sprite(spriteName),
    k.pos(startX, startY),
    k.scale(isBig ? 1.5 : 2),
    k.anchor("center"),
    // Hitbox resserrée au corps de la mine
    k.area({ shape: new k.Rect(k.vec2(0, 0), isBig ? 32 : 18, isBig ? 32 : 18) }),
    k.body({ isStatic: true }),
    "enemy",
    "naval-mine",
    { damage, isExploded: false },
  ]);

  mine.onCollide("player", (p) => {
    if (mine.isExploded || !mine.exists()) return;
    mine.isExploded = true;
    mine.untag("enemy");
    p?.takeDamage?.(damage);
    k.shake(isBig ? 10 : 5);
    k.destroy(mine);
  });

  return mine;
}
