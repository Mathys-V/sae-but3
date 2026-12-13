// client/src/game/ihm/data/questionGenerator.js
import { QUESTIONS_EASY } from "./questionsEasy.js";
import { QUESTIONS_MEDIUM } from "./questionsMedium.js";
import { QUESTIONS_HARD } from "./questionsHard.js";

/**
 * Algorithme de tirage aléatoire sans remise (Fisher-Yates shuffle)
 */
function sampleWithoutReplacement(array, count, rng = Math.random) {
  const clone = [...array];
  for (let i = clone.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [clone[i], clone[j]] = [clone[j], clone[i]];
  }
  return clone.slice(0, count);
}

/**
 * Prépare une question en randomisant la position de la bonne réponse (A ou B)
 * pour empêcher toute mémorisation par cœur.
 */
function prepareQuestion(rawQ, displayIndex, rng = Math.random) {
  // 50% de chance d'attribuer la bonne réponse à l'interface A ou B
  const isATheWinner = rng() < 0.5;
  const correctOption = isATheWinner ? "A" : "B";

  const variantA = isATheWinner
    ? { ...rawQ.correctVariant, isCorrect: true }
    : { ...rawQ.incorrectVariant, isCorrect: false };

  const variantB = isATheWinner
    ? { ...rawQ.incorrectVariant, isCorrect: false }
    : { ...rawQ.correctVariant, isCorrect: true };

  return {
    id: displayIndex + 1,
    sourceId: rawQ.id,
    difficulty: rawQ.difficulty,
    category: rawQ.category,
    categoryLabel: rawQ.categoryLabel,
    title: rawQ.title,
    targetViewport: rawQ.targetViewport,
    viewportLabel: rawQ.viewportLabel,
    instruction: rawQ.instruction,
    correctOption,
    explanation: rawQ.explanation,
    variantA,
    variantB,
  };
}

/**
 * Génère une session de jeu progressive de 20 manches :
 * - 5 manches FACILES (tirées au sort parmi 20)
 * - 10 manches MOYENNES (tirées au sort parmi 40)
 * - 5 manches DIFFICILES (tirées au sort parmi 20)
 */
export function generateSessionQuestions({
  easyCount = 5,
  mediumCount = 10,
  hardCount = 5,
  rng = Math.random,
} = {}) {
  const selectedEasy = sampleWithoutReplacement(QUESTIONS_EASY, easyCount, rng);
  const selectedMedium = sampleWithoutReplacement(
    QUESTIONS_MEDIUM,
    mediumCount,
    rng,
  );
  const selectedHard = sampleWithoutReplacement(QUESTIONS_HARD, hardCount, rng);

  const rawSession = [...selectedEasy, ...selectedMedium, ...selectedHard];

  return rawSession.map((q, idx) => prepareQuestion(q, idx, rng));
}

export const THEMATIC_AXES = [
  {
    id: "accessibility",
    label: "Accessibilité & Contrastes",
    categories: ["accessibility"],
    desc: "WCAG AA, focus clavier, sémantique et lisibilité",
  },
  {
    id: "responsive",
    label: "Mobile & Responsive",
    categories: ["responsive"],
    desc: "Zones tactiles 44px, écrans 375px / 768px et grilles",
  },
  {
    id: "forms-feedback",
    label: "Formulaires & Feedback",
    categories: ["forms", "feedback"],
    desc: "Validation, erreurs explicites et états système",
  },
  {
    id: "ergonomics",
    label: "Hiérarchie & Micro-design",
    categories: ["ergonomics"],
    desc: "Gestalt, alignements optiques et typographie",
  },
];

// Exportation globale pour compatibilité et tests
export const ALL_QUESTIONS_POOL = [
  ...QUESTIONS_EASY,
  ...QUESTIONS_MEDIUM,
  ...QUESTIONS_HARD,
];

/**
 * Génère une session d'entraînement ciblée sur un axe ergonomique (10 manches par défaut).
 * @param {string} axisId - Identifiant de l'axe dans THEMATIC_AXES.
 * @param {number} [count=10] - Nombre de questions à tirer sans remise.
 * @returns {Array<object>} Questions préparées.
 */
export function generateThematicQuestions(axisId, count = 10) {
  const axis = THEMATIC_AXES.find((a) => a.id === axisId);
  if (!axis) return [];
  const pool = ALL_QUESTIONS_POOL.filter((q) =>
    axis.categories.includes(q.category),
  );
  const selected = sampleWithoutReplacement(pool, Math.min(count, pool.length));
  return selected.map((q, idx) => prepareQuestion(q, idx));
}

/**
 * Génère une session ciblée de révision à partir des identifiants sources des questions ratées,
 * en re-randomisant la position A / B pour éviter la mémorisation mécanique.
 * @param {string[]} sourceIds - Identifiants sources (ex: ["E03", "M12", "H04"]).
 * @returns {Array<object>} Questions préparées pour la session de révision.
 */
export function generateReviewQuestions(sourceIds = []) {
  const uniqueIds = Array.from(new Set(sourceIds));
  const selected = uniqueIds
    .map((id) => ALL_QUESTIONS_POOL.find((q) => q.id === id))
    .filter(Boolean);

  return selected.map((q, idx) => prepareQuestion(q, idx));
}
