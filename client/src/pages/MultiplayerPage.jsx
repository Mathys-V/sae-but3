
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuthStore } from "../store/authStore.js";
import {
  createMultiplayerSession,
  fetchCurrentMultiplayerSession,
  joinMultiplayerSession,
  leaveMultiplayerSession,
} from "../services/api.js";
import {
  buildLaunchPayloadFromSession,
  clearAllMultiplayerStorage,
  loadRoomSnapshot,
  saveActiveMultiplayerContext,
  saveRoomSnapshot,
} from "../services/multiplayerSession.js";
import { getSocket } from "../services/socket.js";
import "./MultiplayerPage.css";

function MultiplayerPage() {
  const navigate = useNavigate();
  const { user, token, isGuest } = useAuthStore();
  const canUseMultiplayer = Boolean(token) && !isGuest;

  const [roomCode, setRoomCode] = useState("");
  const [error, setError] = useState("");
  const [loadingAction, setLoadingAction] = useState("");
  const [activeRoom, setActiveRoom] = useState(() =>
    canUseMultiplayer ? loadRoomSnapshot() : null,
  );

  useEffect(() => {
    if (!canUseMultiplayer) {
      return undefined;
    }
    let active = true;
    void fetchCurrentMultiplayerSession(token).then((result) => {
      if (!active || !result.success) return;
      const serverSession = result.data?.session || null;
      if (serverSession) {
        const saved = saveRoomSnapshot(serverSession);
        setActiveRoom(saved);
      } else {
        clearAllMultiplayerStorage();
        setActiveRoom(null);
      }
    });
    return () => {
      active = false;
    };
  }, [canUseMultiplayer, token]);

  const visibleActiveRoom = canUseMultiplayer ? activeRoom : null;

  // Enregistrer le véritable salon et ouvrir sa page
  const enterRoom = (session, mode) => {
    const hostPlayer = session.players?.find(
      (player) => player.role === "host",
    );

    const room = saveRoomSnapshot(session, {
      mode,
      host:
        mode === "create"
          ? user || hostPlayer?.pseudo || "Hôte"
          : hostPlayer?.pseudo || "Hôte",
    });

    navigate("/salon", { state: { room } });
  };

  const handleReturnToActiveRoom = () => {
    if (!activeRoom?.session_id) return;
    navigate("/salon", { state: { room: activeRoom } });
  };

  const handleRejoinOngoingGame = () => {
    const launchPayload = buildLaunchPayloadFromSession(activeRoom);
    if (!launchPayload) {
      handleReturnToActiveRoom();
      return;
    }
    saveActiveMultiplayerContext(launchPayload);
    navigate(launchPayload.route, { state: { multiplayer: launchPayload } });
  };

  const handleLeaveActiveRoom = async () => {
    if (!activeRoom?.session_id || !token || loadingAction !== "") return;
    setError("");
    setLoadingAction("leave");
    try {
      getSocket()?.emit("leave_room", { session_id: activeRoom.session_id });
      const result = await leaveMultiplayerSession(token, activeRoom.session_id);
      if (!result.success) {
        setError(result.error);
        return;
      }
      clearAllMultiplayerStorage();
      setActiveRoom(null);
    } finally {
      setLoadingAction("");
    }
  };

  // Créer un salon dans la base de données
  const handleCreate = async () => {
    if (!token) {
      setError("Connecte-toi avec un compte pour créer un salon.");
      return;
    }

    setError("");
    setLoadingAction("create");

    try {
      const result = await createMultiplayerSession(token, 4);

      if (!result.success) {
        setError(result.error);
        return;
      }

      enterRoom(result.data, "create");
    } finally {
      setLoadingAction("");
    }
  };

  // Rejoindre un salon existant dans la base de données
  const handleJoin = async (event) => {
    event.preventDefault();

    if (!token) {
      setError("Connecte-toi avec un compte pour rejoindre un salon.");
      return;
    }

    const code = roomCode.trim().toUpperCase();

    if (!code) {
      setError("Saisis le code du salon.");
      return;
    }

    setError("");
    setLoadingAction("join");

    try {
      const result = await joinMultiplayerSession(token, code);

      if (!result.success) {
        setError(result.error);
        return;
      }

      enterRoom(result.data, "join");
    } finally {
      setLoadingAction("");
    }
  };

  return (
    <main className="multiplayer-page">
      <header className="multiplayer-heading">
        <h1>Multijoueur</h1>
      </header>

      {!canUseMultiplayer && (
        <div className="multiplayer-error" role="status">
          Le multijoueur en temps réel nécessite un compte connecté (mode invité non autorisé).{" "}
          <Link to="/connexionMCJV" className="underline text-amber-300 font-bold">
            Se connecter / Créer un compte
          </Link>
        </div>
      )}

      {canUseMultiplayer && visibleActiveRoom?.session_id && (
        <section className="multiplayer-active-banner" aria-label="Salon actif">
          <div className="multiplayer-active-info">
            <span className="multiplayer-eyebrow">Salon actif détecté</span>
            <h2>
              Salon <strong>{visibleActiveRoom.invite_code || visibleActiveRoom.code}</strong>{" "}
              ({visibleActiveRoom.players?.length || 1}/{visibleActiveRoom.max_players || 4} joueurs)
            </h2>
            <p>
              {visibleActiveRoom.status === "in_progress"
                ? `Partie en cours : ${visibleActiveRoom.game_name || visibleActiveRoom.game_slug || "Mini-jeu"}`
                : "En attente dans la salle de classe."}
            </p>
          </div>
          <div className="multiplayer-active-actions">
            <button
              type="button"
              className="multiplayer-primary"
              onClick={handleReturnToActiveRoom}
              disabled={loadingAction !== ""}
            >
              ↩ Retourner dans le salon
            </button>
            {visibleActiveRoom.status === "in_progress" && visibleActiveRoom.game_route && (
              <button
                type="button"
                className="multiplayer-secondary"
                onClick={handleRejoinOngoingGame}
                disabled={loadingAction !== ""}
              >
                ▶ Rejoindre la partie
              </button>
            )}
            <button
              type="button"
              className="multiplayer-danger"
              onClick={() => {
                void handleLeaveActiveRoom();
              }}
              disabled={loadingAction !== ""}
            >
              {loadingAction === "leave" ? "Sortie..." : "Quitter ce salon"}
            </button>
          </div>
        </section>
      )}

      <div className="multiplayer-options">
        <section className="multiplayer-card">
          <div className="multiplayer-card-icon" aria-hidden="true">
            ＋
          </div>

          <p className="multiplayer-eyebrow">Tu invites la classe</p>
          <h2>Créer un salon</h2>

          <p>
            Un code sera généré pour que tes camarades puissent entrer dans la
            salle.
          </p>

          <button
            type="button"
            className="multiplayer-primary"
            onClick={handleCreate}
            disabled={loadingAction !== ""}
          >
            {loadingAction === "create" ? "Création..." : "Créer un salon"}
          </button>
        </section>

        <section className="multiplayer-card">
          <div className="multiplayer-card-icon" aria-hidden="true">
            ⌕
          </div>

          <p className="multiplayer-eyebrow">Tu as reçu un code</p>
          <h2>Rejoindre un salon</h2>

          <p>
            Entre le code communiqué par la personne qui a créé le salon.
          </p>

          <form className="multiplayer-join-form" onSubmit={handleJoin}>
            <label htmlFor="multiplayer-room-code">Code du salon</label>

            <input
              id="multiplayer-room-code"
              autoComplete="off"
              maxLength={25}
              placeholder="Ex. A2B4X9KQ"
              value={roomCode}
              disabled={loadingAction !== ""}
              onChange={(event) => {
                setRoomCode(event.target.value.toUpperCase());
                setError("");
              }}
            />

            <button
              type="submit"
              className="multiplayer-primary"
              disabled={loadingAction !== ""}
            >
              {loadingAction === "join"
                ? "Connexion..."
                : "Rejoindre le salon"}
            </button>
          </form>
        </section>
      </div>

      {error && (
        <p className="multiplayer-error" role="alert">
          {error}
        </p>
      )}
    </main>
  );
}

export default MultiplayerPage;
