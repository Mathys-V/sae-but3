// client/src/pages/IhmClashGame.jsx
import { useEffect, useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useAuthStore } from "../store/authStore";
import { useEconomyStore } from "../game/casino/economyStore";
import {
  useIhmStore,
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
import Leaderboard from "../components/Leaderboard";
import { recordPersonalBest } from "../utils/personalRecords";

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

export default function IhmClashGame() {
  const navigate = useNavigate();
  const { token } = useAuthStore();
  const { coins, addWinnings, earnCoins = addWinnings } = useEconomyStore();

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
    coinsEarned,
    startSoloGame,
    startReviewMistakes,
    submitAnswer,
    nextRound,
    resetGame,
  } = useIhmStore();

  // États du cycle de jeu : "briefing" (écran d'accueil) | "playing" (en cours)
  const [gameState, setGameState] = useState("briefing");
  const [gameMode, setGameMode] = useState("solo"); // "solo" | "multi"
  const [inMultiBattle, setInMultiBattle] = useState(false);
  const [multiPlayers, setMultiPlayers] = useState([]);
  const [multiRankings, setMultiRankings] = useState(null);
  const [showXRay, setShowXRay] = useState(true);
  const [isNewRecord, setIsNewRecord] = useState(false);
  const [leaderboardRefreshKey, setLeaderboardRefreshKey] = useState(0);

  // Filtre d'analyse pour la revue finale des 20 cas d'audit
  const [reviewFilter, setReviewFilter] = useState("all"); // "all" | "correct" | "incorrect"

  const totalRounds = gameMode === "multi" ? 10 : questions.length;
  const isLastRound = currentRoundIndex + 1 >= totalRounds;

  // Chronomètre de manche
  const [timeRemainingMs, setTimeRemainingMs] = useState(TIMER_TOTAL_MS);
  const timerRef = useRef(null);
  const sessionStartTimeRef = useRef(0);
  const hasRecordedRef = useRef(false);
  const isUrgent = timeRemainingMs <= 3000 && selectedOption === null;

  // Titre du document
  useEffect(() => {
    document.title = "EvilJV | L'Oeil Critique - Développement Web";
  }, []);

  // Synchronisation musique & SFX (100 % libres de droit CC0)
  useIhmAudioEffects({
    gameState,
    roundFeedback,
    streak,
    timeRemainingMs,
    selectedOption,
    isGameOver,
  });

  // Gestion du chronomètre par manche (actif uniquement quand gameState === "playing")
  useEffect(() => {
    if (
      gameState !== "playing" ||
      selectedOption !== null ||
      isGameOver ||
      (gameMode === "multi" && !inMultiBattle)
    ) {
      if (timerRef.current) clearInterval(timerRef.current);
      return;
    }

    const intervalTime = 100;
    const startTime = Date.now();

    timerRef.current = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const remaining = Math.max(0, TIMER_TOTAL_MS - elapsed);
      setTimeRemainingMs(remaining);

      if (remaining <= 0) {
        clearInterval(timerRef.current);
        submitAnswer("A", 0);
      }
    }, intervalTime);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [gameState, currentRoundIndex, selectedOption, isGameOver, inMultiBattle, gameMode, submitAnswer]);

  // Enregistrement de la télémétrie en fin de partie solo (une seule fois par session terminée)
  useEffect(() => {
    if (isGameOver && coinsEarned > 0 && !hasRecordedRef.current) {
      hasRecordedRef.current = true;
      const awardCoins = earnCoins || addWinnings;
      if (typeof awardCoins === "function") {
        awardCoins(coinsEarned);
      }
      const totalSeconds = Math.max(10, Math.round((Date.now() - sessionStartTimeRef.current) / 1000));
      const { isNewRecord: achievedNewRecord } = recordPersonalBest("ihm-clash", {
        score,
        timeSeconds: totalSeconds,
        mode: "score_desc",
      });
      setIsNewRecord(achievedNewRecord);
      void recordGameSession(token, {
        game: "L'Oeil Critique",
        score,
        timeSeconds: totalSeconds,
        completed: true,
        status: "finished",
      }).then(() => {
        setLeaderboardRefreshKey((k) => k + 1);
      });
    }
  }, [isGameOver, coinsEarned, earnCoins, addWinnings, score, token]);

  const currentQ = questions[currentRoundIndex] || questions[0];
  const timerRatio = Math.max(0, timeRemainingMs / TIMER_TOTAL_MS);

  // Démarrage de la partie Solo depuis l'écran de briefing
  const handleStartSolo = () => {
    playIhmSfx("click");
    hasRecordedRef.current = false;
    setIsNewRecord(false);
    startSoloGame();
    sessionStartTimeRef.current = Date.now();
    setGameState("playing");
  };

  // Choix d'une interface par le joueur
  const handleSelectOption = (opt) => {
    if (selectedOption !== null) return;
    submitAnswer(opt, timeRemainingMs);
  };

  // Passage à la manche suivante (ou fin de battle multi)
  const handleAdvanceRound = () => {
    playIhmSfx("click");
    if (gameMode === "multi" && currentRoundIndex >= 9) {
      handleFinishMultiBattle();
    } else {
      nextRound();
    }
  };

  // Relance une mini-session ciblée uniquement sur les erreurs de la partie
  const handleReviewMistakes = (failedSourceIds) => {
    playIhmSfx("click");
    hasRecordedRef.current = true; // Ne pas re-créditer de coins sur une session de révision
    startReviewMistakes(failedSourceIds);
    sessionStartTimeRef.current = Date.now();
    setReviewFilter("all");
    setGameState("playing");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Raccourcis clavier configurables (Choix A, Choix B, Suivant, X-Ray)
  useIhmKeyboardShortcuts({
    enabled: gameState === "playing" && !isGameOver && (gameMode !== "multi" || inMultiBattle),
    hasVoted: selectedOption !== null,
    onSelectA: () => handleSelectOption("A"),
    onSelectB: () => handleSelectOption("B"),
    onNext: handleAdvanceRound,
    onToggleXRay: () => setShowXRay((prev) => !prev),
  });

  // Démarrage de la battle multijoueur (2 à 4 joueurs max)
  const handleStartMultiBattle = (players) => {
    hasRecordedRef.current = false;
    setMultiPlayers(players);
    setInMultiBattle(true);
    startSoloGame();
    sessionStartTimeRef.current = Date.now();
    setGameState("playing");
  };

  // Fin de la battle multijoueur : calcul du classement final des 4 joueurs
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

  // Filtrage de la revue des 20 questions
  const filteredHistory = history.filter((item) => {
    if (reviewFilter === "correct") return item.isCorrect;
    if (reviewFilter === "incorrect") return !item.isCorrect;
    return true;
  });

  const isActivelyPlaying = gameState === "playing" && !isGameOver;

  return (
    <div className="-m-6 p-4 sm:p-6 min-h-[calc(100vh-64px)] font-sans text-gray-100">
      <main className="max-w-5xl mx-auto space-y-4">
        {/* Barre supérieure : Retour & Solde de Coins */}
        <div className="flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => {
              if (isActivelyPlaying) {
                if (window.confirm("Voulez-vous quitter la partie en cours et revenir au menu ?")) {
                  setGameState("briefing");
                  resetGame();
                }
              } else {
                if (isGameOver) resetGame();
                navigate("/evil/jeux");
              }
            }}
            className="pixel-btn !font-sans font-bold"
            title="Revenir au menu précédent"
          >
            <span>← {isActivelyPlaying ? "QUITTER LE JEU" : "RETOUR AUX JEUX"}</span>
          </button>

          <div className="flex items-center gap-2 sm:gap-3">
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

        {/* ========================================================
            1. ÉCRAN INTERMÉDIAIRE : SALLE DE BRIEFING (START SCREEN)
            ======================================================== */}
        {gameState === "briefing" && (
          <div className="space-y-6 animate-fade-in max-w-3xl mx-auto pt-2">
            {/* Carte de Présentation Épurée & Directe */}
            <div className="pixel-panel p-6 space-y-5 border-2 border-amber-600/80 shadow-lg">
              <div className="text-center space-y-1 border-b border-gray-800 pb-4">
                <span className="text-3xl">👁️</span>
                <h1 className="text-xl sm:text-2xl font-bold text-amber-400 uppercase tracking-wider font-sans">
                  L'OEIL CRITIQUE
                </h1>
                <p className="text-xs sm:text-sm text-gray-300">
                  Comparez 2 interfaces et choisissez celle qui respecte les bonnes pratiques du web.
                </p>
              </div>

              {/* Les 3 Règles Clés Épurées */}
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

              {/* Sélecteur d'Onglets Solo / Multi */}
              <div className="pt-2 border-t border-gray-800">
                <div className="flex justify-center gap-2 mb-4">
                  <button
                    type="button"
                    onClick={() => setGameMode("solo")}
                    className={modeTabClass(gameMode === "solo")}
                  >
                    <span>👤</span>
                    <span>MODE SOLO (20 MANCHES)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setGameMode("multi")}
                    className={modeTabClass(gameMode === "multi")}
                  >
                    <span>👥</span>
                    <span>MULTIJOUEUR (2 À 4 JOUEURS)</span>
                  </button>
                </div>

                {/* Action Mode Solo */}
                {gameMode === "solo" && (
                  <div className="text-center space-y-3 pt-2">
                    <button
                      type="button"
                      onClick={handleStartSolo}
                      className="pixel-btn w-full !py-3.5 !bg-red-700 hover:!bg-red-600 !text-white text-base font-bold !font-sans shadow-[0_0_15px_rgba(220,38,38,0.5)]"
                    >
                      ▶ DÉMARRER LE JEU (20 MANCHES)
                    </button>
                    <p className="text-xs text-gray-400 font-sans">
                      Chaque manche propose 2 interfaces. Identifiez la plus ergonomique sans vous faire piéger !
                    </p>
                  </div>
                )}

                {/* Action Mode Multijoueur */}
                {gameMode === "multi" && (
                  <IhmMultiLobby onStartBattle={handleStartMultiBattle} />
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
        )}

        {/* ========================================================
            2. SCÈNE DE JEU EN COURS (MANCHES SOLO OU MULTI BATTLE)
            ======================================================== */}
        {gameState === "playing" && !isGameOver && (
          <div className="space-y-4 animate-fade-in font-sans">
            {/* HUD Arcade & Contexte d'Audit Unifié (Bandeau Unique Épuré) */}
            <div className="pixel-panel p-3.5 space-y-2.5 border-2 border-amber-600/70 shadow-md">
              {/* Ligne 1 : Statuts de la partie */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="text-xs font-mono font-bold px-2.5 py-1 rounded bg-gray-900 border border-gray-700 text-amber-300">
                    MANCHE {currentRoundIndex + 1} / {gameMode === "multi" ? 10 : questions.length}
                  </span>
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

                {/* Chronomètre et jauge animée (Urgence visuelle < 3s, barre élargie) */}
                <div
                  className={`flex items-center gap-3 px-3 py-1 rounded transition-all duration-200 ${
                    isUrgent
                      ? "bg-red-950/80 border border-red-500 shadow-[0_0_12px_rgba(239,68,68,0.6)] animate-pulse"
                      : "bg-gray-900/90 border border-gray-700/80"
                  }`}
                >
                  <span
                    className={`text-sm sm:text-base font-mono font-black min-w-[50px] text-right ${
                      isUrgent
                        ? "text-red-400 font-black animate-pulse"
                        : "text-amber-400"
                    }`}
                  >
                    {(timeRemainingMs / 1000).toFixed(1)}s
                  </span>
                  <div className="w-44 sm:w-64 md:w-80 h-3.5 bg-gray-950 border border-gray-700 rounded overflow-hidden shadow-inner">
                    <div
                      className={`h-full transition-all duration-100 ${timerBarClass(timerRatio)}`}
                      style={{ width: `${timerRatio * 100}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Ligne 2 : Contexte d'Audit compact & Consigne */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-gray-800 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold px-2 py-0.5 rounded bg-amber-950 text-amber-300 border border-amber-700 uppercase">
                    {currentQ.categoryLabel}
                  </span>
                  <span className={`font-mono text-[11px] font-bold px-2 py-0.5 rounded border uppercase ${(DIFFICULTY_STYLES[currentQ.difficulty] || DIFFICULTY_STYLES.medium).badge}`}>
                    {(DIFFICULTY_STYLES[currentQ.difficulty] || DIFFICULTY_STYLES.medium).label}
                  </span>
                  <span className={`font-mono font-bold px-2 py-0.5 rounded border ${(VIEWPORT_STYLES[currentQ.targetViewport] || VIEWPORT_STYLES.desktop).badge}`}>
                    {(VIEWPORT_STYLES[currentQ.targetViewport] || VIEWPORT_STYLES.desktop).label}
                  </span>
                  <span className="text-gray-300">
                    Composant : <strong className="text-white">{currentQ.title}</strong>
                  </span>
                </div>

                <span className="text-gray-300 font-medium italic sm:text-right">
                  Identifiez l'interface conforme aux standards ergonomiques
                </span>
              </div>

              {/* Ligne 3 : Pastilles de progression des manches */}
              <IhmRoundDots
                totalRounds={totalRounds}
                currentRoundIndex={currentRoundIndex}
                history={history}
              />
            </div>

            {/* Simulateur avec les 2 Maquettes A et B (Directement visibles sans bloc intermédiaire) */}
            <div key={currentRoundIndex} className="animate-fade-in">
              <IhmViewportSimulator targetViewport={currentQ.targetViewport || "mobile"}>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 w-full items-stretch">
                  <IhmCardViewer
                    variant={currentQ.variantA}
                    targetViewport={currentQ.targetViewport || "mobile"}
                    optionLabel="A"
                    onSelect={handleSelectOption}
                    isSelected={selectedOption === "A"}
                    showResult={selectedOption !== null}
                    isCorrect={currentQ.correctOption === "A"}
                    showXRay={showXRay}
                  />

                  <IhmCardViewer
                    variant={currentQ.variantB}
                    targetViewport={currentQ.targetViewport || "mobile"}
                    optionLabel="B"
                    onSelect={handleSelectOption}
                    isSelected={selectedOption === "B"}
                    showResult={selectedOption !== null}
                    isCorrect={currentQ.correctOption === "B"}
                    showXRay={showXRay}
                  />
                </div>
              </IhmViewportSimulator>
            </div>

            {/* Panneau de Révélation et Feedback Pédagogique (affiché UNIQUEMENT après vote) */}
            {roundFeedback && (
              <div
                className={`pixel-panel p-5 space-y-3 animate-fade-in border-2 rounded ${
                  roundFeedback.isCorrect ? "border-emerald-600 bg-emerald-950/40" : "border-rose-600 bg-rose-950/40"
                }`}
              >
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 border-b border-gray-800 pb-3">
                  <div className="flex items-center gap-3">
                    <span className="text-3xl">{roundFeedback.isCorrect ? "🎉" : "⚠️"}</span>
                    <div>
                      <h3 className={`text-base font-bold ${roundFeedback.isCorrect ? "text-emerald-400" : "text-rose-400"}`}>
                        {roundFeedback.isCorrect
                          ? `EXCELLENT CHOIX ! (+${roundFeedback.pointsEarned} PTS)`
                          : `PIÈGE ERGONOMIQUE DÉTECTÉ (Bonne réponse : Interface ${roundFeedback.correctOption})`}
                      </h3>
                      {roundFeedback.isCorrect && roundFeedback.timeBonus > 0 && (
                        <p className="text-xs text-amber-300 font-mono mt-0.5">
                          ⚡ Bonus rapidité : +{roundFeedback.timeBonus} pts
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Contrôle Inspecteur X-Ray & Bouton de progression */}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowXRay((prev) => !prev)}
                      className={`pixel-btn !px-3 !py-2 text-xs !font-sans font-bold whitespace-nowrap ${
                        showXRay ? "!border-cyan-500 !text-cyan-300" : "!border-gray-700 !text-gray-400"
                      }`}
                      title="Afficher ou masquer les diagnostics Rayon X sur les maquettes"
                    >
                      🔬 X-Ray {showXRay ? "ON" : "OFF"}
                    </button>
                    <button
                      type="button"
                      onClick={handleAdvanceRound}
                      className="pixel-btn !bg-red-700 hover:!bg-red-600 !text-white text-sm font-bold !font-sans whitespace-nowrap"
                    >
                      {isLastRound ? "VOIR LES RÉSULTATS →" : "MANCHE SUIVANTE [ENTRÉE] →"}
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
            )}
          </div>
        )}

        {/* ========================================================
            3. ÉCRAN DE FIN DE PARTIE SOLO (RÉCAPITULATIF & GAINS)
            ======================================================== */}
        {gameState === "playing" && isGameOver && (
          <div className="space-y-6 animate-fade-in font-sans">
            {/* Carte de Résumé des Performances */}
            <div className="pixel-panel p-8 max-w-2xl mx-auto text-center space-y-6 border-4 border-amber-600 shadow-[0_0_30px_rgba(217,119,6,0.5)] rounded">
              <span className="text-4xl">👑</span>
              <div>
                <h2 className="text-2xl font-bold text-amber-400 uppercase tracking-widest font-sans">
                  L'OEIL CRITIQUE TERMINÉ !
                </h2>
                {isNewRecord && !isReviewMode && (
                  <div className="inline-block mt-2 px-3 py-1 rounded bg-emerald-950/90 border border-emerald-400 text-emerald-300 text-xs font-bold font-mono">
                    🏆 NOUVEAU RECORD PERSONNEL !
                  </div>
                )}
                <p className="text-xs text-gray-300 mt-1">
                  Félicitations, vous avez complété l'ensemble des 20 cas d'études ergonomiques de S3 !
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
                    {history.filter((h) => h.isCorrect).length} / {questions.length}
                  </p>
                </div>
              </div>

              {!isReviewMode && (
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
                onReviewMistakes={handleReviewMistakes}
              />

              <div className="text-left">
                <Leaderboard
                  gameId="ihm-clash"
                  title="Classement Mondial — L'Œil Critique"
                  compact
                  refreshKey={leaderboardRefreshKey}
                />
              </div>

              <EndNavButtons
                onRestart={() => {
                  resetGame();
                  setGameState("briefing");
                }}
                onCatalogue={() => navigate("/evil/jeux")}
              />
            </div>

            {/* ========================================================
                4. REVUE COMPLÈTE DES 20 MANCHES DU JEU (À TÊTE REPOSÉE)
                ======================================================== */}
            <div className="pixel-panel p-6 space-y-5 border-2 border-gray-700 rounded text-left">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-800 pb-4">
                <div>
                  <h3 className="text-lg font-bold text-amber-400 flex items-center gap-2 font-sans">
                    <span>📋</span>
                    <span>REVUE DÉTAILLÉE DES 20 MANCHES DU JEU</span>
                  </h3>
                  <p className="text-xs text-gray-400 mt-0.5">
                    Analysez à tête reposée chaque cas d'étude, votre vote et l'explication ergonomique détaillée.
                  </p>
                </div>

                {/* Filtres par statut */}
                <div className="flex items-center gap-1.5 self-start sm:self-auto font-mono text-xs">
                  <button
                    type="button"
                    onClick={() => setReviewFilter("all")}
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
                    onClick={() => setReviewFilter("correct")}
                    className={`px-3 py-1.5 rounded border transition-all ${
                      reviewFilter === "correct"
                        ? "bg-emerald-700 text-white border-emerald-500 font-bold"
                        : "bg-gray-900 text-gray-400 border-gray-800 hover:text-white"
                    }`}
                  >
                    ✓ Réussis ({history.filter((h) => h.isCorrect).length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setReviewFilter("incorrect")}
                    className={`px-3 py-1.5 rounded border transition-all ${
                      reviewFilter === "incorrect"
                        ? "bg-rose-700 text-white border-rose-500 font-bold"
                        : "bg-gray-900 text-gray-400 border-gray-800 hover:text-white"
                    }`}
                  >
                    ✗ Pièges ({history.filter((h) => !h.isCorrect).length})
                  </button>
                </div>
              </div>

              {/* Liste des questions auditées */}
              <div className="space-y-3.5">
                {filteredHistory.map((item) => (
                  <div
                    key={item.round}
                    className={`p-4 rounded-lg border transition-all space-y-3 ${
                      item.isCorrect
                        ? "bg-emerald-950/20 border-emerald-800/80"
                        : "bg-rose-950/25 border-rose-800/80"
                    }`}
                  >
                    {/* En-tête de la question */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gray-800/60 pb-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-gray-900 border border-gray-700 text-amber-300">
                          Manche {item.round} / {questions.length}
                        </span>
                        <span className="text-xs font-mono px-2 py-0.5 rounded bg-purple-950/70 border border-purple-800 text-purple-300">
                          {item.viewportLabel || "Standard"}
                        </span>
                        <span className="text-xs text-gray-400 font-medium">
                          [{item.categoryLabel}]
                        </span>
                        <span className={`text-[10px] font-mono px-2 py-0.5 rounded border uppercase ${(DIFFICULTY_STYLES[item.difficulty] || DIFFICULTY_STYLES.medium).badge}`}>
                          {(DIFFICULTY_STYLES[item.difficulty] || DIFFICULTY_STYLES.medium).label}
                        </span>
                        <h4 className="text-sm font-bold text-white">
                          {item.title}
                        </h4>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`text-xs font-bold px-2.5 py-0.5 rounded font-mono ${
                            item.isCorrect
                              ? "bg-emerald-900 text-emerald-300 border border-emerald-700"
                              : "bg-rose-900 text-rose-300 border border-rose-700"
                          }`}
                        >
                          {item.isCorrect ? `✓ Réussi (+${item.pointsEarned} pts)` : "✗ Piège rencontré"}
                        </span>
                      </div>
                    </div>

                    {/* Comparaison Choix Joueur vs Bonne Réponse */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono">
                      <div
                        className={`p-2 rounded border ${
                          item.isCorrect
                            ? "bg-emerald-950/40 border-emerald-700 text-emerald-200"
                            : "bg-rose-950/40 border-rose-700 text-rose-200"
                        }`}
                      >
                        Votre choix : <strong className="font-bold">Interface {item.chosenOption}</strong>
                      </div>
                      <div className="p-2 rounded border bg-gray-900/80 border-gray-700 text-gray-200">
                        Bonne réponse : <strong className="font-bold text-amber-300">Interface {item.correctOption}</strong>
                      </div>
                    </div>

                    {/* Explication pédagogique */}
                    <div className="text-xs sm:text-sm text-gray-300 leading-relaxed bg-gray-950/80 p-3 rounded border border-gray-800/80">
                      <strong className="text-amber-400 block mb-1 font-bold">
                        💡 EXPLICATION DE LA RÉPONSE :
                      </strong>
                      {item.explanation}
                    </div>
                  </div>
                ))}

                {filteredHistory.length === 0 && (
                  <div className="p-6 text-center text-xs text-gray-400 bg-gray-950/40 rounded border border-gray-800">
                    Aucun cas correspondant à ce filtre.
                  </div>
                )}
              </div>

              {/* Boutons de navigation répétés en bas pour éviter de remonter la page */}
              <EndNavButtons
                className="pt-4 border-t border-gray-800"
                onRestart={() => {
                  resetGame();
                  setGameState("briefing");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                onCatalogue={() => navigate("/evil/jeux")}
              />
            </div>
          </div>
        )}

        {/* Modale de Classement Final Multijoueur */}
        {multiRankings && (
          <IhmRankingModal
            rankings={multiRankings}
            onPlayAgain={() => {
              setMultiRankings(null);
              setInMultiBattle(false);
              setGameState("briefing");
              resetGame();
            }}
            onBackToGames={() => navigate("/evil/jeux")}
          />
        )}
      </main>
    </div>
  );
}
