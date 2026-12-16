import { getScaledBossMaxHp } from "./arena/bossArenaConfig.js";

/**
 * Équilibrage dynamique multi-phases du Boss Final (Le Doyen 404) pour 1 à 4 joueurs.
 */
const BOSS_SCALING_TABLE = {
  1: {
    phase1RequiredSeals: 4,
    phase2RequiredValidations: 5,
    phase2AdwareIntervalMs: 6500,
    phase3BeaconHpMult: 1.0,
    phase3ExtraHazards: 0,
    phase4GoldOrbsCount: 1,
  },
  2: {
    phase1RequiredSeals: 6,
    phase2RequiredValidations: 8,
    phase2AdwareIntervalMs: 5500,
    phase3BeaconHpMult: 1.55,
    phase3ExtraHazards: 1,
    phase4GoldOrbsCount: 1,
  },
  3: {
    phase1RequiredSeals: 8,
    phase2RequiredValidations: 11,
    phase2AdwareIntervalMs: 4800,
    phase3BeaconHpMult: 2.1,
    phase3ExtraHazards: 2,
    phase4GoldOrbsCount: 2,
  },
  4: {
    phase1RequiredSeals: 10,
    phase2RequiredValidations: 14,
    phase2AdwareIntervalMs: 4200,
    phase3BeaconHpMult: 2.65,
    phase3ExtraHazards: 3,
    phase4GoldOrbsCount: 2,
  },
};

export function getBossMultiScaling(playerCount = 1) {
  const clamped = Math.max(1, Math.min(4, Math.round(Number(playerCount) || 1)));
  return {
    playerCount: clamped,
    bossMaxHp: getScaledBossMaxHp(clamped),
    ...BOSS_SCALING_TABLE[clamped],
  };
}
