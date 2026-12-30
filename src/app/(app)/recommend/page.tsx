import { ArrowLeft, Search, Sparkles } from "lucide-react";
import Link from "next/link";
import { CopyLink } from "@/components/client";
import { CardArt } from "@/components/card-art";
import { Kbd, SearchTrigger } from "@/components/command-bar";
import { Nearby } from "@/components/nearby";
import { parseQuery, RecommendForm, RecommendationView, runRecommendation, type RecQuery } from "@/components/recommendation";
import { Empty, PageHeader, Panel } from "@/components/ui";
import { CategoryIcon } from "@/components/visuals";
import { categoryLabel } from "@/domain/categories";
import { MERCHANTS } from "@/domain/merchants";
import { today } from "@/domain/dates";
import { recommend } from "@/domain/engine";
import { pct } from "@/lib/format";
import { requireUser } from "@/lib/session";
import { engineInputs } from "@/services/wallet";
import { improveGuess } from "@/services/quick";

export const metadata = { title: "Best card" };

const LIST = ["dining", "groceries", "gas", "travel", "flights", "hotels", "online_shopping", "streaming", "drugstores", "transit", "rideshare", "entertainment", "wholesale_clubs", "superstores", "home_improvement", "utilities", "other"];

export default async function RecommendPage({ searchParams }: { searchParams: Promise<RecQuery & { view?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const parsed = await improveGuess(user.id, parseQuery(sp));
  const data = parsed.hasQuery ? await runRecommendation(user.id, parsed) : null;
  const view = sp.view === "location" ? "location" : "category";
  const base = process.env.APP_URL || "http://localhost:3000";
  const bookmarklet = `javascript:(()=>{window.open('${base}/quick?host='+encodeURIComponent(location.hostname),'stackwell','width=440,height=680')})()`;

  if (data) {
    return (
      <>
        <div className="mb-4 flex items-center gap-2">
          <Link href={`/recommend${view === "location" ? "?view=location" : ""}`} className="btn btn-secondary btn-sm"><ArrowLeft className="h-4 w-4" /> All categories</Link>
          <span className="ml-auto"><CopyLink label="Copy link" /></span>
        </div>
        <RecommendationView result={data.result} parsed={parsed} wallet={data.wallet} />
        <details className="card mt-4 p-4"><summary className="cursor-pointer text-sm font-medium">Change amount, category, or portal</summary><div className="mt-3"><RecommendForm parsed={parsed} action="/recommend" /></div><datalist id="merchants">{MERCHANTS.map((m) => <option key={m.id} value={m.name} />)}</datalist></details>
      </>
    );
  }

  const { wallet, cards, offers, preference } = await engineInputs(user.id, today());
  const byId = new Map(wallet.map((w) => [w.uc.id, w]));
  const rows = LIST.map((category) => ({ category, best: recommend(cards, { amountCents: 10000, category, date: today() }, offers, preference).best }));

  return (
    <>
      <PageHeader icon={<Sparkles />} title="Best card" sub="The card in your wallet that earns the most, by category or by the stores around you." />
      <nav aria-label="Best card views" className="mx-auto mb-4 flex w-fit gap-1 rounded-full border border-line bg-surface p-1 text-sm font-semibold">
        {(["category", "location"] as const).map((v) => <Link key={v} href={v === "location" ? "/recommend?view=location" : "/recommend"} aria-current={view === v ? "page" : undefined} className={`rounded-full px-5 py-2 ${view === v ? "text-white [background:linear-gradient(135deg,#f0683f,#c8401c)]" : "text-muted hover:text-ink"}`}>{v === "category" ? "Category" : "Location"}</Link>)}
      </nav>
      <SearchTrigger className="mb-5 flex w-full items-center gap-2.5 rounded-2xl border border-line bg-surface px-4 py-3 text-left text-muted shadow-sm hover:border-accent/50 hover:text-ink"><Search className="h-4 w-4" aria-hidden /><span className="flex-1">Search a store or category</span><Kbd /></SearchTrigger>

      {wallet.length === 0 ? <Empty art="search" title="Add a card first" action={<Link href="/accounts/add" className="btn btn-primary">Add account</Link>}>Best-card answers come from the cards in your wallet.</Empty>
        : view === "location" ? <Nearby /> : (
          <ul className="grid gap-3 sm:grid-cols-2">{rows.map(({ category, best }) => {
            const w = best ? byId.get(best.cardId) : undefined;
            return (
              <li key={category}>
                <Link href={`/recommend?category=${category}`} className="card card-hover flex items-center gap-3 p-4">
                  <CategoryIcon id={category} />
                  <div className="min-w-0 flex-1">
                    <div className="display truncate text-[17px] font-bold">{categoryLabel(category).split(" (")[0]}</div>
                    {best ? <div className="mt-1 flex items-center gap-2"><span className="num rounded-full bg-good-soft px-2 py-0.5 text-[13px] font-semibold text-good">{pct(best.effectiveRatePct)}</span><span className="truncate text-[12.5px] text-muted">{best.cardName}</span></div> : <div className="text-[13px] text-muted">No active card</div>}
                  </div>
                  {w && <div className="w-[88px] shrink-0"><CardArt id={w.uc.catalogCardId} name={w.card.name} issuer={w.card.issuerName} network={w.card.network} last4={w.uc.last4} size="fluid" /></div>}
                </Link>
              </li>);
          })}</ul>
        )}

      <Panel title="Check while you shop" sub="A quick-check window you can open from any shopping site." className="mt-8 hidden lg:block">
        <ol className="list-decimal space-y-1.5 pl-5 text-sm">
          <li>Create a new bookmark in your browser and name it “Best card”.</li>
          <li>Paste the code below as the bookmark&apos;s address.</li>
          <li>On a shopping site, click the bookmark. A small Stackwell window opens with the answer for that site.</li>
        </ol>
        <label className="label mt-3" htmlFor="bm">Bookmark address</label>
        <textarea id="bm" readOnly rows={2} className="input font-mono text-[12px]" defaultValue={bookmarklet} />
        <p className="hint">Privacy: the bookmark sends only the site&apos;s hostname (for example <code>delta.com</code>), never the page address, page contents, or anything you typed. You can also open <Link className="link" href="/quick">the quick-check page</Link> directly.</p>
      </Panel>
    </>
  );
}
