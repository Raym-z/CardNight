import { describe, expect, it } from "vitest";

import {
  assertZeroSum,
  computeBalances,
  optimizeSettlements,
  pairwiseDebts,
  settleGreedy,
  totalCents,
  transferCountSaved,
  validateTransfersAgainstBalances,
  type Balance,
  type LedgerEntry,
  type SettlementTransfer,
} from "@/lib/finance/settlement";
import { MoneyError } from "@/lib/finance/money";

function balances(entries: [string, number][]): Balance[] {
  return entries.map(([participantId, balanceCents]) => ({ participantId, balanceCents }));
}

function applyTransfers(input: Balance[], transfers: SettlementTransfer[]): Map<string, number> {
  const net = new Map(input.map((balance) => [balance.participantId, balance.balanceCents]));
  for (const transfer of transfers) {
    net.set(transfer.fromParticipantId, (net.get(transfer.fromParticipantId) ?? 0) + transfer.amountCents);
    net.set(transfer.toParticipantId, (net.get(transfer.toParticipantId) ?? 0) - transfer.amountCents);
  }
  return net;
}

describe("computeBalances", () => {
  it("keeps the session at zero", () => {
    const ledger: LedgerEntry[] = [
      { fromParticipantId: "a", toParticipantId: "b", amountCents: 2000 },
      { fromParticipantId: "c", toParticipantId: "b", amountCents: 1500 },
    ];
    const result = computeBalances(["a", "b", "c"], ledger);
    expect(result).toEqual([
      { participantId: "a", balanceCents: -2000 },
      { participantId: "b", balanceCents: 3500 },
      { participantId: "c", balanceCents: -1500 },
    ]);
    expect(totalCents(result)).toBe(0);
  });

  it("rejects negative and zero transaction amounts", () => {
    expect(() =>
      computeBalances(["a", "b"], [
        { fromParticipantId: "a", toParticipantId: "b", amountCents: -1 },
      ]),
    ).toThrow(MoneyError);
    expect(() =>
      computeBalances(["a", "b"], [
        { fromParticipantId: "a", toParticipantId: "b", amountCents: 0 },
      ]),
    ).toThrow(MoneyError);
  });

  it("rejects self-payments and unknown participants", () => {
    expect(() =>
      computeBalances(["a"], [{ fromParticipantId: "a", toParticipantId: "a", amountCents: 100 }]),
    ).toThrow(MoneyError);
    expect(() =>
      computeBalances(["a", "b"], [
        { fromParticipantId: "a", toParticipantId: "z", amountCents: 100 },
      ]),
    ).toThrow(MoneyError);
  });
});

describe("pairwiseDebts", () => {
  it("derives original individual debts from a chain", () => {
    const ledger: LedgerEntry[] = [
      { fromParticipantId: "a", toParticipantId: "b", amountCents: 2000 },
      { fromParticipantId: "b", toParticipantId: "c", amountCents: 2000 },
    ];
    expect(pairwiseDebts(ledger)).toEqual([
      { fromParticipantId: "a", toParticipantId: "b", amountCents: 2000 },
      { fromParticipantId: "b", toParticipantId: "c", amountCents: 2000 },
    ]);
  });

  it("nets flows between the same pair", () => {
    const ledger: LedgerEntry[] = [
      { fromParticipantId: "a", toParticipantId: "b", amountCents: 2000 },
      { fromParticipantId: "b", toParticipantId: "a", amountCents: 500 },
    ];
    expect(pairwiseDebts(ledger)).toEqual([
      { fromParticipantId: "a", toParticipantId: "b", amountCents: 1500 },
    ]);
  });
});

describe("settlement optimization", () => {
  it("handles one debtor and one creditor", () => {
    const input = balances([
      ["a", -2000],
      ["b", 2000],
    ]);
    const result = optimizeSettlements(input);
    expect(result.transfers).toEqual([
      { fromParticipantId: "a", toParticipantId: "b", amountCents: 2000 },
    ]);
    expect(applyTransfers(input, result.transfers).get("a")).toBe(0);
  });

  it("handles multiple debtors and creditors", () => {
    const input = balances([
      ["a", -5000],
      ["b", -3000],
      ["c", 4000],
      ["d", 4000],
    ]);
    const result = optimizeSettlements(input);
    expect(result.transfers).toHaveLength(3);
    expect(result.transfers.reduce((sum, transfer) => sum + transfer.amountCents, 0)).toBe(8000);
    validateTransfersAgainstBalances(input, result.transfers);
    for (const value of applyTransfers(input, result.transfers).values()) expect(value).toBe(0);
  });

  it("filters zero-balance players out of the plan", () => {
    const input = balances([
      ["a", -2000],
      ["b", 0],
      ["c", 2000],
      ["d", 0],
    ]);
    const result = optimizeSettlements(input);
    expect(result.accountCount).toBe(2);
    expect(result.transfers).toHaveLength(1);
    expect(result.transfers[0]).toMatchObject({ fromParticipantId: "a", toParticipantId: "c" });
  });

  it("returns no transfers for an all-zero session", () => {
    const input = balances([
      ["a", 0],
      ["b", 0],
    ]);
    const result = optimizeSettlements(input);
    expect(result.transfers).toEqual([]);
    expect(result.exact).toBe(true);
  });

  it("handles exactly offsetting balances", () => {
    const input = balances([
      ["a", 2500],
      ["b", -2500],
    ]);
    const result = optimizeSettlements(input);
    expect(result.transfers).toEqual([
      { fromParticipantId: "b", toParticipantId: "a", amountCents: 2500 },
    ]);
  });

  it("chooses a minimum-transfer solution among multiple valid combinations", () => {
    // Four zero-sum pairs can be resolved independently in four transfers.
    const input = balances([
      ["a", -1000],
      ["b", 1000],
      ["c", -500],
      ["d", 500],
    ]);
    const result = optimizeSettlements(input);
    expect(result.transfers).toHaveLength(2);
    validateTransfersAgainstBalances(input, result.transfers);
  });

  it("finds the minimum number of transfers for a zero-sum subset", () => {
    // Total = 0, but this can be split into two zero-sum groups:
    // {a: +20, b: -20} and {c: +30, d: -10, e: -20} => 1 + 2 = 3 transfers.
    const input = balances([
      ["a", 2000],
      ["b", -2000],
      ["c", 3000],
      ["d", -1000],
      ["e", -2000],
    ]);
    const result = optimizeSettlements(input);
    expect(result.exact).toBe(true);
    expect(result.transfers).toHaveLength(3);
    validateTransfersAgainstBalances(input, result.transfers);
  });

  it("supports decimal currency amounts represented in cents", () => {
    const input = balances([
      ["a", -1234],
      ["b", -766],
      ["c", 2000],
    ]);
    const result = optimizeSettlements(input);
    expect(result.transfers.reduce((sum, transfer) => sum + transfer.amountCents, 0)).toBe(2000);
    validateTransfersAgainstBalances(input, result.transfers);
  });

  it("conserves total debt and settles every account", () => {
    const input = balances([
      ["a", -5000],
      ["b", -3000],
      ["c", 4000],
      ["d", 4000],
    ]);
    const result = optimizeSettlements(input);
    const totalPaid = result.transfers.reduce((sum, transfer) => sum + transfer.amountCents, 0);
    expect(totalPaid).toBe(8000);
    expect(totalPaid).toBe(
      input.filter((balance) => balance.balanceCents > 0).reduce((sum, balance) => sum + balance.balanceCents, 0),
    );
  });

  it("rejects unbalanced input", () => {
    expect(() =>
      optimizeSettlements(
        balances([
          ["a", -100],
          ["b", 200],
        ]),
      ),
    ).toThrow(MoneyError);
  });

  it("is deterministic", () => {
    const input = balances([
      ["a", -5000],
      ["b", -3000],
      ["c", 4000],
      ["d", 4000],
    ]);
    expect(optimizeSettlements(input).transfers).toEqual(optimizeSettlements(input).transfers);
  });

  it("falls back to greedy for larger groups but still settles exactly", () => {
    const input: Balance[] = Array.from({ length: 20 }, (_, index) => ({
      participantId: `p${index}`,
      balanceCents: index < 10 ? -100 : 100,
    }));
    const result = optimizeSettlements(input);
    expect(result.exact).toBe(false);
    expect(result.transfers).toHaveLength(10);
    validateTransfersAgainstBalances(input, result.transfers);
  });
});

describe("greedy and validation helpers", () => {
  it("settles a chain in the minimum two transfers", () => {
    const input = balances([
      ["a", 2000],
      ["b", -500],
      ["c", 0],
      ["d", -1500],
    ]);
    const greedy = settleGreedy(input);
    expect(greedy).toHaveLength(2);
    validateTransfersAgainstBalances(input, greedy);
  });

  it("rejects a transfer list that does not cancel balances", () => {
    const input = balances([
      ["a", -2000],
      ["b", 2000],
    ]);
    expect(() =>
      validateTransfersAgainstBalances(input, [
        { fromParticipantId: "a", toParticipantId: "b", amountCents: 1999 },
      ]),
    ).toThrow(MoneyError);
  });

  it("rejects negative transfer amounts and self-payments", () => {
    const input = balances([
      ["a", -2000],
      ["b", 2000],
    ]);
    expect(() =>
      validateTransfersAgainstBalances(input, [
        { fromParticipantId: "a", toParticipantId: "b", amountCents: -2000 },
      ]),
    ).toThrow(MoneyError);
    expect(() =>
      validateTransfersAgainstBalances(input, [
        { fromParticipantId: "a", toParticipantId: "a", amountCents: 2000 },
      ]),
    ).toThrow(MoneyError);
  });

  it("computes transfers saved versus individual debts", () => {
    expect(transferCountSaved(3, 2)).toBe(1);
    expect(transferCountSaved(2, 5)).toBe(0);
  });

  it("asserts zero-sum", () => {
    expect(() => assertZeroSum(balances([["a", 1], ["b", -1]]))).not.toThrow();
    expect(() => assertZeroSum(balances([["a", 1], ["b", -2]]))).toThrow(MoneyError);
  });
});
