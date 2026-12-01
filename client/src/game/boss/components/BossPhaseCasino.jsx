import { useCallback, useEffect, useState } from "react";
import {
  createDeck,
  playDealer,
  scoreHand,
  settleHand,
} from "../../casino/blackjackLogic.js";
import { playBossSfx } from "../bossAudio.js";
import BossSpriteAvatar from "./BossSpriteAvatar.jsx";

const MAX_ROUNDS = 3;
const TURN_SECONDS = 12;

const ROUND_QUOTES = [
  "Voyons si vos mathématiques discrètes de BUT 1 tiennent face à mon sabot !",
  "Attention : les statistiques favorisent toujours l'administration… sauf si vous comptez juste.",
  "Dernière donne ! Montrez-moi votre maîtrise du risque avant l'Audit !",
];

function dealFreshHandState() {
  const shoe = createDeck();
  const playerCards = [shoe.shift(), shoe.shift()];
  const bossCards = [shoe.shift(), shoe.shift()];
  return { shoe, playerCards, bossCards };
}

function buildOutcomeEffect(outcome, doubled, bossMaxHp) {
  const baseUnit = Math.round(bossMaxHp * 0.085);
  if (outcome.result === "blackjack") {
    return {
      bossDmg: Math.round(bossMaxHp * 0.12),
      playerDmg: 0,
      scoreGain: 400,
      won: true,
      banner: "⚡ BLACKJACK CRITIQUE ! Le Doyen encaisse un coup massif !",
    };
  }
  if (outcome.result === "win") {
    return {
      bossDmg: doubled ? Math.round(bossMaxHp * 0.115) : baseUnit,
      playerDmg: 0,
      scoreGain: doubled ? 360 : 250,
      won: true,
      banner: doubled
        ? "🔥 DOUBLE ATTAQUE RÉUSSIE ! Rayon critique sur le bouclier !"
        : "✓ Main gagnante ! Vous fissurez le bouclier du Doyen !",
    };
  }
  if (outcome.result === "push") {
    return {
      bossDmg: Math.round(bossMaxHp * 0.07),
      playerDmg: 0,
      scoreGain: 120,
      won: true,
      banner: "⚖️ Égalité : votre défense tient et érafle le Doyen.",
    };
  }
  return {
    bossDmg: Math.round(bossMaxHp * 0.04),
    playerDmg: doubled ? 28 : 18,
    scoreGain: 40,
    won: false,
    banner:
      outcome.result === "bust"
        ? "💥 Dépassement (>21) ! Tampon AJOURNÉ dans les dents !"
        : "💥 La main du Doyen l'emporte ! Il frappe avec son tampon !",
  };
}

function PlayingCardTile({ card, hidden = false }) {
  const isRed = card.suit === "♥" || card.suit === "♦";
  if (hidden) {
    return (
      <div className="w-12 h-16 bg-[#241e3c] border-2 border-[#d4a74a] flex items-center justify-center font-vcr text-amber-300 shadow-[0_2px_0_#0d0b16]">
        ?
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

/**
 * Phase 1A : 3 manches éclairs de Blackjack truqué face au Doyen 404 (100 % -> 75 % PV).
 */
export default function BossPhaseCasino({
  bossMaxHp,
  isMultiplayer = false,
  teammates = [],
  paused = false,
  onDamageBoss,
  onDamagePlayer,
  onAddScore,
  onPhaseComplete,
}) {
  const [round, setRound] = useState(1);
  const [handState, setHandState] = useState(dealFreshHandState);
  const [phaseState, setPhaseState] = useState("acting"); // "acting" | "resolved"
  const [timeLeft, setTimeLeft] = useState(TURN_SECONDS);
  const [roundFeedback, setRoundFeedback] = useState(null);

  const playerScoreInfo = scoreHand(handState.playerCards);
  const bossScoreInfo = scoreHand(handState.bossCards);
  const bossVisibleScore = scoreHand([handState.bossCards[0]]).total;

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
      const effect = buildOutcomeEffect(outcome, doubled, bossMaxHp);

      setHandState({ shoe: nextShoe, playerCards, bossCards: finalBossCards });
      setPhaseState("resolved");
      setRoundFeedback(effect);

      onAddScore(effect.scoreGain);
      if (effect.bossDmg > 0) onDamageBoss(effect.bossDmg);
      if (effect.playerDmg > 0) onDamagePlayer(effect.playerDmg);
      playBossSfx(effect.won ? "correct" : "hurt");
    },
    [bossMaxHp, onAddScore, onDamageBoss, onDamagePlayer, phaseState],
  );

  // Compte à rebours par manche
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
  }, [paused, phaseState, round]);

  useEffect(() => {
    if (timeLeft === 0 && phaseState === "acting" && !paused) {
      // Temps écoulé : on valide automatiquement Rester pour cette main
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
    if (round >= MAX_ROUNDS) {
      onPhaseComplete();
      return;
    }
    setRound((r) => r + 1);
    setHandState(dealFreshHandState());
    setPhaseState("acting");
    setTimeLeft(TURN_SECONDS);
    setRoundFeedback(null);
  };

  const isShaking = Boolean(roundFeedback && !roundFeedback.won);
  const canDouble = phaseState === "acting" && handState.playerCards.length === 2;

  return (
    <div className="pixel-rpg-panel p-5 space-y-5 max-w-4xl mx-auto animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#b58c3c]/40 pb-3">
        <div>
          <span className="font-vcr text-xs text-emerald-300 uppercase tracking-wider">
            Épreuve B.U.T. 1 (R1.06 — Blackjack Express)
          </span>
          <h2 className="font-alagard text-2xl sm:text-3xl text-amber-200">
            Manche {round} / {MAX_ROUNDS} — Défiez le Sabot du Doyen
          </h2>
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

      <BossSpriteAvatar
        frameIndex={0}
        quote={roundFeedback ? roundFeedback.banner : ROUND_QUOTES[(round - 1) % ROUND_QUOTES.length]}
        shaking={isShaking}
      />

      {isMultiplayer && teammates.length > 0 && (
        <div className="bg-[#151c2e] border border-[#475569] px-3 py-2 flex flex-wrap items-center gap-2 text-xs font-vcr">
          <span className="text-amber-300">Co-op Promo :</span>
          {teammates.map((m) => (
            <span key={m.id || m.pseudo} className="px-2 py-0.5 bg-[#222c46] text-slate-100 border border-[#64748b]">
              {m.pseudo} : {phaseState === "resolved" ? "✓ Attaque combinée" : "🃏 En jeu"}
            </span>
          ))}
        </div>
      )}

      {/* Tapis d'examen Blackjack */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-[#152528] border-2 border-[#b58c3c] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-vcr text-xs text-amber-200 font-bold">MAIN DU DOYEN 404</span>
            <span className="font-vcr text-sm text-emerald-300 font-bold">
              Score : {phaseState === "resolved" ? bossScoreInfo.total : `${bossVisibleScore} + ?`}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {handState.bossCards.map((card, idx) => (
              <PlayingCardTile
                key={`${card.rank}${card.suit}-${idx}`}
                card={card}
                hidden={phaseState === "acting" && idx === 1}
              />
            ))}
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
            className="pixel-btn-rpg-gold px-6 py-2.5 text-sm"
          >
            🛑 Rester ({playerScoreInfo.total})
          </button>
          {canDouble && (
            <button
              type="button"
              onClick={handleDouble}
              className="pixel-btn-rpg-crimson px-5 py-2.5 text-sm"
              title="Tire 1 seule carte mais inflige des dégâts critiques en cas de victoire"
            >
              ⚡ Doubler l&apos;attaque
            </button>
          )}
        </div>
      ) : (
        <div className="text-center pt-1">
          <button
            type="button"
            onClick={handleNext}
            className="pixel-btn-rpg-gold px-8 py-2.5 text-sm"
          >
            {round >= MAX_ROUNDS
              ? "⚔️ PASSER À LA PHASE 2 (AUDIT IHM) →"
              : `MANCHE SUIVANTE (${round + 1}/${MAX_ROUNDS}) →`}
          </button>
        </div>
      )}
    </div>
  );
}
