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

  // --- ZONE 1 (0 -> 3 000 m) : RÉCIFS ENSOLEILLÉS (Ansimuz Underwater Fantasy) ---
  k.add([
    k.rect(oceanWidth, zone1End),
    k.pos(halfW, waterLevel),
    k.color(58, 126, 190),
    k.z(-100),
  ]);

  k.add([
    k.sprite("bg-zone1-far", { width: oceanWidth / 3, height: zone1End / 3, tiled: true }),
    k.scale(3),
    k.pos(halfW, waterLevel),
    k.opacity(0.78),
    k.z(-99),
  ]);

  k.add([
    k.sprite("bg-zone1-sand", { width: oceanWidth / 3, height: 192, tiled: true }),
    k.scale(3),
    k.pos(halfW, zone1End - 576),
    k.opacity(0.85),
    k.z(-98),
  ]);

  k.add([
    k.sprite("bg-zone1-reef", { width: oceanWidth / 3, height: 192, tiled: true }),
    k.scale(3),
    k.pos(halfW, zone1End - 576),
    k.opacity(0.9),
    k.z(-97),
  ]);

  // Dégradé fluide Surface -> Zone 1 (raccord exact avec la teinte d'eau de surface_ocean_jour.png)
  k.add([
    k.sprite("trans-surface-z1", { width: oceanWidth, height: 520, tiled: true }),
    k.pos(halfW, waterLevel),
    k.z(-92),
  ]);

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

  // --- ZONE 3 (7 000 -> 12 000 m) : ABYSSES, GROTTES SOMBRES & ÉPAVE DU LÉVIATHAN ---
  const zone3Height = oceanDepth - zone2End;
  k.add([
    k.rect(oceanWidth, zone3Height),
    k.pos(halfW, zone2End),
    k.color(4, 10, 24),
    k.z(-100),
  ]);

  // Partie haute de la Zone 3 : grotte abyssale bleue sombre
  k.add([
    k.sprite("bg-zone3-cave", { width: oceanWidth / 3, height: 900, tiled: true }),
    k.scale(3),
    k.pos(halfW, zone2End),
    k.opacity(0.72),
    k.z(-99),
  ]);

  // Partie basse de la Zone 3 (antre du Boss) : épave de galion & silhouette de requin
  k.add([
    k.sprite("bg-zone3", { width: oceanWidth / 3, height: 800, tiled: true }),
    k.scale(3),
    k.pos(halfW, zone2End + 2600),
    k.opacity(0.75),
    k.z(-98),
  ]);

  k.add([
    k.rect(oceanWidth, zone3Height),
    k.pos(halfW, zone2End),
    k.color(3, 8, 22),
    k.opacity(0.56),
    k.z(-94),
  ]);

  // --- DÉGRADÉS ALPHA LISSES ENTRE ZONES (zéro coupure visible) ---
  const fadeBands = [
    { sprite: "trans-z1-z2", y: zone1End - 380, h: 760 },
    { sprite: "trans-z2-z3", y: zone2End - 420, h: 840 },
    { sprite: "trans-z3-wreck", y: zone2End + 2280, h: 640 },
  ];
  for (const band of fadeBands) {
    k.add([
      k.sprite(band.sprite, { width: oceanWidth, height: band.h, tiled: true }),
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
