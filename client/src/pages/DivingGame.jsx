import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { initDivingGame } from "../game/plongee/core/init.js";
import { connectSocket } from "../services/socket.js";
import {
  clearActiveMultiplayerContext,
  resolveGameMultiplayerContext,
} from "../services/multiplayerSession.js";
import DivingShopModal from "../components/DivingShopModal.jsx";
import DivingIntroModal from "../components/DivingIntroModal.jsx";
import DivingBestiaryModal from "../components/DivingBestiaryModal.jsx";
import DivingAudioControls from "../components/DivingAudioControls.jsx";
import DivingKeybindingsModal from "../components/DivingKeybindingsModal.jsx";
import DivingPauseModal from "../components/DivingPauseModal.jsx";
import Leaderboard from "../components/Leaderboard.jsx";
import { resetStatsToDefaults, stats } from "../game/plongee/entities/stats.js";
import { clearAllRunProgress } from "../game/plongee/core/statsStorage.js";
import { recordGameSession } from "../services/api.js";
import { useAuthStore } from "../store/authStore.js";
import { confirmDialog } from "../store/dialogStore.js";
import { useEconomyStore } from "../game/casino/economyStore.js";
import { useAudioSettingsStore } from "../store/audioSettingsStore.js";
import {
  formatBindingPair,
  formatKeyLabel,
  matchesDomKey,
  useKeybindingsStore,
} from "../store/keybindingsStore.js";
import { PixelTrophy } from "../components/DivingPixelDecor.jsx";
import {
  readAccountItem,
  syncAllProgressFromServer,
  writeAccountItem,
} from "../utils/accountStorage.js";
import {
  formatSpeedrunTime,
  markGamePlayed,
  recordPersonalBest,
} from "../utils/personalRecords.js";

import "./DivingGame.css";

function formatTime(seconds) {
  if (typeof seconds !== "number" || Number.isNaN(seconds) || seconds < 0) {
    return "00:00";
  }
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = Math.floor(seconds % 60);
  return `${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
}

const FORM_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

function isFormFieldTarget(target) {
  return FORM_TAGS.has(target?.tagName);
}

function getMoveSummary(generalKeys) {
  const keys = [
    generalKeys?.moveUp?.primary,
    generalKeys?.moveLeft?.primary,
    generalKeys?.moveDown?.primary,
    generalKeys?.moveRight?.primary,
  ]
    .filter(Boolean)
    .map(formatKeyLabel);
  if (keys.join("") === "ZQSD" || keys.join("") === "WASD") return keys.join("");
  return keys.join("/") || "ZQSD";
}

/**
 * Page principale de L'Odyssée (DivingGame) :
 * - Cadre minimaliste calé en 4:3 sans bandes noires
 * - Barre supérieure épurée (Boutique, Bestiaire, Guide, Pause + Audio, Touches, Plein écran)
 * - Barre inférieure sobre (niveaux d'équipement + rappel dynamique des touches configurées)
 * - Pause complète et raccourcis synchronisés avec keybindingsStore
 */
function DivingGame({
  socket = null,
  sessionId = null,
  playerList = [],
  isMultiplayer = false,
  enableMockTeammate = false,
} = {}) {
  const location = useLocation();
  const navigate = useNavigate();
  const { token, userId, isGuest, guestSessionId } = useAuthStore();

  const multiCtx = useMemo(
    () =>
      resolveGameMultiplayerContext(
        location.state,
        { socket, sessionId, playerList, isMultiplayer },
        "plongee",
      ),
    [location.state, socket, sessionId, playerList, isMultiplayer],
  );
  const resolvedIsMulti = multiCtx.isMultiplayer;
  const resolvedSessionId = multiCtx.sessionId ?? sessionId;
  const resolvedPlayers = multiCtx.players.length > 0 ? multiCtx.players : playerList;
  const resolvedSocket = useMemo(() => {
    if (socket) return socket;
    if (!resolvedIsMulti) return null;
    try {
      return connectSocket();
    } catch {
      return null;
    }
  }, [socket, resolvedIsMulti]);

  useEffect(() => {
    if (!resolvedIsMulti || !resolvedSocket || !resolvedSessionId) return undefined;
    const rejoin = () => {
      resolvedSocket.emit("join_room", { session_id: resolvedSessionId }, (ack) => {
        if (ack && !ack.success) {
          clearActiveMultiplayerContext();
          window.dispatchEvent(
            new CustomEvent("plongee-sync-roster", { detail: { players: [] } }),
          );
          return;
        }
        if (Array.isArray(ack?.session?.players)) {
          window.dispatchEvent(
            new CustomEvent("plongee-sync-roster", {
              detail: { players: ack.session.players },
            }),
          );
        }
      });
    };
    const onReturnedSalon = (payload) => {
      if (payload?.session_id && Number(payload.session_id) !== Number(resolvedSessionId)) {
        return;
      }
      clearActiveMultiplayerContext();
      navigate("/salon");
    };
    resolvedSocket.on("connect", rejoin);
    resolvedSocket.on("room_returned_salon", onReturnedSalon);
    if (resolvedSocket.connected) rejoin();
    return () => {
      resolvedSocket.off("connect", rejoin);
      resolvedSocket.off("room_returned_salon", onReturnedSalon);
    };
  }, [resolvedIsMulti, resolvedSocket, resolvedSessionId, navigate]);
  const bindings = useKeybindingsStore((s) => s.bindings);
  const toggleMute = useAudioSettingsStore((s) => s.toggleMute);

  const accountScopeKey = isGuest
    ? `guest_${guestSessionId || "tmp"}`
    : `user_${userId || "anon"}`;

  const sessionRecordedRef = useRef(false);
  const canvasRef = useRef(null);
  const containerRef = useRef(null);
  const [runInstanceKey, setRunInstanceKey] = useState(0);
  const canvasSessionKey = `${accountScopeKey}_${runInstanceKey}`;
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isShopOpen, setIsShopOpen] = useState(false);
  const [isBestiaryOpen, setIsBestiaryOpen] = useState(false);
  const [isKeysOpen, setIsKeysOpen] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [inventoryTick, setInventoryTick] = useState(0);
  const [leaderboardRefreshKey, setLeaderboardRefreshKey] = useState(0);
  const [isIntroOpen, setIsIntroOpen] = useState(() => {
    return !readAccountItem("plongee_intro_seen");
  });
  const [victoryData, setVictoryData] = useState(null);

  useEffect(() => {
    document.title = "EvilJV | L'Odyssée (R5.A.06)";
    markGamePlayed("plongee");
  }, []);

  useEffect(() => {
    const handleAccountChanged = () => {
      setIsIntroOpen(!readAccountItem("plongee_intro_seen"));
      setVictoryData(null);
      setIsPaused(false);
      setIsShopOpen(false);
      setIsBestiaryOpen(false);
    };
    window.addEventListener("evil-account-changed", handleAccountChanged);
    return () => {
      window.removeEventListener("evil-account-changed", handleAccountChanged);
    };
  }, []);

  const refocusCanvas = useCallback(() => {
    requestAnimationFrame(() => {
      canvasRef.current?.focus();
    });
  }, []);

  const handleCloseIntro = useCallback(() => {
    writeAccountItem("plongee_intro_seen", "true");
    setIsIntroOpen(false);
    refocusCanvas();
  }, [refocusCanvas]);

  const handleStartNewRun = useCallback(() => {
    stats.skipSaveOnExit = true;
    sessionRecordedRef.current = true;
    clearAllRunProgress();
    resetStatsToDefaults();
    setVictoryData(null);
    setIsPaused(false);
    setIsShopOpen(false);
    setIsBestiaryOpen(false);
    setInventoryTick((t) => t + 1);
    setRunInstanceKey((n) => n + 1);
  }, []);

  const handlePauseRestart = useCallback(async () => {
    const ok = await confirmDialog({
      title: "Recommencer la plongée ?",
      message: "Voulez-vous recommencer une nouvelle partie à zéro sur la barque ?",
      consequences: [
        "Votre inventaire et la plongée actuelle seront réinitialisés.",
        "✓ Votre Bestiaire et votre meilleur temps restent conservés.",
      ],
      confirmLabel: "Recommencer",
      cancelLabel: "Annuler",
      danger: true,
    });
    if (!ok) return;
    handleStartNewRun();
  }, [handleStartNewRun]);

  const handleReturnToMenu = useCallback(() => {
    if (victoryData || stats.bossDefeated) {
      stats.skipSaveOnExit = true;
      sessionRecordedRef.current = true;
      clearAllRunProgress();
      resetStatsToDefaults();
    }
    if (multiCtx.fromSalon && multiCtx.isHost) {
      resolvedSocket?.emit?.("room_return_salon", { session_id: resolvedSessionId });
    }
    clearActiveMultiplayerContext();
    navigate(multiCtx.fromSalon ? "/salon" : "/evil/jeux");
  }, [victoryData, navigate, multiCtx.fromSalon, multiCtx.isHost, resolvedSocket, resolvedSessionId]);

  const handleCloseShop = useCallback(() => {
    setIsShopOpen(false);
    refocusCanvas();
  }, [refocusCanvas]);

  const handleCloseBestiary = useCallback(() => {
    setIsBestiaryOpen(false);
    refocusCanvas();
  }, [refocusCanvas]);

  const handleCloseKeys = useCallback(() => {
    setIsKeysOpen(false);
    refocusCanvas();
  }, [refocusCanvas]);

  const handleClosePause = useCallback(() => {
    setIsPaused(false);
    refocusCanvas();
  }, [refocusCanvas]);

  const hasAnyModalOpen =
    isShopOpen || isIntroOpen || isBestiaryOpen || isKeysOpen || isPaused || Boolean(victoryData);

  // En solo : met le monde en pause quand une modale est ouverte. En multijoueur : le monde continue.
  useEffect(() => {
    const shouldFreezeWorld = !resolvedIsMulti && hasAnyModalOpen;
    window.dispatchEvent(new CustomEvent("plongee-set-paused", { detail: shouldFreezeWorld }));
    if (!hasAnyModalOpen) {
      refocusCanvas();
    }
  }, [hasAnyModalOpen, resolvedIsMulti, refocusCanvas]);

  const optionsRef = useRef({
    socket: resolvedSocket,
    sessionId: resolvedSessionId,
    initialPlayers: resolvedPlayers,
    playerList: resolvedPlayers,
    worldSeed: multiCtx.worldSeed,
    isHost: multiCtx.isHost,
    myId: multiCtx.myId,
    isMultiplayer: resolvedIsMulti,
    mock: enableMockTeammate,
  });

  useEffect(() => {
    optionsRef.current = {
      socket: resolvedSocket,
      sessionId: resolvedSessionId,
      initialPlayers: resolvedPlayers,
      playerList: resolvedPlayers,
      worldSeed: multiCtx.worldSeed,
      isHost: multiCtx.isHost,
      myId: multiCtx.myId,
      isMultiplayer: resolvedIsMulti,
      mock: enableMockTeammate,
    };
  }, [
    resolvedSocket,
    resolvedSessionId,
    resolvedPlayers,
    multiCtx.worldSeed,
    multiCtx.isHost,
    multiCtx.myId,
    resolvedIsMulti,
    enableMockTeammate,
  ]);

  useEffect(() => {
    let quitGame = null;
    let isCancelled = false;
    sessionRecordedRef.current = false;

    async function bootGame() {
      if (token && !isGuest && runInstanceKey === 0) {
        await syncAllProgressFromServer();
      }
      if (isCancelled || !canvasRef.current) return;
      try {
        quitGame = initDivingGame(canvasRef.current, optionsRef.current);
      } catch (err) {
        console.error("Erreur initialisation plongee :", err);
      }
    }

    void bootGame();

    return () => {
      isCancelled = true;
      if (typeof quitGame === "function") {
        try {
          quitGame();
        } catch (err) {
          console.warn("Erreur quitGame plongee :", err);
        }
      }
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
      if (
        !sessionRecordedRef.current &&
        !stats.bossDefeated &&
        !stats.skipSaveOnExit &&
        (stats.gameTimer > 5 || stats.coins > 0)
      ) {
        void recordGameSession(token, {
          game: "plongee",
          score: (stats.coins || 0) * 5,
          timeSeconds: Math.floor(stats.gameTimer || 10),
          completed: false,
          status: "abandoned",
        });
      }
    };
  }, [token, isGuest, accountScopeKey, runInstanceKey]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      containerRef.current
        ?.requestFullscreen()
        .then(() => refocusCanvas())
        .catch((err) => console.error(`Erreur plein écran : ${err.message}`));
    } else {
      document
        .exitFullscreen()
        .then(() => refocusCanvas())
        .catch((err) => console.error(err));
    }
  };

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, []);

  // Événements du moteur + raccourcis clavier dynamiques (Boutique, Bestiaire, Pause, Muet)
  useEffect(() => {
    const handleOpenShop = () => setIsShopOpen(true);
    const handleInventoryUpdate = () => setInventoryTick((t) => t + 1);
    const handleVictory = (e) => {
      sessionRecordedRef.current = true;
      window.dispatchEvent(new CustomEvent("plongee-play-sound", { detail: "sfx-victory" }));
      const timeVal = Math.max(1, Math.floor(e.detail?.time || stats.gameTimer || 60));
      const coinsVal = stats.coins || 0;
      const scoreVal = coinsVal * 10 + 350;
      const evilCoinsReward = Math.max(40, Math.min(150, 60 + Math.floor(coinsVal / 4)));
      useEconomyStore.getState().earnCoins(evilCoinsReward);

      const { isNewRecord, record } = recordPersonalBest("plongee", {
        score: scoreVal,
        timeSeconds: timeVal,
        mode: "time_asc",
      });

      // Purge la sauvegarde de run terminée (la prochaine partie repartira proprement sur la barque à 00:00)
      stats.skipSaveOnExit = true;
      clearAllRunProgress();

      setVictoryData({
        time: timeVal,
        coins: coinsVal,
        score: scoreVal,
        evilCoinsReward,
        isNewRecord,
        bestTime: record?.bestTimeSeconds ?? timeVal,
      });

      void recordGameSession(token, {
        game: "plongee",
        score: scoreVal,
        timeSeconds: timeVal,
        completed: true,
        status: "finished",
      }).then(() => {
        setLeaderboardRefreshKey((k) => k + 1);
      });
    };

    const handleEscapeOrPause = () => {
      if (victoryData) return;
      if (isIntroOpen) {
        handleCloseIntro();
        return;
      }
      if (isShopOpen || isBestiaryOpen) {
        setIsShopOpen(false);
        setIsBestiaryOpen(false);
        return;
      }
      setIsPaused((prev) => !prev);
    };

    const handleKeyDown = (e) => {
      // Ne pas intercepter les touches pendant la reconfiguration d'une touche
      if (isKeysOpen) {
        if (e.key === "Escape") setIsKeysOpen(false);
        return;
      }

      if (isFormFieldTarget(e.target)) return;

      if (matchesDomKey(e, bindings.general.mute)) {
        e.preventDefault();
        toggleMute();
        return;
      }

      const canToggleOverlay = !isIntroOpen && !victoryData;

      if (matchesDomKey(e, bindings.plongee.shop) && canToggleOverlay) {
        e.preventDefault();
        setIsPaused(false);
        setIsBestiaryOpen(false);
        setIsShopOpen((prev) => !prev);
        return;
      }

      if (matchesDomKey(e, bindings.plongee.bestiary) && canToggleOverlay) {
        e.preventDefault();
        setIsPaused(false);
        setIsShopOpen(false);
        setIsBestiaryOpen((prev) => !prev);
        return;
      }

      if (e.key === "Escape" || matchesDomKey(e, bindings.general.pause)) {
        e.preventDefault();
        handleEscapeOrPause();
      }
    };

    window.addEventListener("plongee-open-shop", handleOpenShop);
    window.addEventListener("plongee-inventory-updated", handleInventoryUpdate);
    window.addEventListener("plongee-hud-sync", handleInventoryUpdate);
    window.addEventListener("plongee-victory", handleVictory);
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("plongee-open-shop", handleOpenShop);
      window.removeEventListener("plongee-inventory-updated", handleInventoryUpdate);
      window.removeEventListener("plongee-hud-sync", handleInventoryUpdate);
      window.removeEventListener("plongee-victory", handleVictory);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [
    isIntroOpen,
    isShopOpen,
    isBestiaryOpen,
    isKeysOpen,
    victoryData,
    token,
    bindings,
    toggleMute,
    handleCloseIntro,
  ]);

  const damageLvl = stats.upgrades?.damageLevel || 1;
  const damageVal = stats.damage || 15;
  const speedLvl = stats.upgrades?.speedLevel || 1;
  const o2Lvl = stats.upgrades?.o2Level || 1;
  const hpLvl = stats.upgrades?.hpLevel || 1;
  const dashLvl = stats.upgrades?.dashLevel || 1;
  const dashCdMax = stats.dashCooldownMax || 10;

  const shopKeyLabel = formatKeyLabel(bindings.plongee.shop?.primary);
  const bestiaryKeyLabel = formatKeyLabel(bindings.plongee.bestiary?.primary);
  const moveSummary = getMoveSummary(bindings.general);
  const attackSummary = formatBindingPair(bindings.plongee.attack);
  const dashSummary = formatKeyLabel(bindings.plongee.dash?.primary);
  const interactSummary = formatKeyLabel(bindings.plongee.interact?.primary);

  return (
    <div
      ref={containerRef}
      data-render-tick={inventoryTick}
      className={`diving-page-wrapper w-full flex flex-col items-center justify-center relative ${
        isFullscreen ? "h-screen fixed inset-0 z-50 !p-0" : "flex-1 min-h-0"
      }`}
    >
      {isFullscreen && (
        <button
          type="button"
          onClick={toggleFullscreen}
          className="floating-fullscreen-btn diving-tool-btn"
          title="Quitter le plein écran"
          aria-label="Quitter le mode plein écran"
        >
          <span>✕ Quitter</span>
        </button>
      )}

      {/* Scène principale : Cadre 4:3 épuré + Panneau latéral pixel sobre */}
      <div className={`diving-stage ${isFullscreen ? "is-fullscreen" : ""}`}>
        <div className={`diving-shell ${isFullscreen ? "is-fullscreen" : ""}`}>
          {!isFullscreen && (
            <div className="diving-toolbar">
              <div className="diving-toolbar-group">
                <button
                  type="button"
                  onClick={() => setIsShopOpen(true)}
                  className="diving-tool-btn diving-tool-btn-accent"
                  title={`Ouvrir la Boutique (${shopKeyLabel})`}
                >
                  <span aria-hidden="true">🛒</span>
                  <span>Boutique</span>
                  {shopKeyLabel !== "—" && <kbd className="diving-kbd-pill">{shopKeyLabel}</kbd>}
                </button>

                <button
                  type="button"
                  onClick={() => setIsBestiaryOpen(true)}
                  className="diving-tool-btn"
                  title={`Ouvrir le Bestiaire (${bestiaryKeyLabel})`}
                >
                  <span aria-hidden="true">📖</span>
                  <span>Bestiaire</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsIntroOpen(true)}
                  className="diving-tool-btn"
                  title="Afficher le Guide & Règles"
                >
                  <span aria-hidden="true">?</span>
                  <span>Guide</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsPaused(true)}
                  className="diving-tool-btn"
                  title={resolvedIsMulti ? "Ouvrir le menu (sans pause en multijoueur)" : "Mettre en pause (P ou Échap)"}
                >
                  <span aria-hidden="true">{resolvedIsMulti ? "☰" : "⏸"}</span>
                  <span className="hidden sm:inline">{resolvedIsMulti ? "Menu" : "Pause"}</span>
                </button>
              </div>

              <div className="diving-toolbar-group">
                <DivingAudioControls onAfterToggle={refocusCanvas} />

                <button
                  type="button"
                  onClick={() => setIsKeysOpen(true)}
                  className="diving-icon-btn"
                  title="Configurer les touches (Mode sans souris inclus)"
                  aria-label="Configurer les touches"
                >
                  <span aria-hidden="true">⌨️</span>
                  <span className="hidden xl:inline">Touches</span>
                </button>

                <button
                  type="button"
                  onClick={toggleFullscreen}
                  className="diving-icon-btn"
                  title="Passer en plein écran"
                  aria-label="Basculer en mode plein écran"
                >
                  <span aria-hidden="true">⛶</span>
                </button>
              </div>
            </div>
          )}

          {/* Viewport 4:3 exact sans bande noire */}
          <div className="diving-viewport">
            <canvas
              key={canvasSessionKey}
              ref={canvasRef}
              tabIndex={0}
              aria-label={`Jeu de plongée sous-marine L'Odyssée. Déplacement : ${moveSummary}, Harpon : ${attackSummary}, Dash : ${dashSummary}, Interagir : ${interactSummary}.`}
              className="diving-canvas focus:outline-none"
            />
          </div>
        </div>

        {/* Panneau latéral droit sobre & pixel art (niveaux explicites + commandes) */}
        {!isFullscreen && (
          <aside className="diving-side-panel" aria-label="Équipement et commandes actives">
            <div className="diving-side-section">
              <div className="diving-side-title">Équipement</div>
              <div className="diving-side-grid">
                <div className="diving-stat-row" title={`Harpon — Niveau ${damageLvl} (${damageVal} dégâts)`}>
                  <span className="diving-stat-name">Harpon</span>
                  <span className="diving-stat-val">
                    Niv. {damageLvl}
                    <span className="diving-stat-sub"> ({damageVal})</span>
                  </span>
                </div>
                <div className="diving-stat-row" title={`Palmes — Niveau ${speedLvl}`}>
                  <span className="diving-stat-name">Palmes</span>
                  <span className="diving-stat-val">Niv. {speedLvl}</span>
                </div>
                <div className="diving-stat-row" title={`Bouteilles d'Air — Niveau ${o2Lvl}`}>
                  <span className="diving-stat-name">Air</span>
                  <span className="diving-stat-val">Niv. {o2Lvl}</span>
                </div>
                <div className="diving-stat-row" title={`Combinaison (PV) — Niveau ${hpLvl}`}>
                  <span className="diving-stat-name">PV</span>
                  <span className="diving-stat-val">Niv. {hpLvl}</span>
                </div>
                <div
                  className="diving-stat-row"
                  title={`Propulseur Hydro-Dash — Niveau ${dashLvl} (recharge ${dashCdMax.toFixed(1)}s)`}
                >
                  <span className="diving-stat-name">Dash</span>
                  <span className="diving-stat-val">
                    Niv. {dashLvl}
                    <span className="diving-stat-sub"> ({dashCdMax.toFixed(1)}s)</span>
                  </span>
                </div>
              </div>
            </div>

            <div className="diving-side-section">
              <div className="diving-side-title">Commandes</div>
              <div className="diving-side-grid">
                <div className="diving-cmd-row">
                  <span>Nager</span>
                  <kbd className="diving-kbd-pill">{moveSummary}</kbd>
                </div>
                <div className="diving-cmd-row">
                  <span>Harpon</span>
                  <kbd className="diving-kbd-pill">{attackSummary}</kbd>
                </div>
                <div className="diving-cmd-row">
                  <span>Dash</span>
                  <kbd className="diving-kbd-pill">{dashSummary}</kbd>
                </div>
                <div className="diving-cmd-row">
                  <span>Action</span>
                  <kbd className="diving-kbd-pill">{interactSummary}</kbd>
                </div>
                <div className="diving-cmd-row">
                  <span>Boutique</span>
                  <kbd className="diving-kbd-pill">{shopKeyLabel}</kbd>
                </div>
              </div>
            </div>
          </aside>
        )}
      </div>

      <DivingIntroModal isOpen={isIntroOpen} onClose={handleCloseIntro} />
      <DivingShopModal isOpen={isShopOpen} onClose={handleCloseShop} />
      <DivingBestiaryModal isOpen={isBestiaryOpen} onClose={handleCloseBestiary} />
      <DivingKeybindingsModal isOpen={isKeysOpen} onClose={handleCloseKeys} />
      <DivingPauseModal
        isOpen={isPaused}
        isMultiplayer={resolvedIsMulti}
        onResume={handleClosePause}
        onOpenShop={() => {
          setIsPaused(false);
          setIsShopOpen(true);
        }}
        onOpenBestiary={() => {
          setIsPaused(false);
          setIsBestiaryOpen(true);
        }}
        onOpenKeys={() => {
          setIsPaused(false);
          setIsKeysOpen(true);
        }}
        onOpenGuide={() => {
          setIsPaused(false);
          setIsIntroOpen(true);
        }}
        onRestartNewRun={handlePauseRestart}
        onReturnToMenu={handleReturnToMenu}
      />

      {victoryData && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-fade-in">
          <div className="pixel-gold-frame p-5 sm:p-7 max-w-xl w-full max-h-[92vh] overflow-y-auto text-center text-white space-y-5">
            <div className="flex justify-center" aria-hidden="true">
              <PixelTrophy width={84} height={84} />
            </div>

            <div className="space-y-1.5">
              <h2 className="text-xl sm:text-2xl font-bold text-yellow-300 pixel-font-title tracking-wider leading-tight">
                VICTOIRE ROYALE !
              </h2>
              {victoryData.isNewRecord && (
                <div className="inline-block px-3 py-1 rounded bg-emerald-950/90 border border-emerald-400 text-emerald-300 text-xs font-bold font-mono">
                  🏆 NOUVEAU RECORD PERSONNEL !
                </div>
              )}
              <p className="text-amber-100/90 text-xs sm:text-sm pixel-font leading-relaxed">
                Tu as terrassé le redoutable <b>Boss Requin</b> et conquis les abysses !
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2.5 py-1">
              <div className="pixel-card-gold p-3 flex flex-col items-center justify-center">
                <div className="text-[10px] sm:text-xs text-amber-200 pixel-font">Temps du Run</div>
                <div className="text-base sm:text-lg font-bold text-yellow-300 pixel-font mt-1">
                  ⏱️ {formatTime(victoryData.time)}
                </div>
              </div>
              <div className="pixel-card-gold p-3 flex flex-col items-center justify-center">
                <div className="text-[10px] sm:text-xs text-amber-200 pixel-font">Mon Record</div>
                <div className="text-base sm:text-lg font-bold text-emerald-300 pixel-font mt-1">
                  🏅 {formatSpeedrunTime(victoryData.bestTime)}
                </div>
              </div>
              <div className="pixel-card-amber p-3 flex flex-col items-center justify-center">
                <div className="text-[10px] sm:text-xs text-amber-200 pixel-font">Or récolté</div>
                <div className="text-base sm:text-lg font-bold text-amber-300 pixel-font mt-1">
                  🪙 {victoryData.coins ?? 0}
                </div>
              </div>
            </div>

            {victoryData.evilCoinsReward > 0 && (
              <div className="pixel-card-gold px-4 py-2 text-xs sm:text-sm font-bold text-amber-200 font-sans">
                💰 Récompense du compte : <span className="text-yellow-300">+{victoryData.evilCoinsReward} Coins EvilJV</span> ajoutés au portefeuille !
              </div>
            )}

            <div className="text-left font-sans">
              <Leaderboard
                gameId="plongee"
                title="Classement Mondial — L'Odyssée"
                compact
                refreshKey={leaderboardRefreshKey}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={handleStartNewRun}
                className="stone-plaque-btn btn-gold w-full justify-center py-3 text-xs sm:text-sm font-bold"
              >
                🔄 Nouvelle partie
              </button>
              <button
                type="button"
                onClick={handleReturnToMenu}
                className="stone-plaque-btn w-full justify-center py-3 text-xs sm:text-sm font-bold"
              >
                {multiCtx.fromSalon ? "🚪 Retour au salon" : "🏠 Retour au menu"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default DivingGame;
