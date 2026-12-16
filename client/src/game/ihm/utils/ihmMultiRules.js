import { createSeededRng } from "../../../utils/seededRandom.js";
import { generateSessionQuestions } from "../data/questionGenerator.js";

export const IHM_MULTI_ROUNDS = 15;
export const IHM_MULTI_TIME_MS = 12000;
export const IHM_PRESSURE_CAP_MS = 6000;
export const IHM_FIRST_EYE_BONUS = 35;
export const IHM_SPAM_PENALTY = -40;
export const IHM_MULTI_HINTS = 1;
export const IHM_SPRINT_START_INDEX = 12; // Manches 13, 14, 15 (0-indexed)

const MULTI_COIN_REWARDS = [120, 80, 50, 30];

export function generateSeededMultiDeck(worldSeed) {
  const rng = createSeededRng(worldSeed);
  return generateSessionQuestions({
    easyCount: 3,
    mediumCount: 7,
    hardCount: 5,
    rng,
  });
}

export function isSprintRound(roundIndex) {
  return Number(roundIndex) >= IHM_SPRINT_START_INDEX;
}

export function computeIhmMultiRoundScore({
  isCorrect,
  timeRemainingMs,
  streak,
  usedHint,
  roundIndex,
}) {
  const sprintMult = isSprintRound(roundIndex) ? 1.5 : 1;
  if (!isCorrect) {
    return {
      scoreDelta: IHM_SPAM_PENALTY,
      timeBonus: 0,
      newStreak: 0,
      sprintMult,
    };
  }

  const newStreak = (streak || 0) + 1;
  const speedRatio = Math.max(0, Math.min(1, timeRemainingMs / IHM_MULTI_TIME_MS));
  const timeBonus = usedHint ? 0 : Math.round(speedRatio * 50);
  const rawPoints = 100 + (newStreak - 1) * 25 + timeBonus;
  return {
    scoreDelta: Math.round(rawPoints * sprintMult),
    timeBonus: Math.round(timeBonus * sprintMult),
    newStreak,
    sprintMult,
  };
}

export function buildRealMultiRankings(standings = [], myId = null) {
  const sorted = [...standings].sort((a, b) =>
    b.score !== a.score ? b.score - a.score : (a.avgTimeMs || 0) - (b.avgTimeMs || 0),
  );
  return sorted.map((item, idx) => {
    const uid = String(item.user_id ?? item.id ?? "");
    return {
      ...item,
      rank: idx + 1,
      coinsWon: MULTI_COIN_REWARDS[idx] || 20,
      isMe: Boolean(item.isMe) || (myId != null && uid === String(myId)),
    };
  });
}
