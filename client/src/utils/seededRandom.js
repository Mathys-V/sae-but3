/**
 * Générateur pseudo-aléatoire déterministe (Mulberry32) partagé entre les jeux multijoueurs.
 * Tous les membres d'un même salon utilisant le même `worldSeed` obtiennent la même séquence.
 */

export function normalizeSeed(seed) {
  const num = Number(seed);
  if (!Number.isFinite(num) || num === 0) return 4042026;
  return (Math.abs(Math.trunc(num)) >>> 0) || 4042026;
}

export function createSeededRng(seed) {
  let state = normalizeSeed(seed);
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededRandRange(rng, min, max) {
  const randomFn = typeof rng === "function" ? rng : Math.random;
  return min + randomFn() * (max - min);
}

export function seededShuffle(items, rng = Math.random) {
  const clone = [...items];
  for (let i = clone.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [clone[i], clone[j]] = [clone[j], clone[i]];
  }
  return clone;
}
