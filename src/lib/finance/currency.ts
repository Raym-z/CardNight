export const CURRENCY_CODES = ["IDR", "USD", "SGD", "EUR"] as const;

export type CurrencyCode = (typeof CURRENCY_CODES)[number];

export const DEFAULT_CURRENCY: CurrencyCode = "USD";

export const CURRENCY_OPTIONS: { value: CurrencyCode; label: string }[] = [
  { value: "IDR", label: "IDR — Indonesian rupiah" },
  { value: "USD", label: "USD — US dollar" },
  { value: "SGD", label: "SGD — Singapore dollar" },
  { value: "EUR", label: "EUR — Euro" },
];

export function isCurrencyCode(value: string): value is CurrencyCode {
  return (CURRENCY_CODES as readonly string[]).includes(value);
}

/** Keeps a space between ISO codes and amounts, but not before a symbol. */
export function currencyPrefix(currency: string): string {
  return /^[A-Z]{3}$/.test(currency) ? `${currency} ` : currency;
}
