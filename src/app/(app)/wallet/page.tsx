import Link from "next/link";
import { Badge, CardTile, Empty, Notice, PageHeader, SourceBadge, Stat, VerifyBadge } from "@/components/ui";
import { daysBetween, today } from "@/domain/dates";
import { ago, dateShort, inDays, money, money0, num } from "@/lib/format";
import { requireUser } from "@/lib/session";
import { getWallet } from "@/services/wallet";

export const metadata = { title: "Wallet" };

export default async function WalletPage() {
  const user = await requireUser();
  const wallet = await getWallet(user.id);
  const on = today();
  if (!wallet.length) {
    return (<><PageHeader title="Wallet" /><Empty title="Your wallet is empty" action={<><Link href="/wallet/add" className="btn btn-primary">Add a card</Link><Link href="/connections" className="btn btn-secondary">Connect an account</Link></>}>Add cards from the catalog, create a custom card, or connect an account to discover cards automatically.</Empty></>);
  }
  const active = wallet.filter((w) => w.uc.isActive);
  const withBal = active.filter((w) => w.uc.balanceCents != null);
  const balance = withBal.reduce((s, w) => s + w.uc.balanceCents!, 0);
  const limit = active.reduce((s, w) => s + (w.uc.balanceCents != null ? w.uc.creditLimitCents ?? 0 : 0), 0);
  const fees = active.reduce((s, w) => s + w.card.annualFeeCents, 0);
  const missing = active.length - withBal.length;

  return (
    <>
      <PageHeader title="Wallet" sub="Balances, due dates, and rewards across your cards. Every value shows where it came from." actions={<Link href="/wallet/add" className="btn btn-primary">Add card</Link>} />
      <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Balance" value={withBal.length ? money0(balance) : "—"} sub={missing ? `${missing} active card${missing === 1 ? "" : "s"} without a balance on file` : "all active cards"} />
        <Stat label="Available credit" value={limit ? money0(limit - balance) : "—"} sub={limit ? `of ${money0(limit)} total limit` : "No limits on file"} />
        <Stat label="Utilization" value={limit ? `${((balance / limit) * 100).toFixed(0)}%` : "—"} tone={limit && balance / limit > 0.3 ? "warn" : undefined} sub="balance ÷ limit, cards with both on file" />
        <Stat label="Annual fees" value={money0(fees)} sub="per year, active cards" />
      </div>
      {wallet.some((w) => w.card.verification === "unverified" && !w.isCustom) && <div className="mb-4"><Notice tone="warn">Card terms marked <strong>Unverified sample</strong> come from Stackwell&apos;s starter catalog and have not been checked against current issuer terms. Confirm rates and credits with your issuer.</Notice></div>}

      <ul className="space-y-3">
        {wallet.map((w) => {
          const { uc } = w;
          const util = uc.creditLimitCents && uc.balanceCents != null ? (uc.balanceCents / uc.creditLimitCents) * 100 : null;
          return (
            <li key={uc.id} className={`rounded-xl border border-line bg-surface p-4 ${uc.isActive ? "" : "opacity-70"}`}>
              <div className="flex flex-wrap items-start gap-4">
                <CardTile name={w.card.name} issuer={w.card.issuerName} last4={uc.last4} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/wallet/${uc.id}`} className="text-lg font-semibold hover:underline">{w.displayName}</Link>
                    {!uc.isActive && <Badge>Inactive</Badge>}
                    <SourceBadge source={uc.dataSource} />
                    <VerifyBadge verification={w.card.verification} lastReviewed={w.card.lastReviewed} isCustom={w.isCustom} />
                  </div>
                  <div className="text-sm text-muted">{w.card.issuerName}{uc.nickname ? ` · ${w.card.name}` : ""} · {w.program.name} · {w.card.annualFeeCents ? `${money0(w.card.annualFeeCents)} annual fee` : "no annual fee"}</div>
                  <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-3 lg:grid-cols-6">
                    <div><dt className="text-[12px] text-muted">Balance</dt><dd className="num font-medium">{money(uc.balanceCents)}</dd></div>
                    <div><dt className="text-[12px] text-muted">Available</dt><dd className="num font-medium">{uc.creditLimitCents != null && uc.balanceCents != null ? money(uc.creditLimitCents - uc.balanceCents) : "—"}</dd></div>
                    <div><dt className="text-[12px] text-muted">Utilization</dt><dd className={`num font-medium ${util != null && util > 30 ? "text-warn" : ""}`}>{util == null ? "—" : `${util.toFixed(0)}%`}</dd></div>
                    <div><dt className="text-[12px] text-muted">Due</dt><dd className="font-medium">{uc.dueDate ? <>{dateShort(uc.dueDate)} <span className="text-[12px] font-normal text-muted">{inDays(daysBetween(on, uc.dueDate))}</span></> : "—"}</dd></div>
                    <div><dt className="text-[12px] text-muted">Autopay</dt><dd className="font-medium capitalize">{uc.autopay === "unknown" ? "—" : uc.autopay}</dd></div>
                    <div><dt className="text-[12px] text-muted">Rewards</dt><dd className="num font-medium">{uc.rewardBalance == null ? "—" : <>{w.program.kind === "cash" ? money(uc.rewardBalance) : num(uc.rewardBalance)} <span className="text-[12px] font-normal text-muted">{w.program.kind === "cash" ? "" : `≈ ${money0(uc.rewardBalance * w.cpp)}`}</span></>}</dd></div>
                  </dl>
                  <p className="mt-2 text-[12.5px] text-muted">
                    {uc.dataSource === "manual" ? (uc.snapshotUpdatedAt ? `Entered manually, last updated ${ago(uc.snapshotUpdatedAt)}.` : "No account details yet. Add them on the card page or connect an account.") : `Last synced ${ago(uc.lastSyncedAt)}${uc.dataSource === "sandbox" ? " from the sandbox provider (simulated)." : "."}`}
                  </p>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
