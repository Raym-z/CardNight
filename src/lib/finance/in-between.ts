import { MoneyError, assertCents } from "@/lib/finance/money";
import type { Balance } from "@/lib/finance/settlement";
import type { Database } from "@/lib/database.types";

export type InBetweenEntryKind = Database["public"]["Enums"]["in_between_entry_kind"];
export type InBetweenTurnAction = Database["public"]["Enums"]["in_between_turn_action"];

export type InBetweenLedgerEntry = {
  potId: string;
  sessionParticipantId: string;
  kind: InBetweenEntryKind;
  direction: number;
  amountCents: number;
};

export type InBetweenPreviewSeat = {
  sessionParticipantId: string;
};

export function entryPotEffectCents(entry: InBetweenLedgerEntry): number {
  return entry.direction * assertCents(entry.amountCents);
}

export function entryPlayerEffectCents(entry: InBetweenLedgerEntry): number {
  return -entry.direction * assertCents(entry.amountCents);
}

export function computePotCents(entries: InBetweenLedgerEntry[]): number {
  return entries.reduce((sum, entry) => sum + entryPotEffectCents(entry), 0);
}

export function computePlayerNetCents(entries: InBetweenLedgerEntry[]): Map<string, number> {
  const net = new Map<string, number>();
  for (const entry of entries) {
    net.set(
      entry.sessionParticipantId,
      (net.get(entry.sessionParticipantId) ?? 0) + entryPlayerEffectCents(entry),
    );
  }
  return net;
}

export function computeCurrentPotContributionCents(
  entries: InBetweenLedgerEntry[],
  activePotId: string | null,
): Map<string, number> {
  const contribution = new Map<string, number>();
  if (!activePotId) return contribution;
  for (const entry of entries) {
    if (entry.potId !== activePotId) continue;
    contribution.set(
      entry.sessionParticipantId,
      (contribution.get(entry.sessionParticipantId) ?? 0) + entryPotEffectCents(entry),
    );
  }
  return contribution;
}

/**
 * Final balances if the game ended now. When the current pot has no bets, each
 * player's net contribution to that pot is refunded, exactly matching the
 * end_in_between_game RPC.
 */
export function computeInBetweenFinalBalances(input: {
  seats: InBetweenPreviewSeat[];
  entries: InBetweenLedgerEntry[];
  activePotId: string | null;
  hasBets: boolean;
}): Balance[] {
  const net = computePlayerNetCents(input.entries);
  const contribution = computeCurrentPotContributionCents(input.entries, input.activePotId);
  return input.seats.map((seat) => {
    const refund = input.hasBets ? 0 : (contribution.get(seat.sessionParticipantId) ?? 0);
    return {
      participantId: seat.sessionParticipantId,
      balanceCents: (net.get(seat.sessionParticipantId) ?? 0) + refund,
    };
  });
}

export function validateInBetweenBetCents(amountCents: number | null, potCents: number): string | null {
  if (amountCents === null || !Number.isSafeInteger(amountCents) || amountCents <= 0) {
    return "Bet must be greater than zero";
  }
  if (potCents <= 0) return "Collect a new pot first";
  if (amountCents > potCents) return "Bet cannot exceed the pot";
  if (amountCents > 1_000_000_000) return "Bet is too large";
  return null;
}

/**
 * Splits a pot into equal integer-cent shares. The remainder is assigned to the
 * earliest players in turn order, so the total is always exact.
 */
export function splitPotEquallyCents(
  potCents: number,
  orderedSeatIds: string[],
): { sessionParticipantId: string; amountCents: number }[] {
  assertCents(potCents);
  if (potCents < 0) throw new MoneyError("Pot cannot be negative");
  if (orderedSeatIds.length === 0) return [];

  const base = Math.floor(potCents / orderedSeatIds.length);
  const remainder = potCents % orderedSeatIds.length;
  return orderedSeatIds.map((sessionParticipantId, index) => ({
    sessionParticipantId,
    amountCents: base + (index < remainder ? 1 : 0),
  }));
}

export function entryKindLabel(kind: InBetweenEntryKind): string {
  switch (kind) {
    case "refill":
      return "Pot refill";
    case "bet_loss":
      return "Lost bet";
    case "deposit":
      return "Added to pot";
    case "bet_win":
      return "Won bet";
    case "share":
      return "Pot share";
    case "refund":
      return "Refund";
    case "withdrawal":
      return "Removed from pot";
    case "reversal":
      return "Undo";
  }
}

export function turnActionLabel(action: InBetweenTurnAction): string {
  switch (action) {
    case "win":
      return "Won";
    case "lose":
      return "Lost";
    case "skip":
      return "Skipped turn";
  }
}

const IDR_BET_PRESETS_CENTS = [100_000, 500_000, 1_000_000, 5_000_000, 10_000_000] as const;
const DEFAULT_BET_PRESETS_CENTS = [100, 500, 1_000, 5_000, 10_000] as const;

/**
 * Fixed quick-bet values for the room currency. These are intentionally not
 * configurable per room; pot-relative buttons cover the dynamic cases.
 */
export function quickBetPresetsCents(currencySymbol: string): number[] {
  return currencySymbol === "IDR"
    ? [...IDR_BET_PRESETS_CENTS]
    : [...DEFAULT_BET_PRESETS_CENTS];
}

/** Adds a quick-bet value to the current amount, refusing to exceed the pot. */
export function addBetCents(
  currentCents: number | null,
  addCents: number,
  potCents: number,
): number | null {
  if (!Number.isSafeInteger(addCents) || addCents <= 0) return null;
  if (!Number.isSafeInteger(potCents) || potCents <= 0) return null;
  const current = currentCents ?? 0;
  if (!Number.isSafeInteger(current) || current < 0) return null;
  const next = current + addCents;
  if (next > potCents) return null;
  return next;
}

/** Whole-cent pot fraction, rounded down. */
export function potFractionCents(potCents: number, denominator: 2 | 4): number {
  assertCents(potCents);
  if (potCents < 0) throw new MoneyError("Pot cannot be negative");
  return Math.floor(potCents / denominator);
}

