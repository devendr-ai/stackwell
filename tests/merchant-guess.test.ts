import { describe, expect, it } from "vitest";
import { categoryFromName, historyCategory, historyStores } from "@/domain/merchant-guess";

const txns = [
  { merchant: "FRED-MEYER #0123", category: "groceries", amountCents: 8000 },
  { merchant: "FRED MEYER FUEL", category: "gas", amountCents: 4000 },
  { merchant: "FRED-MEYER #0123", category: "groceries", amountCents: 6000 },
  { merchant: "Mama's Kitchen", category: "dining", amountCents: 3000 },
  { merchant: "Refund FRED MEYER", category: "groceries", amountCents: -500 },
];

describe("store guessing", () => {
  it("uses how your bank categorized past purchases", () => {
    expect(historyCategory("fred meyer", txns)).toMatchObject({ category: "groceries", count: 3 });
    expect(historyCategory("unknown place", txns)).toBeNull();
    expect(historyStores("fred", txns).map((s) => s.merchant)).toEqual(["FRED-MEYER #0123", "FRED MEYER FUEL"]);
  });
  it("falls back to clue words in the name", () => {
    expect(categoryFromName("Joe's Pizza")).toBe("dining");
    expect(categoryFromName("Lakeside Market")).toBe("groceries");
    expect(categoryFromName("Valley Pharmacy")).toBe("drugstores");
    expect(categoryFromName("Acme Widgets")).toBeNull();
  });
});
