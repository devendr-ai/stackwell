import { describe, expect, it } from "vitest";
import { moneysWorth, usableBefore } from "@/domain/benefit-worth";

const monthly = { amountCents: 1000, periodUnit: "month" as const, periodCount: 1 };
const st = (remaining: number, end: string) => ({ available: true, trackable: true, remainingCents: remaining, period: { start: "2026-12-01", end, label: "" } });

describe("money's worth", () => {
  it("counts what is left now plus each period before the deadline", () => {
    // $10 left in December, then Jan, Feb, Mar before an Apr 1 renewal.
    expect(usableBefore(monthly, st(1000, "2027-01-01"), "2027-04-01")).toBe(4000);
    expect(usableBefore(monthly, { ...st(1000, "2027-01-01"), available: false }, "2027-04-01")).toBe(0);
    expect(usableBefore({ amountCents: 30000, periodUnit: "year", periodCount: 1 }, st(0, "2027-01-01"), "2026-12-31")).toBe(0);
  });
  it("words each case", () => {
    expect(moneysWorth({ feeCents: 79500, redeemedCents: 139500, usableCents: 0, deadline: "2027-10-13", hasCredits: true }).answer).toBe("Yes, great job!");
    const w = moneysWorth({ feeCents: 32500, redeemedCents: 12000, usableCents: 30000, deadline: "2027-09-21", hasCredits: true });
    expect(w).toMatchObject({ tone: "warn", answer: "Not yet," });
    expect(w.line).toContain("by Sep 20");
    expect(moneysWorth({ feeCents: 89500, redeemedCents: 0, usableCents: 10000, deadline: "2027-05-19", hasCredits: true }).tone).toBe("danger");
    expect(moneysWorth({ feeCents: 9500, redeemedCents: 0, usableCents: 0, deadline: "2027-01-01", hasCredits: true, needsInput: true }).answer).toBe("Can't tell yet.");
    expect(moneysWorth({ feeCents: 0, redeemedCents: 700, usableCents: 0, deadline: "2027-01-01", hasCredits: true }).answer).toBe("Yes!");
  });
});
