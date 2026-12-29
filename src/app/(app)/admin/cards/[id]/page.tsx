import Link from "next/link";
import { notFound } from "next/navigation";
import { Submit } from "@/components/client";
import { Field, Notice, PageHeader, Panel } from "@/components/ui";
import { cardRevisions, loadCards, loadPrograms } from "@/catalog/service";
import { today } from "@/domain/dates";
import { rate, ruleCap, ruleTarget } from "@/lib/describe";
import { dateTime } from "@/lib/format";
import { requireAdmin } from "@/lib/session";
import { editCardAction } from "../../../actions";

export const metadata = { title: "Edit card" };
const VERIFS = [["verified", "Verified against issuer terms"], ["community", "Community data"], ["unverified", "Unverified"], ["flagged", "Flagged: conflicting, do not use"], ["expired", "Expired: no longer in effect"]];
const VSelect = ({ name, value }: { name: string; value: string }) => <select name={name} aria-label="Verification status" className="input" defaultValue={value}>{VERIFS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>;

export default async function EditCard({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const [[card], programs, revisions] = await Promise.all([loadCards([id]), loadPrograms(), cardRevisions(id)]);
  if (!card) notFound();
  const kind = programs.find((p) => p.id === card.programId)?.kind ?? "other";

  return (
    <>
      <PageHeader title={`${card.issuerName} ${card.name}`} sub={`Published version ${card.version} · source ${card.sourceId}`} actions={<Link href="/admin" className="btn btn-ghost">Back to catalog</Link>} />
      <div className="mb-4"><Notice tone="info">Saving publishes a new version immediately and keeps the previous one in history. Mark a rule or benefit <strong>Flagged</strong> or <strong>Expired</strong> to stop it from being used in recommendations and benefit tracking. Only choose <strong>Verified</strong> after checking the issuer&apos;s current published terms.</Notice></div>
      <form action={editCardAction} className="space-y-6">
        <input type="hidden" name="cardId" value={card.id} />
        <Panel title="Card">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Annual fee ($)"><input name="annualFee" className="input" inputMode="decimal" defaultValue={card.annualFeeCents == null ? "" : card.annualFeeCents / 100} required /></Field>
            <Field label="Availability"><select name="status" className="input" defaultValue={card.status}><option value="active">Open to applicants</option><option value="discontinued">Discontinued</option><option value="invite_only">Invite only</option></select></Field>
            <Field label="Verification"><VSelect name="verification" value={card.verification} /></Field>
            <Field label="Last reviewed"><input type="date" name="lastReviewed" className="input" defaultValue={card.lastReviewed ?? today()} max={today()} /></Field>
            <Field label="Source URL (issuer terms page)" className="sm:col-span-2 lg:col-span-4"><input name="sourceUrl" type="url" className="input" defaultValue={card.sourceUrl ?? ""} /></Field>
          </div>
        </Panel>
        <Panel title="Earning rules">
          <ul className="divide-y divide-line">
            {card.rules.map((r) => (
              <li key={r.key} className="grid items-end gap-3 py-3 sm:grid-cols-[1fr_7rem_16rem]">
                <input type="hidden" name="ruleKey" value={r.key} />
                <div><div className="font-medium">{rate(r.multiplier, kind)} · {ruleTarget(r)}</div><div className="text-[13px] text-muted">{[ruleCap(r), r.terms].filter(Boolean).join(" · ") || r.kind}</div></div>
                <label className="block"><span className="label">Rate</span><input name={`rule:${r.key}:multiplier`} className="input" inputMode="decimal" defaultValue={r.multiplier} /></label>
                <VSelect name={`rule:${r.key}:verification`} value={r.verification} />
              </li>
            ))}
          </ul>
        </Panel>
        {card.benefits.length > 0 && (
          <Panel title="Benefits">
            <ul className="divide-y divide-line">
              {card.benefits.map((b) => (
                <li key={b.key} className="grid items-end gap-3 py-3 sm:grid-cols-[1fr_7rem_16rem]">
                  <input type="hidden" name="benefitKey" value={b.key} />
                  <div><div className="font-medium">{b.name}</div><div className="text-[13px] text-muted">{b.periodUnit ? `per ${b.periodUnit}, ${b.anchor}` : b.isOneTime ? "one time" : "no period"}{b.requiresEnrollment ? " · enrollment" : ""}</div></div>
                  <label className="block"><span className="label">Amount ($)</span><input name={`benefit:${b.key}:amount`} className="input" inputMode="decimal" defaultValue={b.amountCents != null ? b.amountCents / 100 : ""} /></label>
                  <VSelect name={`benefit:${b.key}:verification`} value={b.verification} />
                </li>
              ))}
            </ul>
          </Panel>
        )}
        <Panel title="Publish">
          <Field label="Change summary" hint="Shown in the revision history."><input name="summary" className="input" required minLength={5} maxLength={500} placeholder="e.g. Verified fee and dining rate against issuer terms" /></Field>
          <div className="mt-3"><Submit pendingText="Publishing…">Publish new version</Submit></div>
        </Panel>
      </form>
      <Panel title="Revision history" className="mt-6">
        <ul className="divide-y divide-line text-sm">{revisions.map((r) => <li key={r.version} className="flex flex-wrap justify-between gap-2 py-2"><span><span className="num font-medium">v{r.version}</span> · {r.summary}</span><span className="text-muted">{r.sourceId} · {dateTime(r.publishedAt)}</span></li>)}</ul>
      </Panel>
    </>
  );
}
