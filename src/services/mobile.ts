import { doNext } from "./do-next";
import { rotatingStatus } from "./rotating-status";
import type { DoNextItem } from "@/domain/do-next";
import "server-only";
import { merchantLogoUrl } from "@/catalog/brand-logos";
import { cardImageUrl } from "@/catalog/card-images";
import { categoryLabel } from "@/domain/categories";
import { addDays, today } from "@/domain/dates";
import { recommend } from "@/domain/engine";
import { issuerIdOf, ISSUERS } from "@/domain/offer-text";
import { groupOffers } from "@/domain/offer-group";
import { activity, weeklyInsights } from "./activity";
import { offerSyncStatus } from "./browser-offers";
import { rewardInsights } from "./insights";
import { offerTracking } from "./offer-track";
import { describeOfferReward, rankedOffers } from "./offers";
import { engineInputs, getWallet } from "./wallet";
import { getDb, schema as s } from "@/db";
import { eq } from "drizzle-orm";

/** Data shapes for the iPhone app: small, display-ready, no internal ids beyond what actions need. */

const CATS = ["dining", "groceries", "gas", "travel", "flights", "hotels", "online_shopping", "streaming", "drugstores", "transit", "entertainment", "other"];

/** A Do next item for the app: which tab handles it in the app, or a link to open. */
function appAction(i: DoNextItem) {
  const offerQ = i.kind === "offer" ? decodeURIComponent(i.action.href.split("q=")[1] ?? "") : null;
  const tab = i.kind === "offer" ? "offers" : i.kind === "credit" || i.kind === "renewal" || i.kind === "bonus" ? "wallet" : null;
  return { key: i.key, kind: i.kind, title: i.title, detail: i.detail, valueCents: i.valueCents, daysLeft: i.daysLeft, hideable: i.hideable, action: { label: i.action.label, href: i.action.href, external: !!i.action.external, tab, query: offerQ } };
}

export async function mobileHome(userId: string, on = today()) {
  const db = await getDb();
  const [[u], insights, weekly, track, actions, rotating, recent, inputs] = await Promise.all([
    db.select({ name: s.users.name }).from(s.users).where(eq(s.users.id, userId)),
    rewardInsights(userId, on), weeklyInsights(userId, -1, on), offerTracking(userId, on), doNext(userId, on).catch(() => []), rotatingStatus(userId, on),
    activity(userId, addDays(on, -20), on, { skipBetter: true }), engineInputs(userId, on),
  ]);
  const byId = new Map(inputs.wallet.map((w) => [w.uc.id, w]));
  return {
    firstName: (u?.name ?? "").split(" ")[0],
    year: on.slice(0, 4),
    earnedYearCents: insights.year.earnedCents,
    thisMonthCents: insights.monthly.at(-1)?.earnedCents ?? 0,
    monthly: insights.monthly.map((m) => m.earnedCents),
    capturePct: insights.enough ? insights.year.capturePct : null,
    weekly: { from: weekly.from, to: weekly.to, earnedCents: weekly.earnedCents, missedCents: weekly.missedCents, spentCents: weekly.spentCents, days: weekly.days, purchases: weekly.purchases },
    offers: { savedYearCents: track.summary.savedYearCents, openOffers: track.summary.openOffers, offerValueCents: track.summary.offerValueCents, endingSoon: track.summary.endingSoon },
    doNext: { total: actions.length, items: actions.slice(0, 3).map(appAction) },
    // App builds 1.0.0 (4) and earlier read this; newer builds show these inside doNext instead.
    activate: rotating.filter((r) => r.current.entry && !r.current.activated).map((r) => ({ card: r.name, multiplier: r.multiplier, title: r.current.entry!.title, label: r.current.label, url: r.activateUrl })),
    recent: recent.rows.filter((r) => r.kind !== "payment").slice(0, 6).map((r) => ({ id: r.id, merchant: r.merchant, logo: merchantLogoUrl(r.merchant), last4: r.last4, card: r.cardName, amountCents: r.amountCents, postedOn: r.postedOn, ratePct: r.priced?.ratePct ?? null })),
    best: CATS.slice(0, 6).map((category) => {
      const b = recommend(inputs.cards, { amountCents: 10000, category, date: on }, inputs.offers, inputs.preference).best;
      const w = b ? byId.get(b.cardId) : undefined;
      return { category, label: categoryLabel(category).split(" (")[0].split(" & ")[0], card: b?.cardName ?? null, image: cardImageUrl(w?.uc.catalogCardId), ratePct: b?.effectiveRatePct ?? null };
    }),
  };
}

export async function mobileCategories(userId: string, on = today()) {
  const { wallet, cards, offers, preference } = await engineInputs(userId, on);
  const byId = new Map(wallet.map((w) => [w.uc.id, w]));
  return CATS.map((category) => {
    const r = recommend(cards, { amountCents: 10000, category, date: on }, offers, preference);
    return {
      category, label: categoryLabel(category).split(" (")[0],
      ranked: r.ranked.slice(0, 4).map((e) => { const w = byId.get(e.cardId); return { name: e.cardName, last4: w?.uc.last4 ?? null, image: cardImageUrl(w?.uc.catalogCardId), multiplier: e.segments[0]?.multiplier ?? 0, cash: e.programKind === "cash", cpp: e.cpp, ratePct: e.effectiveRatePct, rule: e.appliedRuleLabel }; }),
    };
  });
}

export async function mobileOffers(userId: string, on = today()) {
  const [offers, track, sync, wallet] = await Promise.all([rankedOffers(userId, { state: "open" }, on), offerTracking(userId, on), offerSyncStatus(userId), getWallet(userId)]);
  const issuerOf = new Map(wallet.map((w) => [w.uc.id, issuerIdOf(w.card.issuerName)]));
  return {
    summary: track.summary,
    banks: Object.values(sync.cards.reduce<Record<string, { issuer: string; name: string; offersUrl: string; cards: { name: string; last4: string | null; count: number; notAdded: number; syncedAt: string | null; stale: boolean }[] }>>((acc, c) => {
      (acc[c.issuer] ??= { issuer: c.issuer, name: c.issuerName, offersUrl: c.offersUrl, cards: [] }).cards.push({ name: c.name, last4: c.last4, count: c.count, notAdded: c.notAdded, syncedAt: c.syncedAt ? c.syncedAt.toISOString() : null, stale: c.stale });
      return acc;
    }, {})),
    // One entry per offer across cards ("Chevron 2% back · on 4 cards"), in ranking order.
    offers: groupOffers(offers).map((g) => {
      const o = g.first;
      const prog = g.items.map((x) => track.progress.get(x.id)).filter(Boolean).sort((a, b) => (b!.pct ?? 0) - (a!.pct ?? 0))[0] ?? null;
      return {
        id: g.key, merchant: o.merchant, logo: merchantLogoUrl(o.merchant), reward: describeOfferReward(o), state: g.addedCount ? "activated" : "available", expiresOn: g.expiresOn, minSpendCents: o.minSpendCents,
        reason: o.relevance.reason, tier: o.relevance.tier, addedCount: g.addedCount,
        cards: g.items.map((x) => { const issuer = issuerOf.get(x.userCardId); return { name: x.cardName, added: x.state === "activated", addUrl: x.state === "available" && issuer ? ISSUERS[issuer].offersUrl : null }; }),
        card: o.cardName, addUrl: g.items.find((x) => x.state === "available") && issuerOf.get(g.items.find((x) => x.state === "available")!.userCardId) ? ISSUERS[issuerOf.get(g.items.find((x) => x.state === "available")!.userCardId)!].offersUrl : null,
        progress: prog ? { spentCents: prog.spentCents, pct: prog.pct, qualified: prog.qualified, earnedCents: prog.earnedCents, purchases: prog.purchases } : null,
      };
    }),
  };
}

export async function mobileWallet(userId: string) {
  const wallet = await getWallet(userId);
  return wallet.filter((w) => w.uc.isActive).map((w) => ({
    name: w.displayName, issuer: w.card.issuerName, last4: w.uc.last4, image: cardImageUrl(w.uc.catalogCardId), balanceCents: w.uc.balanceCents, limitCents: w.uc.creditLimitCents,
    rewardsCents: w.uc.rewardBalance == null ? null : w.program.kind === "cash" ? w.uc.rewardBalance : Math.round(w.uc.rewardBalance * w.cpp),
    points: w.program.kind === "cash" ? null : w.uc.rewardBalance, unit: w.program.unitLabel, feeCents: w.card.annualFeeCents, dueDate: w.uc.dueDate,
  }));
}

export const SUPPORTED_BANKS = (Object.keys(ISSUERS) as (keyof typeof ISSUERS)[]).map((k) => ({ issuer: k, name: ISSUERS[k].name, offersUrl: ISSUERS[k].offersUrl }));
