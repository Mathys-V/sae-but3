const ADWARE_TEMPLATES = [
  {
    title: "60_ECTS_GRATUITS.exe",
    badge: "CADEAU DU JURY",
    headline: "FÉLICITATIONS ! Vous êtes le 404e étudiant !",
    body: "Cliquez ci-dessous pour valider instantanément votre diplôme sans soutenance.",
    cta: "TÉLÉCHARGER MON 20/20",
    accentBorder: "border-amber-400",
    headerBg: "bg-gradient-to-r from-amber-700 to-rose-700",
    ctaClass: "bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-300",
  },
  {
    title: "ALERTE_CROUS.dll",
    badge: "CRITIQUE",
    headline: "STOCK DE CAFÉ ÉTUDIANT À 0 % !",
    body: "Votre session va être ajournée d'office si vous ne renouvelez pas votre abonnement.",
    cta: "PAYER 999 EVILCOINS",
    accentBorder: "border-rose-500",
    headerBg: "bg-gradient-to-r from-rose-800 to-red-700",
    ctaClass: "bg-amber-500 hover:bg-amber-400 text-slate-950 border-amber-200",
  },
  {
    title: "DOYEN_TOOLBAR_v4.msi",
    badge: "MISE À JOUR ENT",
    headline: "Votre navigateur manque de pop-ups administratives",
    body: "Installez l'extension obligatoire pour accéder aux notes de R3.01.",
    cta: "ACCEPTER & REDÉMARRER",
    accentBorder: "border-cyan-400",
    headerBg: "bg-gradient-to-r from-indigo-800 to-cyan-700",
    ctaClass: "bg-cyan-500 hover:bg-cyan-400 text-slate-950 border-cyan-200",
  },
  {
    title: "JURY_URGENCE_LIVE.bat",
    badge: "SPONSORISÉ",
    headline: "Le Doyen veut voir votre maquette A/B !",
    body: "47 failles WCAG détectées sur votre écran. Corrigez en 1 clic !",
    cta: "LANCER L'ANTI-AJOURNEMENT",
    accentBorder: "border-fuchsia-400",
    headerBg: "bg-gradient-to-r from-fuchsia-800 to-purple-800",
    ctaClass: "bg-rose-500 hover:bg-rose-400 text-white border-rose-200",
  },
  {
    title: "SUJET_EXAMEN_FUITE.pdf.exe",
    badge: "EXCLU AMPHI",
    headline: "Téléchargez le corrigé officiel de l'audit !",
    body: "Garanti sans faute (ou presque). Offre valable 3 secondes !",
    cta: "OUVRIR LE CORRIGÉ",
    accentBorder: "border-lime-400",
    headerBg: "bg-gradient-to-r from-emerald-800 to-teal-700",
    ctaClass: "bg-lime-400 hover:bg-lime-300 text-slate-950 border-lime-100",
  },
];

const ANCHOR_SLOTS = [
  { top: 8, left: 6 },
  { top: 16, left: 52 },
  { top: 38, left: 26 },
  { top: 22, left: 16 },
  { top: 44, left: 54 },
  { top: 10, left: 32 },
  { top: 50, left: 8 },
];

function buildPopupInstance(seedIdx, slotIdx, moving) {
  const tpl = ADWARE_TEMPLATES[seedIdx % ADWARE_TEMPLATES.length];
  const slot = ANCHOR_SLOTS[slotIdx % ANCHOR_SLOTS.length];
  return {
    id: `adw_${Date.now()}_${seedIdx}_${slotIdx}_${Math.floor(Math.random() * 9999)}`,
    ...tpl,
    topPct: slot.top,
    leftPct: slot.left,
    moving,
  };
}

/**
 * Construit les malwares visuels superposés aux maquettes A/B selon la progression.
 */
export function createAdwareStateForAudit(validatedCount) {
  if (validatedCount <= 0) {
    return {
      popups: [buildPopupInstance(0, 0, false), buildPopupInstance(1, 1, false)],
      cookieWall: false,
      blackoutSide: null,
    };
  }
  if (validatedCount === 1) {
    return {
      popups: [buildPopupInstance(1, 0, false), buildPopupInstance(2, 1, false)],
      cookieWall: true,
      blackoutSide: null,
    };
  }
  if (validatedCount === 2) {
    return {
      popups: [
        buildPopupInstance(0, 0, false),
        buildPopupInstance(3, 1, false),
        buildPopupInstance(2, 2, false),
      ],
      cookieWall: false,
      blackoutSide: Math.random() < 0.5 ? "A" : "B",
    };
  }
  if (validatedCount === 3) {
    return {
      popups: [
        buildPopupInstance(2, 0, true),
        buildPopupInstance(4, 1, true),
        buildPopupInstance(1, 2, true),
      ],
      cookieWall: true,
      blackoutSide: null,
    };
  }
  return {
    popups: [
      buildPopupInstance(0, 0, true),
      buildPopupInstance(1, 1, true),
      buildPopupInstance(3, 2, true),
      buildPopupInstance(4, 3, true),
    ],
    cookieWall: true,
    blackoutSide: Math.random() < 0.5 ? "A" : "B",
  };
}

/**
 * Piège Hydre : cliquer sur un gros bouton appât génère 2 nouveaux pop-ups malveillants !
 */
export function spawnHydraPopups(currentCount) {
  const base = Math.max(0, currentCount);
  const firstSlot = Math.floor(Math.random() * ANCHOR_SLOTS.length);
  return [
    buildPopupInstance(base + 1, firstSlot, true),
    buildPopupInstance(base + 3, (firstSlot + 2) % ANCHOR_SLOTS.length, true),
  ];
}
