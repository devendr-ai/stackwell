import "server-only";
import { eq } from "drizzle-orm";
import { getDb, schema as s } from "@/db";
import { pruneHidden, rankDoNext, type DoNextItem } from "@/domain/do-next";
import { daysBetween, today } from "@/domain/dates";
import { offerMaxValue } from "@/domain/offer-track";
import { listConnections } from "@/integrations/service";
import { getSettings } from "./accounts";
import { benefitsOverview, listTrackers } from "./benefits";
import { cardValues } from "./card-value";
import { describeOfferReward, rankedOffers } from "./offers";
import { rotatingStatus } from "./rotating-status";

const d0 = (c: number) => `$${Math.round(c / 100).toLocaleString("en-US")}`;
const when = (n: number) => (n <= 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`);

/** Every candidate action, unranked. Each source is optional: one failing never hides the others. */
async function candidates(userId: string, on: string): Promise<DoNextItem[]> {
  const safe = <T,>(p: Promise<T>, empty: T) => p.catch(() => empty);
  const [connections, rotating, benefits, trackers, values, offers] = await Promise.all([
    safe(listConnections(userId), []), safe(rotatingStatus(userId, on), []), safe(benefitsOverview(userId, on), []), safe(listTrackers(userId, on), []), safe(cardValues(userId, on), []), safe(rankedOffers(userId, { state: "activated" }, on), []),
  ]);
  const out: DoNextItem[] = [];

  for (const c of connections.filter((x) => x.health === "error" || x.health === "reauth_required")) {
    out.push({ key: `reconnect:${c.id}`, kind: "reconnect", title: `Reconnect ${c.institutionName}`, detail: "Balances, transactions and offers from this bank are not updating.", valueCents: null, daysLeft: null, action: { label: "Reconnect", href: "/accounts" }, hideable: false });
  }

  for (const r of rotating) {
    const q = r.current;
    if (!q.entry || q.activated) continue;
    const left = daysBetween(on, q.endsOn);
    out.push({
      key: `activate:${r.cardId}:${q.quarter}`, kind: "activate", title: `Activate ${r.multiplier}% on ${r.name}`,
      detail: `${q.entry.title}. Until you activate, these purchases earn the base rate.${r.capCents ? ` Up to ${d0(r.capCents)} of spending.` : ""}`,
      valueCents: r.capCents ? Math.round((r.capCents * (r.multiplier - 1)) / 100) : null, daysLeft: left,
      action: r.activateUrl ? { label: `Activate at ${r.issuerName}`, href: r.activateUrl, external: true } : { label: "Activate", href: "/benefits" }, hideable: true,
    });
  }

  for (const b of benefits) {
    const st = b.status;
    if (b.hidden || !b.item.uc.isActive || !st.available || !st.trackable || !st.remainingCents || st.remainingCents <= 0 || st.daysLeft == null || st.daysLeft > 14) continue;
    out.push({
      key: `credit:${b.item.uc.id}:${b.benefit.key}:${st.period?.start ?? ""}`, kind: "credit", title: `${d0(st.remainingCents)} ${b.benefit.name} resets ${when(st.daysLeft)}`,
      detail: `On ${b.item.displayName}. Use it before it resets, or it is gone.`, valueCents: st.remainingCents, daysLeft: st.daysLeft, action: { label: "Use credit", href: "/benefits" }, hideable: true,
    });
  }

  for (const t of trackers.filter((x) => x.state === "at_risk")) {
    out.push({
      key: `bonus:${t.tracker.id}`, kind: "bonus", title: `${d0(t.remainingCents)} left to earn ${t.tracker.title}`,
      detail: `On ${t.cardName}, ${t.daysLeft} days left. About ${d0(t.pacePerDayCents * 7)} a week gets you there.`,
      valueCents: t.tracker.rewardUnit === "cash" ? t.tracker.rewardAmount * 100 : t.tracker.rewardAmount /* points at a conservative 1¢ each */, daysLeft: t.daysLeft, action: { label: "See progress", href: "/benefits#trackers" }, hideable: true,
    });
  }

  for (const v of values) {
    if (!v.renewsOn || v.daysToRenewal == null || v.daysToRenewal > 45 || (v.verdict !== "review" && v.verdict !== "close")) continue;
    out.push({
      key: `renewal:${v.cardId}:${v.renewsOn}`, kind: "renewal", title: `${v.name}: ${d0(v.feeCents)} fee renews ${when(v.daysToRenewal)}`,
      detail: v.verdict === "close" ? `${d0(v.gapCents)} short of paying for itself. Use a credit or ask for a retention offer.` : `It gave back ${d0(v.gotBackCents)} in the last year. Ask about a retention offer or a no-fee card.`,
      valueCents: v.gapCents, daysLeft: v.daysToRenewal, action: { label: "Review card", href: `/wallet/${v.cardId}` }, hideable: true,
    });
  }

  for (const o of offers) {
    if (o.state !== "activated" || !o.expiresOn || o.relevance.tier !== "history") continue;
    const left = daysBetween(on, o.expiresOn);
    if (left < 0 || left > 7) continue;
    out.push({
      key: `offer:${o.id}`, kind: "offer", title: `${describeOfferReward(o)} at ${o.merchant} ends ${when(left)}`,
      detail: `Added on ${o.cardName}. You shop here; pay with that card before it ends.`,
      valueCents: offerMaxValue({ id: o.id, cardId: o.userCardId, merchant: o.merchant, merchantId: o.merchantId, rewardKind: o.rewardKind, rewardValue: o.rewardValue, maxRewardCents: o.maxRewardCents, minSpendCents: o.minSpendCents, expiresOn: o.expiresOn, status: o.status, sinceOn: o.expiresOn }),
      daysLeft: left, action: { label: "See offer", href: `/offers?q=${encodeURIComponent(o.merchant)}` }, hideable: true,
    });
  }
  return out;
}

/** The ranked list; Home shows the first three. */
export async function doNext(userId: string, on = today()): Promise<DoNextItem[]> {
  const [items, settings] = await Promise.all([candidates(userId, on), getSettings(userId)]);
  return rankDoNext(items, (settings as { hiddenActions?: Record<string, string> }).hiddenActions ?? {});
}

/** Hide one item. Its key carries the period, so the next occurrence still shows. */
export async function hideDoNext(userId: string, key: string, on = today()) {
  const settings = await getSettings(userId);
  const hidden = pruneHidden({ ...((settings as { hiddenActions?: Record<string, string> }).hiddenActions ?? {}), [key.slice(0, 200)]: on }, on);
  const db = await getDb();
  await db.update(s.userSettings).set({ hiddenActions: hidden, updatedAt: new Date() }).where(eq(s.userSettings.userId, userId));
}
