"use server";
import { merchantLogoUrl } from "@/catalog/brand-logos";
import { cardImageUrl } from "@/catalog/card-images";
import { CATEGORIES, categoryLabel } from "@/domain/categories";
import { today } from "@/domain/dates";
import { findMerchant, merchantById, searchMerchants } from "@/domain/merchants";
import { rate } from "@/lib/describe";
import { requireUser } from "@/lib/session";
import { recommend } from "@/domain/engine";
import { overpassQuery, toPlaces, type OsmElement } from "@/domain/places";
import { engineInputs, recommendFor } from "@/services/wallet";

export interface QuickSuggestion { kind: "merchant" | "category"; id: string; label: string; sub: string; logo: string | null }
export interface QuickCard { cardId: string; name: string; issuer: string; last4: string | null; image: string | null; rateLabel: string; effectivePct: number; valueCents: number; ruleLabel: string }
export interface QuickAnswer { query: string; where: string; merchantName: string | null; category: string; guessed: boolean; amountCents: number; cards: QuickCard[] }

/** Suggestions and the best cards for what the user typed in the ⌘K bar. Read-only. */
export async function quickBestCard(input: string, pick?: { kind: "merchant" | "category"; id: string }): Promise<{ suggestions: QuickSuggestion[]; answer: QuickAnswer | null }> {
  const user = await requireUser();
  const q = input.trim().slice(0, 80);
  if (!q && !pick) return { suggestions: [], answer: null };

  const lower = q.toLowerCase();
  const suggestions: QuickSuggestion[] = [
    ...searchMerchants(q, 5).map((m) => ({ kind: "merchant" as const, id: m.id, label: m.name, sub: categoryLabel(m.category), logo: merchantLogoUrl(m.name) })),
    ...CATEGORIES.filter((c) => lower.length >= 2 && c.label.toLowerCase().includes(lower)).slice(0, 3).map((c) => ({ kind: "category" as const, id: c.id, label: c.label, sub: "Category", logo: null })),
  ];

  const merchant = pick?.kind === "merchant" ? merchantById(pick.id) : pick?.kind === "category" ? undefined : findMerchant(q);
  const category = pick?.kind === "category" ? pick.id : merchant?.category ?? (suggestions[0]?.kind === "category" ? suggestions[0].id : "other");
  const guessed = !merchant && !pick && suggestions[0]?.kind !== "category";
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
  return { suggestions, answer: { query: q, merchantName: merchant?.name ?? null, where: merchant?.name ?? (pick?.kind === "category" ? categoryLabel(category) : q), category, guessed, amountCents, cards } };
}

export interface NearbyPlace { id: string; name: string; categoryLabel: string; category: string; distanceM: number; card: { name: string; image: string | null; issuer: string; last4: string | null; effectivePct: number } | null }

/**
 * Best card for stores near a location. Coordinates are rounded to about 100 m, sent only to the public
 * OpenStreetMap Overpass service to list nearby places, and never stored or logged.
 */
export async function nearbyBestCards(latIn: number, lonIn: number): Promise<{ places: NearbyPlace[]; error?: string }> {
  const user = await requireUser();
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
