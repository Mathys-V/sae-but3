export const ARENA_W = 1024;
export const ARENA_H = 768;
export const FLOOR_Y = 652;
export const LEFT_WALL = 54;
export const RIGHT_WALL = 970;
export const CEILING_Y = 46;

/**
 * 3 pupitres-plateformes de l'amphithéâtre (traversables par le dessous).
 */
export const ARENA_PLATFORMS = [
  { id: "desk-left", x: 136, y: 505, w: 196, h: 16 },
  { id: "desk-center", x: 414, y: 382, w: 196, h: 16 },
  { id: "desk-right", x: 692, y: 505, w: 196, h: 16 },
];

export const PHASE3_WAVE1_BEACONS = [
  { x: 220, y: 280 },
  { x: 804, y: 280 },
];

export const PHASE3_WAVE2_BEACONS = [
  { x: 185, y: 235 },
  { x: 512, y: 175 },
  { x: 839, y: 235 },
];

/**
 * Adapte les PV totaux du Doyen 404 au nombre d'étudiants dans le salon.
 */
export function getScaledBossMaxHp(playerCount = 1) {
  const count = Math.max(1, Math.min(4, Number(playerCount) || 1));
  return 2400 + (count - 1) * 1100;
}
