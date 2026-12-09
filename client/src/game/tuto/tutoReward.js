import { useEconomyStore } from "../casino/economyStore.js";
import {
  pushProgressToServer,
  readAccountJson,
  writeAccountJson,
} from "../../utils/accountStorage.js";

const TUTO_META_KEY = "tutoriel_meta";
export const TUTO_WELCOME_COINS = 25;

/**
 * Attribue une seule fois la bourse de bienvenue (+25 EvilCoins) au compte courant.
 */
export function claimTutorialWelcomeBonus() {
  const existing = readAccountJson(TUTO_META_KEY, null);
  if (existing?.welcomeClaimed) {
    return { granted: false, amount: 0 };
  }
  const payload = {
    welcomeClaimed: true,
    claimedAt: Date.now(),
  };
  writeAccountJson(TUTO_META_KEY, payload);
  pushProgressToServer(TUTO_META_KEY, payload);
  useEconomyStore.getState().earnCoins(TUTO_WELCOME_COINS);
  return { granted: true, amount: TUTO_WELCOME_COINS };
}
