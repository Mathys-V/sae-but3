import { create } from "zustand";
import {
  pushProgressToServer,
  readAccountJson,
  writeAccountJson,
  pushCoinMovement,
} from "../../utils/accountStorage";

const ECONOMY_KEY = "economy";
const DEFAULT_ECONOMY = {
  coins: 0,
  freeSpins: 10,
  paidSpins: 0,
  casinoWinnings: 0,
};

function loadEconomyForAccount() {
  const saved = readAccountJson(ECONOMY_KEY, null);
  if (!saved || typeof saved !== "object") {
    return { ...DEFAULT_ECONOMY };
  }
  return {
    coins: Number.isFinite(Number(saved.coins)) ? Math.max(0, Number(saved.coins)) : 0,
    freeSpins: Number.isFinite(Number(saved.freeSpins))
      ? Math.max(0, Number(saved.freeSpins))
      : 10,
    paidSpins: Number.isFinite(Number(saved.paidSpins))
      ? Math.max(0, Number(saved.paidSpins))
      : 0,
    casinoWinnings: Number.isFinite(Number(saved.casinoWinnings))
      ? Math.max(0, Number(saved.casinoWinnings))
      : 0,
  };
}

function persistEconomy(nextState) {
  const payload = {
    coins: nextState.coins,
    freeSpins: nextState.freeSpins,
    paidSpins: nextState.paidSpins,
    casinoWinnings: nextState.casinoWinnings,
  };
  writeAccountJson(ECONOMY_KEY, payload);
  pushProgressToServer(ECONOMY_KEY, payload);
}

/**
 * description : enregistre en local et déclare le mouvement au serveur
 * entrée : nextState (nouvelle économie), amount (variation), reason
 * sortie : aucune
 */
function persistMovement(nextState, amount, reason) {
  writeAccountJson(ECONOMY_KEY, nextState);
  pushCoinMovement(amount, reason, nextState, (coins) =>
    useEconomyStore.getState().setCoinsFromServer(coins)
  );
}

const initialEconomy = loadEconomyForAccount();

export const useEconomyStore = create((set) => ({
  ...initialEconomy,

  deductBet: (amount) =>
    set((state) => {
      const next = {
        coins: Math.max(0, state.coins - amount),
        freeSpins: state.freeSpins,
        paidSpins: state.paidSpins + 1,
        casinoWinnings: state.casinoWinnings,
      };
      persistMovement(next, -Number(amount), "bet");
      return next;
    }),

  addWinnings: (amount) =>
    set((state) => {
      const next = {
        coins: state.coins + (Number(amount) || 0),
        freeSpins: state.freeSpins,
        paidSpins: state.paidSpins,
        casinoWinnings: state.casinoWinnings + Math.max(0, Number(amount) || 0),
      };
      persistMovement(next, Number(amount) || 0, "casino_win");
      return next;
    }),

  earnCoins: (amount) =>
    set((state) => {
      const next = {
        coins: state.coins + (Number(amount) || 0),
        freeSpins: state.freeSpins,
        paidSpins: state.paidSpins,
        casinoWinnings: state.casinoWinnings,
      };
      persistMovement(next, Number(amount) || 0, "game_reward");
      return next;
    }),

  spendCoins: (amount) =>
    set((state) => {
      const next = {
        coins: Math.max(0, state.coins - (Number(amount) || 0)),
        freeSpins: state.freeSpins,
        paidSpins: state.paidSpins,
        casinoWinnings: state.casinoWinnings,
      };
      persistEconomy(next);
      return next;
    }),
  
  setCoinsFromServer: (coins) =>
    set((state) => {
      const parsedCoins = Number(coins);

      if (
        !Number.isInteger(parsedCoins) ||
        parsedCoins < 0
      ) {
        return state;
      }

      const next = {
        coins: parsedCoins,
        freeSpins: state.freeSpins,
        paidSpins: state.paidSpins,
        casinoWinnings: state.casinoWinnings,
      };

      writeAccountJson(ECONOMY_KEY, next);
      return next;
    }),

  useFreeSpin: () =>
    set((state) => {
      const next = {
        coins: state.coins,
        freeSpins: Math.max(0, state.freeSpins - 1),
        paidSpins: state.paidSpins,
        casinoWinnings: state.casinoWinnings,
      };
      persistEconomy(next);
      return next;
    }),

  resetEconomy: () =>
    set((state) => {
      const next = {
        coins: state.coins, // on garde la banque
        freeSpins: state.freeSpins, // les tours gratuits utilisés ne reviennent pas
        paidSpins: 0,
        casinoWinnings: 0,
      };
      persistEconomy(next);
      return next;
    }),

  reloadForCurrentAccount: () => set(() => loadEconomyForAccount()),
}));
