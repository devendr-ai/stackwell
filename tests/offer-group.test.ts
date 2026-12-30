import { describe, expect, it } from "vitest";
import { groupOffers } from "@/domain/offer-group";
import { cleanMerchant, isBadgeMerchant } from "@/domain/offer-text";

const o = (id: string, merchant: string, state: string, value = 2, expiresOn: string | null = "2027-01-31") => ({ id, merchant, rewardKind: "percent", rewardValue: value, minSpendCents: null, maxRewardCents: null, expiresOn, state });

describe("offer grouping", () => {
  it("merges the same offer across cards, keeping order and counting added cards", () => {
    const g = groupOffers([o("a", "Chevron", "available"), o("b", "Disney+", "activated", 15), o("c", "CHEVRON", "activated", 2, "2027-01-10"), o("d", "Chevron", "available", 5)]);
    expect(g.map((x) => [x.first.id, x.items.length, x.addedCount])).toEqual([["a", 2, 1], ["b", 1, 1], ["d", 1, 0]]);
    expect(g[0].expiresOn).toBe("2027-01-10");
  });
  it("treats tile badges as not-a-merchant", () => {
    for (const b of ["2d left", "1d left", "cardArt", "In Store", "New", "Online"]) expect(isBadgeMerchant(b)).toBe(true);
    expect(cleanMerchant("2d left")).toBe("");
    expect(cleanMerchant("cardArt")).toBe("");
    expect(cleanMerchant("New · Starbucks")).toBe("Starbucks");
    expect(isBadgeMerchant("Meta")).toBe(false);
  });
});
