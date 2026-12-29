import { describe, expect, it } from "vitest";
import { benefitStatus, currentPeriod, nextAnniversary, nextRenewal } from "@/domain/benefits";
import { containsCardNumber, normalizeLast4 } from "@/domain/guards";
import type { Benefit } from "@/domain/types";

const b = (o: Partial<Benefit> = {}): Benefit => ({ key: "k", name: "Credit", type: "statement_credit", category: "other", amountCents: 10000, periodUnit: "month", periodCount: 1, anchor: "calendar", isOneTime: false, requiresEnrollment: false, sourceId: "t", verification: "verified", ...o });
const ctx = (o = {}) => ({ on: "2026-11-14", openedOn: "2024-03-20", cardActive: true, enrolled: false, usage: [], ...o });

describe("benefit periods", () => {
  it("computes calendar month, quarter, half, and year windows", () => {
    const p = (unit: Benefit["periodUnit"]) => { const r = currentPeriod(b({ periodUnit: unit }), "2026-11-14", null); return r.ok ? r.period : null; };
    expect(p("month")).toMatchObject({ start: "2026-11-01", end: "2026-12-01", label: "Nov 2026" });
    expect(p("quarter")).toMatchObject({ start: "2026-10-01", end: "2027-01-01", label: "Q4 2026" });
    expect(p("half")).toMatchObject({ start: "2026-07-01", end: "2027-01-01" });
    expect(p("year")).toMatchObject({ start: "2026-01-01", end: "2027-01-01", label: "2026" });
  });

  it("anchors anniversary benefits to the card open date", () => {
    const r = currentPeriod(b({ periodUnit: "year", anchor: "anniversary" }), "2026-11-14", "2024-03-20");
    expect(r.ok && r.period).toMatchObject({ start: "2026-03-20", end: "2027-03-20" });
    const day = currentPeriod(b({ periodUnit: "year", anchor: "anniversary" }), "2026-03-19", "2024-03-20");
    expect(day.ok && day.period.start).toBe("2025-03-20");
  });

  it("handles multi-year periods and month-end open dates", () => {
    const four = currentPeriod(b({ periodUnit: "year", periodCount: 4, anchor: "anniversary" }), "2026-11-14", "2021-06-01");
    expect(four.ok && four.period).toMatchObject({ start: "2025-06-01", end: "2029-06-01" });
    const leap = currentPeriod(b({ periodUnit: "year", anchor: "anniversary" }), "2026-03-01", "2024-02-29");
    expect(leap.ok && leap.period.start).toBe("2026-02-28");
  });

  it("refuses to guess an anniversary period without an open date", () => {
    expect(currentPeriod(b({ anchor: "anniversary" }), "2026-11-14", null)).toEqual({ ok: false, reason: "needs_open_date" });
  });

  it("computes the next annual-fee date", () => {
    expect(nextAnniversary("2024-03-20", "2026-11-14")).toBe("2027-03-20");
    expect(nextAnniversary("2024-11-14", "2026-11-14")).toBe("2027-11-14");
    expect(nextAnniversary(null, "2026-11-14")).toBeNull();
    // A known fee or renewal date (from the bank or the user) wins over the open date and repeats yearly.
    expect(nextRenewal("2025-03-05", "2020-01-01", "2026-11-14")).toBe("2027-03-05");
    expect(nextRenewal("2027-02-01", null, "2026-11-14")).toBe("2027-02-01");
    expect(nextRenewal("2025-11-14", null, "2026-11-14")).toBe("2026-11-14");
    expect(nextRenewal(null, "2024-03-20", "2026-11-14")).toBe("2027-03-20");
    expect(nextRenewal(null, null, "2026-11-14")).toBeNull();
  });
});

describe("benefit availability", () => {
  it("tracks remaining value within the current period only", () => {
    const s = benefitStatus(b(), ctx({ usage: [{ usedOn: "2026-11-03", amountCents: 4000 }, { usedOn: "2026-10-28", amountCents: 10000 }] }));
    expect(s).toMatchObject({ available: true, usedCents: 4000, remainingCents: 6000, daysLeft: 17 });
  });

  it("marks a fully used credit as unavailable and never goes negative", () => {
    const s = benefitStatus(b(), ctx({ usage: [{ usedOn: "2026-11-03", amountCents: 12000 }] }));
    expect(s).toMatchObject({ available: false, remainingCents: 0 });
  });

  it("does not show a credit as available until the user confirms enrollment", () => {
    expect(benefitStatus(b({ requiresEnrollment: true }), ctx())).toMatchObject({ available: false, blocker: expect.stringMatching(/Enrollment required/) });
    expect(benefitStatus(b({ requiresEnrollment: true }), ctx({ enrolled: true })).available).toBe(true);
  });

  it("does not imply availability for inactive cards, ended, flagged, or unanchored benefits", () => {
    expect(benefitStatus(b(), ctx({ cardActive: false })).available).toBe(false);
    expect(benefitStatus(b({ effectiveTo: "2026-06-30" }), ctx()).blocker).toMatch(/ended/);
    expect(benefitStatus(b({ verification: "flagged" }), ctx()).available).toBe(false);
    expect(benefitStatus(b({ verification: "expired" }), ctx()).available).toBe(false);
    expect(benefitStatus(b({ anchor: "anniversary" }), ctx({ openedOn: null }))).toMatchObject({ available: false, blocker: expect.stringMatching(/open date/) });
    expect(benefitStatus(b({ periodUnit: null, anchor: null }), ctx())).toMatchObject({ available: false, blocker: expect.stringMatching(/No renewal period/) });
  });

  it("treats one-time benefits as a single lifetime allowance", () => {
    const one = b({ isOneTime: true, periodUnit: null, anchor: null });
    expect(benefitStatus(one, ctx({ usage: [{ usedOn: "2025-01-01", amountCents: 2500 }] }))).toMatchObject({ available: true, remainingCents: 7500, period: null });
    expect(benefitStatus(one, ctx({ usage: [{ usedOn: "2025-01-01", amountCents: 10000 }] })).available).toBe(false);
  });
});

describe("sensitive data guards", () => {
  it("detects full card numbers in free text", () => {
    expect(containsCardNumber("my card 4111 1111 1111 1111")).toBe(true);
    expect(containsCardNumber("3782-822463-10005")).toBe(true);
    expect(containsCardNumber("Travel card ending 4417")).toBe(false);
    expect(containsCardNumber("order 1234567890123456")).toBe(false); // fails Luhn
  });

  it("accepts only exactly four digits for last 4", () => {
    expect(normalizeLast4("4417")).toBe("4417");
    expect(normalizeLast4("")).toBeNull();
    expect(() => normalizeLast4("4111111111111111")).toThrow(/four digits/);
    expect(() => normalizeLast4("44a7")).toThrow();
  });
});
