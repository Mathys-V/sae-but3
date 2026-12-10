import { useCallback, useEffect, useState } from "react";
import {
  createDeck,
  playDealer,
  scoreHand,
  settleHand,
} from "../../casino/blackjackLogic.js";
import { createSeededRng, seededShuffle } from "../../../utils/seededRandom.js";
import { getBossMultiScaling } from "../bossMultiConfig.js";
import { playBossSfx } from "../bossAudio.js";
import BossSpriteAvatar from "./BossSpriteAvatar.jsx";

const BASE_TURN_SECONDS = 12;

const ROUND_QUOTES = [
  "Brisez mes Sceaux Statistiques pour ouvrir l'Audit ! Pas d'avancée sur défaite.",
  "Attention : les probabilités de BUT 1 ne pardonnent pas un dépassement > 21.",
  "Doublez l'attaque ou touchez un Blackjack pour briser 2 Sceaux d'un coup !",
];

function dealFreshHandState(worldSeed = null, handNumber = 1) {
  let shoe = createDeck();
  if (worldSeed) {
    shoe = seededShuffle(shoe, createSeededRng(Number(worldSeed) + handNumber * 97));
  }
  const playerCards = [shoe.shift(), shoe.shift()];
  const bossCards = [shoe.shift(), shoe.shift()];
  return { shoe, playerCards, bossCards };
}

function getModifierForNextHand(sealsBroken, handNumber) {
  if (sealsBroken < 2) return "none";
  return handNumber % 2 === 0 ? "fog" : "overclock";
}

function buildOutcomeEffect(outcome, doubled, bossMaxHp, modifier, requiredSeals) {
  const unitDamage = Math.round((bossMaxHp * 0.25) / Math.max(1, requiredSeals));
  const extraOverclock = modifier === "overclock" ? 1 : 0;

  if (outcome.result === "blackjack") {
    const seals = 2 + extraOverclock;
    return {
      seals,
      bossDmg: unitDamage * seals,
      playerDmg: 0,
      scoreGain: 420,
      won: true,
      banner: `⚡ BLACKJACK CRITIQUE ! ${seals} Sceaux Statistiques pulvérisés !`,
    };
  }
  if (outcome.result === "win") {
    const seals = (doubled ? 2 : 1) + extraOverclock;
    return {
      seals,
      bossDmg: unitDamage * seals,
      playerDmg: 0,
      scoreGain: doubled ? 360 : 250,
      won: true,
      banner: doubled
        ? `🔥 DOUBLE ATTAQUE RÉUSSIE ! ${seals} Sceaux brisés d'un coup !`
        : `✓ Main gagnante ! +${seals} Sceau brisé sur le bouclier !`,
    };
  }
  if (outcome.result === "push") {
    return {
      seals: 0,
      bossDmg: 0,
      playerDmg: 0,
      scoreGain: 90,
      won: true,
      banner: "⚖️ Égalité : aucun dégât, mais le Sceau reste intact. Nouvelle donne !",
    };
  }
  return {
    seals: 0,
    bossDmg: 0,
    playerDmg: doubled ? 24 : 16,
    scoreGain: 30,
    won: false,
    banner:
      outcome.result === "bust"
        ? "💥 Dépassement (>21) ! Sceau intact et Tampon AJOURNÉ dans les dents !"
        : "💥 Le Doyen remporte la main ! Sceau intact, vous encaissez l'attaque !",
  };
}

function PlayingCardTile({ card, hidden = false, fogHint = null }) {
  const isRed = card.suit === "♥" || card.suit === "♦";
  if (hidden) {
    return (
      <div className="w-14 h-16 bg-[#241e3c] border-2 border-[#d4a74a] flex flex-col items-center justify-center font-vcr text-amber-300 shadow-[0_2px_0_#0d0b16] text-center px-1">
        <span className="text-sm leading-none">?</span>
        {fogHint && (
          <span className="text-[9px] text-cyan-200 mt-1 leading-none">{fogHint}</span>
        )}
      </div>
    );
  }
  return (
    <div className="w-12 h-16 bg-[#fef9ec] border-2 border-[#1e293b] flex flex-col items-center justify-center shadow-[0_3px_0_#0b0f19]">
      <span className={`font-bold text-sm leading-none ${isRed ? "text-rose-600" : "text-slate-900"}`}>
        {card.rank}
      </span>
      <span className={`text-sm leading-none mt-1 ${isRed ? "text-rose-600" : "text-slate-900"}`}>
        {card.suit}
      </span>
    </div>
  );
}

function getFogLabel(card) {
  const val = scoreHand([card]).total;
  return val >= 7 ? "HAUTE >=7" : "BASSE <7";
}

function getBossScoreDisplay(phaseState, modifier, bossScoreInfo, bossVisibleScore, firstCard) {
  if (phaseState === "resolved") return String(bossScoreInfo.total);
  if (modifier === "fog") return `${getFogLabel(firstCard)} + ?`;
  return `${bossVisibleScore} + ?`;
}

/**
 * Phase 1A : Briser 4 Sceaux Statistiques au Blackjack face au Doyen 404 (100 % -> 75 % PV).
 */
export default function BossPhaseCasino({
  bossMaxHp,
  isMultiplayer = false,
  teammates = [],
  paused = false,
  socket = null,
  sessionId = null,
  worldSeed = null,
  playerCount = 1,
  onDamageBoss,
  onDamagePlayer,
  onAddScore,
  onPhaseComplete,
}) {
  const requiredSeals = getBossMultiScaling(isMultiplayer ? playerCount : 1).phase1RequiredSeals;

  const [handNumber, setHandNumber] = useState(1);
  const [sealsBroken, setSealsBroken] = useState(0);
  const [modifier, setModifier] = useState("none");
  const [handState, setHandState] = useState(() => dealFreshHandState(worldSeed, 1));
  const [phaseState, setPhaseState] = useState("acting"); // "acting" | "resolved"
  const [timeLeft, setTimeLeft] = useState(BASE_TURN_SECONDS);
  const [roundFeedback, setRoundFeedback] = useState(null);
  const [allySealsFeed, setAllySealsFeed] = useState("");

  const playerScoreInfo = scoreHand(handState.playerCards);
  const bossScoreInfo = scoreHand(handState.bossCards);
  const bossVisibleScore = scoreHand([handState.bossCards[0]]).total;

  useEffect(() => {
    if (!isMultiplayer || !socket) return undefined;
    const onAllyP1Result = (data) => {
      const sealsDelta = Number(data?.sealsDelta || 0);
      const bossDmg = Number(data?.bossDmg || 0);
      if (sealsDelta > 0) {
        setSealsBroken((prev) => Math.min(requiredSeals, prev + sealsDelta));
        setAllySealsFeed(`${data.pseudo || "Un allié"} a brisé +${sealsDelta} Sceau(x) !`);
        playBossSfx("correct", 0.55);
      }
      if (bossDmg > 0) {
        onDamageBoss(bossDmg);
      }
    };
    socket.on("boss_p1_result", onAllyP1Result);
    return () => {
      socket.off("boss_p1_result", onAllyP1Result);
    };
  }, [isMultiplayer, socket, requiredSeals, onDamageBoss]);

  const finalizeHand = useCallback(
    (playerCards, bossCards, shoe, doubled) => {
      if (phaseState !== "acting") return;
      const pTotal = scoreHand(playerCards).total;
      let finalBossCards = bossCards;
      let nextShoe = shoe;
      if (pTotal <= 21) {
        const dealerPlay = playDealer(bossCards, shoe);
        finalBossCards = dealerPlay.hand;
        nextShoe = dealerPlay.shoe;
      }

      const outcome = settleHand(playerCards, finalBossCards, 20);
      const effect = buildOutcomeEffect(outcome, doubled, bossMaxHp, modifier, requiredSeals);

      setHandState({ shoe: nextShoe, playerCards, bossCards: finalBossCards });
      setPhaseState("resolved");
      setRoundFeedback(effect);

      if (effect.seals > 0) {
        setSealsBroken((prev) => Math.min(requiredSeals, prev + effect.seals));
        if (isMultiplayer && socket) {
          socket.emit("boss_p1_result", {
            session_id: sessionId,
            sealsDelta: effect.seals,
            bossDmg: effect.bossDmg,
          });
        }
      }
      onAddScore(effect.scoreGain);
      if (effect.bossDmg > 0) onDamageBoss(effect.bossDmg);
      if (effect.playerDmg > 0) onDamagePlayer(effect.playerDmg);
      playBossSfx(effect.won ? "correct" : "hurt");
    },
    [
      bossMaxHp,
      isMultiplayer,
      modifier,
      onAddScore,
      onDamageBoss,
      onDamagePlayer,
      phaseState,
      requiredSeals,
      sessionId,
      socket,
    ],
  );

  useEffect(() => {
    if (paused || phaseState !== "acting") return undefined;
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
  }, [paused, phaseState, handNumber]);

  useEffect(() => {
    if (timeLeft === 0 && phaseState === "acting" && !paused) {
      const timer = window.setTimeout(() => {
        finalizeHand(handState.playerCards, handState.bossCards, handState.shoe, false);
      }, 0);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [finalizeHand, handState, paused, phaseState, timeLeft]);

  const handleHit = () => {
    if (phaseState !== "acting") return;
    playBossSfx("click");
    const nextShoe = [...handState.shoe];
    const drawn = nextShoe.shift();
    if (!drawn) return;
    const nextCards = [...handState.playerCards, drawn];
    const nextTotal = scoreHand(nextCards).total;
    if (nextTotal >= 21) {
      finalizeHand(nextCards, handState.bossCards, nextShoe, false);
      return;
    }
    setHandState({ ...handState, shoe: nextShoe, playerCards: nextCards });
  };

  const handleStand = () => {
    playBossSfx("click");
    finalizeHand(handState.playerCards, handState.bossCards, handState.shoe, false);
  };

  const handleDouble = () => {
    if (phaseState !== "acting" || handState.playerCards.length !== 2) return;
    playBossSfx("dash");
    const nextShoe = [...handState.shoe];
    const drawn = nextShoe.shift();
    const nextCards = drawn ? [...handState.playerCards, drawn] : handState.playerCards;
    finalizeHand(nextCards, handState.bossCards, nextShoe, true);
  };

  const handleNext = () => {
    playBossSfx("click");
    if (sealsBroken >= requiredSeals) {
      onPhaseComplete();
      return;
    }
    const nextHandNum = handNumber + 1;
    const nextModifier = getModifierForNextHand(sealsBroken, nextHandNum);
    setHandNumber(nextHandNum);
    setModifier(nextModifier);
    setHandState(dealFreshHandState(worldSeed, nextHandNum));
    setPhaseState("acting");
    setTimeLeft(nextModifier === "overclock" ? 9 : BASE_TURN_SECONDS);
    setRoundFeedback(null);
  };

  const isShaking = Boolean(roundFeedback && !roundFeedback.won);
  const canDouble = phaseState === "acting" && handState.playerCards.length === 2;
  const bossScoreDisplay = getBossScoreDisplay(
    phaseState,
    modifier,
    bossScoreInfo,
    bossVisibleScore,
    handState.bossCards[0],
  );

  return (
    <div className="pixel-rpg-panel p-4 space-y-3.5 w-full animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#b58c3c]/40 pb-2">
        <div>
          <span className="font-vcr text-xs text-emerald-300 uppercase tracking-wider">
            Épreuve B.U.T. 1 (R1.06 — Blackjack Probabiliste)
          </span>
          <h2 className="font-alagard text-2xl sm:text-3xl text-amber-200 leading-tight">
            Sceaux brisés : {sealsBroken} / {requiredSeals} (Donne #{handNumber})
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 px-2 py-1 bg-[#141a2b] border border-[#64748b]">
            {Array.from({ length: requiredSeals }, (_, idx) => (
              <span
                key={idx}
                className={`w-3 h-3 border ${
                  idx < sealsBroken
                    ? "bg-amber-400 border-amber-200"
                    : "bg-[#1f293d] border-slate-500"
                }`}
              />
            ))}
          </div>
          <span
            className={`font-vcr text-sm px-3 py-1 border-2 ${
              timeLeft <= 4 && phaseState === "acting"
                ? "bg-rose-950 border-rose-400 text-rose-200 animate-pulse"
                : "bg-[#1a2236] border-[#d4a74a] text-amber-200"
            }`}
          >
            ⏱️ {phaseState === "acting" ? `${timeLeft}s` : "RÉSOLU"}
          </span>
        </div>
      </div>

      {modifier !== "none" && (
        <div className="bg-[#251836] border-2 border-purple-400 px-3 py-2 font-vcr text-xs text-purple-100 text-center">
          {modifier === "fog"
            ? "🌫️ COUP BAS DU DOYEN : Carte Brouillée — sa carte visible n'indique que HAUTE ou BASSE !"
            : "🔥 SABOT BRÛLANT : 9s pour jouer, mais chaque victoire brise +1 Sceau supplémentaire !"}
        </div>
      )}

      <BossSpriteAvatar
        frameIndex={0}
        quote={roundFeedback ? roundFeedback.banner : ROUND_QUOTES[(handNumber - 1) % ROUND_QUOTES.length]}
        shaking={isShaking}
        compact
      />

      {isMultiplayer && teammates.length > 0 && (
        <div className="bg-[#151c2e] border border-[#475569] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs font-vcr">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-amber-300">Co-op Promo :</span>
            {teammates.map((m) => (
              <span key={m.id || m.pseudo} className="px-2 py-0.5 bg-[#222c46] text-slate-100 border border-[#64748b]">
                {m.pseudo} : {phaseState === "resolved" ? "✓ En jeu" : "🃏 Mise en cours"}
              </span>
            ))}
          </div>
          {allySealsFeed && <span className="text-emerald-300">{allySealsFeed}</span>}
        </div>
      )}

      {/* Tapis d'examen Blackjack */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-[#152528] border-2 border-[#b58c3c] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-vcr text-xs text-amber-200 font-bold">MAIN DU DOYEN 404</span>
            <span className="font-vcr text-sm text-emerald-300 font-bold">
              Score : {bossScoreDisplay}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {handState.bossCards.map((card, idx) => {
              const hideSecond = phaseState === "acting" && idx === 1;
              const hideFirstFog = phaseState === "acting" && idx === 0 && modifier === "fog";
              return (
                <PlayingCardTile
                  key={`${card.rank}${card.suit}-${idx}`}
                  card={card}
                  hidden={hideSecond || hideFirstFog}
                  fogHint={hideFirstFog ? getFogLabel(card) : null}
                />
              );
            })}
          </div>
        </div>

        <div className="bg-[#1a243b] border-2 border-[#d4a74a] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-vcr text-xs text-amber-200 font-bold">VOTRE MAIN</span>
            <span className="font-vcr text-sm text-amber-300 font-bold">
              Score : {playerScoreInfo.total}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {handState.playerCards.map((card, idx) => (
              <PlayingCardTile
                key={`${card.rank}${card.suit}-${idx}`}
                card={card}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Actions ou passage à la suite */}
      {phaseState === "acting" ? (
        <div className="flex flex-wrap justify-center gap-3 pt-1">
          <button
            type="button"
            onClick={handleHit}
            className="pixel-btn-rpg px-5 py-2.5 text-sm"
          >
            🃏 Tirer une carte
          </button>
          <button
            type="button"
            onClick={handleStand}
            className="pixel-btn-rpg-gold px-5 py-2.5 text-sm"
          >
            ✋ Rester ({playerScoreInfo.total})
          </button>
          <button
            type="button"
            disabled={!canDouble}
            onClick={handleDouble}
            className="pixel-btn-rpg-crimson px-5 py-2.5 text-sm disabled:opacity-45 disabled:cursor-not-allowed"
            title="Tire 1 seule carte et tente de briser 2 Sceaux d'un coup"
          >
            ⚡ Doubler l&apos;attaque (x2 Sceaux)
          </button>
        </div>
      ) : (
        <div className="text-center pt-1">
          <button
            type="button"
            onClick={handleNext}
            className="pixel-btn-rpg-gold px-8 py-3 text-sm"
          >
            {sealsBroken >= requiredSeals
              ? "⚔️ PASSER À L'ÉPREUVE SUIVANTE →"
              : `DONNE SUIVANTE (${sealsBroken}/${requiredSeals} Sceaux) →`}
          </button>
        </div>
      )}
    </div>
  );
}
