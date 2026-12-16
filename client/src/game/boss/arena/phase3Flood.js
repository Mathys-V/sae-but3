import {
  ARENA_H,
  ARENA_W,
  FLOOR_Y,
  LEFT_WALL,
  PHASE3_WAVE1_BEACONS,
  PHASE3_WAVE2_BEACONS,
  RIGHT_WALL,
} from "./bossArenaConfig.js";
import { spawnFloatingText, spawnImpactRing, triggerArenaShake } from "./arenaEffects.js";
import { playBossSfx } from "../bossAudio.js";

function spawnAirStation(k, player, x, state, syncHud) {
  const vent = k.add([
    k.sprite("obs-air-vent"),
    k.pos(x, FLOOR_Y - 16),
    k.scale(1.5),
    k.anchor("center"),
    k.z(22),
    "phase3-prop",
  ]);
  const bubbles = k.add([
    k.sprite("obs-bubbles"),
    k.pos(x, FLOOR_Y - 56),
    k.scale(1.8),
    k.anchor("center"),
    k.opacity(0.9),
    k.z(23),
    "phase3-prop",
  ]);
  bubbles.play("rise");

  let cooldown = 0;
  vent.onUpdate(() => {
    if (state.paused) return;
    cooldown = Math.max(0, cooldown - k.dt());
    bubbles.opacity = cooldown > 0 ? 0.25 : 0.9;
    if (cooldown === 0 && player.pos.dist(vent.pos) < 58 && state.o2 < state.maxO2) {
      state.o2 = Math.min(state.maxO2, state.o2 + 44);
      cooldown = 2.2;
      playBossSfx("correct", 0.55);
      spawnFloatingText(k, player.pos.add(0, -24), "+44 AIR", [103, 232, 249], 14);
      syncHud();
    }
  });
}

function spawnSwimHazard(k, x, y, speedX) {
  const jelly = k.add([
    k.sprite("meduse-walk"),
    k.pos(x, y),
    k.scale(1.5),
    k.anchor("center"),
    k.area({ shape: new k.Rect(k.vec2(0, 0), 22, 22) }),
    k.z(35),
    "boss-hazard",
    "phase3-prop",
    { damage: 15 },
  ]);
  jelly.play("walk");

  let dir = speedX >= 0 ? 1 : -1;
  const spd = Math.abs(speedX);
  const baseY = y;
  let t = 0;
  jelly.onUpdate(() => {
    const dt = k.dt();
    t += dt;
    jelly.pos.x += dir * spd * dt;
    jelly.pos.y = baseY + Math.sin(t * 2.5) * 30;
    if (jelly.pos.x < LEFT_WALL + 40) dir = 1;
    if (jelly.pos.x > RIGHT_WALL - 40) dir = -1;
  });
}

function attachBeaconGuard(k, beacon) {
  const guard = k.add([
    k.sprite("mine"),
    k.pos(beacon.pos.x + 54, beacon.pos.y),
    k.scale(1.2),
    k.anchor("center"),
    k.area({ shape: new k.Rect(k.vec2(0, 0), 18, 18) }),
    k.z(39),
    "boss-hazard",
    "phase3-prop",
    { damage: 14 },
  ]);
  let orbitAngle = Math.random() * Math.PI * 2;
  guard.onUpdate(() => {
    if (!beacon.exists()) {
      if (guard.exists()) k.destroy(guard);
      return;
    }
    orbitAngle += k.dt() * 2.4;
    guard.pos.x = beacon.pos.x + Math.cos(orbitAngle) * 56;
    guard.pos.y = beacon.pos.y + Math.sin(orbitAngle) * 56;
  });
  return guard;
}

function spawnBeaconWithHpBar(k, posCfg, state, opts) {
  const beacon = k.add([
    k.sprite("obs-hazard-crystal"),
    k.pos(posCfg.x, posCfg.y),
    k.scale(1.65),
    k.anchor("center"),
    k.color(255, 255, 255),
    k.opacity(1),
    k.area({ shape: new k.Rect(k.vec2(0, 0), 34, 40) }),
    k.z(38),
    "phase3-beacon",
    "phase3-prop",
    { beaconId: opts.beaconId, hp: opts.hp, maxHp: opts.hp },
  ]);

  const barBg = k.add([
    k.rect(38, 6),
    k.pos(posCfg.x, posCfg.y - 34),
    k.anchor("center"),
    k.color(15, 23, 42),
    k.outline(1, k.rgb(103, 232, 249)),
    k.z(40),
    "phase3-prop",
  ]);
  const barFill = k.add([
    k.rect(34, 4),
    k.pos(posCfg.x - 17, posCfg.y - 34),
    k.anchor("left"),
    k.color(56, 189, 248),
    k.z(41),
    "phase3-prop",
  ]);

  const guard = opts.withGuard ? attachBeaconGuard(k, beacon) : null;

  let floatT = 0;
  beacon.onUpdate(() => {
    floatT += k.dt();
    const xSwing = opts.oscillate ? Math.sin(floatT * 1.4 + posCfg.y) * 54 : 0;
    beacon.pos.x = k.clamp(posCfg.x + xSwing, LEFT_WALL + 65, RIGHT_WALL - 65);
    beacon.pos.y = posCfg.y + Math.sin(floatT * 3 + posCfg.x) * 7;

    if (barBg.exists()) {
      barBg.pos.x = beacon.pos.x;
      barBg.pos.y = beacon.pos.y - 34;
    }
    if (barFill.exists()) {
      const ratio = Math.max(0, Math.min(1, beacon.hp / beacon.maxHp));
      barFill.pos.x = beacon.pos.x - 17;
      barFill.pos.y = beacon.pos.y - 34;
      barFill.width = Math.max(1, Math.round(34 * ratio));
    }
  });

  const destroyBeacon = () => {
    if (!beacon.exists()) return;
    const hitPos = k.vec2(beacon.pos.x, beacon.pos.y);
    if (barBg.exists()) k.destroy(barBg);
    if (barFill.exists()) k.destroy(barFill);
    if (guard?.exists?.()) k.destroy(guard);
    k.destroy(beacon);

    state.bossHp = Math.max(
      Math.round(state.bossMaxHp * 0.25),
      state.bossHp - opts.bossDamageChunk,
    );
    state.score += 220;
    playBossSfx("special", 0.75);
    spawnImpactRing(k, hitPos, [103, 232, 249]);
    spawnFloatingText(k, hitPos, "BALISE DÉTRUITE !", [253, 224, 71], 16);
    opts.syncHud();
    opts.onDestroyed();
  };

  beacon.applyRemoteHit = (newHp, destroyed) => {
    if (opts.p3State.finished || !beacon.exists()) return;
    beacon.hp = Math.max(0, Number(newHp) || 0);
    if (destroyed || beacon.hp <= 0) {
      destroyBeacon();
    }
  };

  beacon.hitBeacon = (dmg) => {
    if (opts.p3State.finished || !beacon.exists()) return;
    beacon.hp -= dmg;
    state.score += 12;
    beacon.color = k.rgb(255, 160, 160);
    k.wait(0.08, () => {
      if (beacon.exists()) beacon.color = k.rgb(255, 255, 255);
    });

    const destroyed = beacon.hp <= 0;
    opts.onBeaconHit?.(opts.beaconId, dmg, Math.max(0, beacon.hp), destroyed);
    if (destroyed) {
      destroyBeacon();
    }
  };

  opts.beaconRegistry?.set(opts.beaconId, beacon);
}

function fireSonarFanOrRing(k, shieldBoss, player, patternIdx) {
  if (!shieldBoss.exists() || !player.pos) return;
  const isRing = patternIdx % 2 === 1;
  const angles = isRing
    ? [0, 0.78, 1.57, 2.35, 3.14, 3.92, 4.71, 5.5]
    : [-0.42, -0.21, 0, 0.21, 0.42].map(
        (off) => Math.atan2(player.pos.y - shieldBoss.pos.y, player.pos.x - shieldBoss.pos.x) + off,
      );
  const speed = isRing ? 195 : 235;

  for (const ang of angles) {
    const vx = Math.cos(ang) * speed;
    const vy = Math.sin(ang) * speed;
    const orb = k.add([
      k.sprite("orb-sonar"),
      k.pos(shieldBoss.pos.x, shieldBoss.pos.y + 12),
      k.anchor("center"),
      k.scale(isRing ? 0.95 : 1.1),
      k.rotate(0),
      k.area({ shape: new k.Rect(k.vec2(0, 0), 16, 16) }),
      k.z(42),
      "boss-hazard",
      "phase3-prop",
      { damage: 14 },
    ]);
    orb.onUpdate(() => {
      const dt = k.dt();
      orb.pos.x += vx * dt;
      orb.pos.y += vy * dt;
      orb.angle += 220 * dt;
      if (
        (orb.pos.x < 10 || orb.pos.x > ARENA_W - 10 || orb.pos.y < 40 || orb.pos.y > ARENA_H) &&
        orb.exists()
      ) {
        k.destroy(orb);
      }
    });
  }
}

/**
 * Phase 3A : Amphithéâtre Inondé en 2 vagues (50 % -> 25 % PV du Boss).
 * Détruire les 5 Balises Abyssales (Vague 1 : 2 fixes, Vague 2 : 3 mobiles protégées)
 * vide l'eau et déclenche la Phase 4.
 */
export function startPhase3Flood(k, state, player, callbacks) {
  player.setPhysicsMode("swim");
  player.pos = k.vec2(ARENA_W * 0.25, FLOOR_Y - 90);

  const p3State = {
    finished: false,
    sonarTimer: 2.0,
    sonarPatternIdx: 0,
    o2SyncAcc: 0,
  };

  const waterOverlay = k.add([
    k.rect(ARENA_W, ARENA_H - 96),
    k.pos(0, 96),
    k.color(14, 116, 144),
    k.opacity(0.32),
    k.z(15),
    "phase3-prop",
  ]);
  const waterSurface = k.add([
    k.rect(ARENA_W, 5),
    k.pos(0, 96),
    k.color(125, 211, 252),
    k.opacity(0.75),
    k.z(16),
    "phase3-prop",
  ]);

  const shieldBoss = k.add([
    k.sprite("doyen-sheet", { frame: 2 }),
    k.pos(ARENA_W / 2, 188),
    k.scale(1.5),
    k.anchor("center"),
    k.z(36),
    "phase3-prop",
  ]);

  spawnFloatingText(
    k,
    k.vec2(ARENA_W / 2, 118),
    "AMPHI INONDÉ ! VAGUE 1 : 2 BALISES",
    [103, 232, 249],
    17,
  );

  spawnAirStation(k, player, 180, state, callbacks.syncHud);
  spawnAirStation(k, player, 844, state, callbacks.syncHud);
  spawnSwimHazard(k, 320, 390, 125);
  spawnSwimHazard(k, 700, 480, -140);
  spawnSwimHazard(k, 460, 290, 150);
  spawnSwimHazard(k, 580, 560, -145);

  const extraHazards = callbacks.scaling?.phase3ExtraHazards || 0;
  const extraHazardSpawns = [
    [240, 260, 160],
    [760, 340, -165],
    [500, 440, 175],
  ];
  for (let i = 0; i < Math.min(extraHazards, extraHazardSpawns.length); i += 1) {
    const [hx, hy, hs] = extraHazardSpawns[i];
    spawnSwimHazard(k, hx, hy, hs);
  }

  const beaconHpMult = callbacks.scaling?.phase3BeaconHpMult || 1.0;
  const beaconRegistry = new Map();
  callbacks.onRemoteBeaconRegister?.((data) => {
    const target = beaconRegistry.get(data?.beaconId);
    target?.applyRemoteHit?.(data.newHp, data.destroyed);
  });

  const totalBeacons = PHASE3_WAVE1_BEACONS.length + PHASE3_WAVE2_BEACONS.length;
  const bossDamageChunk = Math.max(1, Math.round((state.bossMaxHp * 0.25) / totalBeacons));

  const completePhase3 = () => {
    if (p3State.finished) return;
    p3State.finished = true;

    for (const prop of k.get("phase3-prop")) {
      if (prop.exists()) k.destroy(prop);
    }
    for (const haz of k.get("boss-hazard")) {
      if (haz.exists()) k.destroy(haz);
    }

    state.bossHp = Math.round(state.bossMaxHp * 0.25);
    state.o2 = state.maxO2;
    state.playerHp = Math.min(state.playerMaxHp, state.playerHp + 20);
    state.score += 380;
    playBossSfx("phaseChange", 0.85);
    triggerArenaShake(k, 7);
    spawnFloatingText(k, k.vec2(ARENA_W / 2, 220), "EAU VIDANGÉE ! +20 PV", [110, 231, 183], 20);
    callbacks.onPhase3Complete();
  };

  const spawnWave2 = () => {
    let wave2Left = PHASE3_WAVE2_BEACONS.length;
    playBossSfx("phaseChange", 0.7);
    triggerArenaShake(k, 5);
    spawnFloatingText(
      k,
      k.vec2(ARENA_W / 2, 136),
      "VAGUE 2 : 3 BALISES BLINDÉES !",
      [253, 224, 71],
      18,
    );

    PHASE3_WAVE2_BEACONS.forEach((posCfg, idx) => {
      spawnBeaconWithHpBar(k, posCfg, state, {
        beaconId: `w2_${idx}`,
        hp: Math.round(155 * beaconHpMult),
        oscillate: true,
        withGuard: true,
        bossDamageChunk,
        p3State,
        beaconRegistry,
        onBeaconHit: callbacks.onBeaconHit,
        syncHud: callbacks.syncHud,
        onDestroyed: () => {
          wave2Left -= 1;
          if (wave2Left <= 0) completePhase3();
        },
      });
    });
  };

  let wave1Left = PHASE3_WAVE1_BEACONS.length;
  PHASE3_WAVE1_BEACONS.forEach((posCfg, idx) => {
    spawnBeaconWithHpBar(k, posCfg, state, {
      beaconId: `w1_${idx}`,
      hp: Math.round(135 * beaconHpMult),
      oscillate: false,
      withGuard: false,
      bossDamageChunk,
      p3State,
      beaconRegistry,
      onBeaconHit: callbacks.onBeaconHit,
      syncHud: callbacks.syncHud,
      onDestroyed: () => {
        wave1Left -= 1;
        if (wave1Left <= 0) spawnWave2();
      },
    });
  });

  waterOverlay.onUpdate(() => {
    if (p3State.finished || state.paused) return;
    const dt = k.dt();
    waterSurface.pos.y = 96 + Math.sin(k.time() * 3) * 3;
    if (shieldBoss.exists()) {
      shieldBoss.pos.x = ARENA_W / 2 + Math.sin(k.time() * 1.1) * 145;
    }

    state.o2 = Math.max(0, state.o2 - 4.8 * dt);
    if (state.o2 <= 0) {
      p3State.o2SyncAcc += dt;
      if (p3State.o2SyncAcc >= 1.0) {
        p3State.o2SyncAcc = 0;
        player.takeDamage(12);
      }
    }

    p3State.sonarTimer -= dt;
    if (p3State.sonarTimer <= 0) {
      fireSonarFanOrRing(k, shieldBoss, player, p3State.sonarPatternIdx);
      p3State.sonarPatternIdx += 1;
      p3State.sonarTimer = 2.65;
    }

    callbacks.syncHudThrottled();
  });
}
