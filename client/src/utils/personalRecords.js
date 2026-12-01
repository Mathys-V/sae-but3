import {
  pushProgressToServer,
  readAccountJson,
  writeAccountJson,
} from "./accountStorage.js";

const STORAGE_KEY = "personal_records";
const PLAYED_GAMES_KEY = "played_games";

function normalizePlayedKey(gameKey) {
  return gameKey === "blackjack" ? "casino" : gameKey;
}

/**
 * Charge la liste des jeux déjà joués par le compte actif ({ [gameKey]: { lastPlayedAt, count } }).
 */
export function loadPlayedGames() {
  const data = readAccountJson(PLAYED_GAMES_KEY, {});
  return data && typeof data === "object" ? data : {};
}

/**
 * Marque un jeu comme joué pour le compte actif (local + BDD).
 * @param {string} gameKey
 */
export function markGamePlayed(gameKey) {
  const normalized = normalizePlayedKey(gameKey);
  if (!normalized) return;
  const current = loadPlayedGames();
  const prev = current[normalized];
  const updated = {
    ...current,
    [normalized]: {
      lastPlayedAt: Date.now(),
      count: (prev?.count || 0) + 1,
    },
  };
  writeAccountJson(PLAYED_GAMES_KEY, updated);
  pushProgressToServer(PLAYED_GAMES_KEY, updated);
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("evil-played-games-updated", { detail: { gameKey: normalized } }),
    );
  }
}

/**
 * Formate une durée en secondes au format MM:SS.
 * @param {number|null|undefined} seconds
 * @returns {string}
 */
export function formatSpeedrunTime(seconds) {
  if (typeof seconds !== "number" || Number.isNaN(seconds) || seconds < 0) {
    return "--:--";
  }
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

/**
 * Charge l'ensemble des records personnels locaux du compte actif (ou invité).
 */
export function loadPersonalRecords() {
  const data = readAccountJson(STORAGE_KEY, {});
  return data && typeof data === "object" ? data : {};
}

/**
 * Récupère le record personnel local d'un jeu donné.
 */
export function getPersonalRecord(gameKey) {
  const all = loadPersonalRecords();
  return all[gameKey] || null;
}

/**
 * Met à jour le record personnel pour un jeu si la nouvelle performance est meilleure.
 * @param {string} gameKey - 'plongee' | 'ihm-clash' | 'casino' | 'tutoriel' | 'blackjack'
 * @param {{ score?: number, timeSeconds?: number, mode?: 'time_asc' | 'score_desc' }} perf
 * @returns {{ isNewRecord: boolean, record: object }}
 */
export function recordPersonalBest(
  gameKey,
  { score = 0, timeSeconds = null, mode = "score_desc" } = {},
) {
  markGamePlayed(gameKey);
  const all = loadPersonalRecords();
  const prev = all[gameKey] || null;

  let isNewRecord = false;
  if (mode === "time_asc") {
    const validTime = typeof timeSeconds === "number" && timeSeconds > 0;
    if (
      validTime &&
      (!prev ||
        typeof prev.bestTimeSeconds !== "number" ||
        timeSeconds < prev.bestTimeSeconds ||
        (timeSeconds === prev.bestTimeSeconds && score > (prev.bestScore || 0)))
    ) {
      isNewRecord = true;
    }
  } else if (!prev || typeof prev.bestScore !== "number" || score > prev.bestScore) {
    isNewRecord = true;
  }

  const nextRecord = isNewRecord
    ? {
        bestScore: score,
        bestTimeSeconds: timeSeconds,
        mode,
        updatedAt: Date.now(),
      }
    : prev || {
        bestScore: score,
        bestTimeSeconds: timeSeconds,
        mode,
        updatedAt: Date.now(),
      };

  if (isNewRecord || !prev) {
    all[gameKey] = nextRecord;
    writeAccountJson(STORAGE_KEY, all);
    pushProgressToServer(STORAGE_KEY, all);
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("evil-personal-record-updated", {
          detail: { gameKey, record: nextRecord, isNewRecord },
        }),
      );
    }
  }

  return { isNewRecord, record: nextRecord };
}
