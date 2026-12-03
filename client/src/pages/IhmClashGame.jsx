// client/src/pages/IhmClashGame.jsx
import { useEffect, useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useAuthStore } from "../store/authStore";
import { useEconomyStore } from "../game/casino/economyStore";
import {
  useIhmStore,
  THEMATIC_AXES,
  IhmViewportSimulator,
  IhmCardViewer,
  IhmMultiLobby,
  IhmRankingModal,
  IhmAudioToggle,
  IhmRoundDots,
  IhmSkillsReport,
  playIhmSfx,
  useIhmAudioEffects,
  useIhmKeyboardShortcuts,
} from "../game/ihm";
import { recordGameSession } from "../services/api";
import { confirmDialog, getAccountPersistenceNote } from "../store/dialogStore";
import Leaderboard from "../components/Leaderboard";
import DivingKeybindingsModal from "../components/DivingKeybindingsModal";
import {
  formatKeyLabel,
  useKeybindingsStore,
} from "../store/keybindingsStore";
import { markGamePlayed, recordPersonalBest } from "../utils/personalRecords";

const TIMER_TOTAL_MS = 15000;

/** Boutons de fin de partie, réutilisés en haut et en bas de l'écran de résultats. */
function EndNavButtons({ onRestart, onCatalogue, className = "pt-2" }) {
  return (
    <div className={`flex flex-col sm:flex-row gap-3 ${className}`}>
      <button type="button" onClick={onRestart} className="pixel-btn w-full !bg-red-700 hover:!bg-red-600 !text-white !font-sans font-bold">
        RETOURNER AUX EXPLICATIONS
      </button>
      <button type="button" onClick={onCatalogue} className="pixel-btn w-full !font-sans font-bold">
        CATALOGUE DES JEUX
      </button>
    </div>
  );
}

const DIFFICULTY_STYLES = {
  easy: { badge: "bg-emerald-950 text-emerald-300 border-emerald-700", label: "🟢 Facile" },
  hard: { badge: "bg-rose-950 text-rose-300 border-rose-700", label: "🔴 Expert" },
  medium: { badge: "bg-amber-950 text-amber-300 border-amber-700", label: "🟡 Moyen" },
};

const VIEWPORT_STYLES = {
  mobile: { badge: "bg-purple-950 text-purple-300 border-purple-700", label: "📱 Mobile 375px" },
  tablet: { badge: "bg-blue-950 text-blue-300 border-blue-700", label: "💻 Tablette 768px" },
  desktop: { badge: "bg-emerald-950 text-emerald-300 border-emerald-700", label: "🖥️ Desktop" },
};

function timerBarClass(ratio) {
  if (ratio > 0.5) return "bg-gradient-to-r from-emerald-600 to-emerald-400";
  if (ratio > 0.25) return "bg-gradient-to-r from-amber-600 to-amber-400";
  return "bg-gradient-to-r from-red-700 to-red-500";
}

function modeTabClass(isActive) {
  return `pixel-tab !font-sans font-bold ${isActive ? "active" : ""}`;
}

function buildMultiRankings(players, score, myAvgTimeMs) {
  const simulatedScores = players.map((p) =>
    p.isMe
      ? { pseudo: p.pseudo, avatar: p.avatar, score, avgTimeMs: myAvgTimeMs, isMe: true }
      : {
          pseudo: p.pseudo,
          avatar: p.avatar,
          score: Math.floor(650 + Math.random() * 450),
          avgTimeMs: Math.floor(1800 + Math.random() * 1200),
          isMe: false,
        },
  );

  simulatedScores.sort((a, b) => (b.score !== a.score ? b.score - a.score : a.avgTimeMs - b.avgTimeMs));

  const coinRewards = [100, 60, 40, 20];
  return simulatedScores.map((item, idx) => ({
    ...item,
    rank: idx + 1,
    coinsWon: coinRewards[idx] || 10,
  }));
}

function awardMultiResult(myResult, totalTimeMs, earnCoins, addWinnings, token) {
  if (!myResult) return;

  const awardCoins = earnCoins || addWinnings;
  if (typeof awardCoins === "function") {
    awardCoins(myResult.coinsWon);
  }
  const timeSeconds = Math.round(totalTimeMs / 1000);
  recordPersonalBest("ihm-clash", {
    score: myResult.score,
    timeSeconds,
    mode: "score_desc",
  });
  void recordGameSession(token, {
    game: "L'Oeil Critique",
    score: myResult.score,
    timeSeconds,
    completed: true,
    status: "finished",
  });
}

function TrainingSection({ onStartThematic }) {
  return (
    <div className="pt-4 mt-3 border-t border-gray-800 space-y-2.5 text-left">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold text-cyan-300 uppercase tracking-wide font-mono">
          🎯 Entraînement ciblé par compétence (10 manches — hors classement)
        </span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {THEMATIC_AXES.map((axis) => (
          <button
            key={axis.id}
            type="button"
            onClick={() => onStartThematic(axis.id)}
            className="text-left p-3 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700 hover:border-cyan-500/70 transition space-y-1 cursor-pointer"
          >
            <div className="text-xs sm:text-sm font-bold text-white">{axis.label}</div>
            <div className="text-[11px] text-slate-300 leading-snug">{axis.desc}</div>
          </button>
        ))}
      </div>
    </div>
  );
}

function getChoiceBadgeLabel(item) {
  if (item.isCorrect) return `✓ Réussi (+${item.pointsEarned} pts)`;
  if (item.isTimeout) return "⏱️ Temps écoulé (0 pt)";
  return "✗ Piège rencontré";
}

function getEndSubtitle({ sessionMode, sessionThemeLabel, totalCount }) {
  if (sessionMode === "training") {
    return `Entraînement terminé : ${sessionThemeLabel || "Compétence ciblée"} (${totalCount} manches).`;
  }
  if (sessionMode === "review") {
    return `Session de révision terminée (${totalCount} erreur${totalCount > 1 ? "s" : ""} revue${totalCount > 1 ? "s" : ""}).`;
  }
  return `Félicitations, vous avez complété l'ensemble des ${totalCount} manches du jeu !`;
}

function ReviewHistoryCard({ item, totalQuestions, isExpanded, onToggleExpand }) {
  const canInspectVisuals = Boolean(item.variantA && item.variantB);

  return (
    <div
      className={`p-4 rounded-lg border transition-all space-y-3 ${
        item.isCorrect
          ? "bg-emerald-950/20 border-emerald-800/80"
          : "bg-rose-950/25 border-rose-800/80"
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gray-800/60 pb-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-gray-900 border border-gray-700 text-amber-300">
            Manche {item.round} / {totalQuestions}
          </span>
          <span className="text-xs font-mono px-2 py-0.5 rounded bg-purple-950/70 border border-purple-800 text-purple-300">
            {item.viewportLabel || "Standard"}
          </span>
          <span className="text-xs text-gray-400 font-medium">
            [{item.categoryLabel}]
          </span>
          <span
            className={`text-[10px] font-mono px-2 py-0.5 rounded border uppercase ${(DIFFICULTY_STYLES[item.difficulty] || DIFFICULTY_STYLES.medium).badge}`}
          >
            {(DIFFICULTY_STYLES[item.difficulty] || DIFFICULTY_STYLES.medium).label}
          </span>
          <h4 className="text-sm font-bold text-white">{item.title}</h4>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`text-xs font-bold px-2.5 py-0.5 rounded font-mono ${
              item.isCorrect
                ? "bg-emerald-900 text-emerald-300 border border-emerald-700"
                : "bg-rose-900 text-rose-300 border border-rose-700"
            }`}
          >
            {getChoiceBadgeLabel(item)}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono">
        <div
          className={`p-2 rounded border ${
            item.isCorrect
              ? "bg-emerald-950/40 border-emerald-700 text-emerald-200"
              : "bg-rose-950/40 border-rose-700 text-rose-200"
          }`}
        >
          Votre choix :{" "}
          <strong className="font-bold">
            {item.isTimeout
              ? "⏱️ Temps écoulé (aucun vote)"
              : `Interface ${item.chosenOption}`}
          </strong>
        </div>
        <div className="p-2 rounded border bg-gray-900/80 border-gray-700 text-gray-200">
          Bonne réponse :{" "}
          <strong className="font-bold text-amber-300">
            Interface {item.correctOption}
          </strong>
        </div>
      </div>

      <div className="text-xs sm:text-sm text-gray-300 leading-relaxed bg-gray-950/80 p-3 rounded border border-gray-800/80">
        <strong className="text-amber-400 block mb-1 font-bold">
          💡 EXPLICATION DE LA RÉPONSE :
        </strong>
        {item.explanation}
      </div>

      {canInspectVisuals && (
        <div>
          <button
            type="button"
            onClick={() => onToggleExpand(item.round)}
            className="pixel-btn !px-3 !py-1.5 text-xs !font-sans font-bold !border-cyan-700 !text-cyan-200"
          >
            👁️ {isExpanded ? "Masquer les maquettes A / B" : "Revoir les maquettes A / B"}
          </button>

          {isExpanded && (
            <div className="mt-3 p-3 rounded-lg bg-slate-950/90 border border-cyan-900/60">
              <IhmViewportSimulator targetViewport={item.targetViewport || "mobile"}>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 w-full items-stretch">
                  <IhmCardViewer
                    variant={item.variantA}
                    targetViewport={item.targetViewport || "mobile"}
                    optionLabel="A"
                    onSelect={() => {}}
                    isSelected={item.chosenOption === "A"}
                    showResult
                    isCorrect={item.correctOption === "A"}
                    showXRay
                  />
                  <IhmCardViewer
                    variant={item.variantB}
                    targetViewport={item.targetViewport || "mobile"}
                    optionLabel="B"
                    onSelect={() => {}}
                    isSelected={item.chosenOption === "B"}
                    showResult
                    isCorrect={item.correctOption === "B"}
                    showXRay
                  />
                </div>
              </IhmViewportSimulator>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function buildFeedbackHeadline(roundFeedback) {
  if (!roundFeedback) return "";
  if (roundFeedback.isCorrect) {
    return `EXCELLENT CHOIX ! (+${roundFeedback.pointsEarned} PTS)`;
  }
  if (roundFeedback.isTimeout) {
    return `⏱️ TEMPS ÉCOULÉ ! (0 PT — Bonne réponse : Interface ${roundFeedback.correctOption})`;
  }
  return `PIÈGE ERGONOMIQUE DÉTECTÉ (Bonne réponse : Interface ${roundFeedback.correctOption})`;
}

function getHintButtonClass(hintUsedThisRound, hintsRemaining) {
  if (hintUsedThisRound) return "!border-cyan-400 !text-cyan-200";
  if (hintsRemaining > 0) return "!border-amber-500/70 !text-amber-200";
  return "opacity-45 cursor-not-allowed";
}

function getTimerTextClass(isKeysOpen, isUrgent) {
  if (isKeysOpen) return "text-cyan-300";
  if (isUrgent) return "text-red-400 font-black animate-pulse";
  return "text-amber-400";
}

function getFeedbackIcon(roundFeedback) {
  if (roundFeedback.isCorrect) return "🎉";
  if (roundFeedback.isTimeout) return "⏱️";
  return "⚠️";
}

function filterReviewHistory(history, reviewFilter) {
  if (reviewFilter === "correct") return history.filter((item) => item.isCorrect);
  if (reviewFilter === "incorrect") return history.filter((item) => !item.isCorrect);
  return history;
}

function IhmBriefingScreen({
  gameMode,
  onChangeMode,
  onStartSolo,
  onStartThematic,
  onStartMultiBattle,
  leaderboardRefreshKey,
}) {
  return (
    <div className="space-y-6 animate-fade-in max-w-3xl mx-auto pt-2">
      <div className="pixel-panel p-6 space-y-5 border-2 border-amber-600/80 shadow-lg">
        <div className="text-center space-y-2 border-b border-gray-800 pb-4">
          <img
            src="/assets/ui/games/icon_oeil_critique.png"
            alt="Logo L'Œil Critique"
            className="w-16 h-16 mx-auto object-contain pixelated drop-shadow-[0_4px_10px_rgba(0,0,0,0.85)]"
          />
          <h1 className="text-xl sm:text-2xl font-bold text-amber-400 uppercase tracking-wider font-sans">
            L'OEIL CRITIQUE
          </h1>
          <p className="text-xs sm:text-sm text-gray-300">
            Comparez 2 interfaces et choisissez celle qui respecte les bonnes pratiques du web.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-sans">
          <div className="p-3.5 bg-gray-950/80 border border-gray-800 rounded space-y-1">
            <div className="font-bold text-amber-300 flex items-center gap-1.5 font-mono">
              <span>📐</span>
              <span>1 FORMAT IMPOSÉ</span>
            </div>
            <p className="text-gray-300 text-xs leading-relaxed">
              Mobile (375px), Tablette ou Desktop selon la manche.
            </p>
          </div>

          <div className="p-3.5 bg-gray-950/80 border border-gray-800 rounded space-y-1">
            <div className="font-bold text-emerald-400 flex items-center gap-1.5 font-mono">
              <span>⚡</span>
              <span>DIFFICULTÉ PROGRESSIVE</span>
            </div>
            <p className="text-gray-300 text-xs leading-relaxed">
              5 faciles, 10 moyennes et 5 expertes tirées parmi 80 cas.
            </p>
          </div>

          <div className="p-3.5 bg-gray-950/80 border border-gray-800 rounded space-y-1">
            <div className="font-bold text-yellow-300 flex items-center gap-1.5 font-mono">
              <span>💰</span>
              <span>GAINS DE COINS</span>
            </div>
            <p className="text-gray-300 text-xs leading-relaxed">
              Remportez des pièces pour débloquer de nouveaux avatars.
            </p>
          </div>
        </div>

        <div className="pt-2 border-t border-gray-800">
          <div className="flex justify-center gap-2 mb-4">
            <button
              type="button"
              onClick={() => onChangeMode("solo")}
              className={modeTabClass(gameMode === "solo")}
            >
              <span>👤</span>
              <span>MODE SOLO (20 MANCHES)</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeMode("multi")}
              className={modeTabClass(gameMode === "multi")}
            >
              <span>👥</span>
              <span>MULTIJOUEUR (2 À 4 JOUEURS)</span>
            </button>
          </div>

          {gameMode === "solo" && (
            <div className="text-center space-y-3 pt-2">
              <button
                type="button"
                onClick={onStartSolo}
                className="pixel-btn w-full !py-3.5 !bg-red-700 hover:!bg-red-600 !text-white text-base font-bold !font-sans shadow-[0_0_15px_rgba(220,38,38,0.5)]"
              >
                ▶ DÉMARRER LE JEU CLASSÉ (20 MANCHES)
              </button>
              <p className="text-xs text-gray-400 font-sans">
                Chaque manche propose 2 interfaces. Identifiez la plus ergonomique sans vous faire piéger !
              </p>

              <TrainingSection onStartThematic={onStartThematic} />
            </div>
          )}

          {gameMode === "multi" && (
            <IhmMultiLobby onStartBattle={onStartMultiBattle} />
          )}
        </div>
      </div>

      <Leaderboard
        gameId="ihm-clash"
        title="Classement Mondial — L'Œil Critique"
        compact
        refreshKey={leaderboardRefreshKey}
      />
    </div>
  );
}

function IhmRoundHeader({
  currentRoundIndex,
  totalRounds,
  sessionMode,
  sessionThemeLabel,
  score,
  streak,
  selectedOption,
  hintsRemaining,
  hintUsedThisRound,
  onUseHint,
  isUrgent,
  isKeysOpen,
  timeRemainingMs,
  timerRatio,
  currentQ,
  history,
}) {
  const diffStyle = DIFFICULTY_STYLES[currentQ.difficulty] || DIFFICULTY_STYLES.medium;
  const vpStyle = VIEWPORT_STYLES[currentQ.targetViewport] || VIEWPORT_STYLES.desktop;
  const timerLabel = isKeysOpen ? "PAUSE" : `${(timeRemainingMs / 1000).toFixed(1)}s`;

  return (
    <div className="pixel-panel p-3.5 space-y-2.5 border-2 border-amber-600/70 shadow-md">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-xs font-mono font-bold px-2.5 py-1 rounded bg-gray-900 border border-gray-700 text-amber-300">
            MANCHE {currentRoundIndex + 1} / {totalRounds}
          </span>
          {sessionMode === "training" && sessionThemeLabel && (
            <span className="text-[11px] font-mono font-bold px-2 py-1 rounded bg-cyan-950 border border-cyan-700 text-cyan-200">
              {sessionThemeLabel}
            </span>
          )}
          <div className="flex items-center gap-1.5 font-mono">
            <span className="text-xs text-gray-400 uppercase">SCORE :</span>
            <span className="text-sm font-bold text-emerald-400">{score} PTS</span>
          </div>
          {streak > 1 && (
            <span className="text-xs font-bold text-amber-300 bg-amber-950 px-2 py-0.5 rounded border border-amber-600 animate-pulse font-mono">
              🔥 COMBO x{streak}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedOption === null && (
            <button
              type="button"
              onClick={onUseHint}
              disabled={hintsRemaining <= 0 || hintUsedThisRound}
              className={`pixel-btn !px-2.5 !py-1 text-xs !font-sans font-bold ${getHintButtonClass(hintUsedThisRound, hintsRemaining)}`}
              title="Afficher un indice UX (divise par 2 le bonus de rapidité sur cette manche)"
            >
              💡 Indice UX ({hintsRemaining})
            </button>
          )}

          <div
            className={`flex items-center gap-3 px-3 py-1 rounded transition-all duration-200 ${
              isUrgent
                ? "bg-red-950/80 border border-red-500 shadow-[0_0_12px_rgba(239,68,68,0.6)] animate-pulse"
                : "bg-gray-900/90 border border-gray-700/80"
            }`}
          >
            <span
              className={`text-sm sm:text-base font-mono font-black min-w-[54px] text-right ${getTimerTextClass(isKeysOpen, isUrgent)}`}
            >
              {timerLabel}
            </span>
            <div className="w-36 sm:w-56 md:w-72 h-3.5 bg-gray-950 border border-gray-700 rounded overflow-hidden shadow-inner">
              <div
                className={`h-full transition-all duration-100 ${timerBarClass(timerRatio)}`}
                style={{ width: `${timerRatio * 100}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-gray-800 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono font-bold px-2 py-0.5 rounded bg-amber-950 text-amber-300 border border-amber-700 uppercase">
            {currentQ.categoryLabel}
          </span>
          <span className={`font-mono text-[11px] font-bold px-2 py-0.5 rounded border uppercase ${diffStyle.badge}`}>
            {diffStyle.label}
          </span>
          <span className={`font-mono font-bold px-2 py-0.5 rounded border ${vpStyle.badge}`}>
            {vpStyle.label}
          </span>
          <span className="text-gray-300">
            Composant : <strong className="text-white">{currentQ.title}</strong>
          </span>
        </div>

        <span className="text-gray-300 font-medium italic sm:text-right">
          Identifiez l'interface conforme aux standards ergonomiques
        </span>
      </div>

      <IhmRoundDots
        totalRounds={totalRounds}
        currentRoundIndex={currentRoundIndex}
        history={history}
      />
    </div>
  );
}

function IhmRoundFeedbackCard({
  roundFeedback,
  showXRay,
  onToggleXRay,
  onAdvanceRound,
  isLastRound,
  xrayLabel,
  nextRoundLabel,
}) {
  const headline = buildFeedbackHeadline(roundFeedback);
  const nextLabel = isLastRound
    ? "VOIR LES RÉSULTATS →"
    : `MANCHE SUIVANTE [${nextRoundLabel}] →`;

  return (
    <div
      className={`pixel-panel p-5 space-y-3 animate-fade-in border-2 rounded ${
        roundFeedback.isCorrect ? "border-emerald-600 bg-emerald-950/40" : "border-rose-600 bg-rose-950/40"
      }`}
    >
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 border-b border-gray-800 pb-3">
        <div className="flex items-center gap-3">
          <span className="text-3xl">{getFeedbackIcon(roundFeedback)}</span>
          <div>
            <h3 className={`text-base font-bold ${roundFeedback.isCorrect ? "text-emerald-400" : "text-rose-400"}`}>
              {headline}
            </h3>
            {roundFeedback.isCorrect && roundFeedback.timeBonus > 0 && (
              <p className="text-xs text-amber-300 font-mono mt-0.5">
                ⚡ Bonus rapidité : +{roundFeedback.timeBonus} pts
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleXRay}
            className={`pixel-btn !px-3 !py-2 text-xs !font-sans font-bold whitespace-nowrap ${
              showXRay ? "!border-cyan-500 !text-cyan-300" : "!border-gray-700 !text-gray-400"
            }`}
            title="Afficher ou masquer les diagnostics Rayon X sur les maquettes"
          >
            🔬 X-Ray {showXRay ? "ON" : "OFF"} [{xrayLabel}]
          </button>
          <button
            type="button"
            onClick={onAdvanceRound}
            className="pixel-btn !bg-red-700 hover:!bg-red-600 !text-white text-sm font-bold !font-sans whitespace-nowrap"
          >
            {nextLabel}
          </button>
        </div>
      </div>

      <div className="text-xs sm:text-sm text-gray-200 leading-relaxed font-sans bg-gray-950/90 p-3.5 border border-gray-800 rounded">
        <strong className="text-amber-400 block mb-1 font-bold">
          💡 EXPLICATION DE LA RÉPONSE :
        </strong>
        {roundFeedback.explanation}
      </div>
    </div>
  );
}

function IhmPlayingScreen({
  currentRoundIndex,
  totalRounds,
  sessionMode,
  sessionThemeLabel,
  score,
  streak,
  selectedOption,
  hintsRemaining,
  hintUsedThisRound,
  onUseHint,
  isUrgent,
  isKeysOpen,
  timeRemainingMs,
  timerRatio,
  currentQ,
  history,
  selectALabel,
  selectBLabel,
  xrayLabel,
  nextRoundLabel,
  showXRay,
  onToggleXRay,
  onSelectOption,
  roundFeedback,
  onAdvanceRound,
  isLastRound,
}) {
  const targetViewport = currentQ.targetViewport || "mobile";
  const hasVoted = selectedOption !== null;
  const fallbackHint = `comparez la lisibilité, les contrastes et la zone d'interaction sur ${currentQ.viewportLabel || "cet écran"}`;

  return (
    <div className="space-y-4 animate-fade-in font-sans">
      <IhmRoundHeader
        currentRoundIndex={currentRoundIndex}
        totalRounds={totalRounds}
        sessionMode={sessionMode}
        sessionThemeLabel={sessionThemeLabel}
        score={score}
        streak={streak}
        selectedOption={selectedOption}
        hintsRemaining={hintsRemaining}
        hintUsedThisRound={hintUsedThisRound}
        onUseHint={onUseHint}
        isUrgent={isUrgent}
        isKeysOpen={isKeysOpen}
        timeRemainingMs={timeRemainingMs}
        timerRatio={timerRatio}
        currentQ={currentQ}
        history={history}
      />

      {hintUsedThisRound && !hasVoted && (
        <div className="p-3 rounded-lg bg-cyan-950/85 border border-cyan-500/70 text-xs sm:text-sm text-cyan-100 animate-fade-in">
          <strong className="text-cyan-300">💡 Indice UX :</strong> vérifiez attentivement{" "}
          <span className="font-semibold text-white">[{currentQ.categoryLabel}]</span> —{" "}
          {currentQ.instruction || fallbackHint}.
        </div>
      )}

      <div key={currentRoundIndex} className="animate-fade-in">
        <IhmViewportSimulator targetViewport={targetViewport}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 w-full items-stretch">
            <IhmCardViewer
              variant={currentQ.variantA}
              targetViewport={targetViewport}
              optionLabel="A"
              shortcutLabel={selectALabel}
              onSelect={onSelectOption}
              isSelected={selectedOption === "A"}
              showResult={hasVoted}
              isCorrect={currentQ.correctOption === "A"}
              showXRay={showXRay}
            />

            <IhmCardViewer
              variant={currentQ.variantB}
              targetViewport={targetViewport}
              optionLabel="B"
              shortcutLabel={selectBLabel}
              onSelect={onSelectOption}
              isSelected={selectedOption === "B"}
              showResult={hasVoted}
              isCorrect={currentQ.correctOption === "B"}
              showXRay={showXRay}
            />
          </div>
        </IhmViewportSimulator>
      </div>

      {roundFeedback && (
        <IhmRoundFeedbackCard
          roundFeedback={roundFeedback}
          showXRay={showXRay}
          onToggleXRay={onToggleXRay}
          onAdvanceRound={onAdvanceRound}
          isLastRound={isLastRound}
          xrayLabel={xrayLabel}
          nextRoundLabel={nextRoundLabel}
        />
      )}
    </div>
  );
}

function IhmReviewSection({
  questionsCount,
  history,
  reviewFilter,
  onChangeFilter,
  expandedRounds,
  onToggleExpand,
  onRestart,
  onCatalogue,
}) {
  const filteredHistory = filterReviewHistory(history, reviewFilter);
  const correctCount = history.filter((h) => h.isCorrect).length;
  const incorrectCount = history.filter((h) => !h.isCorrect).length;

  return (
    <div className="pixel-panel p-6 space-y-5 border-2 border-gray-700 rounded text-left">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-800 pb-4">
        <div>
          <h3 className="text-lg font-bold text-amber-400 flex items-center gap-2 font-sans">
            <span>📋</span>
            <span>REVUE DÉTAILLÉE DES {questionsCount} MANCHES DU JEU</span>
          </h3>
          <p className="text-xs text-gray-400 mt-0.5">
            Analysez à tête reposée chaque cas d'étude, vos réponses et les maquettes A / B annotées.
          </p>
        </div>

        <div className="flex items-center gap-1.5 self-start sm:self-auto font-mono text-xs">
          <button
            type="button"
            onClick={() => onChangeFilter("all")}
            className={`px-3 py-1.5 rounded border transition-all ${
              reviewFilter === "all"
                ? "bg-amber-600 text-white border-amber-500 font-bold"
                : "bg-gray-900 text-gray-400 border-gray-800 hover:text-white"
            }`}
          >
            Tous ({history.length})
          </button>
          <button
            type="button"
            onClick={() => onChangeFilter("correct")}
            className={`px-3 py-1.5 rounded border transition-all ${
              reviewFilter === "correct"
                ? "bg-emerald-700 text-white border-emerald-500 font-bold"
                : "bg-gray-900 text-gray-400 border-gray-800 hover:text-white"
            }`}
          >
            ✓ Réussis ({correctCount})
          </button>
          <button
            type="button"
            onClick={() => onChangeFilter("incorrect")}
            className={`px-3 py-1.5 rounded border transition-all ${
              reviewFilter === "incorrect"
                ? "bg-rose-700 text-white border-rose-500 font-bold"
                : "bg-gray-900 text-gray-400 border-gray-800 hover:text-white"
            }`}
          >
            ✗ Pièges ({incorrectCount})
          </button>
        </div>
      </div>

      <div className="space-y-3.5">
        {filteredHistory.map((item) => (
          <ReviewHistoryCard
            key={item.round}
            item={item}
            totalQuestions={questionsCount}
            isExpanded={Boolean(expandedRounds[item.round])}
            onToggleExpand={onToggleExpand}
          />
        ))}

        {filteredHistory.length === 0 && (
          <div className="p-6 text-center text-xs text-gray-400 bg-gray-950/40 rounded border border-gray-800">
            Aucun cas correspondant à ce filtre.
          </div>
        )}
      </div>

      <EndNavButtons
        className="pt-4 border-t border-gray-800"
        onRestart={onRestart}
        onCatalogue={onCatalogue}
      />
    </div>
  );
}

function IhmEndScreen({
  isNewRecord,
  sessionMode,
  sessionThemeLabel,
  questionsCount,
  score,
  maxStreak,
  history,
  coinsEarned,
  isReviewMode,
  onReviewMistakes,
  leaderboardRefreshKey,
  reviewFilter,
  onChangeFilter,
  expandedRounds,
  onToggleExpand,
  onRestart,
  onCatalogue,
}) {
  const successCount = history.filter((h) => h.isCorrect).length;

  return (
    <div className="space-y-6 animate-fade-in font-sans">
      <div className="pixel-panel p-8 max-w-2xl mx-auto text-center space-y-6 border-4 border-amber-600 shadow-[0_0_30px_rgba(217,119,6,0.5)] rounded">
        <span className="text-4xl">👑</span>
        <div>
          <h2 className="text-2xl font-bold text-amber-400 uppercase tracking-widest font-sans">
            L'OEIL CRITIQUE TERMINÉ !
          </h2>
          {isNewRecord && sessionMode === "classic" && (
            <div className="inline-block mt-2 px-3 py-1 rounded bg-emerald-950/90 border border-emerald-400 text-emerald-300 text-xs font-bold font-mono">
              🏆 NOUVEAU RECORD PERSONNEL !
            </div>
          )}
          <p className="text-xs text-gray-300 mt-1">
            {getEndSubtitle({
              sessionMode,
              sessionThemeLabel,
              totalCount: questionsCount,
            })}
          </p>
        </div>

        <div className="grid grid-cols-3 gap-3 p-4 bg-gray-950/80 border border-gray-800 rounded">
          <div>
            <span className="text-[11px] text-gray-400 uppercase font-mono">SCORE TOTAL</span>
            <p className="text-2xl font-bold text-emerald-400 mt-1 font-mono">{score} PTS</p>
          </div>
          <div>
            <span className="text-[11px] text-gray-400 uppercase font-mono">MEILLEUR COMBO</span>
            <p className="text-2xl font-bold text-amber-300 mt-1 font-mono">x{maxStreak}</p>
          </div>
          <div>
            <span className="text-[11px] text-gray-400 uppercase font-mono">RÉUSSITE</span>
            <p className="text-2xl font-bold text-gray-100 mt-1 font-mono">
              {successCount} / {questionsCount}
            </p>
          </div>
        </div>

        {sessionMode !== "review" && (
          <div className="p-3 bg-amber-950/70 border border-amber-700 rounded flex items-center justify-center gap-2">
            <span className="text-sm font-bold text-amber-300">RÉCOMPENSE GAGNÉE :</span>
            <span className="text-base font-bold text-white flex items-center gap-1 font-mono">
              +{coinsEarned}
              <img
                src="/assets/ui/Barre-de-Navigation/sprites/coin-32.png"
                alt="Coins"
                className="w-4 h-4 pixelated inline"
              />
            </span>
          </div>
        )}

        <IhmSkillsReport
          history={history}
          isReviewMode={isReviewMode}
          onReviewMistakes={onReviewMistakes}
        />

        <div className="text-left">
          <Leaderboard
            gameId="ihm-clash"
            title="Classement Mondial — L'Œil Critique"
            compact
            refreshKey={leaderboardRefreshKey}
          />
        </div>

        <EndNavButtons onRestart={onRestart} onCatalogue={onCatalogue} />
      </div>

      <IhmReviewSection
        questionsCount={questionsCount}
        history={history}
        reviewFilter={reviewFilter}
        onChangeFilter={onChangeFilter}
        expandedRounds={expandedRounds}
        onToggleExpand={onToggleExpand}
        onRestart={() => {
          onRestart();
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
        onCatalogue={onCatalogue}
      />
    </div>
  );
}

function useEscapeToClose(isOpen, setIsOpen) {
  useEffect(() => {
    if (!isOpen) return undefined;
    const handleEsc = (e) => {
      if (e.key === "Escape") setIsOpen(false);
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [isOpen, setIsOpen]);
}

function useRoundCountdown(active, roundKey, onTimeout) {
  const [timeRemainingMs, setTimeRemainingMs] = useState(TIMER_TOTAL_MS);
  const timerRef = useRef(null);
  const elapsedBeforePauseRef = useRef(0);

  useEffect(() => {
    if (!active) {
      if (timerRef.current) clearInterval(timerRef.current);
      return undefined;
    }

    const initialElapsed = elapsedBeforePauseRef.current;
    const startTime = Date.now();

    timerRef.current = setInterval(() => {
      const totalElapsed = initialElapsed + (Date.now() - startTime);
      elapsedBeforePauseRef.current = totalElapsed;
      const remaining = Math.max(0, TIMER_TOTAL_MS - totalElapsed);
      setTimeRemainingMs(remaining);

      if (remaining <= 0) {
        clearInterval(timerRef.current);
        onTimeout();
      }
    }, 100);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [active, roundKey, onTimeout]);

  const resetRoundTimer = () => {
    elapsedBeforePauseRef.current = 0;
    setTimeRemainingMs(TIMER_TOTAL_MS);
  };

  return { timeRemainingMs, resetRoundTimer };
}

function persistSoloGameFinish({
  score,
  coinsEarned,
  sessionMode,
  startTimeMs,
  token,
  earnCoins,
  addWinnings,
  onNewRecord,
  onLeaderboardRefresh,
}) {
  const awardCoins = earnCoins || addWinnings;
  if (typeof awardCoins === "function") {
    awardCoins(coinsEarned);
  }
  if (sessionMode !== "classic") return;

  const totalSeconds = Math.max(10, Math.round((Date.now() - startTimeMs) / 1000));
  const { isNewRecord } = recordPersonalBest("ihm-clash", {
    score,
    timeSeconds: totalSeconds,
    mode: "score_desc",
  });
  onNewRecord(isNewRecord);
  void recordGameSession(token, {
    game: "L'Oeil Critique",
    score,
    timeSeconds: totalSeconds,
    completed: true,
    status: "finished",
  }).then(onLeaderboardRefresh);
}

function IhmStageView({ gameState, isGameOver, briefingProps, playingProps, endProps }) {
  if (gameState === "briefing") {
    return <IhmBriefingScreen {...briefingProps} />;
  }
  if (isGameOver) {
    return <IhmEndScreen {...endProps} />;
  }
  return <IhmPlayingScreen {...playingProps} />;
}

export default function IhmClashGame() {
  const navigate = useNavigate();
  const { token, isGuest } = useAuthStore();
  const { coins, addWinnings, earnCoins = addWinnings } = useEconomyStore();
  const ihmBindings = useKeybindingsStore((s) => s.bindings.ihm);

  const {
    questions,
    currentRoundIndex,
    score,
    streak,
    maxStreak,
    history,
    selectedOption,
    roundFeedback,
    isGameOver,
    isReviewMode,
    sessionMode,
    sessionThemeLabel,
    hintsRemaining,
    hintUsedThisRound,
    coinsEarned,
    startSoloGame,
    startThematicTraining,
    startReviewMistakes,
    useHint,
    submitAnswer,
    submitTimeout,
    nextRound,
    resetGame,
  } = useIhmStore();

  const [gameState, setGameState] = useState("briefing"); // "briefing" | "playing"
  const [gameMode, setGameMode] = useState("solo"); // "solo" | "multi"
  const [inMultiBattle, setInMultiBattle] = useState(false);
  const [multiPlayers, setMultiPlayers] = useState([]);
  const [multiRankings, setMultiRankings] = useState(null);
  const [showXRay, setShowXRay] = useState(true);
  const [isKeysOpen, setIsKeysOpen] = useState(false);
  const [isNewRecord, setIsNewRecord] = useState(false);
  const [leaderboardRefreshKey, setLeaderboardRefreshKey] = useState(0);
  const [reviewFilter, setReviewFilter] = useState("all"); // "all" | "correct" | "incorrect"
  const [expandedRounds, setExpandedRounds] = useState({});

  const sessionStartTimeRef = useRef(0);
  const hasRecordedRef = useRef(false);

  const totalRounds = gameMode === "multi" ? 10 : questions.length;
  const isLastRound = currentRoundIndex + 1 >= totalRounds;
  const isActivelyPlaying = gameState === "playing" && !isGameOver;
  const isMultiReady = gameMode !== "multi" || inMultiBattle;
  const isCountdownActive =
    isActivelyPlaying && selectedOption === null && !isKeysOpen && isMultiReady;

  const { timeRemainingMs, resetRoundTimer } = useRoundCountdown(
    isCountdownActive,
    currentRoundIndex,
    submitTimeout,
  );
  const isUrgent = timeRemainingMs <= 3000 && selectedOption === null && !isKeysOpen;

  useEffect(() => {
    document.title = "EvilJV | L'Oeil Critique - Développement Web";
  }, []);

  useIhmAudioEffects({
    gameState,
    roundFeedback,
    streak,
    timeRemainingMs,
    selectedOption,
    isGameOver,
  });

  useEscapeToClose(isKeysOpen, setIsKeysOpen);

  // Enregistrement fin de partie solo (coins pour classic/training, classement mondial en classic uniquement)
  useEffect(() => {
    if (!isGameOver || sessionMode === "review" || coinsEarned <= 0 || hasRecordedRef.current) {
      return;
    }
    hasRecordedRef.current = true;
    persistSoloGameFinish({
      score,
      coinsEarned,
      sessionMode,
      startTimeMs: sessionStartTimeRef.current,
      token,
      earnCoins,
      addWinnings,
      onNewRecord: setIsNewRecord,
      onLeaderboardRefresh: () => setLeaderboardRefreshKey((k) => k + 1),
    });
  }, [isGameOver, sessionMode, coinsEarned, earnCoins, addWinnings, score, token]);

  const currentQ = questions[currentRoundIndex] || questions[0];
  const timerRatio = Math.max(0, timeRemainingMs / TIMER_TOTAL_MS);

  const beginRoundSession = (recordedFlag) => {
    hasRecordedRef.current = recordedFlag;
    setIsNewRecord(false);
    setExpandedRounds({});
    setReviewFilter("all");
    resetRoundTimer();
    sessionStartTimeRef.current = Date.now();
    setGameState("playing");
  };

  const handleStartSolo = () => {
    playIhmSfx("click");
    markGamePlayed("ihm-clash");
    startSoloGame();
    beginRoundSession(false);
  };

  const handleStartThematic = (axisId) => {
    playIhmSfx("click");
    markGamePlayed("ihm-clash");
    startThematicTraining(axisId);
    beginRoundSession(false);
  };

  const handleSelectOption = (opt) => {
    if (selectedOption !== null || isKeysOpen) return;
    submitAnswer(opt, timeRemainingMs);
  };

  const handleFinishMultiBattle = () => {
    const totalTimeMs = Date.now() - sessionStartTimeRef.current;
    const finalRankings = buildMultiRankings(multiPlayers, score, Math.round(totalTimeMs / 10));

    awardMultiResult(
      finalRankings.find((r) => r.isMe),
      totalTimeMs,
      earnCoins,
      addWinnings,
      token,
    );

    setMultiRankings(finalRankings);
  };

  const handleAdvanceRound = () => {
    playIhmSfx("click");
    resetRoundTimer();
    if (gameMode === "multi" && currentRoundIndex >= 9) {
      handleFinishMultiBattle();
      return;
    }
    nextRound();
  };

  const handleReviewMistakes = (failedSourceIds) => {
    playIhmSfx("click");
    startReviewMistakes(failedSourceIds);
    beginRoundSession(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  useIhmKeyboardShortcuts({
    enabled: isActivelyPlaying && !isKeysOpen && isMultiReady,
    hasVoted: selectedOption !== null,
    onSelectA: () => handleSelectOption("A"),
    onSelectB: () => handleSelectOption("B"),
    onNext: handleAdvanceRound,
    onToggleXRay: () => setShowXRay((prev) => !prev),
  });

  const handleStartMultiBattle = (players) => {
    markGamePlayed("ihm-clash");
    setMultiPlayers(players);
    setInMultiBattle(true);
    startSoloGame();
    beginRoundSession(false);
  };

  const handleBackNavigation = async () => {
    if (isActivelyPlaying) {
      const ok = await confirmDialog({
        title: "Quitter L'Œil Critique ?",
        message: "Voulez-vous vraiment quitter la partie en cours et revenir au menu ?",
        consequences: [
          "Votre série en cours sera annulée et non comptabilisée.",
          getAccountPersistenceNote(isGuest),
        ],
        confirmLabel: "Quitter la partie",
        cancelLabel: "Continuer",
        danger: true,
      });
      if (ok) {
        setGameState("briefing");
        resetGame();
      }
      return;
    }
    if (isGameOver) resetGame();
    navigate("/evil/jeux");
  };

  const handleRestartBriefing = () => {
    resetGame();
    setGameState("briefing");
  };

  const toggleExpandRound = (roundNum) => {
    setExpandedRounds((prev) => ({ ...prev, [roundNum]: !prev[roundNum] }));
  };

  const selectALabel = formatKeyLabel(ihmBindings?.selectA?.primary);
  const selectBLabel = formatKeyLabel(ihmBindings?.selectB?.primary);
  const nextRoundLabel = formatKeyLabel(ihmBindings?.nextRound?.primary);
  const xrayLabel = formatKeyLabel(ihmBindings?.toggleXRay?.primary);
  const toggleXRayMode = () => setShowXRay((prev) => !prev);
  const backToGamesCatalogue = () => navigate("/evil/jeux");

  return (
    <div className="-m-6 p-4 sm:p-6 min-h-[calc(100vh-64px)] font-sans text-gray-100">
      <main className="max-w-5xl mx-auto space-y-4">
        {/* Barre supérieure : Retour, Touches, Audio & Coins */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleBackNavigation}
            className="pixel-btn !font-sans font-bold"
            title="Revenir au menu précédent"
          >
            <span>← {isActivelyPlaying ? "QUITTER LE JEU" : "RETOUR AUX JEUX"}</span>
          </button>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setIsKeysOpen(true)}
              className="pixel-btn !font-sans font-bold text-xs"
              title="Configurer les touches du jeu (met le chrono en pause)"
            >
              <span>⌨️ Touches</span>
            </button>
            <IhmAudioToggle />
            <div className="pixel-pill !font-sans font-bold" title="Pièces démoniaques récoltées">
              <img
                src="/assets/ui/Barre-de-Navigation/sprites/coin-32.png"
                alt="Coins"
                className="w-5 h-5 pixelated animate-pulse"
              />
              <span className="font-mono">{coins} COINS</span>
            </div>
          </div>
        </div>

        <IhmStageView
          gameState={gameState}
          isGameOver={isGameOver}
          briefingProps={{
            gameMode,
            onChangeMode: setGameMode,
            onStartSolo: handleStartSolo,
            onStartThematic: handleStartThematic,
            onStartMultiBattle: handleStartMultiBattle,
            leaderboardRefreshKey,
          }}
          playingProps={{
            currentRoundIndex,
            totalRounds,
            sessionMode,
            sessionThemeLabel,
            score,
            streak,
            selectedOption,
            hintsRemaining,
            hintUsedThisRound,
            onUseHint: useHint,
            isUrgent,
            isKeysOpen,
            timeRemainingMs,
            timerRatio,
            currentQ,
            history,
            selectALabel,
            selectBLabel,
            xrayLabel,
            nextRoundLabel,
            showXRay,
            onToggleXRay: toggleXRayMode,
            onSelectOption: handleSelectOption,
            roundFeedback,
            onAdvanceRound: handleAdvanceRound,
            isLastRound,
          }}
          endProps={{
            isNewRecord,
            sessionMode,
            sessionThemeLabel,
            questionsCount: questions.length,
            score,
            maxStreak,
            history,
            coinsEarned,
            isReviewMode,
            onReviewMistakes: handleReviewMistakes,
            leaderboardRefreshKey,
            reviewFilter,
            onChangeFilter: setReviewFilter,
            expandedRounds,
            onToggleExpand: toggleExpandRound,
            onRestart: handleRestartBriefing,
            onCatalogue: backToGamesCatalogue,
          }}
        />

        {multiRankings && (
          <IhmRankingModal
            rankings={multiRankings}
            onPlayAgain={() => {
              setMultiRankings(null);
              setInMultiBattle(false);
              setGameState("briefing");
              resetGame();
            }}
            onBackToGames={backToGamesCatalogue}
          />
        )}

        <DivingKeybindingsModal
          isOpen={isKeysOpen}
          onClose={() => setIsKeysOpen(false)}
          initialCategory="ihm"
          closeLabel="Reprendre le jeu"
        />
      </main>
    </div>
  );
}
