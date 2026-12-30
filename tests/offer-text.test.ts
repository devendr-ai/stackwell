import { describe, expect, it } from "vitest";
import { cleanMerchant, issuerIdOf, parseExpiry, parseOfferText } from "@/domain/offer-text";

const ON = "2026-12-29";

describe("offer text", () => {
  it("reads spend-and-earn cash offers", () => {
    expect(parseOfferText("Spend $50 or more, earn $10 back. Expires 01/31/2027", ON)).toEqual({ rewardKind: "fixed_cash", rewardValue: 10, minSpendCents: 5000, maxRewardCents: null, expiresOn: "2027-01-31" });
  });
  it("reads percent offers with a cap", () => {
    expect(parseOfferText("Earn 10% back on purchases, up to a total of $25 Exp 2/15/27", ON)).toMatchObject({ rewardKind: "percent", rewardValue: 10, maxRewardCents: 2500, expiresOn: "2027-02-15" });
    expect(parseOfferText("15% cash back", ON)).toMatchObject({ rewardKind: "percent", rewardValue: 15 });
  });
  it("reads points offers", () => {
    expect(parseOfferText("Earn +3 Membership Rewards® points per eligible dollar spent, up to 15,000 pts", ON)).toMatchObject({ rewardKind: "points_per_dollar", rewardValue: 3 });
    expect(parseOfferText("Spend $100 or more, earn 5,000 Membership Rewards® points", ON)).toMatchObject({ rewardKind: "fixed_points", rewardValue: 5000, minSpendCents: 10000 });
  });
  it("reads relative and written expiry dates", () => {
    expect(parseExpiry("7 days left", ON)).toBe("2027-01-05");
    expect(parseExpiry("Expires Jan 15, 2027", ON)).toBe("2027-01-15");
    expect(parseExpiry("no date here", ON)).toBeNull();
  });
  it("skips tiles without a reward", () => {
    expect(parseOfferText("Shop now at Target", ON)).toBeNull();
  });
  it("cleans merchant lines and maps issuers", () => {
    expect(cleanMerchant("New · Starbucks")).toBe("Starbucks");
    expect(issuerIdOf("American Express")).toBe("amex");
    expect(issuerIdOf("Citibank Online")).toBe("citi");
    expect(issuerIdOf("Bank of America")).toBe("bank_of_america");
    expect(issuerIdOf("Wells Fargo")).toBe("wells_fargo");
    expect(issuerIdOf("U.S. Bank")).toBe("us_bank");
    expect(issuerIdOf("Discover")).toBeNull();
  });
});
