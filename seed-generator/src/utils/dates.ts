import type { SeededRandom } from "./random.js";

/**
 * Dataset date boundaries in UTC:
 * 2025-01-01T00:00:00.000Z through 2025-12-31T23:59:59.000Z
 */
export const YEAR_START_MS = Date.UTC(2025, 0, 1, 0, 0, 0, 0);
export const YEAR_END_MS = Date.UTC(2025, 11, 31, 23, 59, 59, 0);

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

export function msToIso(ms: number): string {
  return new Date(ms).toISOString();
}

export function clampMs(ms: number, minMs: number, maxMs: number): number {
  if (ms < minMs) return minMs;
  if (ms > maxMs) return maxMs;
  return ms;
}

export function getMonthBoundsMs(monthIndexZeroBased: number): { startMs: number; endMs: number } {
  const startMs = Date.UTC(2025, monthIndexZeroBased, 1, 0, 0, 0, 0);
  const nextMonthStartMs = Date.UTC(2025, monthIndexZeroBased + 1, 1, 0, 0, 0, 0);
  return {
    startMs,
    endMs: nextMonthStartMs - 1000,
  };
}

/**
 * Returns a random UTC timestamp within a specific month of 2025.
 * Respects optional maxMs so lifecycle events can fit strictly within 2025.
 */
export function randomTimestampInMonth(
  rng: SeededRandom,
  monthIndexZeroBased: number,
  maxMs: number = YEAR_END_MS,
): number {
  const bounds = getMonthBoundsMs(monthIndexZeroBased);
  const effectiveEnd = Math.min(bounds.endMs, maxMs);
  if (effectiveEnd <= bounds.startMs) {
    return bounds.startMs;
  }
  // Pick a random whole second for clean readable timestamps.
  const startSec = Math.floor(bounds.startMs / 1000);
  const endSec = Math.floor(effectiveEnd / 1000);
  return rng.int(startSec, endSec) * 1000;
}

/**
 * Adds a random duration in minutes while clamping strictly inside [baseMs + 1s, maxMs].
 */
export function addMinutesClamped(
  rng: SeededRandom,
  baseMs: number,
  minMinutes: number,
  maxMinutes: number,
  maxMs: number = YEAR_END_MS,
): number {
  if (baseMs >= maxMs) {
    return maxMs;
  }
  const deltaMinutes = rng.int(minMinutes, maxMinutes);
  const candidate = baseMs + deltaMinutes * MINUTE_MS;
  return clampMs(candidate, baseMs + 1000, maxMs);
}

/**
 * Adds a random duration in hours while clamping strictly inside [baseMs + 1s, maxMs].
 */
export function addHoursClamped(
  rng: SeededRandom,
  baseMs: number,
  minHours: number,
  maxHours: number,
  maxMs: number = YEAR_END_MS,
): number {
  if (baseMs >= maxMs) {
    return maxMs;
  }
  const deltaHours = rng.int(minHours, maxHours);
  const candidate = baseMs + deltaHours * HOUR_MS;
  return clampMs(candidate, baseMs + 1000, maxMs);
}
