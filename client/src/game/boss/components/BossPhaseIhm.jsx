import { useCallback, useEffect, useState } from "react";
import { generateSessionQuestions } from "../../ihm/data/questionGenerator.js";
import IhmViewportSimulator from "../../ihm/components/IhmViewportSimulator.jsx";
import IhmCardViewer from "../../ihm/components/IhmCardViewer.jsx";
import { playBossSfx } from "../bossAudio.js";
import BossSpriteAvatar from "./BossSpriteAvatar.jsx";

const DUEL_COUNT = 3;
const DUEL_SECONDS = 12;

const SABOTAGE_TYPES = ["popup", "dimmed", "both"];

function getDuelQuote(roundIdx, hasResult, isCorrect, isTimeout) {
  if (!hasResult) {
    if (roundIdx === 0) return "Voyons si vous repérez les pièges ergonomiques malgré mes pop-ups !";
    if (roundIdx === 1) return "Oups, j'ai baissé l'éclairage du projecteur… bonne chance pour lire !";
    return "Double sabotage activé ! Faites le bon choix avant la fin du chrono !";
  }
  if (isCorrect) return "Aïe ! Votre Œil Critique perce mon sabotage !";
  if (isTimeout) return "Trop lent ! L'ajournement vous frappe de plein fouet !";
  return "Piégé ! Cette interface viole les standards ergonomiques !";
}

/**
 * Phase 2 : 3 duels d'Audit IHM rapides sous sabotage actif du Doyen 404 (75 % -> 50 % PV).
 */
export default function BossPhaseIhm({
  bossMaxHp,
  isMultiplayer = false,
  teammates = [],
  paused = false,
  onDamageBoss,
  onDamagePlayer,
  onAddScore,
  onPhaseComplete,
}) {
  const [questions] = useState(() =>
    generateSessionQuestions({ easyCount: 1, mediumCount: 1, hardCount: 1 }),
  );
  const [roundIdx, setRoundIdx] = useState(0);
  const [selectedOption, setSelectedOption] = useState(null);
  const [isTimeout, setIsTimeout] = useState(false);
  const [timeLeft, setTimeLeft] = useState(DUEL_SECONDS);
  const [popupDismissed, setPopupDismissed] = useState(false);
  const [lightRestored, setLightRestored] = useState(false);

  const currentQ = questions[roundIdx] || questions[0];
  const sabotageMode = SABOTAGE_TYPES[roundIdx % SABOTAGE_TYPES.length];
  const showPopup =
    selectedOption === null &&
    !isTimeout &&
    !popupDismissed &&
    (sabotageMode === "popup" || sabotageMode === "both");
  const showDimmer =
    selectedOption === null &&
    !isTimeout &&
    !lightRestored &&
    (sabotageMode === "dimmed" || sabotageMode === "both");

  const hasAnswered = selectedOption !== null || isTimeout;
  const isCorrect = selectedOption !== null && selectedOption === currentQ.correctOption;

  const resolveTimeout = useCallback(() => {
    if (hasAnswered) return;
    setIsTimeout(true);
    onDamageBoss(Math.round(bossMaxHp * 0.04));
    onDamagePlayer(20);
    onAddScore(30);
    playBossSfx("hurt");
  }, [bossMaxHp, hasAnswered, onAddScore, onDamageBoss, onDamagePlayer]);

  useEffect(() => {
    if (paused || hasAnswered) return undefined;
    const id = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [paused, hasAnswered, roundIdx]);

  useEffect(() => {
    if (timeLeft === 0 && !hasAnswered && !paused) {
      const t = window.setTimeout(resolveTimeout, 0);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [hasAnswered, paused, resolveTimeout, timeLeft]);

  const handleSelect = (opt) => {
    if (hasAnswered || paused) return;
    setSelectedOption(opt);
    const right = opt === currentQ.correctOption;
    if (right) {
      onDamageBoss(Math.round(bossMaxHp * 0.09));
      onAddScore(300 + timeLeft * 10);
      playBossSfx("correct");
      return;
    }
    onDamageBoss(Math.round(bossMaxHp * 0.04));
    onDamagePlayer(20);
    onAddScore(40);
    playBossSfx("hurt");
  };

  const handleNext = () => {
    playBossSfx("click");
    if (roundIdx + 1 >= DUEL_COUNT) {
      onPhaseComplete();
      return;
    }
    setRoundIdx((i) => i + 1);
    setSelectedOption(null);
    setIsTimeout(false);
    setTimeLeft(DUEL_SECONDS);
    setPopupDismissed(false);
    setLightRestored(false);
  };

  const quote = getDuelQuote(roundIdx, hasAnswered, isCorrect, isTimeout);

  return (
    <div className="pixel-rpg-panel p-5 space-y-4 max-w-5xl mx-auto animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#b58c3c]/40 pb-3">
        <div>
          <span className="font-vcr text-xs text-rose-300 uppercase tracking-wider">
            Épreuve B.U.T. 2 (R3.01 — Audit Ergonomique Saboté)
          </span>
          <h2 className="font-alagard text-2xl sm:text-3xl text-amber-200">
            Duel {roundIdx + 1} / {DUEL_COUNT} : {currentQ.title}
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <span className="font-vcr text-xs px-2 py-1 bg-[#1e2740] border border-[#64748b] text-amber-200">
            {currentQ.viewportLabel || "Standard"}
          </span>
          <span
            className={`font-vcr text-sm px-3 py-1 border-2 ${
              timeLeft <= 4 && !hasAnswered
                ? "bg-rose-950 border-rose-400 text-rose-200 animate-pulse"
                : "bg-[#1a2236] border-[#d4a74a] text-amber-200"
            }`}
          >
            ⏱️ {hasAnswered ? "RÉSOLU" : `${timeLeft}s`}
          </span>
        </div>
      </div>

      <BossSpriteAvatar
        frameIndex={1}
        quote={quote}
        shaking={hasAnswered && !isCorrect}
        compact
      />

      {isMultiplayer && teammates.length > 0 && (
        <div className="bg-[#151c2e] border border-[#475569] px-3 py-1.5 flex flex-wrap items-center gap-2 text-xs font-vcr">
          <span className="text-amber-300">Audit Co-op :</span>
          {teammates.map((m) => (
            <span key={m.id || m.pseudo} className="px-2 py-0.5 bg-[#222c46] text-slate-100 border border-[#64748b]">
              {m.pseudo} : {hasAnswered ? "✓ Audit envoyé" : "👁️ Inspecte"}
            </span>
          ))}
        </div>
      )}

      {/* Zone maquettes avec sabotages actifs */}
      <div className="relative">
        {showPopup && (
          <div className="mb-3 p-3 bg-rose-950 border-2 border-rose-400 flex flex-wrap items-center justify-between gap-2 shadow-lg animate-pulse">
            <span className="font-vcr text-xs text-rose-100">
              ⚠️ SABOTAGE DU DOYEN : « Pop-up Rattrapage ! » Fermez cette fenêtre pour inspecter sereinement !
            </span>
            <button
              type="button"
              onClick={() => {
                playBossSfx("click");
                setPopupDismissed(true);
              }}
              className="pixel-btn-rpg-gold text-xs py-1 px-2.5"
            >
              ✕ Fermer le pop-up
            </button>
          </div>
        )}

        {showDimmer && (
          <div className="mb-3 p-3 bg-[#141928] border-2 border-amber-400 flex flex-wrap items-center justify-between gap-2">
            <span className="font-vcr text-xs text-amber-200">
              💡 SABOTAGE DU DOYEN : Projecteur atténué ! Rallumez pour voir les contrastes !
            </span>
            <button
              type="button"
              onClick={() => {
                playBossSfx("click");
                setLightRestored(true);
              }}
              className="pixel-btn-rpg-gold text-xs py-1 px-2.5"
            >
              💡 Rallumer le projecteur
            </button>
          </div>
        )}

        <div className={showDimmer ? "opacity-35 transition-opacity" : "transition-opacity"}>
          <IhmViewportSimulator targetViewport={currentQ.targetViewport || "mobile"}>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 w-full items-stretch">
              <IhmCardViewer
                variant={currentQ.variantA}
                targetViewport={currentQ.targetViewport || "mobile"}
                optionLabel="A"
                onSelect={handleSelect}
                isSelected={selectedOption === "A"}
                showResult={hasAnswered}
                isCorrect={currentQ.correctOption === "A"}
                showXRay={hasAnswered}
              />
              <IhmCardViewer
                variant={currentQ.variantB}
                targetViewport={currentQ.targetViewport || "mobile"}
                optionLabel="B"
                onSelect={handleSelect}
                isSelected={selectedOption === "B"}
                showResult={hasAnswered}
                isCorrect={currentQ.correctOption === "B"}
                showXRay={hasAnswered}
              />
            </div>
          </IhmViewportSimulator>
        </div>
      </div>

      {hasAnswered && (
        <div className="bg-[#172033] border-2 border-[#d4a74a] p-4 space-y-3">
          <p className="text-xs sm:text-sm text-slate-100 leading-relaxed">
            <strong className="text-amber-300">Explication :</strong> {currentQ.explanation}
          </p>
          <div className="text-right">
            <button
              type="button"
              onClick={handleNext}
              className="pixel-btn-rpg-gold px-6 py-2 text-sm"
            >
              {roundIdx + 1 >= DUEL_COUNT
                ? "🌊 PASSER À LA PHASE 3 (INONDATION) →"
                : `DUEL SUIVANT (${roundIdx + 2}/${DUEL_COUNT}) →`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
