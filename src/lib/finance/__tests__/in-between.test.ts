import { describe, expect, it } from "vitest";

import {
  addBetCents,
  computeInBetweenFinalBalances,
  computePotCents,
  computePlayerNetCents,
  potFractionCents,
  quickBetPresetsCents,
  splitPotEquallyCents,
  validateInBetweenBetCents,
  type InBetweenLedgerEntry,
} from "@/lib/finance/in-between";

const seats = [
  { sessionParticipantId: "a" },
  { sessionParticipantId: "b" },
  { sessionParticipantId: "c" },
];

function entry(
  sessionParticipantId: string,
  direction: 1 | -1,
  amountCents: number,
  potId = "pot-1",
): InBetweenLedgerEntry {
  return {
    potId,
    sessionParticipantId,
    kind: direction === 1 ? "refill" : "bet_win",
    direction,
    amountCents,
  };
}

describe("In-Between pot arithmetic", () => {
  it("derives the pot from player entries", () => {
    const entries = [entry("a", 1, 1000), entry("b", 1, 1000), entry("c", 1, 1000)];
    expect(computePotCents(entries)).toBe(3000);
  });

  it("derives player net as winnings minus contributions", () => {
    const entries = [
      ...["a", "b", "c"].map((id) => entry(id, 1, 1000)),
      entry("a", -1, 3000),
    ];
    const net = computePlayerNetCents(entries);
    expect(net.get("a")).toBe(2000);
    expect(net.get("b")).toBe(-1000);
    expect(net.get("c")).toBe(-1000);
    expect([...net.values()].reduce((sum, value) => sum + value, 0)).toBe(0);
  });

  it("refunds a bet-free current pot when ending", () => {
    const entries = [
      ...["a", "b", "c"].map((id) => entry(id, 1, 1000)),
      entry("a", 1, 500),
    ];
    const balances = computeInBetweenFinalBalances({
      seats,
      entries,
      activePotId: "pot-1",
      hasBets: false,
    });
    expect(balances).toEqual([
      { participantId: "a", balanceCents: 0 },
      { participantId: "b", balanceCents: 0 },
      { participantId: "c", balanceCents: 0 },
    ]);
  });

  it("does not refund a current pot that has bets", () => {
    const entries = [
      ...["a", "b", "c"].map((id) => entry(id, 1, 1000)),
      entry("b", 1, 500),
    ];
    const balances = computeInBetweenFinalBalances({
      seats,
      entries,
      activePotId: "pot-1",
      hasBets: true,
    });
    expect(balances).toEqual([
      { participantId: "a", balanceCents: -1000 },
      { participantId: "b", balanceCents: -1500 },
      { participantId: "c", balanceCents: -1000 },
    ]);
  });
});

describe("In-Between equal share", () => {
  it("keeps the exact total when the pot does not divide evenly", () => {
    const plan = splitPotEquallyCents(1000, ["a", "b", "c"]);
    expect(plan).toEqual([
      { sessionParticipantId: "a", amountCents: 334 },
      { sessionParticipantId: "b", amountCents: 333 },
      { sessionParticipantId: "c", amountCents: 333 },
    ]);
    expect(plan.reduce((sum, item) => sum + item.amountCents, 0)).toBe(1000);
  });

  it("returns an empty plan when nobody is in the pot", () => {
    expect(splitPotEquallyCents(1000, [])).toEqual([]);
  });
});

describe("In-Between bet validation", () => {
  it("accepts a bet up to the pot", () => {
    expect(validateInBetweenBetCents(1000, 1000)).toBeNull();
  });

  it("rejects a bet above the pot", () => {
    expect(validateInBetweenBetCents(1001, 1000)).toBe("Bet cannot exceed the pot");
  });

  it("rejects a bet when the pot is empty", () => {
    expect(validateInBetweenBetCents(100, 0)).toBe("Collect a new pot first");
  });

  it("rejects non-positive bets", () => {
    expect(validateInBetweenBetCents(0, 1000)).toBe("Bet must be greater than zero");
    expect(validateInBetweenBetCents(-1, 1000)).toBe("Bet must be greater than zero");
  });
});

describe("In-Between quick bets", () => {
  it("uses IDR quick-bet presets", () => {
    expect(quickBetPresetsCents("IDR")).toEqual([
      100_000, 500_000, 1_000_000, 5_000_000, 10_000_000,
    ]);
  });

  it("uses the default quick-bet presets for other currencies", () => {
    expect(quickBetPresetsCents("USD")).toEqual([100, 500, 1_000, 5_000, 10_000]);
    expect(quickBetPresetsCents("EUR")).toEqual([100, 500, 1_000, 5_000, 10_000]);
  });

  it("adds chips cumulatively without exceeding the pot", () => {
    expect(addBetCents(null, 500_000, 10_000_000)).toBe(500_000);
    expect(addBetCents(500_000, 100_000, 10_000_000)).toBe(600_000);
    expect(addBetCents(9_900_000, 100_000, 10_000_000)).toBe(10_000_000);
    expect(addBetCents(9_950_000, 100_000, 10_000_000)).toBeNull();
  });

  it("computes half and quarter pot values", () => {
    expect(potFractionCents(10_000_000, 2)).toBe(5_000_000);
    expect(potFractionCents(10_000_000, 4)).toBe(2_500_000);
    expect(potFractionCents(999, 2)).toBe(499);
  });
});
