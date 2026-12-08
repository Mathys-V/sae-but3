import { useEffect, useState } from "react";
import { playBossSfx } from "../../boss/bossAudio.js";
import TutoDoyenPortrait from "./TutoDoyenPortrait.jsx";

function prefersReducedMotion() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Boîte de dialogue RPG du Doyen 404 affichée entre les phases jouables du tutoriel.
 * Monter avec key={stage} pour réinitialiser naturellement l'index entre deux dialogues.
 */
export default function DoyenDialogueOverlay({ dialogue, onComplete, onSkipPhase }) {
  const [lineIndex, setLineIndex] = useState(0);
  const [revealedChars, setRevealedChars] = useState(0);
  const reducedMotion = prefersReducedMotion();

  const lines = dialogue?.lines || [];
  const currentLine = lines[lineIndex] || "";
  const shownChars = reducedMotion ? currentLine.length : revealedChars;
  const isRevealed = shownChars >= currentLine.length;
  const isLastLine = lineIndex >= lines.length - 1;

  useEffect(() => {
    if (reducedMotion || shownChars >= currentLine.length) return undefined;
    const timer = window.setInterval(() => {
      setRevealedChars((c) => Math.min(currentLine.length, c + 3));
    }, 20);
    return () => window.clearInterval(timer);
  }, [reducedMotion, currentLine, shownChars]);

  const handleAdvance = () => {
    playBossSfx("click", 0.35);
    if (!isRevealed) {
      setRevealedChars(currentLine.length);
      return;
    }
    if (!isLastLine) {
      setLineIndex((i) => i + 1);
      setRevealedChars(0);
      return;
    }
    onComplete();
  };

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        handleAdvance();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  if (!dialogue) return null;

  const buttonLabel = isLastLine ? dialogue.ctaLabel : "Suite ▸";

  return (
    <div className="absolute inset-x-3 bottom-3 sm:inset-x-5 sm:bottom-4 z-30 pointer-events-auto">
      <div className="pixel-rpg-panel p-3.5 sm:p-4 bg-[#111728]/95 border-2 border-[#e2b857] shadow-[0_8px_24px_rgba(0,0,0,0.8)]">
        <div className="flex flex-col sm:flex-row items-center sm:items-start gap-3.5">
          <TutoDoyenPortrait frameIndex={dialogue.frameIndex} compact />

          <div className="flex-1 min-w-0 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#b58c3c]/40 pb-1.5">
              <span className="font-vcr text-xs text-amber-300 uppercase tracking-wider">
                🎓 Le Doyen 404 — {dialogue.badge}
              </span>
              <span className="font-vcr text-[11px] text-slate-300">
                Réplique {lineIndex + 1} / {lines.length}
              </span>
            </div>

            <p className="text-xs sm:text-sm text-slate-100 leading-relaxed font-sans min-h-[3.5rem]">
              {currentLine.slice(0, shownChars)}
            </p>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={onSkipPhase}
                className="text-[11px] font-vcr text-slate-300 hover:text-amber-200 underline cursor-pointer"
              >
                Passer le dialogue ⏭
              </button>

              <button
                type="button"
                onClick={handleAdvance}
                className="pixel-btn-rpg-gold text-xs sm:text-sm px-4 py-1.5"
              >
                {isRevealed ? buttonLabel : "Afficher tout ▸"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
