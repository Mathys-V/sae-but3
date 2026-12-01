import {
  spawnPieuvre,
  spawnPoissonLanterne,
  spawnSireneEpee,
  spawnSireneMage,
  spawnPoissonExplosif,
  spawnMine,
} from "../entities/ennemies/monsters.js";
import { RESPAWN_DELAYS, spawnWithRespawn } from "./respawnManager.js";

/**
 * Peuple la Zone 2 (3 000 m à 7 000 m - Cités & Cavernes) avec des menaces marines :
 * sirènes guerrières, sirènes mages, pieuvres géantes, poissons-lanternes et mines flottantes.
 * Chaque entité réapparaît automatiquement hors écran après sa destruction.
 *
 * @param {import("kaplay").KaplayCtx} k - Instance du contexte Kaplay.
 * @param {number} borderLeft - Limite X gauche d'apparition.
 * @param {number} borderRight - Limite X droite d'apparition.
 * @param {import("kaplay").GameObj} player - Référence du joueur cible.
 */
export function populateZone2(k, borderLeft, borderRight, player) {
  const bounds = { minX: borderLeft, maxX: borderRight, minY: 3000, maxY: 7000 };
  const delay = RESPAWN_DELAYS.zone2;

  const groups = [
    { count: 8, spawnFn: (x, y) => spawnSireneEpee(k, x, y, player) },
    { count: 6, spawnFn: (x, y) => spawnSireneMage(k, x, y, player) },
    { count: 8, spawnFn: (x, y) => spawnPoissonExplosif(k, x, y, player) },
    { count: 8, spawnFn: (x, y) => spawnPieuvre(k, x, y, player) },
    { count: 8, spawnFn: (x, y) => spawnPoissonLanterne(k, x, y, player) },
    { count: 8, spawnFn: (x, y) => spawnMine(k, x, y, false) },
  ];

  for (const { count, spawnFn } of groups) {
    for (let i = 0; i < count; i++) {
      spawnWithRespawn(k, player, { bounds, delay, spawnFn });
    }
  }
}
