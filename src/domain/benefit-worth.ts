/**
 * "Are you getting your money's worth?" for a card's benefits: credits redeemed against the annual fee,
 * and whether the credits still usable before the fee renews would close the gap.
 */
import { addMonths, unitMonths } from "./dates";
import type { BenefitStatus } from "./benefits";
import type { BenefitPeriodUnit } from "./types";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const short = (s: string) => `${MONTHS[Number(s.slice(5, 7)) - 1]} ${Number(s.slice(8, 10))}`;
const d0 = (c: number) => `$${Math.round(c / 100).toLocaleString("en-US")}`;

/** Credit still usable from today until `deadline` (exclusive): what is left this period, plus each full period that starts before it. */
export function usableBefore(b: { amountCents?: number | null; periodUnit?: BenefitPeriodUnit | null; periodCount: number }, st: Pick<BenefitStatus, "available" | "trackable" | "period" | "remainingCents">, deadline: string): number {
  if (!st.available || !st.trackable || !st.period || !b.amountCents || !b.periodUnit) return 0;
  let sum = Math.max(0, st.remainingCents ?? 0);
  const months = unitMonths[b.periodUnit] * Math.max(1, b.periodCount);
  for (let start = st.period.end, n = 0; start < deadline && n < 60; start = addMonths(start, months), n++) sum += b.amountCents;
  return sum;
}

export interface Worth { tone: "good" | "warn" | "danger" | "neutral"; answer: string; line: string }

/** The verdict line, in the order a person cares: paid for itself, will if used in time, will not, or no fee at all. */
export function moneysWorth(i: { feeCents: number; redeemedCents: number; usableCents: number; deadline: string; hasCredits: boolean; needsInput?: boolean }): Worth {
  const by = short(prevDay(i.deadline));
  if (i.feeCents <= 0) return i.hasCredits
    ? { tone: "good", answer: "Yes!", line: "Even without an annual fee, this card has credits you can track." }
    : { tone: "neutral", answer: "Not applicable:", line: "no annual fee, and no credits to track." };
  if (i.redeemedCents >= i.feeCents) return { tone: "good", answer: "Yes, great job!", line: `This card has already paid for itself: ${d0(i.redeemedCents)} redeemed against a ${d0(i.feeCents)} fee.` };
  if (i.redeemedCents + i.usableCents >= i.feeCents) return { tone: "warn", answer: "Not yet,", line: `but you will if you use your benefits by ${by}. ${d0(i.feeCents - i.redeemedCents)} to go.` };
  const gap = i.feeCents - i.redeemedCents - i.usableCents;
  if (i.usableCents === 0 && i.needsInput) return { tone: "warn", answer: "Can't tell yet.", line: "Add the card's open date, or mark credits you enrolled in, so Stackwell can count what is left." };
  return { tone: "danger", answer: "Not yet.", line: i.usableCents > 0 ? `Even using every credit left by ${by}, it stays ${d0(gap)} short of the fee.` : `No credits left to use before ${by}. It is ${d0(gap)} short of the fee.` };
}

function prevDay(s: string) {
  const d = new Date(`${s}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
