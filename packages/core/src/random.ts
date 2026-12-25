/** Seeded random numbers. The same seed gives the same sequence on every platform (integer arithmetic only). */
export interface Random {
  /** Uniform in [0, 1). */
  next(): number;
  /** Uniform in [min, max). */
  range(min: number, max: number): number;
  /** Uniform integer in [0, count). */
  int(count: number): number;
  /** Normal distribution, mean 0 and deviation 1. */
  normal(): number;
  /** An independent stream. Adding draws to one stream never changes another. */
  fork(label: string): Random;
}

/** FNV-1a, 32 bit. */
export function hashString(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function createRandom(seed: number | string): Random {
  const root = typeof seed === 'string' ? hashString(seed) : seed >>> 0;
  let state = root;
  // SplitMix32: full period, passes through every state, and has no weak seeds.
  const next = () => {
    state = (state + 0x9e3779b9) | 0;
    let z = state;
    z = Math.imul(z ^ (z >>> 16), 0x21f0aaad);
    z = Math.imul(z ^ (z >>> 15), 0x735a2d97);
    return ((z ^ (z >>> 15)) >>> 0) / 4294967296;
  };
  const random: Random = {
    next,
    range: (min, max) => min + (max - min) * next(),
    int: (count) => Math.floor(next() * count),
    normal: () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next()),
    fork: (label) => createRandom(hashString(`${root}/${label}`)),
  };
  return random;
}
