import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import KeybindingsEditor from "../components/KeybindingsEditor.jsx";
import { useBossMusic, playBossSfx } from "../game/boss/bossAudio.js";
import DoyenDialogueOverlay from "../game/tuto/components/DoyenDialogueOverlay.jsx";
import TutoDoyenPortrait from "../game/tuto/components/TutoDoyenPortrait.jsx";
import TutoMicroAuditOverlay from "../game/tuto/components/TutoMicroAuditOverlay.jsx";
import { initTutoArena } from "../game/tuto/initTutoArena.js";
import { claimTutorialWelcomeBonus } from "../game/tuto/tutoReward.js";
import {
  buildTutoDialogues,
  getNextTutoStage,
  getStageObjectiveMeta,
  isDialogueStage,
} from "../game/tuto/tutoStages.js";
import { recordGameSession } from "../services/api.js";
import { useAudioSettingsStore } from "../store/audioSettingsStore.js";
import { useAuthStore } from "../store/authStore.js";
import { confirmDialog, getAccountPersistenceNote } from "../store/dialogStore.js";
import { formatBindingPair, useKeybindingsStore } from "../store/keybindingsStore.js";
import { markGamePlayed, recordPersonalBest } from "../utils/personalRecords.js";

const CHECKLIST_ITEMS = [
  { id: "move", label: "1. Bouger & Sauter", activeStages: ["dialogue_intro", "phase_move"], minStep: 2 },
  { id: "combat", label: "2. Neutraliser les bugs (Tir)", activeStages: ["dialogue_combat", "phase_combat"], minStep: 3 },
  { id: "audit", label: "3. Œil Critique (UX)", activeStages: ["dialogue_audit", "phase_audit"], minStep: 4 },
  { id: "portal", label: "4. Franchir le Portail Doré", activeStages: ["dialogue_outro", "phase_portal"], minStep: 5 },
];

function TutoKeysModal({ onClose }) {
  return (
    <dialog
      open
      aria-modal="true"
      aria-labelledby="tuto-keys-title"
      className="fixed inset-0 z-50 m-0 h-full w-full max-h-none max-w-none bg-black/80 flex items-center justify-center p-4 border-0 text-inherit"
    >
      <div className="pixel-rpg-panel w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3 border-b border-[#b58c3c]/50">
          <h2 id="tuto-keys-title" className="font-alagard text-2xl text-amber-200">
            ⌨️ Configuration des touches
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="pixel-btn-rpg text-xs"
          >
            ✕ Fermer
          </button>
        </div>
        <div className="p-4 overflow-y-auto">
          <KeybindingsEditor />
        </div>
      </div>
    </dialog>
  );
}

function TutoCompletedOverlay({ bonusResult, onReplay, onGoGames, onGoHome }) {
  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#090d18]/85 p-4">
      <div className="pixel-rpg-panel max-w-md w-full p-5 space-y-4 border-2 border-[#e2b857] text-center">
        <div className="flex justify-center">
          <TutoDoyenPortrait frameIndex={3} />
        </div>
        <div className="space-y-1.5">
          <h2 className="font-alagard text-2xl sm:text-3xl text-amber-200">
            Rentrée Validée !
          </h2>
          <p className="text-xs sm:text-sm text-slate-200 font-sans leading-relaxed">
            Vous maîtrisez désormais les contrôles et les réflexes d&apos;Evil MesCoursJV. Les 3 mini-jeux du cursus vous attendent !
          </p>
        </div>

        {bonusResult?.granted ? (
          <div className="bg-emerald-950/85 border border-emerald-400 p-2.5 text-xs text-emerald-100 font-vcr">
            🪙 Bourse de bienvenue : +{bonusResult.amount} EvilCoins crédités !
          </div>
        ) : (
          <div className="bg-[#161e34] border border-[#9e7b36]/75 p-2 text-xs text-amber-200 font-vcr">
            ✓ Entraînement terminé (100 pts)
          </div>
        )}

        <div className="flex flex-col gap-2 pt-1">
          <button
            type="button"
            onClick={onGoGames}
            className="pixel-btn-rpg-gold w-full justify-center text-sm py-2"
          >
            🎮 Découvrir Mes jeux
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onReplay}
              className="pixel-btn-rpg justify-center text-xs py-1.5"
            >
              🔄 Rejouer
            </button>
            <button
              type="button"
              onClick={onGoHome}
              className="pixel-btn-rpg justify-center text-xs py-1.5"
            >
              🏰 Accueil
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function getStepMarker(item, currentStage, currentStepNumber) {
  if (currentStage === "completed" || currentStepNumber >= item.minStep) {
    return "✓";
  }
  if (item.activeStages.includes(currentStage)) {
    return "▶";
  }
  return "○";
}

function getStepTextClass(marker) {
  if (marker === "✓") return "text-emerald-300";
  if (marker === "▶") return "text-amber-200 font-bold";
  return "text-slate-400";
}

function TutoSideHud({
  stage,
  progress,
  bindings,
  musicEnabled,
  muted,
  onToggleMusic,
  onToggleMute,
  onOpenKeys,
  onSkipToPortal,
  onQuit,
}) {
  const meta = getStageObjectiveMeta(stage, progress);
  const moveLabel = `${formatBindingPair(bindings?.general?.moveLeft)} / ${formatBindingPair(bindings?.general?.moveRight)}`;
  const jumpLabel = formatBindingPair(bindings?.boss?.jump);
  const shootLabel = formatBindingPair(bindings?.boss?.shoot);

  return (
    <aside className="boss-arena-side-hud pixel-rpg-panel p-2.5 text-xs">
      <div className="space-y-2.5">
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onQuit}
            className="pixel-btn-rpg-crimson !px-2 !py-1 text-[11px] justify-center"
          >
            ← Quitter
          </button>
          <button
            type="button"
            onClick={onOpenKeys}
            className="pixel-btn-rpg !px-2 !py-1 text-[11px] justify-center"
          >
            ⌨️ Touches
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onToggleMusic}
            className={`pixel-btn-rpg !px-2 !py-1 text-[11px] justify-center ${musicEnabled ? "" : "opacity-60"}`}
            title={musicEnabled ? "Couper la musique" : "Activer la musique"}
          >
            {musicEnabled ? "🎵 Musique" : "🎵 Coupée"}
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            className={`pixel-btn-rpg !px-2 !py-1 text-[11px] justify-center ${muted ? "opacity-60" : ""}`}
            title={muted ? "Réactiver le son" : "Tout couper"}
          >
            {muted ? "🔇 Muet" : "🔊 Son"}
          </button>
        </div>

        <div className="bg-[#121829] border border-[#b58c3c]/80 p-2 space-y-1">
          <div className="flex items-center justify-between gap-1 font-vcr text-[10px] text-amber-300">
            <span>SALLE D&apos;INTÉGRATION</span>
            <span>{meta.stepNumber}/{meta.totalSteps}</span>
          </div>
          <p className="font-alagard text-base text-amber-100 leading-tight">
            {meta.title}
          </p>
          <p className="text-[11px] text-slate-200 leading-snug font-sans">
            {meta.hint}
          </p>
          <div className="pt-1 font-vcr text-[10px] text-emerald-300 border-t border-slate-700/80">
            {meta.progressLabel}
          </div>
        </div>

        <div className="bg-[#121829] border border-[#475569]/80 p-2 space-y-1">
          <p className="font-vcr text-[10px] text-amber-200 uppercase">Parcours</p>
          <ul className="space-y-1">
            {CHECKLIST_ITEMS.map((item) => {
              const marker = getStepMarker(item, stage, meta.stepNumber);
              return (
                <li key={item.id} className={`text-[11px] ${getStepTextClass(marker)} font-sans`}>
                  {marker} {item.label}
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      <div className="space-y-2 pt-2 border-t border-[#b58c3c]/40">
        <div className="bg-[#121829] border border-[#475569]/80 p-2 space-y-0.5 text-[10px] font-vcr text-slate-200">
          <div>Bouger : <span className="text-amber-300">{moveLabel}</span></div>
          <div>Sauter : <span className="text-amber-300">{jumpLabel}</span></div>
          <div>Tirer : <span className="text-amber-300">{shootLabel}</span></div>
        </div>

        {stage !== "phase_portal" && stage !== "completed" && (
          <button
            type="button"
            onClick={onSkipToPortal}
            className="w-full text-center text-[10px] font-vcr text-slate-300 hover:text-amber-200 underline cursor-pointer"
          >
            Aller directement au portail →
          </button>
        )}
      </div>
    </aside>
  );
}

function MiniGameTuto() {
  const navigate = useNavigate();
  const stageHostRef = useRef(null);
  const canvasRef = useRef(null);
  const startTimeRef = useRef(null);
  const completedRef = useRef(false);
  const { token, isGuest } = useAuthStore();
  const bindings = useKeybindingsStore((s) => s.bindings);
  const { musicEnabled, muted, toggleMusic, toggleMute } = useAudioSettingsStore();

  const [runKey, setRunKey] = useState(0);
  const [stage, setStage] = useState("dialogue_intro");
  const [progress, setProgress] = useState({});
  const [isKeysOpen, setIsKeysOpen] = useState(false);
  const [bonusResult, setBonusResult] = useState(null);

  useBossMusic("phases12", stage !== "completed");

  const dialogues = useMemo(() => buildTutoDialogues(bindings), [bindings]);
  const activeDialogue = isDialogueStage(stage) ? dialogues[stage] : null;

  const finalizeTutorial = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    const start = startTimeRef.current || Date.now();
    const elapsed = Math.max(1, Math.floor((Date.now() - start) / 1000));
    const reward = claimTutorialWelcomeBonus();
    setBonusResult(reward);
    recordPersonalBest("tutoriel", {
      score: 100,
      timeSeconds: elapsed,
      mode: "score_desc",
    });
    void recordGameSession(token, {
      game: "tutoriel",
      score: 100,
      timeSeconds: elapsed,
      completed: true,
      status: "finished",
    });
    setStage("completed");
  }, [token]);

  const advanceFromStage = useCallback(
    (fromStage) => {
      const next = getNextTutoStage(fromStage);
      if (next === "completed") {
        finalizeTutorial();
        return;
      }
      setProgress({});
      setStage(next);
    },
    [finalizeTutorial],
  );

  useEffect(() => {
    window.dispatchEvent(new CustomEvent("tuto-set-stage", { detail: stage }));
    if (!isDialogueStage(stage) && stage !== "phase_audit" && stage !== "completed") {
      canvasRef.current?.focus({ preventScroll: true });
    }
  }, [stage]);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent("tuto-set-paused", { detail: isKeysOpen }));
  }, [isKeysOpen]);

  useEffect(() => {
    document.title = "EvilJV | Tutoriel — Salle d'Intégration";
    markGamePlayed("tutoriel");
    startTimeRef.current = Date.now();
    completedRef.current = false;

    const host = stageHostRef.current;
    if (!host) return undefined;

    host.innerHTML = "";
    const canvas = document.createElement("canvas");
    canvas.tabIndex = 0;
    canvas.className = "boss-arena-canvas";
    canvasRef.current = canvas;
    host.appendChild(canvas);

    const cleanup = initTutoArena(canvas, {
      onProgressUpdate: (nextProg) => setProgress(nextProg),
      onPhaseComplete: (finishedPhase) => advanceFromStage(finishedPhase),
    });

    return () => {
      cleanup?.();
      canvas.remove();
      canvasRef.current = null;
      if (!completedRef.current) {
        const start = startTimeRef.current || Date.now();
        const elapsed = Math.max(1, Math.floor((Date.now() - start) / 1000));
        void recordGameSession(token, {
          game: "tutoriel",
          score: 25,
          timeSeconds: elapsed,
          completed: false,
          status: "abandoned",
        });
      }
    };
  }, [token, runKey, advanceFromStage]);

  const handleReplay = () => {
    setBonusResult(null);
    setProgress({});
    setStage("dialogue_intro");
    setRunKey((k) => k + 1);
  };

  const handleQuit = async () => {
    if (completedRef.current) {
      navigate("/evil");
      return;
    }
    const confirmed = await confirmDialog({
      title: "Quitter le tutoriel ?",
      message: "Souhaitez-vous retourner à l'accueil d'EvilJV ?",
      consequences: [getAccountPersistenceNote(isGuest)],
      confirmLabel: "Quitter",
      cancelLabel: "Continuer le tuto",
      danger: false,
    });
    if (confirmed) {
      navigate("/evil");
    }
  };

  return (
    <main className="w-full py-1">
      <div className="boss-arena-stage-row">
        <div className="boss-arena-shell">
          <div ref={stageHostRef} className="w-full h-full" />

          {activeDialogue && (
            <DoyenDialogueOverlay
              key={stage}
              dialogue={activeDialogue}
              onComplete={() => advanceFromStage(stage)}
              onSkipPhase={() => advanceFromStage(stage)}
            />
          )}

          {stage === "phase_audit" && (
            <TutoMicroAuditOverlay onValidated={() => advanceFromStage("phase_audit")} />
          )}

          {stage === "completed" && (
            <TutoCompletedOverlay
              bonusResult={bonusResult}
              onReplay={handleReplay}
              onGoGames={() => navigate("/evil/jeux")}
              onGoHome={() => navigate("/evil")}
            />
          )}
        </div>

        <TutoSideHud
          stage={stage}
          progress={progress}
          bindings={bindings}
          musicEnabled={musicEnabled}
          muted={muted}
          onToggleMusic={toggleMusic}
          onToggleMute={toggleMute}
          onOpenKeys={() => {
            playBossSfx("click", 0.35);
            setIsKeysOpen(true);
          }}
          onSkipToPortal={() => {
            playBossSfx("click", 0.35);
            setProgress({});
            setStage("phase_portal");
          }}
          onQuit={handleQuit}
        />
      </div>

      {isKeysOpen && <TutoKeysModal onClose={() => setIsKeysOpen(false)} />}
    </main>
  );
}

export default MiniGameTuto;
