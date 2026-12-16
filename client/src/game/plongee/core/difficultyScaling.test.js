import test from "node:test";
import assert from "node:assert/strict";
import {
  REVIVE_HOLD_DURATION_SEC,
  REVIVE_INTERACT_RADIUS,
  SOS_BUBBLE_DURATION_SEC,
  computeReviveRestoreStats,
  getPlongeeMultiScaling,
  scaleHpValue,
  scaleSpawnCount,
} from "./difficultyScaling.js";

test("getPlongeeMultiScaling scales HP, Boss Requin, spawns and damage from 1 to 4 players", () => {
  const s1 = getPlongeeMultiScaling(1);
  const s2 = getPlongeeMultiScaling(2);
  const s3 = getPlongeeMultiScaling(3);
  const s4 = getPlongeeMultiScaling(4);

  assert.equal(s1.bossHp, 600);
  assert.equal(s1.sosDurationSec, 0);
  assert.equal(s2.bossHp, 1150);
  assert.equal(s3.bossHp, 1700);
  assert.equal(s4.bossHp, 2250);
  assert.equal(s4.monsterHpMult, 3.1);
  assert.equal(s4.sosDurationSec, 30);
  assert.equal(scaleHpValue(100, s2.monsterHpMult), 175);
  assert.equal(scaleSpawnCount(8, s4.spawnMult), 12);
});

test("SOS revive balancing uses 30s bubble, 10s hold, 160px radius, and partial HP/O2 restore", () => {
  assert.equal(SOS_BUBBLE_DURATION_SEC, 30);
  assert.equal(REVIVE_HOLD_DURATION_SEC, 10);
  assert.equal(REVIVE_INTERACT_RADIUS, 160);
  assert.deepEqual(computeReviveRestoreStats(100, 60), { hp: 35, o2: 24 });
  assert.deepEqual(computeReviveRestoreStats(20, 20), { hp: 15, o2: 15 });
});
