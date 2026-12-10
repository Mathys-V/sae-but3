import { addViewportTiledLayer } from "../world/viewportTiling.js";

/**
 * Construit les obstacles physiques et visuels de délimitation du terrain :
 * bouées flottantes, chaîne d'ancre acier haute lisibilité, murs invisibles
 * (laissant l'océan continuer visuellement) et fond marin organique sans couture.
 *
 * @param {import("kaplay").KaplayCtx} k - Instance du contexte Kaplay.
 * @param {number} waterLevel - Niveau Y de la surface de l'eau (0).
 * @param {number} oceanDepth - Profondeur maximale de l'océan (12 000).
 */
export function setupTerrain(k, waterLevel, oceanDepth) {
  const PLAYABLE_WIDTH = 16000;
  const BUOY_SCALE = 1;
  const BUOY_Y_OFFSET = 8;
  const BUOY_HIT_Y = 0;

  const WALL_THICKNESS = 400;
  const WALL_TOP = -3000;
  const FLOOR_RAISE = 90;

  const CHAIN_SCALE = 1.45;
  const CHAIN_Y_OFFSET = -38;

  const BORDER_LEFT = -PLAYABLE_WIDTH / 2;
  const BORDER_RIGHT = PLAYABLE_WIDTH / 2;
  const wallHeight = oceanDepth - WALL_TOP + 1000;

  const buildBorder = (x, side) => {
    // 1. Grosse chaîne d'ancre acier pixel art (tuilée verticalement uniquement près de la caméra)
    const chainTopY = waterLevel + BUOY_Y_OFFSET + CHAIN_Y_OFFSET;
    const chainHalfW = (24 * CHAIN_SCALE) / 2;
    addViewportTiledLayer(k, {
      sprite: "chain-heavy",
      xMin: x - chainHalfW,
      xMax: x + chainHalfW,
      yMin: chainTopY,
      yMax: chainTopY + oceanDepth + 50,
      scale: CHAIN_SCALE,
      z: 6,
      tileY: true,
    });

    // 2. Bouée flottante en surface
    k.add([
      k.sprite("bouee"),
      k.scale(BUOY_SCALE),
      k.pos(x, waterLevel + BUOY_Y_OFFSET),
      k.anchor("bot"),
      k.z(7),
    ]);

    // 3. Hitbox multi-étages de la bouée
    const BUOY_PARTS = [
      { w: 250, h: 95, up: 0 },
      { w: 160, h: 55, up: 95 },
      { w: 150, h: 110, up: 150 },
      { w: 130, h: 120, up: 260 },
    ];

    const buoyBottomY = waterLevel + BUOY_Y_OFFSET + BUOY_HIT_Y;
    for (const part of BUOY_PARTS) {
      k.add([
        k.rect(part.w * BUOY_SCALE, part.h * BUOY_SCALE),
        k.pos(x, buoyBottomY - part.up * BUOY_SCALE),
        k.anchor("bot"),
        k.opacity(0),
        k.area(),
        "solid",
      ]);
    }

    // 4. Mur solide invisible côté extérieur (l'océan continue visuellement au-delà)
    k.add([
      k.rect(WALL_THICKNESS, wallHeight),
      k.pos(x + side * (WALL_THICKNESS / 2), WALL_TOP),
      k.anchor("top"),
      k.opacity(0),
      k.area(),
      "solid",
    ]);
  };

  buildBorder(BORDER_LEFT, -1);
  buildBorder(BORDER_RIGHT, 1);

  // Sol invisible au fond de l'océan
  k.add([
    k.rect(PLAYABLE_WIDTH + WALL_THICKNESS * 2, 500 + FLOOR_RAISE),
    k.pos(0, oceanDepth - FLOOR_RAISE),
    k.anchor("top"),
    k.opacity(0),
    k.area(),
    "solid",
  ]);

  setupSeabed(k, oceanDepth);
}

/**
 * Génère le fond rocheux organique : une rangée de rochers de surface chevauchant
 * un unique sous-sol rocheux continu qui se fond dans le noir abyssal (zéro couture).
 *
 * @param {import("kaplay").KaplayCtx} k - Instance du contexte Kaplay.
 * @param {number} oceanDepth - Coordonnée Y du fond de l'océan.
 */
function setupSeabed(k, oceanDepth) {
  const SEABED_WIDTH = 20000;
  const SCALE = 2;
  const ROCK_SINK = 14;
  const ROCK_OVERLAP = 22;
  const UNDER_DEPTH = 3000;
  const ROCKS = [
    { name: "rock-fond1", w: 176 },
    { name: "rock-fond2", w: 79 },
    { name: "rock-fond3", w: 79 },
  ];

  const left = -SEABED_WIDTH / 2;

  // 1. Masse rocheuse abyssale uniforme sous la carte (raccord exact avec le bas de seabed_subsoil.png)
  k.add([
    k.rect(SEABED_WIDTH, UNDER_DEPTH),
    k.pos(left, oceanDepth),
    k.color(6, 10, 16),
    k.z(-50),
  ]);

  // 2. Unique couche de sous-sol rocheux organique (fenêtrée et anti-coutures)
  const SUBSOIL_SCALE = 1.6;
  addViewportTiledLayer(k, {
    sprite: "seabed-subsoil",
    xMin: left,
    xMax: left + SEABED_WIDTH,
    yMin: oceanDepth - 10,
    stripHeight: 280,
    scale: SUBSOIL_SCALE,
    z: -49,
  });

  // 3. Bordure supérieure de rochers organiques (cullés hors écran)
  let seed = 1234;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };

  let x = left;
  while (x < left + SEABED_WIDTH) {
    const rock = ROCKS[Math.floor(rand() * ROCKS.length)];
    const yJitter = Math.round((rand() - 0.5) * 10);
    k.add([
      k.sprite(rock.name),
      k.scale(SCALE),
      k.pos(x, oceanDepth + ROCK_SINK + yJitter),
      k.anchor("botleft"),
      k.offscreen({ hide: true, distance: 320 }),
      k.z(-48),
    ]);
    x += rock.w * SCALE - ROCK_OVERLAP;
  }
}
