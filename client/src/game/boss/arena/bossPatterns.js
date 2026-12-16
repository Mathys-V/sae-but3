import { ARENA_W, FLOOR_Y, LEFT_WALL, RIGHT_WALL } from "./bossArenaConfig.js";
import { sanitizeKaplayText, spawnFloatingText, spawnImpactRing, triggerArenaShake } from "./arenaEffects.js";
import { playBossSfx } from "../bossAudio.js";

function spawnTelegraphRect(k, x, y, w, h, rgb, duration) {
  const warn = k.add([
    k.rect(w, h),
    k.pos(x, y),
    k.anchor("center"),
    k.color(rgb[0], rgb[1], rgb[2]),
    k.opacity(0.32),
    k.outline(2, k.rgb(254, 226, 226)),
    k.z(35),
  ]);
  let timer = 0;
  warn.onUpdate(() => {
    timer += k.dt();
    warn.opacity = 0.22 + Math.abs(Math.sin(timer * 14)) * 0.28;
    if (timer >= duration && warn.exists()) {
      k.destroy(warn);
    }
  });
  return warn;
}

/**
 * Pattern 1 : Pluie de tampons AJOURNÉ télégraphiés par colonnes au sol.
 */
export function launchStampRain(k, bossState, enraged) {
  const count = enraged ? 4 : 3;
  const step = (RIGHT_WALL - LEFT_WALL) / (count + 1);

  for (let i = 0; i < count; i += 1) {
    const colX = Math.round(LEFT_WALL + step * (i + 1) + k.rand(-38, 38));
    const delay = i * 0.14;

    k.wait(delay, () => {
      if (bossState.defeated || !bossState.active) return;
      spawnTelegraphRect(k, colX, FLOOR_Y - 12, 68, 22, [239, 68, 68], 0.65);

      k.wait(0.65, () => {
        if (bossState.defeated || !bossState.active) return;
        const stamp = k.add([
          k.sprite("stamp-ajourne"),
          k.pos(colX, -40),
          k.scale(1.45),
          k.anchor("center"),
          k.area({ shape: new k.Rect(k.vec2(0, 0), 34, 34) }),
          k.z(55),
          "boss-hazard",
          { damage: 18 },
        ]);

        const fallSpeed = enraged ? 720 : 560;
        let landedAt = 0;
        stamp.onUpdate(() => {
          if (stamp.pos.y < FLOOR_Y - 30) {
            stamp.pos.y += fallSpeed * k.dt();
            if (stamp.pos.y >= FLOOR_Y - 30) {
              stamp.pos.y = FLOOR_Y - 30;
              landedAt = k.time();
              triggerArenaShake(k, 4);
              playBossSfx("hit", 0.55);
              spawnImpactRing(k, k.vec2(colX, FLOOR_Y - 10), [248, 113, 113]);
            }
          } else if (k.time() - landedAt >= 0.45 && stamp.exists()) {
            k.destroy(stamp);
          }
        });
      });
    });
  }
}

/**
 * Pattern 2 : Onde de choc magistrale rasant le sol (à sauter ou éviter sur les pupitres).
 */
export function launchShockwave(k, boss, bossState, enraged) {
  const originX = boss.pos.x;
  spawnTelegraphRect(k, originX, FLOOR_Y - 14, 150, 26, [250, 204, 21], 0.55);
  spawnFloatingText(k, k.vec2(originX, FLOOR_Y - 56), "ONDE MAGISTRALE !", [253, 224, 71], 14);

  k.wait(0.55, () => {
    if (bossState.defeated || !bossState.active) return;
    triggerArenaShake(k, 6);
    playBossSfx("hurt", 0.5);
    const speed = enraged ? 430 : 330;

    for (const dir of [-1, 1]) {
      const wave = k.add([
        k.sprite("wave-shock"),
        k.pos(originX + dir * 20, FLOOR_Y - 22),
        k.scale(1.15),
        k.anchor("center"),
        k.area({ shape: new k.Rect(k.vec2(0, 0), 24, 34) }),
        k.z(55),
        "boss-hazard",
        { damage: 16 },
      ]);
      wave.flipX = dir < 0;
      wave.onUpdate(() => {
        wave.pos.x += dir * speed * k.dt();
        if ((wave.pos.x < LEFT_WALL - 30 || wave.pos.x > RIGHT_WALL + 30) && wave.exists()) {
          k.destroy(wave);
        }
      });
    }
  });
}

/**
 * Pattern 3 : Balayage laser horizontal QUALITY GATE (haut ou bas).
 */
export function launchQualityGateLaser(k, bossState, enraged) {
  const lowLane = Math.random() < 0.5;
  const laserY = lowLane ? FLOOR_Y - 38 : 458;
  const warnText = lowLane
    ? "LASER BAS : MONTEZ SUR LES PUPITRES !"
    : "LASER MILIEU : RESTEZ AU SOL OU AU SOMMET !";

  spawnTelegraphRect(k, ARENA_W / 2, laserY, ARENA_W - 80, 12, [244, 63, 94], 0.78);
  const label = k.add([
    k.text(sanitizeKaplayText(warnText), { font: "Silkscreen", size: 13 }),
    k.pos(ARENA_W / 2, laserY - 22),
    k.anchor("center"),
    k.color(254, 205, 211),
    k.z(70),
  ]);

  k.wait(0.78, () => {
    if (label.exists()) k.destroy(label);
    if (bossState.defeated || !bossState.active) return;
    triggerArenaShake(k, 7);
    playBossSfx("wrong", 0.65);

    const beam = k.add([
      k.rect(ARENA_W - 70, enraged ? 34 : 28),
      k.pos(ARENA_W / 2, laserY),
      k.anchor("center"),
      k.color(225, 29, 72),
      k.outline(3, k.rgb(255, 241, 242)),
      k.area(),
      k.z(56),
      "boss-hazard",
      { damage: 22 },
    ]);
    const coreBeam = k.add([
      k.rect(ARENA_W - 74, 8),
      k.pos(ARENA_W / 2, laserY),
      k.anchor("center"),
      k.color(255, 241, 242),
      k.z(57),
    ]);
    const leftEmitter = k.add([
      k.sprite("orb-glitch-404"),
      k.pos(LEFT_WALL - 4, laserY),
      k.anchor("center"),
      k.scale(1.3),
      k.z(58),
    ]);
    const rightEmitter = k.add([
      k.sprite("orb-glitch-404"),
      k.pos(RIGHT_WALL + 4, laserY),
      k.anchor("center"),
      k.scale(1.3),
      k.z(58),
    ]);

    k.wait(0.45, () => {
      if (beam.exists()) k.destroy(beam);
      if (coreBeam.exists()) k.destroy(coreBeam);
      if (leftEmitter.exists()) k.destroy(leftEmitter);
      if (rightEmitter.exists()) k.destroy(rightEmitter);
    });
  });
}

/**
 * Pattern 4 : Salve d'orbes 404 + 1 Orbe Doré parable qui étourdit (STUN) Le Doyen 404.
 */
export function launchBugVolleyWithParry(
  k,
  boss,
  player,
  bossState,
  onParryHitBoss,
  enraged,
  parryCount = 1,
) {
  const origin = k.vec2(boss.pos.x, boss.pos.y + 10);
  const target = player?.pos ? k.vec2(player.pos.x, player.pos.y) : k.vec2(ARENA_W / 2, FLOOR_Y - 40);
  const baseAngle = Math.atan2(target.y - origin.y, target.x - origin.x);
  const useWideFan = enraged || parryCount >= 2;
  const offsets = useWideFan ? [-0.36, -0.18, 0, 0.18, 0.36] : [-0.26, 0, 0.26];
  const parryIndices =
    parryCount >= 2 && offsets.length >= 5
      ? new Set([1, 3])
      : new Set([Math.floor(offsets.length / 2)]);
  const orbSpeed = enraged ? 310 : 255;

  offsets.forEach((deltaAngle, idx) => {
    const ang = baseAngle + deltaAngle;
    const isParryOrb = parryIndices.has(idx);
    const vx = Math.cos(ang) * orbSpeed;
    const vy = Math.sin(ang) * orbSpeed;

    const orb = k.add([
      k.sprite(isParryOrb ? "orb-parry-gold" : "orb-glitch-404"),
      k.pos(origin.x, origin.y),
      k.anchor("center"),
      k.scale(isParryOrb ? 1.2 : 1.05),
      k.rotate(0),
      k.area({
        shape: new k.Rect(k.vec2(0, 0), isParryOrb ? 24 : 18, isParryOrb ? 24 : 18),
      }),
      k.z(58),
      isParryOrb ? "boss-parry-orb" : "boss-hazard",
      {
        damage: isParryOrb ? 14 : 15,
        parried: false,
      },
    ]);

    orb.onUpdate(() => {
      const dt = k.dt();
      orb.angle += (isParryOrb ? 160 : 240) * dt;
      if (orb.parried) return;
      orb.pos.x += vx * dt;
      orb.pos.y += vy * dt;
      if (
        (orb.pos.x < 10 || orb.pos.x > ARENA_W - 10 || orb.pos.y < 10 || orb.pos.y > FLOOR_Y + 40) &&
        orb.exists()
      ) {
        k.destroy(orb);
      }
    });

    if (isParryOrb) {
      orb.reflectToBoss = () => {
        if (orb.parried || !orb.exists()) return;
        orb.parried = true;
        playBossSfx("special", 0.85);
        spawnImpactRing(k, orb.pos, [253, 224, 71]);
        spawnFloatingText(k, orb.pos.add(0, -18), "PARÉ !", [253, 224, 71], 16);

        orb.onUpdate(() => {
          if (!boss.exists() || bossState.defeated) {
            if (orb.exists()) k.destroy(orb);
            return;
          }
          const dir = boss.pos.sub(orb.pos);
          const dist = dir.len();
          if (dist < 42) {
            k.destroy(orb);
            onParryHitBoss();
            return;
          }
          const step = dir.unit().scale(680 * k.dt());
          orb.pos = orb.pos.add(step);
        });
      };
    }
  });
}

/**
 * Pattern 5 : Drones traqueurs « Bug 500 » destructibles (peuvent lâcher un jeton ECTS).
 */
export function launchTrackerBugs(k, boss, player, bossState, onSpawnEctsAt, enraged) {
  const count = enraged ? 3 : 2;
  const speed = enraged ? 155 : 135;

  const offsets = [-74, 74, 0];
  for (let i = 0; i < count; i += 1) {
    const offsetX = offsets[i] ?? 0;
    const drone = k.add([
      k.sprite("mine"),
      k.pos(boss.pos.x + offsetX, boss.pos.y + 32),
      k.scale(1.35),
      k.anchor("center"),
      k.color(255, 130, 145),
      k.opacity(1),
      k.area({ shape: new k.Rect(k.vec2(0, 0), 22, 22) }),
      k.z(56),
      "boss-drone",
      "boss-hazard",
      { damage: 14, hp: 26 },
    ]);

    let age = 0;
    drone.onUpdate(() => {
      if (bossState.defeated || !bossState.active) {
        if (drone.exists()) k.destroy(drone);
        return;
      }
      const dt = k.dt();
      age += dt;
      if (age >= 6.8 && drone.exists()) {
        k.destroy(drone);
        return;
      }
      if (!player?.pos) return;
      const dir = player.pos.sub(drone.pos);
      if (dir.len() > 6) {
        drone.pos = drone.pos.add(dir.unit().scale(speed * dt));
      }
    });

    drone.hitDrone = (dmg) => {
      if (!drone.exists()) return;
      drone.hp -= dmg;
      drone.color = k.rgb(255, 255, 255);
      k.wait(0.07, () => {
        if (drone.exists()) drone.color = k.rgb(255, 130, 145);
      });
      if (drone.hp <= 0) {
        const dropPos = k.vec2(drone.pos.x, drone.pos.y);
        k.destroy(drone);
        playBossSfx("special", 0.55);
        spawnImpactRing(k, dropPos, [244, 114, 182]);
        onSpawnEctsAt?.(dropPos);
      }
    };
  }
}
