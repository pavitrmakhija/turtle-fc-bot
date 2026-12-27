/**
 * Deterministic seeded PRNG helpers for reproducible matches, spawns, and simulations.
 */

export type RngFn = () => number;

/** Converts an arbitrary string into a stable unsigned 32-bit integer seed. */
export function hashSeed(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Creates a fast, deterministic Mulberry32 generator returning values in [0, 1). */
export function createSeededRng(seed: number): RngFn {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Generates a random unsigned 32-bit seed for a new live match. */
export function randomSeed(): number {
  return Math.floor(Math.random() * 0xffffffff) >>> 0;
}

/** Picks an item from a non-empty array using the provided RNG. */
export function pickOne<T>(items: readonly T[], rng: RngFn): T {
  const idx = Math.min(items.length - 1, Math.floor(rng() * items.length));
  return items[idx]!;
}

/** Picks an entry from a weighted list; returns the final entry on floating-point edge cases. */
export function pickWeighted<T>(
  entries: ReadonlyArray<{ value: T; weight: number }>,
  rng: RngFn,
): T {
  const positive = entries.filter((e) => e.weight > 0);
  if (positive.length === 0) {
    throw new Error("pickWeighted requires at least one entry with positive weight");
  }
  const total = positive.reduce((sum, e) => sum + e.weight, 0);
  let cursor = rng() * total;
  for (const entry of positive) {
    cursor -= entry.weight;
    if (cursor <= 0) return entry.value;
  }
  return positive[positive.length - 1]!.value;
}

/** Returns a Fisher-Yates shuffled shallow copy of an array. */
export function shuffle<T>(items: readonly T[], rng: RngFn): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy;
}

/** Clamps a numeric value to [min, max]. */
export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
