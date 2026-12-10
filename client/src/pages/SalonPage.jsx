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

function isSalonGameUnlocked(slug, cursusStatus, salonDemoAll) {
  if (salonDemoAll) return true;
  if (slug === "ihm-clash") return Boolean(cursusStatus?.but2Unlocked);
  if (slug === "plongee") return Boolean(cursusStatus?.but3Unlocked);
  if (slug === "boss-final") return Boolean(cursusStatus?.boss?.unlocked);
  return true;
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
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [launchNotice, setLaunchNotice] = useState("");
  const [serverSummary, setServerSummary] = useState(null);
  const [salonDemoAll, setSalonDemoAll] = useState(false);

  const settingsDialogRef = useRef(null);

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

  // Chargement initial + synchro Socket.IO temps réel
  useEffect(() => {
    if (!token || isGuest || !sessionId) return undefined;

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
      };
    }

    const onRoomState = (snapshot) => {
      if (!active || !snapshot || Number(snapshot.session_id) !== Number(sessionId)) {
        return;
      }
      applySyncedSnapshot(snapshot);
    };
    const onChatHistory = (payload) => {
      if (active && Array.isArray(payload?.messages)) {
        setChatMessages(payload.messages);
      }
    };
    const onChatMessage = (msg) => {
      if (!active || !msg?.id) return;
      setChatMessages((prev) =>
        prev.some((m) => m.id === msg.id) ? prev : [...prev.slice(-49), msg],
      );
    };
    const onGameStarted = (payload) => {
      if (!active || Number(payload?.session_id) !== Number(sessionId)) return;
      navigateToGame(payload);
    };

    const joinActiveRoom = () => {
      socket.emit("join_room", { session_id: sessionId }, (ack) => {
        if (!active) return;
        if (ack && !ack.success && ack.error) {
          setSyncError(ack.error);
        }
      });
    };

    socket.on("room_state", onRoomState);
    socket.on("room_chat_history", onChatHistory);
    socket.on("room_chat_message", onChatMessage);
    socket.on("game_started", onGameStarted);
    socket.on("connect", joinActiveRoom);
    if (socket.connected) joinActiveRoom();

    return () => {
      active = false;
      socket.off("room_state", onRoomState);
      socket.off("room_chat_history", onChatHistory);
      socket.off("room_chat_message", onChatMessage);
      socket.off("game_started", onGameStarted);
      socket.off("connect", joinActiveRoom);
    };
  }, [token, isGuest, sessionId, navigateToGame, applySyncedSnapshot, navigate]);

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
      getSocket()?.emit("leave_room", { session_id: sessionId });
      const result = await leaveMultiplayerSession(token, sessionId);
      if (!result.success) {
        setSyncError(result.error);
        return;
      }
      clearAllMultiplayerStorage();
      navigate("/multijoueur");
    } catch {
      setSyncError("Impossible de quitter le salon.");
    } finally {
      setActionLoading(false);
    }
  };

  const sendChatMessage = (event) => {
    event.preventDefault();
    const text = chatDraft.trim();
    if (!text) return;
    const socket = getSocket();
    if (socket?.connected) {
      socket.emit("room_chat_send", { session_id: sessionId, text }, (ack) => {
        if (ack && !ack.success && ack.error) setSyncError(ack.error);
      });
    }
    setChatDraft("");
  };

  let commonGameDisplay;
  if (isHost) {
    commonGameDisplay = (
      <label className="salon-game-select-label" htmlFor="salon-common-game">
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
          {games.map((game) => {
            const unlocked = isSalonGameUnlocked(game.slug, cursusStatus, salonDemoAll);
            return (
              <option value={game.game_id} key={game.game_id} disabled={!unlocked}>
                {unlocked ? "" : "🔒 "}
                {game.name} ({game.min_players}-{game.max_players} joueurs)
                {unlocked ? "" : " — Verrouillé"}
              </option>
            );
          })}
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
        L&apos;hôte n&apos;a pas encore choisi de jeu.
      </p>
    );
  }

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
          <div className="salon-ongoing-banner" role="status">
            <span>
              ⚔️ Partie en cours :{" "}
              <strong>{commonGame?.name || sessionData?.game_name || "Mini-jeu"}</strong>
            </span>
            <div className="salon-ongoing-actions">
              {(sessionData?.game_route || commonGame?.route) && (
                <button
                  type="button"
                  className="salon-ongoing-rejoin"
                  onClick={rejoinOngoingGame}
                  disabled={actionLoading}
                >
                  ▶ Rejoindre la partie
                </button>
              )}
              {isHost && (
                <button
                  type="button"
                  className="salon-ongoing-reset"
                  onClick={resetOngoingMatch}
                  disabled={actionLoading}
                >
                  ⏹ Débloquer le salon
                </button>
              )}
            </div>
          </div>
        )}

        {players.map((player, index) => {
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
            <div
              className={`salon-player ${playerPositionClass}`}
              key={player.user_id}
            >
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
                  {isPlayerHost ? "Hôte" : player.ready_flag ? "✓ Prêt" : "En attente"}
                </span>
              </div>
            </div>
          );
        })}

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
              <p className="salon-chat-empty">La conversation commence ici.</p>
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

                  {commonGameDisplay}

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
