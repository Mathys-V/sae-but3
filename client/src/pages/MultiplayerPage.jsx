import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuthStore } from "../store/authStore.js";
import "./MultiplayerPage.css";

const ROOM_STORAGE_KEY = "evil_multiplayer_room";

function createRoomCode() {
  return `EV-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

function MultiplayerPage() {
  const navigate = useNavigate();
  const { user, role } = useAuthStore();
  const [roomCode, setRoomCode] = useState("");
  const [error, setError] = useState("");

  const enterRoom = (code, mode) => {
    const room = {
      code,
      mode,
      host: mode === "create" ? user || "Invité" : null,
    };
    try {
      sessionStorage.setItem(ROOM_STORAGE_KEY, JSON.stringify(room));
    } catch {
      // L'état de navigation suffit pour cette session si le stockage est indisponible.
    }
    navigate("/salon", { state: { room } });
  };

  const handleJoin = (event) => {
    event.preventDefault();
    const code = roomCode.trim().toUpperCase();
    if (code.length < 4) {
      setError("Saisis un code de salon valide (4 caractères minimum). ");
      return;
    }
    enterRoom(code, "join");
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
            onClick={() => enterRoom(createRoomCode(), "create")}
          >
            Créer un salon
          </button>
        </section>

        <section className="multiplayer-card">
          <div className="multiplayer-card-icon" aria-hidden="true">
            ⌕
          </div>
          <p className="multiplayer-eyebrow">Tu as reçu un code</p>
          <h2>Rejoindre un salon</h2>
          <p>Entre le code communiqué par la personne qui a créé le salon.</p>
          <form className="multiplayer-join-form" onSubmit={handleJoin}>
            <label htmlFor="multiplayer-room-code">Code du salon</label>
            <input
              id="multiplayer-room-code"
              autoComplete="off"
              maxLength={12}
              placeholder="Ex. EV-A2B4"
              value={roomCode}
              onChange={(event) => {
                setRoomCode(event.target.value.toUpperCase());
                setError("");
              }}
            />
            {error && (
              <p className="multiplayer-error" role="alert">
                {error}
              </p>
            )}
            <button type="submit" className="multiplayer-primary">
              Rejoindre le salon
            </button>
          </form>
        </section>
      </div>
    </main>
  );
}

export default MultiplayerPage;
