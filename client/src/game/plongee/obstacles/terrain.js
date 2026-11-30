/**
 * Construit les obstacles physiques et visuels de délimitation du terrain :
 * bouées flottantes, chaîne d'ancre acier haute lisibilité, falaises sous-marines
 * naturelles côté hors-map, murs invisibles et fond marin organique sans couture.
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
  const CHAIN_Y_OFFSET = -8;
  const CLIFF_SCALE = 2;

  const BORDER_LEFT = -PLAYABLE_WIDTH / 2;
  const BORDER_RIGHT = PLAYABLE_WIDTH / 2;
  const wallHeight = oceanDepth - WALL_TOP + 1000;

  const buildBorder = (x, side) => {
    // side : -1 = gauche (falaise côté gauche), +1 = droite (falaise côté droite)

    // 1. Paroi de falaise sous-marine naturelle côté hors-map (ferme l'océan sans élément artificiel)
    const cliffWidth = 160 * CLIFF_SCALE;
    const cliffX = side === -1 ? x - cliffWidth + 24 : x - 24;
    k.add([
      k.sprite("cliff-border", {
        width: 160,
        height: oceanDepth / CLIFF_SCALE,
        tiled: true,
        flipX: side === 1,
      }),
      k.scale(CLIFF_SCALE),
      k.pos(cliffX, waterLevel),
      k.anchor("topleft"),
      k.z(4),
    ]);

    // Masse rocheuse sombre prolongeant la falaise vers l'extérieur pour les écrans larges
    k.add([
      k.rect(1400, oceanDepth + 400),
      k.pos(side === -1 ? cliffX - 1396 : cliffX + cliffWidth - 4, waterLevel),
      k.color(6, 11, 20),
      k.z(3),
    ]);

    // 2. Grosse chaîne d'ancre acier pixel art descendant de la bouée jusqu'au fond
    k.add([
      k.sprite("chain-heavy", {
        width: 24,
        height: oceanDepth / CHAIN_SCALE,
        tiled: true,
      }),
      k.scale(CHAIN_SCALE),
      k.pos(x, waterLevel + BUOY_Y_OFFSET + CHAIN_Y_OFFSET),
      k.anchor("top"),
      k.z(6),
    ]);

    // 3. Bouée flottante en surface
    k.add([
      k.sprite("bouee"),
      k.scale(BUOY_SCALE),
      k.pos(x, waterLevel + BUOY_Y_OFFSET),
      k.anchor("bot"),
      k.z(7),
    ]);

    // 4. Hitbox multi-étages de la bouée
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

    // 5. Mur solide invisible côté extérieur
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

  // 2. Unique couche de sous-sol rocheux organique (tuilée en X uniquement, aucune jonction verticale)
  const SUBSOIL_SCALE = 1.6;
  k.add([
    k.sprite("seabed-subsoil", {
      width: SEABED_WIDTH / SUBSOIL_SCALE,
      height: 280,
      tiled: true,
    }),
    k.scale(SUBSOIL_SCALE),
    k.pos(left, oceanDepth - 10),
    k.z(-49),
  ]);

  // 3. Bordure supérieure de rochers organiques (déterministe, légère variation verticale)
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
      k.z(-48),
    ]);
    x += rock.w * SCALE - ROCK_OVERLAP;
  }
}
