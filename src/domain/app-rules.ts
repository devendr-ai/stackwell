/**
 * Common issuer application rules, as guidance. Issuers apply them at their discretion and change them;
 * the UI words these as "likely", never as a decision.
 */
export interface HeldCard { catalogCardId: string | null; name: string; issuerName: string; openedOn: string | null; closedOn: string | null }

export const isBusiness = (name: string) => /\b(business|ink|spark)\b/i.test(name);

/** Chase "5/24": personal cards from any bank opened in the last 24 months. */
export function chase524(cards: HeldCard[], on: string): { count: number; unknown: number; over: boolean } {
  const cutoff = `${Number(on.slice(0, 4)) - 2}${on.slice(4)}`;
  const personal = cards.filter((c) => !isBusiness(c.name));
  const count = personal.filter((c) => c.openedOn && c.openedOn > cutoff).length;
  return { count, unknown: personal.filter((c) => !c.openedOn).length, over: count >= 5 };
}

export interface Eligibility { tone: "ok" | "warn" | "stop"; note: string }

export function bonusEligibility(target: { id: string; name: string; issuerName: string }, held: HeldCard[], on: string): Eligibility | null {
  const issuer = target.issuerName.toLowerCase();
  const had = held.some((h) => h.catalogCardId === target.id);
  if (issuer.includes("chase")) {
    const r = chase524(held, on);
    if (r.over) return { tone: "stop", note: `You're at ${r.count}/24: Chase usually declines new cards at 5 or more personal cards opened in 24 months.` };
    if (/sapphire/i.test(target.name) && held.some((h) => /sapphire/i.test(h.name) && !h.closedOn)) return { tone: "warn", note: "Chase may not give a Sapphire bonus while you hold another Sapphire card." };
    if (had) return { tone: "warn", note: "You have or had this card; Chase may not give the bonus again." };
    return { tone: "ok", note: `${r.count}/24${r.unknown ? ` (${r.unknown} card${r.unknown === 1 ? "" : "s"} missing an open date)` : ""}: under Chase's 5/24 limit.` };
  }
  if ((issuer.includes("american express") || issuer.includes("amex")) && had) return { tone: "stop", note: "You have or had this card. Amex usually gives a welcome bonus once per card." };
  if (issuer.startsWith("citi") && had) return { tone: "warn", note: "You have or had this card. Citi usually limits the bonus to once every 48 months." };
  if (had) return { tone: "warn", note: "You have or had this card, so the bonus may not apply." };
  return null;
}
