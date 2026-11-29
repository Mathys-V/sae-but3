/**
 * Calcule des annotations techniques "Rayon X / Inspecteur" post-réponse
 * à partir des métadonnées du composant et de la conformité de la variante.
 */
function buildDiagnosticTags(variant, isCorrect, targetViewport) {
  const { type = "", data = {} } = variant || {};
  const scene = data.scene || type;
  const tags = [];

  if (targetViewport === "mobile") {
    tags.push(isCorrect ? "📱 375px fluide" : "📱 Débordement / tassé");
  } else if (targetViewport === "tablet") {
    tags.push(isCorrect ? "💻 768px équilibré" : "💻 Proportions cassées");
  }

  if (scene.includes("contrast") || data.goodContrast !== undefined) {
    tags.push(isCorrect ? "WCAG AA ≥ 4.5:1" : "WCAG Échec < 3:1");
  } else if (scene.includes("touch") || scene.includes("spacing") || data.touchSize !== undefined) {
    tags.push(isCorrect ? "Cible ≥ 44×44 px" : "Zone tactile < 32 px");
  } else if (scene.includes("focus") || data.showFocus !== undefined) {
    tags.push(isCorrect ? ":focus-visible actif" : "Focus clavier invisible");
  } else if (scene.includes("label") || scene.includes("form") || scene.includes("input")) {
    tags.push(isCorrect ? "Label & sémantique OK" : "Champ ambigu / sans repère");
  } else if (scene.includes("radius") || scene.includes("optical") || scene.includes("line_height") || scene.includes("tracking")) {
    tags.push(isCorrect ? "Grille optique alignée" : "Déséquilibre micro-px");
  } else if (scene.includes("alt")) {
    tags.push(isCorrect ? "alt descriptif RGAA" : "Alternative manquante");
  } else {
    tags.push(isCorrect ? "Standard ergonomique ✓" : "Friction UX détectée ✗");
  }

  return tags;
}

/**
 * Bandeau diagnostic "Rayon X" affiché UNIQUEMENT après validation du vote
 * pour révéler les critères techniques mesurés directement sur la maquette.
 */
export default function IhmXRayBadge({ variant, isCorrect, targetViewport }) {
  const tags = buildDiagnosticTags(variant, isCorrect, targetViewport);

  return (
    <div
      className={`px-3 py-1.5 border-t text-[11px] font-mono flex flex-wrap items-center justify-between gap-1.5 animate-fade-in ${
        isCorrect
          ? "bg-emerald-950/70 border-emerald-700/80 text-emerald-200"
          : "bg-rose-950/70 border-rose-700/80 text-rose-200"
      }`}
    >
      <span className="font-bold tracking-wider uppercase flex items-center gap-1">
        <span aria-hidden="true">🔬</span> X-RAY
      </span>
      <div className="flex flex-wrap gap-1.5">
        {tags.map((tag) => (
          <span
            key={tag}
            className={`px-1.5 py-0.5 rounded border ${
              isCorrect
                ? "bg-emerald-900/60 border-emerald-600/70 text-emerald-100"
                : "bg-rose-900/60 border-rose-600/70 text-rose-100"
            }`}
          >
            {tag}
          </span>
        ))}
      </div>
    </div>
  );
}
