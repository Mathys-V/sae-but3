import test from "node:test";
import assert from "node:assert/strict";
import {
  REQUIRED_BOSS_GAMES,
  computeAcademicMention,
  computeBossUnlockStatus,
  computeCursusUnlockStatus,
} from "./bossPersistence.js";

test("REQUIRED_BOSS_GAMES exige exactement les 3 mini-jeux sans le tutoriel", () => {
  const keys = REQUIRED_BOSS_GAMES.map((g) => g.gameKey);
  assert.deepEqual(keys, ["casino", "ihm-clash", "plongee"]);
  assert.equal(keys.includes("tutoriel"), false);
});

test("computeBossUnlockStatus reste verrouillé tant qu'il manque un des 3 jeux", () => {
  const status = computeBossUnlockStatus(
    {
      tutoriel: { best_score: 100 },
      casino: { best_score: 650 },
      "ihm-clash": { best_score: 1500 },
    },
    {},
    false,
  );
  assert.equal(status.completedCount, 2);
  assert.equal(status.allCompleted, false);
  assert.equal(status.unlocked, false);
});

test("computeBossUnlockStatus se déverrouille dès que les 3 jeux sont complétés (serveur ou local, incluant blackjack)", () => {
  const status = computeBossUnlockStatus(
    {
      "ihm-clash": { best_score: 1450 },
      plongee: { best_time_seconds: 185 },
    },
    {
      blackjack: { bestScore: 600 },
    },
    false,
  );
  assert.equal(status.completedCount, 3);
  assert.equal(status.allCompleted, true);
  assert.equal(status.unlocked, true);
});

test("computeBossUnlockStatus autorise l'accès immédiat quand devUnlocked est actif", () => {
  const status = computeBossUnlockStatus(null, {}, true);
  assert.equal(status.completedCount, 0);
  assert.equal(status.allCompleted, false);
  assert.equal(status.devUnlocked, true);
  assert.equal(status.unlocked, true);
});

test("computeAcademicMention attribue les mentions cohérentes avec le score, les PV et le checkpoint", () => {
  assert.equal(computeAcademicMention(2200, 90, false).label, "Félicitations du Jury 👑");
  assert.equal(computeAcademicMention(2200, 90, true).label, "Bien");
  assert.equal(computeAcademicMention(1500, 60, false).label, "Très Bien");
  assert.equal(computeAcademicMention(600, 20, true).label, "Passable");
});

test("computeCursusUnlockStatus suit la progression BUT 1 -> BUT 2 -> BUT 3 -> Boss avec toggles Démo", () => {
  const initial = computeCursusUnlockStatus(null, {}, { but2: false, but3: false }, false);
  assert.equal(initial.but2Unlocked, false);
  assert.equal(initial.but3Unlocked, false);
  assert.equal(initial.boss.unlocked, false);

  const afterBut1 = computeCursusUnlockStatus(
    { casino: { best_score: 500 } },
    {},
    { but2: false, but3: false },
    false,
  );
  assert.equal(afterBut1.but2NaturallyUnlocked, true);
  assert.equal(afterBut1.but2Unlocked, true);
  assert.equal(afterBut1.but3Unlocked, false);
  assert.equal(afterBut1.boss.unlocked, false);

  const afterBut2 = computeCursusUnlockStatus(
    { casino: { best_score: 500 }, "ihm-clash": { best_score: 1200 } },
    {},
    { but2: false, but3: false },
    false,
  );
  assert.equal(afterBut2.but3NaturallyUnlocked, true);
  assert.equal(afterBut2.but3Unlocked, true);
  assert.equal(afterBut2.boss.unlocked, false);

  const viaDemo = computeCursusUnlockStatus(null, {}, { but2: true, but3: true }, false);
  assert.equal(viaDemo.but2NaturallyUnlocked, false);
  assert.equal(viaDemo.but2Unlocked, true);
  assert.equal(viaDemo.but3NaturallyUnlocked, false);
  assert.equal(viaDemo.but3Unlocked, true);
  assert.equal(viaDemo.boss.unlocked, false);
});
