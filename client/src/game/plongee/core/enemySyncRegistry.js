import { stats } from "../entities/stats.js";

const enemyRegistry = new Map();
const respawnFactories = new Map();
let hitBroadcaster = null;
let respawnBroadcaster = null;
let syncRole = { isMultiplayer: false, isHost: true };

export function setEnemySyncRole({ isMultiplayer = false, isHost = true } = {}) {
  syncRole = {
    isMultiplayer: Boolean(isMultiplayer),
    isHost: Boolean(isHost),
  };
}

export function isRemoteEnemyClient() {
  return syncRole.isMultiplayer && !syncRole.isHost;
}

export function isHostEnemyAuthority() {
  return syncRole.isMultiplayer && syncRole.isHost;
}

export function clearEnemySyncRegistry() {
  enemyRegistry.clear();
  respawnFactories.clear();
  hitBroadcaster = null;
  respawnBroadcaster = null;
  syncRole = { isMultiplayer: false, isHost: true };
}

export function setEnemyHitBroadcaster(fn) {
  hitBroadcaster = typeof fn === "function" ? fn : null;
}

export function setEnemyRespawnBroadcaster(fn) {
  respawnBroadcaster = typeof fn === "function" ? fn : null;
}

export function registerEnemyRespawnFactory(enemyId, spawnAtFn) {
  if (!enemyId || typeof spawnAtFn !== "function") return;
  respawnFactories.set(enemyId, spawnAtFn);
}

export function notifyHostEnemyRespawn(enemyId, x, y) {
  if (!isHostEnemyAuthority() || !respawnBroadcaster || !enemyId) return;
  respawnBroadcaster({
    enemyId,
    x: Math.round(Number(x) || 0),
    y: Math.round(Number(y) || 0),
  });
}

export function applyRemoteEnemyRespawn(enemyId, x, y) {
  if (!enemyId || !Number.isFinite(Number(x)) || !Number.isFinite(Number(y))) return null;
  const rx = Number(x);
  const ry = Number(y);
  const existing = enemyRegistry.get(enemyId);
  if (existing?.exists?.()) {
    if (existing.pos) {
      existing.pos.x = rx;
      existing.pos.y = ry;
    }
    existing._netTargetPos = existing.pos?.clone ? existing.pos.clone() : { x: rx, y: ry };
    return existing;
  }
  const factory = respawnFactories.get(enemyId);
  if (typeof factory === "function") {
    return factory(rx, ry);
  }
  return null;
}

export function registerSyncedEnemy(enemyId, entity) {
  if (!enemyId || !entity) return;
  entity.enemyId = enemyId;
  enemyRegistry.set(enemyId, entity);
  if (isRemoteEnemyClient()) {
    if (typeof entity.move === "function") {
      entity.move = () => {};
    }
    if (entity.pos) {
      entity._netTargetPos = entity.pos.clone ? entity.pos.clone() : { x: entity.pos.x, y: entity.pos.y };
    }
  }
  entity.onDestroy?.(() => {
    if (enemyRegistry.get(enemyId) === entity) {
      enemyRegistry.delete(enemyId);
    }
  });
}

export function collectNearbyEnemiesSnapshot(anchorPositions = [], radius = 1800) {
  const validAnchors = (anchorPositions || []).filter(
    (p) => p && Number.isFinite(p.x) && Number.isFinite(p.y),
  );
  if (validAnchors.length === 0) return [];

  const radiusSq = radius * radius;
  const snapshot = [];
  for (const [enemyId, entity] of enemyRegistry.entries()) {
    if (!entity?.exists?.() || !entity.pos) continue;
    if (entity.is?.("requin-boss")) continue;

    const nearPlayer = validAnchors.some((anchor) => {
      const dx = entity.pos.x - anchor.x;
      const dy = entity.pos.y - anchor.y;
      return dx * dx + dy * dy <= radiusSq;
    });
    if (!nearPlayer) continue;

    const hpVal = typeof entity.hp === "function" ? Math.round(entity.hp()) : 1;
    snapshot.push({
      id: enemyId,
      x: Math.round(entity.pos.x),
      y: Math.round(entity.pos.y),
      flipX: Boolean(entity.flipX),
      hp: Math.max(0, hpVal),
    });
  }
  return snapshot;
}

function syncEnemyPosition(k, entity, item) {
  const tx = Number(item.x);
  const ty = Number(item.y);
  if (Number.isFinite(tx) && Number.isFinite(ty)) {
    if (entity.pos && Math.hypot(entity.pos.x - tx, entity.pos.y - ty) > 350) {
      entity.pos.x = tx;
      entity.pos.y = ty;
    }
    entity._netTargetPos = k.vec2 ? k.vec2(tx, ty) : { x: tx, y: ty };
  }
  if (item.flipX !== undefined) {
    entity.flipX = Boolean(item.flipX);
  }
}

function syncEnemyHp(k, entity, item) {
  const remoteHp = Number(item.hp);
  if (!Number.isFinite(remoteHp)) return;
  if (remoteHp <= 0) {
    if (typeof entity.hurt === "function" && typeof entity.hp === "function") {
      entity.hurt(Math.max(1, entity.hp() + 10));
    } else {
      k.destroy?.(entity);
    }
    return;
  }
  if (
    typeof entity.setHP === "function" &&
    typeof entity.hp === "function" &&
    Math.round(entity.hp()) !== Math.round(remoteHp)
  ) {
    entity.setHP(remoteHp);
  }
}

export function applyHostEnemiesSnapshot(k, enemiesList) {
  if (!Array.isArray(enemiesList)) return;
  for (const item of enemiesList) {
    if (!item?.id) continue;
    const entity = enemyRegistry.get(item.id);
    if (!entity?.exists?.()) continue;
    syncEnemyPosition(k, entity, item);
    syncEnemyHp(k, entity, item);
  }
}

export function stepRemoteEnemyInterpolation(k) {
  const alpha = k?.dt ? Math.min(0.6, Math.max(0.18, k.dt() * 16)) : 0.32;
  for (const entity of enemyRegistry.values()) {
    if (!entity?.exists?.() || !entity.pos || !entity._netTargetPos) continue;
    if (typeof entity.pos.lerp === "function") {
      entity.pos = entity.pos.lerp(entity._netTargetPos, alpha);
    } else {
      entity.pos.x += (entity._netTargetPos.x - entity.pos.x) * alpha;
      entity.pos.y += (entity._netTargetPos.y - entity.pos.y) * alpha;
    }
  }
}

export function notifyLocalEnemyHit(entity, damage) {
  if (!hitBroadcaster || !entity?.enemyId) return;
  const remainingHp = typeof entity.hp === "function" ? Math.max(0, entity.hp()) : 0;
  hitBroadcaster({
    enemyId: entity.enemyId,
    damage: Math.round(damage),
    newHp: Math.round(remainingHp),
    killed: !entity.exists?.() || remainingHp <= 0,
  });
}

export function applyRemoteEnemyHit(k, payload) {
  const { enemyId, newHp, killed } = payload || {};
  if (!enemyId) return;
  const entity = enemyRegistry.get(enemyId);
  if (!entity?.exists?.()) return;

  if (!entity._maxHpSnapshot && typeof entity.hp === "function") {
    entity._maxHpSnapshot = Math.max(1, entity.hp());
  }

  if (typeof entity.setHP === "function") {
    const clampedHp = Math.max(0, Number(newHp) || 0);
    if (killed || clampedHp <= 0) {
      entity.hurt?.(Math.max(1, entity.hp() + 10));
    } else {
      entity.setHP(clampedHp);
    }
  }

  if (entity.is?.("requin-boss")) {
    stats.bossHp = Math.max(0, Number(newHp) || 0);
  }

  entity.color = k.rgb(255, 160, 120);
  k.wait(0.08, () => {
    if (entity.exists?.()) entity.color = k.rgb(255, 255, 255);
  });
}
