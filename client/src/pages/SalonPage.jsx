import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuthStore } from "../store/authStore.js";
import deskImage from "../assets/desk.png";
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
  const { user, role, avatar, userId } = useAuthStore();
  const room = location.state?.room || readStoredRoom();

  if (!room?.code) return <Navigate to="/multijoueur" replace />;

  const isAdmin = room.mode === "create" || role === "admin";
  const seatIndex = Math.abs(Number(userId) || (user || "").length) % 3;
  const leaveRoom = () => {
    try {
      sessionStorage.removeItem(ROOM_STORAGE_KEY);
    } catch {
      // La navigation reste possible si le stockage est indisponible.
    }
    navigate("/multijoueur");
  };

  return (
    <main className="salon-page">
      <section className="salon-classroom" aria-label="Salle de classe du salon">
        <div className="salon-desk-overlay" aria-hidden="true">
          <img className="salon-desk-image" src={deskImage} alt="" />
          <span className="salon-desk-hotspot" />
        </div>
        <div className="salon-room-panel">
          <div>
            <p className="salon-room-eyebrow">Salon de classe</p>
            <h1>{room.code}</h1>
            <p>{room.mode === "create" ? "Salon créé" : "Salon rejoint"}</p>
          </div>
          <button type="button" onClick={leaveRoom}>Quitter la salle</button>
        </div>

        <div className={`salon-player ${isAdmin ? "salon-player-teacher" : `salon-player-student salon-seat-${seatIndex}`}`}>
          <img
            src={`/assets/ui/Barre-de-Navigation/Icones_profil/${avatar || (isAdmin ? "Icon48" : "Icon1")}.png`}
            alt=""
          />
          <div className="salon-player-name">
            <strong>{user || "Invité"}</strong>
            <span>{isAdmin ? "Professeur · Admin" : "Élève"}</span>
          </div>
        </div>
        <p className="salon-classroom-hint">
          {isAdmin ? "Tu es installé à la place du professeur." : "Tu es installé à une place d’élève."}
        </p>
      </section>
    </main>
  );
}

export default SalonPage;
