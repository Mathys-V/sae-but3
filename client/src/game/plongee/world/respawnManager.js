import { seededRandRange } from "../../../utils/seededRandom.js";
import { applyMultiScalingToEntity, scaleSpawnCount } from "../core/difficultyScaling.js";
import {
  isRemoteEnemyClient,
  notifyHostEnemyRespawn,
  registerEnemyRespawnFactory,
  registerSyncedEnemy,
} from "../core/enemySyncRegistry.js";

/**
 * Gestionnaire centralisé du respawn des créatures et dangers marins par zone.
 * Supporte le tirage déterministe (worldSeed) et le scaling multijoueur.
 */

export const RESPAWN_DELAYS = {
  zone1: 120,
  zone2: 180,
  zone3: 300,
};

const MIN_PLAYER_DISTANCE = 900;
const MAX_POSITION_ATTEMPTS = 20;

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
  const midX = (minX + maxX) / 2;
  const fallbackX = player?.pos && player.pos.x >= midX ? minX + 400 : maxX - 400;
  return { x: fallbackX, y: k.rand(minY, maxY) };
}

export function spawnWithRespawn(k, player, config) {
  const { bounds, delay, spawnFn, initialPos, rng, scaling, enemyId } = config;
  const randomX = rng
    ? seededRandRange(rng, bounds.minX, bounds.maxX)
    : k.rand(bounds.minX, bounds.maxX);
  const randomY = rng
    ? seededRandRange(rng, bounds.minY, bounds.maxY)
    : k.rand(bounds.minY, bounds.maxY);

  const pos = initialPos || { x: randomX, y: randomY };
  const entity = spawnFn(pos.x, pos.y);
  applyMultiScalingToEntity(entity, scaling, enemyId);
  if (typeof entity?.use === "function" && !entity.is?.("requin-boss")) {
    entity.use(k.offscreen({ hide: true, distance: 900 }));
  }
  if (enemyId) {
    registerSyncedEnemy(enemyId, entity);
    registerEnemyRespawnFactory(enemyId, (rx, ry) =>
      spawnWithRespawn(k, player, {
        bounds,
        delay,
        spawnFn,
        initialPos: { x: rx, y: ry },
        scaling,
        enemyId,
      }),
    );
  }

  if (!entity || typeof entity.onDestroy !== "function") {
    return entity;
  }

  entity.onDestroy(() => {
    if (!player?.exists?.()) return;
    // Sur un client non-hôte, seul l'hôte déclenche le respawn synchronisé
    if (isRemoteEnemyClient()) return;

    k.wait(delay, () => {
      if (!player?.exists?.()) return;
      const safePos = pickSafeSpawnPos(k, player, bounds);
      spawnWithRespawn(k, player, {
        bounds,
        delay,
        spawnFn,
        initialPos: safePos,
        scaling,
        enemyId,
      });
      notifyHostEnemyRespawn(enemyId, safePos.x, safePos.y);
    });
  });

  return entity;
}

export function spawnZoneGroups(k, player, { bounds, delay, groups, zoneTag, rng, scaling }) {
  const spawnMult = scaling?.spawnMult || 1;
  groups.forEach(({ count, spawnFn }, groupIdx) => {
    const finalCount = scaleSpawnCount(count, spawnMult);
    for (let i = 0; i < finalCount; i += 1) {
      spawnWithRespawn(k, player, {
        bounds,
        delay,
        spawnFn,
        rng,
        scaling,
        enemyId: `${zoneTag}_g${groupIdx}_${i}`,
      });
    }
  });
}
