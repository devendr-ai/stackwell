import { describe, expect, it } from "vitest";
import type { EngineCard } from "@/domain/engine";
import { isCardFee, monthlyEarned, prepareTxns, rewardCapture, type InsightTxn } from "@/domain/insights";
import type { EarningRule, Program } from "@/domain/types";

const prov = { sourceId: "test", verification: "verified" as const };
const rule = (key: string, kind: EarningRule["kind"], multiplier: number, categories: string[]): EarningRule => ({ ...prov, key, kind, multiplier, categories, merchants: [], choiceOptions: [], selectCount: 1, channel: "any", requiresActivation: false, exclusions: [] });
const CASH: Program = { id: "cash", name: "Cash back", kind: "cash", unitLabel: "cash back", defaultCpp: 1 };
const card = (id: string, rules: EarningRule[], o: Partial<EngineCard> = {}): EngineCard => ({ id, name: id, issuerName: "Test", program: CASH, cpp: 1, active: true, rules, selections: {}, activations: {}, capSpentCents: {}, ...o });
const txn = (id: string, cardId: string, category: string, amountCents: number, postedOn = "2026-12-10"): InsightTxn => ({ id, cardId, postedOn, merchant: id, merchantId: null, category, amountCents });

const flat1 = card("flat1", [rule("base", "base", 1, [])]);
const grocery4 = card("grocery4", [rule("base", "base", 1, []), rule("g", "category", 4, ["groceries"])]);

describe("reward capture", () => {
  it("counts the gap between the card used and the best card held", () => {
    const r = rewardCapture([flat1, grocery4], [txn("wf", "flat1", "groceries", 10000), txn("gas", "flat1", "gas", 5000)]);
    expect(r.earnedCents).toBeCloseTo(150);
    expect(r.possibleCents).toBeCloseTo(450);
    expect(r.capturePct).toBeCloseTo((150 / 450) * 100);
    expect(r.missed).toHaveLength(1);
    expect(r.missed[0]).toMatchObject({ txnId: "wf", bestCardId: "grocery4", missedCents: 300 });
  });

  it("is 100% when the best card was used, and null with nothing to price", () => {
    expect(rewardCapture([flat1, grocery4], [txn("wf", "grocery4", "groceries", 10000)]).capturePct).toBeCloseTo(100);
    expect(rewardCapture([flat1], []).capturePct).toBeNull();
    expect(rewardCapture([flat1], [txn("refund", "flat1", "groceries", -2000)]).pricedCount).toBe(0);
  });

  it("only compares against cards held on the purchase date", () => {
    const heldOn = (id: string, date: string) => id !== "grocery4" || date >= "2026-12-01";
    const r = rewardCapture([flat1, grocery4], [txn("old", "flat1", "groceries", 10000, "2026-11-20"), txn("new", "flat1", "groceries", 10000, "2026-12-05")], { heldOn });
    expect(r.missed.map((m) => m.txnId)).toEqual(["new"]);
  });

  it("ignores tiny gaps below the threshold", () => {
    const r = rewardCapture([flat1, grocery4], [txn("snack", "flat1", "groceries", 500)], { minMissedCents: 25 });
    expect(r.missed).toHaveLength(0); // 4% vs 1% of $5 = 15¢ gap
  });
});

describe("monthly earned", () => {
  it("fills every month in range, including empty ones", () => {
    const m = monthlyEarned([flat1], [txn("a", "flat1", "gas", 10000, "2026-10-03"), txn("b", "flat1", "gas", 20000, "2026-12-09")], "2026-10", "2026-12");
    expect(m.map((x) => x.month)).toEqual(["2026-10", "2026-11", "2026-12"]);
    expect(m.map((x) => Math.round(x.earnedCents))).toEqual([100, 0, 200]);
  });
});

describe("preparing card activity", () => {
  const amex = card("plat", [rule("base", "base", 1, []), rule("portal", "category", 5, ["hotels"], )], { issuerName: "American Express" });
  amex.rules[1] = { ...amex.rules[1], channel: "issuer_portal" };
  const chase = card("csr", [rule("base", "base", 1, []), rule("travel", "category", 3, ["travel"])], { issuerName: "Chase" });

  it("never treats card fees or interest as a missed opportunity", () => {
    for (const m of ["RENEWAL MEMBERSHIP FEE", "ANNUAL FEE", "Platinum Card Annual Membership Fee", "INTEREST CHARGE ON PURCHASES", "LATE FEE", "FOREIGN TRANSACTION FEE"]) expect(isCardFee(m)).toBe(true);
    for (const m of ["Delta Air Lines", "Feed The Children", "Coffee Interesting Co"]) expect(isCardFee(m)).toBe(false);
    const { purchases, excluded } = prepareTxns([txn("RENEWAL MEMBERSHIP FEE", "flat1", "other", 89500)], [flat1]);
    expect(purchases).toHaveLength(0);
    expect(excluded[0].reason).toBe("card_fee");
  });

  it("drops purchases refunded in full and nets partial refunds", () => {
    const { purchases, excluded } = prepareTxns([
      txn("Viator", "flat1", "travel", 15708, "2026-12-01"), { ...txn("VIATOR", "flat1", "travel", -15708, "2026-12-04"), id: "r1" },
      { ...txn("Target", "flat1", "superstores", 10000, "2026-12-02"), id: "t1" }, { ...txn("TARGET", "flat1", "superstores", -2500, "2026-12-06"), id: "r2" },
      { ...txn("PAYMENT THANK YOU", "flat1", "other", -50000, "2026-12-07"), id: "p1" },
    ], [flat1]);
    expect(excluded.map((e) => [e.merchant, e.reason])).toEqual([["Viator", "refunded"]]);
    expect(purchases).toHaveLength(1);
    expect(purchases[0]).toMatchObject({ merchant: "Target", amountCents: 7500, refundedCents: 2500 });
  });

  it("does not match a refund to a different card or a later purchase", () => {
    const { purchases } = prepareTxns([txn("Shop", "flat1", "other", 5000, "2026-12-10"), { ...txn("SHOP", "grocery4", "other", -5000, "2026-12-09"), id: "r" }], [flat1, grocery4]);
    expect(purchases[0].amountCents).toBe(5000);
  });

  it("prices issuer-portal bookings at the portal rate and does not compare them", () => {
    const { purchases, excluded } = prepareTxns([txn("AMEX Fine Hotels andAmexTravel.com", "plat", "hotels", 34413)], [amex, chase]);
    expect(excluded[0].reason).toBe("issuer_portal");
    const r = rewardCapture([amex, chase], purchases);
    expect(r.missed).toHaveLength(0);
    expect(r.earnedCents).toBeCloseTo(34413 * 0.05);
  });

  it("lists every card held with the math, best first", () => {
    const r = rewardCapture([flat1, grocery4], [txn("wf", "flat1", "groceries", 10000)]);
    expect(r.missed[0].options.map((o) => o.cardId)).toEqual(["grocery4", "flat1"]);
    expect(r.missed[0].bestWhy).toMatch(/4% cash back on .* = \$4\.00/);
  });
});

describe("per-transaction pricing", () => {
  it("prices each purchase and names a better card only when it beats the used one", async () => {
    const { pricePurchases } = await import("@/domain/insights");
    const m = pricePurchases([flat1, grocery4], [txn("wf", "flat1", "groceries", 10000), txn("gas", "flat1", "gas", 5000)]);
    expect(m.get("wf")).toMatchObject({ earnedCents: 100, ratePct: 1, points: null, better: { cardId: "grocery4", valueCents: 400 } });
    expect(m.get("gas")!.better).toBeNull();
    expect(pricePurchases([flat1, grocery4], [txn("wf", "flat1", "groceries", 10000)], { skipBetter: true }).get("wf")!.better).toBeNull();
  });
});
