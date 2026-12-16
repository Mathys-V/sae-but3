// client/src/game/ihm/store/ihmStore.js
import { create } from "zustand";
import {
  THEMATIC_AXES,
  generateSessionQuestions,
  generateThematicQuestions,
  generateReviewQuestions,
} from "../data/questionGenerator.js";
import {
  IHM_MULTI_HINTS,
  computeIhmMultiRoundScore,
  generateSeededMultiDeck,
} from "../utils/ihmMultiRules.js";

const ROUND_TIME_LIMIT_MS = 15000; // 15 secondes par round en solo
const BASE_POINTS = 100;
const STREAK_BONUS = 25;
const MAX_SPEED_BONUS = 50;

function computeRoundOutcome(state, isCorrect, timeRemainingMs) {
  if (state.sessionMode === "multi") {
    const multiRes = computeIhmMultiRoundScore({
      isCorrect,
      timeRemainingMs,
      streak: state.streak,
      usedHint: state.hintUsedThisRound,
      roundIndex: state.currentRoundIndex,
    });
    return {
      pointsEarned: multiRes.scoreDelta,
      timeBonus: multiRes.timeBonus,
      newStreak: multiRes.newStreak,
    };
  }
  if (!isCorrect) {
    return { pointsEarned: 0, timeBonus: 0, newStreak: 0 };
  }
  const newStreak = state.streak + 1;
  const speedRatio = Math.max(0, Math.min(1, timeRemainingMs / ROUND_TIME_LIMIT_MS));
  let timeBonus = Math.round(speedRatio * MAX_SPEED_BONUS);
  if (state.hintUsedThisRound) {
    timeBonus = Math.round(timeBonus * 0.5);
  }
  return {
    pointsEarned: BASE_POINTS + (newStreak - 1) * STREAK_BONUS + timeBonus,
    timeBonus,
    newStreak,
  };
}

function buildHistoryEntry({
  round,
  question,
  chosenOption,
  isCorrect,
  isTimeout,
  pointsEarned,
  timeBonus,
}) {
  return {
    round,
    questionId: question.id,
    sourceId: question.sourceId,
    difficulty: question.difficulty || "medium",
    title: question.title,
    categoryLabel: question.categoryLabel,
    targetViewport: question.targetViewport,
    viewportLabel: question.viewportLabel,
    chosenOption,
    correctOption: question.correctOption,
    isCorrect,
    isTimeout,
    pointsEarned,
    timeBonus,
    explanation: question.explanation,
    variantA: question.variantA,
    variantB: question.variantB,
  };
}

export const useIhmStore = create((set, get) => ({
  questions: generateSessionQuestions(),
  currentRoundIndex: 0,
  score: 0,
  streak: 0,
  maxStreak: 0,
  history: [],
  selectedOption: null, // "A" | "B" | "TIMEOUT" | null
  roundFeedback: null,
  isGameOver: false,
  isReviewMode: false,
  sessionMode: "classic", // "classic" | "training" | "review"
  sessionThemeLabel: null,
  hintsRemaining: 2,
  hintUsedThisRound: false,
  coinsEarned: 0,
  viewportMode: "desktop",

  setViewportMode: (mode) => set({ viewportMode: mode }),

  startSoloGame: () => {
    const freshQuestions = generateSessionQuestions();
    set({
      questions: freshQuestions,
      currentRoundIndex: 0,
      score: 0,
      streak: 0,
      maxStreak: 0,
      history: [],
      selectedOption: null,
      roundFeedback: null,
      isGameOver: false,
      isReviewMode: false,
      sessionMode: "classic",
      sessionThemeLabel: null,
      hintsRemaining: 2,
      hintUsedThisRound: false,
      coinsEarned: 0,
      viewportMode: "desktop",
    });
  },

  startSeededMultiGame: (worldSeed) => {
    const seededQuestions = generateSeededMultiDeck(worldSeed);
    set({
      questions: seededQuestions,
      currentRoundIndex: 0,
      score: 0,
      streak: 0,
      maxStreak: 0,
      history: [],
      selectedOption: null,
      roundFeedback: null,
      isGameOver: false,
      isReviewMode: false,
      sessionMode: "multi",
      sessionThemeLabel: null,
      hintsRemaining: IHM_MULTI_HINTS,
      hintUsedThisRound: false,
      coinsEarned: 0,
      viewportMode: "desktop",
    });
  },

  applyAuthoritativeScore: (score) => {
    set({ score: Math.max(0, Number(score) || 0) });
  },

  startThematicTraining: (axisId) => {
    const axis = THEMATIC_AXES.find((a) => a.id === axisId);
    const thematicQuestions = generateThematicQuestions(axisId, 10);
    if (!axis || thematicQuestions.length === 0) return;
    set({
      questions: thematicQuestions,
      currentRoundIndex: 0,
      score: 0,
      streak: 0,
      maxStreak: 0,
      history: [],
      selectedOption: null,
      roundFeedback: null,
      isGameOver: false,
      isReviewMode: false,
      sessionMode: "training",
      sessionThemeLabel: axis.label,
      hintsRemaining: 2,
      hintUsedThisRound: false,
      coinsEarned: 0,
      viewportMode: "desktop",
    });
  },

  startReviewMistakes: (sourceIds) => {
    const reviewQuestions = generateReviewQuestions(sourceIds);
    if (reviewQuestions.length === 0) return;
    set({
      questions: reviewQuestions,
      currentRoundIndex: 0,
      score: 0,
      streak: 0,
      maxStreak: 0,
      history: [],
      selectedOption: null,
      roundFeedback: null,
      isGameOver: false,
      isReviewMode: true,
      sessionMode: "review",
      sessionThemeLabel: null,
      hintsRemaining: 2,
      hintUsedThisRound: false,
      coinsEarned: 0,
      viewportMode: "desktop",
    });
  },

  useHint: () => {
    const state = get();
    if (
      state.hintsRemaining <= 0 ||
      state.hintUsedThisRound ||
      state.selectedOption !== null ||
      state.isGameOver
    ) {
      return;
    }
    set({
      hintsRemaining: state.hintsRemaining - 1,
      hintUsedThisRound: true,
    });
  },

  submitAnswer: (chosenOption, timeRemainingMs) => {
    const state = get();
    if (state.selectedOption !== null || state.isGameOver) return null;

    const currentQuestion = state.questions[state.currentRoundIndex];
    if (!currentQuestion) return null;

    const isCorrect = chosenOption === currentQuestion.correctOption;
    const { pointsEarned, timeBonus, newStreak } = computeRoundOutcome(
      state,
      isCorrect,
      timeRemainingMs,
    );

    const newScore = Math.max(0, state.score + pointsEarned);
    const newMaxStreak = Math.max(state.maxStreak, newStreak);

    const feedback = {
      isCorrect,
      isTimeout: false,
      chosenOption,
      correctOption: currentQuestion.correctOption,
      pointsEarned,
      timeBonus,
      streak: newStreak,
      explanation: currentQuestion.explanation,
    };

    const entry = buildHistoryEntry({
      round: state.currentRoundIndex + 1,
      question: currentQuestion,
      chosenOption,
      isCorrect,
      isTimeout: false,
      pointsEarned,
      timeBonus,
    });

    set({
      selectedOption: chosenOption,
      roundFeedback: feedback,
      score: newScore,
      streak: newStreak,
      maxStreak: newMaxStreak,
      history: [...state.history, entry],
    });
    return {
      isCorrect,
      pointsEarned,
      timeBonus,
      newScore,
      newStreak,
    };
  },

  submitTimeout: () => {
    const state = get();
    if (state.selectedOption !== null || state.isGameOver) return;

    const currentQuestion = state.questions[state.currentRoundIndex];
    if (!currentQuestion) return;

    const feedback = {
      isCorrect: false,
      isTimeout: true,
      chosenOption: "TIMEOUT",
      correctOption: currentQuestion.correctOption,
      pointsEarned: 0,
      timeBonus: 0,
      streak: 0,
      explanation: currentQuestion.explanation,
    };

    const entry = buildHistoryEntry({
      round: state.currentRoundIndex + 1,
      question: currentQuestion,
      chosenOption: "TIMEOUT",
      isCorrect: false,
      isTimeout: true,
      pointsEarned: 0,
      timeBonus: 0,
    });

    set({
      selectedOption: "TIMEOUT",
      roundFeedback: feedback,
      streak: 0,
      history: [...state.history, entry],
    });
  },

  nextRound: () => {
    const state = get();
    const nextIndex = state.currentRoundIndex + 1;

    if (nextIndex >= state.questions.length) {
      const coins =
        state.sessionMode === "training"
          ? Math.max(3, Math.floor(state.score / 40))
          : Math.max(5, Math.floor(state.score / 30));
      set({
        isGameOver: true,
        coinsEarned: coins,
        selectedOption: null,
        roundFeedback: null,
        hintUsedThisRound: false,
      });
    } else {
      set({
        currentRoundIndex: nextIndex,
        selectedOption: null,
        roundFeedback: null,
        hintUsedThisRound: false,
      });
    }
  },

  resetGame: () => {
    get().startSoloGame();
  },
}));
