import { BenefitTrackerSection } from "@/components/benefit-tracker";
import { benefitTracker } from "@/services/benefit-tracker";
import { RotatingPanel } from "@/components/rotating-panel";
import { rotatingStatus } from "@/services/rotating-status";
import { Gift } from "lucide-react";
import Link from "next/link";
import { Submit } from "@/components/client";
import { Back, Badge, Empty, Field, Notice, PageHeader, Panel, Progress, Stat, VerifyBadge } from "@/components/ui";
import { today } from "@/domain/dates";
import { dateShort, inDays, money, money0 } from "@/lib/format";
import { requireUser } from "@/lib/session";
import { benefitsOverview, listTrackers, renewals, usageHistory } from "@/services/benefits";
import { getWallet } from "@/services/wallet";
import { addExtraBenefitAction, benefitStateAction, createTrackerAction, deleteTrackerAction, deleteUsageAction, logUsageAction, removeExtraBenefitAction, updateTrackerAction } from "../actions";

export const metadata = { title: "Benefits" };

export default async function BenefitsPage({ searchParams }: { searchParams: Promise<{ hidden?: string }> }) {
  const user = await requireUser();
  const rotating = await rotatingStatus(user.id);
  const showHidden = (await searchParams).hidden === "1";
  const on = today();
  const [all, trackers, wallet, history, fees, tracker] = await Promise.all([benefitsOverview(user.id, on), listTrackers(user.id, on), getWallet(user.id), usageHistory(user.id, { limit: 40 }), renewals(user.id, on), benefitTracker(user.id, on)]);
  if (!wallet.length) return (<><PageHeader icon={<Gift />} title="Benefits" /><Empty art="benefits" title="Add a card first" action={<Link href="/wallet/add" className="btn btn-primary">Add a card</Link>}>Credits, bonuses, and renewal dates are tracked per card.</Empty></>);

  const views = all.filter((b) => showHidden || !b.hidden);
  const hiddenCount = all.filter((b) => b.hidden).length;
  const trackable = views.filter((b) => b.status.trackable && b.status.available);
  const remaining = trackable.reduce((s, b) => s + (b.status.remainingCents ?? 0), 0);
  const soon = trackable.filter((b) => (b.status.remainingCents ?? 0) > 0 && b.status.daysLeft != null && b.status.daysLeft <= 14);
  const blocked = views.filter((b) => b.status.blocker && !b.status.blocker.startsWith("Fully used") && b.item.uc.isActive).length;
  const yearStart = `${on.slice(0, 4)}-01-01`;
  const usedYtd = history.filter((h) => h.usedOn >= yearStart).reduce((s, h) => s + h.amountCents, 0);
  const back = `/benefits${showHidden ? "?hidden=1" : ""}`;
  const upcomingFees = fees.filter((f) => (f.item.card.annualFeeCents ?? 0) > 0);

  return (
    <>
      <PageHeader icon={<Gift />} title="Benefits" sub="Statement credits, bonuses, and renewal dates. A credit is shown as available only when the terms on file support it." />
      <div className="mb-6"><RotatingPanel cards={rotating} back="/benefits" /></div>
      <BenefitTrackerSection t={tracker} />
      <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Available now" value={money0(remaining)} tone={remaining ? "good" : undefined} sub="unused credits this period" />
        <Stat label="Resetting within 14 days" value={soon.length} tone={soon.length ? "warn" : undefined} sub={soon.length ? `${money0(soon.reduce((s, b) => s + (b.status.remainingCents ?? 0), 0))} would be lost` : "nothing urgent"} />
        <Stat label="Recorded this year" value={money0(usedYtd)} sub="benefit usage you logged" />
        <Stat label="Need your input" value={blocked} sub="enrollment, open date, or review" />
      </div>

      <div className="space-y-6">
        {wallet.map((w) => {
          const mine = views.filter((b) => b.item.uc.id === w.uc.id);
          return (
            <Panel key={w.uc.id} id={`card-${w.uc.id}`} className="scroll-mt-20" title={<Link href={`/wallet/${w.uc.id}`} className="hover:underline">{w.displayName}</Link>} sub={`${w.card.issuerName}${w.uc.openedOn ? ` · opened ${dateShort(w.uc.openedOn)}` : " · open date not set"}${w.uc.isActive ? "" : " · inactive"}`} actions={!w.isCustom && <VerifyBadge verification={w.card.verification} lastReviewed={w.card.lastReviewed} />}>
              {mine.length === 0 && <p className="mb-3 text-sm text-muted">No benefits on file for this card.</p>}
              <ul className="divide-y divide-line">
                {mine.map(({ benefit: b, status: s, enrolled, hidden, reminderDays, isUserAdded }) => (
                  <li key={b.key} className="py-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2"><span className="font-medium">{b.name}</span>{isUserAdded && <Badge>Added by you</Badge>}{hidden && <Badge>Hidden</Badge>}{b.verification !== w.card.verification && !isUserAdded && <VerifyBadge verification={b.verification} />}</div>
                        <div className="text-[13px] text-muted">{[b.isOneTime ? "One time" : b.periodUnit ? `${b.amountCents ? money0(b.amountCents) + " " : ""}every ${b.periodCount > 1 ? b.periodCount + " " : ""}${b.periodUnit === "half" ? "6 months" : b.periodUnit}${b.periodCount > 1 ? "s" : ""} · ${b.anchor === "anniversary" ? "resets on card anniversary" : "resets on the calendar"}` : "No renewal period on file", s.period ? `current period: ${s.period.label}` : null].filter(Boolean).join(" · ")}</div>
                        {(b.terms || b.eligibility || b.description) && <div className="mt-0.5 text-[13px] text-muted">{[b.eligibility, b.terms ?? b.description].filter(Boolean).join(" ")}</div>}
                        {s.blocker && <div className={`mt-1 text-[13px] ${s.blocker.startsWith("Fully used") ? "text-muted" : "text-warn"}`}>{s.blocker}{s.blocker.includes("open date") && <> <Link className="underline" href={`/wallet/${w.uc.id}`}>Add open date</Link></>}</div>}
                      </div>
                      {s.trackable && s.amountCents != null && (
                        <div className="w-full sm:w-56">
                          <div className="flex items-baseline justify-between text-sm"><span className="num font-semibold">{s.remainingCents != null ? money0(s.remainingCents) : "—"} <span className="font-normal text-muted">left</span></span><span className="num text-[13px] text-muted">{money0(s.usedCents)} of {money0(s.amountCents)} used</span></div>
                          <div className="my-1"><Progress pct={(s.usedCents / s.amountCents) * 100} tone={s.available ? "good" : "warn"} label={`${b.name} used`} /></div>
                          <div className="text-[12.5px] text-muted">{s.daysLeft != null ? `Resets ${inDays(s.daysLeft)}` : b.isOneTime ? "Does not renew" : "Reset date unknown"}</div>
                        </div>
                      )}
                    </div>
                    <details className="mt-2">
                      <summary className="link cursor-pointer text-[13px]">{s.trackable ? "Record usage, reminders, and options" : "Options"}</summary>
                      <div className="mt-2 flex flex-wrap items-end gap-x-6 gap-y-3 rounded-lg bg-surface-2 p-3">
                        {s.trackable && (
                          <form action={logUsageAction} className="flex flex-wrap items-end gap-2">
                            <input type="hidden" name="userCardId" value={w.uc.id} /><input type="hidden" name="benefitKey" value={b.key} /><Back href={back} />
                            <label className="block"><span className="label">Amount used ($)</span><input name="amount" className="input w-28" inputMode="decimal" required defaultValue={s.remainingCents ? (s.remainingCents / 100).toString() : ""} /></label>
                            <label className="block"><span className="label">Date</span><input type="date" name="usedOn" className="input" defaultValue={on} max={on} required /></label>
                            <label className="block"><span className="label">Note</span><input name="note" className="input w-40" maxLength={300} /></label>
                            <Submit className="btn btn-primary btn-sm">Record</Submit>
                          </form>
                        )}
                        {b.requiresEnrollment && <form action={benefitStateAction}><input type="hidden" name="userCardId" value={w.uc.id} /><input type="hidden" name="benefitKey" value={b.key} /><input type="hidden" name="enrolled" value={String(!enrolled)} /><Back href={back} /><Submit className="btn btn-secondary btn-sm">{enrolled ? "Mark not enrolled" : "I have enrolled with the issuer"}</Submit></form>}
                        {s.trackable && <form action={benefitStateAction} className="flex items-end gap-2"><input type="hidden" name="userCardId" value={w.uc.id} /><input type="hidden" name="benefitKey" value={b.key} /><Back href={back} /><label className="block"><span className="label">Remind me (days before reset)</span><input name="reminderDays" className="input w-28" inputMode="numeric" defaultValue={reminderDays ?? ""} placeholder="Default" /></label><Submit className="btn btn-secondary btn-sm">Save</Submit></form>}
                        <form action={benefitStateAction}><input type="hidden" name="userCardId" value={w.uc.id} /><input type="hidden" name="benefitKey" value={b.key} /><input type="hidden" name="hidden" value={String(!hidden)} /><Back href={back} /><Submit className="btn btn-ghost btn-sm">{hidden ? "Unhide" : "Hide (I do not use this)"}</Submit></form>
                        {isUserAdded && <form action={removeExtraBenefitAction}><input type="hidden" name="userCardId" value={w.uc.id} /><input type="hidden" name="benefitKey" value={b.key} /><Back href={back} /><Submit className="btn btn-danger btn-sm" confirm="Remove this benefit?">Remove</Submit></form>}
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
              <details className="mt-2">
                <summary className="link cursor-pointer text-sm">Add a benefit to this card</summary>
                <form action={addExtraBenefitAction} className="mt-3 grid gap-3 sm:grid-cols-4">
                  <input type="hidden" name="userCardId" value={w.uc.id} /><Back href={back} />
                  <Field label="Name"><input name="name" className="input" required maxLength={80} /></Field>
                  <Field label="Value per period ($)"><input name="amount" className="input" inputMode="decimal" required /></Field>
                  <Field label="Renews"><select name="period" className="input" defaultValue="year"><option value="month">Monthly</option><option value="quarter">Quarterly</option><option value="half">Every 6 months</option><option value="year">Yearly</option><option value="once">One time</option></select></Field>
                  <Field label="Resets on"><select name="anchor" className="input"><option value="calendar">Calendar</option><option value="anniversary">Card anniversary</option></select></Field>
                  <div className="sm:col-span-4"><Submit className="btn btn-secondary btn-sm">Add benefit</Submit></div>
                </form>
              </details>
            </Panel>
          );
        })}
        {hiddenCount > 0 && <p className="text-sm"><Link className="link" href={showHidden ? "/benefits" : "/benefits?hidden=1"}>{showHidden ? "Hide hidden benefits" : `Show ${hiddenCount} hidden benefit${hiddenCount === 1 ? "" : "s"}`}</Link></p>}

        <Panel id="trackers" title="Welcome bonuses and spending thresholds" sub="Progress counts transactions on file inside the window, plus any spend you add manually.">
          {trackers.length === 0 ? <p className="mb-4 text-sm text-muted">Nothing tracked yet. Add a welcome bonus or a spend-based perk to see your pace and deadline.</p> : (
            <ul className="mb-4 divide-y divide-line">
              {trackers.map((t) => (
                <li key={t.tracker.id} className="py-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div><span className="font-medium">{t.tracker.title}</span> <Badge tone={t.state === "earned" ? "good" : t.state === "missed" ? "danger" : t.state === "at_risk" ? "warn" : "neutral"}>{t.state === "earned" ? "Earned" : t.state === "missed" ? "Missed" : t.state === "at_risk" ? "Deadline close" : "In progress"}</Badge></div>
                    <span className="num text-sm">{money0(t.spentCents)} / {money0(t.tracker.spendRequiredCents)}</span>
                  </div>
                  <div className="my-1.5"><Progress pct={t.pct} tone={t.state === "missed" ? "danger" : t.state === "at_risk" ? "warn" : "good"} label={`${t.tracker.title} progress`} /></div>
                  <div className="text-[13px] text-muted">{t.cardName} · reward {t.tracker.rewardUnit === "cash" ? money0(t.tracker.rewardAmount * 100) : `${t.tracker.rewardAmount.toLocaleString("en-US")} ${t.tracker.rewardUnit}`} · {dateShort(t.tracker.startOn)} – {dateShort(t.tracker.deadline)}{t.state === "in_progress" || t.state === "at_risk" ? ` · ${money0(t.remainingCents)} to go in ${t.daysLeft} days (${money0(t.pacePerDayCents)}/day)` : ""} · {money0(t.syncedSpendCents)} from transactions, {money0(t.tracker.manualSpentCents)} added manually</div>
                  <div className="mt-2 flex flex-wrap items-end gap-2">
                    <form action={updateTrackerAction} className="flex items-end gap-2"><input type="hidden" name="id" value={t.tracker.id} /><label className="block"><span className="label">Manual spend ($)</span><input name="manualSpent" className="input w-28" inputMode="decimal" defaultValue={(t.tracker.manualSpentCents / 100).toString()} /></label><Submit className="btn btn-secondary btn-sm">Update</Submit></form>
                    {t.tracker.status !== "earned" && <form action={updateTrackerAction}><input type="hidden" name="id" value={t.tracker.id} /><input type="hidden" name="status" value="earned" /><Submit className="btn btn-ghost btn-sm">Mark earned</Submit></form>}
                    <form action={deleteTrackerAction}><input type="hidden" name="id" value={t.tracker.id} /><Submit className="btn btn-ghost btn-sm" confirm="Delete this tracker?">Delete</Submit></form>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <details open={trackers.length === 0}>
            <summary className="link cursor-pointer text-sm">Track a bonus or threshold</summary>
            <form action={createTrackerAction} className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Card"><select name="userCardId" className="input">{wallet.map((w) => <option key={w.uc.id} value={w.uc.id}>{w.displayName}</option>)}</select></Field>
              <Field label="Type"><select name="kind" className="input"><option value="welcome_bonus">Welcome bonus</option><option value="spend_threshold">Spending threshold perk</option></select></Field>
              <Field label="Title" className="lg:col-span-2"><input name="title" className="input" required maxLength={120} placeholder="e.g. 60,000 points after $4,000" /></Field>
              <Field label="Reward amount"><input name="rewardAmount" className="input" inputMode="numeric" required /></Field>
              <Field label="Reward unit"><select name="rewardUnit" className="input"><option value="points">Points</option><option value="miles">Miles</option><option value="cash">Dollars</option></select></Field>
              <Field label="Required spend ($)"><input name="spendRequired" className="input" inputMode="decimal" required /></Field>
              <Field label="Spent so far, not on file ($)"><input name="manualSpent" className="input" inputMode="decimal" defaultValue="0" /></Field>
              <Field label="Window starts"><input type="date" name="startOn" className="input" required defaultValue={on} /></Field>
              <Field label="Deadline"><input type="date" name="deadline" className="input" required /></Field>
              <div className="self-end"><Submit className="btn btn-primary">Create tracker</Submit></div>
            </form>
          </details>
        </Panel>

        <div className="grid gap-6 lg:grid-cols-2">
          <Panel title="Annual fee renewals" sub="From your bank's annual fee charges, the dates you entered, or each card's open date.">
            {upcomingFees.length === 0 ? <p className="text-sm text-muted">No cards with an annual fee.</p> : (
              <ul className="divide-y divide-line text-sm">
                {upcomingFees.map((f) => <li key={f.item.uc.id} className="flex items-center justify-between gap-3 py-2"><span className="min-w-0 truncate">{f.item.displayName}</span><span className="text-right">{f.date ? <>{dateShort(f.date)} <span className="text-muted">({inDays(f.daysLeft)})</span></> : <Link className="link" href={`/wallet/${f.item.uc.id}`}>Add renewal date</Link>} · <span className="num font-medium">{money0(f.item.card.annualFeeCents)}</span></span></li>)}
              </ul>
            )}
          </Panel>
          <Panel title="Usage history" sub="Most recent 40 entries.">
            {history.length === 0 ? <p className="text-sm text-muted">Nothing recorded yet.</p> : (
              <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>Date</th><th>Benefit</th><th className="text-right">Amount</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>
                {history.map((h) => <tr key={h.id}><td className="whitespace-nowrap">{dateShort(h.usedOn)}</td><td>{h.benefitName}<div className="text-[12.5px] text-muted">{wallet.find((w) => w.uc.id === h.userCardId)?.displayName}{h.note ? ` · ${h.note}` : ""}</div></td><td className="num text-right">{money(h.amountCents)}</td><td className="text-right"><form action={deleteUsageAction}><input type="hidden" name="id" value={h.id} /><Back href={back} /><Submit className="link text-[13px]" pendingText="…">Remove</Submit></form></td></tr>)}
              </tbody></table></div>
            )}
          </Panel>
        </div>
        <Notice tone="info">Stackwell records what you tell it. It cannot see whether an issuer actually posted a credit; check your statement.</Notice>
      </div>
    </>
  );
}
