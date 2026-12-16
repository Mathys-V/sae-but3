import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuthStore } from "../../../store/authStore.js";
import Leaderboard from "../../../components/Leaderboard.jsx";
import BossSpriteAvatar from "./BossSpriteAvatar.jsx";

function SoloSetupPanel({ user, avatar, onStartSolo }) {
  return (
    <div className="bg-[#1b2236] border-2 border-[#b58c3c] p-5 text-center space-y-4">
      <div className="flex items-center justify-center gap-3">
        <img
          src={`/assets/ui/Barre-de-Navigation/Icones_profil/${avatar || "Icon1"}.png`}
          alt="Avatar joueur"
          className="w-11 h-11 pixelated border-2 border-[#d4a74a] bg-[#121726]"
        />
        <div className="text-left">
          <p className="font-vcr text-xs text-amber-300 uppercase">Candidat</p>
          <p className="font-bold text-sm text-white">{user || "Étudiant"}</p>
        </div>
      </div>

      <p className="text-xs text-slate-300 leading-relaxed max-w-lg mx-auto">
        Affrontez les 4 phases du Doyen 404 (<strong>2 400 PV</strong>) : Blackjack B.U.T. 1, Audit sous Sabotage B.U.T. 2, Amphi Inondé B.U.T. 3, puis Duel Finale de Soutenance.
      </p>

      <button
        type="button"
        onClick={() => onStartSolo()}
        className="pixel-btn-rpg-gold w-full sm:w-auto px-8 py-3 text-sm"
      >
        ⚔️ COMMENCER LA SOUTENANCE SOLO !
      </button>
    </div>
  );
}

function CoopRedirectPanel({ canJoin }) {
  const navigate = useNavigate();

  return (
    <div className="bg-[#1b2236] border-2 border-[#9e7b36]/80 p-5 text-center space-y-4">
      <div className="space-y-1">
        <span className="text-2xl">🎓</span>
        <h3 className="font-vcr text-sm text-amber-200 font-bold">
          SOUTENANCE CO-OP EN SALON (2 À 4 ÉTUDIANTS)
        </h3>
        <p className="text-xs text-slate-300 max-w-lg mx-auto leading-relaxed">
          Lancez l&apos;examen final en équipe depuis un salon temps réel : PV du Doyen scalés jusqu&apos;à <strong>5 700 PV</strong>, Sceaux &amp; Audits collectifs, sabotage Adware croisé, ciblage alterné et réanimation Co-op <strong>[E]</strong> !
        </p>
      </div>

      {canJoin ? (
        <button
          type="button"
          onClick={() => navigate("/multijoueur")}
          className="pixel-btn-rpg-gold px-8 py-3 text-sm"
        >
          🚪 CRÉER OU REJOINDRE UN SALON →
        </button>
      ) : (
        <div className="space-y-2.5">
          <p className="text-xs text-amber-300 font-vcr">
            Un compte connecté (hors invité) est requis pour jouer en Co-op.
          </p>
          <button
            type="button"
            onClick={() => navigate("/connexionMCJV")}
            className="pixel-btn-rpg px-6 py-2.5 text-xs"
          >
            SE CONNECTER / CRÉER UN COMPTE
          </button>
        </div>
      )}
    </div>
  );
}

export default function BossBriefingAndLobby({
  onStartSolo,
  leaderboardRefreshKey,
}) {
  const { user, avatar, token, isGuest } = useAuthStore();
  const [modeTab, setModeTab] = useState("solo");
  const canJoin = Boolean(token) && !isGuest;

  return (
    <div className="space-y-6 max-w-4xl mx-auto animate-fade-in">
      <div className="pixel-rpg-panel p-6 space-y-6">
        <div className="text-center border-b border-[#b58c3c]/45 pb-4">
          <span className="font-vcr text-xs uppercase tracking-widest text-amber-300">
            🎓 Épreuve Finale du B.U.T. Informatique
          </span>
          <h1 className="font-alagard text-3xl sm:text-5xl text-amber-200 tracking-wider mt-1">
            Le Doyen 404 — Grand Examen
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 mt-1 font-sans">
            Affrontez Le Doyen 404 dans le Grand Amphithéâtre pour obtenir votre diplôme.
          </p>
        </div>

        <BossSpriteAvatar
          frameIndex={3}
          quote="Vous croyez mériter le diplôme du B.U.T. ? Entrez dans l'Amphithéâtre et prouvez-le !"
        />

        <div className="pt-2 border-t border-[#b58c3c]/45 space-y-4">
          <div className="flex justify-center gap-2">
            <button
              type="button"
              onClick={() => setModeTab("solo")}
              className={`pixel-tab-rpg ${modeTab === "solo" ? "active" : ""}`}
            >
              <span>👤</span>
              <span>MODE SOLO</span>
            </button>
            <button
              type="button"
              onClick={() => setModeTab("multi")}
              className={`pixel-tab-rpg ${modeTab === "multi" ? "active" : ""}`}
            >
              <span>👥</span>
              <span>CO-OP MULTIJOUEUR (2–4 J)</span>
            </button>
          </div>

          {modeTab === "solo" ? (
            <SoloSetupPanel user={user} avatar={avatar} onStartSolo={onStartSolo} />
          ) : (
            <CoopRedirectPanel canJoin={canJoin} />
          )}
        </div>
      </div>

      <Leaderboard
        gameId="boss-final"
        title="Classement Mondial — Boss Final (Le Doyen 404)"
        compact
        refreshKey={leaderboardRefreshKey}
      />
    </div>
  );
}
