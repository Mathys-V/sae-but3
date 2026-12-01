import { setupTerrain } from "../obstacles/terrain.js";
import { stats } from "../entities/stats.js";

/**
 * Sélecteur de thème d'arrière-plan océanique :
 * - "distinct" : 3 designs uniques par zone (Récifs Ansimuz, Cavernes coralliennes, Abysses Épave/Grotte)
 * - "legacy"   : Ancien rendu unique d'origine conservé intact en secours
 */
export const OCEAN_BG_PRESET = "distinct";

function buildLegacyBackgrounds(k, oceanWidth, waterLevel, zone1End, zone2End, oceanDepth) {
  k.add([
    k.rect(oceanWidth, oceanDepth),
    k.pos(-oceanWidth / 2, waterLevel),
    k.color(15, 35, 60),
    k.z(-100),
  ]);

  k.add([
    k.sprite("bg-zone2", { width: oceanWidth / 2, height: oceanDepth / 2, tiled: true }),
    k.scale(2),
    k.pos(-oceanWidth / 2, waterLevel),
    k.z(-99),
  ]);

  k.add([
    k.sprite("midground-zone2", { width: oceanWidth / 2, height: oceanDepth / 2, tiled: true }),
    k.scale(2),
    k.pos(-oceanWidth / 2, waterLevel),
    k.z(-95),
  ]);

  k.add([
    k.rect(oceanWidth, zone1End),
    k.pos(-oceanWidth / 2, waterLevel),
    k.color(0, 180, 255),
    k.opacity(0.12),
    k.z(-94),
  ]);

  k.add([
    k.rect(oceanWidth, zone2End - zone1End),
    k.pos(-oceanWidth / 2, zone1End),
    k.color(10, 50, 120),
    k.opacity(0.35),
    k.z(-94),
  ]);

  k.add([
    k.rect(oceanWidth, oceanDepth - zone2End),
    k.pos(-oceanWidth / 2, zone2End),
    k.color(2, 6, 18),
    k.opacity(0.72),
    k.z(-94),
  ]);
}

function buildDistinctZoneBackgrounds(k, oceanWidth, waterLevel, zone1End, zone2End, oceanDepth) {
  const halfW = -oceanWidth / 2;

  // --- ZONE 1 (0 -> 3 000 m) : PARALLAXE MULTI-COUCHES STYLE TERRARIA + LIGNE D'EAU ---
  // Dégradé vertical continu de l'eau (0 couture horizontale)
  k.add([
    k.sprite("zone1-water-grad", { width: oceanWidth, height: zone1End }),
    k.pos(halfW, waterLevel),
    k.z(-100),
  ]);

  // Ligne de flottaison / vaguelettes pixel art à cheval sur y = 0 pour une transition naturelle
  k.add([
    k.sprite("surface-waterline", { width: oceanWidth / 2, height: 44, tiled: true }),
    k.scale(2),
    k.pos(halfW, waterLevel - 16),
    k.z(5),
  ]);

  // Rayons de soleil doux inclinés dans le haut de la Zone 1 (tuilés en X uniquement)
  k.add([
    k.sprite("zone1-sunrays", { width: oceanWidth / 3, height: 360, tiled: true }),
    k.scale(3),
    k.pos(halfW, waterLevel),
    k.z(-98),
  ]);

  // Couches de parallaxe horizontale (largeur élargie pour ne jamais exposer de bord)
  const parallaxWidth = oceanWidth + 6000;
  const parallaxBaseX = -parallaxWidth / 2;
  const parallaxLayers = [];

  const addParallaxBand = (sprite, yPos, spriteH, scaleVal, zIdx, opacityVal, factor) => {
    const obj = k.add([
      k.sprite(sprite, { width: parallaxWidth / scaleVal, height: spriteH, tiled: true }),
      k.scale(scaleVal),
      k.pos(parallaxBaseX, yPos),
      k.opacity(opacityVal),
      k.z(zIdx),
    ]);
    parallaxLayers.push({ obj, factor });
  };

  // Plan 1 (lointain) : montagnes/crêtes sous-marines & bancs de poissons dans la brume
  addParallaxBand("zone1-parallax-far", 220, 360, 3, -99, 0.72, 0.18);
  addParallaxBand("zone1-parallax-far", 1320, 360, 3, -99, 0.65, 0.18);

  // Plan 2 (intermédiaire) : forêts de kelp / algues géantes & reliefs moyens
  addParallaxBand("zone1-parallax-mid", 560, 420, 3, -97, 0.78, 0.34);
  addParallaxBand("zone1-parallax-mid", 1620, 420, 3, -97, 0.78, 0.34);

  // Plan 3 (proche d'arrière-plan) : récifs & statues englouties Ansimuz en bas de Zone 1
  addParallaxBand("bg-zone1-far-soft", zone1End - 720, 192, 3, -96, 0.85, 0.12);
  addParallaxBand("bg-zone1-sand", zone1End - 576, 192, 3, -95, 0.85, 0.08);
  addParallaxBand("bg-zone1-reef", zone1End - 576, 192, 3, -95, 0.9, 0.08);

  // Mise à jour douce de la parallaxe selon la caméra X (arrondie à l'entier : zéro couture sub-pixel)
  k.onUpdate(() => {
    const cam = k.camPos?.();
    if (!cam || !Number.isFinite(cam.x)) return;
    for (const layer of parallaxLayers) {
      layer.obj.pos.x = Math.round(parallaxBaseX + cam.x * layer.factor);
    }
  });

  // --- ZONE 2 (3 000 -> 7 000 m) : CAVERNES & CITÉS CORALLIENNES ---
  const zone2Height = zone2End - zone1End;
  k.add([
    k.rect(oceanWidth, zone2Height),
    k.pos(halfW, zone1End),
    k.color(12, 34, 68),
    k.z(-100),
  ]);

  k.add([
    k.sprite("bg-zone2", { width: oceanWidth / 2, height: zone2Height / 2, tiled: true }),
    k.scale(2),
    k.pos(halfW, zone1End),
    k.z(-99),
  ]);

  k.add([
    k.sprite("midground-zone2", { width: oceanWidth / 2, height: zone2Height / 2, tiled: true }),
    k.scale(2),
    k.pos(halfW, zone1End),
    k.opacity(0.9),
    k.z(-96),
  ]);

  k.add([
    k.rect(oceanWidth, zone2Height),
    k.pos(halfW, zone1End),
    k.color(15, 36, 98),
    k.opacity(0.28),
    k.z(-94),
  ]);

  // --- ZONE 3 (7 000 -> 12 000 m) : ABYSSES CONTINUES & GROTTE SANS COUTURE ---
  const zone3Height = oceanDepth - zone2End;
  k.add([
    k.sprite("zone3-abyss-grad", { width: oceanWidth, height: zone3Height }),
    k.pos(halfW, zone2End),
    k.z(-100),
  ]);

  // Grotte abyssale sans couture verticale sur toute la Zone 3 (fini le bateau échoué répété)
  k.add([
    k.sprite("bg-zone3-cave-seamless", {
      width: oceanWidth / 3,
      height: zone3Height / 3,
      tiled: true,
    }),
    k.scale(3),
    k.pos(halfW, zone2End),
    k.opacity(0.68),
    k.z(-99),
  ]);

  k.add([
    k.rect(oceanWidth, zone3Height),
    k.pos(halfW, zone2End),
    k.color(3, 8, 22),
    k.opacity(0.42),
    k.z(-94),
  ]);

  // --- DÉGRADÉS ALPHA LISSES ENTRE ZONES (1 seul quad étiré : zéro couture verticale et -83 % de charge WebGL) ---
  const fadeBands = [
    { sprite: "trans-z1-z2", y: zone1End - 380, h: 760 },
    { sprite: "trans-z2-z3", y: zone2End - 420, h: 840 },
  ];
  for (const band of fadeBands) {
    k.add([
      k.sprite(band.sprite, { width: oceanWidth, height: band.h }),
      k.pos(halfW, band.y),
      k.z(-92),
    ]);
  }
}

/**
 * Configure les arrière-plans distincts par zone, le navire à la surface,
 * le plancher solide, le tonneau d'inventaire et le PNJ marchand.
 *
 * @param {import("kaplay").KaplayCtx} k - Instance du contexte Kaplay.
 */
export function setupOceanBoundaries(k) {
  const OCEAN_WIDTH = 20000;
  const WATER_LEVEL = 0;
  const ZONE1_END = 3000;
  const ZONE2_END = 7000;
  const OCEAN_DEPTH = 12000;

  // --- 1. LE CIEL ET LA SURFACE ---
  k.add([
    k.sprite("bg-surface", { width: OCEAN_WIDTH, height: 1296, tiled: true }),
    k.pos(-OCEAN_WIDTH / 2, -1296),
    k.z(-100),
  ]);

  // --- 2. ARRIÈRE-PLANS SOUS-MARINS (Distincts par zone ou Legacy de secours) ---
  if (OCEAN_BG_PRESET === "legacy") {
    buildLegacyBackgrounds(k, OCEAN_WIDTH, WATER_LEVEL, ZONE1_END, ZONE2_END, OCEAN_DEPTH);
  } else {
    buildDistinctZoneBackgrounds(k, OCEAN_WIDTH, WATER_LEVEL, ZONE1_END, ZONE2_END, OCEAN_DEPTH);
  }

  // --- 3. LA BARQUE, LE PLANCHER SOLIDE ET LE MARCHAND PÊCHEUR ---
  k.add([
    k.sprite("boat"),
    k.scale(4),
    k.pos(0, WATER_LEVEL + 15),
    k.anchor("bot"),
    k.z(10),
    "boat",
  ]);

  k.add([
    k.rect(235, 18),
    k.pos(0, -46),
    k.anchor("top"),
    k.opacity(0),
    k.area(),
    "solid",
    "boat-floor",
  ]);

  const barrelSprite =
    stats.barrelInventory && stats.barrelInventory.length > 0
      ? "barrel-full"
      : "barrel-empty";

  k.add([
    k.sprite(barrelSprite),
    k.pos(-78, WATER_LEVEL - 8),
    k.anchor("bot"),
    k.area(),
    k.z(9),
    "inventory-barrel",
    k.scale(2.8),
  ]);

  const fisherman = k.add([
    k.sprite("fisherman-idle"),
    k.pos(82, WATER_LEVEL - 10),
    k.anchor("bot"),
    k.area(),
    k.z(9),
    k.scale(2.8),
    "npc",
    "fisherman",
    "merchant",
    {
      hurt() {
        fisherman.use(k.sprite("fisherman-hurt"));
        fisherman.use(k.scale(2.8));
        fisherman.play("hurt");
        k.wait(0.35, () => {
          fisherman.use(k.sprite("fisherman-idle"));
          fisherman.use(k.scale(2.8));
          fisherman.play("idle");
        });
      },
    },
  ]);
  fisherman.play("idle");

  // --- 4. LIMITES DU TERRAIN (Bouées, chaînes et murs invisibles) ---
  setupTerrain(k, WATER_LEVEL, OCEAN_DEPTH);
}
