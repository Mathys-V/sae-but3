import { useEffect } from "react";

/**
 * Raccourcis clavier fluides pour L'Œil Critique :
 * - A ou Flèche Gauche : choisir l'Interface A
 * - B ou Flèche Droite : choisir l'Interface B
 * - Entrée ou Espace   : passer à la manche suivante après vote
 */
export function useIhmKeyboardShortcuts({
  enabled,
  hasVoted,
  onSelectA,
  onSelectB,
  onNext,
}) {
  useEffect(() => {
    if (!enabled) return undefined;

    const handleKeyDown = (e) => {
      const tag = e.target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (!hasVoted) {
        if (e.key === "a" || e.key === "A" || e.key === "ArrowLeft") {
          e.preventDefault();
          onSelectA();
        } else if (e.key === "b" || e.key === "B" || e.key === "ArrowRight") {
          e.preventDefault();
          onSelectB();
        }
        return;
      }

      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        onNext();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [enabled, hasVoted, onSelectA, onSelectB, onNext]);
}
