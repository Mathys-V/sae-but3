import { useCallback, useEffect, useRef, useState } from "react";
import { initDivingGame } from "../game/plongee/core/init.js";
import DivingShopModal from "../components/DivingShopModal.jsx";
import DivingIntroModal from "../components/DivingIntroModal.jsx";
import DivingBestiaryModal from "../components/DivingBestiaryModal.jsx";
import DivingAudioControls from "../components/DivingAudioControls.jsx";
import DivingKeybindingsModal from "../components/DivingKeybindingsModal.jsx";
import DivingPauseModal from "../components/DivingPauseModal.jsx";
import { stats } from "../game/plongee/entities/stats.js";
import { recordGameSession } from "../services/api.js";
import { useAuthStore } from "../store/authStore.js";
import { useAudioSettingsStore } from "../store/audioSettingsStore.js";
import {
  formatBindingPair,
  formatKeyLabel,
  matchesDomKey,
  useKeybindingsStore,
} from "../store/keybindingsStore.js";
import { PixelTrophy } from "../components/DivingPixelDecor.jsx";

import "./DivingGame.css";

function formatTime(seconds) {
  if (typeof seconds !== "number" || Number.isNaN(seconds) || seconds < 0) {
    return "00:00";
  }
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = Math.floor(seconds % 60);
  return `${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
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
  const { token } = useAuthStore();
  const bindings = useKeybindingsStore((s) => s.bindings);
  const toggleMute = useAudioSettingsStore((s) => s.toggleMute);

  const sessionRecordedRef = useRef(false);
  const canvasRef = useRef(null);
  const containerRef = useRef(null);
  const [canvasSessionKey] = useState(() => Date.now());
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isShopOpen, setIsShopOpen] = useState(false);
  const [isBestiaryOpen, setIsBestiaryOpen] = useState(false);
  const [isKeysOpen, setIsKeysOpen] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [inventoryTick, setInventoryTick] = useState(0);
  const [isIntroOpen, setIsIntroOpen] = useState(() => {
    return !localStorage.getItem("plongee_intro_seen");
  });
  const [victoryData, setVictoryData] = useState(null);

  useEffect(() => {
    document.title = "EvilJV | L'Odyssée (R5.A.06)";
  }, []);

  const refocusCanvas = useCallback(() => {
    requestAnimationFrame(() => {
      canvasRef.current?.focus();
    });
  }, []);

  const handleCloseIntro = useCallback(() => {
    localStorage.setItem("plongee_intro_seen", "true");
    setIsIntroOpen(false);
    refocusCanvas();
  }, [refocusCanvas]);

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
    const shouldFreezeWorld = !isMultiplayer && hasAnyModalOpen;
    window.dispatchEvent(new CustomEvent("plongee-set-paused", { detail: shouldFreezeWorld }));
    if (!hasAnyModalOpen) {
      refocusCanvas();
    }
  }, [hasAnyModalOpen, isMultiplayer, refocusCanvas]);

  const optionsRef = useRef({
    socket,
    sessionId,
    initialPlayers: playerList,
    isMultiplayer,
    mock: enableMockTeammate,
  });

  useEffect(() => {
    optionsRef.current = {
      socket,
      sessionId,
      initialPlayers: playerList,
      isMultiplayer,
      mock: enableMockTeammate,
    };
  }, [socket, sessionId, playerList, isMultiplayer, enableMockTeammate]);

  useEffect(() => {
    let quitGame = null;
    try {
      quitGame = initDivingGame(canvasRef.current, optionsRef.current);
    } catch (err) {
      console.error("Erreur initialisation plongee :", err);
    }
    return () => {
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
      if (!sessionRecordedRef.current && (stats.gameTimer > 5 || stats.coins > 0)) {
        void recordGameSession(token, {
          game: "plongee",
          score: (stats.coins || 0) * 5,
          timeSeconds: Math.floor(stats.gameTimer || 10),
          completed: false,
          status: "abandoned",
        });
      }
    };
  }, [token]);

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
      const timeVal = Math.floor(e.detail?.time || stats.gameTimer || 60);
      const scoreVal = (stats.coins || 0) * 10 + 350;
      setVictoryData(e.detail || { time: timeVal });
      void recordGameSession(token, {
        game: "plongee",
        score: scoreVal,
        timeSeconds: timeVal,
        completed: true,
        status: "finished",
      });
    };

    const handleKeyDown = (e) => {
      // Ne pas intercepter les touches pendant la reconfiguration d'une touche
      if (isKeysOpen) {
        if (e.key === "Escape") setIsKeysOpen(false);
        return;
      }

      const tag = e.target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (matchesDomKey(e, bindings.general.mute)) {
        e.preventDefault();
        toggleMute();
        return;
      }

      if (matchesDomKey(e, bindings.plongee.shop) && !isIntroOpen && !victoryData) {
        e.preventDefault();
        setIsPaused(false);
        setIsBestiaryOpen(false);
        setIsShopOpen((prev) => !prev);
        return;
      }

      if (matchesDomKey(e, bindings.plongee.bestiary) && !isIntroOpen && !victoryData) {
        e.preventDefault();
        setIsPaused(false);
        setIsShopOpen(false);
        setIsBestiaryOpen((prev) => !prev);
        return;
      }

      if (e.key === "Escape" || matchesDomKey(e, bindings.general.pause)) {
        e.preventDefault();
        if (isIntroOpen) {
          handleCloseIntro();
        } else if (isShopOpen || isBestiaryOpen || victoryData) {
          setIsShopOpen(false);
          setIsBestiaryOpen(false);
          setVictoryData(null);
        } else {
          setIsPaused((prev) => !prev);
        }
      }
    };

    window.addEventListener("plongee-open-shop", handleOpenShop);
    window.addEventListener("plongee-inventory-updated", handleInventoryUpdate);
    window.addEventListener("plongee-victory", handleVictory);
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("plongee-open-shop", handleOpenShop);
      window.removeEventListener("plongee-inventory-updated", handleInventoryUpdate);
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
                  title={isMultiplayer ? "Ouvrir le menu (sans pause en multijoueur)" : "Mettre en pause (P ou Échap)"}
                >
                  <span aria-hidden="true">{isMultiplayer ? "☰" : "⏸"}</span>
                  <span className="hidden sm:inline">{isMultiplayer ? "Menu" : "Pause"}</span>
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
        isMultiplayer={isMultiplayer}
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
      />

      {victoryData && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-fade-in">
          <div className="pixel-gold-frame p-6 sm:p-8 max-w-lg w-full text-center text-white space-y-6">
            <div className="flex justify-center" aria-hidden="true">
              <PixelTrophy width={96} height={96} />
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-yellow-300 pixel-font-title tracking-wider leading-tight">
              VICTOIRE ROYALE !
            </h2>
            <p className="text-amber-100/90 text-xs sm:text-sm pixel-font leading-relaxed">
              Tu as terrassé le redoutable <b>Boss Requin</b> et conquis les abysses !
            </p>

            <div className="grid grid-cols-2 gap-3 py-3">
              <div className="pixel-card-gold p-3 flex flex-col items-center justify-center">
                <div className="text-[10px] sm:text-xs text-amber-200 pixel-font">Temps du Run</div>
                <div className="text-lg sm:text-xl font-bold text-yellow-300 pixel-font mt-1">
                  ⏱️ {formatTime(victoryData.time)}
                </div>
              </div>
              <div className="pixel-card-amber p-3 flex flex-col items-center justify-center">
                <div className="text-[10px] sm:text-xs text-amber-200 pixel-font">Trésor récolté</div>
                <div className="text-lg sm:text-xl font-bold text-amber-300 pixel-font mt-1">
                  🪙 {stats.coins || 0}
                </div>
              </div>
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="stone-plaque-btn btn-gold w-full justify-center py-3 text-xs sm:text-sm font-bold"
              >
                Recommencer 🔄
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default DivingGame;
