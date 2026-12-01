import { useEffect, useRef } from "react";

/**
 * Menu Pause léger et épuré de L'Odyssée.
 * Fige le chrono, la consommation d'Air et les créatures tant qu'il est ouvert.
 */
export default function DivingPauseModal({
  isOpen,
  isMultiplayer = false,
  onResume,
  onOpenShop,
  onOpenBestiary,
  onOpenKeys,
  onOpenGuide,
  onRestartNewRun,
  onReturnToMenu,
}) {
  const resumeRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    const timer = setTimeout(() => resumeRef.current?.focus(), 40);
    return () => clearTimeout(timer);
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <dialog
      open
      aria-labelledby="diving-pause-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 w-full h-full max-w-none max-h-none border-none m-0"
    >
      <div className="pixel-modal-frame w-full max-w-sm text-white p-6 space-y-5 font-sans">
        <div className="text-center space-y-1">
          <h2 id="diving-pause-title" className="text-xl font-bold text-cyan-200 pixel-font uppercase">
            {isMultiplayer ? "☰ Menu" : "⏸ Pause"}
          </h2>
          <p className="text-xs text-slate-300">
            {isMultiplayer
              ? "Mode Multijoueur : la partie continue en temps réel en arrière-plan."
              : "Le chronomètre, l'Air et les créatures sont en pause."}
          </p>
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            ref={resumeRef}
            type="button"
            onClick={onResume}
            className="stone-plaque-btn btn-gold justify-center py-2.5 text-sm font-bold"
          >
            ▶ Reprendre
          </button>
          <button
            type="button"
            onClick={onOpenShop}
            className="stone-plaque-btn justify-center py-2 text-xs"
          >
            🛒 Boutique du Pêcheur
          </button>
          <button
            type="button"
            onClick={onOpenBestiary}
            className="stone-plaque-btn justify-center py-2 text-xs"
          >
            📖 Bestiaire
          </button>
          <button
            type="button"
            onClick={onOpenKeys}
            className="stone-plaque-btn justify-center py-2 text-xs"
          >
            ⌨️ Configurer les touches
          </button>
          <button
            type="button"
            onClick={onOpenGuide}
            className="stone-plaque-btn justify-center py-2 text-xs"
          >
            📜 Guide & Règles
          </button>

          <div className="pt-2 mt-1 border-t border-slate-700/70 flex flex-col gap-2">
            {!isMultiplayer && typeof onRestartNewRun === "function" && (
              <button
                type="button"
                onClick={onRestartNewRun}
                className="stone-plaque-btn justify-center py-2 text-xs text-amber-200"
              >
                🔄 Nouvelle partie (à zéro)
              </button>
            )}
            {typeof onReturnToMenu === "function" && (
              <button
                type="button"
                onClick={onReturnToMenu}
                className="stone-plaque-btn justify-center py-2 text-xs text-red-200"
              >
                🏠 Retour au menu
              </button>
            )}
          </div>
        </div>
      </div>
    </dialog>
  );
}
