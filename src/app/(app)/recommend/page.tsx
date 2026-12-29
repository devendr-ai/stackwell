import { Sparkles } from "lucide-react";
import Link from "next/link";
import { CopyLink } from "@/components/client";
import { parseQuery, RecommendForm, RecommendationView, runRecommendation, type RecQuery } from "@/components/recommendation";
import { Empty, PageHeader, Panel } from "@/components/ui";
import { CategoryIcon, MerchantAvatar } from "@/components/visuals";
import { categoryLabel } from "@/domain/categories";
import { MERCHANTS } from "@/domain/merchants";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Best card" };
const POPULAR = ["amazon", "whole_foods", "costco", "starbucks", "uber", "delta", "marriott", "netflix", "shell", "target", "cvs", "home_depot"];

export default async function RecommendPage({ searchParams }: { searchParams: Promise<RecQuery> }) {
  const user = await requireUser();
  const parsed = parseQuery(await searchParams);
  const data = parsed.hasQuery ? await runRecommendation(user.id, parsed) : null;
  const base = process.env.APP_URL || "http://localhost:3000";
  const bookmarklet = `javascript:(()=>{window.open('${base}/quick?host='+encodeURIComponent(location.hostname),'stackwell','width=440,height=680')})()`;

  return (
    <>
      <PageHeader icon={<Sparkles />} title="Best card" sub="See which card in your wallet earns the most for a purchase, and exactly why." actions={parsed.hasQuery ? <CopyLink label="Copy link to this check" /> : undefined} />
      <Panel className="mb-6">
        <RecommendForm parsed={parsed} action="/recommend" />
        <datalist id="merchants">{MERCHANTS.map((m) => <option key={m.id} value={m.name} />)}</datalist>
      </Panel>

      {data ? <RecommendationView result={data.result} parsed={parsed} wallet={data.wallet} /> : (
        <>
          <Empty art="search" title="Pick a merchant or a category">Enter where you are shopping, or choose a spending category. Amount defaults to $100.</Empty>
          <div className="mt-6"><h2 className="mb-2 text-sm font-medium text-muted">Common merchants</h2>
            <ul className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">{POPULAR.map((id) => { const m = MERCHANTS.find((x) => x.id === id)!; return <li key={id}><Link className="card flex items-center gap-3 p-3 transition-transform hover:-translate-y-0.5" href={`/recommend?merchant=${encodeURIComponent(m.name)}`}><MerchantAvatar name={m.name} /><span className="min-w-0"><span className="block truncate font-semibold">{m.name}</span><span className="block truncate text-[12.5px] text-muted">{categoryLabel(m.category)}</span></span></Link></li>; })}</ul>
          </div>
          <div className="mt-6"><h2 className="mb-2 text-sm font-medium text-muted">Or by category</h2>
            <ul className="flex flex-wrap gap-2">{["dining", "groceries", "gas", "flights", "hotels", "online_shopping", "streaming", "drugstores", "transit", "other"].map((c) => <li key={c}><Link className="inline-flex items-center gap-2 rounded-full border border-line bg-surface py-1 pl-1 pr-3 text-sm font-medium hover:bg-surface-2" href={`/recommend?category=${c}`}><CategoryIcon id={c} size="sm" />{categoryLabel(c).split(" (")[0]}</Link></li>)}</ul>
          </div>
        </>
      )}

      <Panel title="Check while you shop" sub="A quick-check window you can open from any shopping site." className="mt-8">
        <ol className="list-decimal space-y-1.5 pl-5 text-sm">
          <li>Create a new bookmark in your browser and name it “Best card”.</li>
          <li>Paste the code below as the bookmark&apos;s address.</li>
          <li>On a shopping site, click the bookmark. A small Stackwell window opens with the answer for that site.</li>
        </ol>
        <label className="label mt-3" htmlFor="bm">Bookmark address</label>
        <textarea id="bm" readOnly rows={2} className="input font-mono text-[12px]" defaultValue={bookmarklet} />
        <p className="hint">Privacy: the bookmark sends only the site&apos;s hostname (for example <code>delta.com</code>), never the page address, page contents, or anything you typed. You can also open <Link className="link" href="/quick">the quick-check page</Link> directly. A full browser extension is a planned follow-on; see the project docs.</p>
      </Panel>
    </>
  );
}
