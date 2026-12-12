import { create } from "zustand";
import {
  pushProgressToServer,
  readAccountJson,
  writeAccountJson,
} from "../../utils/accountStorage";

const ECONOMY_KEY = "economy";
const DEFAULT_ECONOMY = { coins: 0, freeSpins: 10, paidSpins: 0 };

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
  };
}

function persistEconomy(nextState) {
  const payload = {
    coins: nextState.coins,
    freeSpins: nextState.freeSpins,
    paidSpins: nextState.paidSpins,
  };
  writeAccountJson(ECONOMY_KEY, payload);
  pushProgressToServer(ECONOMY_KEY, payload);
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
      };
      persistEconomy(next);
      return next;
    }),

  addWinnings: (amount) =>
    set((state) => {
      const next = {
        coins: state.coins + (Number(amount) || 0),
        freeSpins: state.freeSpins,
        paidSpins: state.paidSpins,
      };
      persistEconomy(next);
      return next;
    }),

  earnCoins: (amount) =>
    set((state) => {
      const next = {
        coins: state.coins + (Number(amount) || 0),
        freeSpins: state.freeSpins,
        paidSpins: state.paidSpins,
      };
      persistEconomy(next);
      return next;
    }),

  spendCoins: (amount) =>
    set((state) => {
      const next = {
        coins: Math.max(0, state.coins - (Number(amount) || 0)),
        freeSpins: state.freeSpins,
        paidSpins: state.paidSpins,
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
      };
      persistEconomy(next);
      return next;
    }),

  resetEconomy: () =>
    set(() => {
      const next = { ...DEFAULT_ECONOMY };
      persistEconomy(next);
      return next;
    }),

  reloadForCurrentAccount: () => set(() => loadEconomyForAccount()),
}));
