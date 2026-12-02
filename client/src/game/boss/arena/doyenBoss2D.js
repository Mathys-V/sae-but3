import {
  ARENA_PLATFORMS,
  ARENA_W,
  FLOOR_Y,
} from "./bossArenaConfig.js";
import {
  launchBugVolleyWithParry,
  launchQualityGateLaser,
  launchShockwave,
  launchStampRain,
} from "./bossPatterns.js";
import {
  spawnConfettiBurst,
  spawnFloatingText,
  spawnImpactRing,
  triggerArenaShake,
} from "./arenaEffects.js";
import { playBossSfx } from "../bossAudio.js";

function resolveBossRestColor(k, bossState, state) {
  if (bossState.stunTimer > 0) return k.rgb(186, 230, 253);
  if (state.bossHp <= state.bossMaxHp * 0.1) return k.rgb(254, 175, 175);
  return k.rgb(255, 255, 255);
}

/**
 * Instancie Le Doyen 404 en Phase 4 (combat plateforme 2D classique) avec mains flottantes,
 * états Rage / Stun BSOD, pièces ECTS collectables et boucle de patterns télégraphiés.
 */
export function startPhase4DoyenBoss(k, state, player, callbacks) {
  const bossState = {
    active: true,
    defeated: false,
    stunTimer: 0,
    attackTimer: 1.4,
    patternCursor: 0,
    ectsSpawnTimer: 3.0,
    moveTime: 0,
    pendingVictory: false,
  };

  // Frame 3 = Rage, Frame 4 = Stun BSOD X_X
  const boss = k.add([
    k.sprite("doyen-sheet", { frame: 3 }),
    k.pos(ARENA_W / 2, 200),
    k.scale(1.65),
    k.anchor("center"),
    k.color(255, 255, 255),
    k.opacity(1),
    k.area({ shape: new k.Rect(k.vec2(0, 4), 56, 72) }),
    k.z(40),
    "doyen-boss",
  ]);

  const leftHand = k.add([
    k.sprite("doyen-hand"),
    k.pos(boss.pos.x - 86, boss.pos.y + 16),
    k.scale(1.5),
    k.anchor("center"),
    k.z(41),
  ]);

  const rightHand = k.add([
    k.sprite("doyen-hand"),
    k.pos(boss.pos.x + 86, boss.pos.y + 16),
    k.scale(1.5),
    k.anchor("center"),
    k.z(41),
  ]);
  rightHand.flipX = true;

  spawnFloatingText(
    k,
    k.vec2(ARENA_W / 2, 110),
    "PHASE FINALE : SOUTENANCE ULTIME !",
    [253, 224, 71],
    20,
  );

  const applyStun = (duration = 3.0) => {
    if (bossState.defeated) return;
    bossState.stunTimer = Math.max(bossState.stunTimer, duration);
    boss.frame = 4;
    boss.color = k.rgb(186, 230, 253);
    spawnImpactRing(k, boss.pos, [125, 211, 252]);
    spawnFloatingText(k, boss.pos.add(0, -68), "BSOD STUN ! DÉGÂTS x2", [125, 211, 252], 18);
    triggerArenaShake(k, 8);
  };

  const triggerDefeatSequence = () => {
    if (bossState.defeated) return;
    bossState.defeated = true;
    bossState.active = false;
    state.bossHp = 0;

    for (const haz of k.get("boss-hazard")) {
      if (haz.exists()) k.destroy(haz);
    }
    for (const orb of k.get("boss-parry-orb")) {
      if (orb.exists()) k.destroy(orb);
    }

    playBossSfx("victory", 0.9);
    triggerArenaShake(k, 10);
    spawnConfettiBurst(k, boss.pos, 48);
    spawnFloatingText(k, boss.pos.add(0, -40), "404 VAINCU ! DIPLÔMÉ !", [253, 224, 71], 22);
    boss.frame = 4;
    callbacks.syncHud();

    k.wait(1.35, () => {
      if (leftHand.exists()) k.destroy(leftHand);
      if (rightHand.exists()) k.destroy(rightHand);
      if (boss.exists()) k.destroy(boss);
      callbacks.onVictory();
    });
  };

  boss.takeBossDamage = (rawDmg, isSuper = false) => {
    if (bossState.defeated || !bossState.active) return;
    const stunMult = bossState.stunTimer > 0 ? 2 : 1;
    const totalDmg = Math.round(rawDmg * stunMult);
    state.bossHp = Math.max(0, state.bossHp - totalDmg);
    state.score += isSuper ? 120 : 25 * stunMult;
    callbacks.onBossHpNetworkSync?.(state.bossHp);

    boss.color = k.rgb(255, 130, 130);
    k.wait(0.08, () => {
      if (!boss.exists() || bossState.defeated) return;
      boss.color = resolveBossRestColor(k, bossState, state);
    });

    const label = isSuper ? `SUPER -${totalDmg}!` : `-${totalDmg}`;
    const col = stunMult > 1 || isSuper ? [253, 224, 71] : [255, 255, 255];
    spawnFloatingText(k, boss.pos.add(k.rand(-28, 28), -52), label, col, isSuper ? 20 : 15);
    callbacks.syncHud();

    if (state.bossHp <= 0) {
      triggerDefeatSequence();
    }
  };

  const spawnEctsPickup = () => {
    if (k.get("ects-pickup").length >= 2) return;
    const plat = ARENA_PLATFORMS[Math.floor(Math.random() * ARENA_PLATFORMS.length)];
    const px = plat.x + plat.w / 2;
    const py = plat.y - 26;
    const coin = k.add([
      k.sprite("ects-coin"),
      k.pos(px, py),
      k.scale(1.3),
      k.anchor("center"),
      k.area(),
      k.z(38),
      "ects-pickup",
    ]);
    let t = 0;
    coin.onUpdate(() => {
      t += k.dt();
      coin.pos.y = py + Math.sin(t * 4) * 5;
    });
  };

  const dispatchNextPattern = (enraged) => {
    const idx = bossState.patternCursor % 4;
    bossState.patternCursor += 1;

    if (idx === 0) {
      launchStampRain(k, bossState, enraged);
    } else if (idx === 1) {
      launchShockwave(k, boss, bossState, enraged);
    } else if (idx === 2) {
      launchQualityGateLaser(k, bossState, enraged);
    } else {
      launchBugVolleyWithParry(
        k,
        boss,
        player,
        bossState,
        () => {
          boss.takeBossDamage(65, true);
          applyStun(3.0);
        },
        enraged,
      );
    }
  };

  boss.onUpdate(() => {
    if (bossState.defeated || !bossState.active || state.paused) return;
    const dt = k.dt();
    const enraged = state.bossHp <= state.bossMaxHp * 0.1;

    // État étourdi (Stun BSOD)
    if (bossState.stunTimer > 0) {
      bossState.stunTimer = Math.max(0, bossState.stunTimer - dt);
      boss.pos.y = k.lerp(boss.pos.y, FLOOR_Y - 125, dt * 4);
      leftHand.pos = boss.pos.add(-78, 30);
      rightHand.pos = boss.pos.add(78, 30);
      if (bossState.stunTimer === 0) {
        boss.frame = 3;
        boss.color = k.rgb(255, 255, 255);
      }
      return;
    }

    // Flottement latéral fluide au-dessus de l'arène
    bossState.moveTime += dt * (enraged ? 1.35 : 0.95);
    const targetX = ARENA_W / 2 + Math.sin(bossState.moveTime) * 290;
    const targetY = 205 + Math.cos(bossState.moveTime * 1.7) * 32;
    boss.pos.x = k.lerp(boss.pos.x, targetX, dt * 3.5);
    boss.pos.y = k.lerp(boss.pos.y, targetY, dt * 3.5);

    leftHand.pos = boss.pos.add(-84, 14 + Math.sin(bossState.moveTime * 3) * 8);
    rightHand.pos = boss.pos.add(84, 14 + Math.cos(bossState.moveTime * 3) * 8);

    // Cycle des 4 patterns
    bossState.attackTimer -= dt;
    if (bossState.attackTimer <= 0) {
      dispatchNextPattern(enraged);
      bossState.attackTimer = enraged ? 1.85 : 2.55;
    }

    // Apparition périodique des pièces ECTS
    bossState.ectsSpawnTimer -= dt;
    if (bossState.ectsSpawnTimer <= 0) {
      spawnEctsPickup();
      bossState.ectsSpawnTimer = 4.6;
    }
  });

  return boss;
}
