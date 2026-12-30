/**
 * Pure helpers for the per-card page (web and app): the points calculator's redemption choices,
 * benefit values per year, the fee verdict wording, and where to pay the balance.
 */
import type { CardValue } from "./card-value";
import type { BenefitPeriodUnit } from "./types";

export interface Redemption { key: string; label: string; cpp: number; note: string }

/**
 * Typical cash-out values for the big programs, so the calculator can show "cash" next to Stackwell's estimate.
 * Issuers change these; the UI labels them typical and says to check.
 */
const CASH_CPP: Record<string, { label: string; cpp: number }[]> = {
  chase_ur: [{ label: "Cash back", cpp: 1 }],
  amex_mr: [{ label: "Statement credit", cpp: 0.6 }],
  capone_miles: [{ label: "Travel purchases (erase)", cpp: 1 }, { label: "Cash back", cpp: 0.5 }],
  wf_rewards: [{ label: "Cash back", cpp: 1 }],
};

/** Choices for "How you redeem your points". The first is always the value Stackwell uses everywhere. */
export function redemptions(programId: string, programKind: string, cpp: number): Redemption[] {
  if (programKind === "cash") return [{ key: "cash", label: "Cash back", cpp: 1, note: "Cash back is worth its face value." }];
  const out: Redemption[] = [{ key: "stackwell", label: "Your Stackwell value", cpp, note: "The value used in every recommendation. Change it in Settings." }];
  for (const r of CASH_CPP[programId] ?? []) if (Math.abs(r.cpp - cpp) > 0.001) out.push({ key: r.label.toLowerCase().replace(/\W+/g, "-"), label: r.label, cpp: r.cpp, note: "Typical value; check your issuer." });
  return out;
}

/** Dollar value of `points` at `cpp` cents per point, in cents. */
export const pointsToCents = (points: number, cpp: number) => Math.round(points * cpp);

/** Face value of a benefit over a year: "$10 per month" is $120. Multi-year credits are spread out ($120 every 4 years is $30). */
export function perYearCents(b: { amountCents?: number | null; periodUnit?: BenefitPeriodUnit | null; periodCount: number; isOneTime: boolean }): number {
  if (!b.amountCents || b.isOneTime || !b.periodUnit) return 0;
  const perYear = { month: 12, quarter: 4, half: 2, year: 1 }[b.periodUnit] / Math.max(1, b.periodCount);
  return Math.round(b.amountCents * perYear);
}

/** "$10 per month · $120 a year", "$120 every 4 years", "$300 once". */
export function benefitCadence(b: { amountCents?: number | null; periodUnit?: BenefitPeriodUnit | null; periodCount: number; isOneTime: boolean }): string {
  const d = (c: number) => `$${(c / 100).toLocaleString("en-US", { maximumFractionDigits: c % 100 ? 2 : 0 })}`;
  if (!b.amountCents) return b.isOneTime ? "One time" : "Perk";
  if (b.isOneTime || !b.periodUnit) return `${d(b.amountCents)} once`;
  const unit = b.periodUnit === "half" ? "6 months" : b.periodUnit;
  if (b.periodCount > 1) return `${d(b.amountCents)} every ${b.periodCount} ${b.periodUnit === "half" ? "half-years" : `${b.periodUnit}s`}`;
  return b.periodUnit === "year" ? `${d(b.amountCents)} a year` : `${d(b.amountCents)} per ${unit} · ${d(perYearCents(b))} a year`;
}

export interface Verdict { stamp: string; question: string; answer: string; detail: string; tone: "good" | "warn" | "danger" | "neutral" }

/** The fee verdict in words: a short stamp, a yes/no answer, and one sentence. */
export function verdictOf(v: Pick<CardValue, "verdict" | "feeCents" | "gotBackCents" | "gapCents">): Verdict {
  const d = (c: number) => `$${Math.round(c / 100).toLocaleString("en-US")}`;
  const question = "Is the annual fee worth paying?";
  switch (v.verdict) {
    case "keep": return { stamp: "Worth it", question, answer: "Yes", tone: "good", detail: `It gave back ${d(v.gotBackCents)} against a ${d(v.feeCents)} fee in the last 12 months.` };
    case "close": return { stamp: "Almost", question, answer: "Nearly", tone: "warn", detail: `${d(v.gapCents)} short of the ${d(v.feeCents)} fee. Using one more credit would cover it.` };
    case "review": return { stamp: "Not yet", question, answer: "No", tone: "danger", detail: `It gave back ${d(v.gotBackCents)} against a ${d(v.feeCents)} fee. Use its credits, or ask the issuer about a no-fee card.` };
    case "too_early": return { stamp: "Too early", question, answer: "Too early to tell", tone: "neutral", detail: "Less than 45 days of activity on file. Check back after a few statements." };
    default: return { stamp: "No fee", question: "Does it cost anything to keep?", answer: "No", tone: "good", detail: "No annual fee, so everything it earns is a win." };
  }
}

/** Issuer home pages; each has the sign-in that leads to paying the balance. */
const PAY: [RegExp, string, string][] = [
  [/american express|amex/i, "American Express", "https://www.americanexpress.com/"],
  [/chase/i, "Chase", "https://www.chase.com/"],
  [/^citi/i, "Citi", "https://www.citi.com/"],
  [/capital one/i, "Capital One", "https://www.capitalone.com/"],
  [/bank of america|bofa/i, "Bank of America", "https://www.bankofamerica.com/"],
  [/wells fargo/i, "Wells Fargo", "https://www.wellsfargo.com/"],
  [/u\.?\s?s\.? bank/i, "U.S. Bank", "https://www.usbank.com/"],
  [/discover/i, "Discover", "https://www.discover.com/"],
  [/barclays/i, "Barclays", "https://cards.barclaycardus.com/"],
  [/synchrony/i, "Synchrony", "https://www.synchrony.com/"],
];
export function payLink(issuerName: string): { name: string; url: string } | null {
  const hit = PAY.find(([re]) => re.test(issuerName));
  return hit ? { name: hit[1], url: hit[2] } : null;
}
