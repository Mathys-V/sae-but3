const VIEWPORT_DIAGNOSTIC_TAGS = {
  mobile: { pass: "📱 375px fluide", fail: "📱 Débordement / tassé" },
  tablet: { pass: "💻 768px équilibré", fail: "💻 Proportions cassées" },
};

const DIAGNOSTIC_RULES = [
  {
    match: (scene, data) => scene.includes("contrast") || data.goodContrast !== undefined,
    pass: "WCAG AA ≥ 4.5:1",
    fail: "WCAG Échec < 3:1",
  },
  {
    match: (scene, data) => scene.includes("touch") || scene.includes("spacing") || data.touchSize !== undefined,
    pass: "Cible ≥ 44×44 px",
    fail: "Zone tactile < 32 px",
  },
  {
    match: (scene, data) => scene.includes("focus") || data.showFocus !== undefined,
    pass: ":focus-visible actif",
    fail: "Focus clavier invisible",
  },
  {
    match: (scene) => scene.includes("label") || scene.includes("form") || scene.includes("input"),
    pass: "Label & sémantique OK",
    fail: "Champ ambigu / sans repère",
  },
  {
    match: (scene) =>
      scene.includes("radius") ||
      scene.includes("optical") ||
      scene.includes("line_height") ||
      scene.includes("tracking"),
    pass: "Grille optique alignée",
    fail: "Déséquilibre micro-px",
  },
  {
    match: (scene) => scene.includes("alt"),
    pass: "alt descriptif RGAA",
    fail: "Alternative manquante",
  },
];

const DEFAULT_DIAGNOSTIC = {
  pass: "Standard ergonomique ✓",
  fail: "Friction UX détectée ✗",
};

/**
 * Calcule des annotations techniques "Rayon X / Inspecteur" post-réponse
 * à partir des métadonnées du composant et de la conformité de la variante.
 */
function buildDiagnosticTags(variant, isCorrect, targetViewport) {
  const { type = "", data = {} } = variant || {};
  const scene = data.scene || type;
  const tags = [];

  const viewportTag = VIEWPORT_DIAGNOSTIC_TAGS[targetViewport];
  if (viewportTag) {
    tags.push(isCorrect ? viewportTag.pass : viewportTag.fail);
  }

  const rule = DIAGNOSTIC_RULES.find((r) => r.match(scene, data)) || DEFAULT_DIAGNOSTIC;
  tags.push(isCorrect ? rule.pass : rule.fail);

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
