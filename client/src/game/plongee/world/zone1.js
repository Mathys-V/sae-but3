import {
  spawnAnguille,
  spawnMeduse,
  spawnTortue,
} from "../entities/ennemies/fishes.js";
import { RESPAWN_DELAYS, spawnZoneGroups } from "./respawnManager.js";

export function populateZone1(k, borderLeft, borderRight, player, genContext = {}) {
  const bounds = { minX: borderLeft, maxX: borderRight, minY: 200, maxY: 3000 };
  const delay = RESPAWN_DELAYS.zone1;

  const groups = [
    { count: 18, spawnFn: (x, y) => spawnAnguille(k, x, y, player) },
    { count: 14, spawnFn: (x, y) => spawnMeduse(k, x, y, player) },
    { count: 6, spawnFn: (x, y) => spawnTortue(k, x, y, player) },
  ];

  spawnZoneGroups(k, player, {
    bounds,
    delay,
    groups,
    zoneTag: "z1",
    rng: genContext.rng,
    scaling: genContext.scaling,
  });
}
