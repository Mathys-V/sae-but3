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
  launchTrackerBugs,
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

function createEctsCoinAt(k, px, py) {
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
}

function createCoffeeMugOnDesk(k) {
  if (k.get("coffee-pickup").length > 0) return;
  const plat = ARENA_PLATFORMS[Math.floor(Math.random() * ARENA_PLATFORMS.length)];
  const px = plat.x + plat.w / 2;
  const py = plat.y - 24;
  const cup = k.add([
    k.sprite("coffee-mug"),
    k.pos(px, py),
    k.scale(1.35),
    k.anchor("center"),
    k.area({ shape: new k.Rect(k.vec2(0, 0), 20, 20) }),
    k.z(39),
    "coffee-pickup",
  ]);
  let t = 0;
  cup.onUpdate(() => {
    t += k.dt();
    cup.pos.y = py + Math.sin(t * 3.5) * 4;
  });
}

function formatDamageText(totalDmg, firewallProtected, isSuper) {
  if (firewallProtected) return `PARE-FEU -${totalDmg}`;
  if (isSuper) return `SUPER -${totalDmg}!`;
  return `-${totalDmg}`;
}

function computeIncomingDamage(rawDmg, isSuper, bossState) {
  if (bossState.firewallActive && !isSuper) {
    return {
      totalDmg: Math.max(2, Math.round(rawDmg * 0.2)),
      brokeFirewall: false,
      stunMult: 1,
    };
  }
  const brokeFirewall = Boolean(bossState.firewallActive && isSuper);
  const stunMult = bossState.stunTimer > 0 ? 2 : 1;
  return {
    totalDmg: Math.round(rawDmg * stunMult),
    brokeFirewall,
    stunMult,
  };
}

/**
 * Instancie Le Doyen 404 en Phase 4 (combat plateforme 2D classique) avec mains flottantes,
 * Pare-Feu du Jury à mi-phase, Stun BSOD, drones traqueurs, pièces ECTS et cafés de soin.
 */
export function startPhase4DoyenBoss(k, state, player, callbacks) {
  const bossState = {
    active: true,
    defeated: false,
    stunTimer: 0,
    attackTimer: 1.35,
    patternCursor: 0,
    ectsSpawnTimer: 2.8,
    coffeeSpawnTimer: 13.0,
    moveTime: 0,
    firewallTriggered: false,
    firewallActive: false,
  };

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

  let firewallRing = null;

  spawnFloatingText(
    k,
    k.vec2(ARENA_W / 2, 110),
    "PHASE FINALE : SOUTENANCE ULTIME !",
    [253, 224, 71],
    20,
  );

  const destroyFirewallVisual = () => {
    if (firewallRing?.exists?.()) {
      k.destroy(firewallRing);
    }
    firewallRing = null;
  };

  const activateFirewall = () => {
    bossState.firewallTriggered = true;
    bossState.firewallActive = true;
    playBossSfx("phaseChange", 0.8);
    triggerArenaShake(k, 7);
    spawnImpactRing(k, boss.pos, [253, 224, 71]);
    spawnFloatingText(
      k,
      k.vec2(ARENA_W / 2, 130),
      "🛡️ PARE-FEU ! PAREZ L'ORBE DORÉE OU SUPER-TIR [E] !",
      [125, 211, 252],
      16,
    );
    firewallRing = k.add([
      k.circle(64),
      k.pos(boss.pos.x, boss.pos.y),
      k.anchor("center"),
      k.color(56, 189, 248),
      k.opacity(0.24),
      k.outline(3, k.rgb(253, 224, 71)),
      k.z(39),
    ]);
  };

  const applyStun = (duration = 3.2) => {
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
    bossState.firewallActive = false;
    state.bossHp = 0;
    destroyFirewallVisual();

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
    const { totalDmg, brokeFirewall, stunMult } = computeIncomingDamage(rawDmg, isSuper, bossState);

    if (brokeFirewall) {
      bossState.firewallActive = false;
      destroyFirewallVisual();
      applyStun(3.2);
      spawnFloatingText(k, boss.pos.add(0, -90), "💥 PARE-FEU BRISÉ !", [253, 224, 71], 19);
    }

    state.bossHp = Math.max(0, state.bossHp - totalDmg);
    state.score += isSuper ? 140 : 22 * stunMult;
    callbacks.onBossHpNetworkSync?.(state.bossHp);

    if (!bossState.firewallTriggered && state.bossHp > 0 && state.bossHp <= state.bossMaxHp * 0.125) {
      activateFirewall();
    }

    boss.color = k.rgb(255, 130, 130);
    k.wait(0.08, () => {
      if (!boss.exists() || bossState.defeated) return;
      boss.color = resolveBossRestColor(k, bossState, state);
    });

    const label = formatDamageText(totalDmg, bossState.firewallActive && !isSuper, isSuper);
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
    createEctsCoinAt(k, plat.x + plat.w / 2, plat.y - 26);
  };

  const onParryHitBoss = () => {
    boss.takeBossDamage(90, true);
    applyStun(3.2);
  };

  const parryCount = callbacks.scaling?.phase4GoldOrbsCount || 1;
  const pickAggroTarget = (cursor) => {
    const targets = callbacks.getAliveTargets?.() || [];
    if (targets.length === 0) return player;
    return targets[cursor % targets.length] || player;
  };

  callbacks.registerRemoteBossHandler?.((data) => {
    if (data?.defeated || (typeof data?.hp === "number" && data.hp <= 0)) {
      triggerDefeatSequence();
      return;
    }
    if (!bossState.firewallTriggered && state.bossHp > 0 && state.bossHp <= state.bossMaxHp * 0.125) {
      activateFirewall();
    }
  });

  const dispatchNextPattern = (enraged) => {
    const cursor = bossState.patternCursor;
    bossState.patternCursor += 1;
    const aggroTarget = pickAggroTarget(cursor);

    // Pendant le Pare-Feu, on propose souvent l'Orbe Dorée parable pour que le joueur puisse le briser
    if (bossState.firewallActive && cursor % 2 === 1) {
      launchBugVolleyWithParry(k, boss, aggroTarget, bossState, onParryHitBoss, enraged, parryCount);
      return;
    }

    const idx = cursor % 5;
    if (idx === 0) {
      launchStampRain(k, bossState, enraged);
    } else if (idx === 1) {
      launchShockwave(k, boss, bossState, enraged);
    } else if (idx === 2) {
      launchQualityGateLaser(k, bossState, enraged);
    } else if (idx === 3) {
      launchBugVolleyWithParry(k, boss, aggroTarget, bossState, onParryHitBoss, enraged, parryCount);
    } else {
      launchTrackerBugs(
        k,
        boss,
        aggroTarget,
        bossState,
        (pos) => {
          state.score += 35;
          if (Math.random() < 0.65 && k.get("ects-pickup").length < 2) {
            createEctsCoinAt(k, pos.x, Math.min(FLOOR_Y - 30, pos.y));
          }
        },
        enraged,
      );
    }
  };

  boss.onUpdate(() => {
    if (bossState.defeated || !bossState.active || state.paused) return;
    const dt = k.dt();
    const enraged = state.bossHp <= state.bossMaxHp * 0.1;

    if (firewallRing?.exists?.()) {
      firewallRing.pos = boss.pos;
      firewallRing.opacity = 0.18 + Math.abs(Math.sin(k.time() * 5)) * 0.14;
    }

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

    bossState.moveTime += dt * (enraged ? 1.35 : 0.95);
    const targetX = ARENA_W / 2 + Math.sin(bossState.moveTime) * 290;
    const targetY = 205 + Math.cos(bossState.moveTime * 1.7) * 32;
    boss.pos.x = k.lerp(boss.pos.x, targetX, dt * 3.5);
    boss.pos.y = k.lerp(boss.pos.y, targetY, dt * 3.5);

    leftHand.pos = boss.pos.add(-84, 14 + Math.sin(bossState.moveTime * 3) * 8);
    rightHand.pos = boss.pos.add(84, 14 + Math.cos(bossState.moveTime * 3) * 8);

    bossState.attackTimer -= dt;
    if (bossState.attackTimer <= 0) {
      dispatchNextPattern(enraged);
      bossState.attackTimer = enraged ? 1.8 : 2.4;
    }

    bossState.ectsSpawnTimer -= dt;
    if (bossState.ectsSpawnTimer <= 0) {
      spawnEctsPickup();
      bossState.ectsSpawnTimer = bossState.firewallActive ? 3.4 : 4.5;
    }

    bossState.coffeeSpawnTimer -= dt;
    if (bossState.coffeeSpawnTimer <= 0) {
      if (state.playerHp < 85) {
        createCoffeeMugOnDesk(k);
      }
      bossState.coffeeSpawnTimer = 17.0;
    }
  });

  return boss;
}
