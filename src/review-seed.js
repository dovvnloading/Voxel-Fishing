/** URL-gated, reproducible gameplay randomness for review fixtures. */
const MAX_SEED = 0xffffffff;

/** Return an unsigned 32-bit decimal seed, or null when seeding is inactive. */
export function parseReviewSeed(search) {
  const params = new URLSearchParams(search);
  if (!params.has('diagnostics')) return null;
  const seeds = params.getAll('seed');
  if (seeds.length !== 1 || !seeds[0] || /[^0-9]/.test(seeds[0])) return null;
  const seed = Number(seeds[0]);
  return Number.isInteger(seed) && seed <= MAX_SEED ? seed : null;
}

/** Mulberry32: an independent, repeatable stream of numbers in [0, 1). */
export function createSeededRandom(seed) {
  if (!Number.isInteger(seed) || seed < 0 || seed > MAX_SEED) {
    throw new RangeError('Review seed must be an unsigned 32-bit integer');
  }
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
  };
}
