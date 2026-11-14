import { categoryLabel } from "@/domain/categories";
import { merchantById } from "@/domain/merchants";
import type { EarningRule } from "@/domain/types";
import { money0 } from "./format";

export const rate = (x: number, programKind: string) => (programKind === "cash" ? `${x}%` : `${x}x`);

/** Plain-language description of what a rule earns on. */
export function ruleTarget(r: EarningRule): string {
  if (r.kind === "base") return "All other purchases";
  if (r.kind === "choice") return `One category you choose${r.selectCount > 1 ? ` (${r.selectCount})` : ""}`;
  if (r.kind === "top_category") return "Your top eligible category each cycle";
  if (r.kind === "rotating") return r.categories.length && r.cycle ? `Rotating (${r.cycle}): ${r.categories.map(categoryLabel).join(", ")}` : "Rotating quarterly categories";
  const parts = [...r.merchants.map((m) => merchantById(m)?.name ?? m), ...r.categories.map(categoryLabel)];
  return (parts.join(", ") || "Selected purchases") + (r.channel === "issuer_portal" ? " — via issuer travel portal" : "");
}

export function ruleCap(r: EarningRule): string | null {
  return r.capAmountCents != null ? `up to ${money0(r.capAmountCents)} per ${r.capPeriod ?? "period"}${r.capGroup ? " (shared cap)" : ""}, then base rate` : null;
}
