import {
  spawnPieuvre,
  spawnPoissonLanterne,
  spawnSireneEpee,
  spawnSireneMage,
  spawnPoissonExplosif,
  spawnMine,
} from "../entities/ennemies/monsters.js";
import { RESPAWN_DELAYS, spawnZoneGroups } from "./respawnManager.js";

export function populateZone2(k, borderLeft, borderRight, player, genContext = {}) {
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

  spawnZoneGroups(k, player, {
    bounds,
    delay,
    groups,
    zoneTag: "z2",
    rng: genContext.rng,
    scaling: genContext.scaling,
  });
}
