import test from "node:test";
import assert from "node:assert/strict";
import { CREDITS_SECTIONS } from "../../data/creditsData.js";
import {
  TUTO_STAGE_ORDER,
  buildTutoDialogues,
  getNextTutoStage,
  getStageObjectiveMeta,
  isDialogueStage,
} from "./tutoStages.js";

const SAMPLE_BINDINGS = {
  general: {
    moveLeft: { primary: "q", secondary: "ArrowLeft" },
    moveRight: { primary: "d", secondary: "ArrowRight" },
  },
  boss: {
    jump: { primary: "Space", secondary: "z" },
    shoot: { primary: "MouseLeft", secondary: "j" },
  },
};

test("TUTO_STAGE_ORDER enchaîne correctement dialogues et phases jouables jusqu'à completed", () => {
  let current = TUTO_STAGE_ORDER[0];
  const visited = [current];

  while (current !== "completed") {
    current = getNextTutoStage(current);
    visited.push(current);
    assert.ok(visited.length <= TUTO_STAGE_ORDER.length + 1);
  }

  assert.deepEqual(visited, TUTO_STAGE_ORDER);
  assert.equal(getNextTutoStage("completed"), "completed");
});

test("isDialogueStage identifie uniquement les 4 temps de dialogue du Doyen", () => {
  const dialogues = TUTO_STAGE_ORDER.filter((stage) => isDialogueStage(stage));
  assert.deepEqual(dialogues, [
    "dialogue_intro",
    "dialogue_combat",
    "dialogue_audit",
    "dialogue_outro",
  ]);
});

test("buildTutoDialogues injecte les vraies touches configurées dans les répliques (sans dash)", () => {
  const dialogues = buildTutoDialogues(SAMPLE_BINDINGS);

  for (const key of ["dialogue_intro", "dialogue_combat", "dialogue_audit", "dialogue_outro"]) {
    const entry = dialogues[key];
    assert.ok(entry, `Dialogue manquant pour ${key}`);
    assert.ok(Array.isArray(entry.lines) && entry.lines.length >= 3);
    assert.ok(entry.badge.length > 0);
    assert.ok(entry.ctaLabel.length > 0);
  }

  assert.match(dialogues.dialogue_intro.lines[2], /\[Q \/ ←\]/);
  assert.match(dialogues.dialogue_intro.lines[2], /\[Espace \/ Z\]/);
  assert.match(dialogues.dialogue_combat.lines[2], /\[Clic G\. \/ J\]/);
  assert.doesNotMatch(dialogues.dialogue_combat.lines.join(" "), /Dash/i);
});

test("getStageObjectiveMeta fournit des métadonnées cohérentes pour chaque étape du HUD", () => {
  const moveMeta = getStageObjectiveMeta("phase_move", { coins: 2 });
  assert.equal(moveMeta.stepNumber, 1);
  assert.match(moveMeta.progressLabel, /2 \/ 3/);

  const combatMeta = getStageObjectiveMeta("phase_combat", {
    targetsDestroyed: 1,
  });
  assert.equal(combatMeta.stepNumber, 2);
  assert.match(combatMeta.progressLabel, /Bugs neutralisés : 1 \/ 2/);
});

test("CREDITS_SECTIONS couvre tous les jeux et pages avec des identifiants uniques", () => {
  const expectedIds = ["portail", "tutoriel", "casino", "ihm", "plongee", "boss"];
  assert.deepEqual(
    CREDITS_SECTIONS.map((s) => s.id),
    expectedIds,
  );

  const seenItemIds = new Set();
  for (const section of CREDITS_SECTIONS) {
    assert.ok(section.title.length > 0);
    assert.ok(section.routeLabel.length > 0);
    assert.ok(Array.isArray(section.items) && section.items.length >= 2);
    for (const item of section.items) {
      assert.ok(!seenItemIds.has(item.id), `Doublon ID crédit : ${item.id}`);
      seenItemIds.add(item.id);
      assert.ok(item.author.length > 0);
      assert.ok(item.license.length > 0);
      assert.ok(item.asset.length > 0);
    }
  }
});
