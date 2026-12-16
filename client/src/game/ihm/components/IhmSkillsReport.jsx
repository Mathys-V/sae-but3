/**
 * Calcule le rang ergonomique débloqué à la fin de l'audit selon le taux de réussite.
 */
function computeRank(ratio) {
  if (ratio >= 0.9) {
    return {
      title: "Architecte IHM",
      icon: "👑",
      badgeClass: "bg-amber-950/90 border-amber-500 text-amber-300",
      subtitle: "Maîtrise exceptionnelle des standards RGAA, WCAG et micro-design !",
    };
  }
  if (ratio >= 0.75) {
    return {
      title: "Designer UX Senior",
      icon: "🏆",
      badgeClass: "bg-emerald-950/90 border-emerald-500 text-emerald-300",
      subtitle: "Très bon œil ergonomique, seuls quelques micro-détails vous échappent.",
    };
  }
  if (ratio >= 0.5) {
    return {
      title: "Intégrateur Web",
      icon: "🎯",
      badgeClass: "bg-sky-950/90 border-sky-500 text-sky-300",
      subtitle: "Bonnes bases solides — révisez vos erreurs pour franchir le cap Senior.",
    };
  }
  return {
    title: "Apprenti UI",
    icon: "🧭",
    badgeClass: "bg-purple-950/90 border-purple-500 text-purple-300",
    subtitle: "Une première partie formatrice ! Relancez le mode révision pour progresser vite.",
  };
}

/**
 * Agrège les résultats par catégorie pédagogique pour afficher un bilan de compétences.
 */
function buildCategoryStats(history) {
  const map = new Map();
  for (const item of history) {
    const label = item.categoryLabel || "Ergonomie Générale";
    const entry = map.get(label) || { label, total: 0, correct: 0 };
    entry.total += 1;
    if (item.isCorrect) entry.correct += 1;
    map.set(label, entry);
  }
  return Array.from(map.values()).sort((a, b) => a.correct / a.total - b.correct / b.total);
}

function barColorClass(pct) {
  if (pct >= 80) return "bg-emerald-500";
  if (pct >= 50) return "bg-amber-500";
  return "bg-rose-500";
}

/**
 * Bilan de compétences ergonomiques, rang débloqué et bouton "Réviser mes erreurs"
 * affichés à la fin d'une session de L'Œil Critique.
 */
export default function IhmSkillsReport({ history, isReviewMode, onReviewMistakes }) {
  const total = history.length || 1;
  const correctCount = history.filter((h) => h.isCorrect).length;
  const ratio = correctCount / total;
  const rank = computeRank(ratio);
  const categories = buildCategoryStats(history);
  const failedIds = history
    .filter((h) => !h.isCorrect && h.sourceId)
    .map((h) => h.sourceId);

  return (
    <div className="space-y-4 text-left">
      {/* Rang ergonomique débloqué */}
      <div className={`p-4 rounded border-2 flex items-center gap-3.5 ${rank.badgeClass}`}>
        <span className="text-3xl shrink-0" aria-hidden="true">
          {rank.icon}
        </span>
        <div>
          <div className="text-[11px] font-mono uppercase opacity-80">
            {isReviewMode ? "Bilan de révision" : "Rang ergonomique débloqué"}
          </div>
          <div className="text-lg font-bold tracking-wide uppercase">
            {rank.title} ({Math.round(ratio * 100)}%)
          </div>
          <p className="text-xs text-gray-200 mt-0.5">{rank.subtitle}</p>
        </div>
      </div>

      {/* Jauges de maîtrise par compétence */}
      {categories.length > 0 && (
        <div className="p-4 bg-gray-950/85 border border-gray-800 rounded space-y-3">
          <div className="text-xs font-mono font-bold text-amber-300 uppercase">
            📊 Maîtrise par axe de compétence
          </div>
          <div className="space-y-2.5">
            {categories.map((cat) => {
              const pct = Math.round((cat.correct / cat.total) * 100);
              return (
                <div key={cat.label} className="space-y-1">
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-gray-200 font-medium">{cat.label}</span>
                    <span className="font-mono text-gray-300">
                      {cat.correct}/{cat.total} ({pct}%)
                    </span>
                  </div>
                  <div className="w-full h-2.5 bg-gray-900 border border-gray-800 rounded overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${barColorClass(pct)}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Bouton de révision ciblée des erreurs */}
      {failedIds.length > 0 && typeof onReviewMistakes === "function" && (
        <button
          type="button"
          onClick={() => onReviewMistakes(failedIds)}
          className="pixel-btn w-full !bg-emerald-700 hover:!bg-emerald-600 !border-emerald-400 !text-white !font-sans font-bold text-sm py-3"
        >
          🔁 RÉVISER UNIQUEMENT MES {failedIds.length} ERREUR{failedIds.length > 1 ? "S" : ""}
        </button>
      )}
    </div>
  );
}
