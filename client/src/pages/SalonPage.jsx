
import { useCallback, useEffect, useRef, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuthStore } from "../store/authStore.js";
import {
  fetchMultiplayerGames,
  fetchMultiplayerSession,
  leaveMultiplayerSession,
  selectMultiplayerGame,
} from "../services/api.js";
import { connectSocket, getSocket } from "../services/socket.js";
import SalonChatPanel from "../components/SalonChatPanel.jsx";
import {
  mergeChatMessages,
  normalizeChatMessage,
  shouldIncrementUnread,
  validateChatDraft,
} from "../utils/salonChat.js";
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

  const { avatar, userId, token, isGuest } = useAuthStore();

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
  const [chatConnected, setChatConnected] = useState(false);
  const [chatStatusMessage, setChatStatusMessage] = useState("");
  const [chatError, setChatError] = useState("");
  const [sendingMessage, setSendingMessage] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [launchNotice, setLaunchNotice] = useState(false);

  const settingsDialogRef = useRef(null);
  const chatOpenRef = useRef(chatOpen);
  const chatConnectedRef = useRef(chatConnected);

  useEffect(() => {
    chatOpenRef.current = chatOpen;
  }, [chatOpen]);

  useEffect(() => {
    chatConnectedRef.current = chatConnected;
  }, [chatConnected]);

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

  const canUseRealtimeChat = Boolean(token && !isGuest && sessionId);
  const effectiveChatConnected = canUseRealtimeChat && chatConnected;
  const effectiveChatStatusMessage = canUseRealtimeChat
    ? chatStatusMessage
    : "Connecte-toi avec un compte utilisateur pour utiliser le chat.";

  // Récupération initiale + filet de sécurité si Socket.IO est déconnecté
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
      if (!chatConnectedRef.current) {
        void loadSession();
      }
    }, 5000);

    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [token, sessionId]);

  // Connexion temps réel Socket.IO pour le salon et le chat multijoueur
  useEffect(() => {
    if (!canUseRealtimeChat) {
      return undefined;
    }

    let active = true;
    const socket = connectSocket();

    const joinSalonRoom = () => {
      socket.emit("join_room", { session_id: sessionId }, (ack) => {
        if (!active) return;

        if (ack?.success) {
          setChatConnected(true);
          setChatStatusMessage("");
          setChatError("");
          if (ack.session) {
            setSessionData(ack.session);
            setSyncError("");
          }
          if (Array.isArray(ack.chat_history) && ack.chat_history.length > 0) {
            setChatMessages((prev) => mergeChatMessages(prev, ack.chat_history));
          }
        } else {
          setChatConnected(false);
          setChatStatusMessage(
            ack?.error || "Impossible de rejoindre le chat du salon."
          );
        }
      });
    };

    const handleConnect = () => {
      if (!active) return;
      joinSalonRoom();
    };

    const handleDisconnect = () => {
      if (!active) return;
      setChatConnected(false);
      setSendingMessage(false);
      setChatStatusMessage("Connexion au chat interrompue. Reconnexion…");
    };

    const handleConnectError = () => {
      if (!active) return;
      setChatConnected(false);
      setSendingMessage(false);
      setChatStatusMessage("Impossible de joindre le serveur de chat.");
    };

    const handleRoomState = (snapshot) => {
      if (!active || !snapshot) return;
      if (Number(snapshot.session_id) !== Number(sessionId)) return;
      setSessionData(snapshot);
      setSyncError("");
    };

    const handleChatHistory = (payload) => {
      if (!active || !payload) return;
      if (Number(payload.session_id) !== Number(sessionId)) return;
      if (!Array.isArray(payload.messages) || payload.messages.length === 0) return;
      setChatMessages((prev) => mergeChatMessages(prev, payload.messages));
    };

    const handleChatMessage = (rawMessage) => {
      if (!active || !rawMessage) return;
      if (Number(rawMessage.session_id) !== Number(sessionId)) return;
      const normalized = normalizeChatMessage(rawMessage);
      if (!normalized) return;

      setChatMessages((prev) => mergeChatMessages(prev, normalized));

      if (shouldIncrementUnread(normalized, chatOpenRef.current, userId)) {
        setUnreadCount((count) => count + 1);
      }
    };

    socket.on("connect", handleConnect);
    socket.on("disconnect", handleDisconnect);
    socket.on("connect_error", handleConnectError);
    socket.on("room_state", handleRoomState);
    socket.on("chat_history", handleChatHistory);
    socket.on("chat_message", handleChatMessage);

    if (socket.connected) {
      joinSalonRoom();
    }

    return () => {
      active = false;
      socket.off("connect", handleConnect);
      socket.off("disconnect", handleDisconnect);
      socket.off("connect_error", handleConnectError);
      socket.off("room_state", handleRoomState);
      socket.off("chat_history", handleChatHistory);
      socket.off("chat_message", handleChatMessage);

      if (socket.connected) {
        socket.emit("leave_room", { session_id: sessionId });
      }
    };
  }, [canUseRealtimeChat, sessionId, userId]);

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
      const activeSocket = getSocket();
      if (activeSocket?.connected) {
        activeSocket.emit("leave_room", { session_id: sessionId });
      }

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

  const toggleChat = useCallback(() => {
    setChatOpen((open) => {
      const next = !open;
      if (next) {
        setUnreadCount(0);
        setChatError("");
      }
      return next;
    });
  }, []);

  const closeChat = useCallback(() => {
    setChatOpen(false);
  }, []);

  const handleChatDraftChange = useCallback((value) => {
    setChatDraft(value);
    setChatError("");
  }, []);

  // Envoi d'un message temps réel via Socket.IO
  const sendChatMessage = (event) => {
    event.preventDefault();
    if (sendingMessage) return;

    const validation = validateChatDraft(chatDraft);
    if (!validation.valid) {
      if (validation.error) setChatError(validation.error);
      return;
    }

    const activeSocket = getSocket();
    if (!activeSocket || !activeSocket.connected) {
      setChatError("Chat déconnecté. Patiente pendant la reconnexion.");
      return;
    }

    setChatError("");
    setSendingMessage(true);

    activeSocket.emit(
      "send_chat_message",
      { session_id: sessionId, text: validation.text },
      (ack) => {
        setSendingMessage(false);
        if (ack?.success) {
          setChatDraft("");
          if (ack.message) {
            setChatMessages((prev) => mergeChatMessages(prev, ack.message));
          }
        } else {
          setChatError(ack?.error || "Impossible d'envoyer le message.");
        }
      }
    );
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

        {/* Chat multijoueur temps réel */}
        <SalonChatPanel
          chatOpen={chatOpen}
          onToggleChat={toggleChat}
          onCloseChat={closeChat}
          chatMessages={chatMessages}
          chatDraft={chatDraft}
          onDraftChange={handleChatDraftChange}
          onSendMessage={sendChatMessage}
          chatConnected={effectiveChatConnected}
          chatStatusMessage={effectiveChatStatusMessage}
          chatError={chatError}
          sendingMessage={sendingMessage}
          unreadCount={unreadCount}
          currentUserId={userId}
        />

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
