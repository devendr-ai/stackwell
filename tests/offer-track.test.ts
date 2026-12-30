import { describe, expect, it } from "vitest";
import { matchOfferCredits, offerMaxValue, offerProgress, type TrackOffer, type TrackTxn } from "@/domain/offer-track";

const offer = (o: Partial<TrackOffer>): TrackOffer => ({ id: "o", cardId: "c", merchant: "Lowe's", merchantId: null, rewardKind: "fixed_cash", rewardValue: 30, maxRewardCents: null, minSpendCents: 15000, expiresOn: "2027-01-31", status: "activated", sinceOn: "2026-12-01", ...o });
let n = 0;
const tx = (merchant: string, amountCents: number, postedOn: string, cardId = "c"): TrackTxn => ({ id: `t${n++}`, cardId, merchant, merchantId: null, amountCents, postedOn });

describe("offer progress", () => {
  it("counts purchases at the merchant on the same card after the offer was added", () => {
    const p = offerProgress(offer({}), [tx("LOWE'S #1234", 9000, "2026-12-05"), tx("LOWES.COM", 4000, "2026-12-09"), tx("Lowe's", 5000, "2026-11-20"), tx("Lowe's", 7000, "2026-12-06", "other"), tx("Target", 3000, "2026-12-07")]);
    expect(p).toMatchObject({ spentCents: 13000, purchases: 2, qualified: false, earnedCents: 0 });
    expect(Math.round(p.pct!)).toBe(87);
  });
  it("estimates percent offers with a cap and totals offer value", () => {
    const o = offer({ rewardKind: "percent", rewardValue: 10, maxRewardCents: 2500, minSpendCents: null });
    expect(offerProgress(o, [tx("Lowe's", 40000, "2026-12-05")]).earnedCents).toBe(2500);
    expect(offerMaxValue(o)).toBe(2500);
    expect(offerMaxValue(offer({ rewardKind: "percent", rewardValue: 5, maxRewardCents: null, minSpendCents: null }))).toBeNull();
  });
});

describe("offer credits", () => {
  it("matches credits by merchant name, else by the amount a qualifying purchase would earn", () => {
    const offers = [offer({ id: "lowes" }), offer({ id: "sb", merchant: "Starbucks", rewardValue: 5, minSpendCents: 2000 }), offer({ id: "nike", merchant: "Nike", rewardKind: "percent", rewardValue: 20, maxRewardCents: 4000, minSpendCents: null })];
    const txns = [
      tx("Lowe's", 16000, "2026-12-05"), tx("AMEX OFFER CREDIT LOWE'S", -3000, "2026-12-12"),
      tx("Nike.com", 10000, "2026-12-06"), tx("AMEX OFFER CREDIT", -2000, "2026-12-14"),
      tx("AMEX OFFER CREDIT", -1500, "2026-12-15"),
    ];
    const { matches, unmatched } = matchOfferCredits(offers, txns);
    expect(matches.map((m) => [m.offerId, m.amountCents, m.how])).toEqual([["lowes", 3000, "name"], ["nike", 2000, "amount"]]);
    expect(unmatched.map((u) => u.amountCents)).toEqual([-1500]);
  });
});
