import BossSpriteAvatar from "./BossSpriteAvatar.jsx";

export default function BossDefeatModal({
  failedPhase,
  score,
  onRetryPhase4,
  onRestartFull,
  onBackToGames,
  backLabel = "← Retour à Mes jeux",
}) {
  const canRetryPhase4 = failedPhase === 4;

  return (
    <div className="pixel-rpg-panel p-6 sm:p-8 max-w-2xl mx-auto text-center space-y-6 animate-fade-in">
      <div className="space-y-1">
        <span className="font-vcr text-xs text-rose-300 uppercase tracking-widest">
          ❌ Échec à la Phase {failedPhase} / 4
        </span>
        <h2 className="font-alagard text-3xl sm:text-4xl text-rose-300">
          Session Ajournée !
        </h2>
        <p className="text-xs sm:text-sm text-slate-300">
          Score accumulé : <strong className="text-amber-200">{score} pts</strong>
        </p>
      </div>

      <BossSpriteAvatar
        frameIndex={3}
        quote={
          canRetryPhase4
            ? "Vous y étiez presque ! Voulez-vous repasser directement l'épreuve finale ou tout reprendre depuis le début ?"
            : "Mon tampon AJOURNÉ a eu raison de vous ! Reprenez votre souffle et retentez l'examen !"
        }
        compact
      />

      {canRetryPhase4 && (
        <div className="bg-[#1b2438] border-2 border-[#d4a74a] p-4 space-y-2">
          <p className="font-vcr text-xs text-amber-200">
            🏁 CHECKPOINT PHASE 4 DÉBLOQUÉ
          </p>
          <p className="text-xs text-slate-300">
            Vous pouvez reprendre directement le Combat 2D final avec +30s au chrono, ou recommencer tout le combat depuis la Phase 1 pour viser la Mention maximale.
          </p>
        </div>
      )}

      <div className="flex flex-col sm:flex-row flex-wrap justify-center gap-3 pt-2">
        {canRetryPhase4 && (
          <button
            type="button"
            onClick={onRetryPhase4}
            className="pixel-btn-rpg-gold px-6 py-3 text-sm"
          >
            🔄 Retenter uniquement la Phase 4 (+30s)
          </button>
        )}
        <button
          type="button"
          onClick={onRestartFull}
          className={`${canRetryPhase4 ? "pixel-btn-rpg" : "pixel-btn-rpg-gold"} px-6 py-3 text-sm`}
        >
          ⏮️ Recommencer tout le combat (Phase 1)
        </button>
        <button
          type="button"
          onClick={onBackToGames}
          className="pixel-btn-rpg px-5 py-3 text-sm"
        >
          {backLabel}
        </button>
      </div>
    </div>
  );
}
