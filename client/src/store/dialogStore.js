import { create } from "zustand";

let pendingResolver = null;

export const useDialogStore = create((set) => ({
  dialog: null,

  openDialog: (config) => {
    if (pendingResolver) {
      pendingResolver(false);
      pendingResolver = null;
    }
    return new Promise((resolve) => {
      pendingResolver = resolve;
      set({
        dialog: {
          mode: config.mode || "confirm",
          title: config.title || "Confirmation",
          message: config.message || "",
          consequences: Array.isArray(config.consequences) ? config.consequences : [],
          confirmLabel: config.confirmLabel || "Confirmer",
          cancelLabel: config.cancelLabel || "Annuler",
          danger: Boolean(config.danger),
        },
      });
    });
  },

  closeDialog: (result) => {
    const resolve = pendingResolver;
    pendingResolver = null;
    set({ dialog: null });
    if (resolve) resolve(Boolean(result));
  },
}));

/**
 * Ouvre une modale de confirmation Pixel RPG et retourne Promise<boolean>.
 */
export function confirmDialog(config) {
  return useDialogStore.getState().openDialog({ ...config, mode: "confirm" });
}

/**
 * Ouvre une modale d'information Pixel RPG (bouton unique) et retourne Promise<boolean>.
 */
export function alertDialog(config) {
  return useDialogStore.getState().openDialog({
    confirmLabel: "Compris",
    ...config,
    mode: "alert",
  });
}

/**
 * Message standard expliquant la sauvegarde selon le mode connecté ou Invité.
 */
export function getAccountPersistenceNote(isGuest) {
  if (isGuest) {
    return "⚠️ Mode Invité : la progression n'est pas synchronisée à un compte et reste uniquement locale.";
  }
  return "✓ Compte connecté : vos records, EvilCoins et diplômes déjà acquis restent sauvegardés.";
}
