/**
 * Équilibrage dynamique de la difficulté pour L'Odyssée (plongee) en multijoueur (2 à 4 joueurs).
 */

export const SOS_BUBBLE_DURATION_SEC = 30;
export const REVIVE_HOLD_DURATION_SEC = 10;
export const REVIVE_INTERACT_RADIUS = 160;
export const REVIVE_HP_RATIO = 0.35;
export const REVIVE_O2_RATIO = 0.4;

export function computeReviveRestoreStats(maxHp, maxO2) {
  const safeMaxHp = Number(maxHp) || 100;
  const safeMaxO2 = Number(maxO2) || 60;
  return {
    hp: Math.max(15, Math.round(safeMaxHp * REVIVE_HP_RATIO)),
    o2: Math.max(15, Math.round(safeMaxO2 * REVIVE_O2_RATIO)),
  };
}

const PLONGEE_SCALING_TABLE = {
  1: { monsterHpMult: 1.0, bossHp: 600, spawnMult: 1.0, enemyDamageMult: 1.0, sosDurationSec: 0 },
  2: { monsterHpMult: 1.75, bossHp: 1150, spawnMult: 1.2, enemyDamageMult: 1.15, sosDurationSec: SOS_BUBBLE_DURATION_SEC },
  3: { monsterHpMult: 2.45, bossHp: 1700, spawnMult: 1.35, enemyDamageMult: 1.25, sosDurationSec: SOS_BUBBLE_DURATION_SEC },
  4: { monsterHpMult: 3.1, bossHp: 2250, spawnMult: 1.5, enemyDamageMult: 1.35, sosDurationSec: SOS_BUBBLE_DURATION_SEC },
};

export function getPlongeeMultiScaling(playerCount = 1) {
  const clamped = Math.max(1, Math.min(4, Math.round(Number(playerCount) || 1)));
  return { ...PLONGEE_SCALING_TABLE[clamped], playerCount: clamped };
}

export function scaleSpawnCount(baseCount, spawnMult = 1.0) {
  return Math.max(1, Math.round(Number(baseCount) * Number(spawnMult || 1)));
}

export function scaleHpValue(baseHp, hpMult = 1.0) {
  return Math.max(1, Math.round(Number(baseHp) * Number(hpMult || 1)));
}

export function applyMultiScalingToEntity(entity, scaling, enemyId = null) {
  if (!entity) return entity;
  if (enemyId) {
    entity.enemyId = enemyId;
  }
  if (!scaling || scaling.playerCount <= 1) return entity;

  const isBoss = Boolean(entity.is?.("boss") || entity.is?.("requin-boss"));
  if (typeof entity.hp === "function" && typeof entity.setHP === "function") {
    const baseHp = entity.hp();
    const scaledHp = isBoss
      ? scaling.bossHp
      : scaleHpValue(baseHp, scaling.monsterHpMult);
    entity.setHP(scaledHp);
    entity._maxHpSnapshot = scaledHp;
  }

  if (typeof entity.damage === "number") {
    entity.damage = Math.max(1, Math.round(entity.damage * scaling.enemyDamageMult));
  }
  if (typeof entity.chargeDamage === "number") {
    entity.chargeDamage = Math.max(1, Math.round(entity.chargeDamage * scaling.enemyDamageMult));
  }
  if (typeof entity.projectileDamage === "number") {
    entity.projectileDamage = Math.max(1, Math.round(entity.projectileDamage * scaling.enemyDamageMult));
  }
  return entity;
}
