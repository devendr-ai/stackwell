import { describe, expect, it } from "vitest";
import { findMerchant, searchMerchants } from "@/domain/merchants";

describe("merchant recognition", () => {
  it("knows regional chains, including bank-style names", () => {
    expect(findMerchant("Fred Meyer")).toMatchObject({ id: "fred_meyer", category: "groceries" });
    expect(findMerchant("FRED-MEYER #0123 RENTON")?.id).toBe("fred_meyer");
    expect(findMerchant("fred m")?.id).toBe("fred_meyer");
    expect(findMerchant("H-E-B")?.id).toBe("heb");
    expect(findMerchant("7-Eleven")?.id).toBe("seven_eleven");
    expect(searchMerchants("fred").map((m) => m.id)).toContain("fred_meyer");
  });
  it("does not let short names swallow longer words", () => {
    expect(findMerchant("Maximilien")).toBeUndefined();
    expect(findMerchant("Gapco Plumbing")).toBeUndefined();
    expect(findMerchant("Max")?.id).toBe("max");
    expect(findMerchant("T-Mobile")?.id).toBe("t_mobile");
  });
  it("still knows the original national brands", () => {
    expect(findMerchant("Whole Foods")?.id).toBe("whole_foods");
    expect(findMerchant("amazon.com")?.id).toBe("amazon");
  });
});
