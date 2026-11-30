import { useEffect, useState } from "react";
import {
  KEYBINDING_PRESETS,
  KEYBINDING_SCHEMA,
  formatKeyLabel,
  normalizeKeyboardEvent,
  useKeybindingsStore,
} from "../store/keybindingsStore.js";
import { useAuthStore } from "../store/authStore.js";

function bindingsMatchPreset(bindings, preset) {
  for (const section of KEYBINDING_SCHEMA) {
    const cat = section.category;
    for (const act of section.actions) {
      const a = bindings?.[cat]?.[act.id];
      const b = preset?.[cat]?.[act.id];
      if ((a?.primary ?? null) !== (b?.primary ?? null)) return false;
      if ((a?.secondary ?? null) !== (b?.secondary ?? null)) return false;
    }
  }
  return true;
}

function detectActivePreset(bindings) {
  for (const key of ["azerty", "keyboardOnly", "qwerty"]) {
    if (bindingsMatchPreset(bindings, KEYBINDING_PRESETS[key])) return key;
  }
  return "custom";
}

function findConflictsInSection(sectionBindings, actions) {
  const counts = {};
  for (const act of actions) {
    const pair = sectionBindings?.[act.id];
    if (!pair) continue;
    for (const val of [pair.primary, pair.secondary]) {
      if (val) counts[val] = (counts[val] || 0) + 1;
    }
  }
  return counts;
}

/**
 * Éditeur réutilisable des touches clavier à 2 colonnes (Principal + Alternatif / Sans souris),
 * organisé en Touches Générales + Touches par Mini-Jeu, avec sauvegarde instantanée
 * (localStorage pour les invités + synchronisation PostgreSQL pour les comptes connectés).
 */
export default function KeybindingsEditor({ initialCategory = "all", compact = false }) {
  const { token, isGuest } = useAuthStore();
  const { bindings, syncStatus, setBinding, applyPreset, resetDefaults } = useKeybindingsStore();
  const [selectedCategory, setSelectedCategory] = useState(initialCategory);
  const [listening, setListening] = useState(null); // { category, actionId, slot, allowMouse }
  const [statusMessage, setStatusMessage] = useState("");

  const showFeedback = (msg) => {
    setStatusMessage(msg);
    setTimeout(() => setStatusMessage(""), 2600);
  };

  useEffect(() => {
    if (!listening) return undefined;

    const handleKeyDown = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const key = normalizeKeyboardEvent(e);
      if (!key) return;
      setBinding(listening.category, listening.actionId, listening.slot, key, token);
      setListening(null);
      showFeedback(`Touche assignée : ${formatKeyLabel(key)}`);
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [listening, setBinding, token]);

  const visibleSections =
    selectedCategory === "all"
      ? KEYBINDING_SCHEMA
      : KEYBINDING_SCHEMA.filter((s) => s.category === selectedCategory);
  const activePreset = detectActivePreset(bindings);

  const presetBtnClass = (presetId) =>
    activePreset === presetId
      ? "px-2.5 py-1 text-xs font-semibold bg-cyan-950/80 border border-cyan-500 text-cyan-100 transition cursor-pointer"
      : "px-2.5 py-1 text-xs font-semibold bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 transition cursor-pointer";

  const handleAssignMouse = (mouseKey) => {
    if (!listening) return;
    setBinding(listening.category, listening.actionId, listening.slot, mouseKey, token);
    setListening(null);
    showFeedback(`Bouton assigné : ${formatKeyLabel(mouseKey)}`);
  };

  const handleClearSlot = (category, actionId, slot) => {
    setBinding(category, actionId, slot, null, token);
    if (
      listening?.category === category &&
      listening?.actionId === actionId &&
      listening?.slot === slot
    ) {
      setListening(null);
    }
  };

  return (
    <div className="space-y-4 font-sans">
      {/* Bandeau préréglages + statut de persistance */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-950/80 border border-slate-800 px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-slate-400 mr-1 font-semibold uppercase tracking-wide">
            Préréglages :
          </span>
          <button
            type="button"
            onClick={() => {
              applyPreset("azerty", token);
              showFeedback("Préréglage AZERTY + Souris appliqué.");
            }}
            aria-pressed={activePreset === "azerty"}
            className={presetBtnClass("azerty")}
          >
            AZERTY + Souris
          </button>
          <button
            type="button"
            onClick={() => {
              applyPreset("keyboardOnly", token);
              showFeedback("Mode 100 % Clavier (Sans souris) appliqué !");
            }}
            aria-pressed={activePreset === "keyboardOnly"}
            className={presetBtnClass("keyboardOnly")}
          >
            ⌨️ 100 % Clavier (Sans souris)
          </button>
          <button
            type="button"
            onClick={() => {
              applyPreset("qwerty", token);
              showFeedback("Préréglage QWERTY appliqué.");
            }}
            aria-pressed={activePreset === "qwerty"}
            className={presetBtnClass("qwerty")}
          >
            QWERTY
          </button>
          {activePreset === "custom" && (
            <span className="px-2 py-1 text-[11px] font-semibold bg-amber-950/70 border border-amber-600/70 text-amber-200">
              Personnalisé
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              resetDefaults(token);
              showFeedback("Touches réinitialisées par défaut.");
            }}
            className="px-2.5 py-1 text-xs font-semibold bg-slate-900 hover:bg-red-950 border border-slate-700 hover:border-red-700 text-slate-300 transition cursor-pointer"
          >
            Réinitialiser
          </button>
        </div>

        <span className="text-xs text-emerald-400/90 font-medium">
          {syncStatus === "saving"
            ? "⏳ Synchronisation..."
            : token && !isGuest
              ? "☁️ Enregistré sur votre compte & cet appareil"
              : "💾 Enregistré automatiquement sur cet appareil"}
        </span>
      </div>

      {/* Filtres de catégories */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setSelectedCategory("all")}
          className={`px-3 py-1.5 text-xs font-bold uppercase tracking-wide border transition cursor-pointer ${
            selectedCategory === "all"
              ? "bg-cyan-900/60 border-cyan-500 text-cyan-100"
              : "bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200"
          }`}
        >
          Toutes
        </button>
        {KEYBINDING_SCHEMA.map((section) => (
          <button
            key={section.category}
            type="button"
            onClick={() => setSelectedCategory(section.category)}
            className={`px-3 py-1.5 text-xs font-bold uppercase tracking-wide border transition cursor-pointer ${
              selectedCategory === section.category
                ? "bg-cyan-900/60 border-cyan-500 text-cyan-100"
                : "bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200"
            }`}
          >
            {section.title}
          </button>
        ))}
      </div>

      {statusMessage && (
        <div className="px-3 py-2 bg-emerald-950/80 border border-emerald-600/70 text-emerald-200 text-xs font-semibold">
          {statusMessage}
        </div>
      )}

      {listening && (
        <div className="px-3 py-2.5 bg-amber-950/80 border border-amber-500/80 text-amber-100 text-xs flex flex-wrap items-center justify-between gap-2">
          <span>
            Appuyez sur une touche du clavier pour assigner cette action...
          </span>
          <div className="flex items-center gap-2">
            {listening.allowMouse && (
              <>
                <button
                  type="button"
                  onClick={() => handleAssignMouse("MouseLeft")}
                  className="px-2 py-1 bg-amber-800 hover:bg-amber-700 text-white font-semibold cursor-pointer"
                >
                  Clic Gauche
                </button>
                <button
                  type="button"
                  onClick={() => handleAssignMouse("MouseRight")}
                  className="px-2 py-1 bg-amber-800 hover:bg-amber-700 text-white font-semibold cursor-pointer"
                >
                  Clic Droit
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setListening(null)}
              className="px-2 py-1 bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 cursor-pointer"
            >
              Annuler
            </button>
          </div>
        </div>
      )}

      {/* Tableaux par catégorie (2 colonnes : Touche 1 & Touche 2 / Sans souris) */}
      <div className={compact ? "space-y-4 max-h-[50vh] overflow-y-auto pr-1" : "space-y-5"}>
        {visibleSections.map((section) => {
          const sectionBindings = bindings[section.category] || {};
          const conflicts = findConflictsInSection(sectionBindings, section.actions);

          return (
            <div
              key={section.category}
              className="bg-slate-950/75 border border-slate-800 overflow-hidden"
            >
              <div className="px-4 py-2.5 bg-slate-900/90 border-b border-slate-800 flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-sm font-bold text-cyan-200 uppercase tracking-wide">
                  {section.title}
                </h3>
                <span className="text-xs text-slate-400">{section.subtitle}</span>
              </div>

              {/* En-tête des 2 colonnes */}
              <div className="grid grid-cols-[1fr_auto_auto] items-center gap-3 px-4 py-2 bg-slate-900/40 border-b border-slate-800/80 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <span>Action</span>
                <span className="w-32 text-center">Touche 1 (Principal)</span>
                <span className="w-32 text-center">Touche 2 (Alt / Clavier)</span>
              </div>

              <div className="divide-y divide-slate-800/70">
                {section.actions.map((act) => {
                  const pair = sectionBindings[act.id] || { primary: null, secondary: null };
                  return (
                    <div
                      key={act.id}
                      className="grid grid-cols-[1fr_auto_auto] items-center gap-3 px-4 py-2.5 hover:bg-slate-900/40 transition"
                    >
                      <span className="text-xs sm:text-sm text-slate-200 font-medium">
                        {act.label}
                      </span>

                      {["primary", "secondary"].map((slot) => {
                        const keyVal = pair[slot];
                        const isThisListening =
                          listening?.category === section.category &&
                          listening?.actionId === act.id &&
                          listening?.slot === slot;
                        const hasConflict = Boolean(keyVal && conflicts[keyVal] > 1);

                        return (
                          <div key={slot} className="w-32 flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                setListening({
                                  category: section.category,
                                  actionId: act.id,
                                  slot,
                                  allowMouse: Boolean(act.allowMouse),
                                })
                              }
                              title={
                                hasConflict
                                  ? "Attention : touche utilisée par une autre action de cette section"
                                  : "Cliquer puis appuyer sur une touche"
                              }
                              className={`flex-1 px-2 py-1.5 text-xs pixel-font border-2 border-black shadow-[0_2px_0_#000] transition cursor-pointer ${
                                isThisListening
                                  ? "bg-amber-700/60 text-amber-100 animate-pulse"
                                  : hasConflict
                                    ? "bg-red-950 text-red-200"
                                    : keyVal
                                      ? "bg-[#0d2236] hover:bg-[#173957] text-cyan-100"
                                      : "bg-slate-950 hover:bg-slate-900 text-slate-500"
                              }`}
                            >
                              {isThisListening ? "Appuyez..." : formatKeyLabel(keyVal)}
                            </button>
                            {keyVal && (
                              <button
                                type="button"
                                onClick={() => handleClearSlot(section.category, act.id, slot)}
                                title="Effacer cette touche"
                                aria-label={`Effacer la touche ${act.label}`}
                                className="px-1.5 py-1.5 text-[11px] text-slate-500 hover:text-red-300 bg-slate-950 border border-slate-800 hover:border-red-800 cursor-pointer"
                              >
                                ✕
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
