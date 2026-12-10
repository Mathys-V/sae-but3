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
import { applyMultiScalingToEntity } from "../core/difficultyScaling.js";
import { registerSyncedEnemy } from "../core/enemySyncRegistry.js";
import { stats } from "../entities/stats.js";
import { RESPAWN_DELAYS, spawnWithRespawn, spawnZoneGroups } from "./respawnManager.js";

export function populateZone3(k, borderLeft, borderRight, player, genContext = {}) {
  const bounds = { minX: borderLeft, maxX: borderRight, minY: 7000, maxY: 11200 };
  const delay = RESPAWN_DELAYS.zone3;
  const { rng, scaling } = genContext;

  const rarePredators = [
    {
      id: "z3_rare_m1",
      bounds: { minX: borderLeft, maxX: -1500, minY: 7600, maxY: 9200 },
      spawnFn: (x, y) => spawnRequinMarteau(k, x, y, player),
    },
    {
      id: "z3_rare_m2",
      bounds: { minX: 1500, maxX: borderRight, minY: 8400, maxY: 9800 },
      spawnFn: (x, y) => spawnRequinMarteau(k, x, y, player),
    },
    {
      id: "z3_rare_t1",
      bounds: { minX: -3000, maxX: 3000, minY: 8000, maxY: 9600 },
      spawnFn: (x, y) => spawnRequinTigre(k, x, y, player),
    },
  ];

  for (const pred of rarePredators) {
    spawnWithRespawn(k, player, {
      bounds: pred.bounds,
      delay,
      spawnFn: pred.spawnFn,
      rng,
      scaling,
      enemyId: pred.id,
    });
  }

  const groups = [
    { count: 8, spawnFn: (x, y) => spawnMonstreLance(k, x, y, player) },
    { count: 6, spawnFn: (x, y) => spawnSireneMage(k, x, y, player) },
    { count: 8, spawnFn: (x, y) => spawnPoissonExplosif(k, x, y, player) },
    { count: 10, spawnFn: (x, y) => spawnPoissonLanterne(k, x, y, player) },
    { count: 8, spawnFn: (x, y) => spawnMine(k, x, y, true) },
  ];

  spawnZoneGroups(k, player, {
    bounds,
    delay,
    groups,
    zoneTag: "z3",
    rng,
    scaling,
  });

  // Boss Requin unique à 10 500m (scalé selon le nombre de joueurs)
  const boss = spawnBossRequin(k, 0, 10500, player);
  applyMultiScalingToEntity(boss, scaling, "z3_boss_requin");
  registerSyncedEnemy("z3_boss_requin", boss);
  if (scaling?.bossHp) {
    stats.bossHp = scaling.bossHp;
    stats.bossMaxHp = scaling.bossHp;
  }
}
