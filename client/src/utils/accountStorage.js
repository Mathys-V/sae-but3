import { useAuthStore } from "../store/authStore.js";
import {
  deleteGameProgress,
  fetchAllGameProgress,
  saveGameProgress,
  sendCoinMovement,
} from "../services/api.js";

const LEGACY_GLOBAL_KEYS = [
  "plongee_meta_progression",
  "plongee_active_run",
  "plongee_bestiary_v1",
  "plongee_intro_seen",
  "blackjack-bankroll",
];

let legacyCleaned = false;

/**
 * Supprime une seule fois les anciennes clés localStorage globales non scopées
 * afin qu'elles ne fuient jamais d'un compte vers un autre ou vers un invité.
 */
export function clearLegacyGlobalGameKeys() {
  if (legacyCleaned || typeof window === "undefined") return;
  legacyCleaned = true;
  try {
    for (const key of LEGACY_GLOBAL_KEYS) {
      window.localStorage.removeItem(key);
    }
  } catch {
    /* ignore */
  }
}

/**
 * Décrit l'identité et l'espace de stockage isolé du compte actuellement connecté.
 */
export function getAccountIdentity() {
  const { user, userId, token, isGuest, guestSessionId } = useAuthStore.getState();

  if (!isGuest && userId) {
    return {
      scopeKey: `evil_acc_user_${userId}`,
      isAuthenticated: Boolean(token),
      isGuest: false,
      userId,
      token: token || null,
      pseudo: user || null,
      storageType: "local",
    };
  }

  if (isGuest) {
    const sid = guestSessionId || user || "tmp";
    return {
      scopeKey: `evil_acc_guest_${sid}`,
      isAuthenticated: false,
      isGuest: true,
      userId: null,
      token: null,
      pseudo: user || "Invité",
      storageType: "session",
    };
  }

  return {
    scopeKey: "evil_acc_anon",
    isAuthenticated: false,
    isGuest: false,
    userId: null,
    token: null,
    pseudo: null,
    storageType: "session",
  };
}

function getStorageEngine(storageType) {
  if (typeof window === "undefined") return null;
  try {
    return storageType === "local" ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

function buildScopedKey(key) {
  clearLegacyGlobalGameKeys();
  const identity = getAccountIdentity();
  return {
    identity,
    storage: getStorageEngine(identity.storageType),
    fullKey: `${identity.scopeKey}:${key}`,
  };
}

export function readAccountItem(key) {
  const { storage, fullKey } = buildScopedKey(key);
  if (!storage) return null;
  try {
    return storage.getItem(fullKey);
  } catch {
    return null;
  }
}

export function writeAccountItem(key, value) {
  const { storage, fullKey } = buildScopedKey(key);
  if (!storage) return;
  try {
    storage.setItem(fullKey, String(value));
  } catch {
    /* ignore */
  }
}

export function removeAccountItem(key) {
  const { storage, fullKey } = buildScopedKey(key);
  if (!storage) return;
  try {
    storage.removeItem(fullKey);
  } catch {
    /* ignore */
  }
}

export function readAccountJson(key, fallback = null) {
  const raw = readAccountItem(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function writeAccountJson(key, data) {
  try {
    writeAccountItem(key, JSON.stringify(data));
  } catch {
    /* ignore */
  }
}

// Clés synchronisées avec la table PostgreSQL user_game_progress pour les comptes authentifiés
const SYNCABLE_KEYS = [
  "plongee_meta",
  "plongee_run",
  "plongee_bestiary",
  "economy",
  "blackjack",
  "personal_records",
  "played_games",
  "boss_diploma",
];

/**
 * Envoie une sauvegarde JSON vers la BDD pour le compte authentifié courant (no-op pour les invités).
 */
export function pushProgressToServer(gameKey, data) {
  const { isAuthenticated, token } = getAccountIdentity();
  if (!isAuthenticated || !token || !data || typeof data !== "object") return;
  void saveGameProgress(token, gameKey, data);
}

/**
 * Supprime une sauvegarde côté BDD pour le compte authentifié courant (no-op pour les invités).
 */
export function deleteProgressOnServer(gameKey) {
  const { isAuthenticated, token } = getAccountIdentity();
  if (!isAuthenticated || !token) return;
  void deleteGameProgress(token, gameKey);
}

/**
 * Hydrate l'espace local du compte connecté depuis PostgreSQL.
 * Écrase le cache local par l'état serveur de ce compte afin d'assurer la continuité multi-appareils.
 */
export async function syncAllProgressFromServer() {
  clearLegacyGlobalGameKeys();
  const identity = getAccountIdentity();
  if (!identity.isAuthenticated || !identity.token) return false;

  const result = await fetchAllGameProgress(identity.token);
  if (!result?.progress || typeof result.progress !== "object") {
    return false;
  }

  // Vérifie que le compte actif n'a pas changé pendant l'appel réseau
  const latestIdentity = getAccountIdentity();
  if (latestIdentity.scopeKey !== identity.scopeKey) return false;

  for (const key of SYNCABLE_KEYS) {
    const serverPayload = result.progress[key];
    if (serverPayload && typeof serverPayload === "object" && Object.keys(serverPayload).length > 0) {
      writeAccountJson(key, serverPayload);
    }
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("evil-account-progress-synced", {
        detail: { scopeKey: identity.scopeKey },
      }),
    );
  }
  return true;
}

// File d'attente : les mouvements partent un par un, dans l'ordre
let queue = Promise.resolve();
let pending = 0;

/**
 * description : envoie un mouvement puis sauvegarde les tours
 * entrée : amount, reason, payload (économie locale), onBalance (reçoit le solde serveur)
 * sortie : aucune
 */
export function pushCoinMovement(amount, reason, payload, onBalance) {
  const { isAuthenticated, token } = getAccountIdentity();
  if (!isAuthenticated || !token) return; // les invités restent en local

  pending += 1;
  queue = queue.then(async () => {
    let coins = null;
    try {
      if (amount !== 0) ({ coins } = await sendCoinMovement(token, amount, reason));
      await saveGameProgress(token, "economy", payload);
    } catch (error) {
      console.warn(error);
    } finally {
      pending -= 1;
    }
    // On corrige l'affichage seulement quand tout est passé, sur le même compte
    if (pending === 0 && coins !== null && getAccountIdentity().token === token) {
      onBalance(coins);
    }
  });
}
