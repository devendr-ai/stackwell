import "server-only";
import { quarterOf, today } from "@/domain/dates";
import { isActivated, nextQuarter, quarterEnd, quarterLabel, type QuarterEntry } from "@/domain/rotating";
import { activateUrlFor, rotatingCalendars } from "./rotating";
import { getWallet } from "./wallet";

export interface QuarterState { quarter: string; label: string; entry: QuarterEntry | null; activated: boolean; canActivate: boolean; endsOn: string }
export interface RotatingCard { cardId: string; name: string; last4: string | null; issuerName: string; ruleKey: string; multiplier: number; capCents: number | null; activateUrl: string | null; current: QuarterState; next: QuarterState }

/** Every active card with quarterly rotating categories, with this and next quarter's categories and activation state. */
export async function rotatingStatus(userId: string, on = today()): Promise<RotatingCard[]> {
  const [wallet, calendars] = await Promise.all([getWallet(userId), rotatingCalendars()]);
  const out: RotatingCard[] = [];
  for (const w of wallet.filter((x) => x.uc.isActive)) {
    const rule = w.card.rules.find((r) => r.kind === "rotating");
    if (!rule) continue;
    const cal = (w.uc.catalogCardId && calendars[w.uc.catalogCardId]) || {};
    const state = (q: string, isNext: boolean): QuarterState => {
      const entry = cal[q] ?? null;
      return { quarter: q, label: quarterLabel(q), entry, activated: isActivated(w.uc.activations, rule.key, q), canActivate: !isNext || !!(entry?.activateFrom && entry.activateFrom <= on), endsOn: quarterEnd(q) };
    };
    const cq = quarterOf(on);
    out.push({ cardId: w.uc.id, name: w.displayName, last4: w.uc.last4, issuerName: w.card.issuerName, ruleKey: rule.key, multiplier: rule.multiplier, capCents: rule.capAmountCents ?? null, activateUrl: activateUrlFor(w.uc.catalogCardId), current: state(cq, false), next: state(nextQuarter(cq), true) });
  }
  return out;
}
