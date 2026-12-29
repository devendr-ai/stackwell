import { describe, expect, it } from "vitest";
import { rankOffers, spendIndex } from "@/domain/offer-rank";

const ON = "2026-12-29";
const offer = (merchant: string, merchantId: string | null, o: Partial<{ status: string; expiresOn: string | null; rewardValue: number }> = {}) => ({ merchant, merchantId, status: "available", expiresOn: null, rewardValue: 10, rewardKind: "percent", ...o });

describe("offer relevance", () => {
  const idx = spendIndex([
    { merchant: "LOWE'S #1234 RENTON", merchantId: null, amountCents: 8000, postedOn: "2026-12-01" },
    { merchant: "Lowe's", merchantId: null, amountCents: 4000, postedOn: "2026-11-02" },
    { merchant: "Starbucks", merchantId: "starbucks", amountCents: 600, postedOn: "2026-12-20" },
    { merchant: "REFUND Target", merchantId: null, amountCents: -500, postedOn: "2026-12-21" },
  ]);

  it("puts stores from purchase history first, then known brands, then the long tail", () => {
    const r = rankOffers([offer("Obscure Candle Co", null), offer("Target", "target"), offer("Lowe's", null), offer("Starbucks", "starbucks")], idx, ON);
    expect(r.map((o) => o.merchant)).toEqual(["Lowe's", "Starbucks", "Target", "Obscure Candle Co"]);
    expect(r[0].relevance).toMatchObject({ tier: "history", reason: "You shopped here 2 times in the last year" });
    expect(r[2].relevance.tier).toBe("brand");
    expect(r[3].relevance).toMatchObject({ tier: "other", reason: null });
  });

  it("ignores refunds as purchase history and prefers added, then ending-soon offers within a tier", () => {
    const r = rankOffers([offer("Target", "target"), offer("Walmart", "walmart", { status: "activated" }), offer("Costco", "costco", { expiresOn: "2027-01-02" })], idx, ON);
    expect(r.map((o) => o.merchant)).toEqual(["Walmart", "Costco", "Target"]);
    expect(r.every((o) => o.relevance.tier === "brand")).toBe(true);
  });
});
