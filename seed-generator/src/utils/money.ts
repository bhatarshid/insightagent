import type { MoneyString } from "../types.js";

const MONEY_PATTERN = /^-?\d+\.\d{2}$/;

/**
 * Formats integer cents to an exact 2-decimal string suitable for PostgreSQL NUMERIC(12,2).
 */
export function centsToMoney(cents: number): MoneyString {
  if (!Number.isSafeInteger(cents)) {
    throw new Error(`Expected safe integer cents, received: ${cents}`);
  }
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100);
  const remainder = abs % 100;
  return `${sign}${dollars}.${remainder.toString().padStart(2, "0")}`;
}

/**
 * Parses a strict 2-decimal monetary string (e.g. "129.99") into exact integer cents.
 */
export function moneyToCents(value: MoneyString): number {
  if (!MONEY_PATTERN.test(value)) {
    throw new Error(`Invalid monetary string format: "${value}". Expected "0.00".`);
  }
  const negative = value.startsWith("-");
  const normalized = negative ? value.slice(1) : value;
  const parts = normalized.split(".");
  const dollars = Number.parseInt(parts[0] ?? "0", 10);
  const cents = Number.parseInt(parts[1] ?? "0", 10);
  const total = dollars * 100 + cents;
  if (!Number.isSafeInteger(total)) {
    throw new Error(`Monetary value exceeds safe integer cents: "${value}".`);
  }
  return negative ? -total : total;
}

/**
 * Applies basis points (1 bps = 0.01%) to integer cents using half-up integer rounding.
 * Example: applyBps(10000, 800) => 800 (8.00% of $100.00 = $8.00)
 */
export function applyBps(amountCents: number, bps: number): number {
  if (!Number.isSafeInteger(amountCents) || !Number.isSafeInteger(bps)) {
    throw new Error(`applyBps requires safe integers: amountCents=${amountCents}, bps=${bps}`);
  }
  if (amountCents < 0 || bps < 0) {
    throw new Error(`applyBps requires non-negative values: amountCents=${amountCents}, bps=${bps}`);
  }
  // Using BigInt avoids intermediate overflow on large amounts.
  const numerator = BigInt(amountCents) * BigInt(bps) + 5000n;
  return Number(numerator / 10000n);
}

/**
 * Computes exact line total in cents: (quantity * unitPriceCents) - discountCents.
 */
export function calculateLineTotalCents(
  quantity: number,
  unitPriceCents: number,
  discountCents: number,
): number {
  const gross = quantity * unitPriceCents;
  if (!Number.isSafeInteger(gross)) {
    throw new Error(`Gross line amount overflow: qty=${quantity}, unitPriceCents=${unitPriceCents}`);
  }
  return gross - discountCents;
}

/**
 * Computes exact order total in cents: subtotal - discount + tax + shipping.
 */
export function calculateOrderTotalCents(
  subtotalCents: number,
  discountCents: number,
  taxCents: number,
  shippingCents: number,
): number {
  return subtotalCents - discountCents + taxCents + shippingCents;
}
