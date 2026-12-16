import { useEffect, useRef, useState } from "react";
import {
  createDeck,
  isNaturalBlackjack,
  playDealer,
  scoreHand,
  settleHand,
} from "../game/casino/blackjackLogic.js";
import { useEconomyStore } from "../game/casino/economyStore.js";
import { recordGameSession } from "../services/api.js";
import {
  pushProgressToServer,
  readAccountJson,
  writeAccountJson,
} from "../utils/accountStorage.js";
import {
  markGamePlayed,
  recordPersonalBest,
} from "../utils/personalRecords.js";

function readRoundStats() {
  const stored = readAccountJson("blackjackStats", null);
  if (!stored || typeof stored !== "object") {
    return { wins: 0, losses: 0, pushes: 0 };
  }
  return {
    wins: Math.max(0, Number(stored.wins) || 0),
    losses: Math.max(0, Number(stored.losses) || 0),
    pushes: Math.max(0, Number(stored.pushes) || 0),
  };
}

function getOutcomeKey(outcome) {
  if (outcome === "win" || outcome === "blackjack") return "wins";
  if (outcome === "push") return "pushes";
  return "losses";
}

function getBannerResult(outcome) {
  if (outcome === "win" || outcome === "blackjack") return "win";
  if (outcome === "push") return "draw";
  return "loss";
}

function getDealerMood(outcome) {
  if (
    outcome === "bust" ||
    outcome === "loss" ||
    outcome === "dealer-blackjack"
  ) {
    return "win";
  }
  if (outcome === "win" || outcome === "blackjack") return "lose";
  return "default";
}

function isValidWager(wager, bankroll) {
  return (
    Number.isInteger(wager) &&
    wager >= 2 &&
    wager % 2 === 0 &&
    wager <= bankroll
  );
}

export default function useBlackjackSinglePlayer({
  token,
  userId,
  isGuest,
  guestSessionId,
}) {
  const coins = useEconomyStore((state) => state.coins);
  const deductBet = useEconomyStore((state) => state.deductBet);
  const addWinnings = useEconomyStore((state) => state.addWinnings);
  const [wagerInput, setWagerInput] = useState("20");
  const [roundWager, setRoundWager] = useState(0);
  const [roundStats, setRoundStats] = useState(readRoundStats);
  const [shoe, setShoe] = useState([]);
  const [player, setPlayer] = useState([]);
  const [dealer, setDealer] = useState([]);
  const [phase, setPhase] = useState("ready");
  const [dealerMood, setDealerMood] = useState("default");
  const [roundBanner, setRoundBanner] = useState(null);
  const [message, setMessage] = useState(
    "Choisissez votre mise et distribuez.",
  );
  const dealerActionTimerRef = useRef(null);
  const roundBannerIdRef = useRef(0);
  const wager = Number(wagerInput);
  const playerScore = scoreHand(player);
  const dealerScore = scoreHand(dealer);
  const dealerVisibleScore = scoreHand(
    dealer.length > 0 ? [dealer[0]] : [],
  ).total;
  const canDouble =
    phase === "playing" &&
    player.length === 2 &&
    coins >= roundWager &&
    playerScore.total < 21;

  useEffect(() => {
    markGamePlayed("casino");
    const reload = () => {
      setRoundStats(readRoundStats());
    };
    reload();
    window.addEventListener("evil-account-progress-synced", reload);
    return () => {
      window.removeEventListener("evil-account-progress-synced", reload);
      window.clearTimeout(dealerActionTimerRef.current);
    };
  }, [userId, isGuest, guestSessionId]);

  function updateRoundStats(outcome) {
    const key = getOutcomeKey(outcome);
    const next = { ...roundStats, [key]: roundStats[key] + 1 };
    setRoundStats(next);
    writeAccountJson("blackjackStats", next);
    pushProgressToServer("blackjackStats", next);
  }

  function finishRound(playerHand, dealerHand, remainingShoe, handWager) {
    const outcome = settleHand(playerHand, dealerHand, handWager);
    const messages = {
      blackjack: `Blackjack ! Paiement 3:2 : +${handWager * 1.5} pièces.`,
      "dealer-blackjack": "Blackjack de la banque. Vous perdez la mise.",
      bust: "Plus de 21 : mise perdue.",
      win: `Gagné ! Vous recevez ${handWager * 2} pièces.`,
      push: "Égalité : votre mise est rendue.",
      loss: "La banque gagne. Mise perdue.",
    };
    setPlayer(playerHand);
    setDealer(dealerHand);
    setShoe(remainingShoe);
    setPhase("finished");
    roundBannerIdRef.current += 1;
    setRoundBanner({
      id: roundBannerIdRef.current,
      result: getBannerResult(outcome.result),
    });
    setDealerMood(getDealerMood(outcome.result));
    setMessage(messages[outcome.result]);
    updateRoundStats(outcome.result);

    const payout = Number(outcome.payout) || 0;
    const balanceBeforePayout = useEconomyStore.getState().coins;
    if (payout > 0) {
      addWinnings(payout);
    }

    const newBalance = Math.max(0, balanceBeforePayout + payout);
    if (outcome.result === "win" || outcome.result === "blackjack") {
      recordPersonalBest("casino", {
        score: newBalance,
        mode: "score_desc",
      });
      void recordGameSession(token, {
        game: "casino",
        score: newBalance,
        timeSeconds: 30,
        completed: true,
        status: "finished",
      });
    }
  }

  function deal() {
    if (phase === "playing" || !isValidWager(wager, coins)) return;
    const deck = createDeck();
    const playerHand = [deck[0], deck[2]];
    const dealerHand = [deck[1], deck[3]];
    const remaining = deck.slice(4);
    deductBet(wager);
    setDealerMood("default");
    setPlayer(playerHand);
    setDealer(dealerHand);
    setShoe(remaining);
    setRoundWager(wager);

    if (isNaturalBlackjack(playerHand) || isNaturalBlackjack(dealerHand)) {
      finishRound(playerHand, dealerHand, remaining, wager);
      return;
    }
    setPhase("playing");
    setMessage("À vous de jouer.");
  }

  function hit() {
    if (phase !== "playing" || shoe.length === 0) return;
    setDealerMood("drawing");
    dealerActionTimerRef.current = window.setTimeout(() => {
      const hand = [...player, shoe[0]];
      const remaining = shoe.slice(1);
      setPlayer(hand);
      setShoe(remaining);
      if (scoreHand(hand).total > 21) {
        finishRound(hand, dealer, remaining, roundWager);
      } else {
        setDealerMood("default");
      }
    }, 380);
  }

  function stand() {
    if (phase !== "playing") return;
    setDealerMood("drawing");
    dealerActionTimerRef.current = window.setTimeout(() => {
      const finalDealer = playDealer(dealer, shoe);
      finishRound(player, finalDealer.hand, finalDealer.shoe, roundWager);
    }, 520);
  }

  function doubleDown() {
    if (
      phase !== "playing" ||
      player.length !== 2 ||
      coins < roundWager ||
      playerScore.total >= 21 ||
      shoe.length === 0
    ) {
      return;
    }
    const hand = [...player, shoe[0]];
    const remaining = shoe.slice(1);
    const doubledWager = roundWager * 2;
    deductBet(roundWager);
    setRoundWager(doubledWager);
    setDealerMood("drawing");
    if (scoreHand(hand).total > 21) {
      dealerActionTimerRef.current = window.setTimeout(() => {
        finishRound(hand, dealer, remaining, doubledWager);
      }, 520);
      return;
    }
    dealerActionTimerRef.current = window.setTimeout(() => {
      const finalDealer = playDealer(dealer, remaining);
      finishRound(
        hand,
        finalDealer.hand,
        finalDealer.shoe,
        doubledWager,
      );
    }, 520);
  }

  return {
    bankroll: coins,
    wagerInput,
    setWagerInput,
    wager,
    roundWager,
    setRoundStats,
    player,
    dealer,
    phase,
    dealerMood,
    roundBanner,
    setRoundBanner,
    message,
    playerScore,
    dealerScore,
    dealerVisibleScore,
    canDouble,
    deal,
    hit,
    stand,
    doubleDown,
  };
}
