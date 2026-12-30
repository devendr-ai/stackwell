import { describe, expect, it } from "vitest";
import { detectRecurring, type RecTxn } from "@/domain/recurring";

let n = 0;
const t = (merchant: string, amountCents: number, postedOn: string, category = "streaming"): RecTxn => ({ id: String(n++), merchant, category, amountCents, postedOn, cardId: "c1" });

describe("recurring charges", () => {
  it("finds monthly and yearly subscriptions with the next charge date", () => {
    const r = detectRecurring([
      t("NETFLIX.COM", 1549, "2026-09-12"), t("NETFLIX.COM", 1549, "2026-10-12"), t("NETFLIX.COM", 1799, "2026-11-12"), t("NETFLIX.COM", 1799, "2026-12-12"),
      t("Amazon Prime", 13900, "2025-12-20", "online_shopping"), t("Amazon Prime", 13900, "2026-12-20", "online_shopping"),
      t("Whole Foods", 8423, "2026-12-02", "groceries"), t("Whole Foods", 3110, "2026-12-09", "groceries"), t("Whole Foods", 12099, "2026-12-20", "groceries"),
    ], "2026-12-29");
    expect(r.map((x) => [x.merchant, x.cadence])).toEqual([["NETFLIX.COM", "monthly"], ["Amazon Prime", "yearly"]]);
    expect(r[0]).toMatchObject({ amountCents: 1799, nextOn: "2027-01-11", monthlyCents: 1799 });
    expect(r[1]).toMatchObject({ nextOn: "2027-12-20", monthlyCents: Math.round(13900 / 12) });
  });

  it("ignores one-offs, refunds, and subscriptions that stopped", () => {
    const r = detectRecurring([
      t("Spotify", 1199, "2026-05-01"), t("Spotify", 1199, "2026-06-01"), t("Spotify", 1199, "2026-07-01"),
      t("Hulu", 1899, "2026-12-01"), t("Hulu", -1899, "2026-12-03"),
    ], "2026-12-29");
    expect(r).toEqual([]);
  });

  it("does not treat similar grocery trips as a subscription, but keeps fixed-price memberships", () => {
    const r = detectRecurring([
      t("Trader Joe's", 11714, "2026-10-04", "groceries"), t("Trader Joe's", 10400, "2026-11-03", "groceries"), t("Trader Joe's", 12500, "2026-12-03", "groceries"),
      t("Instacart+", 999, "2026-10-15", "groceries"), t("Instacart+", 999, "2026-11-15", "groceries"), t("Instacart+", 999, "2026-12-15", "groceries"),
    ], "2026-12-29");
    expect(r.map((x) => x.merchant)).toEqual(["Instacart+"]);
  });
});
