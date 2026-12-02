import {
  ARENA_H,
  ARENA_W,
  FLOOR_Y,
  LEFT_WALL,
  PHASE3_BEACON_POSITIONS,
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
      state.o2 = Math.min(state.maxO2, state.o2 + 38);
      cooldown = 2.4;
      playBossSfx("correct", 0.55);
      spawnFloatingText(k, player.pos.add(0, -24), "+38 AIR", [103, 232, 249], 14);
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
    jelly.pos.y = baseY + Math.sin(t * 2.5) * 28;
    if (jelly.pos.x < LEFT_WALL + 40) dir = 1;
    if (jelly.pos.x > RIGHT_WALL - 40) dir = -1;
  });
}

/**
 * Phase 3A : Amphithéâtre Inondé (50 % -> 25 % PV du Boss).
 * Détruire les 3 Balises Abyssales vide l'eau et déclenche directement la Phase 4.
 */
export function startPhase3Flood(k, state, player, callbacks) {
  player.setPhysicsMode("swim");
  player.pos = k.vec2(ARENA_W * 0.25, FLOOR_Y - 90);

  const p3State = {
    finished: false,
    sonarTimer: 2.2,
    o2SyncAcc: 0,
  };

  // Filtre d'eau translucide bleu-nuit couvrant l'amphithéâtre
  const waterOverlay = k.add([
    k.rect(ARENA_W, ARENA_H - 96),
    k.pos(0, 96),
    k.color(14, 116, 144),
    k.opacity(0.3),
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

  // Le Doyen 404 version Sonar sous bouclier pendant la Phase 3
  const shieldBoss = k.add([
    k.sprite("doyen-sheet", { frame: 2 }),
    k.pos(ARENA_W / 2, 190),
    k.scale(1.5),
    k.anchor("center"),
    k.z(36),
    "phase3-prop",
  ]);

  spawnFloatingText(
    k,
    k.vec2(ARENA_W / 2, 118),
    "AMPHI INONDÉ ! DÉTRUISEZ LES 3 BALISES",
    [103, 232, 249],
    17,
  );

  // 2 stations d'oxygène + 2 méduses patrouilleuses
  spawnAirStation(k, player, 180, state, callbacks.syncHud);
  spawnAirStation(k, player, 844, state, callbacks.syncHud);
  spawnSwimHazard(k, 320, 390, 120);
  spawnSwimHazard(k, 700, 480, -135);

  let remainingBeacons = PHASE3_BEACON_POSITIONS.length;
  const beaconDamageChunk = Math.max(1, Math.round((state.bossMaxHp * 0.25) / 3));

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
    state.score += 350;
    playBossSfx("phaseChange", 0.85);
    triggerArenaShake(k, 7);
    spawnFloatingText(k, k.vec2(ARENA_W / 2, 220), "EAU VIDANGÉE ! +20 PV", [110, 231, 183], 20);
    callbacks.onPhase3Complete();
  };

  for (const posCfg of PHASE3_BEACON_POSITIONS) {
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
      { hp: 72 },
    ]);

    let floatT = 0;
    beacon.onUpdate(() => {
      floatT += k.dt();
      beacon.pos.y = posCfg.y + Math.sin(floatT * 3 + posCfg.x) * 6;
    });

    beacon.hitBeacon = (dmg) => {
      if (p3State.finished || !beacon.exists()) return;
      beacon.hp -= dmg;
      state.score += 15;
      beacon.color = k.rgb(255, 160, 160);
      k.wait(0.08, () => {
        if (beacon.exists()) beacon.color = k.rgb(255, 255, 255);
      });

      if (beacon.hp <= 0) {
        const hitPos = k.vec2(beacon.pos.x, beacon.pos.y);
        k.destroy(beacon);
        remainingBeacons -= 1;
        state.bossHp = Math.max(
          Math.round(state.bossMaxHp * 0.25),
          state.bossHp - beaconDamageChunk,
        );
        state.score += 200;
        playBossSfx("special", 0.75);
        spawnImpactRing(k, hitPos, [103, 232, 249]);
        spawnFloatingText(k, hitPos, "BALISE DÉTRUITE !", [253, 224, 71], 16);
        callbacks.syncHud();
        if (remainingBeacons <= 0) {
          completePhase3();
        }
      }
    };
  }

  const fireBossSonarOrbs = () => {
    if (!shieldBoss.exists() || !player.pos) return;
    const baseAngle = Math.atan2(player.pos.y - shieldBoss.pos.y, player.pos.x - shieldBoss.pos.x);
    for (const offset of [-0.25, 0, 0.25]) {
      const ang = baseAngle + offset;
      const vx = Math.cos(ang) * 235;
      const vy = Math.sin(ang) * 235;
      const waveOrb = k.add([
        k.circle(9),
        k.pos(shieldBoss.pos.x, shieldBoss.pos.y + 12),
        k.anchor("center"),
        k.color(56, 189, 248),
        k.outline(2, k.rgb(224, 242, 254)),
        k.area(),
        k.z(42),
        "boss-hazard",
        "phase3-prop",
        { damage: 14 },
      ]);
      waveOrb.onUpdate(() => {
        waveOrb.pos.x += vx * k.dt();
        waveOrb.pos.y += vy * k.dt();
        if (
          (waveOrb.pos.x < 10 || waveOrb.pos.x > ARENA_W - 10 || waveOrb.pos.y > ARENA_H) &&
          waveOrb.exists()
        ) {
          k.destroy(waveOrb);
        }
      });
    }
  };

  waterOverlay.onUpdate(() => {
    if (p3State.finished || state.paused) return;
    const dt = k.dt();
    waterSurface.pos.y = 96 + Math.sin(k.time() * 3) * 3;
    if (shieldBoss.exists()) {
      shieldBoss.pos.x = ARENA_W / 2 + Math.sin(k.time() * 1.1) * 140;
    }

    // Consommation douce d'O2
    state.o2 = Math.max(0, state.o2 - 3.6 * dt);
    if (state.o2 <= 0) {
      p3State.o2SyncAcc += dt;
      if (p3State.o2SyncAcc >= 1.0) {
        p3State.o2SyncAcc = 0;
        player.takeDamage(10);
      }
    }

    p3State.sonarTimer -= dt;
    if (p3State.sonarTimer <= 0) {
      fireBossSonarOrbs();
      p3State.sonarTimer = 3.1;
    }

    callbacks.syncHudThrottled();
  });
}
