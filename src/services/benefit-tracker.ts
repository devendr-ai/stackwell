import "server-only";
import { cardImageUrl } from "@/catalog/card-images";
import { moneysWorth, usableBefore, type Worth } from "@/domain/benefit-worth";
import { nextRenewal } from "@/domain/benefits";
import { perYearCents } from "@/domain/card-detail";
import { today } from "@/domain/dates";
import { benefitsOverview } from "./benefits";
import { cardValues } from "./card-value";
import { getWallet } from "./wallet";

export interface TrackerCard {
  cardId: string; name: string; catalogCardId: string | null; issuerName: string; last4: string | null; image: string | null;
  feeCents: number; redeemedCents: number; estValueCents: number; usableCents: number; deadline: string; renewsKnown: boolean;
  autoTracked: boolean; worth: Worth; hasCredits: boolean;
}
export interface BenefitTracker {
  cards: TrackerCard[];
  total: { redeemedCents: number; estValueCents: number; feeCents: number; behindCount: number; feeCards: number; line: string; tone: Worth["tone"] };
}

/**
 * Per card: credits redeemed in the last 12 months (found in card activity or logged by you, whichever is larger),
 * what the credits are worth in a year, and whether the ones still usable before the fee renews would cover it.
 */
export async function benefitTracker(userId: string, on = today()): Promise<BenefitTracker> {
  const [wallet, views, values] = await Promise.all([getWallet(userId), benefitsOverview(userId, on), cardValues(userId, on).catch(() => [])]);
  const yearEnd = `${Number(on.slice(0, 4)) + 1}-01-01`;
  const cards: TrackerCard[] = wallet.filter((w) => w.uc.isActive).map((w) => {
    const mine = views.filter((b) => b.item.uc.id === w.uc.id && !b.hidden);
    const feeCents = w.card.annualFeeCents ?? 0;
    const renews = feeCents > 0 ? nextRenewal(w.uc.feeRenewsOn, w.uc.openedOn, on) : null;
    const deadline = renews ?? yearEnd;
    const redeemedCents = values.find((v) => v.cardId === w.uc.id)?.creditsCents ?? 0;
    const usableCents = mine.reduce((s, b) => s + usableBefore(b.benefit, b.status, deadline), 0);
    const estValueCents = mine.reduce((s, b) => s + perYearCents(b.benefit), 0);
    const hasCredits = estValueCents > 0;
    const needsInput = mine.some((b) => b.status.trackable && !b.status.available && !!b.status.blocker && !/inactive|ended/i.test(b.status.blocker));
    return {
      cardId: w.uc.id, name: w.displayName, catalogCardId: w.uc.catalogCardId, issuerName: w.card.issuerName, last4: w.uc.last4, image: cardImageUrl(w.uc.catalogCardId),
      feeCents, redeemedCents, estValueCents, usableCents, deadline, renewsKnown: !!renews, autoTracked: !!w.uc.connectionId, hasCredits,
      worth: moneysWorth({ feeCents, redeemedCents, usableCents, deadline, hasCredits, needsInput }),
    };
  });
  // Cards with credits to redeem first, the ones furthest behind their fee at the top.
  cards.sort((a, b) => Number(b.hasCredits) - Number(a.hasCredits) || (b.feeCents - b.redeemedCents) - (a.feeCents - a.redeemedCents));
  const feeCards = cards.filter((c) => c.feeCents > 0);
  const behind = feeCards.filter((c) => c.redeemedCents < c.feeCents);
  const total = {
    redeemedCents: cards.reduce((s, c) => s + c.redeemedCents, 0), estValueCents: cards.reduce((s, c) => s + c.estValueCents, 0), feeCents: feeCards.reduce((s, c) => s + c.feeCents, 0),
    behindCount: behind.length, feeCards: feeCards.length,
    tone: (feeCards.length === 0 ? "neutral" : behind.length === 0 ? "good" : "warn") as Worth["tone"],
    line: feeCards.length === 0 ? "None of your cards charge an annual fee." : behind.length === 0 ? `Yes. Every card with a fee has paid for itself in credits.` : `Not yet. Credits haven't covered the annual fee on ${behind.length} of ${feeCards.length} card${feeCards.length === 1 ? "" : "s"}.`,
  };
  return { cards, total };
}
