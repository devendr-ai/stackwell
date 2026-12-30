"use server";
import { requireUser } from "@/lib/session";
import { nearbyBest, quickBest, type NearbyPlace, type QuickAnswer, type QuickSuggestion } from "@/services/quick";

export type { NearbyPlace, QuickAnswer, QuickCard, QuickSuggestion } from "@/services/quick";

/** Suggestions and the best cards for what the user typed in the ⌘K bar. Read-only. */
export async function quickBestCard(input: string, pick?: { kind: "merchant" | "category" | "history"; id: string }): Promise<{ suggestions: QuickSuggestion[]; answer: QuickAnswer | null }> {
  const user = await requireUser();
  return quickBest(user.id, input, pick);
}

/** Best card for stores near a location (see services/quick.ts for privacy handling). */
export async function nearbyBestCards(lat: number, lon: number): Promise<{ places: NearbyPlace[]; error?: string }> {
  const user = await requireUser();
  return nearbyBest(user.id, lat, lon);
}
