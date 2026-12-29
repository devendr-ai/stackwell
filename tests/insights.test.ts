import { describe, expect, it } from "vitest";
import type { EngineCard } from "@/domain/engine";
import { monthlyEarned, rewardCapture, type InsightTxn } from "@/domain/insights";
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
