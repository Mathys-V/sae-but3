import { spawnLootItem } from "../entities/items.js";
import { stats, triggerNotification } from "../entities/stats.js";
import { spawnFloatingText, triggerScreenShake } from "../core/effects.js";
import { playDiveSfx } from "../core/audio.js";

/**
 * Générateur pseudo-aléatoire déterministe (Mulberry32) pour garantir
 * une disposition cohérente, navigable et reproductible des débris et obstacles.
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
  if (Math.abs(x) < 550 && y < 550) return true;
  if (Math.abs(x) < 620 && Math.abs(y - 10500) < 520) return true;
  return false;
}

/**
 * Débris d'épaves / ruines solides au niveau du joueur (planches, barre, colonne, ancre).
 */
function spawnShipwreckDebris(k, x, y, spriteName, scaleVal, angleDeg) {
  k.add([
    k.sprite(spriteName),
    k.pos(x, y),
    k.scale(scaleVal),
    k.rotate(angleDeg),
    k.anchor("center"),
    k.area({ scale: 0.68 }),
    k.offscreen({ hide: true, distance: 450 }),
    k.z(2),
    "solid",
    "obstacle-debris",
    "indestructible",
    { lastIndestructibleAt: -10 },
  ]);
}

/**
 * Obstacle dangereux marin texturé en pixel art (oursin, corail de feu, cristal toxique ou pointes rouillées).
 */
function spawnHazardObstacle(k, x, y, spriteName, damage, label) {
  const hazard = k.add([
    k.sprite(spriteName),
    k.pos(x, y),
    k.scale(1.15),
    k.anchor("center"),
    k.area({ scale: 0.66 }),
    k.offscreen({ hide: true, pause: true, distance: 450 }),
    k.z(4),
    "hazard",
    "indestructible",
    { damage, hazardLabel: label, lastIndestructibleAt: -10 },
  ]);

  const baseY = y;
  hazard.onUpdate(() => {
    hazard.pos.y = baseY + Math.sin(k.time() * 1.6 + x * 0.01) * 3;
  });
}

/**
 * Particules pixel art projetées lorsqu'une caisse ou amphore d'épave éclate sous le harpon.
 */
function spawnBreakParticles(k, pos, colorRgb) {
  for (let i = 0; i < 7; i++) {
    const piece = k.add([
      k.rect(k.rand(4, 7), k.rand(4, 7)),
      k.pos(pos.add(k.rand(-12, 12), k.rand(-12, 12))),
      k.color(...colorRgb),
      k.opacity(0.95),
      k.z(45),
    ]);
    const vel = k.vec2(k.rand(-85, 85), k.rand(-95, -15));
    piece.onUpdate(() => {
      piece.pos = piece.pos.add(vel.scale(k.dt()));
      piece.opacity -= 2.1 * k.dt();
      if (piece.opacity <= 0) k.destroy(piece);
    });
  }
}

/**
 * Débris destructible au harpon (caisse d'épave en bois ou amphore antique) lâchant or et butin.
 */
function spawnBreakableCargo(k, player, x, y, spriteName, zoneIndex) {
  const lootPoolByZone = {
    1: ["anguille_meat", "jelly_filament", "turtle_shell"],
    2: ["pieuvre_tentacle", "lantern", "magic_pearl"],
    3: ["trident_tip", "magic_pearl", "shark_tooth"],
  };
  const goldBonus = zoneIndex * 18;
  let hp = zoneIndex === 1 ? 25 : zoneIndex * 30;

  const cargo = k.add([
    k.sprite(spriteName),
    k.pos(x, y),
    k.scale(1.1),
    k.anchor("center"),
    k.area({ scale: 0.78 }),
    k.offscreen({ hide: true, pause: true, distance: 450 }),
    k.z(5),
    "solid",
    "breakable",
  ]);

  cargo.hitByHarpoon = (dmg) => {
    if (!cargo.exists()) return;
    hp -= dmg;
    playDiveSfx(k, "sfx-crate-hit", 0.65);
    spawnFloatingText(k, cargo.pos, `-${dmg}`, [253, 224, 71]);
    cargo.color = k.rgb(255, 220, 170);
    k.wait(0.1, () => {
      if (cargo.exists()) cargo.color = k.rgb(255, 255, 255);
    });

    if (hp <= 0) {
      const dropPos = k.vec2(cargo.pos.x, cargo.pos.y);
      k.destroy(cargo);
      player?.invalidateSolidsCache?.();
      spawnBreakParticles(k, dropPos, spriteName === "obs-amphora" ? [196, 120, 74] : [145, 96, 48]);
      playDiveSfx(k, "sfx-chest", 0.7);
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
 * Évent hydrothermal avec vraies bulles pixel art animées (CC0 Ansimuz) redonnant +12 s d'air.
 */
function spawnAirGeyser(k, player, x, y) {
  const COOLDOWN = 15;
  const AIR_GAIN = 12;
  let cooldownLeft = 0;

  const vent = k.add([
    k.sprite("obs-air-vent"),
    k.pos(x, y),
    k.scale(1.25),
    k.anchor("center"),
    k.area({ shape: new k.Rect(k.vec2(0, -42), 54, 96) }),
    k.offscreen({ hide: true, distance: 450 }),
    k.z(4),
    "air-geyser",
    "indestructible",
    { lastIndestructibleAt: -10 },
  ]);

  // Deux colonnes empilées de bulles animées au-dessus de l'évent
  const bubblesLow = k.add([
    k.sprite("obs-bubbles"),
    k.pos(x, y - 52),
    k.scale(1.6),
    k.anchor("center"),
    k.opacity(0.9),
    k.offscreen({ hide: true, pause: true, distance: 450 }),
    k.z(5),
  ]);
  bubblesLow.play("rise");

  const bubblesHigh = k.add([
    k.sprite("obs-bubbles"),
    k.pos(x, y - 102),
    k.scale(1.35),
    k.anchor("center"),
    k.opacity(0.75),
    k.offscreen({ hide: true, pause: true, distance: 450 }),
    k.z(5),
  ]);
  bubblesHigh.play("rise");

  vent.onUpdate(() => {
    if (cooldownLeft > 0) {
      cooldownLeft = Math.max(0, cooldownLeft - k.dt());
      bubblesLow.opacity = 0.08;
      bubblesHigh.opacity = 0.04;
      return;
    }
    bubblesLow.opacity = 0.92;
    bubblesHigh.opacity = 0.72;

    if (player?.pos && player.pos.dist(vent.pos.add(0, -45)) < 58 && stats.o2 < stats.maxO2) {
      stats.o2 = Math.min(stats.maxO2, stats.o2 + AIR_GAIN);
      cooldownLeft = COOLDOWN;
      playDiveSfx(k, "sfx-air-bubble", 0.72);
      spawnFloatingText(k, player.pos, `+${AIR_GAIN}s AIR`, [125, 211, 252]);
      triggerNotification(`Poche de bulles : +${AIR_GAIN}s d'air !`, [56, 189, 248], 2.2);
    }
  });
}

const CHEST_REWARD_BY_ZONE = {
  1: 35,
  2: 60,
};

/**
 * Coffre au trésor pixel art ouvrable au contact ou au coup de harpon.
 */
function spawnTreasureChest(k, player, x, y, zoneIndex) {
  const rewardGold = CHEST_REWARD_BY_ZONE[zoneIndex] ?? 95;
  let opened = false;

  const chest = k.add([
    k.sprite("obs-treasure-chest"),
    k.pos(x, y),
    k.scale(1.15),
    k.anchor("center"),
    k.area({ scale: 0.85 }),
    k.offscreen({ hide: true, pause: true, distance: 450 }),
    k.z(5),
    "treasure-chest",
  ]);

  const baseY = y;
  const openChest = () => {
    if (opened || !chest.exists()) return;
    opened = true;
    const pos = k.vec2(chest.pos.x, chest.pos.y);
    k.destroy(chest);
    spawnBreakParticles(k, pos, [253, 224, 71]);
    stats.coins = (stats.coins || 0) + rewardGold;
    playDiveSfx(k, "sfx-chest", 0.85);
    spawnFloatingText(k, pos, `COFFRE +${rewardGold} OR !`, [253, 224, 71]);
    triggerNotification(`Coffre englouti ouvert : +${rewardGold} Or !`, [250, 204, 21], 2.8);
    window.dispatchEvent(new CustomEvent("plongee-inventory-updated"));
  };

  chest.hitByHarpoon = openChest;
  chest.onUpdate(() => {
    chest.pos.y = baseY + Math.sin(k.time() * 2.4 + x) * 3.5;
    if (player?.pos && player.pos.dist(chest.pos) < 48) {
      openChest();
    }
  });
}

/**
 * Peuple les 3 zones avec des débris d'épaves pixel art cohérents, dangers marins,
 * caisses/amphores destructibles à loot, évents de bulles d'air (Zones 2 & 3) et coffres.
 *
 * @param {import("kaplay").KaplayCtx} k - Contexte Kaplay.
 * @param {import("kaplay").GameObj} player - Entité joueur.
 */
export function setupInteractiveObstacles(k, player) {
  const rng = createSeededRng(20261214);
  const randRange = (min, max) => min + rng() * (max - min);
  const pickFrom = (arr) => arr[Math.floor(rng() * arr.length)];

  const zones = [
    {
      index: 1,
      minY: 500,
      maxY: 2800,
      debrisSprites: ["obs-debris-planks", "obs-debris-wheel"],
      cargoSprites: ["obs-crate-wood"],
      hazardSprites: ["obs-hazard-urchin"],
      hazardDamage: 8,
      hazardLabel: "Oursin géant",
      debrisCount: 16,
      hazardCount: 10,
      crateCount: 10,
      chestCount: 3,
      geyserCount: 0,
    },
    {
      index: 2,
      minY: 3250,
      maxY: 6750,
      debrisSprites: ["obs-debris-pillar", "obs-debris-wheel", "obs-debris-planks"],
      cargoSprites: ["obs-amphora", "obs-crate-wood"],
      hazardSprites: ["obs-hazard-coral", "obs-hazard-spikes"],
      hazardDamage: 14,
      hazardLabel: "Corail venimeux",
      debrisCount: 18,
      hazardCount: 12,
      crateCount: 10,
      chestCount: 3,
      geyserCount: 8,
    },
    {
      index: 3,
      minY: 7300,
      maxY: 11200,
      debrisSprites: ["obs-debris-anchor", "obs-debris-pillar"],
      cargoSprites: ["obs-crate-wood", "obs-amphora"],
      hazardSprites: ["obs-hazard-crystal", "obs-hazard-spikes"],
      hazardDamage: 22,
      hazardLabel: "Cristal abyssal",
      debrisCount: 16,
      hazardCount: 12,
      crateCount: 8,
      chestCount: 3,
      geyserCount: 8,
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
    for (let i = 0; i < z.debrisCount; i++) {
      const p = pickPos(z.minY, z.maxY);
      const sprite = pickFrom(z.debrisSprites);
      const angle = sprite === "obs-debris-pillar" ? randRange(-12, 12) : randRange(-25, 25);
      spawnShipwreckDebris(k, p.x, p.y, sprite, randRange(1.25, 1.75), angle);
    }
    for (let i = 0; i < z.hazardCount; i++) {
      const p = pickPos(z.minY, z.maxY);
      spawnHazardObstacle(k, p.x, p.y, pickFrom(z.hazardSprites), z.hazardDamage, z.hazardLabel);
    }
    for (let i = 0; i < z.crateCount; i++) {
      const p = pickPos(z.minY, z.maxY);
      spawnBreakableCargo(k, player, p.x, p.y, pickFrom(z.cargoSprites), z.index);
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
