/**
 * Deterministic randomness for the demo dataset.
 *
 * Every generated day is seeded from its own key (branch + date), so the same
 * day always produces the same orders. That is what lets the live simulator
 * add "the orders since last time" without duplicating or reshuffling the
 * ones already stored.
 */
import { createHash } from "node:crypto";

/**
 * 32-bit hash of a string: FNV-1a, finished with the MurmurHash3 mixer so that
 * strings differing only in their last characters (consecutive dates) still
 * land far apart. Fast enough to call once per member per day.
 */
export function hashString(text) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b);
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0xc2b2ae35);
  hash ^= hash >>> 16;
  return hash >>> 0;
}

/** Spread a string over 128 bits (cyrb128), to seed a generator with a full-width state. */
function seedWords(text) {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    h1 = h2 ^ Math.imul(h1 ^ code, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ code, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ code, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ code, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  return [(h1 ^ h2 ^ h3 ^ h4) >>> 0, (h2 ^ h1) >>> 0, (h3 ^ h1) >>> 0, (h4 ^ h1) >>> 0];
}

/**
 * A random-number generator seeded from a string (sfc32). Its 128-bit state
 * keeps the streams for different days from running into one another.
 */
export function createRng(seed) {
  let [a, b, c, d] = seedWords(String(seed));

  /** Uniform in [0, 1). */
  function next() {
    a |= 0;
    b |= 0;
    c |= 0;
    d |= 0;
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  }
  // Discard the first few outputs so similar seeds diverge.
  for (let index = 0; index < 12; index += 1) next();

  /** Integer in [min, max]. */
  const int = (min, max) => min + Math.floor(next() * (max - min + 1));

  /** Float in [min, max). */
  const float = (min, max) => min + next() * (max - min);

  const chance = (probability) => next() < probability;

  const pick = (list) => list[Math.floor(next() * list.length)];

  /** Normally distributed value (Box–Muller). */
  function normal(mean = 0, deviation = 1) {
    const u = Math.max(next(), 1e-12);
    const v = next();
    return mean + deviation * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  /** Index chosen in proportion to the given weights. */
  function weightedIndex(weights) {
    let total = 0;
    for (const weight of weights) total += weight;
    let threshold = next() * total;
    for (let index = 0; index < weights.length; index += 1) {
      threshold -= weights[index];
      if (threshold < 0) return index;
    }
    return weights.length - 1;
  }

  return { next, int, float, chance, pick, normal, weightedIndex };
}

// Namespace for the ids below (a random UUID, fixed forever).
const NAMESPACE = Buffer.from("6f1d0c0e7b0a4c5e9d3a2f4b8c6e1a57", "hex");

/**
 * A stable id for a named thing: the same name always gives the same UUID
 * (RFC 9562 version 5, SHA-1 name-based). Used so regenerated rows keep
 * their primary keys.
 */
export function stableUuid(name) {
  const bytes = createHash("sha1").update(NAMESPACE).update(name).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
