import { Faker, en } from "@faker-js/faker";

/**
 * Deterministic 32-bit PRNG (Mulberry32).
 * Completely avoids unseeded Math.random().
 */
export class SeededRandom {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  /**
   * Returns a float in [0, 1).
   */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /**
   * Returns an integer in [min, max] inclusive.
   */
  int(min: number, max: number): number {
    if (max < min) {
      throw new Error(`Invalid int range: [${min}, ${max}]`);
    }
    return min + Math.floor(this.next() * (max - min + 1));
  }

  /**
   * Returns true with the given probability in [0, 1].
   */
  chance(probability: number): boolean {
    if (probability <= 0) return false;
    if (probability >= 1) return true;
    return this.next() < probability;
  }

  /**
   * Picks one element uniformly at random.
   */
  pick<T>(items: readonly T[]): T {
    if (items.length === 0) {
      throw new Error("Cannot pick from an empty array.");
    }
    const index = this.int(0, items.length - 1);
    const value = items[index];
    if (value === undefined) {
      throw new Error("Unexpected undefined element during pick.");
    }
    return value;
  }

  /**
   * Picks one element using positive numeric weights.
   */
  weightedPick<T>(entries: readonly { item: T; weight: number }[]): T {
    if (entries.length === 0) {
      throw new Error("Cannot weightedPick from an empty array.");
    }
    let totalWeight = 0;
    for (const entry of entries) {
      if (entry.weight > 0) {
        totalWeight += entry.weight;
      }
    }
    if (totalWeight <= 0) {
      throw new Error("weightedPick requires at least one positive weight.");
    }

    let cursor = this.next() * totalWeight;
    for (const entry of entries) {
      if (entry.weight <= 0) {
        continue;
      }
      cursor -= entry.weight;
      if (cursor <= 0) {
        return entry.item;
      }
    }

    // Fallback to the last positive-weight entry due to float precision.
    for (let i = entries.length - 1; i >= 0; i--) {
      const entry = entries[i];
      if (entry && entry.weight > 0) {
        return entry.item;
      }
    }
    throw new Error("Failed to select a weighted item.");
  }

  /**
   * Returns a new Fisher-Yates shuffled copy of the array.
   */
  shuffle<T>(items: readonly T[]): T[] {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = this.int(0, i);
      const tmp = copy[i]!;
      copy[i] = copy[j]!;
      copy[j] = tmp;
    }
    return copy;
  }

  /**
   * Generates a deterministic RFC-4122 UUIDv4-formatted string.
   */
  uuid(): string {
    const bytes = new Uint8Array(16);
    for (let i = 0; i < 16; i++) {
      bytes[i] = this.int(0, 255);
    }
    // Version 4
    bytes[6] = (bytes[6]! & 0x0f) | 0x40;
    // Variant 10xx
    bytes[8] = (bytes[8]! & 0x3f) | 0x80;

    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
  }
}

/**
 * Creates a freshly seeded Faker instance for deterministic synthetic data.
 */
export function createSeededFaker(seed: number): Faker {
  const faker = new Faker({ locale: [en] });
  faker.seed(seed);
  return faker;
}
