import Link from "next/link";
import { ArrowRight, BadgeDollarSign, Gauge, Plus, Receipt, Wallet } from "lucide-react";
import { WalletStack } from "@/components/wallet-stack";
import { CardArt } from "@/components/card-art";
import { Badge, Empty, Notice, PageHeader, SourceBadge, Stat } from "@/components/ui";
import { nextRenewal } from "@/domain/benefits";
import { daysBetween, today } from "@/domain/dates";
import { ago, inDays, money, money0, num, feeLabel, dateShort } from "@/lib/format";
import { requireUser } from "@/lib/session";
import { getWallet } from "@/services/wallet";

export const metadata = { title: "Wallet" };

export default async function WalletPage() {
  const user = await requireUser();
  const wallet = await getWallet(user.id);
  const on = today();
  if (!wallet.length) {
    return (<><PageHeader icon={<Wallet />} title="Wallet" /><Empty art="cards" title="Your wallet is empty" action={<><Link href="/accounts/add" className="btn btn-primary"><Plus className="h-4 w-4" /> Add account</Link><Link href="/wallet/add?tab=custom" className="btn btn-secondary">Custom card</Link></>}>Add a bank and pick your cards, or create a custom card.</Empty></>);
  }
  const active = wallet.filter((w) => w.uc.isActive);
  const withBal = active.filter((w) => w.uc.balanceCents != null);
  const balance = withBal.reduce((s, w) => s + w.uc.balanceCents!, 0);
  const limit = withBal.reduce((s, w) => s + (w.uc.creditLimitCents ?? 0), 0);
  const fees = active.reduce((s, w) => s + (w.card.annualFeeCents ?? 0), 0);
  const missing = active.length - withBal.length;
  const rewardValue = (w: (typeof wallet)[number]) => w.uc.rewardBalance == null ? null : w.program.kind === "cash" ? w.uc.rewardBalance : w.uc.rewardBalance * w.cpp;
  const rewardsTotal = active.reduce((s, w) => s + (rewardValue(w) ?? 0), 0);
  const hasRewards = active.some((w) => w.uc.rewardBalance != null);

  return (
    <>
      <PageHeader icon={<Wallet />} title="Wallet" sub={`${active.length} active card${active.length === 1 ? "" : "s"}. Every value shows where it came from.`} actions={<><Link href="/card-value" className="btn btn-secondary">Value & renewals</Link><Link href="/accounts/add" className="btn btn-primary"><Plus className="h-4 w-4" /> Add card</Link></>} />
      <section className="card mb-4 p-5 md:hidden" aria-label="Wallet overview">
        <dl className="grid grid-cols-3 gap-3">
          <div><dt className="text-[12.5px] text-muted">Balance</dt><dd className="display num text-xl font-bold">{withBal.length ? money0(balance) : "—"}</dd></div>
          <div><dt className="text-[12.5px] text-muted">Credit limit</dt><dd className="display num text-xl font-bold">{limit ? money0(limit) : "—"}</dd></div>
          <div className="text-right"><dt className="text-[12.5px] text-muted">Utilization</dt><dd className={`display num text-xl font-bold ${limit && balance / limit > 0.3 ? "text-warn" : ""}`}>{limit ? `${((balance / limit) * 100).toFixed(1)}%` : "—"}</dd></div>
        </dl>
        {hasRewards && <div className="mt-4 flex items-center justify-between border-t border-line pt-4"><span className="text-[13px] text-muted">Rewards on hand</span><span className="display num text-2xl font-bold text-good">{money0(rewardsTotal)}</span></div>}
      </section>
      <ul className="mb-6 grid grid-cols-2 gap-3 md:hidden" aria-label="Your cards">{wallet.map((w) => {
        const { uc } = w;
        const util = uc.creditLimitCents && uc.balanceCents != null ? (uc.balanceCents / uc.creditLimitCents) * 100 : null;
        const rv = rewardValue(w);
        return (
          <li key={uc.id}>
            <Link href={`/wallet/${uc.id}`} className={`card block overflow-hidden ${uc.isActive ? "" : "opacity-60"}`}>
              <CardArt id={uc.catalogCardId} name={w.card.name} issuer={w.card.issuerName} network={w.card.network} last4={uc.last4} size="fluid" />
              <dl className="grid grid-cols-2 gap-x-2 gap-y-2 p-3">
                <div><dd className="num text-[15px] font-bold text-danger">{money0(uc.balanceCents)}</dd><dt className="text-[11.5px] text-muted">Balance</dt></div>
                <div><dd className="num text-[15px] font-bold text-good">{rv == null ? "—" : money0(rv)}</dd><dt className="text-[11.5px] text-muted">Rewards</dt></div>
                <div><dd className="num text-[14px] font-semibold">{util == null ? "—" : `${util.toFixed(1)}%`}</dd><dt className="text-[11.5px] text-muted">Utilization</dt></div>
                <div><dd className="num text-[14px] font-semibold">{uc.rewardBalance == null || w.program.kind === "cash" ? "—" : num(uc.rewardBalance)}</dd><dt className="text-[11.5px] text-muted">{w.program.unitLabel === "miles" ? "Miles" : "Points"}</dt></div>
              </dl>
              <div className="mx-3 mb-3 rounded-lg bg-surface-2 px-2.5 py-1.5 text-[12.5px] text-muted"><span className="num">{uc.last4 ?? "••••"}</span>{!uc.isActive && " · inactive"}</div>
            </Link>
          </li>);
      })}</ul>

      <div className="mb-6 hidden grid-cols-2 gap-3 sm:gap-4 md:grid xl:grid-cols-4">
        <Stat icon={<Wallet className="h-4 w-4" />} label="Balance" value={withBal.length ? money0(balance) : "—"} sub={missing ? `${missing} card${missing === 1 ? "" : "s"} without a balance` : "all active cards"} />
        <Stat icon={<BadgeDollarSign className="h-4 w-4" />} label="Available credit" value={limit ? money0(limit - balance) : "—"} sub={limit ? `of ${money0(limit)} total limit` : "No limits on file"} />
        <Stat icon={<Gauge className="h-4 w-4" />} label="Utilization" value={limit ? `${((balance / limit) * 100).toFixed(0)}%` : "—"} tone={limit && balance / limit > 0.3 ? "warn" : undefined} sub="balance ÷ limit" />
        <Stat icon={<Receipt className="h-4 w-4" />} label="Annual fees" value={money0(fees)} sub="per year, active cards" />
      </div>
      {wallet.some((w) => w.card.verification === "unverified" && !w.isCustom) && <div className="mb-5"><Notice tone="info">Card terms come from Stackwell&apos;s sample catalog and are not yet verified against current issuer terms. Confirm rates and credits with your issuer.</Notice></div>}

      <div className="hidden md:block"><WalletStack cards={wallet.map((w) => {
        const { uc } = w;
        const util = uc.creditLimitCents && uc.balanceCents != null ? (uc.balanceCents / uc.creditLimitCents) * 100 : null;
        const renew = (w.card.annualFeeCents ?? 1) > 0 ? nextRenewal(uc.feeRenewsOn, uc.openedOn, on) : null;
        return {
          id: uc.id,
          label: `${w.displayName}${uc.last4 ? ` ending ${uc.last4}` : ""}`,
          art: <div className={uc.isActive ? "" : "opacity-60 grayscale"}><CardArt id={uc.catalogCardId} name={w.card.name} issuer={w.card.issuerName} network={w.card.network} last4={uc.last4} size="fluid" /></div>,
          details: (
            <div className="card p-6">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="display min-w-0 flex-1 text-2xl font-bold">{w.displayName}</h2>
                {!uc.isActive && <Badge>Inactive</Badge>}
                <SourceBadge source={uc.dataSource} />
              </div>
              <div className="mt-1 text-sm text-muted">{w.card.issuerName} · {w.program.name} · {feeLabel(w.card.annualFeeCents)}{renew ? ` · renews ${dateShort(renew)}` : ""}</div>
              <dl className="mt-5 grid grid-cols-3 gap-4 border-t border-line pt-5">
                <div><dt className="text-[11.5px] uppercase tracking-wide text-muted">Balance</dt><dd className="display num text-xl font-bold">{money(uc.balanceCents)}</dd></div>
                <div><dt className="text-[11.5px] uppercase tracking-wide text-muted">Due</dt><dd className="display text-xl font-bold">{uc.dueDate ? inDays(daysBetween(on, uc.dueDate)) : "—"}</dd></div>
                <div><dt className="text-[11.5px] uppercase tracking-wide text-muted">Rewards</dt><dd className="display num text-xl font-bold">{uc.rewardBalance == null ? "—" : w.program.kind === "cash" ? money(uc.rewardBalance) : num(uc.rewardBalance)}</dd></div>
              </dl>
              {util != null && <div className="mt-5"><div className="mb-1 flex justify-between text-[12px] text-muted"><span>{util.toFixed(0)}% used</span><span className="num">{money0(uc.creditLimitCents! - uc.balanceCents!)} available of {money0(uc.creditLimitCents)}</span></div><div className="h-2 overflow-hidden rounded-full bg-surface-2"><div className={`h-full rounded-full ${util > 30 ? "bg-warn" : "bg-good"}`} style={{ width: `${Math.min(100, util)}%` }} /></div></div>}
              <p className="mt-4 text-[12px] text-muted">{uc.dataSource === "manual" ? (uc.snapshotUpdatedAt ? `Entered manually · updated ${ago(uc.snapshotUpdatedAt)}` : "No account details yet") : `Synced ${ago(uc.lastSyncedAt)}${uc.dataSource === "sandbox" ? " · simulated" : ""}`}</p>
              <Link href={`/wallet/${uc.id}`} className="btn btn-primary mt-5">Open card <ArrowRight className="h-4 w-4" /></Link>
            </div>
          ),
        };
      })} /></div>
    </>
  );
}
