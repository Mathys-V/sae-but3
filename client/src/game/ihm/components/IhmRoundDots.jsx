/**
 * Pastilles de progression des manches dans le HUD de L'Œil Critique.
 * Affiche en temps réel l'état de chaque manche (réussie, piège, en cours, à venir).
 */
export default function IhmRoundDots({ totalRounds, currentRoundIndex, history }) {
  const historyByRound = new Map(history.map((item) => [item.round - 1, item]));
  const indices = Array.from({ length: totalRounds }, (_, i) => i);

  return (
    <div
      className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-gray-800/80"
      aria-label={`Progression : manche ${currentRoundIndex + 1} sur ${totalRounds}`}
    >
      {indices.map((idx) => {
        const record = historyByRound.get(idx);
        let dotClass = "bg-gray-800 border-gray-700";
        let title = `Manche ${idx + 1} (à venir)`;

        if (record) {
          dotClass = record.isCorrect
            ? "bg-emerald-500 border-emerald-300 shadow-[0_0_6px_rgba(16,185,129,0.7)]"
            : "bg-rose-500 border-rose-300 shadow-[0_0_6px_rgba(244,63,94,0.7)]";
          title = `Manche ${idx + 1} : ${record.isCorrect ? "Réussie" : "Piège"}`;
        } else if (idx === currentRoundIndex) {
          dotClass = "bg-amber-400 border-amber-200 animate-pulse scale-110";
          title = `Manche ${idx + 1} (en cours)`;
        }

        return (
          <span
            key={`round-dot-${idx + 1}`}
            title={title}
            className={`w-3 h-3 rounded-sm border transition-all ${dotClass}`}
          />
        );
      })}
    </div>
  );
}
