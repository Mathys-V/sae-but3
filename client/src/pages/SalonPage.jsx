
import { useEffect, useRef, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuthStore } from "../store/authStore.js";
import {
  fetchMultiplayerGames,
  fetchMultiplayerSession,
  leaveMultiplayerSession,
  selectMultiplayerGame,
} from "../services/api.js";
import deskImage from "../assets/desk.png";
import doorImage from "../assets/door.png";
import classroomBackground from "../assets/backgrounds/classroombg.jpg";
import "./SalonPage.css";

const ROOM_STORAGE_KEY = "evil_multiplayer_room";

function readStoredRoom() {
  try {
    const raw = sessionStorage.getItem(ROOM_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function SalonPage() {
  const location = useLocation();
  const navigate = useNavigate();

  const { user, avatar, userId, token } = useAuthStore();

  const room = location.state?.room || readStoredRoom();

  const [sessionData, setSessionData] = useState(() =>
    room
      ? {
          ...room,
          invite_code: room.invite_code || room.code,
        }
      : null
  );

  const [games, setGames] = useState([]);
  const [gamesLoading, setGamesLoading] = useState(true);
  const [gameError, setGameError] = useState("");
  const [syncError, setSyncError] = useState("");
  const [actionLoading, setActionLoading] = useState(false);

  const [chatOpen, setChatOpen] = useState(false);
  const [chatDraft, setChatDraft] = useState("");
  const [chatMessages, setChatMessages] = useState([]);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [launchNotice, setLaunchNotice] = useState(false);

  const settingsDialogRef = useRef(null);

  const sessionId = room?.session_id;
  const roomCode = sessionData?.invite_code || room?.code;

  const players = sessionData?.players || [];

  const isHost =
    userId != null &&
    Number(sessionData?.host_id ?? room?.host_id) === Number(userId);

  const hostPlayer = players.find((player) => player.role === "host");

  const commonGame = games.find(
    (game) => Number(game.game_id) === Number(sessionData?.game_id)
  );

  const hostName = hostPlayer?.pseudo || room?.host || "Hôte du salon";

  const displayedGameError = token
    ? gameError
    : "Connecte-toi avec un compte pour consulter les jeux.";

  const isGamesLoading = Boolean(token) && gamesLoading;

  // Récupération des informations du salon
  // Actualisation toutes les 3 secondes en attendant Socket.IO
  useEffect(() => {
    if (!token || !sessionId) return undefined;

    let active = true;

    const loadSession = async () => {
      const result = await fetchMultiplayerSession(token, sessionId);

      if (!active) return;

      if (result.success) {
        setSessionData(result.data);
        setSyncError("");
      } else {
        setSyncError(result.error);
      }
    };

    void loadSession();

    const interval = window.setInterval(() => {
      void loadSession();
    }, 3000);

    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [token, sessionId]);

  // Récupération des jeux disponibles
  useEffect(() => {
    if (!token) return undefined;

    let active = true;

    const loadGames = async () => {
      try {
        const result = await fetchMultiplayerGames(token);

        if (!active) return;

        if (result.success) {
          setGames(result.data || []);
          setGameError("");
        } else {
          setGameError(result.error);
        }
      } catch {
        if (active) {
          setGameError("Impossible de charger les jeux.");
        }
      } finally {
        if (active) {
          setGamesLoading(false);
        }
      }
    };

    void loadGames();

    return () => {
      active = false;
    };
  }, [token]);


  // Ouverture de la fenêtre des paramètres
  useEffect(() => {
    if (
      settingsOpen &&
      settingsDialogRef.current &&
      !settingsDialogRef.current.open
    ) {
      settingsDialogRef.current.showModal();
    }
  }, [settingsOpen]);

  const closeSettings = () => {
    if (settingsDialogRef.current?.open) {
      settingsDialogRef.current.close();
    }

    setSettingsOpen(false);
  };

  // Sélection du jeu par l'hôte
  const selectCommonGame = async (gameId) => {
    if (!isHost || !gameId || actionLoading) return;

    setActionLoading(true);
    setGameError("");
    setLaunchNotice(false);

    try {
      const result = await selectMultiplayerGame(
        token,
        sessionId,
        Number(gameId)
      );

      if (!result.success) {
        setGameError(result.error);
        return;
      }

      setSessionData(result.data);
    } catch {
      setGameError("Impossible de modifier le jeu du salon.");
    } finally {
      setActionLoading(false);
    }
  };

  // Quitter réellement le salon
  const leaveRoom = async () => {
    if (!token || !sessionId || actionLoading) return;

    setActionLoading(true);
    setSyncError("");

    try {
      const result = await leaveMultiplayerSession(token, sessionId);

      if (!result.success) {
        setSyncError(result.error);
        return;
      }

      sessionStorage.removeItem(ROOM_STORAGE_KEY);
      navigate("/multijoueur");
    } catch {
      setSyncError("Impossible de quitter le salon.");
    } finally {
      setActionLoading(false);
    }
  };

  // Chat temporaire : messages locaux uniquement pour le moment
  const sendChatMessage = (event) => {
    event.preventDefault();

    const text = chatDraft.trim();

    if (!text) return;

    setChatMessages((messages) => [
      ...messages,
      {
        id: `${Date.now()}-${messages.length}`,
        author: user || "Invité",
        text,
        time: new Date().toLocaleTimeString("fr-FR", {
          hour: "2-digit",
          minute: "2-digit",
        }),
      },
    ]);

    setChatDraft("");
  };

  // Affichage du choix du jeu
  let commonGameDisplay;

  if (isHost) {
    commonGameDisplay = (
      <label
        className="salon-game-select-label"
        htmlFor="salon-common-game"
      >
        <span>Choisis le jeu pour tout le salon</span>

        <select
          id="salon-common-game"
          value={sessionData?.game_id || ""}
          disabled={gamesLoading || actionLoading || games.length === 0}
          onChange={(event) => {
              void selectCommonGame(event.target.value);
          }}
        >
          <option value="">Sélectionner un jeu</option>

          {games.map((game) => (
            <option value={game.game_id} key={game.game_id}>
              {game.name} ({game.min_players}-{game.max_players} joueurs)
            </option>
          ))}
        </select>
      </label>
    );
  } else if (commonGame) {
    commonGameDisplay = (
      <div className="salon-common-game-value">
        <strong>{commonGame.name}</strong>
      </div>
    );
  } else {
    commonGameDisplay = (
      <p className="salon-no-common-game">
        L'hôte n'a pas encore choisi de jeu.
      </p>
    );
  }

  let launchTitle;

  if (!isHost) {
    launchTitle = "Seul l'hôte peut lancer la partie.";
  } else if (!sessionData?.game_id) {
    launchTitle = "L'hôte doit d'abord choisir un jeu.";
  } else {
    launchTitle = "Le lancement sera raccordé à l'étape suivante.";
  }

  // Empêcher l'accès à un ancien salon local sans identifiant serveur
  if (!room?.code || !sessionId) {
    return <Navigate to="/multijoueur" replace />;
  }

  return (
    <main className="salon-page">
      <section
        className="salon-classroom"
        aria-label="Salle de classe du salon"
        style={{
          backgroundImage: `linear-gradient(rgba(10, 10, 16, 0.30), rgba(5, 5, 8, 0.40)), url("${classroomBackground}")`,
          backgroundPosition: "top center",
          backgroundRepeat: "no-repeat",
          backgroundSize: "cover",
        }}
      >
        <div className="salon-desk-overlay">
          <img className="salon-desk-image" src={deskImage} alt="" />

          <button
            className="salon-desk-hotspot"
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="Afficher les paramètres du salon"
            title="Paramètres du salon"
          />
        </div>

        <div className="salon-room-code-hud">
          <span>Code du salon :</span>
          <strong>{roomCode}</strong>
          <span>
            {players.length}/{sessionData?.max_players || 4}
          </span>
        </div>

        {syncError && (
          <p className="salon-sync-error" role="alert">
            {syncError}
          </p>
        )}

        {/* Affichage des vrais joueurs du salon */}
        {players.map((player, index) => {
          const isPlayerHost = player.role === "host";

          const studentIndex = players
            .slice(0, index)
            .filter((previous) => previous.role !== "host").length;

          const playerPositionClass = isPlayerHost
            ? "salon-player-teacher"
            : `salon-player-student salon-seat-${studentIndex % 3}`;

          const playerAvatar =
            Number(player.user_id) === Number(userId)
              ? avatar || "Icon1"
              : "Icon1";

          return (
            <div
              className={`salon-player ${playerPositionClass}`}
              key={player.user_id}
            >
              <img
                src={`/assets/ui/Barre-de-Navigation/Icones_profil/${playerAvatar}.png`}
                alt=""
              />

              <div className="salon-player-name">
                <strong>{player.pseudo}</strong>
                <span>{isPlayerHost ? "Hôte" : "Joueur"}</span>
              </div>
            </div>
          );
        })}

        {/* Ouverture du chat */}
        <button
          className="salon-chat-toggle"
          type="button"
          onClick={() => setChatOpen((open) => !open)}
          aria-label={chatOpen ? "Fermer le chat" : "Ouvrir le chat"}
          aria-expanded={chatOpen}
          aria-controls="salon-chat-panel"
          title={chatOpen ? "Fermer le chat" : "Ouvrir le chat"}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H6l-3 2v-5.5A7.5 7.5 0 1 1 20 11.5Z" />
            <path d="M8 11h.01M12 11h.01M16 11h.01" />
          </svg>
        </button>

        <aside
          id="salon-chat-panel"
          className={`salon-chat-panel ${chatOpen ? "is-open" : ""}`}
          aria-hidden={!chatOpen}
        >
          <header className="salon-chat-header">
            <div>
              <h2>Chat</h2>
            </div>

            <button
              type="button"
              onClick={() => setChatOpen(false)}
              aria-label="Fermer le chat"
            >
              ×
            </button>
          </header>

          <div className="salon-chat-messages" aria-live="polite">
            {chatMessages.length === 0 ? (
              <p className="salon-chat-empty">
                La conversation commence ici.
              </p>
            ) : (
              chatMessages.map((message) => (
                <article className="salon-chat-message" key={message.id}>
                  <div>
                    <strong>{message.author}</strong>
                    <time>{message.time}</time>
                  </div>

                  <p>{message.text}</p>
                </article>
              ))
            )}
          </div>

          <form className="salon-chat-form" onSubmit={sendChatMessage}>
            <label className="sr-only" htmlFor="salon-chat-input">
              Ton message
            </label>

            <input
              id="salon-chat-input"
              value={chatDraft}
              onChange={(event) => setChatDraft(event.target.value)}
              maxLength={400}
              placeholder="Écrire un message…"
            />

            <button
              type="submit"
              disabled={!chatDraft.trim()}
              aria-label="Envoyer le message"
              title="Envoyer"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="m22 2-7 20-4-9-9-4Z" />
                <path d="M22 2 11 13" />
              </svg>
            </button>
          </form>
        </aside>

        {/* Quitter le salon */}
        <button
          className="salon-door-exit"
          type="button"
          onClick={() => {
            void leaveRoom();
          }}
          disabled={actionLoading}
          aria-label="Quitter le salon par la porte"
          title="Quitter le salon"
        >
          <img className="salon-door-image" src={doorImage} alt="" />
        </button>

        {/* Lancement : sera raccordé à la logique de jeu */}
        <div className="salon-launch-area">
          {launchNotice && (
            <output className="salon-launch-notice">
              Le lancement réel des parties multijoueurs reste à raccorder.
            </output>
          )}

          <button
            className="salon-launch-button"
            type="button"
            disabled={!isHost || !sessionData?.game_id}
            onClick={() => setLaunchNotice(true)}
            title={launchTitle}
          >
            <span aria-hidden="true">▶</span> Lancer
          </button>
        </div>

        {/* Paramètres du salon */}
        {settingsOpen && (
          <dialog
            ref={settingsDialogRef}
            className="salon-settings-scrim"
            aria-labelledby="salon-settings-title"
            onClose={() => setSettingsOpen(false)}
          >
            <section className="salon-settings-panel">
              <header className="salon-settings-header">
                <div>
                  <p>Configuration du salon</p>
                  <h2 id="salon-settings-title">
                    Paramètres du serveur
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={closeSettings}
                  aria-label="Fermer les paramètres"
                >
                  ×
                </button>
              </header>

              <div className="salon-settings-content">
                <dl className="salon-settings-meta">
                  <div>
                    <dt>Code du salon</dt>
                    <dd>{roomCode}</dd>
                  </div>

                  <div>
                    <dt>Hôte</dt>
                    <dd>{hostName}</dd>
                  </div>

                  <div>
                    <dt>Joueurs</dt>
                    <dd>
                      {players.length}/{sessionData?.max_players || 4}
                    </dd>
                  </div>
                </dl>

                <div className="salon-common-game-setting">
                  <div className="salon-setting-title-row">
                    <div>
                      <p>Règle de la partie</p>
                      <h3>Jeu commun</h3>
                    </div>
                  </div>

                  {commonGameDisplay}

                  {isGamesLoading && (
                    <p className="salon-no-common-game">
                      Chargement des jeux...
                    </p>
                  )}

                  {displayedGameError && (
                    <p className="salon-no-common-game" role="alert">
                      {displayedGameError}
                    </p>
                  )}
                </div>
              </div>

              {!isHost && (
                <footer className="salon-settings-footer">
                  Seul l'hôte du salon peut modifier le jeu commun.
                </footer>
              )}
            </section>
          </dialog>
        )}
      </section>
    </main>
  );
}

export default SalonPage;
