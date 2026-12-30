import "server-only";
import { cardImageUrl } from "@/catalog/card-images";
import { benefitCadence, payLink, perYearCents, redemptions, verdictOf, type Redemption, type Verdict } from "@/domain/card-detail";
import { addDays, today } from "@/domain/dates";
import { rate, ruleCap, ruleTarget } from "@/lib/describe";
import { activity } from "./activity";
import { benefitsOverview, listTrackers } from "./benefits";
import { cardValues, type CardValueRow } from "./card-value";
import { getWallet } from "./wallet";

export interface CardDetail {
  id: string; name: string; cardName: string; issuer: string; network: string; last4: string | null; image: string | null;
  program: { name: string; kind: string; unit: string }; points: number | null; cpp: number; redemptions: Redemption[];
  last30: { spentCents: number; earnedCents: number };
  fee: { feeCents: number; renewsOn: string | null; daysToRenewal: number | null; firstYearWaived: boolean };
  value: Pick<CardValueRow, "verdict" | "feeCents" | "gotBackCents" | "gapCents" | "netCents" | "creditsCents" | "offerSavingsCents" | "extraRewardsCents" | "baselineCents" | "spendCents" | "earnedCents" | "from"> | null;
  verdict: Verdict;
  welcome: { title: string; spentCents: number; requiredCents: number; pct: number; deadline: string; daysLeft: number; state: string; reward: string }[];
  benefits: { key: string; name: string; cadence: string; perYearCents: number; usedCents: number; remainingCents: number | null; daysLeft: number | null; periodLabel: string | null; trackable: boolean }[];
  benefitsSummary: { redeemedCents: number; perYearCents: number };
  rules: { rate: string; target: string; cap: string | null }[];
  balance: { balanceCents: number | null; limitCents: number | null; statementCents: number | null; minimumCents: number | null; dueDate: string | null; autopay: string; openedOn: string | null };
  pay: { name: string; url: string } | null;
}

/** Everything the per-card page shows, for every active card in the wallet (the app swipes between them). */
export async function cardDetails(userId: string, on = today()): Promise<CardDetail[]> {
  const [wallet, values, recent, benefits, trackers] = await Promise.all([
    getWallet(userId), cardValues(userId, on), activity(userId, addDays(on, -29), on, { skipBetter: true }), benefitsOverview(userId, on), listTrackers(userId, on),
  ]);
  return wallet.filter((w) => w.uc.isActive).map((w) => {
    const v = values.find((x) => x.cardId === w.uc.id) ?? null;
    const buys = recent.rows.filter((r) => r.cardId === w.uc.id && r.kind === "purchase");
    const mine = benefits.filter((b) => b.item.uc.id === w.uc.id && !b.hidden);
    const feeCents = w.card.annualFeeCents ?? 0;
    const unit = w.program.unitLabel;
    return {
      id: w.uc.id, name: w.displayName, cardName: w.card.name, issuer: w.card.issuerName, network: w.card.network, last4: w.uc.last4, image: cardImageUrl(w.uc.catalogCardId),
      program: { name: w.program.name, kind: w.program.kind, unit }, points: w.program.kind === "cash" ? null : w.uc.rewardBalance, cpp: w.cpp, redemptions: redemptions(w.program.id, w.program.kind, w.cpp),
      last30: { spentCents: buys.reduce((s, r) => s + r.netCents, 0), earnedCents: buys.reduce((s, r) => s + (r.priced?.earnedCents ?? 0), 0) },
      fee: { feeCents, renewsOn: v?.renewsOn ?? null, daysToRenewal: v?.daysToRenewal ?? null, firstYearWaived: !!w.card.feeWaivedFirstYear },
      value: v && { verdict: v.verdict, feeCents: v.feeCents, gotBackCents: v.gotBackCents, gapCents: v.gapCents, netCents: v.netCents, creditsCents: v.creditsCents, offerSavingsCents: v.offerSavingsCents, extraRewardsCents: v.extraRewardsCents, baselineCents: v.baselineCents, spendCents: v.spendCents, earnedCents: v.earnedCents, from: v.from },
      verdict: verdictOf(v ?? { verdict: feeCents ? "too_early" : "no_fee", feeCents, gotBackCents: 0, gapCents: feeCents }),
      welcome: trackers.filter((t) => t.tracker.userCardId === w.uc.id && t.state !== "missed").map((t) => ({
        title: t.tracker.title, spentCents: t.spentCents, requiredCents: t.tracker.spendRequiredCents, pct: t.pct, deadline: t.tracker.deadline, daysLeft: t.daysLeft, state: t.state,
        reward: t.tracker.rewardUnit === "cash" ? `$${t.tracker.rewardAmount.toLocaleString("en-US")}` : `${t.tracker.rewardAmount.toLocaleString("en-US")} ${t.tracker.rewardUnit === "points" ? unit : t.tracker.rewardUnit}`,
      })),
      benefits: mine.map((b) => ({
        key: b.benefit.key, name: b.benefit.name, cadence: benefitCadence(b.benefit), perYearCents: perYearCents(b.benefit), usedCents: b.status.usedCents, remainingCents: b.status.remainingCents,
        daysLeft: b.status.daysLeft, periodLabel: b.status.period?.label ?? null, trackable: b.status.trackable,
      })).sort((a, b) => b.perYearCents - a.perYearCents),
      benefitsSummary: { redeemedCents: v?.creditsCents ?? 0, perYearCents: mine.reduce((s, b) => s + perYearCents(b.benefit), 0) },
      rules: w.card.rules.map((r) => ({ rate: rate(r.multiplier, w.program.kind), target: ruleTarget(r), cap: ruleCap(r) })),
      balance: { balanceCents: w.uc.balanceCents, limitCents: w.uc.creditLimitCents, statementCents: w.uc.statementBalanceCents, minimumCents: w.uc.minimumPaymentCents, dueDate: w.uc.dueDate, autopay: w.uc.autopay, openedOn: w.uc.openedOn },
      pay: payLink(w.card.issuerName),
    };
  });
}
