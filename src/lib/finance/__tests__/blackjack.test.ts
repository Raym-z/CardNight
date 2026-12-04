import { describe, expect, it } from "vitest";

import {
  defaultBlackjackBetLimitsCents,
  maxManualNetCents,
  netForResultCents,
  validateBetCents,
  validateManualNetCents,
} from "@/lib/finance/blackjack";

describe("blackjack result net amounts", () => {
  it("pays 1x for a win and takes 1x for a loss", () => {
    expect(netForResultCents("win", 2000)).toBe(2000);
    expect(netForResultCents("lose", 2000)).toBe(-2000);
  });

  it("pushes a draw to zero", () => {
    expect(netForResultCents("draw", 2000)).toBe(0);
  });

  it("pays 1.5x net profit for a blackjack", () => {
    expect(netForResultCents("blackjack", 2000)).toBe(3000);
    expect(netForResultCents("blackjack", 2500)).toBe(3750);
  });

  it("rounds half-cent blackjack payouts up", () => {
    expect(netForResultCents("blackjack", 5)).toBe(8);
    expect(netForResultCents("blackjack", 1)).toBe(2);
    expect(netForResultCents("blackjack", 333)).toBe(500);
  });

  it("accepts positive, negative, and zero manual nets", () => {
    expect(netForResultCents("manual", 2000, 3500)).toBe(3500);
    expect(netForResultCents("manual", 2000, -1000)).toBe(-1000);
    expect(netForResultCents("manual", 2000, 0)).toBe(0);
  });

  it("rejects a manual result without an amount and a non-positive bet", () => {
    expect(() => netForResultCents("manual", 2000, null)).toThrow();
    expect(() => netForResultCents("win", 0)).toThrow();
  });
});

describe("bet validation", () => {
  it("accepts the minimum and maximum", () => {
    expect(validateBetCents(500, 500, 10000)).toBeNull();
    expect(validateBetCents(10000, 500, 10000)).toBeNull();
  });

  it("rejects zero, negative, below-minimum, above-maximum, and non-integer bets", () => {
    expect(validateBetCents(0, 500, 10000)).not.toBeNull();
    expect(validateBetCents(-500, 500, 10000)).not.toBeNull();
    expect(validateBetCents(499, 500, 10000)).not.toBeNull();
    expect(validateBetCents(10001, 500, 10000)).not.toBeNull();
    expect(validateBetCents(500.5, 500, 10000)).not.toBeNull();
    expect(validateBetCents(null, 500, 10000)).not.toBeNull();
  });
});

describe("manual net limits", () => {
  it("caps manual amounts at twenty times the maximum bet", () => {
    expect(maxManualNetCents(2000, 10000)).toBe(200000);
    expect(validateManualNetCents(3500, 2000, 10000)).toBeNull();
    expect(validateManualNetCents(-200000, 2000, 10000)).toBeNull();
    expect(validateManualNetCents(200001, 2000, 10000)).not.toBeNull();
  });

  it("rejects non-integer manual amounts", () => {
    expect(validateManualNetCents(10.5, 2000, 10000)).not.toBeNull();
  });
});

describe("default table limits", () => {
  it("uses whole-rupiah defaults for IDR", () => {
    expect(defaultBlackjackBetLimitsCents("IDR")).toEqual({
      minBetCents: 500_000,
      maxBetCents: 10_000_000,
    });
  });

  it("keeps 5.00 / 100.00 defaults for other currencies", () => {
    expect(defaultBlackjackBetLimitsCents("USD")).toEqual({
      minBetCents: 500,
      maxBetCents: 10_000,
    });
    expect(defaultBlackjackBetLimitsCents("SGD")).toEqual({
      minBetCents: 500,
      maxBetCents: 10_000,
    });
    expect(defaultBlackjackBetLimitsCents("EUR")).toEqual({
      minBetCents: 500,
      maxBetCents: 10_000,
    });
  });
});
