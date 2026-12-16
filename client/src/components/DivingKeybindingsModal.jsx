import { useEffect, useRef } from "react";
import KeybindingsEditor from "./KeybindingsEditor.jsx";

/**
 * Modale rapide de configuration des touches accessible directement en jeu,
 * synchronisée avec EvilSettings, localStorage et la BDD utilisateur.
 */
export default function DivingKeybindingsModal({
  isOpen,
  onClose,
  initialCategory = "plongee",
  closeLabel = "Reprendre la plongée",
}) {
  const closeRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    const timer = setTimeout(() => closeRef.current?.focus(), 40);
    return () => clearTimeout(timer);
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <dialog
      open
      aria-labelledby="diving-keys-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-5 w-full h-full max-w-none max-h-none border-none m-0"
    >
      <div className="pixel-modal-frame w-full max-w-3xl text-white flex flex-col max-h-[88vh] overflow-hidden">
        <div className="flex items-center justify-between bg-[#0c2234] px-5 py-3.5 border-b border-cyan-900/60 shrink-0">
          <div>
            <h2 id="diving-keys-title" className="text-base sm:text-lg font-bold text-cyan-200 pixel-font uppercase">
              ⌨️ Configuration des Touches
            </h2>
            <p className="text-xs text-slate-300 font-sans mt-0.5">
              2 colonnes disponibles : jouez au clavier + souris ou 100 % au clavier sans souris.
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Fermer la configuration des touches"
            className="stone-plaque-btn px-3 py-1 text-sm"
          >
            ✕
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto flex-1">
          <KeybindingsEditor initialCategory={initialCategory} compact />
        </div>

        <div className="bg-[#0c2234] px-5 py-3 border-t border-cyan-900/60 flex justify-end shrink-0">
          <button type="button" onClick={onClose} className="stone-plaque-btn btn-gold py-1.5 px-4 text-xs">
            {closeLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
