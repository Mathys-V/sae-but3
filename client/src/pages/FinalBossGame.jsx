import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import DivingKeybindingsModal from "../components/DivingKeybindingsModal.jsx";
import { fetchMyRecordsSummary, recordGameSession } from "../services/api.js";
import { useAuthStore } from "../store/authStore.js";
import { useEconomyStore } from "../game/casino/economyStore.js";
import { matchesDomKey, useKeybindingsStore } from "../store/keybindingsStore.js";
import { loadPersonalRecords, markGamePlayed } from "../utils/personalRecords.js";
import { scrollAppToTop } from "../utils/scrollToTop.js";
import {
  computeBossUnlockStatus,
  loadBossDevUnlock,
  recordDiplomaVictory,
  setBossDevUnlock,
} from "../game/boss/bossPersistence.js";
import { getScaledBossMaxHp } from "../game/boss/arena/bossArenaConfig.js";
import { initBossArena } from "../game/boss/arena/initBossArena.js";
import { playBossSfx, useBossMusic } from "../game/boss/bossAudio.js";
import BossArenaSideHud from "../game/boss/components/BossArenaSideHud.jsx";
import BossBriefingAndLobby from "../game/boss/components/BossBriefingAndLobby.jsx";
import BossDefeatModal from "../game/boss/components/BossDefeatModal.jsx";
import BossDiplomaModal from "../game/boss/components/BossDiplomaModal.jsx";
import BossPhaseCasino from "../game/boss/components/BossPhaseCasino.jsx";
import BossPhaseIhm from "../game/boss/components/BossPhaseIhm.jsx";
import BossUnifiedHeader from "../game/boss/components/BossUnifiedHeader.jsx";

function BossLockedGate({ unlockStatus, onDevUnlock, onBack }) {
  return (
    <div className="pixel-rpg-panel p-6 sm:p-8 max-w-3xl mx-auto space-y-6 animate-fade-in">
      <div className="text-center space-y-2">
        <span className="font-vcr text-xs text-amber-300 uppercase tracking-widest">
          🔒 Examen Final Verrouillé
        </span>
        <h1 className="font-alagard text-3xl sm:text-4xl text-amber-200">
          Le Doyen 404 attend vos 3 validations
        </h1>
        <p className="text-xs sm:text-sm text-slate-300">
          Complétez au moins une fois les 3 mini-jeux du cursus (sans le tutoriel) pour ouvrir les portes de l&apos;Amphithéâtre — ou utilisez le déverrouillage Dev.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {unlockStatus.seals.map((seal) => (
          <Link
            key={seal.gameKey}
            to={seal.path}
            className={`p-4 border-2 flex flex-col items-center text-center gap-2 transition ${
              seal.completed
                ? "bg-emerald-950/50 border-emerald-400"
                : "bg-[#1a2236] border-[#64748b] hover:border-amber-400"
            }`}
          >
            <img src={seal.icon} alt={seal.name} className="w-12 h-12 object-contain pixelated" />
            <span className="font-vcr text-xs text-amber-200">{seal.butLabel} • {seal.code}</span>
            <span className="font-bold text-sm text-white">{seal.name}</span>
            <span className={`font-vcr text-[11px] px-2 py-0.5 border ${
              seal.completed
                ? "bg-emerald-900 border-emerald-400 text-emerald-100"
                : "bg-[#141a2b] border-slate-500 text-slate-300"
            }`}>
              {seal.completed ? "✓ VALIDÉ" : "🔒 À COMPLÉTER"}
            </span>
          </Link>
        ))}
      </div>

      <div className="flex flex-wrap justify-between items-center gap-3 pt-2 border-t border-[#b58c3c]/40">
        <button type="button" onClick={onBack} className="pixel-btn-rpg text-xs">
          ← Retour à Mes jeux
        </button>
        <button
          type="button"
          onClick={onDevUnlock}
          className="pixel-btn-rpg-gold text-xs"
        >
          🔓 Déverrouiller (Dev)
        </button>
      </div>
    </div>
  );
}

function BossPauseModal({ isMultiplayer, onResume, onOpenKeys, onRestart, onQuit }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="pixel-rpg-panel p-6 max-w-md w-full text-center space-y-4">
        <h3 className="font-alagard text-3xl text-amber-200">
          {isMultiplayer ? "Menu Co-op" : "Examen en Pause"}
        </h3>
        <p className="text-xs text-slate-300">
          {isMultiplayer
            ? "Le combat continue pour vos coéquipiers pendant l'ouverture du menu."
            : "Soufflez un instant avant d'affronter Le Doyen 404."}
        </p>
        <div className="flex flex-col gap-2.5 pt-2">
          <button type="button" onClick={onResume} className="pixel-btn-rpg-gold w-full text-sm">
            ▶ Reprendre le combat
          </button>
          <button type="button" onClick={onOpenKeys} className="pixel-btn-rpg w-full text-sm">
            ⌨️ Configurer les touches
          </button>
          <button type="button" onClick={onRestart} className="pixel-btn-rpg w-full text-sm">
            🔄 Recommencer depuis Phase 1
          </button>
          <button type="button" onClick={onQuit} className="pixel-btn-rpg-crimson w-full text-sm">
            ← Quitter l&apos;Amphithéâtre
          </button>
        </div>
      </div>
    </div>
  );
}

function BossArenaCanvasStage({
  arenaKey,
  launchConfig,
  sessionConfig,
  externalSocket,
  externalSessionId,
  paused,
  onHudUpdate,
  onVictory,
  onDefeat,
}) {
  const stageHostRef = useRef(null);

  const bootOptionsRef = useRef({
    launchConfig,
    sessionConfig,
    externalSocket,
    externalSessionId,
  });
  useEffect(() => {
    bootOptionsRef.current = {
      launchConfig,
      sessionConfig,
      externalSocket,
      externalSessionId,
    };
  }, [launchConfig, sessionConfig, externalSocket, externalSessionId]);

  const callbacksRef = useRef({ onHudUpdate, onVictory, onDefeat });
  useEffect(() => {
    callbacksRef.current = { onHudUpdate, onVictory, onDefeat };
  }, [onHudUpdate, onVictory, onDefeat]);

  useEffect(() => {
    const host = stageHostRef.current;
    if (!host) return undefined;

    host.innerHTML = "";
    const canvas = document.createElement("canvas");
    canvas.tabIndex = 0;
    canvas.className = "boss-arena-canvas";
    const preventContext = (e) => e.preventDefault();
    canvas.addEventListener("contextmenu", preventContext);
    host.appendChild(canvas);

    const opts = bootOptionsRef.current;
    const cleanup = initBossArena(canvas, {
      startPhase: opts.launchConfig.startPhase,
      bossMaxHp: opts.launchConfig.bossMaxHp,
      initialBossHp: opts.launchConfig.initialBossHp,
      initialPlayerHp: 100,
      initialScore: opts.launchConfig.initialScore,
      isMultiplayer: opts.sessionConfig.isMultiplayer,
      socket: opts.externalSocket || null,
      sessionId: opts.externalSessionId || opts.sessionConfig.sessionId || null,
      players: opts.sessionConfig.players || [],
      mockTeammate: Boolean(opts.sessionConfig.mockTeammate),
      onHudUpdate: (data) => callbacksRef.current.onHudUpdate(data),
      onVictory: (data) => callbacksRef.current.onVictory(data),
      onDefeat: (data) => callbacksRef.current.onDefeat(data),
    });

    canvas.focus({ preventScroll: true });

    return () => {
      canvas.removeEventListener("contextmenu", preventContext);
      cleanup?.();
      canvas.remove();
    };
  }, [arenaKey]);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent("boss-arena-set-paused", { detail: Boolean(paused) }));
  }, [paused]);

  return (
    <div className="boss-arena-shell">
      <div ref={stageHostRef} className="w-full h-full" />
    </div>
  );
}

function useBossKeyboardShortcut(isInActiveCombat, isKeysOpen, pausePair, onCloseKeys, onTogglePause) {
  useEffect(() => {
    const handleKey = (e) => {
      if (isKeysOpen) {
        if (e.key === "Escape") onCloseKeys();
        return;
      }
      if (!isInActiveCombat) return;
      if (e.key === "Escape" || matchesDomKey(e, pausePair)) {
        e.preventDefault();
        onTogglePause();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isInActiveCombat, isKeysOpen, pausePair, onCloseKeys, onTogglePause]);
}

function BossActivePhaseContent({
  stage,
  arenaRunKey,
  arenaLaunchConfig,
  bossMaxHp,
  sessionConfig,
  socket,
  sessionId,
  effectivePaused,
  teammates,
  onDamageBossPhase1,
  onDamageBossPhase2,
  onDamagePlayer,
  onAddScore,
  onCompletePhase1,
  onCompletePhase2,
  onHudUpdate,
  onVictory,
  onDefeat,
}) {
  if (stage === 1) {
    return (
      <BossPhaseCasino
        bossMaxHp={bossMaxHp}
        isMultiplayer={sessionConfig.isMultiplayer}
        teammates={teammates}
        paused={effectivePaused}
        onDamageBoss={onDamageBossPhase1}
        onDamagePlayer={onDamagePlayer}
        onAddScore={onAddScore}
        onPhaseComplete={onCompletePhase1}
      />
    );
  }
  if (stage === 2) {
    return (
      <BossPhaseIhm
        bossMaxHp={bossMaxHp}
        isMultiplayer={sessionConfig.isMultiplayer}
        teammates={teammates}
        paused={effectivePaused}
        onDamageBoss={onDamageBossPhase2}
        onDamagePlayer={onDamagePlayer}
        onAddScore={onAddScore}
        onPhaseComplete={onCompletePhase2}
      />
    );
  }
  return (
    <BossArenaCanvasStage
      arenaKey={arenaRunKey}
      launchConfig={arenaLaunchConfig}
      sessionConfig={sessionConfig}
      externalSocket={socket}
      externalSessionId={sessionId}
      paused={effectivePaused}
      onHudUpdate={onHudUpdate}
      onVictory={onVictory}
      onDefeat={onDefeat}
    />
  );
}

/**
 * Page principale du Boss Final — Le Doyen 404.
 * Jouable en Solo et en Multijoueur Co-op (2-4 joueurs), avec Checkpoint en Phase 4.
 */
export default function FinalBossGame({
  socket = null,
  sessionId = null,
  playerList = [],
  isMultiplayer: externalIsMultiplayer = false,
} = {}) {
  const navigate = useNavigate();
  const { token, user, isGuest, userId, guestSessionId } = useAuthStore();
  const { addWinnings, earnCoins = addWinnings } = useEconomyStore();
  const bindings = useKeybindingsStore((s) => s.bindings);

  const [serverSummaryState, setServerSummaryState] = useState({ token: null, records: null });
  const [unlockTick, setUnlockTick] = useState(0);

  // "briefing" | 1 | 2 | 3 | 4 | "defeat" | "victory"
  const [stage, setStage] = useState("briefing");
  const [arenaLaunchConfig, setArenaLaunchConfig] = useState({
    startPhase: 3,
    bossMaxHp: 2400,
    initialBossHp: 1200,
    initialScore: 0,
  });
  const [arenaRunKey, setArenaRunKey] = useState(0);
  const [sessionConfig, setSessionConfig] = useState(() => ({
    isMultiplayer: externalIsMultiplayer,
    sessionId,
    players: playerList,
    mockTeammate: false,
  }));

  const [bossMaxHp, setBossMaxHp] = useState(() =>
    getScaledBossMaxHp(Math.max(1, playerList.length || 1)),
  );
  const [bossHp, setBossHp] = useState(2400);
  const [playerHp, setPlayerHp] = useState(100);
  const [o2, setO2] = useState(100);
  const [ects, setEcts] = useState(0);
  const [score, setScore] = useState(0);
  const [teammates, setTeammates] = useState([]);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [usedCheckpoint, setUsedCheckpoint] = useState(false);
  const [failedPhase, setFailedPhase] = useState(1);
  const [victorySummary, setVictorySummary] = useState(null);
  const [leaderboardRefreshKey, setLeaderboardRefreshKey] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isKeysOpen, setIsKeysOpen] = useState(false);

  const devUnlocked = useMemo(
    () => loadBossDevUnlock(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [userId, isGuest, guestSessionId, unlockTick],
  );
  const localRecords = useMemo(
    () => loadPersonalRecords(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [userId, isGuest, guestSessionId, unlockTick],
  );

  useEffect(() => {
    document.title = "EvilJV | Boss Final — Le Doyen 404";
  }, []);

  useEffect(() => {
    const bump = () => setUnlockTick((t) => t + 1);
    window.addEventListener("evil-boss-unlock-changed", bump);
    window.addEventListener("evil-account-changed", bump);
    return () => {
      window.removeEventListener("evil-boss-unlock-changed", bump);
      window.removeEventListener("evil-account-changed", bump);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!token || isGuest) return undefined;
    async function loadSummary() {
      const res = await fetchMyRecordsSummary(token);
      if (!cancelled) {
        setServerSummaryState({ token, records: res?.records || null });
      }
    }
    void loadSummary();
    return () => {
      cancelled = true;
    };
  }, [token, isGuest, userId]);

  const activeSummary =
    !isGuest && token && serverSummaryState.token === token
      ? serverSummaryState.records
      : null;

  const unlockStatus = useMemo(
    () => computeBossUnlockStatus(activeSummary, localRecords, devUnlocked),
    [activeSummary, localRecords, devUnlocked],
  );

  const isInActiveCombat = typeof stage === "number";
  const effectivePaused = (isPaused && !sessionConfig.isMultiplayer) || isKeysOpen;

  // Musique adaptative Phases 1-2 vs Phases 3-4 (+ pause automatique de l'ambiance portail)
  const musicTrack = stage === 3 || stage === 4 ? "phases34" : "phases12";
  useBossMusic(musicTrack, isInActiveCombat);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent("evil-boss-combat-state", { detail: isInActiveCombat }));
    return () => {
      window.dispatchEvent(new CustomEvent("evil-boss-combat-state", { detail: false }));
    };
  }, [isInActiveCombat]);

  // Chrono global d'examen (figé si en pause solo ou modale Touches ouverte)
  useEffect(() => {
    if (!isInActiveCombat || effectivePaused) return undefined;
    const id = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [isInActiveCombat, effectivePaused]);

  const closeKeysModal = useCallback(() => setIsKeysOpen(false), []);
  const togglePauseModal = useCallback(() => setIsPaused((prev) => !prev), []);
  useBossKeyboardShortcut(
    isInActiveCombat,
    isKeysOpen,
    bindings.general.pause,
    closeKeysModal,
    togglePauseModal,
  );

  const startFullExam = useCallback((cfg) => {
    markGamePlayed("boss-final");
    const players = cfg?.players || [{ id: "local", pseudo: user || "Vous", isMe: true }];
    const scaledMaxHp = getScaledBossMaxHp(players.length);

    setSessionConfig({
      isMultiplayer: players.length > 1 || Boolean(cfg?.mockTeammate),
      sessionId: cfg?.sessionId || sessionId || null,
      players,
      mockTeammate: Boolean(cfg?.mockTeammate),
    });
    setBossMaxHp(scaledMaxHp);
    setBossHp(scaledMaxHp);
    setPlayerHp(100);
    setO2(100);
    setEcts(0);
    setScore(0);
    setTeammates(
      players
        .filter((p) => !p.isMe && p.id !== "local")
        .map((p) => ({ id: p.id || p.pseudo, pseudo: p.pseudo, hp: 100, downed: false })),
    );
    setElapsedSeconds(0);
    setUsedCheckpoint(false);
    setIsPaused(false);
    setVictorySummary(null);
    playBossSfx("phaseChange", 0.7);
    setStage(1);
  }, [sessionId, user]);

  const retryPhase4Checkpoint = () => {
    playBossSfx("phaseChange", 0.8);
    const checkpointBossHp = Math.round(bossMaxHp * 0.25);
    setUsedCheckpoint(true);
    setElapsedSeconds((s) => s + 30);
    setBossHp(checkpointBossHp);
    setPlayerHp(100);
    setEcts(0);
    setArenaLaunchConfig({
      startPhase: 4,
      bossMaxHp,
      initialBossHp: checkpointBossHp,
      initialScore: score,
    });
    setArenaRunKey((k) => k + 1);
    setIsPaused(false);
    setStage(4);
    scrollAppToTop();
  };

  const handleDamagePlayer = useCallback(
    (dmg) => {
      setPlayerHp((prev) => {
        const next = Math.max(0, prev - dmg);
        if (next <= 0) {
          setFailedPhase(typeof stage === "number" ? stage : 1);
          setStage("defeat");
        }
        return next;
      });
    },
    [stage],
  );

  const handleArenaVictory = useCallback(
    ({ score: arenaScore, remainingHp }) => {
      const bonusRemaining = Math.max(0, remainingHp) * 5;
      const finalScore = arenaScore + bonusRemaining + 500;
      const finalTime = Math.max(1, elapsedSeconds);

      const diplomaRes = recordDiplomaVictory({
        pseudo: user || "Étudiant",
        score: finalScore,
        timeSeconds: finalTime,
        remainingHp,
        usedCheckpoint,
      });

      const awardCoins = earnCoins || addWinnings;
      if (typeof awardCoins === "function") {
        awardCoins(diplomaRes.evilCoinsReward);
      }

      void recordGameSession(token, {
        game: "boss-final",
        score: finalScore,
        timeSeconds: finalTime,
        completed: true,
        status: "finished",
      }).then(() => setLeaderboardRefreshKey((k) => k + 1));

      setScore(finalScore);
      setPlayerHp(remainingHp);
      setBossHp(0);
      setVictorySummary({
        ...diplomaRes,
        score: finalScore,
        timeSeconds: finalTime,
      });
      setStage("victory");
    },
    [addWinnings, earnCoins, elapsedSeconds, token, usedCheckpoint, user],
  );

  const handleArenaDefeat = useCallback(({ phase, score: arenaScore }) => {
    setScore(arenaScore);
    setPlayerHp(0);
    setFailedPhase(phase || 4);
    setStage("defeat");
  }, []);

  const handleQuit = () => {
    if (isInActiveCombat && !window.confirm("Quitter l'examen en cours ?")) {
      return;
    }
    navigate("/evil/jeux");
  };

  if (!unlockStatus.unlocked) {
    return (
      <main className="py-4">
        <BossLockedGate
          unlockStatus={unlockStatus}
          onDevUnlock={() => setBossDevUnlock(true)}
          onBack={() => navigate("/evil/jeux")}
        />
      </main>
    );
  }

  const isArenaStage = stage === 3 || stage === 4;

  return (
    <main className={isArenaStage ? "py-1" : "space-y-4 pb-8"}>
      {stage === "briefing" && (
        <div className="space-y-4">
          <div className="max-w-4xl mx-auto">
            <button
              type="button"
              onClick={() => navigate("/evil/jeux")}
              className="pixel-btn-rpg text-xs"
            >
              ← Retour à Mes jeux
            </button>
          </div>
          <BossBriefingAndLobby
            externalSocket={socket}
            leaderboardRefreshKey={leaderboardRefreshKey}
            onStartSolo={startFullExam}
            onStartMulti={startFullExam}
          />
        </div>
      )}

      {isInActiveCombat && isArenaStage && (
        <div className="min-h-[calc(100dvh-4.6rem)] flex items-center justify-center">
          <div className="boss-arena-stage-row">
            <BossArenaCanvasStage
              arenaKey={arenaRunKey}
              launchConfig={arenaLaunchConfig}
              sessionConfig={sessionConfig}
              externalSocket={socket}
              externalSessionId={sessionId}
              paused={effectivePaused}
              onHudUpdate={(data) => {
                setStage(data.phase);
                setBossHp(data.bossHp);
                setPlayerHp(data.playerHp);
                setO2(data.o2);
                setEcts(data.ects);
                setScore(data.score);
                setTeammates(data.teammates);
              }}
              onVictory={handleArenaVictory}
              onDefeat={handleArenaDefeat}
            />
            <BossArenaSideHud
              phase={stage}
              bossHp={bossHp}
              bossMaxHp={bossMaxHp}
              playerHp={playerHp}
              o2={o2}
              ectsCount={ects}
              score={score}
              elapsedSeconds={elapsedSeconds}
              isMultiplayer={sessionConfig.isMultiplayer}
              teammates={teammates}
              isPaused={isPaused}
              usedCheckpoint={usedCheckpoint}
              onQuit={handleQuit}
              onTogglePause={() => setIsPaused((p) => !p)}
              onOpenKeys={() => setIsKeysOpen(true)}
            />
          </div>
        </div>
      )}

      {isInActiveCombat && !isArenaStage && (
        <div className="space-y-4">
          <BossUnifiedHeader
            phase={stage}
            bossHp={bossHp}
            bossMaxHp={bossMaxHp}
            playerHp={playerHp}
            o2={o2}
            ectsCount={ects}
            score={score}
            elapsedSeconds={elapsedSeconds}
            isMultiplayer={sessionConfig.isMultiplayer}
            teammates={teammates}
            isPaused={isPaused}
            usedCheckpoint={usedCheckpoint}
            onQuit={handleQuit}
            onTogglePause={() => setIsPaused((p) => !p)}
            onOpenKeys={() => setIsKeysOpen(true)}
          />

          <BossActivePhaseContent
            stage={stage}
            arenaRunKey={arenaRunKey}
            arenaLaunchConfig={arenaLaunchConfig}
            bossMaxHp={bossMaxHp}
            sessionConfig={sessionConfig}
            socket={socket}
            sessionId={sessionId}
            effectivePaused={effectivePaused}
            teammates={teammates}
            onDamageBossPhase1={(d) => setBossHp((hp) => Math.max(Math.round(bossMaxHp * 0.75), hp - d))}
            onDamageBossPhase2={(d) => setBossHp((hp) => Math.max(Math.round(bossMaxHp * 0.5), hp - d))}
            onDamagePlayer={handleDamagePlayer}
            onAddScore={(pts) => setScore((s) => s + pts)}
            onCompletePhase1={() => {
              playBossSfx("phaseChange", 0.75);
              setBossHp(Math.round(bossMaxHp * 0.75));
              setStage(2);
            }}
            onCompletePhase2={() => {
              playBossSfx("phaseChange", 0.8);
              const nextBossHp = Math.round(bossMaxHp * 0.5);
              setBossHp(nextBossHp);
              setArenaLaunchConfig({
                startPhase: 3,
                bossMaxHp,
                initialBossHp: nextBossHp,
                initialScore: score,
              });
              setArenaRunKey((k) => k + 1);
              setStage(3);
              scrollAppToTop();
            }}
            onHudUpdate={(data) => {
              setStage(data.phase);
              setBossHp(data.bossHp);
              setPlayerHp(data.playerHp);
              setO2(data.o2);
              setEcts(data.ects);
              setScore(data.score);
              setTeammates(data.teammates);
            }}
            onVictory={handleArenaVictory}
            onDefeat={handleArenaDefeat}
          />
        </div>
      )}

      {stage === "defeat" && (
        <BossDefeatModal
          failedPhase={failedPhase}
          score={score}
          onRetryPhase4={retryPhase4Checkpoint}
          onRestartFull={() => startFullExam(sessionConfig)}
          onBackToGames={() => navigate("/evil/jeux")}
        />
      )}

      {stage === "victory" && victorySummary && (
        <BossDiplomaModal
          pseudo={user || "Étudiant"}
          score={victorySummary.score}
          timeSeconds={victorySummary.timeSeconds}
          mention={victorySummary.mention}
          evilCoinsReward={victorySummary.evilCoinsReward}
          isFirstGraduation={victorySummary.isFirstGraduation}
          isNewRecord={victorySummary.isNewRecord}
          leaderboardRefreshKey={leaderboardRefreshKey}
          onReplay={() => startFullExam(sessionConfig)}
          onBackToGames={() => navigate("/evil/jeux")}
        />
      )}

      {isPaused && isInActiveCombat && (
        <BossPauseModal
          isMultiplayer={sessionConfig.isMultiplayer}
          onResume={() => setIsPaused(false)}
          onOpenKeys={() => setIsKeysOpen(true)}
          onRestart={() => startFullExam(sessionConfig)}
          onQuit={() => navigate("/evil/jeux")}
        />
      )}

      <DivingKeybindingsModal
        isOpen={isKeysOpen}
        onClose={() => setIsKeysOpen(false)}
        initialCategory="boss"
        closeLabel="Reprendre le combat"
      />
    </main>
  );
}
