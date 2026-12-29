"use server";
import { merchantLogoUrl } from "@/catalog/brand-logos";
import { cardImageUrl } from "@/catalog/card-images";
import { CATEGORIES, categoryLabel } from "@/domain/categories";
import { today } from "@/domain/dates";
import { findMerchant, merchantById, searchMerchants } from "@/domain/merchants";
import { rate } from "@/lib/describe";
import { requireUser } from "@/lib/session";
import { recommendFor } from "@/services/wallet";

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
