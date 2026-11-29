import { spawnLootItem } from "../entities/items.js";
import { stats, triggerNotification } from "../entities/stats.js";
import { spawnFloatingText, triggerScreenShake } from "../core/effects.js";
import { getEffectiveSfxVolume } from "../../../store/audioSettingsStore.js";

/**
 * Générateur pseudo-aléatoire déterministe (Mulberry32) pour garantir
 * une disposition d'obstacles cohérente, navigable et reproductible.
 */
function createSeededRng(seed) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function isProtectedZone(x, y) {
  // Protège le couloir de descente sous la barque et l'arène du Boss Requin
  if (Math.abs(x) < 550 && y < 550) return true;
  if (Math.abs(x) < 620 && Math.abs(y - 10500) < 520) return true;
  return false;
}

function playSfxSafe(k, name, scale = 0.75) {
  try {
    const vol = getEffectiveSfxVolume(scale);
    if (vol > 0) k.play(name, { volume: vol });
  } catch {
    /* ignore */
  }
}

/**
 * Crée un rocher solide bloquant au niveau du joueur (relief de navigation).
 */
function spawnBlockingRock(k, x, y, spriteName, scaleVal) {
  k.add([
    k.sprite(spriteName),
    k.pos(x, y),
    k.scale(scaleVal),
    k.anchor("center"),
    k.area({ scale: 0.72 }),
    k.z(2),
    "solid",
    "obstacle-rock",
  ]);
}

/**
 * Crée un obstacle dangereux environnemental (oursin/corail urticant, fissure brûlante ou cristal toxique).
 */
function spawnHazardObstacle(k, x, y, config) {
  const { damage, color, glowColor, label } = config;
  const base = k.add([
    k.circle(20),
    k.pos(x, y),
    k.anchor("center"),
    k.color(...color),
    k.outline(3, k.rgb(...glowColor)),
    k.area({ shape: new k.Rect(k.vec2(0, 0), 34, 34) }),
    k.z(4),
    "hazard",
    { damage, hazardLabel: label },
  ]);

  // Pointes visuelles en croix pixel art pour rendre le danger immédiatement identifiable
  const spikes = k.add([
    k.rect(48, 8),
    k.pos(x, y),
    k.anchor("center"),
    k.color(...glowColor),
    k.rotate(45),
    k.z(3),
  ]);
  const spikes2 = k.add([
    k.rect(48, 8),
    k.pos(x, y),
    k.anchor("center"),
    k.color(...glowColor),
    k.rotate(-45),
    k.z(3),
  ]);

  base.onUpdate(() => {
    const pulse = 0.78 + 0.22 * Math.sin(k.time() * 4 + x * 0.01);
    base.opacity = pulse;
    spikes.opacity = pulse;
    spikes2.opacity = pulse;
  });
}

/**
 * Crée un obstacle destructible au harpon (caisse d'épave / amphore) contenant du loot ou de l'or.
 */
function spawnBreakableCrate(k, player, x, y, zoneIndex) {
  const lootPoolByZone = {
    1: ["anguille_meat", "jelly_filament", "turtle_shell"],
    2: ["pieuvre_tentacle", "lantern", "magic_pearl"],
    3: ["trident_tip", "magic_pearl", "shark_tooth"],
  };
  const goldBonus = zoneIndex * 18;
  let hp = zoneIndex === 1 ? 25 : zoneIndex * 30;

  const crate = k.add([
    k.rect(44, 44, { radius: 4 }),
    k.pos(x, y),
    k.anchor("center"),
    k.color(120, 74, 32),
    k.outline(3, k.rgb(245, 185, 66)),
    k.area(),
    k.z(5),
    "solid",
    "breakable",
  ]);

  const band = k.add([
    k.rect(36, 8),
    k.pos(x, y),
    k.anchor("center"),
    k.color(245, 185, 66),
    k.z(6),
  ]);

  crate.hitByHarpoon = (dmg) => {
    if (!crate.exists()) return;
    hp -= dmg;
    spawnFloatingText(k, crate.pos, `-${dmg}`, [253, 224, 71]);
    crate.color = k.rgb(190, 125, 60);
    k.wait(0.1, () => {
      if (crate.exists()) crate.color = k.rgb(120, 74, 32);
    });

    if (hp <= 0) {
      const dropPos = k.vec2(crate.pos.x, crate.pos.y);
      k.destroy(band);
      k.destroy(crate);
      player?.invalidateSolidsCache?.();
      playSfxSafe(k, "sfx-chest", 0.7);
      triggerScreenShake(k, 3);

      const pool = lootPoolByZone[zoneIndex] || lootPoolByZone[1];
      const picked = pool[Math.floor(Math.random() * pool.length)];
      spawnLootItem(k, dropPos, picked);
      stats.coins = (stats.coins || 0) + goldBonus;
      spawnFloatingText(k, dropPos.add(0, -18), `+${goldBonus} OR`, [250, 204, 21]);
      window.dispatchEvent(new CustomEvent("plongee-inventory-updated"));
    }
  };
}

/**
 * Crée un geyser naturel de bulles d'air (Zones 2 & 3) redonnant +12 s d'air.
 */
function spawnAirGeyser(k, player, x, y) {
  const COOLDOWN = 15;
  const AIR_GAIN = 12;
  let cooldownLeft = 0;

  const vent = k.add([
    k.rect(52, 18, { radius: 4 }),
    k.pos(x, y),
    k.anchor("center"),
    k.color(30, 64, 96),
    k.outline(2, k.rgb(56, 189, 248)),
    k.area({ shape: new k.Rect(k.vec2(0, -45), 52, 95) }),
    k.z(4),
    "air-geyser",
  ]);

  const bubbleCol = k.add([
    k.rect(28, 86, { radius: 12 }),
    k.pos(x, y - 48),
    k.anchor("center"),
    k.color(125, 211, 252),
    k.opacity(0.45),
    k.z(3),
  ]);

  vent.onUpdate(() => {
    if (cooldownLeft > 0) {
      cooldownLeft = Math.max(0, cooldownLeft - k.dt());
      bubbleCol.opacity = 0.08;
      return;
    }
    bubbleCol.opacity = 0.35 + 0.2 * Math.sin(k.time() * 6 + x);

    if (player?.pos && player.pos.dist(vent.pos.add(0, -35)) < 54 && stats.o2 < stats.maxO2) {
      stats.o2 = Math.min(stats.maxO2, stats.o2 + AIR_GAIN);
      cooldownLeft = COOLDOWN;
      playSfxSafe(k, "sfx-loot", 0.65);
      spawnFloatingText(k, player.pos, `+${AIR_GAIN}s AIR`, [125, 211, 252]);
      triggerNotification(`Poche de bulles : +${AIR_GAIN}s d'air !`, [56, 189, 248], 2.2);
    }
  });
}

/**
 * Crée un coffre au trésor englouti ouvrable au contact ou au coup de harpon.
 */
function spawnTreasureChest(k, player, x, y, zoneIndex) {
  const rewardGold = zoneIndex === 1 ? 35 : zoneIndex === 2 ? 60 : 95;
  let opened = false;

  const chest = k.add([
    k.rect(46, 32, { radius: 4 }),
    k.pos(x, y),
    k.anchor("center"),
    k.color(180, 118, 24),
    k.outline(3, k.rgb(253, 224, 71)),
    k.area(),
    k.z(5),
    "treasure-chest",
  ]);

  const lock = k.add([
    k.rect(10, 12),
    k.pos(x, y + 2),
    k.anchor("center"),
    k.color(254, 240, 138),
    k.z(6),
  ]);

  const openChest = () => {
    if (opened || !chest.exists()) return;
    opened = true;
    const pos = k.vec2(chest.pos.x, chest.pos.y);
    k.destroy(lock);
    k.destroy(chest);
    stats.coins = (stats.coins || 0) + rewardGold;
    playSfxSafe(k, "sfx-chest", 0.85);
    spawnFloatingText(k, pos, `COFFRE +${rewardGold} OR !`, [253, 224, 71]);
    triggerNotification(`Coffre englouti ouvert : +${rewardGold} Or !`, [250, 204, 21], 2.8);
    window.dispatchEvent(new CustomEvent("plongee-inventory-updated"));
  };

  chest.hitByHarpoon = openChest;
  chest.onUpdate(() => {
    const glow = 0.8 + 0.2 * Math.sin(k.time() * 4 + y);
    chest.opacity = glow;
    if (player?.pos && player.pos.dist(chest.pos) < 46) {
      openChest();
    }
  });
}

/**
 * Peuple les 3 zones avec des obstacles physiques au niveau du joueur :
 * reliefs bloquants, dangers environnementaux, caisses destructibles à loot,
 * geysers de bulles d'air (Zones 2 & 3) et coffres au trésor.
 *
 * @param {import("kaplay").KaplayCtx} k - Contexte Kaplay.
 * @param {import("kaplay").GameObj} player - Entité joueur.
 */
export function setupInteractiveObstacles(k, player) {
  const rng = createSeededRng(20261214);
  const randRange = (min, max) => min + rng() * (max - min);

  const zones = [
    {
      index: 1,
      minY: 500,
      maxY: 2800,
      rockSprite: "obs-rock-z1",
      rockCount: 16,
      hazardCount: 10,
      crateCount: 10,
      chestCount: 3,
      geyserCount: 0,
      hazard: { damage: 8, color: [134, 25, 143], glowColor: [244, 114, 182], label: "Corail urticant" },
    },
    {
      index: 2,
      minY: 3250,
      maxY: 6750,
      rockSprite: "obs-rock-z2",
      rockCount: 18,
      hazardCount: 12,
      crateCount: 10,
      chestCount: 3,
      geyserCount: 8,
      hazard: { damage: 14, color: [180, 52, 20], glowColor: [251, 146, 60], label: "Fissure brûlante" },
    },
    {
      index: 3,
      minY: 7300,
      maxY: 11200,
      rockSprite: "obs-rock-z3",
      rockCount: 16,
      hazardCount: 12,
      crateCount: 8,
      chestCount: 3,
      geyserCount: 8,
      hazard: { damage: 22, color: [88, 28, 135], glowColor: [192, 132, 252], label: "Cristal abyssal" },
    },
  ];

  const pickPos = (minY, maxY) => {
    for (let i = 0; i < 15; i++) {
      const x = randRange(-7200, 7200);
      const y = randRange(minY, maxY);
      if (!isProtectedZone(x, y)) return { x, y };
    }
    return { x: 1400, y: (minY + maxY) / 2 };
  };

  for (const z of zones) {
    for (let i = 0; i < z.rockCount; i++) {
      const p = pickPos(z.minY, z.maxY);
      spawnBlockingRock(k, p.x, p.y, z.rockSprite, randRange(1.4, 2.2));
    }
    for (let i = 0; i < z.hazardCount; i++) {
      const p = pickPos(z.minY, z.maxY);
      spawnHazardObstacle(k, p.x, p.y, z.hazard);
    }
    for (let i = 0; i < z.crateCount; i++) {
      const p = pickPos(z.minY, z.maxY);
      spawnBreakableCrate(k, player, p.x, p.y, z.index);
    }
    for (let i = 0; i < z.chestCount; i++) {
      const p = pickPos(z.minY, z.maxY);
      spawnTreasureChest(k, player, p.x, p.y, z.index);
    }
    for (let i = 0; i < z.geyserCount; i++) {
      const p = pickPos(z.minY, z.maxY);
      spawnAirGeyser(k, player, p.x, p.y);
    }
  }
}
