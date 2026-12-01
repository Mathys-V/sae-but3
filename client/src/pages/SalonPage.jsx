import { useEffect, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuthStore } from "../store/authStore.js";
import { ressourcesBUT } from "../data/ressources.js";
import deskImage from "../assets/desk.png";
import doorImage from "../assets/door.png";
import classroomBackground from "../assets/backgrounds/classroombg.jpg";
import "./SalonPage.css";

const ROOM_STORAGE_KEY = "evil_multiplayer_room";
const ROOM_SETTINGS_STORAGE_KEY = "evil_multiplayer_settings_";
const GAME_OPTIONS = Object.values(ressourcesBUT)
  .flat()
  .filter((course) => course.gameKey && course.path)
  .map((course) => ({
    id: course.gameKey,
    name: course.tag || course.nom,
    icon: course.spriteIcon,
  }));

function readStoredRoom() {
  try {
    const raw = sessionStorage.getItem(ROOM_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function readRoomSettings(roomCode) {
  if (!roomCode) return null;
  try {
    const raw = localStorage.getItem(`${ROOM_SETTINGS_STORAGE_KEY}${roomCode}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function SalonPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, role, avatar, userId } = useAuthStore();
  const room = location.state?.room || readStoredRoom();
  const [chatOpen, setChatOpen] = useState(false);
  const [chatDraft, setChatDraft] = useState("");
  const [chatMessages, setChatMessages] = useState([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [launchNotice, setLaunchNotice] = useState(false);
  const [commonGameKey, setCommonGameKey] = useState(
    () => readRoomSettings(room?.code)?.gameKey || room?.commonGameKey || "",
  );

  const isAdmin = room?.mode === "create" || role === "admin";
  const commonGame = GAME_OPTIONS.find((game) => game.id === commonGameKey);
  const seatIndex = Math.abs(Number(userId) || (user || "").length) % 3;
  const leaveRoom = () => {
    try {
      sessionStorage.removeItem(ROOM_STORAGE_KEY);
    } catch {
      // La navigation reste possible si le stockage est indisponible.
    }
    navigate("/multijoueur");
  };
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
  const selectCommonGame = (gameKey) => {
    setCommonGameKey(gameKey);
    if (!room?.code) return;
    try {
      localStorage.setItem(
        `${ROOM_SETTINGS_STORAGE_KEY}${room.code}`,
        JSON.stringify({ gameKey }),
      );
    } catch (error) {
      console.warn("Impossible de sauvegarder le jeu commun du salon.", error);
    }
  };

  useEffect(() => {
    if (!room?.code) return undefined;
    const storageKey = `${ROOM_SETTINGS_STORAGE_KEY}${room.code}`;
    const syncRoomSettings = (event) => {
      if (event.key !== storageKey) return;
      try {
        const settings = event.newValue ? JSON.parse(event.newValue) : null;
        setCommonGameKey(settings?.gameKey || "");
      } catch {
        setCommonGameKey("");
      }
    };
    window.addEventListener("storage", syncRoomSettings);
    return () => window.removeEventListener("storage", syncRoomSettings);
  }, [room?.code]);

  if (!room?.code) return <Navigate to="/multijoueur" replace />;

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
            aria-label="Afficher les paramètres du serveur"
            title="Paramètres du serveur"
          />
        </div>
        <div className="salon-room-code-hud">
          <span>Code du salon : </span>
          <strong>{room.code}</strong>
        </div>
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
          onClick={leaveRoom}
          aria-label="Quitter le salon par la porte"
        >
          <img className="salon-door-image" src={doorImage} alt="" />
        </button>
        <div className="salon-launch-area">
          {launchNotice && (
            <p className="salon-launch-notice" role="status">
              Le lancement multijoueur sera bientôt disponible.
            </p>
          )}
          <button
            className="salon-launch-button"
            type="button"
            onClick={() => setLaunchNotice(true)}
            title="Le lancement multijoueur sera bientôt disponible"
          >
            <span aria-hidden="true">▶</span> Lancer
          </button>
        </div>

        {settingsOpen && (
          <div
            className="salon-settings-scrim"
            onClick={() => setSettingsOpen(false)}
          >
            <section
              className="salon-settings-panel"
              role="dialog"
              aria-modal="true"
              aria-labelledby="salon-settings-title"
              onClick={(event) => event.stopPropagation()}
            >
              <header className="salon-settings-header">
                <div>
                  <p>Configuration du salon</p>
                  <h2 id="salon-settings-title">Paramètres du serveur</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  aria-label="Fermer les paramètres"
                >
                  ×
                </button>
              </header>
              <div className="salon-settings-content">
                <dl className="salon-settings-meta">
                  <div>
                    <dt>Code du salon</dt>
                    <dd>{room.code}</dd>
                  </div>
                  <div>
                    <dt>Hôte</dt>
                    <dd>{room.host || "Hôte du salon"}</dd>
                  </div>
                  <div>
                    <dt>Capacité</dt>
                    <dd>4 joueurs</dd>
                  </div>
                </dl>
                <div className="salon-common-game-setting">
                  <div className="salon-setting-title-row">
                    <div>
                      <p>Règle de la partie</p>
                      <h3>Jeu commun</h3>
                    </div>
                  </div>
                  {isAdmin ? (
                    <label
                      className="salon-game-select-label"
                      htmlFor="salon-common-game"
                    >
                      Choisis le jeu pour tout le salon
                      <select
                        id="salon-common-game"
                        value={commonGameKey}
                        onChange={(event) =>
                          selectCommonGame(event.target.value)
                        }
                      >
                        <option value="">Sélectionner un jeu</option>
                        {GAME_OPTIONS.map((game) => (
                          <option value={game.id} key={game.id}>
                            {game.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : commonGame ? (
                    <div className="salon-common-game-value">
                      {commonGame.icon && <img src={commonGame.icon} alt="" />}
                      <strong>{commonGame.name}</strong>
                    </div>
                  ) : (
                    <p className="salon-no-common-game">
                      L’admin n’a pas encore choisi de jeu.
                    </p>
                  )}
                </div>
              </div>
              {isAdmin ? null : (
                <footer className="salon-settings-footer">
                  "Tu peux consulter ces paramètres, seul l’admin peut les
                  modifier."
                </footer>
              )}
            </section>
          </div>
        )}

        <div
          className={`salon-player ${isAdmin ? "salon-player-teacher" : `salon-player-student salon-seat-${seatIndex}`}`}
        >
          <img
            src={`/assets/ui/Barre-de-Navigation/Icones_profil/${avatar || (isAdmin ? "Icon48" : "Icon1")}.png`}
            alt=""
          />
          <div className="salon-player-name">
            <strong>{user || "Invité"}</strong>
            <span>{isAdmin ? "Admin" : null}</span>
          </div>
        </div>
      </section>
    </main>
  );
}

export default SalonPage;
