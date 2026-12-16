import test from "node:test";
import assert from "node:assert/strict";
import {
  IHM_MULTI_ROUNDS,
  IHM_SPAM_PENALTY,
  buildRealMultiRankings,
  computeIhmMultiRoundScore,
  generateSeededMultiDeck,
} from "./ihmMultiRules.js";

test("generateSeededMultiDeck returns 15 deterministic questions across 2 clients", () => {
  const deckA = generateSeededMultiDeck(777777);
  const deckB = generateSeededMultiDeck(777777);
  assert.equal(deckA.length, IHM_MULTI_ROUNDS);
  assert.deepEqual(
    deckA.map((q) => ({ sourceId: q.sourceId, correctOption: q.correctOption })),
    deckB.map((q) => ({ sourceId: q.sourceId, correctOption: q.correctOption })),
  );
});

test("computeIhmMultiRoundScore handles anti-spam, hint without speed bonus, and Sprint x1.5", () => {
  const wrong = computeIhmMultiRoundScore({
    isCorrect: false,
    timeRemainingMs: 11000,
    streak: 3,
    usedHint: false,
    roundIndex: 0,
  });
  assert.equal(wrong.scoreDelta, IHM_SPAM_PENALTY);
  assert.equal(wrong.newStreak, 0);

  const withHint = computeIhmMultiRoundScore({
    isCorrect: true,
    timeRemainingMs: 10000,
    streak: 0,
    usedHint: true,
    roundIndex: 2,
  });
  assert.equal(withHint.timeBonus, 0);
  assert.equal(withHint.scoreDelta, 100);

  const sprint = computeIhmMultiRoundScore({
    isCorrect: true,
    timeRemainingMs: 12000,
    streak: 1,
    usedHint: false,
    roundIndex: 13,
  });
  assert.equal(sprint.sprintMult, 1.5);
  assert.equal(sprint.scoreDelta, Math.round((100 + 25 + 50) * 1.5));
});

test("buildRealMultiRankings sorts by score desc then avgTime asc", () => {
  const rankings = buildRealMultiRankings(
    [
      { id: "1", pseudo: "A", score: 500, avgTimeMs: 3200 },
      { id: "2", pseudo: "B", score: 500, avgTimeMs: 2100 },
      { id: "3", pseudo: "C", score: 800, avgTimeMs: 4000 },
    ],
    "2",
  );
  assert.deepEqual(
    rankings.map((r) => r.pseudo),
    ["C", "B", "A"],
  );
  assert.equal(rankings[1].isMe, true);
  assert.equal(rankings[0].coinsWon, 120);
});
