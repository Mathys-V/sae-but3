import { useCallback, useEffect, useState } from "react";
import { generateSessionQuestions } from "../../ihm/data/questionGenerator.js";
import { createSeededRng } from "../../../utils/seededRandom.js";
import { getBossMultiScaling } from "../bossMultiConfig.js";
import IhmViewportSimulator from "../../ihm/components/IhmViewportSimulator.jsx";
import IhmCardViewer from "../../ihm/components/IhmCardViewer.jsx";
import { playBossSfx } from "../bossAudio.js";
import BossSpriteAvatar from "./BossSpriteAvatar.jsx";
import BossAdwareOverlays from "./BossAdwareOverlays.jsx";
import { createAdwareStateForAudit, spawnHydraPopups } from "./bossAdwareState.js";

const DUEL_SECONDS = 15;
const MICRO_PIXEL_IDS = new Set(["H01", "H02", "H03", "H04", "H05"]);

function buildBossIhmQuestionDeck(worldSeed = null, salt = 777) {
  const rng = worldSeed ? createSeededRng(Number(worldSeed) + salt) : Math.random;
  const raw = generateSessionQuestions({ easyCount: 6, mediumCount: 8, hardCount: 8, rng });
  const readable = raw.filter((q) => !MICRO_PIXEL_IDS.has(q.sourceId));
  return readable.length >= 12 ? readable : raw;
}

function getDuelQuote(validatedCount, hasResult, isCorrect, isTimeout) {
  if (!hasResult) {
    if (validatedCount === 0) {
      return "Faites attention aux faux boutons de mes adwares : fermez uniquement la croix [✕] !";
    }
    if (validatedCount < 3) {
      return "Cookies forcés, coupure vidéo… voyez-vous encore l'erreur ergonomique ?";
    }
    return "TEMPÊTE MALWARE ACTIVÉE ! Gardez votre œil critique sous la pression !";
  }
  if (isCorrect) return "Aïe ! Vous avez nettoyé mon sabotage et percé le piège IHM !";
  if (isTimeout) return "Chrono écoulé dans mes pop-ups ! L'audit échoue… recommencez !";
  return "Piégé ! L'autre interface violait l'ergonomie… ce sceau reste verrouillé !";
}

function getTimerBadgeClass(timeLeft, hasAnswered) {
  if (timeLeft <= 4 && !hasAnswered) {
    return "bg-rose-950 border-rose-400 text-rose-200 animate-pulse";
  }
  return "bg-[#1a2236] border-[#d4a74a] text-amber-200";
}

/**
 * Phase 2 : 5 Audits IHM réussis requis sous attaques Adware du Doyen 404 (75 % -> 50 % PV).
 */
export default function BossPhaseIhm({
  bossMaxHp,
  isMultiplayer = false,
  teammates = [],
  paused = false,
  socket = null,
  sessionId = null,
  worldSeed = null,
  playerCount = 1,
  myId = "local",
  onDamageBoss,
  onDamagePlayer,
  onAddScore,
  onPhaseComplete,
}) {
  const scaling = getBossMultiScaling(isMultiplayer ? playerCount : 1);
  const requiredValidations = scaling.phase2RequiredValidations;
  const unitDamage = Math.round((bossMaxHp * 0.25) / Math.max(1, requiredValidations));

  const [questions, setQuestions] = useState(() => buildBossIhmQuestionDeck(worldSeed));
  const [qCursor, setQCursor] = useState(0);
  const [validatedCount, setValidatedCount] = useState(0);
  const [selectedOption, setSelectedOption] = useState(null);
  const [isTimeout, setIsTimeout] = useState(false);
  const [timeLeft, setTimeLeft] = useState(DUEL_SECONDS);

  const [adwareState, setAdwareState] = useState(() => createAdwareStateForAudit(0));
  const [trapWarning, setTrapWarning] = useState("");
  const [allyAuditFeed, setAllyAuditFeed] = useState("");

  const currentQ = questions[qCursor % questions.length];
  const hasAnswered = selectedOption !== null || isTimeout;
  const isCorrect = selectedOption !== null && selectedOption === currentQ.correctOption;

  // Synchro collective & Sabotage Adware croisé (1 seul pop-up reçu)
  useEffect(() => {
    if (!isMultiplayer || !socket) return undefined;

    const onAllyP2Result = (data) => {
      const delta = Number(data?.delta || 0);
      const bossDmg = Number(data?.bossDmg || 0);
      if (delta > 0) {
        setValidatedCount((v) => Math.min(requiredValidations, v + delta));
        setAllyAuditFeed(`${data.pseudo || "Un allié"} a validé un audit !`);
        playBossSfx("correct", 0.55);
      }
      if (bossDmg > 0) {
        onDamageBoss(bossDmg);
      }
    };

    const onAdwarePrank = (data) => {
      if (String(data?.targetId ?? "") !== String(myId)) return;
      playBossSfx("wrong", 0.65);
      setTrapWarning(`🦠 ${data.fromPseudo || "Un coéquipier"} a cliqué sur un adware et vous envoie 1 pop-up !`);
      setAdwareState((prev) => ({
        ...prev,
        popups: [...prev.popups, ...spawnHydraPopups(prev.popups.length).slice(0, 1)].slice(0, 7),
      }));
    };

    socket.on("boss_p2_result", onAllyP2Result);
    socket.on("boss_adware_prank", onAdwarePrank);
    return () => {
      socket.off("boss_p2_result", onAllyP2Result);
      socket.off("boss_adware_prank", onAdwarePrank);
    };
  }, [isMultiplayer, socket, myId, requiredValidations, onDamageBoss]);

  // En multi, l'intervalle d'apparition des pop-ups accélère avec le nombre de joueurs
  useEffect(() => {
    if (!isMultiplayer || paused || hasAnswered) return undefined;
    const timer = window.setInterval(() => {
      setAdwareState((prev) => {
        if (prev.popups.length >= 6) return prev;
        return {
          ...prev,
          popups: [...prev.popups, ...spawnHydraPopups(prev.popups.length).slice(0, 1)],
        };
      });
    }, scaling.phase2AdwareIntervalMs);
    return () => window.clearInterval(timer);
  }, [isMultiplayer, paused, hasAnswered, scaling.phase2AdwareIntervalMs]);

  const resolveTimeout = useCallback(() => {
    if (hasAnswered) return;
    setIsTimeout(true);
    onDamagePlayer(18);
    onAddScore(20);
    playBossSfx("hurt");
  }, [hasAnswered, onAddScore, onDamagePlayer]);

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
  }, [paused, hasAnswered, qCursor]);

  useEffect(() => {
    if (timeLeft === 0 && !hasAnswered && !paused) {
      const t = window.setTimeout(resolveTimeout, 0);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [hasAnswered, paused, resolveTimeout, timeLeft]);

  const handleClosePopup = (popupId) => {
    playBossSfx("click");
    setAdwareState((prev) => ({
      ...prev,
      popups: prev.popups.filter((p) => p.id !== popupId),
    }));
  };

  const handleTriggerTrap = () => {
    playBossSfx("wrong", 0.75);
    setTimeLeft((t) => Math.max(1, t - 2));
    setTrapWarning(
      isMultiplayer
        ? "🦠 PIÈGE ADWARE CLIQUÉ ! +2 pop-ups, -2s ET 1 pop-up envoyé à un coéquipier !"
        : "🦠 PIÈGE ADWARE CLIQUÉ ! +2 pop-ups parasites & -2s au chrono !",
    );
    setAdwareState((prev) => ({
      ...prev,
      popups: [...prev.popups, ...spawnHydraPopups(prev.popups.length)].slice(0, 7),
    }));
    if (isMultiplayer && socket) {
      socket.emit("boss_adware_prank", { session_id: sessionId });
    }
  };

  const handleSelect = (opt) => {
    if (hasAnswered || paused) return;
    setSelectedOption(opt);
    const right = opt === currentQ.correctOption;
    if (right) {
      onDamageBoss(unitDamage);
      onAddScore(320 + timeLeft * 12);
      setValidatedCount((v) => Math.min(requiredValidations, v + 1));
      if (isMultiplayer && socket) {
        socket.emit("boss_p2_result", {
          session_id: sessionId,
          delta: 1,
          bossDmg: unitDamage,
        });
      }
      playBossSfx("correct");
      return;
    }
    onDamagePlayer(18);
    onAddScore(30);
    playBossSfx("hurt");
  };

  const handleNext = () => {
    playBossSfx("click");
    if (validatedCount >= requiredValidations) {
      onPhaseComplete();
      return;
    }

    const nextCursor = qCursor + 1;
    if (nextCursor >= questions.length) {
      setQuestions(buildBossIhmQuestionDeck(worldSeed, 777 + nextCursor));
      setQCursor(0);
    } else {
      setQCursor(nextCursor);
    }

    setSelectedOption(null);
    setIsTimeout(false);
    setTimeLeft(validatedCount >= 4 ? 16 : 15);
    setTrapWarning("");
    setAdwareState(createAdwareStateForAudit(validatedCount));
  };

  const quote = getDuelQuote(validatedCount, hasAnswered, isCorrect, isTimeout);

  return (
    <div className="pixel-rpg-panel p-3.5 space-y-2.5 w-full animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#b58c3c]/40 pb-2">
        <div>
          <span className="font-vcr text-[11px] text-rose-300 uppercase tracking-wider">
            Épreuve B.U.T. 2 (R3.01 — Audit IHM sous Adware)
          </span>
          <h2 className="font-alagard text-xl sm:text-2xl text-amber-200 leading-tight">
            Validations : {validatedCount} / {requiredValidations} — {currentQ.title}
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 px-2 py-1 bg-[#141a2b] border border-[#64748b]">
            {Array.from({ length: requiredValidations }, (_, idx) => (
              <span
                key={idx}
                className={`w-3 h-3 border ${
                  idx < validatedCount
                    ? "bg-emerald-400 border-emerald-200"
                    : "bg-[#1f293d] border-slate-500"
                }`}
              />
            ))}
          </div>
          <span className={`font-vcr text-sm px-3 py-1 border-2 ${getTimerBadgeClass(timeLeft, hasAnswered)}`}>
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

      <div className="bg-[#161e31] border-2 border-[#d4a74a] px-3 py-1.5 text-xs text-amber-100">
        <span className="font-vcr text-amber-300 mr-2">🔍 CRITÈRE À VÉRIFIER :</span>
        <span>{currentQ.instruction}</span>
      </div>

      {isMultiplayer && teammates.length > 0 && (
        <div className="bg-[#151c2e] border border-[#475569] px-3 py-1 flex flex-wrap items-center justify-between gap-2 text-xs font-vcr">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-amber-300">Audit Co-op :</span>
            {teammates.map((m) => (
              <span key={m.id || m.pseudo} className="px-2 py-0.5 bg-[#222c46] text-slate-100 border border-[#64748b]">
                {m.pseudo} : {hasAnswered ? "✓ Audit envoyé" : "👁️ Inspecte"}
              </span>
            ))}
          </div>
          {allyAuditFeed && <span className="text-emerald-300">{allyAuditFeed}</span>}
        </div>
      )}

      {/* Zone maquettes avec adwares malveillants superposés directement sur les interfaces */}
      <div className="relative min-h-[290px]">
        {!hasAnswered && (
          <BossAdwareOverlays
            popups={adwareState.popups}
            cookieWall={adwareState.cookieWall}
            blackoutSide={adwareState.blackoutSide}
            trapWarning={trapWarning}
            onClosePopup={handleClosePopup}
            onTriggerTrap={handleTriggerTrap}
            onDismissCookieWall={() => {
              playBossSfx("click");
              setAdwareState((prev) => ({ ...prev, cookieWall: false }));
            }}
            onRestoreBlackout={() => {
              playBossSfx("click");
              setAdwareState((prev) => ({ ...prev, blackoutSide: null }));
            }}
          />
        )}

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
              {validatedCount >= requiredValidations
                ? "🌊 PASSER À L'ÉPREUVE SUIVANTE →"
                : `AUDIT SUIVANT (${validatedCount}/${requiredValidations}) →`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
