/**
 * Gestionnaire centralisé du respawn des créatures et dangers marins par zone.
 * Assure un renouvellement équilibré de la faune hors du champ de vision du joueur.
 */

export const RESPAWN_DELAYS = {
  zone1: 120, // 2 minutes (Zone 1 - Facile)
  zone2: 180, // 3 minutes (Zone 2 - Moyenne)
  zone3: 300, // 5 minutes (Zone 3 - Difficile)
};

const MIN_PLAYER_DISTANCE = 900;
const MAX_POSITION_ATTEMPTS = 20;

/**
 * Sélectionne une position aléatoire dans les bornes de la zone à distance sûre du joueur.
 * @param {import("kaplay").KaplayCtx} k - Contexte Kaplay.
 * @param {import("kaplay").GameObj} player - Entité joueur.
 * @param {{ minX: number, maxX: number, minY: number, maxY: number }} bounds - Limites de la zone.
 * @returns {{ x: number, y: number }} Coordonnées sûres hors écran.
 */
function pickSafeSpawnPos(k, player, bounds) {
  const { minX, maxX, minY, maxY } = bounds;
  for (let attempt = 0; attempt < MAX_POSITION_ATTEMPTS; attempt++) {
    const x = k.rand(minX, maxX);
    const y = k.rand(minY, maxY);
    if (!player?.pos) return { x, y };
    const dist = Math.hypot(x - player.pos.x, y - player.pos.y);
    if (dist >= MIN_PLAYER_DISTANCE) {
      return { x, y };
    }
  }
  // Fallback garanti loin du joueur sur l'axe X
  const midX = (minX + maxX) / 2;
  const fallbackX = player?.pos && player.pos.x >= midX ? minX + 400 : maxX - 400;
  return { x: fallbackX, y: k.rand(minY, maxY) };
}

/**
 * Fait apparaître une entité et programme sa réapparition après sa destruction.
 * @param {import("kaplay").KaplayCtx} k - Contexte Kaplay.
 * @param {import("kaplay").GameObj} player - Référence du joueur.
 * @param {object} config - Configuration du spawn.
 * @param {{ minX: number, maxX: number, minY: number, maxY: number }} config.bounds - Bornes de la zone.
 * @param {number} config.delay - Délai de respawn en secondes.
 * @param {(x: number, y: number) => import("kaplay").GameObj} config.spawnFn - Fonction de création.
 * @param {{ x: number, y: number }} [config.initialPos] - Position initiale optionnelle.
 * @returns {import("kaplay").GameObj} Entité créée.
 */
export function spawnWithRespawn(k, player, config) {
  const { bounds, delay, spawnFn, initialPos } = config;
  const pos = initialPos || {
    x: k.rand(bounds.minX, bounds.maxX),
    y: k.rand(bounds.minY, bounds.maxY),
  };

  const entity = spawnFn(pos.x, pos.y);
  if (!entity || typeof entity.onDestroy !== "function") {
    return entity;
  }

  entity.onDestroy(() => {
    // Ne pas reprogrammer si la scène est en cours de démontage
    if (!player?.exists?.()) return;
    k.wait(delay, () => {
      if (!player?.exists?.()) return;
      const safePos = pickSafeSpawnPos(k, player, bounds);
      spawnWithRespawn(k, player, {
        bounds,
        delay,
        spawnFn,
        initialPos: safePos,
      });
    });
  });

  return entity;
}
