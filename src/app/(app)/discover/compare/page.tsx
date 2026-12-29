import { Compass } from "lucide-react";
import Link from "next/link";
import { Empty, PageHeader, Panel, VerifyBadge } from "@/components/ui";
import { loadCards, loadPrograms } from "@/catalog/service";
import { rate, ruleCap, ruleTarget } from "@/lib/describe";
import { money0 } from "@/lib/format";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Compare cards" };

export default async function ComparePage({ searchParams }: { searchParams: Promise<{ ids?: string | string[] }> }) {
  await requireUser();
  const raw = (await searchParams).ids;
  const ids = (Array.isArray(raw) ? raw : raw ? [raw] : []).slice(0, 4);
  const [all, programs] = await Promise.all([loadCards(), loadPrograms()]);
  const cards = ids.map((id) => all.find((c) => c.id === id)).filter((c) => !!c);
  const prog = new Map(programs.map((p) => [p.id, p]));

  return (
    <>
      <PageHeader icon={<Compass />} title="Compare cards" sub="Side-by-side terms from the catalog. Review status is shown for each card." actions={<Link href="/discover" className="btn btn-ghost">Back to discover</Link>} />
      <Panel className="mb-6">
        <form className="flex flex-wrap items-end gap-2">
          {[0, 1, 2, 3].map((i) => (
            <label key={i} className="block"><span className="label">Card {i + 1}</span>
              <select name="ids" className="input w-56" defaultValue={ids[i] ?? ""}><option value="">—</option>{all.map((c) => <option key={c.id} value={c.id}>{c.issuerName}: {c.name}</option>)}</select>
            </label>
          ))}
          <button className="btn btn-primary">Compare</button>
        </form>
      </Panel>
      {cards.length < 2 ? <Empty art="analytics" title="Pick at least two cards">Choose cards above to compare fees, earning rates, and credits.</Empty> : (
        <div className="overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="tbl min-w-[640px]">
            <thead><tr><th className="w-36">&nbsp;</th>{cards.map((c) => <th key={c.id} className="normal-case tracking-normal"><div className="text-sm font-semibold text-ink">{c.name}</div><div className="font-normal">{c.issuerName}</div></th>)}</tr></thead>
            <tbody>
              <tr><td className="text-muted">Data status</td>{cards.map((c) => <td key={c.id}><VerifyBadge verification={c.verification} lastReviewed={c.lastReviewed} /></td>)}</tr>
              <tr><td className="text-muted">Annual fee</td>{cards.map((c) => <td key={c.id} className="num font-medium">{c.annualFeeCents == null ? "Not confirmed" : c.annualFeeCents ? money0(c.annualFeeCents) : "None"}{c.feeWaivedFirstYear ? " (waived year one)" : ""}</td>)}</tr>
              <tr><td className="text-muted">Rewards</td>{cards.map((c) => <td key={c.id}>{prog.get(c.programId)?.name ?? c.programId}</td>)}</tr>
              <tr><td className="text-muted">Network</td>{cards.map((c) => <td key={c.id}>{c.network}</td>)}</tr>
              <tr><td className="text-muted">Foreign fee</td>{cards.map((c) => <td key={c.id}>{c.foreignTxFee == null ? "Not on file" : c.foreignTxFee ? "Yes" : "None"}</td>)}</tr>
              <tr><td className="text-muted">Earning rates</td>{cards.map((c) => <td key={c.id}><ul className="space-y-1">{c.rules.map((r) => <li key={r.key}><span className="num font-semibold text-accent">{rate(r.multiplier, prog.get(c.programId)?.kind ?? "other")}</span> {ruleTarget(r)}{ruleCap(r) ? <span className="text-muted"> ({ruleCap(r)})</span> : null}</li>)}</ul></td>)}</tr>
              <tr><td className="text-muted">Credits and perks</td>{cards.map((c) => <td key={c.id}>{c.benefits.length ? <ul className="space-y-1">{c.benefits.map((b) => <li key={b.key}>{b.amountCents ? <span className="num font-medium">{money0(b.amountCents)}{b.periodUnit ? `/${b.periodUnit === "half" ? "6 mo" : b.periodUnit}` : ""} </span> : null}{b.name}{b.requiresEnrollment ? <span className="text-muted"> (enrollment)</span> : null}</li>)}</ul> : <span className="text-muted">None on file</span>}</td>)}</tr>
              <tr><td className="text-muted">Welcome offer</td>{cards.map((c) => <td key={c.id}>{c.welcomeOffers[0]?.description ?? <span className="text-muted">Not on file</span>}</td>)}</tr>
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-4 text-[13px] text-muted">No affiliate or referral links. Confirm current terms with the issuer before applying.</p>
    </>
  );
}
