/**
 * Pure blackjack result arithmetic.
 *
 * The database mirrors this logic in `round_result_net_cents`; this module is
 * used for instant UI previews and unit tests. All amounts are integer cents.
 */

export type RoundResultType = "win" | "lose" | "draw" | "blackjack" | "manual";

export const ROUND_RESULT_TYPES: RoundResultType[] = [
  "win",
  "lose",
  "draw",
  "blackjack",
  "manual",
];

export const MAX_BET_CENTS = 1_000_000_000;
export const MAX_MANUAL_MULTIPLIER = 20;

/**
 * Default first-round limits, in minor units. IDR uses whole-rupiah defaults
 * that are meaningful for a card night (5.000 / 100.000).
 */
export function defaultBlackjackBetLimitsCents(currencySymbol: string): {
  minBetCents: number;
  maxBetCents: number;
} {
  if (currencySymbol === "IDR") {
    return { minBetCents: 500_000, maxBetCents: 10_000_000 };
  }
  return { minBetCents: 500, maxBetCents: 10_000 };
}

export function netForResultCents(
  resultType: RoundResultType,
  betCents: number,
  manualNetCents: number | null = null,
): number {
  if (!Number.isSafeInteger(betCents) || betCents <= 0) {
    throw new Error("A positive bet is required");
  }

  switch (resultType) {
    case "win":
      return betCents;
    case "lose":
      return -betCents;
    case "draw":
      return 0;
    case "blackjack":
      // 1.5x profit, rounded half-up to the nearest cent.
      return Math.floor((betCents * 3 + 1) / 2);
    case "manual":
      if (manualNetCents === null || !Number.isSafeInteger(manualNetCents)) {
        throw new Error("Enter a manual amount");
      }
      return manualNetCents;
  }
}

export function maxManualNetCents(betCents: number, maxBetCents: number): number {
  return Math.min(
    MAX_BET_CENTS,
    Math.max(Math.max(betCents, maxBetCents), 1) * MAX_MANUAL_MULTIPLIER,
  );
}

export function validateBetCents(
  betCents: number | null,
  minBetCents: number,
  maxBetCents: number,
): string | null {
  if (betCents === null || !Number.isSafeInteger(betCents) || betCents <= 0) {
    return "Bet must be greater than zero";
  }
  if (betCents < minBetCents) return "Bet is below the table minimum";
  if (betCents > maxBetCents) return "Bet is above the table maximum";
  if (betCents > MAX_BET_CENTS) return "Bet is too large";
  return null;
}

export function validateManualNetCents(
  manualNetCents: number | null,
  betCents: number,
  maxBetCents: number,
): string | null {
  if (manualNetCents === null || !Number.isSafeInteger(manualNetCents)) {
    return "Enter a manual net amount";
  }
  if (Math.abs(manualNetCents) > maxManualNetCents(betCents, maxBetCents)) {
    return "Manual amount is outside the allowed range";
  }
  return null;
}

export function resultLabel(resultType: RoundResultType | null): string {
  switch (resultType) {
    case "win":
      return "Win";
    case "lose":
      return "Lose";
    case "draw":
      return "Draw";
    case "blackjack":
      return "Blackjack";
    case "manual":
      return "Manual";
    default:
      return "No result";
  }
}
