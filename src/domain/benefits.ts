/** Benefit period and availability math. Pure functions. */
import { addDays, addMonths, calendarStart, daysBetween, unitMonths } from "./dates";
import type { Benefit } from "./types";

export interface Period { start: string; /** exclusive */ end: string; label: string }

export type PeriodResult = { ok: true; period: Period } | { ok: false; reason: "needs_open_date" | "one_time" | "no_period" };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const short = (s: string) => `${MONTHS[Number(s.slice(5, 7)) - 1]} ${Number(s.slice(8, 10))}, ${s.slice(0, 4)}`;

/** The renewal period containing `on`. Anniversary-anchored benefits need the card's open date; we never guess it. */
export function currentPeriod(b: Pick<Benefit, "periodUnit" | "periodCount" | "anchor" | "isOneTime">, on: string, openedOn: string | null | undefined): PeriodResult {
  if (b.isOneTime) return { ok: false, reason: "one_time" };
  if (!b.periodUnit || !b.anchor) return { ok: false, reason: "no_period" };
  const months = unitMonths[b.periodUnit] * Math.max(1, b.periodCount);

  if (b.anchor === "calendar" && b.periodCount <= 1) {
    const start = calendarStart(on, b.periodUnit);
    const end = addMonths(start, months);
    const y = start.slice(0, 4);
    const mo = Number(start.slice(5, 7)) - 1;
    const label = b.periodUnit === "month" ? `${MONTHS[mo]} ${y}` : b.periodUnit === "quarter" ? `Q${mo / 3 + 1} ${y}` : b.periodUnit === "half" ? `${mo === 0 ? "Jan–Jun" : "Jul–Dec"} ${y}` : y;
    return { ok: true, period: { start, end, label } };
  }

  // Anniversary-anchored, or multi-period calendar benefits (e.g. every 4 years) which also need a reference date.
  if (!openedOn) return { ok: false, reason: "needs_open_date" };
  if (on < openedOn) return { ok: true, period: { start: openedOn, end: addMonths(openedOn, months), label: `from ${short(openedOn)}` } };
  let k = Math.floor((daysBetween(openedOn, on) / 30.44) / months);
  while (addMonths(openedOn, months * (k + 1)) <= on) k++;
  while (k > 0 && addMonths(openedOn, months * k) > on) k--;
  const start = addMonths(openedOn, months * k);
  const end = addMonths(openedOn, months * (k + 1));
  return { ok: true, period: { start, end, label: `${short(start)} – ${short(addDays(end, -1))}` } };
}

export interface UsageEntry { usedOn: string; amountCents: number }

export interface BenefitStatus {
  /** True only when the terms on file support the credit being usable right now. */
  available: boolean;
  /** Why it is not available, in plain language. */
  blocker: string | null;
  period: Period | null;
  amountCents: number | null;
  usedCents: number;
  remainingCents: number | null;
  daysLeft: number | null;
  trackable: boolean;
}

export interface BenefitContext { on: string; openedOn?: string | null; cardActive: boolean; enrolled: boolean; usage: UsageEntry[] }

export function benefitStatus(b: Benefit, ctx: BenefitContext): BenefitStatus {
  const monetary = b.amountCents != null && b.amountCents > 0;
  const blank: BenefitStatus = { available: false, blocker: null, period: null, amountCents: b.amountCents ?? null, usedCents: 0, remainingCents: null, daysLeft: null, trackable: monetary };

  if (!ctx.cardActive) return { ...blank, blocker: "Card is marked inactive." };
  if (b.verification === "expired" || (b.effectiveTo && b.effectiveTo < ctx.on)) return { ...blank, blocker: `This benefit ended${b.effectiveTo ? ` on ${short(b.effectiveTo)}` : ""} according to the catalog.` };
  if (b.effectiveFrom && b.effectiveFrom > ctx.on) return { ...blank, blocker: `Starts ${short(b.effectiveFrom)}.` };
  if (b.verification === "flagged") return { ...blank, blocker: "Terms are flagged as conflicting and under review, so this is not shown as available." };

  if (b.isOneTime) {
    const used = ctx.usage.reduce((s, u) => s + u.amountCents, 0);
    const remaining = monetary ? Math.max(0, b.amountCents! - used) : null;
    const needsEnroll = b.requiresEnrollment && !ctx.enrolled;
    return { ...blank, usedCents: used, remainingCents: remaining, available: !needsEnroll && (monetary ? remaining! > 0 : true), blocker: needsEnroll ? "Enrollment required — mark as enrolled once you have enrolled with the issuer." : monetary && remaining === 0 ? "Fully used." : null };
  }

  const pr = currentPeriod(b, ctx.on, ctx.openedOn);
  if (!pr.ok) {
    if (pr.reason === "needs_open_date") return { ...blank, blocker: "Resets on your card anniversary. Add the card's open date to track this period." };
    return { ...blank, available: !monetary, trackable: false, blocker: monetary ? "No renewal period on file, so availability cannot be confirmed." : null };
  }
  const used = ctx.usage.filter((u) => u.usedOn >= pr.period.start && u.usedOn < pr.period.end).reduce((s, u) => s + u.amountCents, 0);
  const remaining = monetary ? Math.max(0, b.amountCents! - used) : null;
  const daysLeft = daysBetween(ctx.on, pr.period.end);
  if (b.requiresEnrollment && !ctx.enrolled) return { ...blank, period: pr.period, usedCents: used, remainingCents: remaining, daysLeft, blocker: "Enrollment required — mark as enrolled once you have enrolled with the issuer." };
  return { available: monetary ? remaining! > 0 : true, blocker: monetary && remaining === 0 ? "Fully used this period." : null, period: pr.period, amountCents: b.amountCents ?? null, usedCents: used, remainingCents: remaining, daysLeft, trackable: monetary };
}

/** Next yearly renewal on or after `on`, repeating from a known renewal or fee date. */
export function nextYearly(from: string, on: string): string {
  let d = from;
  while (d < on) d = addMonths(d, 12);
  while (addMonths(d, -12) >= on) d = addMonths(d, -12);
  return d;
}

/**
 * Next annual-fee renewal: from a known renewal/fee date when there is one (bank-detected or entered),
 * else from the card's open date. Null when neither is known.
 */
export function nextRenewal(feeRenewsOn: string | null | undefined, openedOn: string | null | undefined, on: string): string | null {
  if (feeRenewsOn) return nextYearly(feeRenewsOn, on);
  return nextAnniversary(openedOn, on);
}

/** Next annual-fee date after `on`, from the open date. Null when the open date is unknown. */
export function nextAnniversary(openedOn: string | null | undefined, on: string): string | null {
  if (!openedOn) return null;
  let k = Math.max(1, Math.floor(daysBetween(openedOn, on) / 365.25));
  while (addMonths(openedOn, 12 * k) <= on) k++;
  while (k > 1 && addMonths(openedOn, 12 * (k - 1)) > on) k--;
  return addMonths(openedOn, 12 * k);
}
