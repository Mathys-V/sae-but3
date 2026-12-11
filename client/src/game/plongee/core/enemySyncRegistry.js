import { stats } from "../entities/stats.js";

const enemyRegistry = new Map();
const respawnFactories = new Map();
let hitBroadcaster = null;
let respawnBroadcaster = null;
let syncRole = { isMultiplayer: false, isHost: true };
let lastHostSnapshotAt = 0;
let lastFullBroadcastAt = 0;
const _pruneBuf = [];

export function setEnemySyncRole({ isMultiplayer = false, isHost = true } = {}) {
  const prevRemote = syncRole.isMultiplayer && !syncRole.isHost;
  syncRole = {
    isMultiplayer: Boolean(isMultiplayer),
    isHost: Boolean(isHost),
  };
  const nowHost = !isRemoteEnemyClient();
  if (prevRemote && nowHost) {
    for (const entity of enemyRegistry.values()) {
      if (entity?.exists?.() && typeof entity._origMove === "function") {
        entity.move = entity._origMove;
      }
    }
  }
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
  lastHostSnapshotAt = 0;
  lastFullBroadcastAt = 0;
  _pruneBuf.length = 0;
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
  entity._createdAt = Date.now();
  entity._lastHostSyncAt = entity._createdAt;
  enemyRegistry.set(enemyId, entity);
  if (isRemoteEnemyClient()) {
    if (typeof entity.move === "function") {
      if (!entity._origMove) entity._origMove = entity.move;
      entity.move = () => {};
    }
    if (entity.pos && !entity.is?.("requin-boss")) {
      entity._netTargetPos = entity.pos.clone ? entity.pos.clone() : { x: entity.pos.x, y: entity.pos.y };
    }
  }
  entity.onDestroy?.(() => {
    if (enemyRegistry.get(enemyId) === entity) {
      enemyRegistry.delete(enemyId);
    }
  });
}

function isNearAnyAnchor(pos, validAnchors, radiusSq) {
  for (const anchor of validAnchors) {
    const dx = pos.x - anchor.x;
    const dy = pos.y - anchor.y;
    if (dx * dx + dy * dy <= radiusSq) return true;
  }
  return false;
}

export function collectNearbyEnemiesSnapshot(anchorPositions = [], radius = 1800) {
  const validAnchors = (anchorPositions || []).filter(
    (p) => p && Number.isFinite(p.x) && Number.isFinite(p.y),
  );
  if (validAnchors.length === 0) return [];

  const radiusSq = radius * radius;
  const snapshot = [];
  const nowMs = Date.now();
  const forceFull = nowMs - lastFullBroadcastAt >= 450;
  if (forceFull) {
    lastFullBroadcastAt = nowMs;
  }

  for (const [enemyId, entity] of enemyRegistry.entries()) {
    if (!entity?.exists?.() || !entity.pos) continue;
    if (entity.is?.("requin-boss")) continue;
    if (entity._deathHandled || entity.state === "death" || entity.state === "explode") continue;
    if (!isNearAnyAnchor(entity.pos, validAnchors, radiusSq)) continue;

    const hpVal = typeof entity.hp === "function" ? Math.round(entity.hp()) : 1;
    if (hpVal <= 0) continue;

    const rx = Math.round(entity.pos.x);
    const ry = Math.round(entity.pos.y);
    const rFlip = Boolean(entity.flipX);
    const rHp = Math.max(0, hpVal);
    const prev = entity._lastSent;
    const changed =
      !prev ||
      Math.abs(rx - prev.x) >= 2 ||
      Math.abs(ry - prev.y) >= 2 ||
      rFlip !== prev.flipX ||
      rHp !== prev.hp;

    if (!forceFull && !changed) continue;
    entity._lastSent = { x: rx, y: ry, flipX: rFlip, hp: rHp };

    snapshot.push({
      id: enemyId,
      x: rx,
      y: ry,
      flipX: rFlip,
      hp: rHp,
    });
  }
  return snapshot;
}

function syncEnemyPosition(k, entity, item, nowMs = Date.now()) {
  const tx = Number(item.x);
  const ty = Number(item.y);
  if (Number.isFinite(tx) && Number.isFinite(ty)) {
    if (entity.pos && Math.hypot(entity.pos.x - tx, entity.pos.y - ty) > 350) {
      entity.pos.x = tx;
      entity.pos.y = ty;
      entity._netVelX = 0;
      entity._netVelY = 0;
    } else if (entity._netTargetPos && entity._prevNetSyncAt) {
      const dtSec = Math.min(0.25, Math.max(0.03, (nowMs - entity._prevNetSyncAt) / 1000));
      const rawVx = (tx - entity._netTargetPos.x) / dtSec;
      const rawVy = (ty - entity._netTargetPos.y) / dtSec;
      entity._netVelX = Math.max(-700, Math.min(700, rawVx));
      entity._netVelY = Math.max(-700, Math.min(700, rawVy));
    }
    entity._prevNetSyncAt = nowMs;
    entity._netTargetPos = k.vec2 ? k.vec2(tx, ty) : { x: tx, y: ty };
  }
  if (item.flipX !== undefined) {
    entity.flipX = Boolean(item.flipX);
  }
}

function triggerRemoteKillOnce(k, entity) {
  if (
    entity._remoteKilled ||
    entity._deathHandled ||
    entity.state === "death" ||
    entity.state === "explode"
  ) {
    return;
  }
  entity._remoteKilled = true;
  if (typeof entity.hurt === "function" && typeof entity.hp === "function") {
    entity.hurt(Math.max(1, entity.hp() + 10));
  } else {
    k.destroy?.(entity);
  }
}

function syncEnemyHp(k, entity, item) {
  const remoteHp = Number(item.hp);
  if (!Number.isFinite(remoteHp)) return;
  if (remoteHp <= 0) {
    triggerRemoteKillOnce(k, entity);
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
  const now = Date.now();
  lastHostSnapshotAt = now;
  for (const item of enemiesList) {
    if (!item?.id) continue;
    let entity = enemyRegistry.get(item.id);
    if (!entity?.exists?.() && Number(item.hp) > 0) {
      const factory = respawnFactories.get(item.id);
      if (typeof factory === "function" && Number.isFinite(Number(item.x)) && Number.isFinite(Number(item.y))) {
        entity = factory(Number(item.x), Number(item.y));
      }
    }
    if (!entity?.exists?.()) continue;
    entity._lastHostSyncAt = now;
    syncEnemyPosition(k, entity, item);
    syncEnemyHp(k, entity, item);
  }
}

function shouldPruneStaleGuestEnemy(entity, localPlayerPos, now) {
  if (lastHostSnapshotAt <= 0 || !localPlayerPos || !entity.pos) return false;
  if (now - lastHostSnapshotAt > 1500) return false;
  if (entity.is?.("requin-boss") || entity.is?.("mine")) return false;
  if (entity._remoteKilled || entity._deathHandled) return false;
  const dx = entity.pos.x - localPlayerPos.x;
  const dy = entity.pos.y - localPlayerPos.y;
  if (dx * dx + dy * dy > 1100 * 1100) return false;
  const lastSeen = entity._lastHostSyncAt || entity._createdAt || 0;
  return now - lastSeen > 2200;
}

export function stepRemoteEnemyInterpolation(k, localPlayerPos = null) {
  const dt = k?.dt ? Math.min(0.05, Math.max(0.001, k.dt())) : 0.016;
  const alpha = 1 - Math.exp(-18 * dt);
  const now = Date.now();
  _pruneBuf.length = 0;

  for (const entity of enemyRegistry.values()) {
    if (!entity?.exists?.() || !entity.pos) continue;
    if (entity.is?.("requin-boss")) continue;
    if (shouldPruneStaleGuestEnemy(entity, localPlayerPos, now)) {
      _pruneBuf.push(entity);
      continue;
    }
    if (!entity._netTargetPos) continue;
    const sinceSyncSec = entity._prevNetSyncAt ? (now - entity._prevNetSyncAt) / 1000 : 0;
    const leadSec = Math.min(0.055, Math.max(0, sinceSyncSec));
    const goalX = entity._netTargetPos.x + (entity._netVelX || 0) * leadSec;
    const goalY = entity._netTargetPos.y + (entity._netVelY || 0) * leadSec;

    entity.pos.x += (goalX - entity.pos.x) * alpha;
    entity.pos.y += (goalY - entity.pos.y) * alpha;
  }

  for (const entity of _pruneBuf) {
    k.destroy?.(entity);
  }
  _pruneBuf.length = 0;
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

function spawnRemoteHitParticles(k, pos) {
  if (!pos || typeof k.add !== "function" || typeof k.rect !== "function") return;
  for (let i = 0; i < 6; i += 1) {
    const fx = k.add([
      k.rect(k.rand(3, 6), k.rand(3, 6)),
      k.pos(pos.add(k.rand(-12, 12), k.rand(-12, 12))),
      k.color(k.rgb(239, 68, 68)),
      k.opacity(0.9),
      k.z(60),
    ]);
    const vx = k.rand(-80, 80);
    const vy = k.rand(-95, 15);
    fx.onUpdate(() => {
      fx.pos.x += vx * k.dt();
      fx.pos.y += vy * k.dt();
      fx.opacity -= 2.4 * k.dt();
      if (fx.opacity <= 0) k.destroy(fx);
    });
  }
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
      triggerRemoteKillOnce(k, entity);
    } else if (!entity._remoteKilled && !entity._deathHandled) {
      entity.setHP(clampedHp);
      if (
        isHostEnemyAuthority() &&
        ["idle", "walk", "drift", "patrol"].includes(entity.state) &&
        typeof entity.enterState === "function"
      ) {
        entity.enterState("chase");
      }
    }
  }

  if (entity.is?.("requin-boss")) {
    stats.bossHp = Math.max(0, Number(newHp) || 0);
  }

  spawnRemoteHitParticles(k, entity.pos);

  entity.color = k.rgb(255, 160, 120);
  k.wait(0.08, () => {
    if (entity.exists?.()) entity.color = k.rgb(255, 255, 255);
  });
}
