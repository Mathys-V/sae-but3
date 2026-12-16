// client/src/game/ihm/components/IhmMultiLobby.jsx
import { useNavigate } from "react-router-dom";
import { useAuthStore } from "../../../store/authStore";

/**
 * Redirige l'utilisateur vers le vrai système de salons (/multijoueur → /salon)
 * qui orchestre la synchronisation Socket.IO et le deck commun sur 15 manches.
 */
export default function IhmMultiLobby() {
  const navigate = useNavigate();
  const { token, isGuest } = useAuthStore();
  const canJoin = Boolean(token) && !isGuest;

  return (
    <div className="max-w-xl mx-auto space-y-5 font-sans pt-2">
      <div className="pixel-panel p-6 space-y-5 text-center border-2 border-cyan-600/70">
        <div className="space-y-1">
          <h2 className="text-xl font-bold text-cyan-300 uppercase tracking-wider font-sans">
            ARÈNE MULTIJOUEUR (2 À 4 JOUEURS)
          </h2>
          <p className="text-xs text-gray-300 leading-relaxed">
            Affrontez vos camarades en temps réel depuis un salon de classe :{" "}
            <strong>15 manches identiques</strong>,{" "}
            <strong>votes secrets</strong>,{" "}
            <strong>Pression d&apos;Audit 6s</strong> dès le 1er œil et{" "}
            <strong>Final Sprint ×1.5</strong> sur les 3 dernières manches !
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-left text-[11px] font-mono">
          <div className="p-2.5 bg-slate-900/90 border border-slate-700 rounded">
            <p className="text-amber-300 font-bold">⚡ Pression 6s</p>
            <p className="text-slate-300 mt-0.5">
              Le 1er bon vote réduit le chrono des autres à 6s.
            </p>
          </div>
          <div className="p-2.5 bg-slate-900/90 border border-slate-700 rounded">
            <p className="text-rose-300 font-bold">🛡️ Anti-Spam -40</p>
            <p className="text-slate-300 mt-0.5">
              Un clic faux au hasard coûte 40 pts (plancher 0).
            </p>
          </div>
          <div className="p-2.5 bg-slate-900/90 border border-slate-700 rounded">
            <p className="text-emerald-300 font-bold">💡 1 Indice max</p>
            <p className="text-slate-300 mt-0.5">
              X-Ray disponible 1 fois sans bonus de vitesse.
            </p>
          </div>
        </div>

        {canJoin ? (
          <button
            type="button"
            onClick={() => navigate("/multijoueur")}
            className="pixel-btn w-full !py-3 !bg-red-700 hover:!bg-red-600 !text-white !font-sans font-bold text-sm"
          >
            🚪 REJOINDRE OU CRÉER UN SALON MULTIJOUEUR →
          </button>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-amber-300 font-mono">
              Un compte connecté (hors invité) est requis pour entrer dans un
              salon temps réel.
            </p>
            <button
              type="button"
              onClick={() => navigate("/connexionMCJV")}
              className="pixel-btn w-full !py-2.5 !bg-amber-700 hover:!bg-amber-600 !text-white !font-sans font-bold text-xs"
            >
              SE CONNECTER / CRÉER UN COMPTE
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
