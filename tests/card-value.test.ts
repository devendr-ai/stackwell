import { describe, expect, it } from "vitest";
import { cardValue, isBenefitCredit } from "@/domain/card-value";

const base = { feeCents: 89500, spendCents: 2000000, earnedCents: 60000, creditsDetectedCents: 0, creditsRecordedCents: 0, offerSavingsCents: 0, daysOfData: 300 };

describe("card value", () => {
  it("counts credits, offer savings and rewards above a 2% card against the fee", () => {
    const v = cardValue({ ...base, creditsDetectedCents: 60000, offerSavingsCents: 10000 });
    expect(v).toMatchObject({ baselineCents: 40000, extraRewardsCents: 20000, gotBackCents: 90000, gapCents: 0, verdict: "keep" });
  });
  it("takes the larger of detected and recorded credits instead of adding them", () => {
    expect(cardValue({ ...base, creditsDetectedCents: 30000, creditsRecordedCents: 50000 }).creditsCents).toBe(50000);
  });
  it("flags cards that fall short, and does not judge with too little data or no fee", () => {
    expect(cardValue({ ...base, earnedCents: 30000, creditsDetectedCents: 20000 })).toMatchObject({ gotBackCents: 20000, gapCents: 69500, verdict: "review" });
    expect(cardValue({ ...base, daysOfData: 20 }).verdict).toBe("too_early");
    expect(cardValue({ ...base, feeCents: 0 }).verdict).toBe("no_fee");
  });
  it("recognizes benefit statement credits but not offers, refunds or payments", () => {
    expect(isBenefitCredit("PLATINUM LODGING CREDIT", -30000)).toBe(true);
    expect(isBenefitCredit("UBER CASH", -1500)).toBe(true);
    expect(isBenefitCredit("AMEX OFFER CREDIT", -1500)).toBe(false);
    expect(isBenefitCredit("PAYMENT THANK YOU", -50000)).toBe(false);
    expect(isBenefitCredit("PLATINUM LODGING CREDIT", 30000)).toBe(false);
  });
});
