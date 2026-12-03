import Leaderboard from "../../../components/Leaderboard.jsx";
import { formatSpeedrunTime } from "../../../utils/personalRecords.js";
import { downloadDiplomaPng } from "../diplomaCanvasExport.js";
import BossSpriteAvatar from "./BossSpriteAvatar.jsx";

export default function BossDiplomaModal({
  pseudo,
  score,
  timeSeconds,
  mention,
  evilCoinsReward,
  isFirstGraduation,
  isNewRecord,
  leaderboardRefreshKey,
  onReplay,
  onBackToGames,
}) {
  return (
    <div className="pixel-rpg-panel p-6 sm:p-8 max-w-3xl mx-auto text-center space-y-6 animate-fade-in">
      <div className="space-y-2">
        <div className="inline-block px-4 py-1.5 bg-[#36270e] border-2 border-[#facc15] text-amber-200 font-vcr text-xs sm:text-sm font-bold animate-stamp">
          🎓 DIPLÔMÉ DU B.U.T. INFORMATIQUE !
        </div>
        <h2 className="font-alagard text-3xl sm:text-5xl text-amber-200 tracking-wide">
          Soutenance Validée !
        </h2>
        <p className="text-xs sm:text-sm text-slate-200 font-sans">
          Félicitations <strong className="text-amber-300">{pseudo || "Étudiant"}</strong>, vous avez triomphé des 4 épreuves et vaincu Le Doyen 404 !
        </p>
      </div>

      <BossSpriteAvatar
        frameIndex={4}
        quote="Système 404 hors service… Vous avez prouvé votre valeur sur tout le cursus. Bienvenue chez les diplômés !"
        compact
      />

      {isNewRecord && (
        <div className="inline-block px-3 py-1 bg-emerald-950/90 border border-emerald-400 text-emerald-200 font-vcr text-xs font-bold">
          🏆 NOUVEAU RECORD PERSONNEL !
        </div>
      )}

      {/* Statistiques de diplôme */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#171f33] border-2 border-[#b58c3c] p-4">
        <div>
          <span className="font-vcr text-[11px] text-slate-300 uppercase">Mention du Jury</span>
          <p className="font-bold text-lg text-amber-200 mt-1" style={{ color: mention.color }}>
            {mention.label}
          </p>
        </div>
        <div>
          <span className="font-vcr text-[11px] text-slate-300 uppercase">Score Final</span>
          <p className="font-vcr text-2xl font-bold text-emerald-300 mt-1">{score} pts</p>
        </div>
        <div>
          <span className="font-vcr text-[11px] text-slate-300 uppercase">Chrono Examen</span>
          <p className="font-vcr text-2xl font-bold text-cyan-300 mt-1">
            {formatSpeedrunTime(timeSeconds)}
          </p>
        </div>
      </div>

      <div className="bg-[#2b2214] border-2 border-[#d4a74a] p-3 flex flex-wrap items-center justify-center gap-2 text-sm font-vcr text-amber-200">
        <span>
          {isFirstGraduation
            ? "🎁 Récompense de Première Diplomation :"
            : "🎁 Bonus de Réussite :"}
        </span>
        <span className="font-bold text-white">+{evilCoinsReward} Coins</span>
        <span>• Badge permanent 🎓 débloqué sur votre profil !</span>
      </div>

      <div className="flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={() =>
            downloadDiplomaPng({
              pseudo,
              mention: mention.label,
              score,
              timeSeconds,
            })
          }
          className="pixel-btn-rpg-gold px-5 py-2.5 text-sm"
        >
          📜 Télécharger mon Diplôme (PNG)
        </button>
        <button
          type="button"
          onClick={onReplay}
          className="pixel-btn-rpg px-5 py-2.5 text-sm"
        >
          🔄 Rejouer l&apos;examen
        </button>
        <button
          type="button"
          onClick={onBackToGames}
          className="pixel-btn-rpg px-5 py-2.5 text-sm"
        >
          🏠 Retour à Mes jeux
        </button>
      </div>

      <div className="text-left">
        <Leaderboard
          gameId="boss-final"
          title="Classement Mondial — Boss Final (Le Doyen 404)"
          compact
          refreshKey={leaderboardRefreshKey}
        />
      </div>
    </div>
  );
}
