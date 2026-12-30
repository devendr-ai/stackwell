import fs from "node:fs";
import { describe, expect, it } from "vitest";

const g = globalThis as unknown as { StackwellFeed: { extract: (d: unknown) => { merchant: string; text: string; added: boolean; externalId: string | null }[] } };
new Function(fs.readFileSync("extension/feed.js", "utf8"))();

describe("offer feed reader", () => {
  it("finds offers in nested JSON with common field names, with added status and expiry", () => {
    const data = { offers: { items: [
      { offerId: "A1", name: "Starbucks", shortDescription: "Spend $10 or more, earn $2 back", expiryDate: "2027-01-31", status: "ENROLLED" },
      { offerId: "A2", name: "Lowe's", description: "Earn 10% back on purchases, up to a total of $30", expirationDate: "2027-02-15", enrollmentStatus: "ELIGIBLE" },
      { offerId: "A3", name: "Hilton", title: "Earn +3 Membership Rewards® points per eligible dollar", isEnrolled: true },
      { name: "Account summary", balance: 1234 },
    ] }, account: { last4: "2003" } };
    const r = g.StackwellFeed.extract(data);
    expect(r.map((o) => [o.merchant, o.added, o.externalId])).toEqual([["Starbucks", true, "A1"], ["Lowe's", false, "A2"], ["Hilton", true, "A3"]]);
    expect(r[0].text).toMatch(/Expires 01\/31\/2027/);
  });
  it("ignores data that is not an offer", () => {
    expect(g.StackwellFeed.extract({ user: { name: "Dev", email: "x" }, cards: [{ name: "Gold", balance: 5 }] })).toEqual([]);
  });
});
