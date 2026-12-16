import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuthStore } from "../store/authStore.js";
import {
  fetchMultiplayerGames,
  fetchMultiplayerSession,
  fetchMyRecordsSummary,
  leaveMultiplayerSession,
  selectMultiplayerGame,
} from "../services/api.js";
import { connectSocket, getSocket } from "../services/socket.js";
import {
  buildLaunchPayloadFromSession,
  clearActiveMultiplayerContext,
  clearAllMultiplayerStorage,
  loadRoomSnapshot,
  saveActiveMultiplayerContext,
  saveRoomSnapshot,
} from "../services/multiplayerSession.js";
import { loadPersonalRecords } from "../utils/personalRecords.js";
import { resolveAvatarSrc } from "../utils/avatar.js";
import {
  computeCursusUnlockStatus,
  loadBossDevUnlock,
  loadTierDemoUnlocks,
} from "../game/boss/bossPersistence.js";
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

function getLaunchTitle(isHost, gameId, playerCount, status) {
  if (status === "in_progress") return "Une partie est déjà en cours dans ce salon.";
  if (!isHost) return "Seul l'hôte peut lancer la partie.";
  if (!gameId) return "L'hôte doit d'abord choisir un jeu dans les paramètres.";
  if (playerCount < 2) return "Attends au moins 2 joueurs dans le salon pour lancer.";
  return "Lancer la partie pour tout le salon !";
}

function emitLeaveRoomWithAck(socket, sessionId) {
  if (!socket?.connected) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = window.setTimeout(resolve, 350);
    socket.emit("leave_room", { session_id: sessionId }, () => {
      window.clearTimeout(timer);
      resolve();
    });
  });
}

function isSalonGameUnlocked(slug, cursusStatus, salonDemoAll) {
  if (salonDemoAll) return true;
  if (slug === "ihm-clash") return Boolean(cursusStatus?.but2Unlocked);
  if (slug === "plongee") return Boolean(cursusStatus?.but3Unlocked);
  if (slug === "boss-final") return Boolean(cursusStatus?.boss?.unlocked);
  return true;
}

function getPlayerStatusLabel(isPlayerHost, readyFlag, connectedFlag) {
  if (connectedFlag === false) {
    return isPlayerHost ? "⏳ Déco (transfert…)" : "⏳ Déconnexion…";
  }
  if (isPlayerHost) return "Hôte";
  return readyFlag ? "✓ Prêt" : "En attente";
}

function SalonPlayerSeat({ player, index, players, userId, avatar, role }) {
  const isPlayerHost = player.role === "host";
  const studentIndex = players
    .slice(0, index)
    .filter((previous) => previous.role !== "host").length;
  const playerPositionClass = isPlayerHost
    ? "salon-player-teacher"
    : `salon-player-student salon-seat-${studentIndex % 3}`;
  const isMe = Number(player.user_id) === Number(userId);
  const rawAvatar = player.avatar || (isMe ? avatar : null);
  const effectiveRole = isMe ? role : player.role;
  const avatarSrc = resolveAvatarSrc(rawAvatar, effectiveRole);
  const fallbackSrc = resolveAvatarSrc(null, effectiveRole);

  return (
    <div className={`salon-player ${playerPositionClass}`}>
      <img
        src={avatarSrc}
        alt=""
        onError={(e) => {
          if (e.currentTarget.dataset.fallbackApplied) return;
          e.currentTarget.dataset.fallbackApplied = "1";
          e.currentTarget.src = fallbackSrc;
        }}
      />
      <div className="salon-player-name">
        <strong>{player.pseudo}</strong>
        <span>
          {getPlayerStatusLabel(isPlayerHost, player.ready_flag, player.connected_flag)}
        </span>
      </div>
    </div>
  );
}

function SalonCommonGamePicker({
  isHost,
  commonGame,
  selectedGameId,
  games,
  gamesLoading,
  actionLoading,
  cursusStatus,
  salonDemoAll,
  onSelectGame,
}) {
  if (isHost) {
    return (
      <label className="salon-game-select-label" htmlFor="salon-common-game">
        <span>Choisis le jeu pour tout le salon</span>
        <select
          id="salon-common-game"
          value={selectedGameId || ""}
          disabled={gamesLoading || actionLoading || games.length === 0}
          onChange={(event) => {
            void onSelectGame(event.target.value);
          }}
        >
          <option value="">Sélectionner un jeu</option>
          {games.map((game) => {
            const unlocked = isSalonGameUnlocked(game.slug, cursusStatus, salonDemoAll);
            const prefix = unlocked ? "" : "🔒 ";
            const suffix = unlocked ? "" : " — Verrouillé";
            return (
              <option value={game.game_id} key={game.game_id} disabled={!unlocked}>
                {prefix}
                {game.name} ({game.min_players}-{game.max_players} joueurs)
                {suffix}
              </option>
            );
          })}
        </select>
      </label>
    );
  }
  if (commonGame) {
    return (
      <div className="salon-common-game-value">
        <strong>{commonGame.name}</strong>
      </div>
    );
  }
  return (
    <p className="salon-no-common-game">
      L&apos;hôte n&apos;a pas encore choisi de jeu.
    </p>
  );
}

function SalonOngoingBanner({
  gameName,
  canRejoin,
  isHost,
  actionLoading,
  onRejoin,
  onReset,
}) {
  return (
    <output className="salon-ongoing-banner">
      <span>
        ⚔️ Partie en cours : <strong>{gameName || "Mini-jeu"}</strong>
      </span>
      <div className="salon-ongoing-actions">
        {canRejoin && (
          <button
            type="button"
            className="salon-ongoing-rejoin"
            onClick={onRejoin}
            disabled={actionLoading}
          >
            ▶ Rejoindre la partie
          </button>
        )}
        {isHost && (
          <button
            type="button"
            className="salon-ongoing-reset"
            onClick={onReset}
            disabled={actionLoading}
          >
            ⏹ Débloquer le salon
          </button>
        )}
      </div>
    </output>
  );
}

function SalonPage() {
  const location = useLocation();
  const navigate = useNavigate();

  const { avatar, userId, token, isGuest, role } = useAuthStore();
  const room = location.state?.room || loadRoomSnapshot();

  const [sessionData, setSessionData] = useState(() =>
    room ? { ...room, invite_code: room.invite_code || room.code } : null,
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
  const [launchNotice, setLaunchNotice] = useState("");
  const [serverSummary, setServerSummary] = useState(null);
  const [salonDemoAll, setSalonDemoAll] = useState(false);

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
  const meInRoom = players.find((p) => Number(p.user_id) === Number(userId));
  const isMeReady = Boolean(meInRoom?.ready_flag);
  const hostPlayer = players.find((player) => player.role === "host");
  const commonGame = games.find(
    (game) => Number(game.game_id) === Number(sessionData?.game_id),
  );
  const hostName = hostPlayer?.pseudo || room?.host || "Hôte du salon";
  const displayedGameError = token
    ? gameError
    : "Connecte-toi avec un compte pour consulter les jeux.";
  const isGamesLoading = Boolean(token) && gamesLoading;

  const cursusStatus = useMemo(() => {
    const localRecords = loadPersonalRecords();
    const demoUnlocks = loadTierDemoUnlocks();
    const bossDevUnlocked = loadBossDevUnlock();
    return computeCursusUnlockStatus(
      serverSummary,
      localRecords,
      demoUnlocks,
      bossDevUnlocked,
    );
  }, [serverSummary]);

  const canUseRealtimeChat = Boolean(token && !isGuest && sessionId);
  const effectiveChatConnected = canUseRealtimeChat && chatConnected;
  const effectiveChatStatusMessage = canUseRealtimeChat
    ? chatStatusMessage
    : "Connecte-toi avec un compte utilisateur pour utiliser le chat.";
  useEffect(() => {
    if (!token || isGuest || !isHost) return undefined;
    let active = true;
    void fetchMyRecordsSummary(token).then((res) => {
      if (active && res?.records) {
        setServerSummary(res.records);
      }
    });
    return () => {
      active = false;
    };
  }, [token, isGuest, isHost]);

  const navigateToGame = useCallback(
    (launchPayload) => {
      if (!launchPayload?.route) return;
      saveActiveMultiplayerContext(launchPayload);
      navigate(launchPayload.route, {
        state: { multiplayer: launchPayload },
      });
    },
    [navigate],
  );

  const applySyncedSnapshot = useCallback(
    (snapshot) => {
      if (!snapshot) return;
      if (snapshot.status === "finished") {
        clearAllMultiplayerStorage();
        navigate("/multijoueur", { replace: true });
        return;
      }
      setSessionData(snapshot);
      saveRoomSnapshot(snapshot);
      if (snapshot.status === "waiting") {
        clearActiveMultiplayerContext();
      }
      setSyncError("");
    },
    [navigate],
  );

  // Chargement initial + filet de sécurité REST + synchro Socket.IO (salon & chat)
  useEffect(() => {
    if (!canUseRealtimeChat) return undefined;

    let active = true;
    const syncOnce = async () => {
      const result = await fetchMultiplayerSession(token, sessionId);
      if (!active) return;
      if (result.success) {
        applySyncedSnapshot(result.data);
      } else {
        clearAllMultiplayerStorage();
        navigate("/multijoueur", { replace: true });
      }
    };
    void syncOnce();

    const interval = window.setInterval(() => {
      void syncOnce();
    }, 4000);

    const handleWindowFocus = () => {
      void syncOnce();
    };
    window.addEventListener("focus", handleWindowFocus);

    let socket = null;
    try {
      socket = connectSocket();
    } catch (err) {
      const msg = err?.message || "Connexion Socket.IO impossible.";
      window.setTimeout(() => {
        if (active) setSyncError(msg);
      }, 0);
      return () => {
        active = false;
        window.clearInterval(interval);
      };
    }

    const joinSalonRoom = () => {
      socket.emit("join_room", { session_id: sessionId }, (ack) => {
        if (!active) return;

        if (ack?.success) {
          setChatConnected(true);
          setChatStatusMessage("");
          setChatError("");
          if (ack.session) {
            applySyncedSnapshot(ack.session);
          }
          if (Array.isArray(ack.chat_history) && ack.chat_history.length > 0) {
            setChatMessages((prev) => mergeChatMessages(prev, ack.chat_history));
          }
        } else {
          setChatConnected(false);
          setChatStatusMessage(
            ack?.error || "Impossible de rejoindre le chat du salon.",
          );
          if (ack?.error) setSyncError(ack.error);
        }
      });
    };

    const handleConnect = () => {
      if (active) joinSalonRoom();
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
      if (!active || !snapshot || Number(snapshot.session_id) !== Number(sessionId)) {
        return;
      }
      applySyncedSnapshot(snapshot);
    };
    const handleChatHistory = (payload) => {
      if (!active || !payload || Number(payload.session_id) !== Number(sessionId)) {
        return;
      }
      if (!Array.isArray(payload.messages) || payload.messages.length === 0) return;
      setChatMessages((prev) => mergeChatMessages(prev, payload.messages));
    };
    const handleChatMessage = (rawMessage) => {
      if (!active || !rawMessage || Number(rawMessage.session_id) !== Number(sessionId)) {
        return;
      }
      const normalized = normalizeChatMessage(rawMessage);
      if (!normalized) return;
      setChatMessages((prev) => mergeChatMessages(prev, normalized));
      if (shouldIncrementUnread(normalized, chatOpenRef.current, userId)) {
        setUnreadCount((count) => count + 1);
      }
    };
    const handleGameStarted = (payload) => {
      if (!active || Number(payload?.session_id) !== Number(sessionId)) return;
      navigateToGame(payload);
    };

    socket.on("connect", handleConnect);
    socket.on("disconnect", handleDisconnect);
    socket.on("connect_error", handleConnectError);
    socket.on("room_state", handleRoomState);
    socket.on("chat_history", handleChatHistory);
    socket.on("chat_message", handleChatMessage);
    socket.on("game_started", handleGameStarted);

    if (socket.connected) {
      joinSalonRoom();
    }

    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("focus", handleWindowFocus);
      socket.off("connect", handleConnect);
      socket.off("disconnect", handleDisconnect);
      socket.off("connect_error", handleConnectError);
      socket.off("room_state", handleRoomState);
      socket.off("chat_history", handleChatHistory);
      socket.off("chat_message", handleChatMessage);
      socket.off("game_started", handleGameStarted);
    };
  }, [canUseRealtimeChat, token, sessionId, userId, navigateToGame, applySyncedSnapshot, navigate]);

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
        if (active) setGameError("Impossible de charger les jeux.");
      } finally {
        if (active) setGamesLoading(false);
      }
    };
    void loadGames();
    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    if (settingsOpen && settingsDialogRef.current && !settingsDialogRef.current.open) {
      settingsDialogRef.current.showModal();
    }
  }, [settingsOpen]);

  const closeSettings = () => {
    if (settingsDialogRef.current?.open) {
      settingsDialogRef.current.close();
    }
    setSettingsOpen(false);
  };

  const selectCommonGame = async (gameId) => {
    if (!isHost || !gameId || actionLoading) return;
    const chosenGame = games.find((g) => Number(g.game_id) === Number(gameId));
    if (chosenGame && !isSalonGameUnlocked(chosenGame.slug, cursusStatus, salonDemoAll)) {
      setGameError(
        `Le jeu "${chosenGame.name}" est verrouillé dans ton cursus. Complète les épreuves précédentes ou clique sur Déverrouiller (Démo).`,
      );
      return;
    }
    setActionLoading(true);
    setGameError("");
    setLaunchNotice("");

    try {
      const result = await selectMultiplayerGame(token, sessionId, Number(gameId));
      if (!result.success) {
        setGameError(result.error);
        return;
      }
      setSessionData(result.data);
      getSocket()?.emit("room_game_updated", { session_id: sessionId });
    } catch {
      setGameError("Impossible de modifier le jeu du salon.");
    } finally {
      setActionLoading(false);
    }
  };

  const toggleReady = () => {
    const socket = getSocket();
    if (!socket || !sessionId) return;
    socket.emit("room_ready_toggle", { session_id: sessionId, ready: !isMeReady });
  };

  const launchGame = () => {
    if (!isHost || !sessionData?.game_id || actionLoading) return;
    setLaunchNotice("");
    const socket = getSocket();
    if (!socket?.connected) {
      setLaunchNotice("Connexion temps réel non établie. Recharge la page.");
      return;
    }
    setActionLoading(true);
    socket.emit("room_launch_game", { session_id: sessionId }, (ack) => {
      setActionLoading(false);
      if (ack && !ack.success) {
        setLaunchNotice(ack.error || "Impossible de lancer la partie.");
      }
    });
  };

  const rejoinOngoingGame = () => {
    const payload = buildLaunchPayloadFromSession({
      ...sessionData,
      game_route: sessionData?.game_route || commonGame?.route,
      game_slug: sessionData?.game_slug || commonGame?.slug,
    });
    if (payload) {
      navigateToGame(payload);
    }
  };

  const resetOngoingMatch = () => {
    if (!isHost || !sessionId || actionLoading) return;
    const socket = getSocket();
    if (!socket?.connected) {
      setSyncError("Connexion temps réel non établie. Recharge la page.");
      return;
    }
    setActionLoading(true);
    setLaunchNotice("");
    socket.emit("room_return_salon", { session_id: sessionId }, (ack) => {
      setActionLoading(false);
      if (ack && !ack.success && ack.error) {
        setSyncError(ack.error);
      } else {
        clearActiveMultiplayerContext();
      }
    });
  };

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
      const activeSocket = getSocket();
      await emitLeaveRoomWithAck(activeSocket, sessionId);
      clearAllMultiplayerStorage();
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
      },
    );
  };

  const isOngoingMatch = sessionData?.status === "in_progress";
  const launchTitle = getLaunchTitle(
    isHost,
    sessionData?.game_id,
    players.length,
    sessionData?.status,
  );
  const canHostLaunch =
    isHost &&
    !isOngoingMatch &&
    Boolean(sessionData?.game_id) &&
    players.length >= 2 &&
    !actionLoading;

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
          {commonGame && (
            <span className="salon-hud-game-pill">{commonGame.name}</span>
          )}
        </div>

        {syncError && (
          <p className="salon-sync-error" role="alert">
            {syncError}
          </p>
        )}

        {isOngoingMatch && (
          <SalonOngoingBanner
            gameName={commonGame?.name || sessionData?.game_name}
            canRejoin={Boolean(sessionData?.game_route || commonGame?.route)}
            isHost={isHost}
            actionLoading={actionLoading}
            onRejoin={rejoinOngoingGame}
            onReset={resetOngoingMatch}
          />
        )}

        {players.map((player, index) => (
          <SalonPlayerSeat
            key={player.user_id}
            player={player}
            index={index}
            players={players}
            userId={userId}
            avatar={avatar}
            role={role}
          />
        ))}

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

        <div className="salon-launch-area">
          {launchNotice && (
            <output className="salon-launch-notice">{launchNotice}</output>
          )}

          {!isHost && (
            <button
              className={`salon-ready-button ${isMeReady ? "is-ready" : ""}`}
              type="button"
              onClick={toggleReady}
            >
              {isMeReady ? "✓ Prêt !" : "Je suis prêt"}
            </button>
          )}

          <button
            className="salon-launch-button"
            type="button"
            disabled={!canHostLaunch}
            onClick={launchGame}
            title={launchTitle}
          >
            <span aria-hidden="true">▶</span>{" "}
            {actionLoading ? "Lancement..." : "Lancer"}
          </button>
        </div>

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
                  <h2 id="salon-settings-title">Paramètres du serveur</h2>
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
                    {isHost && (
                      <button
                        type="button"
                        onClick={() => {
                          setGameError("");
                          setSalonDemoAll((prev) => !prev);
                        }}
                        className={`salon-demo-unlock-btn ${salonDemoAll ? "is-active" : ""}`}
                        title="Déverrouiller tous les jeux du salon pour la démo"
                      >
                        {salonDemoAll ? "✓ Déverrouillé (Démo)" : "🔓 Déverrouiller (Démo)"}
                      </button>
                    )}
                  </div>

                  <SalonCommonGamePicker
                    isHost={isHost}
                    commonGame={commonGame}
                    selectedGameId={sessionData?.game_id}
                    games={games}
                    gamesLoading={gamesLoading}
                    actionLoading={actionLoading}
                    cursusStatus={cursusStatus}
                    salonDemoAll={salonDemoAll}
                    onSelectGame={selectCommonGame}
                  />

                  {isGamesLoading && (
                    <p className="salon-no-common-game">Chargement des jeux...</p>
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
                  Seul l&apos;hôte du salon peut modifier le jeu commun.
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
