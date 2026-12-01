import { useEffect } from "react";
import { matchesDomKey, useKeybindingsStore } from "../../../store/keybindingsStore.js";

/**
 * Raccourcis clavier configurables pour L'Œil Critique :
 * Lit en direct les 2 colonnes (Principal + Alternatif) depuis useKeybindingsStore.
 */
export function useIhmKeyboardShortcuts({
  enabled,
  hasVoted,
  onSelectA,
  onSelectB,
  onNext,
  onToggleXRay,
}) {
  const ihmKeys = useKeybindingsStore((s) => s.bindings.ihm);

  useEffect(() => {
    if (!enabled) return undefined;

    const handleKeyDown = (e) => {
      const tag = e.target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (!hasVoted) {
        if (matchesDomKey(e, ihmKeys.selectA)) {
          e.preventDefault();
          onSelectA();
        } else if (matchesDomKey(e, ihmKeys.selectB)) {
          e.preventDefault();
          onSelectB();
        }
        return;
      }

      if (matchesDomKey(e, ihmKeys.toggleXRay) && onToggleXRay) {
        e.preventDefault();
        onToggleXRay();
        return;
      }

      if (matchesDomKey(e, ihmKeys.nextRound)) {
        e.preventDefault();
        onNext();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [enabled, hasVoted, onSelectA, onSelectB, onNext, onToggleXRay, ihmKeys]);
}
