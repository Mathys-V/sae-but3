import { useEffect, useRef } from "react";
import { playIhmSfx, startIhmBgm, stopIhmBgm } from "./ihmAudio";

/**
 * Hook dédié à la synchronisation sonore de L'Œil Critique :
 * musique en boucle durant la partie, tic-tac d'urgence, retours réponse/combo et fanfare finale.
 */
export function useIhmAudioEffects({
  gameState,
  roundFeedback,
  streak,
  timeRemainingMs,
  selectedOption,
  isGameOver,
}) {
  const lastTickSecRef = useRef(-1);
  const lastFeedbackRef = useRef(null);
  const victoryPlayedRef = useRef(false);

  // Musique d'ambiance uniquement en phase de jeu
  useEffect(() => {
    if (gameState === "playing" && !isGameOver) {
      startIhmBgm();
    } else {
      stopIhmBgm();
    }
    return () => {
      stopIhmBgm();
    };
  }, [gameState, isGameOver]);

  // Retour audio sur réponse (bonne réponse, combo x3/x5/x10, ou erreur)
  useEffect(() => {
    if (!roundFeedback || roundFeedback === lastFeedbackRef.current) return;
    lastFeedbackRef.current = roundFeedback;

    if (!roundFeedback.isCorrect) {
      playIhmSfx("wrong");
      return;
    }
    if (streak > 0 && (streak === 3 || streak === 5 || streak % 5 === 0)) {
      playIhmSfx("streak");
    } else {
      playIhmSfx("correct");
    }
  }, [roundFeedback, streak]);

  // Tic-tac discret dans les 3 dernières secondes
  useEffect(() => {
    if (gameState !== "playing" || selectedOption !== null || isGameOver) {
      lastTickSecRef.current = -1;
      return;
    }
    const secLeft = Math.ceil(timeRemainingMs / 1000);
    if (secLeft >= 1 && secLeft <= 3 && secLeft !== lastTickSecRef.current) {
      lastTickSecRef.current = secLeft;
      playIhmSfx("tick");
    }
  }, [gameState, selectedOption, isGameOver, timeRemainingMs]);

  // Fanfare de fin d'audit
  useEffect(() => {
    if (isGameOver && !victoryPlayedRef.current) {
      victoryPlayedRef.current = true;
      playIhmSfx("victory");
    } else if (!isGameOver) {
      victoryPlayedRef.current = false;
    }
  }, [isGameOver]);
}
