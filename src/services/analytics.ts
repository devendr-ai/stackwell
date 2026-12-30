import "server-only";
import { loadCards, loadPrograms } from "@/catalog/service";
import { addDays, daysBetween, today } from "@/domain/dates";
import { evaluateCard, projectAnnual } from "@/domain/engine";
import { usageHistory } from "./benefits";
import { getSettings } from "./accounts";
import { engineInputs, listTransactions } from "./wallet";
import welcomeData from "@/catalog/data/welcome-offers.json";
import { bonusEligibility, chase524, isBusiness, type Eligibility } from "@/domain/app-rules";

export interface AnalyticsLine { cardId: string; cardName: string; isActive: boolean; spendCents: number; rewardsCents: number; benefitsCents: number; feeCents: number; netCents: number; txnCount: number; feeNote: string }

/**
 * Value of the wallet over [from, to].
 *   rewards  = each transaction on file re-priced with the earning rule that applied (offers excluded: we cannot know which were redeemed)
 *   benefits = benefit usage the user recorded in the period
 *   fees     = annual fee prorated by days the card was open within the period
 *   net      = rewards + benefits − fees
 */
export async function walletAnalytics(userId: string, from: string, to: string) {
  const { wallet, cards, preference } = await engineInputs(userId, to);
  const [txns, usage] = await Promise.all([listTransactions(userId, { from, to }), usageHistory(userId, { from, to, limit: 5000 })]);
  const days = daysBetween(from, to) + 1;
  const lines: AnalyticsLine[] = wallet.map((w) => {
    const ec = cards.find((c) => c.id === w.uc.id)!;
    const mine = txns.filter((t) => t.userCardId === w.uc.id && t.amountCents > 0);
    // Cap usage is ignored when re-pricing history (capSpent = 0), which can slightly overstate capped categories.
    const rewards = mine.reduce((sum, t) => sum + evaluateCard({ ...ec, capSpentCents: {} }, { amountCents: t.amountCents, category: t.category, merchantId: t.merchantId, date: t.postedOn }, [], preference).rewardValueCents, 0);
    const benefits = usage.filter((u) => u.userCardId === w.uc.id).reduce((sum, u) => sum + u.amountCents, 0);
    const openFrom = w.uc.openedOn && w.uc.openedOn > from ? w.uc.openedOn : from;
    const openTo = w.uc.closedOn && w.uc.closedOn < to ? w.uc.closedOn : to;
    const heldDays = Math.max(0, daysBetween(openFrom, openTo) + 1);
    const fee = ((w.card.annualFeeCents ?? 0) * Math.min(heldDays, days)) / 365;
    return {
      cardId: w.uc.id, cardName: w.displayName, isActive: w.uc.isActive, spendCents: mine.reduce((sum, t) => sum + t.amountCents, 0), rewardsCents: rewards, benefitsCents: benefits, feeCents: fee, netCents: rewards + benefits - fee, txnCount: mine.length,
      feeNote: w.card.annualFeeCents == null ? "Annual fee not confirmed, counted as $0" : w.card.annualFeeCents === 0 ? "No annual fee" : `$${(w.card.annualFeeCents / 100).toFixed(0)}/yr × ${Math.min(heldDays, days)} of 365 days`,
    };
  });
  const sum = (k: keyof Pick<AnalyticsLine, "spendCents" | "rewardsCents" | "benefitsCents" | "feeCents" | "netCents">) => lines.reduce((a, l) => a + l[k], 0);
  const byCategory = new Map<string, number>();
  for (const t of txns) if (t.amountCents > 0) byCategory.set(t.category, (byCategory.get(t.category) ?? 0) + t.amountCents);
  const sources = new Set(txns.map((t) => t.source));
  return {
    from, to, days, lines: lines.sort((a, b) => b.netCents - a.netCents),
    totals: { spendCents: sum("spendCents"), rewardsCents: sum("rewardsCents"), benefitsCents: sum("benefitsCents"), feeCents: sum("feeCents"), netCents: sum("netCents") },
    byCategory: [...byCategory.entries()].map(([category, cents]) => ({ category, cents })).sort((a, b) => b.cents - a.cents),
    txnCount: txns.length, txnSources: [...sources],
  };
}

export const PERIODS = { "30d": "Last 30 days", "90d": "Last 90 days", ytd: "Year to date", "12m": "Last 12 months" } as const;
export type PeriodKey = keyof typeof PERIODS;

export function periodRange(key: PeriodKey, on = today()): { from: string; to: string } {
  if (key === "ytd") return { from: `${on.slice(0, 4)}-01-01`, to: on };
  return { from: addDays(on, key === "30d" ? -29 : key === "90d" ? -89 : -364), to: on };
}

/** Average monthly spend by category from the last 90 days of transactions, as a starting point for the spending profile. */
export async function inferSpendingProfile(userId: string, on = today()): Promise<Record<string, number>> {
  const txns = await listTransactions(userId, { from: addDays(on, -89), to: on });
  const out: Record<string, number> = {};
  for (const t of txns) if (t.amountCents > 0) out[t.category] = (out[t.category] ?? 0) + t.amountCents / 100 / 3;
  for (const k of Object.keys(out)) out[k] = Math.round(out[k]);
  return out;
}

export interface DiscoveryRow {
  cardId: string; name: string; issuerName: string; programName: string; annualFeeCents: number | null; verification: string; lastReviewed: string | null;
  rewardsCents: number; incrementalCents: number; creditsCents: number; netIncrementalCents: number; topCategories: string[]; notes: string[];
  welcome: (WelcomeOffer & { valueCents: number }) | null; firstYearCents: number; eligibility: Eligibility | null; business: boolean;
}
interface WelcomeOffer { bonus: number; unit: "points" | "miles" | "cash"; spendCents: number; months: number; text: string; source: string; checked: string }
const WELCOME = (welcomeData as unknown as { offers: Record<string, WelcomeOffer> }).offers;

/**
 * Card discovery: for each catalog card the user does not hold, the extra rewards it would add on top of the
 * wallet's current best rate per category, minus its annual fee. Statement credits are shown but NOT added to
 * the ranking, because whether a credit is worth face value depends on the user.
 */
export async function discoverCards(userId: string, on = today()) {
  const [{ wallet, cards: engineCards }, settings, catalog, programs, inferred] = await Promise.all([engineInputs(userId, on), getSettings(userId), loadCards(), loadPrograms(), inferSpendingProfile(userId, on)]);
  // Use the spending you saved; if none, use your last 90 days of purchases so the ranking works without setup.
  const saved = settings.spendingProfile;
  const hasSaved = Object.values(saved).some((v) => v > 0);
  const hasInferred = Object.values(inferred).some((v) => v > 0);
  const profile = hasSaved ? saved : inferred;
  const profileSource: "saved" | "transactions" | "none" = hasSaved ? "saved" : hasInferred ? "transactions" : "none";
  const hasProfile = profileSource !== "none";
  const held = new Set(wallet.map((w) => w.uc.catalogCardId).filter(Boolean));
  const heldCards = wallet.map((w) => ({ catalogCardId: w.uc.catalogCardId, name: w.displayName, issuerName: w.card.issuerName, openedOn: w.uc.openedOn, closedOn: w.uc.closedOn }));
  const progById = new Map(programs.map((p) => [p.id, p]));

  const currentBest = new Map<string, number>();
  for (const ec of engineCards.filter((c) => c.active)) {
    for (const row of projectAnnual(ec, profile, on).byCategory) currentBest.set(row.category, Math.max(currentBest.get(row.category) ?? 0, row.valueCents));
  }
  // Rank only cards whose terms were checked and whose fee is known; a guess would distort the ranking.
  const rows: DiscoveryRow[] = catalog.filter((c) => !held.has(c.id) && c.status === "active" && c.verification === "verified" && c.annualFeeCents != null).map((c) => {
    const program = progById.get(c.programId)!;
    const cpp = settings.valuations[c.programId] ?? program?.defaultCpp ?? 1;
    const proj = projectAnnual({ rules: c.rules, selections: {}, activations: {}, cpp }, profile, on);
    const gains = proj.byCategory.map((r) => ({ category: r.category, gain: Math.max(0, r.valueCents - (currentBest.get(r.category) ?? 0)) })).filter((g) => g.gain > 0).sort((a, b) => b.gain - a.gain);
    const incremental = gains.reduce((sum, g) => sum + g.gain, 0);
    const credits = c.benefits.filter((b) => b.amountCents && b.periodUnit && b.verification !== "expired" && b.verification !== "flagged").reduce((sum, b) => sum + b.amountCents! * ({ month: 12, quarter: 4, half: 2, year: 1 }[b.periodUnit!] / Math.max(1, b.periodCount)), 0);
    const w = WELCOME[c.id];
    const welcome = w ? { ...w, valueCents: Math.round(w.unit === "cash" ? w.bonus * 100 : w.bonus * cpp) } : null;
    const eligibility = bonusEligibility({ id: c.id, name: c.name, issuerName: c.issuerName }, heldCards, on);
    const bonusCounts = welcome && eligibility?.tone !== "stop";
    const fee = c.annualFeeCents ?? 0;
    return {
      cardId: c.id, name: c.name, issuerName: c.issuerName, programName: program?.name ?? c.programId, annualFeeCents: c.annualFeeCents, verification: c.verification, lastReviewed: c.lastReviewed ?? null,
      rewardsCents: proj.rewardsValueCents, incrementalCents: incremental, creditsCents: credits, netIncrementalCents: incremental - fee, topCategories: gains.slice(0, 3).map((g) => g.category), notes: proj.notes,
      welcome, firstYearCents: incremental - fee + (bonusCounts ? welcome!.valueCents : 0), eligibility, business: isBusiness(c.name),
    };
  }).sort((a, b) => b.netIncrementalCents - a.netIncrementalCents);
  return { rows, hasProfile, profile, profileSource, inferred, walletSize: wallet.length, chase: chase524(heldCards, on) };
}
