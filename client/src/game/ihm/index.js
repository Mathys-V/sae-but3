// client/src/game/ihm/index.js
export { default as IhmCardViewer } from "./components/IhmCardViewer";
export { default as IhmViewportSimulator } from "./components/IhmViewportSimulator";
export { default as IhmMultiLobby } from "./components/IhmMultiLobby";
export { default as IhmMultiArenaBar } from "./components/IhmMultiArenaBar";
export { default as IhmRankingModal } from "./components/IhmRankingModal";
export { default as IhmAudioToggle } from "./components/IhmAudioToggle";
export { default as IhmRoundDots } from "./components/IhmRoundDots";
export { default as IhmSkillsReport } from "./components/IhmSkillsReport";
export { playIhmSfx } from "./audio/ihmAudio";
export { useIhmAudioEffects } from "./audio/useIhmAudioEffects";
export { useIhmKeyboardShortcuts } from "./hooks/useIhmKeyboardShortcuts";
export { useIhmStore } from "./store/ihmStore";
export {
  IHM_MULTI_ROUNDS,
  IHM_MULTI_TIME_MS,
  IHM_PRESSURE_CAP_MS,
  IHM_FIRST_EYE_BONUS,
  IHM_SPAM_PENALTY,
  IHM_MULTI_HINTS,
  buildRealMultiRankings,
  computeIhmMultiRoundScore,
  generateSeededMultiDeck,
  isSprintRound,
} from "./utils/ihmMultiRules";
export {
  generateSessionQuestions,
  generateThematicQuestions,
  THEMATIC_AXES,
  ALL_QUESTIONS_POOL,
} from "./data/questionGenerator";
export { QUESTIONS_EASY } from "./data/questionsEasy";
export { QUESTIONS_MEDIUM } from "./data/questionsMedium";
export { QUESTIONS_HARD } from "./data/questionsHard";
