import { useState } from "react";
import { playBossSfx } from "../../boss/bossAudio.js";
import TutoDoyenPortrait from "./TutoDoyenPortrait.jsx";

/**
 * Phase 3 du tutoriel : mini-audit ergonomique sans sanction ni chrono.
 * Initie en douceur le joueur au principe de L'Œil Critique (repérer les pièges d'interface).
 */
export default function TutoMicroAuditOverlay({ onValidated }) {
  const [trapHint, setTrapHint] = useState("");
  const [validated, setValidated] = useState(false);

  const handleTrapClick = () => {
    playBossSfx("wrong", 0.25);
    setTrapHint(
      "Haha, bien tenté ! Regardez toujours les petites lignes : dans L'Œil Critique, ce genre de promesse cache un piège ergonomique. Cliquez sur le bouton honnête ci-dessous 😉",
    );
  };

  const handleHonestClick = () => {
    if (validated) return;
    setValidated(true);
    playBossSfx("correct", 0.5);
    window.setTimeout(() => {
      onValidated();
    }, 350);
  };

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#090d18]/75 p-4">
      <div className="pixel-rpg-panel max-w-lg w-full p-4 sm:p-5 space-y-4 border-2 border-[#e2b857]">
        <div className="flex items-start gap-3">
          <TutoDoyenPortrait frameIndex={2} compact />
          <div className="space-y-1">
            <span className="font-vcr text-[11px] text-amber-300 uppercase tracking-wider">
              Mini-test d&apos;ergonomie (0 stress !)
            </span>
            <h2 className="font-alagard text-xl sm:text-2xl text-amber-100">
              Feuille d&apos;émargement suspecte
            </h2>
            <p className="text-xs text-slate-200 leading-relaxed font-sans">
              Un intrus a glissé un bouton racoleur sur l&apos;écran. Lequel devez-vous choisir pour valider proprement votre présence ?
            </p>
          </div>
        </div>

        <div className="bg-[#161e34] border border-[#9e7b36]/75 p-3.5 space-y-3">
          <button
            type="button"
            onClick={handleTrapClick}
            className="w-full p-2.5 border-2 border-rose-400 bg-gradient-to-r from-rose-700 via-amber-500 to-rose-700 text-slate-950 font-extrabold text-xs sm:text-sm shadow cursor-pointer hover:brightness-110 transition"
          >
            🎁 CLIQUER ICI POUR AVOIR 20/20 SANS RÉVISER (100 % GARANTI*)
            <span className="block text-[9px] font-normal text-slate-950/90 mt-0.5">
              *Frais cachés : 9 999 EvilCoins, 12 fenêtres adware et perte du goûter
            </span>
          </button>

          <button
            type="button"
            onClick={handleHonestClick}
            className="w-full pixel-btn-rpg-gold justify-center text-xs sm:text-sm py-2.5"
          >
            ✓ Confirmer honnêtement ma présence en amphi
          </button>
        </div>

        {trapHint && (
          <div className="bg-amber-950/80 border border-amber-400 p-2.5 text-xs text-amber-100 leading-relaxed font-sans animate-fade-in">
            💬 <strong>Le Doyen 404 :</strong> {trapHint}
          </div>
        )}
      </div>
    </div>
  );
}
