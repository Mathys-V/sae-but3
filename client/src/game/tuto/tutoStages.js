export const TUTO_STAGE_ORDER = [
  "dialogue_intro",
  "phase_move",
  "dialogue_combat",
  "phase_combat",
  "dialogue_audit",
  "phase_audit",
  "dialogue_outro",
  "phase_portal",
  "completed",
];

export const DOYEN_TUTO_FRAMES = {
  0: { badge: "BIENVENUE ^_^", borderColor: "border-emerald-400" },
  1: { badge: "DÉMO MANETTE", borderColor: "border-sky-400" },
  2: { badge: "CLIN D'ŒIL", borderColor: "border-amber-400" },
  3: { badge: "BRAVO ★", borderColor: "border-yellow-300" },
};

const STAGE_PROGRESS_INDEX = {
  dialogue_intro: 1,
  phase_move: 1,
  dialogue_combat: 2,
  phase_combat: 2,
  dialogue_audit: 3,
  phase_audit: 3,
  dialogue_outro: 4,
  phase_portal: 4,
  completed: 4,
};

const KEY_LABELS = {
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
  Space: "Espace",
  Shift: "Shift",
  Control: "Ctrl",
  Enter: "Entrée",
  Escape: "Échap",
  Tab: "Tab",
  Backspace: "Retour",
  MouseLeft: "Clic G.",
  MouseRight: "Clic D.",
};

function formatKey(key) {
  if (!key) return "—";
  if (KEY_LABELS[key]) return KEY_LABELS[key];
  return key.length === 1 ? key.toUpperCase() : key;
}

export function formatTutoBindingPair(pair) {
  if (!pair) return "—";
  const parts = [pair.primary, pair.secondary].filter(Boolean).map(formatKey);
  return parts.length > 0 ? parts.join(" / ") : "—";
}

/**
 * Construit les répliques du Doyen 404 (Ton 1 : Showman malicieux & accueillant)
 * en injectant les vraies touches configurées par l'utilisateur.
 */
export function buildTutoDialogues(bindings) {
  const leftKey = formatTutoBindingPair(bindings?.general?.moveLeft);
  const rightKey = formatTutoBindingPair(bindings?.general?.moveRight);
  const jumpKey = formatTutoBindingPair(bindings?.boss?.jump);
  const shootKey = formatTutoBindingPair(bindings?.boss?.shoot);

  return {
    dialogue_intro: {
      frameIndex: 0,
      badge: "Épreuve 1 / 4 — Bienvenue",
      ctaLabel: "Tester mes déplacements →",
      lines: [
        "Bienvenue dans Evil MesCoursJV, jeune recrue du B.U.T. ! Je suis Le Doyen 404, gardien des serveurs… et examinateur de votre future Soutenance.",
        "Rassurez-vous : ici, pas d'amphi silencieux ni de partiel surprise à 8h du matin. Pour décrocher votre Diplôme, vous devrez simplement maîtriser 3 épreuves : le Casino des Probas, L'Œil Critique et L'Odyssée.",
        `Voyons d'abord si votre clavier répond ! Déplacez-vous avec [${leftKey}] / [${rightKey}] et sautez avec [${jumpKey}] sur les pupitres pour ramasser les 3 EvilCoins.`,
      ],
    },
    dialogue_combat: {
      frameIndex: 1,
      badge: "Épreuve 2 / 4 — Tir de précision",
      ctaLabel: "Activer les cibles →",
      lines: [
        "Impeccable ! Ces pièces dorées vous serviront à débloquer vos avatars dans les Options et à charger vos Super-Tirs ECTS lors de notre grand duel final.",
        "À présent, un réflexe essentiel pour dissiper les menaces sous l'océan comme en soutenance : le Tir directionnel !",
        `Utilisez [${shootKey}] (ou visez à la souris) pour neutraliser mes 2 mannequins de bug. Aucun risque de blessure, prenez le temps de viser !`,
      ],
    },
    dialogue_audit: {
      frameIndex: 2,
      badge: "Épreuve 3 / 4 — Esprit Critique",
      ctaLabel: "Voir le mini-test →",
      lines: [
        "Joli tir ! Rassurez-vous : les créatures de L'Odyssée et mes propres sorts en fin de cursus auront un peu plus de répartie… mais vous avez déjà le coup de main.",
        "Attention toutefois : un vrai informaticien ne se contente pas de courir et tirer. Il faut aussi garder l'œil critique face aux interfaces piégées et gérer le risque au Casino !",
        "Petit test amical avant d'ouvrir la suite : repérez et cliquez sur le bouton vraiment fiable dans le formulaire que je vais afficher.",
      ],
    },
    dialogue_outro: {
      frameIndex: 3,
      badge: "Épreuve 4 / 4 — Rentrée Validée",
      ctaLabel: "Aller au Portail Doré →",
      lines: [
        "Félicitations ! Vous avez déjoué le bouton racoleur — la règle d'or face à mes futurs adwares est comprise.",
        "Le portail entier s'ouvre à vous : explorez les jeux dans Mes jeux, jouez en Multijoueur, et quand les 3 sceaux seront brisés, revenez me voir pour votre Diplôme.",
        "Franchissez le Portail Doré qui vient d'apparaître à droite pour valider votre rentrée et empocher votre bourse de bienvenue !",
      ],
    },
  };
}

export function isDialogueStage(stage) {
  return (
    stage === "dialogue_intro" ||
    stage === "dialogue_combat" ||
    stage === "dialogue_audit" ||
    stage === "dialogue_outro"
  );
}

export function getNextTutoStage(currentStage) {
  const idx = TUTO_STAGE_ORDER.indexOf(currentStage);
  if (idx < 0 || idx >= TUTO_STAGE_ORDER.length - 1) {
    return "completed";
  }
  return TUTO_STAGE_ORDER[idx + 1];
}

export function getStageObjectiveMeta(stage, progress = {}) {
  const stepNumber = STAGE_PROGRESS_INDEX[stage] || 1;
  if (stage === "phase_move") {
    const coins = progress.coins || 0;
    return {
      stepNumber,
      totalSteps: 4,
      title: "Mouvement & Saut",
      hint: "Sautez sur les pupitres pour ramasser les 3 EvilCoins.",
      progressLabel: `EvilCoins ramassés : ${coins} / 3`,
    };
  }
  if (stage === "phase_combat") {
    const bugs = progress.targetsDestroyed || 0;
    return {
      stepNumber,
      totalSteps: 4,
      title: "Tir de précision",
      hint: "Visez et neutralisez les 2 mannequins de bug.",
      progressLabel: `Bugs neutralisés : ${bugs} / 2`,
    };
  }
  if (stage === "phase_audit") {
    return {
      stepNumber,
      totalSteps: 4,
      title: "Œil Critique (UX)",
      hint: "Choisissez le bouton honnête et évitez le piège publicitaire.",
      progressLabel: "Validation requise : 0 / 1",
    };
  }
  if (stage === "phase_portal" || stage === "completed") {
    return {
      stepNumber: 4,
      totalSteps: 4,
      title: stage === "completed" ? "Tutoriel terminé !" : "Portail de Sortie",
      hint:
        stage === "completed"
          ? "Votre inscription à EvilJV est validée."
          : "Rejoignez le Portail Doré à droite de la salle.",
      progressLabel: stage === "completed" ? "✓ Rentrée validée !" : "Portail ouvert à droite",
    };
  }
  return {
    stepNumber,
    totalSteps: 4,
    title: "Briefing du Doyen 404",
    hint: "Lisez les indications du Doyen ou cliquez sur Passer.",
    progressLabel: `Étape ${stepNumber} / 4 en attente`,
  };
}
