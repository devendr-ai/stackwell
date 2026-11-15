import Link from "next/link";
import { parseQuery, RecommendForm, RecommendationView, runRecommendation, type RecQuery } from "@/components/recommendation";
import { MERCHANTS } from "@/domain/merchants";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Quick check" };

/** Compact recommendation view for a small popup window opened from the bookmarklet. */
export default async function QuickPage({ searchParams }: { searchParams: Promise<RecQuery> }) {
  const user = await requireUser();
  const q = await searchParams;
  const parsed = parseQuery(q);
  const data = parsed.hasQuery ? await runRecommendation(user.id, parsed) : null;
  return (
    <main id="main" className="mx-auto max-w-md space-y-4 p-4">
      <div className="flex items-center justify-between"><span className="text-sm font-semibold tracking-wide text-accent">STACKWELL · QUICK CHECK</span><Link href="/dashboard" className="link text-[13px]" target="_blank">Open app</Link></div>
      {q.host && !parsed.merchant && <p className="rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm text-muted">We do not have <strong>{parsed.merchantText}</strong> in the merchant directory yet. Pick a category below.</p>}
      <div className="rounded-xl border border-line bg-surface p-4"><RecommendForm parsed={parsed} action="/quick" compact /><datalist id="merchants">{MERCHANTS.map((m) => <option key={m.id} value={m.name} />)}</datalist></div>
      {data && <RecommendationView result={data.result} parsed={parsed} wallet={data.wallet} compact />}
    </main>
  );
}
