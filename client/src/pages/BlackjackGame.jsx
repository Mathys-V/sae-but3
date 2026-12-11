import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  createDeck,
  isNaturalBlackjack,
  playDealer,
  scoreHand,
  settleHand,
  STARTING_BANKROLL,
} from "../game/casino/blackjackLogic.js";
import { recordGameSession } from "../services/api.js";
import { useAuthStore } from "../store/authStore.js";
import {
  pushProgressToServer,
  readAccountJson,
  writeAccountJson,
} from "../utils/accountStorage.js";
import {
  markGamePlayed,
  recordPersonalBest,
} from "../utils/personalRecords.js";
import { useSyncedAudioElement } from "../utils/siteAudio.js";
import "./BlackjackGame.css";

function readBankroll() {
  const stored = readAccountJson("blackjack", null);
  if (
    stored &&
    Number.isFinite(Number(stored.bankroll)) &&
    Number(stored.bankroll) >= 0
  ) {
    return Number(stored.bankroll);
  }
  return STARTING_BANKROLL;
}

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

function Card({ card, hidden = false }) {
  const isRed = card.suit === "♥" || card.suit === "♦";
  return (
    <span
      className={`blackjack-card${isRed ? " is-red" : ""}${hidden ? " is-hidden" : ""}`}
      aria-label={hidden ? "Carte cachée" : `${card.rank} ${card.suit}`}
    >
      {hidden ? (
        <span aria-hidden="true">★</span>
      ) : (
        <>
          <b>{card.rank}</b>
          <small>{card.suit}</small>
        </>
      )}
    </span>
  );
}

export default function BlackjackGame() {
  const { token, userId, isGuest, guestSessionId } = useAuthStore();
  const [bankroll, setBankroll] = useState(readBankroll);
  const [wagerInput, setWagerInput] = useState("20");
  const wager = Number(wagerInput);
  const [roundWager, setRoundWager] = useState(0);
  const [roundStats, setRoundStats] = useState(readRoundStats);
  const [shoe, setShoe] = useState([]);
  const [player, setPlayer] = useState([]);
  const [dealer, setDealer] = useState([]);
  const [phase, setPhase] = useState("ready");
  const [dealerMood, setDealerMood] = useState("default");
  const [roundBanner, setRoundBanner] = useState(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [message, setMessage] = useState(
    "Choisissez votre mise et distribuez.",
  );
  const audioRef = useRef(null);
  const dealerActionTimerRef = useRef(null);
  const roundBannerIdRef = useRef(0);
  const rulesDialogRef = useRef(null);
  useSyncedAudioElement(audioRef, 0.35);

  useEffect(() => {
    markGamePlayed("casino");
    const reload = () => {
      const next = readBankroll();
      setBankroll(next);
      setRoundStats(readRoundStats());
    };
    reload();
    window.addEventListener("evil-account-progress-synced", reload);
    return () => {
      window.removeEventListener("evil-account-progress-synced", reload);
      window.clearTimeout(dealerActionTimerRef.current);
    };
  }, [userId, isGuest, guestSessionId]);

  useEffect(() => {
    const dialog = rulesDialogRef.current;
    if (!dialog) return;
    if (rulesOpen && !dialog.open) {
      dialog.showModal();
    } else if (!rulesOpen && dialog.open) {
      dialog.close();
    }
  }, [rulesOpen]);

  function updateRoundStats(outcome) {
    const key =
      outcome === "win" || outcome === "blackjack"
        ? "wins"
        : outcome === "push"
          ? "pushes"
          : "losses";
    const next = { ...roundStats, [key]: roundStats[key] + 1 };
    setRoundStats(next);
    writeAccountJson("blackjackStats", next);
    pushProgressToServer("blackjackStats", next);
  }

  function updateBankroll(amount) {
    setBankroll(amount);
    const payload = { bankroll: amount };
    writeAccountJson("blackjack", payload);
    pushProgressToServer("blackjack", payload);
    recordPersonalBest("blackjack", {
      score: amount,
      mode: "score_desc",
    });
  }

  function finishRound(
    playerHand,
    dealerHand,
    remainingShoe,
    handWager,
    balanceBeforePayout = bankroll,
  ) {
    const outcome = settleHand(playerHand, dealerHand, handWager);
    const bannerResult =
      outcome.result === "win" || outcome.result === "blackjack"
        ? "win"
        : outcome.result === "push"
          ? "draw"
          : "loss";
    const messages = {
      blackjack: `Blackjack ! Paiement 3:2 : +${handWager * 1.5} jetons.`,
      "dealer-blackjack": "Blackjack de la banque. Vous perdez la mise.",
      bust: "Plus de 21 : mise perdue.",
      win: `Gagné ! Vous recevez ${handWager * 2} jetons.`,
      push: "Égalité : votre mise est rendue.",
      loss: "La banque gagne. Mise perdue.",
    };
    setPlayer(playerHand);
    setDealer(dealerHand);
    setShoe(remainingShoe);
    setPhase("finished");
    roundBannerIdRef.current += 1;
    setRoundBanner({ id: roundBannerIdRef.current, result: bannerResult });
    if (
      outcome.result === "bust" ||
      outcome.result === "loss" ||
      outcome.result === "dealer-blackjack"
    ) {
      setDealerMood("win");
    } else if (outcome.result === "win" || outcome.result === "blackjack") {
      setDealerMood("lose");
    } else {
      setDealerMood("default");
    }
    setMessage(messages[outcome.result]);
    updateRoundStats(outcome.result);
    const newBalance = balanceBeforePayout + outcome.payout;
    updateBankroll(newBalance);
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
    if (
      phase === "playing" ||
      !Number.isInteger(wager) ||
      wager < 2 ||
      wager % 2 !== 0 ||
      wager > bankroll
    )
      return;
    const deck = createDeck();
    const playerHand = [deck[0], deck[2]];
    const dealerHand = [deck[1], deck[3]];
    const remaining = deck.slice(4);
    const nextBankroll = bankroll - wager;
    setDealerMood("default");
    setPlayer(playerHand);
    setDealer(dealerHand);
    setShoe(remaining);
    setRoundWager(wager);
    updateBankroll(nextBankroll);

    if (isNaturalBlackjack(playerHand) || isNaturalBlackjack(dealerHand)) {
      finishRound(playerHand, dealerHand, remaining, wager, nextBankroll);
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
      bankroll < roundWager ||
      scoreHand(player).total >= 21 ||
      shoe.length === 0
    )
      return;
    const nextBankroll = bankroll - roundWager;
    const hand = [...player, shoe[0]];
    const remaining = shoe.slice(1);
    const doubledWager = roundWager * 2;
    updateBankroll(nextBankroll);
    setRoundWager(doubledWager);
    setDealerMood("drawing");
    if (scoreHand(hand).total > 21) {
      dealerActionTimerRef.current = window.setTimeout(() => {
        finishRound(hand, dealer, remaining, doubledWager, nextBankroll);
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
        nextBankroll,
      );
    }, 520);
  }

  function resetBankroll() {
    if (phase === "playing") return;
    setDealerMood("default");
    setWagerInput("20");
    updateBankroll(STARTING_BANKROLL);
    setMessage("Nouvelle bankroll virtuelle : 500 jetons.");
  }

  const playerScore = scoreHand(player);
  const dealerScore = scoreHand(dealer);
  const dealerVisibleScore = scoreHand(
    dealer.length > 0 ? [dealer[0]] : [],
  ).total;
  const canDouble =
    phase === "playing" &&
    player.length === 2 &&
    bankroll >= roundWager &&
    playerScore.total < 21;

  return (
    <main className="blackjack-page">
      <audio
        ref={audioRef}
        className="blackjack-audio"
        src="/assets/casino/soundtracks/Casino%20Chill.mp3"
        autoPlay
        loop
        aria-label="Musique Casino Chill"
      />
      <div className="blackjack-layout">
        <div className="blackjack-game-column">
          <header className="blackjack-topbar">
            <Link className="blackjack-back-link" to="/casino">
              Retour au casino
            </Link>
            <h1>BLACKJACK</h1>
          </header>
          <div className="blackjack-table-column">
            <section
              className={`blackjack-table${phase === "ready" ? " is-ready" : " is-active"}`}
              aria-label="Table de blackjack"
            >
              <img
                className="blackjack-table-art"
                src="/assets/casino/blackjack-table.png"
                alt=""
                aria-hidden="true"
              />
              {roundBanner && (
                <div
                  key={roundBanner.id}
                  className={`blackjack-round-banner is-${roundBanner.result}`}
                  role="img"
                  aria-label={
                    roundBanner.result === "win"
                      ? "Manche gagnée"
                      : roundBanner.result === "loss"
                        ? "Manche perdue"
                        : "Égalité"
                  }
                  onAnimationEnd={() => setRoundBanner(null)}
                />
              )}
              <div
                className={`blackjack-dealer is-${dealerMood}`}
                role="img"
                aria-label={
                  dealerMood === "win"
                    ? "Le croupier sourit : la banque gagne"
                    : dealerMood === "lose"
                      ? "Le croupier est triste : la banque perd"
                      : dealerMood === "drawing"
                        ? "Le croupier distribue une carte"
                        : "Croupier Masson"
                }
              />
              {phase !== "ready" && (
                <>
                  <div className="blackjack-seat blackjack-dealer-seat">
                    <div
                      className="blackjack-hand"
                      aria-label="Main de la banque"
                    >
                      {dealer.map((card, index) => (
                        <Card
                          key={`${card.suit}-${card.rank}-${index}`}
                          card={card}
                          hidden={phase === "playing" && index === 1}
                        />
                      ))}
                    </div>
                    <h2>
                      LA BANQUE :{" "}
                      {phase === "playing"
                        ? dealerVisibleScore
                        : dealerScore.total}
                    </h2>
                  </div>
                  <div className="blackjack-seat blackjack-player-seat">
                    <h2>VOTRE MAIN : {playerScore.total}</h2>
                    <div className="blackjack-hand" aria-label="Votre main">
                      {player.map((card, index) => (
                        <Card
                          key={`${card.suit}-${card.rank}-${index}`}
                          card={card}
                        />
                      ))}
                    </div>
                  </div>
                </>
              )}
            </section>
          </div>
        </div>
        <aside
          className="blackjack-side-panel"
          aria-label="Commandes de la partie"
        >
          <div className="blackjack-panel-header">
          <span>
            <span className="blackjack-panel-mark" aria-hidden="true">
              ◆
            </span>{" "}
            VOTRE PARTIE
          </span>
            <button
              type="button"
              className="blackjack-help-button"
              aria-label="Afficher les règles du blackjack"
              aria-haspopup="dialog"
              aria-controls="blackjack-rules-dialog"
              aria-expanded={rulesOpen}
              onClick={() => setRulesOpen(true)}
            >
              ?
            </button>
          </div>
          <p
            className={`blackjack-status is-${phase}`}
            role="status"
            aria-live="polite"
          >
            <span className="blackjack-status-icon" aria-hidden="true">
              {phase === "ready" ? "i" : phase === "playing" ? "▶" : "!"}
            </span>
            <span className="blackjack-status-text">{message}</span>
          </p>
          {phase === "playing" && (
            <div className="blackjack-stake-display" aria-live="polite">
              <span>Mise jouée</span>
              <strong>{roundWager} coins</strong>
            </div>
          )}
          <div className="blackjack-balance">
            <span className="blackjack-balance-label">
              <span className="blackjack-coin-icon" aria-hidden="true">
                ¢
              </span>
              {phase === "playing" ? "Solde restant" : "Solde"}
            </span>
            <strong>{bankroll} coins</strong>
          </div>
          {phase === "playing" ? (
            <div className="blackjack-controls blackjack-playing-controls">
              <button
                className="blackjack-action-button"
                onClick={hit}
                disabled={playerScore.total >= 21}
              >
                <span className="blackjack-action-icon" aria-hidden="true">
                  ↑
                </span>
                <span>Tirer</span>
              </button>
              <button className="blackjack-action-button" onClick={stand}>
                <span className="blackjack-action-icon" aria-hidden="true">
                  ■
                </span>
                <span>Rester</span>
              </button>
              <button
                className="blackjack-action-button"
                onClick={doubleDown}
                disabled={!canDouble}
              >
                <span className="blackjack-action-icon" aria-hidden="true">
                  ×2
                </span>
                <span>Doubler</span>
              </button>
            </div>
          ) : (
            <div className="blackjack-controls blackjack-betting-controls">
              <label className="blackjack-bet">
                <span>
                  {phase === "ready" ? "Choisir la mise" : "Prochaine mise"}
                </span>
                <span className="blackjack-bet-field">
                  <input
                    type="number"
                    min="2"
                    max={bankroll}
                    step="2"
                    value={wagerInput}
                    onChange={(event) => setWagerInput(event.target.value)}
                  />
                  <span>coins</span>
                </span>
              </label>
              <div className="blackjack-bet-presets" aria-label="Mises rapides">
                {[20, 50, 100].map((amount) => (
                  <button
                    type="button"
                    key={amount}
                    className={wager === amount ? "is-selected" : ""}
                    aria-pressed={wager === amount}
                    disabled={bankroll < amount}
                    onClick={() => setWagerInput(String(amount))}
                  >
                    {amount}
                  </button>
                ))}
              </div>
              <button
                className="blackjack-play-button"
                onClick={deal}
                disabled={
                  !Number.isInteger(wager) ||
                  wager < 2 ||
                  wager % 2 !== 0 ||
                  wager > bankroll ||
                  bankroll <= 0
                }
              >
                <span aria-hidden="true">▶</span> Jouer !
              </button>
            </div>
          )}
          {bankroll <= 0 && phase !== "playing" && (
            <div className="blackjack-empty">
              <p>Plus de jetons disponibles.</p>
              <button onClick={resetBankroll}>
                Recommencer avec 500 jetons
              </button>
            </div>
          )}
        </aside>
      </div>
      <dialog
        ref={rulesDialogRef}
        id="blackjack-rules-dialog"
        className="blackjack-rules-dialog"
        aria-labelledby="blackjack-rules-title"
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            setRulesOpen(false);
          }
        }}
        onClose={() => setRulesOpen(false)}
      >
        <div className="blackjack-rules-content">
          <header className="blackjack-rules-header">
            <h2 id="blackjack-rules-title">RÈGLES DU BLACKJACK</h2>
            <button
              type="button"
              className="blackjack-rules-close"
              aria-label="Fermer les règles"
              onClick={() => setRulesOpen(false)}
            >
              X
            </button>
          </header>
          <ul className="blackjack-rules-list">
            <li>Approchez-vous de 21 sans dépasser, et battez la banque.</li>
            <li>
              Les cartes 2 à 10 valent leur chiffre et les figures valent 10.
              L’as vaut 11, sauf si cela vous fait dépasser 21 : il vaut alors
              1.
            </li>
            <li>Tirer ajoute une carte ; Rester termine votre tour.</li>
            <li>Doubler double la mise et vous fait tirer une seule carte.</li>
            <li>
              La banque tire sous 17 et reste à 17 ou plus. Dépasser 21 fait
              perdre ; une égalité rend la mise.
            </li>
            <li>
              Un blackjack naturel paie 3:2, sauf si la banque fait aussi
              blackjack.
            </li>
          </ul>
        </div>
      </dialog>
    </main>
  );
}
