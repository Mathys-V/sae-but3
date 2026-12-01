import {
  spawnBossRequin,
  spawnRequinMarteau,
  spawnRequinTigre,
  spawnMonstreLance,
  spawnPoissonExplosif,
  spawnPoissonLanterne,
  spawnSireneMage,
  spawnMine,
} from "../entities/ennemies/monsters.js";
import { RESPAWN_DELAYS, spawnWithRespawn } from "./respawnManager.js";

/**
 * Peuple la Zone 3 (7 000 m à 12 000 m - Abysses Sombres) avec les prédateurs d'élite,
 * requins géants, lanciers lourds et le Boss Requin dans son antre à 10 500 m.
 * Les monstres standards réapparaissent hors écran après 5 min ; le Boss reste unique.
 *
 * @param {import("kaplay").KaplayCtx} k - Instance du contexte Kaplay.
 * @param {number} borderLeft - Limite X gauche d'apparition.
 * @param {number} borderRight - Limite X droite d'apparition.
 * @param {import("kaplay").GameObj} player - Référence du joueur cible.
 */
export function populateZone3(k, borderLeft, borderRight, player) {
  const bounds = { minX: borderLeft, maxX: borderRight, minY: 7000, maxY: 11200 };
  const delay = RESPAWN_DELAYS.zone3;

  // --- LES 3 REQUINS PRÉDATEURS RARES DE LA ZONE 3 ---
  spawnWithRespawn(k, player, {
    bounds: { minX: borderLeft, maxX: -1500, minY: 7600, maxY: 9200 },
    delay,
    spawnFn: (x, y) => spawnRequinMarteau(k, x, y, player),
  });
  spawnWithRespawn(k, player, {
    bounds: { minX: 1500, maxX: borderRight, minY: 8400, maxY: 9800 },
    delay,
    spawnFn: (x, y) => spawnRequinMarteau(k, x, y, player),
  });
  spawnWithRespawn(k, player, {
    bounds: { minX: -3000, maxX: 3000, minY: 8000, maxY: 9600 },
    delay,
    spawnFn: (x, y) => spawnRequinTigre(k, x, y, player),
  });

  const groups = [
    { count: 8, spawnFn: (x, y) => spawnMonstreLance(k, x, y, player) },
    { count: 6, spawnFn: (x, y) => spawnSireneMage(k, x, y, player) },
    { count: 8, spawnFn: (x, y) => spawnPoissonExplosif(k, x, y, player) },
    { count: 10, spawnFn: (x, y) => spawnPoissonLanterne(k, x, y, player) },
    { count: 8, spawnFn: (x, y) => spawnMine(k, x, y, true) },
  ];

  for (const { count, spawnFn } of groups) {
    for (let i = 0; i < count; i++) {
      spawnWithRespawn(k, player, { bounds, delay, spawnFn });
    }
  }

  // ==========================================
  // 🔱 LE BOSS FINAL UNIQUE : LE BOSS REQUIN 🔱
  // Placé dans l'antre des abysses à 10 500 mètres (ne respawn pas)
  // ==========================================
  spawnBossRequin(k, 0, 10500, player);
}
