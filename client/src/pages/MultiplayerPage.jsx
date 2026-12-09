
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuthStore } from "../store/authStore.js";
import {
  createMultiplayerSession,
  joinMultiplayerSession,
} from "../services/api.js";
import "./MultiplayerPage.css";

const ROOM_STORAGE_KEY = "evil_multiplayer_room";

function MultiplayerPage() {
  const navigate = useNavigate();
  const { user, token } = useAuthStore();

  const [roomCode, setRoomCode] = useState("");
  const [error, setError] = useState("");
  const [loadingAction, setLoadingAction] = useState("");

  // Enregistrer le véritable salon et ouvrir sa page
  const enterRoom = (session, mode) => {
    const hostPlayer = session.players?.find(
      (player) => player.role === "host"
    );

    const room = {
      code: session.invite_code,
      mode,
      host: mode === "create"
        ? user || hostPlayer?.pseudo || "Hôte"
        : hostPlayer?.pseudo || "Hôte",
      session_id: session.session_id,
      host_id: session.host_id,
      game_id: session.game_id,
      max_players: session.max_players,
      status: session.status,
      players: session.players || [],
    };

    try {
      sessionStorage.setItem(ROOM_STORAGE_KEY, JSON.stringify(room));
    } catch {
      // L'état de navigation suffit si le stockage est indisponible.
    }

    navigate("/salon", { state: { room } });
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
