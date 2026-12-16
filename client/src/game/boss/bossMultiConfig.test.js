import test from "node:test";
import assert from "node:assert/strict";
import { getBossMultiScaling } from "./bossMultiConfig.js";

test("getBossMultiScaling scales all 4 Boss Final phases across 1-4 players", () => {
  const b1 = getBossMultiScaling(1);
  const b2 = getBossMultiScaling(2);
  const b3 = getBossMultiScaling(3);
  const b4 = getBossMultiScaling(4);

  assert.equal(b1.bossMaxHp, 2400);
  assert.equal(b4.bossMaxHp, 5700);
  assert.equal(b1.phase1RequiredSeals, 4);
  assert.equal(b4.phase1RequiredSeals, 10);
  assert.equal(b2.phase2RequiredValidations, 8);
  assert.equal(b4.phase2RequiredValidations, 14);
  assert.ok(b4.phase2AdwareIntervalMs < b1.phase2AdwareIntervalMs);
  assert.equal(b3.phase4GoldOrbsCount, 2);
  assert.equal(b4.phase3ExtraHazards, 3);
});
