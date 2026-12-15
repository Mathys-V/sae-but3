import test from "node:test";
import assert from "node:assert/strict";
import { calculerScoreCasino } from "./logic.js";

test("casino score is net winnings after paid wagers", () => {
  assert.equal(calculerScoreCasino({ winnings: 50, paidSpins: 3 }), 35);
});

test("casino score keeps free-spin winnings without charging a stake", () => {
  assert.equal(calculerScoreCasino({ winnings: 20, paidSpins: 0 }), 20);
});

test("casino score can be negative when wagers exceed winnings", () => {
  assert.equal(calculerScoreCasino({ winnings: 0, paidSpins: 3 }), -15);
});
