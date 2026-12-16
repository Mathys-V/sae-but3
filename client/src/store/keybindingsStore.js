import { create } from "zustand";
import { fetchUserSettings, saveUserSettings } from "../services/api.js";

const STORAGE_KEY = "evil_mescours_keybindings_v1";

/**
 * Définition complète des actions configurables par catégorie.
 * Chaque action dispose de 2 emplacements :
 * - primary   : touche principale (ex: ZQSD / Clic)
 * - secondary : touche alternative / mode 100 % clavier sans souris
 */
export const KEYBINDING_SCHEMA = [
  {
    category: "general",
    title: "Touches Générales",
    subtitle: "Communes à tous les mini-jeux et à la navigation clavier",
    actions: [
      { id: "moveUp", label: "Haut / Monter" },
      { id: "moveDown", label: "Bas / Descendre" },
      { id: "moveLeft", label: "Gauche" },
      { id: "moveRight", label: "Droite" },
      { id: "confirm", label: "Valider / Confirmer" },
      { id: "pause", label: "Pause / Fermer" },
      { id: "mute", label: "Couper / Rétablir le son" },
    ],
  },
  {
    category: "plongee",
    title: "L'Odyssée (Plongée)",
    subtitle: "Combat, dash sous-marin et accès rapides en mer",
    actions: [
      { id: "attack", label: "Attaquer au harpon", allowMouse: true },
      { id: "dash", label: "Dash sous-marin" },
      { id: "interact", label: "Interagir (Tonneau / Marchand)" },
      { id: "sosRespawn", label: "Réapparaître au bateau (Bulle SOS)" },
      { id: "shop", label: "Ouvrir la Boutique" },
      { id: "bestiary", label: "Ouvrir le Bestiaire" },
    ],
  },
  {
    category: "ihm",
    title: "L'Œil Critique (IHM Clash)",
    subtitle: "Raccourcis de vote et navigation des manches",
    actions: [
      { id: "selectA", label: "Choisir l'Interface A" },
      { id: "selectB", label: "Choisir l'Interface B" },
      { id: "nextRound", label: "Manche suivante" },
    ],
  },
  {
    category: "boss",
    title: "Le Doyen 404 (Boss Final)",
    subtitle: "Phases 2D : saut, dash d'esquive, tir directionnel et Super-Tir ECTS",
    actions: [
      { id: "shoot", label: "Tirer / Parer l'Orbe Doré", allowMouse: true },
      { id: "jump", label: "Sauter / Double-saut" },
      { id: "dash", label: "Dash d'esquive", allowMouse: true },
      { id: "special", label: "Super-Tir ECTS (3 pièces)" },
    ],
  },
];

export const DEFAULT_KEYBINDINGS = {
  general: {
    moveUp: { primary: "z", secondary: "ArrowUp" },
    moveDown: { primary: "s", secondary: "ArrowDown" },
    moveLeft: { primary: "q", secondary: "ArrowLeft" },
    moveRight: { primary: "d", secondary: "ArrowRight" },
    confirm: { primary: "Enter", secondary: "Space" },
    pause: { primary: "Escape", secondary: "p" },
    mute: { primary: "m", secondary: null },
  },
  plongee: {
    attack: { primary: "MouseLeft", secondary: "j" },
    dash: { primary: "Space", secondary: "Shift" },
    interact: { primary: "e", secondary: "k" },
    sosRespawn: { primary: "r", secondary: "Backspace" },
    shop: { primary: "b", secondary: "Tab" },
    bestiary: { primary: "n", secondary: "i" },
  },
  ihm: {
    selectA: { primary: "a", secondary: "ArrowLeft" },
    selectB: { primary: "b", secondary: "ArrowRight" },
    nextRound: { primary: "Enter", secondary: "Space" },
    toggleXRay: { primary: "x", secondary: "r" },
  },
  boss: {
    shoot: { primary: "MouseLeft", secondary: "j" },
    jump: { primary: "Space", secondary: "z" },
    dash: { primary: "Shift", secondary: "MouseRight" },
    special: { primary: "e", secondary: "k" },
  },
};

export const KEYBINDING_PRESETS = {
  azerty: DEFAULT_KEYBINDINGS,
  keyboardOnly: {
    general: {
      moveUp: { primary: "z", secondary: "ArrowUp" },
      moveDown: { primary: "s", secondary: "ArrowDown" },
      moveLeft: { primary: "q", secondary: "ArrowLeft" },
      moveRight: { primary: "d", secondary: "ArrowRight" },
      confirm: { primary: "Enter", secondary: "Space" },
      pause: { primary: "Escape", secondary: "p" },
      mute: { primary: "m", secondary: null },
    },
    plongee: {
      attack: { primary: "j", secondary: "Enter" },
      dash: { primary: "Space", secondary: "Shift" },
      interact: { primary: "e", secondary: "k" },
      sosRespawn: { primary: "r", secondary: "Backspace" },
      shop: { primary: "b", secondary: "Tab" },
      bestiary: { primary: "n", secondary: "i" },
    },
    ihm: {
      selectA: { primary: "ArrowLeft", secondary: "a" },
      selectB: { primary: "ArrowRight", secondary: "b" },
      nextRound: { primary: "Enter", secondary: "Space" },
      toggleXRay: { primary: "x", secondary: "r" },
    },
    boss: {
      shoot: { primary: "j", secondary: "Enter" },
      jump: { primary: "Space", secondary: "z" },
      dash: { primary: "Shift", secondary: "l" },
      special: { primary: "e", secondary: "k" },
    },
  },
  qwerty: {
    general: {
      moveUp: { primary: "w", secondary: "ArrowUp" },
      moveDown: { primary: "s", secondary: "ArrowDown" },
      moveLeft: { primary: "a", secondary: "ArrowLeft" },
      moveRight: { primary: "d", secondary: "ArrowRight" },
      confirm: { primary: "Enter", secondary: "Space" },
      pause: { primary: "Escape", secondary: "p" },
      mute: { primary: "m", secondary: null },
    },
    plongee: {
      attack: { primary: "MouseLeft", secondary: "j" },
      dash: { primary: "Space", secondary: "Shift" },
      interact: { primary: "e", secondary: "k" },
      sosRespawn: { primary: "r", secondary: "Backspace" },
      shop: { primary: "b", secondary: "Tab" },
      bestiary: { primary: "n", secondary: "i" },
    },
    ihm: {
      selectA: { primary: "a", secondary: "ArrowLeft" },
      selectB: { primary: "b", secondary: "ArrowRight" },
      nextRound: { primary: "Enter", secondary: "Space" },
      toggleXRay: { primary: "x", secondary: "r" },
    },
    boss: {
      shoot: { primary: "MouseLeft", secondary: "j" },
      jump: { primary: "Space", secondary: "w" },
      dash: { primary: "Shift", secondary: "MouseRight" },
      special: { primary: "e", secondary: "k" },
    },
  },
};

function migrateLegacyBossBindings(bossCandidate) {
  if (!bossCandidate) return bossCandidate;
  const legacyDashSpace = bossCandidate.dash?.primary === "Space";
  const legacyJumpKey = bossCandidate.jump?.primary === "z" || bossCandidate.jump?.primary === "w";
  if (!legacyDashSpace || !legacyJumpKey) return bossCandidate;
  return {
    ...bossCandidate,
    jump: { ...DEFAULT_KEYBINDINGS.boss.jump },
    dash: { ...DEFAULT_KEYBINDINGS.boss.dash },
  };
}

function mergeWithDefaults(candidate) {
  const result = {};
  for (const section of KEYBINDING_SCHEMA) {
    const cat = section.category;
    const rawCategory = cat === "boss" ? migrateLegacyBossBindings(candidate?.[cat]) : candidate?.[cat];
    result[cat] = {};
    for (const action of section.actions) {
      const def = DEFAULT_KEYBINDINGS[cat][action.id];
      const incoming = rawCategory?.[action.id];
      result[cat][action.id] = {
        primary: incoming && "primary" in incoming ? incoming.primary : def.primary,
        secondary: incoming && "secondary" in incoming ? incoming.secondary : def.secondary,
      };
    }
  }
  return result;
}

function loadLocalKeybindings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return mergeWithDefaults(null);
    return mergeWithDefaults(JSON.parse(raw));
  } catch {
    return mergeWithDefaults(null);
  }
}

function persistLocalKeybindings(bindings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(bindings));
  } catch {
    /* ignore storage quota */
  }
}

/**
 * Convertit un KeyboardEvent DOM en identifiant canonique stable.
 * @param {KeyboardEvent} e
 * @returns {string|null}
 */
export function normalizeKeyboardEvent(e) {
  if (!e) return null;
  if (e.code === "Space" || e.key === " ") return "Space";
  if (e.key === "Shift" || e.code === "ShiftLeft" || e.code === "ShiftRight") return "Shift";
  if (e.key === "Control" || e.code === "ControlLeft" || e.code === "ControlRight") return "Control";
  if (e.key === "Enter") return "Enter";
  if (e.key === "Escape") return "Escape";
  if (e.key === "Tab") return "Tab";
  if (e.key === "Backspace") return "Backspace";
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
    return e.key;
  }
  if (typeof e.key === "string" && e.key.length === 1) {
    return e.key.toLowerCase();
  }
  return e.key || null;
}

const KEY_LABELS = {
  MouseLeft: "Clic G.",
  MouseRight: "Clic D.",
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
};

/**
 * Formate un identifiant de touche canonique pour l'affichage utilisateur.
 * @param {string|null} key
 * @returns {string}
 */
export function formatKeyLabel(key) {
  if (!key) return "—";
  if (KEY_LABELS[key]) return KEY_LABELS[key];
  return key.length === 1 ? key.toUpperCase() : key;
}

/**
 * Convertit une touche canonique en identifiant compatible Kaplay.
 * Retourne null pour les boutons souris (gérés à part).
 * @param {string|null} key
 * @returns {string|null}
 */
export function toKaplayKey(key) {
  if (!key || key === "MouseLeft" || key === "MouseRight") return null;
  const map = {
    ArrowUp: "up",
    ArrowDown: "down",
    ArrowLeft: "left",
    ArrowRight: "right",
    Space: "space",
    Shift: "shift",
    Control: "control",
    Enter: "enter",
    Escape: "escape",
    Tab: "tab",
    Backspace: "backspace",
  };
  return map[key] || key.toLowerCase();
}

/**
 * Vérifie si un KeyboardEvent DOM correspond à l'une des 2 colonnes d'une action.
 * @param {KeyboardEvent} e
 * @param {{ primary: string|null, secondary: string|null }|undefined} pair
 * @returns {boolean}
 */
export function matchesDomKey(e, pair) {
  if (!pair) return false;
  const normalized = normalizeKeyboardEvent(e);
  if (!normalized) return false;
  return normalized === pair.primary || normalized === pair.secondary;
}

/**
 * Retourne les touches Kaplay clavier (sans doublons) assignées à une action.
 * @param {object} bindings
 * @param {string} category
 * @param {string} actionId
 * @returns {string[]}
 */
export function getActionKaplayKeys(bindings, category, actionId) {
  const pair = bindings?.[category]?.[actionId];
  if (!pair) return [];
  const keys = [toKaplayKey(pair.primary), toKaplayKey(pair.secondary)].filter(Boolean);
  return [...new Set(keys)];
}

/**
 * Indique si une action accepte le bouton souris donné ("MouseLeft" ou "MouseRight").
 */
export function actionUsesMouse(bindings, category, actionId, mouseKey = "MouseLeft") {
  const pair = bindings?.[category]?.[actionId];
  if (!pair) return false;
  return pair.primary === mouseKey || pair.secondary === mouseKey;
}

/**
 * Formate un résumé court (ex: "Clic G. / J") pour les barres d'aide en jeu.
 */
export function formatBindingPair(pair) {
  if (!pair) return "—";
  const parts = [pair.primary, pair.secondary].filter(Boolean).map(formatKeyLabel);
  return parts.length > 0 ? parts.join(" / ") : "—";
}

export const useKeybindingsStore = create((set, get) => ({
  bindings: loadLocalKeybindings(),
  syncStatus: "local", // "local" | "saving" | "synced" | "error"

  setBinding: (category, actionId, slot, keyValue, token = null) => {
    const current = get().bindings;
    const next = {
      ...current,
      [category]: {
        ...current[category],
        [actionId]: {
          ...current[category][actionId],
          [slot]: keyValue,
        },
      },
    };
    persistLocalKeybindings(next);
    set({ bindings: next, syncStatus: token ? "saving" : "local" });
    if (token) {
      void get().pushToServer(token, next);
    }
  },

  applyPreset: (presetName, token = null) => {
    const preset = KEYBINDING_PRESETS[presetName] || DEFAULT_KEYBINDINGS;
    const next = mergeWithDefaults(preset);
    persistLocalKeybindings(next);
    set({ bindings: next, syncStatus: token ? "saving" : "local" });
    if (token) {
      void get().pushToServer(token, next);
    }
  },

  resetDefaults: (token = null) => {
    get().applyPreset("azerty", token);
  },

  pushToServer: async (token, explicitBindings = null) => {
    if (!token) {
      set({ syncStatus: "local" });
      return false;
    }
    const payload = explicitBindings || get().bindings;
    set({ syncStatus: "saving" });
    const res = await saveUserSettings(token, {
      control_scheme: "custom",
      keybindings: payload,
    });
    if (res?.success) {
      set({ syncStatus: "synced" });
      return true;
    }
    set({ syncStatus: "local" });
    return false;
  },

  syncFromServer: async (token) => {
    if (!token) return;
    const remote = await fetchUserSettings(token);
    if (remote?.keybindings) {
      const merged = mergeWithDefaults(remote.keybindings);
      persistLocalKeybindings(merged);
      set({ bindings: merged, syncStatus: "synced" });
    } else {
      // Première connexion avec des préférences locales déjà configurées : on les remonte en BDD
      await get().pushToServer(token, get().bindings);
    }
  },
}));
