import {
  spawnAnguille,
  spawnMeduse,
  spawnTortue,
} from "../entities/ennemies/fishes.js";
import { RESPAWN_DELAYS, spawnWithRespawn } from "./respawnManager.js";

/**
 * Peuple la Zone 1 (Surface à 3 000 m) avec des créatures pacifiques et défensives :
 * anguilles électriques, méduses dérivantes et tortues marines protectrices.
 * Chaque créature réapparaît automatiquement hors écran après sa disparition.
 *
 * @param {import("kaplay").KaplayCtx} k - Instance du contexte Kaplay.
 * @param {number} borderLeft - Limite X gauche d'apparition.
 * @param {number} borderRight - Limite X droite d'apparition.
 * @param {import("kaplay").GameObj} player - Référence du joueur cible.
 */
export function populateZone1(k, borderLeft, borderRight, player) {
  const bounds = { minX: borderLeft, maxX: borderRight, minY: 200, maxY: 3000 };
  const delay = RESPAWN_DELAYS.zone1;

  const groups = [
    { count: 18, spawnFn: (x, y) => spawnAnguille(k, x, y, player) },
    { count: 14, spawnFn: (x, y) => spawnMeduse(k, x, y, player) },
    { count: 6, spawnFn: (x, y) => spawnTortue(k, x, y, player) },
  ];

  for (const { count, spawnFn } of groups) {
    for (let i = 0; i < count; i++) {
      spawnWithRespawn(k, player, { bounds, delay, spawnFn });
    }
  }
}
