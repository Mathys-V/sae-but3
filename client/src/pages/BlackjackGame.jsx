import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  createDeck,
  isNaturalBlackjack,
  playDealer,
  scoreHand,
  settleHand,
  STARTING_BANKROLL,
} from "../game/casino/blackjackLogic.js";
import { recordGameSession } from "../services/api.js";
import {
  clearActiveMultiplayerContext,
  resolveGameMultiplayerContext,
} from "../services/multiplayerSession.js";
import { connectSocket } from "../services/socket.js";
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

const MULTI_STATUS_LABELS = {
  betting: "En attente de mise",
  ready: "Mise placée",
  playing: "À son tour",
  stood: "Reste",
  bust: "Perdu (>21)",
  blackjack: "Blackjack !",
  waiting: "Spectateur",
  out: "Sans jetons",
};

const MULTI_RESULT_LABELS = {
  win: "Main gagnée",
  loss: "Main perdue",
  push: "Égalité",
  blackjack: "Blackjack naturel",
  bust: "Dépassement",
  "dealer-blackjack": "Blackjack de la banque",
};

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

export default function BlackjackGame({
  socket: propSocket = null,
  sessionId: propSessionId = null,
  playerList: propPlayerList = [],
  isMultiplayer: propIsMultiplayer = false,
} = {}) {
  const location = useLocation();
  const navigate = useNavigate();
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

  const [multiState, setMultiState] = useState(null);
  const [multiError, setMultiError] = useState(null);
  const [multiConnected, setMultiConnected] = useState(false);

  const audioRef = useRef(null);
  const dealerActionTimerRef = useRef(null);
  const roundBannerIdRef = useRef(0);
  const rulesDialogRef = useRef(null);
  const socketRef = useRef(null);
  const multiStatsRoundRef = useRef(0);
  const lastMultiBalanceRef = useRef(null);
  useSyncedAudioElement(audioRef, 0.35);

  const multiCtx = useMemo(
    () =>
      resolveGameMultiplayerContext(
        location.state,
        {
          socket: propSocket,
          sessionId: propSessionId,
          playerList: propPlayerList,
          isMultiplayer: propIsMultiplayer,
        },
        "blackjack",
      ),
    [location.state, propSocket, propSessionId, propPlayerList, propIsMultiplayer],
  );

  const isSalonMulti = multiCtx.isMultiplayer && Boolean(multiCtx.sessionId);
  const multiPlayers = multiState?.players || [];
  const myMultiPlayer = isSalonMulti
    ? multiPlayers.find((entry) => String(entry.user_id) === multiCtx.myId)
    : null;
  const multiPhase = multiState?.phase || "betting";
  const multiMinBet = Number(multiState?.min_bet) || 2;
  const isMyMultiTurn =
    Boolean(myMultiPlayer?.is_current) && multiPhase === "playing";
  const canPlaceMultiBet =
    Boolean(myMultiPlayer) &&
    multiPhase === "betting" &&
    !myMultiPlayer.bet &&
    Number.isInteger(wager) &&
    wager >= multiMinBet &&
    wager % 2 === 0 &&
    wager <= Number(myMultiPlayer.balance);
  const canMultiDouble =
    isMyMultiTurn &&
    myMultiPlayer?.cards?.length === 2 &&
    Number(myMultiPlayer?.balance) >= Number(myMultiPlayer?.bet);

  const displayPhase = isSalonMulti
    ? multiPhase === "playing"
      ? "playing"
      : multiPhase === "finished"
        ? "finished"
        : "ready"
    : phase;
  const displayBankroll = isSalonMulti
    ? Number(myMultiPlayer?.balance ?? bankroll)
    : bankroll;

  function getMultiStatusMessage() {
    if (multiError) return multiError;
    if (!multiState) {
      return multiConnected
        ? "Chargement de la table…"
        : "Connexion à la table multijoueur…";
    }
    if (!myMultiPlayer) {
      return "Synchronisation de votre siège…";
    }
    if (multiPhase === "betting") {
      if (
        myMultiPlayer.status === "out" ||
        Number(myMultiPlayer.balance) < multiMinBet
      ) {
        return "Plus assez de jetons : rechargez votre bankroll pour rejoindre la manche.";
      }
      if (myMultiPlayer.bet) {
        return "Mise placée. En attente des autres joueurs…";
      }
      return `Placez votre mise (minimum ${multiMinBet} jetons, montant pair).`;
    }
    if (multiPhase === "playing") {
      if (myMultiPlayer.is_current) return "À vous de jouer !";
      const current = multiPlayers.find((entry) => entry.is_current);
      return current
        ? `Au tour de ${current.pseudo}…`
        : "Distribution des cartes…";
    }
    if (multiPhase === "finished") {
      if (myMultiPlayer.result) {
        const label =
          MULTI_RESULT_LABELS[myMultiPlayer.result] || myMultiPlayer.result;
        const delta = Number(myMultiPlayer.delta) || 0;
        const suffix =
          delta > 0
            ? ` (+${delta} jetons)`
            : delta < 0
              ? ` (${delta} jetons)`
              : " (mise rendue)";
        return `Manche terminée : ${label}${suffix}.`;
      }
      return "Manche terminée.";
    }
    return "Table de blackjack multijoueur.";
  }

  const displayMessage = isSalonMulti
    ? getMultiStatusMessage()
    : message;

  function emitBlackjack(eventName, payload = {}) {
    const socket = socketRef.current;
    if (!socket || !multiCtx.sessionId) return;
    socket.emit(eventName, {
      session_id: Number(multiCtx.sessionId),
      ...payload,
    });
  }

  function placeMultiBet() {
    if (!canPlaceMultiBet) {
      setMultiError(
        `Mise invalide : minimum ${multiMinBet} jetons, montant pair et solde suffisant.`,
      );
      return;
    }
    setMultiError(null);
    emitBlackjack("blackjack_place_bet", { amount: wager });
  }

  function playMultiAction(action) {
    setMultiError(null);
    emitBlackjack("blackjack_action", { action });
  }

  function requestNextBlackjackRound() {
    setMultiError(null);
    emitBlackjack("blackjack_next_round");
  }

  function requestMultiRecharge() {
    setMultiError(null);
    emitBlackjack("blackjack_recharge");
  }

  function leaveMultiplayerTable(event) {
    event?.preventDefault?.();
    if (multiCtx.isHost) {
      emitBlackjack("room_return_salon");
    }
    clearActiveMultiplayerContext();
    navigate("/salon");
  }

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

  // Synchronise la bankroll locale avec l'état serveur (la manche et les
  // statistiques sont traitées à la réception des diffusions Socket.IO).
  useEffect(() => {
    if (!isSalonMulti || !multiState) return;
    const me = (multiState.players || []).find(
      (entry) => String(entry.user_id) === multiCtx.myId,
    );
    if (me) {
      const nextBalance = Number(me.balance) || 0;
      if (lastMultiBalanceRef.current !== nextBalance) {
        lastMultiBalanceRef.current = nextBalance;
        writeAccountJson("blackjack", { bankroll: nextBalance });
      }
    }
  }, [isSalonMulti, multiState, multiCtx.myId]);

  // Connexion temps réel et synchronisation de la table multijoueur.
  useEffect(() => {
    if (!isSalonMulti || !multiCtx.sessionId) return undefined;

    let socket = propSocket;
    if (!socket) {
      try {
        socket = connectSocket();
      } catch {
        queueMicrotask(() => {
          setMultiError(
            "Une connexion authentifiée est nécessaire pour jouer en multijoueur.",
          );
        });
        return undefined;
      }
    }
    socketRef.current = socket;
    const sessionId = Number(multiCtx.sessionId);

    const joinBlackjackRoom = () => {
      socket.emit("join_room", { session_id: sessionId }, (response) => {
        if (!response?.success) {
          setMultiError(
            response?.error || "Impossible de rejoindre la table multijoueur.",
          );
          return;
        }
        setMultiConnected(true);
        socket.emit("blackjack_request_state", { session_id: sessionId });
      });
    };

    const onState = (payload) => {
      if (Number(payload?.session_id) !== sessionId) return;
      setMultiError(null);
      setMultiState(payload);
      if (
        payload?.phase === "finished" &&
        Number(payload.round) > multiStatsRoundRef.current
      ) {
        multiStatsRoundRef.current = Number(payload.round);
        const me = (payload.players || []).find(
          (entry) => String(entry.user_id) === multiCtx.myId,
        );
        if (me?.result) {
          const key =
            me.result === "win" || me.result === "blackjack"
              ? "wins"
              : me.result === "push"
                ? "pushes"
                : "losses";
          setRoundStats((previous) => {
            const next = {
              ...previous,
              [key]: previous[key] + 1,
            };
            writeAccountJson("blackjackStats", next);
            pushProgressToServer("blackjackStats", next);
            return next;
          });
        }
      }
    };

    const onError = (payload) => {
      if (
        payload?.session_id != null &&
        Number(payload.session_id) !== sessionId
      ) {
        return;
      }
      setMultiError(payload?.error || "Action impossible.");
    };

    const onReturnedSalon = (payload) => {
      if (
        payload?.session_id != null &&
        Number(payload.session_id) !== sessionId
      ) {
        return;
      }
      clearActiveMultiplayerContext();
      navigate("/salon");
    };

    const onConnect = () => {
      setMultiConnected(true);
      joinBlackjackRoom();
    };

    const onDisconnect = () => setMultiConnected(false);

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("blackjack_state", onState);
    socket.on("blackjack_error", onError);
    socket.on("room_returned_salon", onReturnedSalon);

    if (socket.connected) {
      joinBlackjackRoom();
    } else if (typeof socket.connect === "function") {
      socket.connect();
    }

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("blackjack_state", onState);
      socket.off("blackjack_error", onError);
      socket.off("room_returned_salon", onReturnedSalon);
      socketRef.current = null;
    };
  }, [isSalonMulti, multiCtx.sessionId, multiCtx.myId, propSocket, navigate]);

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
            {isSalonMulti ? (
              <Link
                className="blackjack-back-link"
                to="/salon"
                onClick={leaveMultiplayerTable}
              >
                Retour au salon
              </Link>
            ) : (
              <Link className="blackjack-back-link" to="/casino">
                Retour au casino
              </Link>
            )}
            <h1>BLACKJACK</h1>
          </header>
          <div className="blackjack-table-column">
            {isSalonMulti ? (
              <section
                className={`blackjack-table blackjack-multi-table${
                  displayPhase === "ready" ? " is-ready" : " is-active"
                }`}
                aria-label="Table de blackjack multijoueur"
              >
                <img
                  className="blackjack-table-art"
                  src="/assets/casino/blackjack-table.png"
                  alt=""
                  aria-hidden="true"
                />
                <div
                  className="blackjack-dealer is-default"
                  role="img"
                  aria-label="Croupier Masson"
                />
                {multiState && (
                  <>
                    <div className="blackjack-seat blackjack-dealer-seat">
                      <div
                        className="blackjack-hand"
                        aria-label="Main de la banque"
                      >
                        {(multiState.dealer?.cards || []).map((card, index) =>
                          card.hidden ? (
                            <Card
                              key={`hidden-${index}`}
                              card={{ suit: "", rank: "" }}
                              hidden
                            />
                          ) : (
                            <Card
                              key={`${card.suit}-${card.rank}-${index}`}
                              card={card}
                            />
                          ),
                        )}
                      </div>
                      <h2>LA BANQUE : {multiState.dealer?.score ?? 0}</h2>
                    </div>
                    <div className="blackjack-multi-seats">
                      {multiPlayers.map((entry) => {
                        const isMe =
                          String(entry.user_id) === multiCtx.myId;
                        const classes = ["blackjack-multi-seat"];
                        if (entry.is_current) classes.push("is-current");
                        if (isMe) classes.push("is-me");
                        if (!entry.connected) classes.push("is-offline");
                        if (entry.status === "out") classes.push("is-out");
                        classes.push(`is-${entry.status}`);
                        return (
                          <article
                            key={entry.user_id}
                            className={classes.join(" ")}
                            aria-label={`Siège de ${entry.pseudo}`}
                          >
                            <header className="blackjack-multi-seat-header">
                              <span className="blackjack-multi-seat-name">
                                {entry.pseudo}
                                {isMe ? " (vous)" : ""}
                              </span>
                              <span className="blackjack-multi-seat-score">
                                {entry.cards?.length ? entry.score : "—"}
                              </span>
                            </header>
                            <div
                              className="blackjack-hand blackjack-multi-hand"
                              aria-label={`Main de ${entry.pseudo}`}
                            >
                              {(entry.cards || []).map((card, index) => (
                                <Card
                                  key={`${card.suit}-${card.rank}-${index}`}
                                  card={card}
                                />
                              ))}
                            </div>
                            <div className="blackjack-multi-seat-meta">
                              {entry.bet > 0 && (
                                <span className="blackjack-multi-bet">
                                  {entry.bet} jetons
                                </span>
                              )}
                              <span
                                className={`blackjack-multi-status is-${entry.status}`}
                              >
                                {MULTI_STATUS_LABELS[entry.status] ||
                                  entry.status}
                              </span>
                            </div>
                            {entry.result && (
                              <div
                                className={`blackjack-multi-result is-${entry.result}`}
                              >
                                {MULTI_RESULT_LABELS[entry.result] ||
                                  entry.result}
                                {Number(entry.delta) !== 0 && (
                                  <strong>
                                    {Number(entry.delta) > 0
                                      ? ` +${entry.delta}`
                                      : ` ${entry.delta}`}
                                  </strong>
                                )}
                              </div>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  </>
                )}
              </section>
            ) : (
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
            )}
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
              {isSalonMulti ? "TABLE MULTIJOUEUR" : "VOTRE PARTIE"}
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
            className={`blackjack-status is-${displayPhase}`}
            role="status"
            aria-live="polite"
          >
            <span className="blackjack-status-icon" aria-hidden="true">
              {displayPhase === "ready"
                ? "i"
                : displayPhase === "playing"
                  ? "▶"
                  : "!"}
            </span>
            <span className="blackjack-status-text">{displayMessage}</span>
          </p>
          {isSalonMulti
            ? myMultiPlayer?.bet > 0 && (
                <div className="blackjack-stake-display" aria-live="polite">
                  <span>
                    {multiPhase === "playing"
                      ? "Mise jouée"
                      : "Mise de la manche"}
                  </span>
                  <strong>{myMultiPlayer.bet} coins</strong>
                </div>
              )
            : phase === "playing" && (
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
              {displayPhase === "playing" ? "Solde restant" : "Solde"}
            </span>
            <strong>{displayBankroll} coins</strong>
          </div>
          {isSalonMulti ? (
            !multiState || !myMultiPlayer ? (
              <div className="blackjack-controls blackjack-playing-controls">
                <p className="blackjack-multi-waiting">
                  {multiConnected
                    ? "Synchronisation de la table…"
                    : "Connexion à la table…"}
                </p>
              </div>
            ) : isMyMultiTurn ? (
              <div className="blackjack-controls blackjack-playing-controls">
                <button
                  className="blackjack-action-button"
                  onClick={() => playMultiAction("hit")}
                  disabled={myMultiPlayer.score >= 21}
                >
                  <span className="blackjack-action-icon" aria-hidden="true">
                    ↑
                  </span>
                  <span>Tirer</span>
                </button>
                <button
                  className="blackjack-action-button"
                  onClick={() => playMultiAction("stand")}
                >
                  <span className="blackjack-action-icon" aria-hidden="true">
                    ■
                  </span>
                  <span>Rester</span>
                </button>
                <button
                  className="blackjack-action-button"
                  onClick={() => playMultiAction("double")}
                  disabled={!canMultiDouble}
                >
                  <span className="blackjack-action-icon" aria-hidden="true">
                    ×2
                  </span>
                  <span>Doubler</span>
                </button>
              </div>
            ) : multiPhase === "betting" ? (
              myMultiPlayer.bet ? (
                <div className="blackjack-controls blackjack-playing-controls">
                  <p className="blackjack-multi-waiting">
                    Mise placée. En attente des autres joueurs…
                  </p>
                </div>
              ) : (
                <div className="blackjack-controls blackjack-betting-controls">
                  <label className="blackjack-bet">
                    <span>Choisir la mise</span>
                    <span className="blackjack-bet-field">
                      <input
                        type="number"
                        min={multiMinBet}
                        max={Math.max(multiMinBet, myMultiPlayer.balance)}
                        step="2"
                        value={wagerInput}
                        onChange={(event) => setWagerInput(event.target.value)}
                      />
                      <span>coins</span>
                    </span>
                  </label>
                  <div
                    className="blackjack-bet-presets"
                    aria-label="Mises rapides"
                  >
                    {[20, 50, 100].map((amount) => (
                      <button
                        type="button"
                        key={amount}
                        className={wager === amount ? "is-selected" : ""}
                        aria-pressed={wager === amount}
                        disabled={myMultiPlayer.balance < amount}
                        onClick={() => setWagerInput(String(amount))}
                      >
                        {amount}
                      </button>
                    ))}
                  </div>
                  <button
                    className="blackjack-play-button"
                    onClick={placeMultiBet}
                    disabled={!canPlaceMultiBet}
                  >
                    <span aria-hidden="true">▶</span> Miser
                  </button>
                </div>
              )
            ) : multiPhase === "finished" ? (
              <div className="blackjack-controls blackjack-playing-controls">
                {multiCtx.isHost ? (
                  <button
                    className="blackjack-play-button"
                    onClick={requestNextBlackjackRound}
                  >
                    <span aria-hidden="true">▶</span> Manche suivante
                  </button>
                ) : (
                  <p className="blackjack-multi-waiting">
                    En attente de l'hôte pour la manche suivante…
                  </p>
                )}
              </div>
            ) : (
              <div className="blackjack-controls blackjack-playing-controls">
                <p className="blackjack-multi-waiting">
                  En attente des autres joueurs…
                </p>
              </div>
            )
          ) : phase === "playing" ? (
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
          {isSalonMulti &&
            multiPhase !== "playing" &&
            myMultiPlayer &&
            Number(myMultiPlayer.balance) < multiMinBet &&
            !myMultiPlayer.bet && (
              <div className="blackjack-empty">
                <p>Plus de jetons disponibles.</p>
                <button onClick={requestMultiRecharge}>
                  Recharger avec 500 jetons
                </button>
              </div>
            )}
          {!isSalonMulti && bankroll <= 0 && phase !== "playing" && (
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
            {isSalonMulti && (
              <li>
                En multijoueur, chaque joueur mise avant la distribution puis
                joue son propre tour, de la gauche vers la droite du croupier.
                Chaque main est réglée individuellement contre la banque.
              </li>
            )}
          </ul>
        </div>
      </dialog>
    </main>
  );
}
