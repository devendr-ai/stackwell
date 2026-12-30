import "server-only";
import { merchantLogoUrl } from "@/catalog/brand-logos";
import { cardImageUrl } from "@/catalog/card-images";
import { CATEGORIES, categoryLabel } from "@/domain/categories";
import { addDays, today } from "@/domain/dates";
import { findMerchant, merchantById, searchMerchants } from "@/domain/merchants";
import { rate } from "@/lib/describe";
import { recommend } from "@/domain/engine";
import { categoryFromName, historyCategory, historyStores } from "@/domain/merchant-guess";
import { groupOffers } from "@/domain/offer-group";
import { sameMerchant } from "@/domain/offer-track";
import { describeOfferReward, listOffers } from "@/services/offers";
import { overpassQuery, toPlaces, type OsmElement } from "@/domain/places";
import { engineInputs, listTransactions, recommendFor } from "@/services/wallet";

export interface QuickSuggestion { kind: "merchant" | "category" | "history"; id: string; label: string; sub: string; logo: string | null }
export interface QuickCard { cardId: string; name: string; issuer: string; last4: string | null; image: string | null; rateLabel: string; effectivePct: number; valueCents: number; ruleLabel: string }
export interface QuickOffer { merchant: string; reward: string; cards: { name: string; added: boolean }[]; expiresOn: string | null }
export interface QuickAnswer { offers: QuickOffer[]; query: string; where: string; merchantName: string | null; basis: "merchant" | "history" | "name" | "category" | "unknown"; basisNote: string | null; category: string; guessed: boolean; amountCents: number; cards: QuickCard[] }

/** Suggestions and the best cards for what the user typed in the ⌘K bar. Read-only. */
export async function quickBest(userId: string, input: string, pick?: { kind: "merchant" | "category" | "history"; id: string }): Promise<{ suggestions: QuickSuggestion[]; answer: QuickAnswer | null }> {
  const user = { id: userId };
  const q = input.trim().slice(0, 80);
  if (!q && !pick) return { suggestions: [], answer: null };

  const lower = q.toLowerCase();
  const history = (await listTransactions(user.id, { from: addDays(today(), -400), to: today(), limit: 5000 })).map((t) => ({ merchant: t.merchant, category: t.category, amountCents: t.amountCents }));
  const known = searchMerchants(q, 5);
  const fromHistory = historyStores(q, history).filter((h) => !known.some((k) => findMerchant(h.merchant)?.id === k.id));
  const suggestions: QuickSuggestion[] = [
    ...known.map((m) => ({ kind: "merchant" as const, id: m.id, label: m.name, sub: categoryLabel(m.category), logo: merchantLogoUrl(m.name) })),
    ...fromHistory.map((h) => ({ kind: "history" as const, id: h.merchant, label: h.merchant, sub: `You shop here · ${categoryLabel(h.category).split(" (")[0]}`, logo: null })),
    ...CATEGORIES.filter((c) => lower.length >= 2 && c.label.toLowerCase().includes(lower)).slice(0, 3).map((c) => ({ kind: "category" as const, id: c.id, label: c.label, sub: "Category", logo: null })),
  ];

  const merchant = pick?.kind === "merchant" ? merchantById(pick.id) : pick ? undefined : findMerchant(q);
  // Not a known store: use how your bank categorized purchases there, then clue words in the name.
  const hist = !merchant && pick?.kind !== "category" ? historyCategory(pick?.kind === "history" ? pick.id : q, history) : null;
  const clue = !merchant && !hist && !pick ? categoryFromName(q) : null;
  const catSuggestion = !merchant && !hist && !clue && !pick && suggestions[0]?.kind === "category" ? suggestions[0].id : null;
  const category = pick?.kind === "category" ? pick.id : merchant?.category ?? hist?.category ?? clue ?? catSuggestion ?? "other";
  const basis: QuickAnswer["basis"] = merchant ? "merchant" : hist ? "history" : clue ? "name" : pick?.kind === "category" || catSuggestion ? "category" : "unknown";
  const basisNote = basis === "history" ? `From your ${hist!.count} past purchase${hist!.count === 1 ? "" : "s"} at ${hist!.merchant}, which your bank coded as ${categoryLabel(category).split(" (")[0].toLowerCase()}.`
    : basis === "name" ? `Guessed from the name: ${categoryLabel(category).split(" (")[0].toLowerCase()}. Pick a category if that's wrong.` : null;
  const guessed = basis === "unknown";
  const amountCents = 10000;
  const { wallet, result } = await recommendFor(user.id, { amountCents, category, merchantId: merchant?.id ?? null, merchantName: merchant?.name ?? null, date: today() });
  const byId = new Map(wallet.map((w) => [w.uc.id, w]));
  const cards = result.ranked.slice(0, 3).map((e): QuickCard => {
    const w = byId.get(e.cardId);
    return {
      cardId: e.cardId, name: e.cardName, issuer: e.issuerName, last4: w?.uc.last4 ?? null, image: cardImageUrl(w?.uc.catalogCardId),
      rateLabel: rate(e.segments[0]?.multiplier ?? 0, e.programKind), effectivePct: e.effectiveRatePct, valueCents: e.totalValueCents, ruleLabel: e.appliedRuleLabel,
    };
  });
  // Card-linked offers at this store, one entry per offer across cards.
  const storeName = merchant?.name ?? (pick?.kind === "history" ? pick.id : q);
  const open = (await listOffers(user.id, { state: "open" })).filter((o) => (merchant && o.merchantId === merchant.id) || sameMerchant({ merchant: storeName, merchantId: null }, { merchant: o.merchant, merchantId: null }));
  const offers: QuickOffer[] = groupOffers(open).slice(0, 4).map((g) => ({ merchant: g.first.merchant, reward: describeOfferReward(g.first), expiresOn: g.expiresOn, cards: g.items.map((x) => ({ name: x.cardName, added: x.state === "activated" })) }));
  return { suggestions, answer: { offers, query: q, merchantName: merchant?.name ?? null, basis, basisNote, where: merchant?.name ?? (pick?.kind === "category" ? categoryLabel(category) : pick?.kind === "history" ? pick.id : q), category, guessed, amountCents, cards } };
}

export interface NearbyPlace { id: string; name: string; categoryLabel: string; category: string; distanceM: number; card: { name: string; image: string | null; issuer: string; last4: string | null; effectivePct: number } | null }

/**
 * Best card for stores near a location. Coordinates are rounded to about 100 m, sent only to the public
 * OpenStreetMap Overpass service to list nearby places, and never stored or logged.
 */
export async function nearbyBest(userId: string, latIn: number, lonIn: number): Promise<{ places: NearbyPlace[]; error?: string }> {
  const user = { id: userId };
  if (!Number.isFinite(latIn) || !Number.isFinite(lonIn) || Math.abs(latIn) > 90 || Math.abs(lonIn) > 180) return { places: [], error: "Location not available." };
  const lat = Math.round(latIn * 1000) / 1000, lon = Math.round(lonIn * 1000) / 1000;
  const query = async (radius: number): Promise<OsmElement[] | string> => {
    try {
      const res = await fetch("https://overpass-api.de/api/interpreter", {
        method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "Stackwell/1.0 (card rewards app)" },
        body: `data=${encodeURIComponent(overpassQuery(lat, lon, radius))}`, signal: AbortSignal.timeout(12000), cache: "no-store",
      });
      if (!res.ok) return "The map service is busy. Try again in a minute.";
      return ((await res.json()) as { elements?: OsmElement[] }).elements ?? [];
    } catch {
      return "Could not reach the map service. Try again.";
    }
  };
  // Suburbs are sparsely mapped: start close, widen if little turns up.
  let elements = await query(500);
  if (typeof elements === "string") return { places: [], error: elements };
  if (toPlaces(elements, lat, lon).length < 5) {
    const wider = await query(1500);
    if (typeof wider !== "string") elements = wider;
  }
  const places = toPlaces(elements, lat, lon);
  if (!places.length) return { places: [] };
  const { wallet, cards, offers, preference } = await engineInputs(user.id, today());
  const byId = new Map(wallet.map((w) => [w.uc.id, w]));
  return {
    places: places.map((p) => {
      const best = recommend(cards, { amountCents: 10000, category: p.category, merchantId: p.merchantId, merchantName: p.name, date: today() }, offers, preference).best;
      const w = best ? byId.get(best.cardId) : undefined;
      return { id: p.id, name: p.name, category: p.category, categoryLabel: categoryLabel(p.category), distanceM: p.distanceM, card: best ? { name: best.cardName, image: cardImageUrl(w?.uc.catalogCardId), issuer: best.issuerName, last4: w?.uc.last4 ?? null, effectivePct: best.effectiveRatePct } : null };
    }),
  };
}

/** Best card page: when a typed store isn't known, take its category from your purchases or its name. */
export async function improveGuess<T extends { merchant: unknown; merchantText: string; category: string; categoryGuessed: boolean; guessNote?: string | null }>(userId: string, p: T): Promise<T> {
  if (!p.categoryGuessed || !p.merchantText) return p;
  const history = (await listTransactions(userId, { from: addDays(today(), -400), to: today(), limit: 5000 })).map((t) => ({ merchant: t.merchant, category: t.category, amountCents: t.amountCents }));
  const hist = historyCategory(p.merchantText, history);
  if (hist) return { ...p, category: hist.category, categoryGuessed: false, guessNote: `Using your ${hist.count} past purchase${hist.count === 1 ? "" : "s"} at ${hist.merchant}, which your bank coded as ${categoryLabel(hist.category).split(" (")[0].toLowerCase()}.` };
  const clue = categoryFromName(p.merchantText);
  if (clue) return { ...p, category: clue, categoryGuessed: false, guessNote: `Guessed from the name: ${categoryLabel(clue).split(" (")[0].toLowerCase()}. Pick a category below if that's wrong.` };
  return p;
}
