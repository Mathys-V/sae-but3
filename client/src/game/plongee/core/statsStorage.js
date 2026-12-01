import {
  deleteProgressOnServer,
  pushProgressToServer,
  readAccountJson,
  removeAccountItem,
  writeAccountJson,
} from "../../../utils/accountStorage.js";
import { resetStatsToDefaults } from "../entities/stats.js";

const KEY_META = "plongee_meta";
const KEY_RUN = "plongee_run";

/**
 * Sauvegarde la méta-progression de la partie en cours (Or, améliorations, tonneau)
 * dans l'espace isolé du compte actif (+ BDD si compte connecté).
 * @param {object} stats - Objet global des statistiques de plongée.
 */
export function saveProgression(stats) {
  if (!stats || stats.bossDefeated || stats.skipSaveOnExit) return;
  try {
    const data = {
      coins: stats.coins || 0,
      barrelInventory: stats.barrelInventory || [],
      upgrades: {
        damageLevel: stats.upgrades?.damageLevel || 1,
        speedLevel: stats.upgrades?.speedLevel || 1,
        o2Level: stats.upgrades?.o2Level || 1,
        hpLevel: stats.upgrades?.hpLevel || 1,
        dashLevel: stats.upgrades?.dashLevel || 1,
      },
      damage: stats.damage || 15,
      speed: stats.speed || 250,
      maxO2: stats.maxO2 || 60,
      maxHp: stats.maxHp || 100,
      dashCooldownMax: stats.dashCooldownMax || 10,
    };
    writeAccountJson(KEY_META, data);
    pushProgressToServer(KEY_META, data);
  } catch (err) {
    console.warn("Erreur sauvegarde progression plongee :", err);
  }
}

/**
 * Réinitialise stats en mémoire puis applique la méta-progression du compte actif.
 * Si le compte (ou l'invité) n'a aucune sauvegarde, la partie démarre proprement à 0.
 * @param {object} stats - Objet global des statistiques de plongée à hydrater.
 */
export function loadProgression(stats) {
  resetStatsToDefaults();
  try {
    const data = readAccountJson(KEY_META, null);
    if (!data || typeof data !== "object") return;
    if (typeof data.coins === "number") stats.coins = data.coins;
    if (Array.isArray(data.barrelInventory)) stats.barrelInventory = data.barrelInventory;
    if (data.upgrades) {
      stats.upgrades = { ...stats.upgrades, ...data.upgrades };
    }
    if (typeof data.damage === "number") stats.damage = data.damage;
    if (typeof data.speed === "number") stats.speed = data.speed;
    if (typeof data.maxO2 === "number") {
      stats.maxO2 = data.maxO2;
      stats.o2 = data.maxO2;
    }
    if (typeof data.maxHp === "number") {
      stats.maxHp = data.maxHp;
      stats.hp = data.maxHp;
    }
    if (typeof data.dashCooldownMax === "number") {
      stats.dashCooldownMax = data.dashCooldownMax;
    }
  } catch (err) {
    console.warn("Erreur chargement progression plongee :", err);
  }
}

/**
 * Sauvegarde l'état d'un run actif (ex: joueur allant dans les paramètres en pleine plongée).
 * Ne sauvegarde JAMAIS un run déjà terminé (victoire) ou mort.
 * @param {object} stats - Statistiques actuelles du joueur.
 * @param {{x: number, y: number}} playerPos - Coordonnées du joueur dans le monde.
 */
export function saveActiveRun(stats, playerPos) {
  try {
    if (!playerPos || !stats || stats.hp <= 0 || stats.bossDefeated || stats.skipSaveOnExit) {
      clearActiveRun();
      return;
    }
    const data = {
      pos: { x: playerPos.x, y: playerPos.y },
      hp: stats.hp,
      o2: stats.o2,
      inventory: stats.inventory || [],
      gameTimer: stats.gameTimer || 0,
      savedAt: Date.now(),
    };
    writeAccountJson(KEY_RUN, data);
    pushProgressToServer(KEY_RUN, data);
  } catch (err) {
    console.warn("Erreur sauvegarde run actif :", err);
  }
}

/**
 * Charge l'état du run actif sauvegardé pour le compte actif, ou null si aucun.
 * @returns {object|null}
 */
export function loadActiveRun() {
  try {
    const data = readAccountJson(KEY_RUN, null);
    if (data?.pos && typeof data.hp === "number" && data.hp > 0) {
      return data;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Supprime le run actif en cours (mort, victoire, ou réinitialisation).
 */
export function clearActiveRun() {
  try {
    removeAccountItem(KEY_RUN);
    deleteProgressOnServer(KEY_RUN);
  } catch {
    /* ignore */
  }
}

/**
 * Réinitialise intégralement la sauvegarde de partie de L'Odyssée pour le compte actif
 * (or, équipements, position, chrono) — utilisé après une Victoire Royale ou Nouvelle Partie.
 * Conserve intact le Bestiaire et le Meilleur Temps personnel !
 */
export function clearAllRunProgress() {
  try {
    removeAccountItem(KEY_RUN);
    removeAccountItem(KEY_META);
    deleteProgressOnServer(KEY_RUN);
    deleteProgressOnServer(KEY_META);
  } catch {
    /* ignore */
  }
}
