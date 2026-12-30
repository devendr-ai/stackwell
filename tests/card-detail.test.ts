import { describe, expect, it } from "vitest";
import { benefitCadence, payLink, perYearCents, pointsToCents, redemptions, verdictOf } from "@/domain/card-detail";

describe("card detail helpers", () => {
  it("offers the Stackwell value first, then typical cash values", () => {
    const r = redemptions("amex_mr", "transferable", 1.2);
    expect(r.map((x) => [x.label, x.cpp])).toEqual([["Your Stackwell value", 1.2], ["Statement credit", 0.6]]);
    expect(redemptions("chase_ur", "transferable", 1)).toHaveLength(1); // cash value equals the user's value
    expect(redemptions("cash", "cash", 1)[0].label).toBe("Cash back");
  });
  it("converts points", () => { expect(pointsToCents(100, 1.5)).toBe(150); expect(pointsToCents(80000, 1.25)).toBe(100000); });
  it("annualizes benefits", () => {
    expect(perYearCents({ amountCents: 1000, periodUnit: "month", periodCount: 1, isOneTime: false })).toBe(12000);
    expect(perYearCents({ amountCents: 12000, periodUnit: "year", periodCount: 4, isOneTime: false })).toBe(3000);
    expect(perYearCents({ amountCents: 5000, periodUnit: "half", periodCount: 1, isOneTime: false })).toBe(10000);
    expect(perYearCents({ amountCents: 30000, periodUnit: null, periodCount: 1, isOneTime: true })).toBe(0);
    expect(benefitCadence({ amountCents: 1000, periodUnit: "month", periodCount: 1, isOneTime: false })).toBe("$10 per month · $120 a year");
    expect(benefitCadence({ amountCents: 12000, periodUnit: "year", periodCount: 4, isOneTime: false })).toBe("$120 every 4 years");
  });
  it("words the verdict", () => {
    expect(verdictOf({ verdict: "keep", feeCents: 79500, gotBackCents: 157300, gapCents: 0 })).toMatchObject({ stamp: "Worth it", answer: "Yes" });
    expect(verdictOf({ verdict: "review", feeCents: 89500, gotBackCents: 10000, gapCents: 79500 }).answer).toBe("No");
  });
  it("finds where to pay", () => { expect(payLink("Citibank")?.name).toBe("Citi"); expect(payLink("Harbor Bank")).toBeNull(); });
});
