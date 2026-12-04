import { DEFAULT_CURRENCY, currencyPrefix } from "@/lib/finance/currency";

/**
 * Money is represented as integer minor units (cents) everywhere. No floating
 * point arithmetic is ever used to compute a balance.
 */

export class MoneyError extends Error {}

const MAX_AMOUNT_CENTS = 1_000_000_000;

export function assertCents(value: number): number {
  if (!Number.isSafeInteger(value)) {
    throw new MoneyError("Amount must be a whole number of cents");
  }
  return value;
}

/** Parses a human amount ("12", "12.5", "12.50") into integer cents. */
export function parseAmountToCents(raw: string): number | null {
  const value = raw.trim();
  if (!/^\d{1,9}(?:\.\d{1,2})?$/.test(value)) return null;

  const [whole, fraction = ""] = value.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents > MAX_AMOUNT_CENTS) return null;
  return cents;
}

/**
 * Parses a signed human amount into integer cents. Used for manual blackjack
 * results, where zero, positive, and negative net amounts are all meaningful.
 */
export function parseSignedAmountToCents(raw: string): number | null {
  const value = raw.trim();
  if (!/^[+-]?\d{1,9}(?:\.\d{1,2})?$/.test(value)) return null;

  const negative = value.startsWith("-");
  const unsigned = value.replace(/^[+-]/, "");
  const [whole, fraction = ""] = unsigned.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents) || cents > MAX_AMOUNT_CENTS) return null;
  return negative ? -cents : cents;
}

export function formatCents(cents: number, symbol: string = DEFAULT_CURRENCY): string {
  assertCents(cents);
  const absolute = Math.abs(cents);
  const fractionDigits = absolute % 100 === 0 ? 0 : 2;
  const amount = new Intl.NumberFormat(symbol === "IDR" ? "id-ID" : "en-US", {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(absolute / 100);
  return `${currencyPrefix(symbol)}${amount}`;
}

export function formatSignedCents(cents: number, symbol: string = DEFAULT_CURRENCY): string {
  assertCents(cents);
  const prefix = cents > 0 ? "+" : cents < 0 ? "−" : "";
  return `${prefix}${formatCents(cents, symbol)}`;
}

export function formatCompactCents(cents: number, symbol: string = DEFAULT_CURRENCY): string {
  assertCents(cents);
  const absolute = Math.abs(cents);
  const prefix = cents < 0 ? "−" : "";
  const currency = currencyPrefix(symbol);
  if (absolute < 100_000) return `${prefix}${formatCents(absolute, symbol)}`;
  if (absolute < 100_000_000) {
    const value = absolute / 100_000;
    return `${prefix}${currency}${value.toFixed(value >= 10 ? 0 : 1)}k`;
  }
  const value = absolute / 100_000_000;
  return `${prefix}${currency}${value.toFixed(value >= 10 ? 0 : 1)}m`;
}

/** Formats a whole percentage from an integer ratio (0-1). */
export function formatPercent(value: number): string {
  return `${Math.round(value * 100)}%`;
}
