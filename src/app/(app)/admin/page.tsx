import Link from "next/link";
import { Submit } from "@/components/client";
import { Badge, Empty, Notice, PageHeader, Panel, VerifyBadge } from "@/components/ui";
import { listChangeRequests, listSources, loadCards } from "@/catalog/service";
import { addDays, today } from "@/domain/dates";
import { dateShort, dateTime, money0 } from "@/lib/format";
import { requireAdmin } from "@/lib/session";
import { importAction, reviewAction } from "../actions";

export const metadata = { title: "Catalog admin" };
const LICENSE_TONE = { owned: "good", permitted: "good", unlicensed: "danger", unknown: "warn" } as const;

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireAdmin();
  const q = ((await searchParams).q ?? "").toLowerCase();
  const [sources, pending, recent, cards] = await Promise.all([listSources(), listChangeRequests("pending"), listChangeRequests("approved", 5), loadCards()]);
  const shown = cards.filter((c) => !q || `${c.issuerName} ${c.name}`.toLowerCase().includes(q));
  const cutoff = addDays(today(), -180);
  const stale = cards.filter((c) => !c.lastReviewed || c.lastReviewed < cutoff).length;

  return (
    <>
      <PageHeader title="Catalog admin" sub="Review sources, approve changes, and publish corrections. Nothing reaches users until it is approved here." actions={<Link href="/admin/jobs" className="btn btn-secondary">Background jobs</Link>} />

      <Panel title="Sources" className="mb-6">
        <ul className="divide-y divide-line">
          {sources.map((s) => (
            <li key={s.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2"><span className="font-semibold">{s.name}</span><Badge tone={LICENSE_TONE[s.licenseStatus]}>License: {s.licenseStatus}</Badge>{s.availability.enabled ? <Badge tone="good">Enabled</Badge> : <Badge>Disabled</Badge>}</div>
                <div className="text-[13px] text-muted">{s.license}{s.url && <> · <a className="link" href={s.url} target="_blank" rel="noreferrer noopener">{s.url}</a></>}</div>
                {s.notes && <p className="mt-1 text-[13px] text-muted">{s.notes}</p>}
                <p className="mt-1 text-[13px]">{s.availability.reason}</p>
                {s.lastImportAt && <p className="text-[13px] text-muted">Last import {dateTime(s.lastImportAt)}</p>}
              </div>
              <form action={importAction}><input type="hidden" name="sourceId" value={s.id} /><Submit className="btn btn-secondary btn-sm" pendingText="Importing…">Fetch and queue changes</Submit></form>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel title={`Review queue (${pending.length})`} sub="Imports and user reports waiting for an editor." className="mb-6">
        {pending.length === 0 ? <Empty art="search" title="Nothing to review">Imports that differ from the published catalog, and corrections reported by users, appear here.</Empty> : (
          <ul className="space-y-3">
            {pending.map((cr) => (
              <li key={cr.id} className="rounded-lg border border-line p-3">
                <div className="flex flex-wrap items-center gap-2"><Badge tone={cr.kind === "import" ? "info" : "warn"}>{cr.kind === "import" ? "Import" : "User report"}</Badge><Link href={`/admin/cards/${cr.cardId}`} className="font-medium hover:underline">{cr.cardId}</Link><span className="text-[13px] text-muted">from {cr.sourceId} · {dateTime(cr.createdAt)}</span></div>
                {cr.note && <p className="mt-2 rounded bg-surface-2 p-2 text-sm">“{cr.note}”</p>}
                {cr.changes.length > 0 && <ul className="mt-2 list-disc pl-5 text-sm">{cr.changes.slice(0, 12).map((c, i) => <li key={i}>{c}</li>)}{cr.changes.length > 12 && <li className="text-muted">and {cr.changes.length - 12} more</li>}</ul>}
                {cr.conflicts.length > 0 && <div className="mt-2"><Notice tone="warn" title="Check before approving"><ul className="list-disc pl-5">{cr.conflicts.map((c, i) => <li key={i}>{c}</li>)}</ul></Notice></div>}
                <form action={reviewAction} className="mt-3 flex flex-wrap items-end gap-2">
                  <input type="hidden" name="id" value={cr.id} />
                  <label className="block min-w-0 flex-1"><span className="label">Review note</span><input name="note" className="input" maxLength={500} /></label>
                  <button name="decision" value="approve" className="btn btn-primary btn-sm">{cr.proposed ? "Approve and publish" : "Mark resolved"}</button>
                  <button name="decision" value="reject" className="btn btn-secondary btn-sm">Reject</button>
                  {!cr.proposed && <Link href={`/admin/cards/${cr.cardId}`} className="btn btn-secondary btn-sm">Edit card</Link>}
                </form>
              </li>
            ))}
          </ul>
        )}
        {recent.length > 0 && <p className="mt-3 text-[13px] text-muted">Recently approved: {recent.map((r) => r.cardId).join(", ")}</p>}
      </Panel>

      <Panel title={`Published cards (${cards.length})`} sub={`${stale} not reviewed in the last 180 days`}>
        <form className="mb-3 flex gap-2" role="search"><label className="sr-only" htmlFor="q">Filter</label><input id="q" name="q" defaultValue={q} className="input max-w-xs" placeholder="Filter cards" /><button className="btn btn-secondary">Filter</button></form>
        <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>Card</th><th>Fee</th><th>Status</th><th>Source</th><th>Version</th><th>Reviewed</th><th><span className="sr-only">Edit</span></th></tr></thead><tbody>
          {shown.map((c) => <tr key={c.id}><td><span className="font-medium">{c.name}</span><div className="text-[12.5px] text-muted">{c.issuerName}</div></td><td className="num">{c.annualFeeCents == null ? "?" : money0(c.annualFeeCents)}</td><td><VerifyBadge verification={c.verification} /></td><td className="text-[13px] text-muted">{c.sourceId}</td><td className="num">v{c.version}</td><td className="whitespace-nowrap">{c.lastReviewed ? dateShort(c.lastReviewed) : <span className="text-warn">Never</span>}</td><td><Link href={`/admin/cards/${c.id}`} className="link">Edit</Link></td></tr>)}
        </tbody></table></div>
      </Panel>
    </>
  );
}
