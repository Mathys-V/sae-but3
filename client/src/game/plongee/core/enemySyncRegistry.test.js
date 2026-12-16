import test from "node:test";
import assert from "node:assert/strict";

import {
  applyRemoteEnemyRespawn,
  clearEnemySyncRegistry,
  collectNearbyEnemiesSnapshot,
  isRemoteEnemyClient,
  registerEnemyRespawnFactory,
  registerSyncedEnemy,
  setEnemySyncRole,
  stepRemoteEnemyInterpolation,
} from "./enemySyncRegistry.js";

function makeFakeEnemy(id, x, y, hp = 30, extra = {}) {
  let currentHp = hp;
  const moveCalls = [];
  return {
    id,
    pos: { x, y, clone: () => ({ x, y }) },
    flipX: false,
    exists: () => true,
    is: (tag) => tag === extra.tag,
    hp: () => currentHp,
    setHP: (next) => {
      currentHp = next;
    },
    move: (vx, vy) => {
      moveCalls.push([vx, vy]);
    },
    getMoveCalls: () => moveCalls,
  };
}

test("collectNearbyEnemiesSnapshot filtre par proximité autour des joueurs et ignore le boss", () => {
  clearEnemySyncRegistry();
  setEnemySyncRole({ isMultiplayer: true, isHost: true });

  const nearHost = makeFakeEnemy("z1_g0_0", 150, 400, 28);
  const nearGuest = makeFakeEnemy("z2_g0_1", 4200, 3500, 60);
  const farAway = makeFakeEnemy("z2_g0_2", -7000, 5000, 50);
  const boss = makeFakeEnemy("z3_boss_requin", 200, 450, 600, { tag: "requin-boss" });

  registerSyncedEnemy("z1_g0_0", nearHost);
  registerSyncedEnemy("z2_g0_1", nearGuest);
  registerSyncedEnemy("z2_g0_2", farAway);
  registerSyncedEnemy("z3_boss_requin", boss);

  const snapshot = collectNearbyEnemiesSnapshot(
    [
      { x: 0, y: 300 },
      { x: 4000, y: 3600 },
    ],
    1800,
  );

  const ids = snapshot.map((e) => e.id).sort();
  assert.deepEqual(ids, ["z1_g0_0", "z2_g0_1"]);
});

test("registerSyncedEnemy neutralise entity.move sur les non-hôtes mais pas sur l'hôte", () => {
  clearEnemySyncRegistry();
  setEnemySyncRole({ isMultiplayer: true, isHost: false });
  assert.equal(isRemoteEnemyClient(), true);

  const remoteEnemy = makeFakeEnemy("z1_g0_0", 100, 200);
  registerSyncedEnemy("z1_g0_0", remoteEnemy);
  remoteEnemy.move(50, 0);
  assert.equal(remoteEnemy.getMoveCalls().length, 0);

  clearEnemySyncRegistry();
  setEnemySyncRole({ isMultiplayer: true, isHost: true });
  assert.equal(isRemoteEnemyClient(), false);

  const hostEnemy = makeFakeEnemy("z1_g0_1", 100, 200);
  registerSyncedEnemy("z1_g0_1", hostEnemy);
  hostEnemy.move(50, 0);
  assert.equal(hostEnemy.getMoveCalls().length, 1);
});

test("applyRemoteEnemyRespawn recrée un ennemi aux coordonnées envoyées par l'hôte", () => {
  clearEnemySyncRegistry();
  setEnemySyncRole({ isMultiplayer: true, isHost: false });

  let spawnedAt = null;
  registerEnemyRespawnFactory("z1_g1_4", (x, y) => {
    spawnedAt = { x, y };
    return makeFakeEnemy("z1_g1_4", x, y);
  });

  const spawned = applyRemoteEnemyRespawn("z1_g1_4", -1240, 1450);
  assert.ok(spawned);
  assert.deepEqual(spawnedAt, { x: -1240, y: 1450 });
});

test("stepRemoteEnemyInterpolation ignore requin-boss pour éviter un conflit avec sync_boss", () => {
  clearEnemySyncRegistry();
  setEnemySyncRole({ isMultiplayer: true, isHost: false });

  const boss = makeFakeEnemy("z3_boss_requin", 0, 10500, 600, { tag: "requin-boss" });
  registerSyncedEnemy("z3_boss_requin", boss);
  assert.equal(boss._netTargetPos, undefined);

  // Simule une position synchronisée par sync_boss loin du spawn initial
  boss.pos.x = 2400;
  boss.pos.y = 10850;
  stepRemoteEnemyInterpolation({ dt: () => 0.016 }, { x: 2200, y: 10800 });

  assert.equal(boss.pos.x, 2400);
  assert.equal(boss.pos.y, 10850);
});

test("setEnemySyncRole restaure entity.move quand un guest est promu hôte", () => {
  clearEnemySyncRegistry();
  setEnemySyncRole({ isMultiplayer: true, isHost: false });

  const enemy = makeFakeEnemy("z1_g0_0", 100, 200);
  registerSyncedEnemy("z1_g0_0", enemy);
  enemy.move(25, 0);
  assert.equal(enemy.getMoveCalls().length, 0);

  setEnemySyncRole({ isMultiplayer: true, isHost: true });
  enemy.move(25, 0);
  assert.equal(enemy.getMoveCalls().length, 1);
});
