import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  clearActiveMultiplayerContext,
  resolveGameMultiplayerContext,
} from "../services/multiplayerSession.js";
import { useAuthStore } from "../store/authStore.js";
import { useSyncedAudioElement } from "../utils/siteAudio.js";
import useBlackjackMultiplayer from "./useBlackjackMultiplayer.js";
import useBlackjackSinglePlayer from "./useBlackjackSinglePlayer.js";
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

function getMultiStatusMessage({
  multiError,
  multiState,
  multiConnected,
  myMultiPlayer,
  multiPhase,
  multiMinBet,
  multiPlayers,
}) {
  if (multiError) return multiError;
  if (!multiState) {
    return multiConnected
      ? "Chargement de la table…"
      : "Connexion à la table multijoueur…";
  }
  if (!myMultiPlayer) return "Synchronisation de votre siège…";
  if (multiPhase === "betting") {
    return getBettingStatusMessage(myMultiPlayer, multiMinBet);
  }
  if (multiPhase === "playing") {
    return getPlayingStatusMessage(myMultiPlayer, multiPlayers);
  }
  if (multiPhase === "finished") {
    return getFinishedStatusMessage(myMultiPlayer);
  }
  return "Table de blackjack multijoueur.";
}

function getBettingStatusMessage(player, minimumBet) {
  if (player.status === "out" || Number(player.balance) < minimumBet) {
    return "Plus assez de jetons : rechargez votre bankroll pour rejoindre la manche.";
  }
  if (player.bet) return "Mise placée. En attente des autres joueurs…";
  return `Placez votre mise (minimum ${minimumBet} jetons, montant pair).`;
}

function getPlayingStatusMessage(player, players) {
  if (player.is_current) return "À vous de jouer !";
  const current = players.find((entry) => entry.is_current);
  return current ? `Au tour de ${current.pseudo}…` : "Distribution des cartes…";
}

function getFinishedStatusMessage(player) {
  if (!player.result) return "Manche terminée.";
  const label = MULTI_RESULT_LABELS[player.result] || player.result;
  const delta = Number(player.delta) || 0;
  const suffix =
    delta > 0
      ? ` (+${delta} jetons)`
      : delta < 0
        ? ` (${delta} jetons)`
        : " (mise rendue)";
  return `Manche terminée : ${label}${suffix}.`;
}

function MultiplayerBlackjackTable({
  multiState,
  multiPlayers,
  myId,
  displayPhase,
}) {
  return (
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
            <div className="blackjack-hand" aria-label="Main de la banque">
              {(multiState.dealer?.cards || []).map((card, index) => (
                <Card
                  key={`${card.hidden ? "hidden" : card.suit}-${card.rank}-${index}`}
                  card={card.hidden ? { suit: "", rank: "" } : card}
                  hidden={card.hidden}
                />
              ))}
            </div>
            <h2>LA BANQUE : {multiState.dealer?.score ?? 0}</h2>
          </div>
          <div className="blackjack-multi-seats">
            {multiPlayers.map((entry) => (
              <MultiplayerSeat key={entry.user_id} entry={entry} myId={myId} />
            ))}
          </div>
        </>
      )}
    </section>
  );
}

function MultiplayerSeat({ entry, myId }) {
  const isMe = String(entry.user_id) === myId;
  const classes = [
    "blackjack-multi-seat",
    entry.is_current && "is-current",
    isMe && "is-me",
    !entry.connected && "is-offline",
    entry.status === "out" && "is-out",
    `is-${entry.status}`,
  ].filter(Boolean);

  return (
    <article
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
          <Card key={`${card.suit}-${card.rank}-${index}`} card={card} />
        ))}
      </div>
      <div className="blackjack-multi-seat-meta">
        {entry.bet > 0 && (
          <span className="blackjack-multi-bet">{entry.bet} jetons</span>
        )}
        <span className={`blackjack-multi-status is-${entry.status}`}>
          {MULTI_STATUS_LABELS[entry.status] || entry.status}
        </span>
      </div>
      {entry.result && (
        <div className={`blackjack-multi-result is-${entry.result}`}>
          {MULTI_RESULT_LABELS[entry.result] || entry.result}
          {Number(entry.delta) !== 0 && (
            <strong>
              {Number(entry.delta) > 0 ? ` +${entry.delta}` : ` ${entry.delta}`}
            </strong>
          )}
        </div>
      )}
    </article>
  );
}

function SinglePlayerBlackjackTable({
  phase,
  roundBanner,
  dealerMood,
  dealer,
  player,
  dealerVisibleScore,
  dealerScore,
  playerScore,
  onBannerEnd,
}) {
  return (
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
          onAnimationEnd={onBannerEnd}
        />
      )}
      <div
        className={`blackjack-dealer is-${dealerMood}`}
        role="img"
        aria-label={getDealerAriaLabel(dealerMood)}
      />
      {phase !== "ready" && (
        <>
          <div className="blackjack-seat blackjack-dealer-seat">
            <div className="blackjack-hand" aria-label="Main de la banque">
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
              {phase === "playing" ? dealerVisibleScore : dealerScore.total}
            </h2>
          </div>
          <div className="blackjack-seat blackjack-player-seat">
            <h2>VOTRE MAIN : {playerScore.total}</h2>
            <div className="blackjack-hand" aria-label="Votre main">
              {player.map((card, index) => (
                <Card key={`${card.suit}-${card.rank}-${index}`} card={card} />
              ))}
            </div>
          </div>
        </>
      )}
    </section>
  );
}

function getDealerAriaLabel(mood) {
  const labels = {
    win: "Le croupier sourit : la banque gagne",
    lose: "Le croupier est triste : la banque perd",
    drawing: "Le croupier distribue une carte",
  };
  return labels[mood] || "Croupier Masson";
}

function ActionButtons({ onHit, onStand, onDouble, canDouble, score }) {
  return (
    <div className="blackjack-controls blackjack-playing-controls">
      <button
        className="blackjack-action-button"
        onClick={onHit}
        disabled={score >= 21}
      >
        <span className="blackjack-action-icon" aria-hidden="true">
          ↑
        </span>
        <span>Tirer</span>
      </button>
      <button className="blackjack-action-button" onClick={onStand}>
        <span className="blackjack-action-icon" aria-hidden="true">
          ■
        </span>
        <span>Rester</span>
      </button>
      <button
        className="blackjack-action-button"
        onClick={onDouble}
        disabled={!canDouble}
      >
        <span className="blackjack-action-icon" aria-hidden="true">
          ×2
        </span>
        <span>Doubler</span>
      </button>
    </div>
  );
}

function BetControls({
  wager,
  wagerInput,
  minBet,
  maxBet,
  presetLimit = maxBet,
  label = "Choisir la mise",
  onWagerChange,
  onSelectWager,
  onSubmit,
  submitLabel,
  canSubmit,
}) {
  return (
    <div className="blackjack-controls blackjack-betting-controls">
      <label className="blackjack-bet">
        <span>{label}</span>
        <span className="blackjack-bet-field">
          <input
            type="number"
            min={minBet}
            max={maxBet}
            step="2"
            value={wagerInput}
            onChange={(event) => onWagerChange(event.target.value)}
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
            disabled={presetLimit < amount}
            onClick={() => onSelectWager(String(amount))}
          >
            {amount}
          </button>
        ))}
      </div>
      <button
        className="blackjack-play-button"
        onClick={onSubmit}
        disabled={!canSubmit}
      >
        <span aria-hidden="true">▶</span> {submitLabel}
      </button>
    </div>
  );
}

function MultiplayerControls({
  multiState,
  player,
  connected,
  isMyTurn,
  phase,
  canDouble,
  minBet,
  wager,
  wagerInput,
  canPlaceBet,
  isHost,
  onHit,
  onStand,
  onDouble,
  onWagerChange,
  onSelectWager,
  onPlaceBet,
  onNextRound,
}) {
  if (!multiState || !player) {
    return (
      <WaitingControls>
        {connected ? "Synchronisation de la table…" : "Connexion à la table…"}
      </WaitingControls>
    );
  }
  if (isMyTurn) {
    return (
      <ActionButtons
        onHit={onHit}
        onStand={onStand}
        onDouble={onDouble}
        canDouble={canDouble}
        score={player.score}
      />
    );
  }
  if (phase === "betting") {
    if (player.bet) {
      return (
        <WaitingControls>
          Mise placée. En attente des autres joueurs…
        </WaitingControls>
      );
    }
    return (
      <BetControls
        wager={wager}
        wagerInput={wagerInput}
        minBet={minBet}
        maxBet={Math.max(minBet, player.balance)}
        presetLimit={player.balance}
        label="Choisir la mise"
        onWagerChange={onWagerChange}
        onSelectWager={onSelectWager}
        onSubmit={onPlaceBet}
        submitLabel="Miser"
        canSubmit={canPlaceBet}
      />
    );
  }
  if (phase === "finished") {
    return isHost ? (
      <div className="blackjack-controls blackjack-playing-controls">
        <button className="blackjack-play-button" onClick={onNextRound}>
          <span aria-hidden="true">▶</span> Manche suivante
        </button>
      </div>
    ) : (
      <WaitingControls>
        En attente de l'hôte pour la manche suivante…
      </WaitingControls>
    );
  }
  return <WaitingControls>En attente des autres joueurs…</WaitingControls>;
}

function WaitingControls({ children }) {
  return (
    <div className="blackjack-controls blackjack-playing-controls">
      <p className="blackjack-multi-waiting">{children}</p>
    </div>
  );
}

function SinglePlayerControls({
  phase,
  wager,
  wagerInput,
  bankroll,
  onWagerChange,
  onSelectWager,
  onDeal,
  onHit,
  onStand,
  onDouble,
  canDouble,
  playerScore,
}) {
  if (phase === "playing") {
    return (
      <ActionButtons
        onHit={onHit}
        onStand={onStand}
        onDouble={onDouble}
        canDouble={canDouble}
        score={playerScore}
      />
    );
  }
  const validWager =
    Number.isInteger(wager) &&
    wager >= 2 &&
    wager % 2 === 0 &&
    wager <= bankroll &&
    bankroll > 0;
  return (
    <BetControls
      wager={wager}
      wagerInput={wagerInput}
      minBet={2}
      maxBet={bankroll}
      presetLimit={bankroll}
      label={phase === "ready" ? "Choisir la mise" : "Prochaine mise"}
      onWagerChange={onWagerChange}
      onSelectWager={onSelectWager}
      onSubmit={onDeal}
      submitLabel="Jouer !"
      canSubmit={validWager}
    />
  );
}

function RulesDialog({ dialogRef, isMultiplayer, onClose }) {
  return (
    <dialog
      ref={dialogRef}
      id="blackjack-rules-dialog"
      className="blackjack-rules-dialog"
      aria-labelledby="blackjack-rules-title"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }
      }}
      onClose={onClose}
    >
      <div className="blackjack-rules-content">
        <header className="blackjack-rules-header">
          <h2 id="blackjack-rules-title">RÈGLES DU BLACKJACK</h2>
          <button
            type="button"
            className="blackjack-rules-close"
            aria-label="Fermer les règles"
            onClick={onClose}
          >
            X
          </button>
        </header>
        <ul className="blackjack-rules-list">
          <li>Approchez-vous de 21 sans dépasser, et battez la banque.</li>
          <li>
            Les cartes 2 à 10 valent leur chiffre et les figures valent 10. L’as
            vaut 11, sauf si cela vous fait dépasser 21 : il vaut alors 1.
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
          {isMultiplayer && (
            <li>
              En multijoueur, chaque joueur mise avant la distribution puis joue
              son propre tour, de la gauche vers la droite du croupier. Chaque
              main est réglée individuellement contre la banque.
            </li>
          )}
        </ul>
      </div>
    </dialog>
  );
}

function BlackjackControls(props) {
  return props.isMultiplayer ? (
    <MultiplayerControls {...props} />
  ) : (
    <SinglePlayerControls {...props} />
  );
}

function StakeDisplay({
  isMultiplayer,
  player,
  multiPhase,
  phase,
  roundWager,
}) {
  const stake = isMultiplayer ? player?.bet : phase === "playing" && roundWager;
  if (!stake) return null;
  const label =
    isMultiplayer && multiPhase !== "playing"
      ? "Mise de la manche"
      : "Mise jouée";
  return (
    <div className="blackjack-stake-display" aria-live="polite">
      <span>{label}</span>
      <strong>{stake} coins</strong>
    </div>
  );
}

function BalanceDisplay({ phase, balance }) {
  return (
    <div className="blackjack-balance">
      <span className="blackjack-balance-label">
        <span className="blackjack-coin-icon" aria-hidden="true">
          ¢
        </span>
        {phase === "playing" ? "Solde restant" : "Solde"}
      </span>
      <strong>{balance} coins</strong>
    </div>
  );
}

function LowBalancePrompt({
  isMultiplayer,
  player,
  multiPhase,
  minBet,
  onRecharge,
  phase,
  balance,
  onReset,
}) {
  const shouldRecharge =
    isMultiplayer &&
    multiPhase !== "playing" &&
    player &&
    Number(player.balance) < minBet &&
    !player.bet;
  const shouldReset = !isMultiplayer && balance <= 0 && phase !== "playing";
  if (!shouldRecharge && !shouldReset) return null;
  return (
    <div className="blackjack-empty">
      <p>Plus de jetons disponibles.</p>
      {shouldRecharge ? (
        <button onClick={onRecharge}>Recharger avec 500 jetons</button>
      ) : (
        <button onClick={onReset}>Recommencer avec 500 jetons</button>
      )}
    </div>
  );
}

function BlackjackSidePanel({
  isMultiplayer,
  rulesOpen,
  onOpenRules,
  displayPhase,
  displayMessage,
  player,
  multiPhase,
  roundWager,
  displayBankroll,
  controls,
  lowBalancePrompt,
}) {
  return (
    <aside className="blackjack-side-panel" aria-label="Commandes de la partie">
      <div className="blackjack-panel-header">
        <span>
          <span className="blackjack-panel-mark" aria-hidden="true">
            ◆
          </span>{" "}
          {isMultiplayer ? "TABLE MULTIJOUEUR" : "VOTRE PARTIE"}
        </span>
        <button
          type="button"
          className="blackjack-help-button"
          aria-label="Afficher les règles du blackjack"
          aria-haspopup="dialog"
          aria-controls="blackjack-rules-dialog"
          aria-expanded={rulesOpen}
          onClick={onOpenRules}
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
          <StatusIcon phase={displayPhase} />
        </span>
        <span className="blackjack-status-text">{displayMessage}</span>
      </p>
      <StakeDisplay
        isMultiplayer={isMultiplayer}
        player={player}
        multiPhase={multiPhase}
        phase={displayPhase}
        roundWager={roundWager}
      />
      <BalanceDisplay phase={displayPhase} balance={displayBankroll} />
      {controls}
      {lowBalancePrompt}
    </aside>
  );
}

function StatusIcon({ phase }) {
  if (phase === "ready") return "i";
  if (phase === "playing") return "▶";
  return "!";
}

function getDisplayPhase(isMultiplayer, multiPhase, phase) {
  if (!isMultiplayer) return phase;
  if (multiPhase === "playing") return "playing";
  if (multiPhase === "finished") return "finished";
  return "ready";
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
  const {
    bankroll,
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
    resetBankroll,
  } = useBlackjackSinglePlayer({
    token,
    userId,
    isGuest,
    guestSessionId,
  });
  const [rulesOpen, setRulesOpen] = useState(false);

  const audioRef = useRef(null);
  const rulesDialogRef = useRef(null);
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
    [
      location.state,
      propSocket,
      propSessionId,
      propPlayerList,
      propIsMultiplayer,
    ],
  );

  const isSalonMulti = multiCtx.isMultiplayer && Boolean(multiCtx.sessionId);
  const {
    multiState,
    multiError,
    multiConnected,
    setMultiError,
    emitBlackjack,
  } = useBlackjackMultiplayer({
    isMultiplayer: isSalonMulti,
    sessionId: multiCtx.sessionId,
    myId: multiCtx.myId,
    propSocket,
    navigate,
    setRoundStats,
  });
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

  const displayPhase = getDisplayPhase(isSalonMulti, multiPhase, phase);
  const displayBankroll = isSalonMulti
    ? Number(myMultiPlayer?.balance ?? bankroll)
    : bankroll;

  const displayMessage = isSalonMulti
    ? getMultiStatusMessage({
        multiError,
        multiState,
        multiConnected,
        myMultiPlayer,
        multiPhase,
        multiMinBet,
        multiPlayers,
      })
    : message;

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
    const dialog = rulesDialogRef.current;
    if (!dialog) return;
    if (rulesOpen && !dialog.open) {
      dialog.showModal();
    } else if (!rulesOpen && dialog.open) {
      dialog.close();
    }
  }, [rulesOpen]);

  const controls = (
    <BlackjackControls
      isMultiplayer={isSalonMulti}
      multiState={multiState}
      player={myMultiPlayer}
      connected={multiConnected}
      isMyTurn={isMyMultiTurn}
      phase={isSalonMulti ? multiPhase : phase}
      canDouble={isSalonMulti ? canMultiDouble : canDouble}
      minBet={multiMinBet}
      wager={wager}
      wagerInput={wagerInput}
      canPlaceBet={canPlaceMultiBet}
      isHost={multiCtx.isHost}
      onHit={() => (isSalonMulti ? playMultiAction("hit") : hit())}
      onStand={() => (isSalonMulti ? playMultiAction("stand") : stand())}
      onDouble={() => (isSalonMulti ? playMultiAction("double") : doubleDown())}
      onWagerChange={setWagerInput}
      onSelectWager={setWagerInput}
      onPlaceBet={placeMultiBet}
      onNextRound={requestNextBlackjackRound}
      onDeal={deal}
      playerScore={playerScore.total}
      bankroll={bankroll}
    />
  );
  const lowBalancePrompt = (
    <LowBalancePrompt
      isMultiplayer={isSalonMulti}
      player={myMultiPlayer}
      multiPhase={multiPhase}
      minBet={multiMinBet}
      onRecharge={requestMultiRecharge}
      phase={phase}
      balance={bankroll}
      onReset={resetBankroll}
    />
  );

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
              <MultiplayerBlackjackTable
                multiState={multiState}
                multiPlayers={multiPlayers}
                myId={multiCtx.myId}
                displayPhase={displayPhase}
              />
            ) : (
              <SinglePlayerBlackjackTable
                phase={phase}
                roundBanner={roundBanner}
                dealerMood={dealerMood}
                dealer={dealer}
                player={player}
                dealerVisibleScore={dealerVisibleScore}
                dealerScore={dealerScore}
                playerScore={playerScore}
                onBannerEnd={() => setRoundBanner(null)}
              />
            )}
          </div>
        </div>
        <BlackjackSidePanel
          isMultiplayer={isSalonMulti}
          rulesOpen={rulesOpen}
          onOpenRules={() => setRulesOpen(true)}
          displayPhase={displayPhase}
          displayMessage={displayMessage}
          player={myMultiPlayer}
          multiPhase={multiPhase}
          roundWager={roundWager}
          displayBankroll={displayBankroll}
          controls={controls}
          lowBalancePrompt={lowBalancePrompt}
        />
      </div>
      <RulesDialog
        dialogRef={rulesDialogRef}
        isMultiplayer={isSalonMulti}
        onClose={() => setRulesOpen(false)}
      />
    </main>
  );
}
