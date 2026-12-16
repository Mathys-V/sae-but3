import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import DivingKeybindingsModal from "../components/DivingKeybindingsModal.jsx";
import { fetchMyRecordsSummary, recordGameSession } from "../services/api.js";
import { connectSocket } from "../services/socket.js";
import {
  clearActiveMultiplayerContext,
  resolveGameMultiplayerContext,
} from "../services/multiplayerSession.js";
import { useAuthStore } from "../store/authStore.js";
import { confirmDialog, getAccountPersistenceNote } from "../store/dialogStore.js";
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
          Complétez au moins une fois les 3 mini-jeux du cursus (sans le tutoriel) pour ouvrir les portes de l&apos;Amphithéâtre — ou utilisez le déverrouillage Démo.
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
          🔓 Déverrouiller (Démo)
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
      myId: opts.sessionConfig.myId || "local",
      players: opts.sessionConfig.players || [],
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

function BossSpectatorPanel({ stage, bossHp, bossMaxHp, teammates }) {
  const surviving = teammates.filter((m) => !m.downed && (m.hp ?? 0) > 0);
  return (
    <div className="pixel-rpg-panel p-6 max-w-2xl mx-auto text-center space-y-4 animate-fade-in">
      <span className="font-vcr text-xs text-rose-300 uppercase tracking-widest">
        👻 K.O. EN PHASE {stage} / 4 — MODE SPECTATEUR
      </span>
      <h2 className="font-alagard text-3xl text-amber-200">
        Vos coéquipiers poursuivent l&apos;épreuve !
      </h2>
      <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
        PV restants du Doyen 404 :{" "}
        <strong className="text-rose-300">
          {Math.max(0, Math.round(bossHp))} / {bossMaxHp}
        </strong>
        . Vous serez réanimé automatiquement à <strong className="text-emerald-300">50 PV</strong> dès qu&apos;ils passeront à la phase suivante !
      </p>
      <div className="flex flex-wrap justify-center gap-2 pt-2">
        {surviving.map((mate) => (
          <div
            key={mate.id || mate.pseudo}
            className="px-3 py-1.5 bg-[#152038] border border-emerald-500/80 text-xs font-vcr text-emerald-200"
          >
            🧑‍🎓 {mate.pseudo} — {Math.max(0, Math.round(mate.hp ?? 100))} PV
          </div>
        ))}
      </div>
    </div>
  );
}

function BossActivePhaseContent({
  stage,
  isLocalDowned,
  bossHp,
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
  const playerCount = Math.max(1, sessionConfig.players?.length || 1);
  const spectatorOverlay =
    isLocalDowned && (stage === 1 || stage === 2) ? (
      <BossSpectatorPanel
        stage={stage}
        bossHp={bossHp}
        bossMaxHp={bossMaxHp}
        teammates={teammates}
      />
    ) : null;

  if (stage === 1) {
    return (
      <>
        {spectatorOverlay}
        <div className={isLocalDowned ? "hidden" : ""}>
          <BossPhaseCasino
            bossMaxHp={bossMaxHp}
            isMultiplayer={sessionConfig.isMultiplayer}
            teammates={teammates}
            paused={effectivePaused || isLocalDowned}
            socket={socket}
            sessionId={sessionId}
            worldSeed={sessionConfig.worldSeed}
            playerCount={playerCount}
            onDamageBoss={onDamageBossPhase1}
            onDamagePlayer={onDamagePlayer}
            onAddScore={onAddScore}
            onPhaseComplete={onCompletePhase1}
          />
        </div>
      </>
    );
  }
  if (stage === 2) {
    return (
      <>
        {spectatorOverlay}
        <div className={isLocalDowned ? "hidden" : ""}>
          <BossPhaseIhm
            bossMaxHp={bossMaxHp}
            isMultiplayer={sessionConfig.isMultiplayer}
            teammates={teammates}
            paused={effectivePaused || isLocalDowned}
            socket={socket}
            sessionId={sessionId}
            worldSeed={sessionConfig.worldSeed}
            playerCount={playerCount}
            myId={sessionConfig.myId}
            onDamageBoss={onDamageBossPhase2}
            onDamagePlayer={onDamagePlayer}
            onAddScore={onAddScore}
            onPhaseComplete={onCompletePhase2}
          />
        </div>
      </>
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
  const location = useLocation();
  const navigate = useNavigate();
  const { token, user, isGuest, userId, guestSessionId } = useAuthStore();
  const { addWinnings, earnCoins = addWinnings } = useEconomyStore();
  const bindings = useKeybindingsStore((s) => s.bindings);

  const multiCtx = useMemo(
    () =>
      resolveGameMultiplayerContext(
        location.state,
        { socket, sessionId, playerList, isMultiplayer: externalIsMultiplayer },
        "boss-final",
      ),
    [location.state, socket, sessionId, playerList, externalIsMultiplayer],
  );
  const resolvedSessionId = multiCtx.sessionId ?? sessionId;
  const resolvedPlayers = multiCtx.players.length > 0 ? multiCtx.players : playerList;
  const resolvedSocket = useMemo(() => {
    if (socket) return socket;
    if (!multiCtx.isMultiplayer) return null;
    try {
      return connectSocket();
    } catch {
      return null;
    }
  }, [socket, multiCtx.isMultiplayer]);

  useEffect(() => {
    if (!multiCtx.isMultiplayer || !resolvedSocket || !resolvedSessionId) return undefined;
    const rejoin = () => {
      resolvedSocket.emit("join_room", { session_id: resolvedSessionId });
    };
    resolvedSocket.on("connect", rejoin);
    if (resolvedSocket.connected) rejoin();
    return () => {
      resolvedSocket.off("connect", rejoin);
    };
  }, [multiCtx.isMultiplayer, resolvedSocket, resolvedSessionId]);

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
    isMultiplayer: multiCtx.isMultiplayer,
    sessionId: resolvedSessionId,
    worldSeed: multiCtx.worldSeed,
    myId: multiCtx.myId,
    isHost: multiCtx.isHost,
    players: resolvedPlayers,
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
  const [isLocalDowned, setIsLocalDowned] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const playerHpRef = useRef(100);
  useEffect(() => {
    playerHpRef.current = playerHp;
  }, [playerHp]);
  const teammatesRef = useRef([]);
  useEffect(() => {
    teammatesRef.current = teammates;
  }, [teammates]);
  const isLocalDownedRef = useRef(false);
  useEffect(() => {
    isLocalDownedRef.current = isLocalDowned;
  }, [isLocalDowned]);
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

  // Musique adaptative Phases 1-2 vs Phases 3-4
  const musicTrack = stage === 3 || stage === 4 ? "phases34" : "phases12";
  useBossMusic(musicTrack, isInActiveCombat);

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
    const players = cfg?.players || [{ id: multiCtx.myId || "local", pseudo: user || "Vous", isMe: true }];
    const scaledMaxHp = getScaledBossMaxHp(players.length);

    setSessionConfig({
      isMultiplayer: players.length > 1,
      sessionId: cfg?.sessionId || resolvedSessionId || null,
      worldSeed: cfg?.worldSeed ?? multiCtx.worldSeed ?? null,
      myId: cfg?.myId || multiCtx.myId || "local",
      isHost: cfg?.isHost ?? multiCtx.isHost ?? false,
      players,
    });
    setBossMaxHp(scaledMaxHp);
    setBossHp(scaledMaxHp);
    setPlayerHp(100);
    playerHpRef.current = 100;
    setIsLocalDowned(false);
    isLocalDownedRef.current = false;
    setO2(100);
    setEcts(0);
    setScore(0);
    const nextTeammates = players
      .filter((p) => !p.isMe && String(p.id) !== String(multiCtx.myId))
      .map((p) => ({ id: String(p.id || p.pseudo), pseudo: p.pseudo, hp: 100, downed: false }));
    setTeammates(nextTeammates);
    teammatesRef.current = nextTeammates;
    setElapsedSeconds(0);
    setUsedCheckpoint(false);
    setIsPaused(false);
    setVictorySummary(null);
    playBossSfx("phaseChange", 0.7);
    setStage(1);
  }, [multiCtx.isHost, multiCtx.myId, multiCtx.worldSeed, resolvedSessionId, user]);

  const salonAutoStartedRef = useRef(false);
  useEffect(() => {
    if (!multiCtx.fromSalon || salonAutoStartedRef.current) return;
    salonAutoStartedRef.current = true;
    startFullExam({
      sessionId: resolvedSessionId,
      worldSeed: multiCtx.worldSeed,
      myId: multiCtx.myId,
      isHost: multiCtx.isHost,
      players: resolvedPlayers,
    });
  }, [multiCtx, resolvedPlayers, resolvedSessionId, startFullExam]);

  const reviveIfDownedOnPhaseClear = useCallback(() => {
    if (!isLocalDownedRef.current) return;
    setIsLocalDowned(false);
    isLocalDownedRef.current = false;
    setPlayerHp(50);
    playerHpRef.current = 50;
    if (multiCtx.isMultiplayer && resolvedSocket) {
      resolvedSocket.emit("boss_player_status", {
        session_id: resolvedSessionId,
        hp: 50,
        downed: false,
      });
    }
  }, [multiCtx.isMultiplayer, resolvedSessionId, resolvedSocket]);

  const transitionToPhase2 = useCallback(() => {
    playBossSfx("phaseChange", 0.75);
    reviveIfDownedOnPhaseClear();
    setBossHp(Math.round(bossMaxHp * 0.75));
    setStage(2);
  }, [bossMaxHp, reviveIfDownedOnPhaseClear]);

  const transitionToPhase3 = useCallback(() => {
    playBossSfx("phaseChange", 0.8);
    reviveIfDownedOnPhaseClear();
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
  }, [bossMaxHp, reviveIfDownedOnPhaseClear, score]);

  useEffect(() => {
    if (!multiCtx.fromSalon || !resolvedSocket) return undefined;
    const onPhaseSync = (data) => {
      if (Number(data?.targetPhase) === 2 && stage === 1) {
        transitionToPhase2();
      } else if (Number(data?.targetPhase) === 3 && stage === 2) {
        transitionToPhase3();
      }
    };
    const onPlayerStatus = (data) => {
      const pid = String(data?.id ?? data?.user_id ?? "");
      if (!pid || pid === String(multiCtx.myId)) return;
      const updated = teammatesRef.current.map((mate) =>
        String(mate.id) === pid
          ? {
              ...mate,
              hp: typeof data.hp === "number" ? data.hp : mate.hp,
              downed: Boolean(data.downed),
            }
          : mate,
      );
      teammatesRef.current = updated;
      setTeammates(updated);
      const anyAlive = updated.some((m) => !m.downed && (m.hp ?? 0) > 0);
      if (isLocalDownedRef.current && !anyAlive) {
        setIsLocalDowned(false);
        setFailedPhase(typeof stage === "number" ? stage : 1);
        setStage("defeat");
        resolvedSocket.emit("boss_squad_defeat", {
          session_id: resolvedSessionId,
          phase: typeof stage === "number" ? stage : 1,
        });
      }
    };
    const onSquadDefeat = (data) => {
      setIsLocalDowned(false);
      isLocalDownedRef.current = false;
      setPlayerHp(0);
      playerHpRef.current = 0;
      setFailedPhase(Number(data?.phase) || (typeof stage === "number" ? stage : 1));
      setStage("defeat");
    };
    const onRestartSync = () => {
      startFullExam({
        sessionId: resolvedSessionId,
        worldSeed: multiCtx.worldSeed,
        myId: multiCtx.myId,
        isHost: multiCtx.isHost,
        players: resolvedPlayers,
      });
    };
    const onReturnedSalon = (payload) => {
      if (payload?.session_id && Number(payload.session_id) !== Number(resolvedSessionId)) {
        return;
      }
      clearActiveMultiplayerContext();
      navigate("/salon");
    };
    const onPlayerLeft = (data) => {
      const pid = String(data?.id ?? data?.user_id ?? "");
      if (!pid || pid === String(multiCtx.myId)) return;
      const updated = teammatesRef.current.filter((mate) => String(mate.id) !== pid);
      teammatesRef.current = updated;
      setTeammates(updated);
      const anyAlive = updated.some((m) => !m.downed && (m.hp ?? 0) > 0);
      if (isLocalDownedRef.current && !anyAlive) {
        setIsLocalDowned(false);
        setFailedPhase(typeof stage === "number" ? stage : 1);
        setStage("defeat");
      }
    };
    resolvedSocket.on("boss_phase_sync", onPhaseSync);
    resolvedSocket.on("boss_player_status", onPlayerStatus);
    resolvedSocket.on("boss_squad_defeat", onSquadDefeat);
    resolvedSocket.on("boss_restart_sync", onRestartSync);
    resolvedSocket.on("room_returned_salon", onReturnedSalon);
    resolvedSocket.on("player_left", onPlayerLeft);
    return () => {
      resolvedSocket.off("boss_phase_sync", onPhaseSync);
      resolvedSocket.off("boss_player_status", onPlayerStatus);
      resolvedSocket.off("boss_squad_defeat", onSquadDefeat);
      resolvedSocket.off("boss_restart_sync", onRestartSync);
      resolvedSocket.off("room_returned_salon", onReturnedSalon);
      resolvedSocket.off("player_left", onPlayerLeft);
    };
  }, [
    multiCtx,
    navigate,
    resolvedPlayers,
    resolvedSessionId,
    resolvedSocket,
    stage,
    startFullExam,
    transitionToPhase2,
    transitionToPhase3,
  ]);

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
      const next = Math.max(0, playerHpRef.current - dmg);
      playerHpRef.current = next;
      setPlayerHp(next);

      if (sessionConfig.isMultiplayer && resolvedSocket) {
        resolvedSocket.emit("boss_player_status", {
          session_id: resolvedSessionId,
          hp: next,
          downed: next <= 0,
        });
      }

      if (next > 0) return;

      const hasAliveAlly =
        sessionConfig.isMultiplayer &&
        teammatesRef.current.some((m) => !m.downed && (m.hp ?? 0) > 0);
      if (hasAliveAlly) {
        setIsLocalDowned(true);
        isLocalDownedRef.current = true;
        return;
      }

      const failPhase = typeof stage === "number" ? stage : 1;
      if (sessionConfig.isMultiplayer && resolvedSocket) {
        resolvedSocket.emit("boss_squad_defeat", {
          session_id: resolvedSessionId,
          phase: failPhase,
        });
      }
      setFailedPhase(failPhase);
      setStage("defeat");
    },
    [resolvedSessionId, resolvedSocket, sessionConfig.isMultiplayer, stage],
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

  const handleArenaDefeat = useCallback(
    ({ phase, score: arenaScore }) => {
      setScore(arenaScore);
      setPlayerHp(0);
      playerHpRef.current = 0;
      const failPhase = phase || 4;
      if (sessionConfig.isMultiplayer && resolvedSocket) {
        resolvedSocket.emit("boss_squad_defeat", {
          session_id: resolvedSessionId,
          phase: failPhase,
        });
      }
      setFailedPhase(failPhase);
      setStage("defeat");
    },
    [resolvedSessionId, resolvedSocket, sessionConfig.isMultiplayer],
  );

  const handleRestartCoopOrSolo = () => {
    if (sessionConfig.isMultiplayer && resolvedSocket) {
      resolvedSocket.emit("boss_restart_sync", { session_id: resolvedSessionId });
    }
    startFullExam(sessionConfig);
  };

  const exitDestination = multiCtx.fromSalon ? "/salon" : "/evil/jeux";
  const handleExitBoss = () => {
    if (multiCtx.fromSalon && multiCtx.isHost) {
      resolvedSocket?.emit?.("room_return_salon", { session_id: resolvedSessionId });
    }
    clearActiveMultiplayerContext();
    navigate(exitDestination);
  };

  const handleQuit = async () => {
    if (isInActiveCombat) {
      setIsPaused(true);
      const ok = await confirmDialog({
        title: "Quitter l'examen en cours ?",
        message: "Voulez-vous vraiment abandonner le combat face au Doyen 404 ?",
        consequences: [
          "La tentative en cours sera annulée et vous repartirez du briefing.",
          getAccountPersistenceNote(isGuest),
        ],
        confirmLabel: "Quitter l'examen",
        cancelLabel: "Continuer le combat",
        danger: true,
      });
      if (!ok) {
        setIsPaused(false);
        return;
      }
    }
    handleExitBoss();
  };

  if (!unlockStatus.unlocked && !multiCtx.fromSalon) {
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

      {isInActiveCombat && (
        <div className="min-h-[calc(100dvh-4.6rem)] flex items-center justify-center">
          <div className={isArenaStage ? "boss-arena-stage-row" : "boss-arena-stage-row w-full max-w-6xl items-start"}>
            <div className={isArenaStage ? "shrink-0" : "flex-1 min-w-0"}>
              <BossActivePhaseContent
                stage={stage}
                isLocalDowned={isLocalDowned}
                bossHp={bossHp}
                arenaRunKey={arenaRunKey}
                arenaLaunchConfig={arenaLaunchConfig}
                bossMaxHp={bossMaxHp}
                sessionConfig={sessionConfig}
                socket={resolvedSocket}
                sessionId={resolvedSessionId}
                effectivePaused={effectivePaused}
                teammates={teammates}
                onDamageBossPhase1={(d) => setBossHp((hp) => Math.max(Math.round(bossMaxHp * 0.75), hp - d))}
                onDamageBossPhase2={(d) => setBossHp((hp) => Math.max(Math.round(bossMaxHp * 0.5), hp - d))}
                onDamagePlayer={handleDamagePlayer}
                onAddScore={(pts) => setScore((s) => s + pts)}
                onCompletePhase1={() => {
                  if (multiCtx.isMultiplayer && resolvedSocket) {
                    resolvedSocket.emit("boss_phase_sync", {
                      session_id: resolvedSessionId,
                      targetPhase: 2,
                    });
                  }
                  transitionToPhase2();
                }}
                onCompletePhase2={() => {
                  if (multiCtx.isMultiplayer && resolvedSocket) {
                    resolvedSocket.emit("boss_phase_sync", {
                      session_id: resolvedSessionId,
                      targetPhase: 3,
                    });
                  }
                  transitionToPhase3();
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

      {stage === "defeat" && (
        <BossDefeatModal
          failedPhase={failedPhase}
          score={score}
          onRetryPhase4={retryPhase4Checkpoint}
          onRestartFull={handleRestartCoopOrSolo}
          onBackToGames={handleExitBoss}
          backLabel={multiCtx.fromSalon ? "🚪 Retour au salon" : "← Retour à Mes jeux"}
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
          onReplay={handleRestartCoopOrSolo}
          onBackToGames={handleExitBoss}
        />
      )}

      {isPaused && isInActiveCombat && (
        <BossPauseModal
          isMultiplayer={sessionConfig.isMultiplayer}
          onResume={() => setIsPaused(false)}
          onOpenKeys={() => setIsKeysOpen(true)}
          onRestart={handleRestartCoopOrSolo}
          onQuit={handleExitBoss}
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
