// client/src/game/ihm/store/ihmStore.js
import { create } from "zustand";
import {
  THEMATIC_AXES,
  generateSessionQuestions,
  generateThematicQuestions,
  generateReviewQuestions,
} from "../data/questionGenerator.js";

const ROUND_TIME_LIMIT_MS = 15000; // 15 secondes par round en solo
const BASE_POINTS = 100;
const STREAK_BONUS = 25;
const MAX_SPEED_BONUS = 50;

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
    if (state.selectedOption !== null || state.isGameOver) return;

    const currentQuestion = state.questions[state.currentRoundIndex];
    if (!currentQuestion) return;

    const isCorrect = chosenOption === currentQuestion.correctOption;
    let pointsEarned = 0;
    let timeBonus = 0;
    let newStreak = 0;

    if (isCorrect) {
      newStreak = state.streak + 1;
      const speedRatio = Math.max(0, Math.min(1, timeRemainingMs / ROUND_TIME_LIMIT_MS));
      timeBonus = Math.round(speedRatio * MAX_SPEED_BONUS);
      if (state.hintUsedThisRound) {
        timeBonus = Math.round(timeBonus * 0.5);
      }
      pointsEarned = BASE_POINTS + (newStreak - 1) * STREAK_BONUS + timeBonus;
    }

    const newScore = state.score + pointsEarned;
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
