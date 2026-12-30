import { describe, expect, it } from "vitest";
import { isActivated, mapTitle, nextQuarter, parseDiscoverFeed, quarterLabel } from "@/domain/rotating";
import { evaluateCard, type EngineCard } from "@/domain/engine";
import type { EarningRule, Program } from "@/domain/types";

describe("rotating calendar", () => {
  it("maps issuer titles to categories and reports words it does not know", () => {
    expect(mapTitle("Grocery Stores, Home Improvement Stores and Department Stores")).toEqual({ categories: ["groceries", "home_improvement", "department_stores"], merchants: [], unmapped: [] });
    expect(mapTitle("Amazon.com and Digital Wallets")).toMatchObject({ merchants: ["amazon"], unmapped: ["Digital Wallets"] });
  });

  it("parses Discover's feed, skipping placeholder quarters", () => {
    const { calendar } = parseDiscoverFeed({ quarters: [
      { title: "Restaurants, Entertainment and Utilities", qualificationStartDate: "October 01, 2026", preEnrollmentStartDate: "September 01, 2026" },
      { title: "Grocery Stores, Home Improvement Stores and Department Stores", qualificationStartDate: "January 01, 2027", preEnrollmentStartDate: "December 01, 2026", disclosureUnenrolled: "All purchases made from Walmart or Target are not eligible." },
      { title: null, defaultOffer: true, qualificationStartDate: "April 01, 2027" },
    ] }, "feed");
    expect(Object.keys(calendar)).toEqual(["2026-Q4", "2027-Q1"]);
    expect(calendar["2027-Q1"]).toMatchObject({ categories: ["groceries", "home_improvement", "department_stores"], exclusions: ["walmart", "target"], activateFrom: "2026-12-01" });
  });

  it("remembers activation per quarter and labels quarters", () => {
    expect(isActivated({ "rotating@2027-Q1": "2027-Q1" }, "rotating", "2027-Q1")).toBe(true);
    expect(isActivated({ rotating: "2026-Q4" }, "rotating", "2027-Q1")).toBe(false);
    expect(nextQuarter("2026-Q4")).toBe("2027-Q1");
    expect(quarterLabel("2027-Q1")).toBe("Jan–Mar 2027");
  });
});

describe("engine with a rotating calendar", () => {
  const CASH: Program = { id: "cash", name: "Cash back", kind: "cash", unitLabel: "cash back", defaultCpp: 1 };
  const prov = { sourceId: "t", verification: "verified" as const };
  const rot: EarningRule = { ...prov, key: "rotating", kind: "rotating", multiplier: 5, categories: [], merchants: [], choiceOptions: [], selectCount: 1, channel: "any", requiresActivation: true, exclusions: [], capAmountCents: 150000, capPeriod: "quarter",
    calendar: { "2027-Q1": { title: "Grocery", categories: ["groceries"], merchants: [], exclusions: ["walmart"] }, "2026-Q4": { title: "Dining", categories: ["dining"], merchants: [], exclusions: [] } } };
  const base: EarningRule = { ...rot, key: "base", kind: "base", multiplier: 1, calendar: null, capAmountCents: null, capPeriod: null, requiresActivation: false };
  const card = (activations: Record<string, string>): EngineCard => ({ id: "d", name: "Discover", issuerName: "Discover", program: CASH, cpp: 1, active: true, rules: [base, rot], selections: {}, activations, capSpentCents: {} });
  const pref = { mode: "max_value" as const, boostPct: 0 };

  it("uses each purchase's own quarter, only once activated, and honors exclusions", () => {
    const on = card({ "rotating@2027-Q1": "2027-Q1", rotating: "2026-Q4" });
    expect(evaluateCard(on, { amountCents: 10000, category: "groceries", date: "2027-01-10" }, [], pref).rewardValueCents).toBeCloseTo(500);
    expect(evaluateCard(on, { amountCents: 10000, category: "dining", date: "2026-12-10" }, [], pref).rewardValueCents).toBeCloseTo(500);
    expect(evaluateCard(on, { amountCents: 10000, category: "groceries", merchantId: "walmart", date: "2027-01-10" }, [], pref).rewardValueCents).toBeCloseTo(100);
    const off = card({});
    const e = evaluateCard(off, { amountCents: 10000, category: "groceries", date: "2027-01-10" }, [], pref);
    expect(e.rewardValueCents).toBeCloseTo(100);
    expect(e.unresolved.join(" ")).toMatch(/activat/);
  });
});
