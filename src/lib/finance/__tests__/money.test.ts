import { describe, expect, it } from "vitest";

import {
  formatCents,
  formatCompactCents,
  formatSignedCents,
  MoneyError,
  parseAmountToCents,
  parseSignedAmountToCents,
  assertCents,
} from "@/lib/finance/money";

describe("parseAmountToCents", () => {
  it("parses whole amounts", () => {
    expect(parseAmountToCents("12")).toBe(1200);
    expect(parseAmountToCents(" 20 ")).toBe(2000);
  });

  it("parses decimal currency amounts without floating point drift", () => {
    expect(parseAmountToCents("0.01")).toBe(1);
    expect(parseAmountToCents("0.1")).toBe(10);
    expect(parseAmountToCents("12.5")).toBe(1250);
    expect(parseAmountToCents("12.50")).toBe(1250);
    expect(parseAmountToCents("999999999.99")).toBeNull();
  });

  it("rejects negative, zero, malformed, and excessive amounts", () => {
    expect(parseAmountToCents("-5")).toBeNull();
    expect(parseAmountToCents("-0.01")).toBeNull();
    expect(parseAmountToCents("0")).toBeNull();
    expect(parseAmountToCents("0.00")).toBeNull();
    expect(parseAmountToCents("1.234")).toBeNull();
    expect(parseAmountToCents("abc")).toBeNull();
    expect(parseAmountToCents("1,000")).toBeNull();
    expect(parseAmountToCents("100000000.01")).toBeNull();
  });
});

describe("parseSignedAmountToCents", () => {
  it("parses positive, negative, zero, and signed decimal amounts", () => {
    expect(parseSignedAmountToCents("35")).toBe(3500);
    expect(parseSignedAmountToCents("+35")).toBe(3500);
    expect(parseSignedAmountToCents("-10")).toBe(-1000);
    expect(parseSignedAmountToCents("-0.01")).toBe(-1);
    expect(parseSignedAmountToCents("0")).toBe(0);
    expect(parseSignedAmountToCents("0.00")).toBe(0);
  });

  it("rejects malformed or excessive signed amounts", () => {
    expect(parseSignedAmountToCents("abc")).toBeNull();
    expect(parseSignedAmountToCents("1.234")).toBeNull();
    expect(parseSignedAmountToCents("100000000.01")).toBeNull();
  });
});

describe("formatting", () => {
  it("formats cents with and without fractions", () => {
    expect(formatCents(2000)).toBe("IDR 20");
    expect(formatCents(2050)).toBe("IDR 20,50");
    expect(formatCents(-1550, "€")).toBe("€15.50");
    expect(formatCents(123456789)).toBe("IDR 1.234.567,89");
  });

  it("formats signed values and compact values", () => {
    expect(formatSignedCents(2000)).toBe("+IDR 20");
    expect(formatSignedCents(-2000)).toBe("−IDR 20");
    expect(formatSignedCents(0)).toBe("IDR 0");
    expect(formatCompactCents(150000)).toBe("IDR 1.5k");
    expect(formatCompactCents(-250000)).toBe("−IDR 2.5k");
  });

  it("spaces ISO currency codes away from amounts", () => {
    expect(formatCents(2000, "USD")).toBe("USD 20");
    expect(formatCents(2000, "IDR")).toBe("IDR 20");
    expect(formatSignedCents(-2000, "EUR")).toBe("−EUR 20");
    expect(formatCompactCents(150000, "SGD")).toBe("SGD 1.5k");
  });

  it("uses Indonesian thousands separators for IDR", () => {
    expect(formatCents(1_500_000, "IDR")).toBe("IDR 15.000");
    expect(formatCents(-1_500_050, "IDR")).toBe("IDR 15.000,50");
    expect(formatSignedCents(1_500_000, "IDR")).toBe("+IDR 15.000");
  });

  it("rejects non-integer cents", () => {
    expect(() => assertCents(1.5)).toThrow(MoneyError);
    expect(() => formatCents(Number.NaN)).toThrow(MoneyError);
  });
});
