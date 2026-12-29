import Link from "next/link";
import { ChevronRight, FlaskConical, Link2, PencilLine } from "lucide-react";
import { BankAvatar } from "@/components/bank";
import { CardArt } from "@/components/card-art";
import { Submit } from "@/components/client";
import { Badge, Notice, PageHeader } from "@/components/ui";
import { loadCards, loadPrograms } from "@/catalog/service";
import { money0 } from "@/lib/format";
import { plaidAllowedFor, plaidProvider } from "@/integrations/plaid";
import { requireUser } from "@/lib/session";
import { getWallet } from "@/services/wallet";
import { addBankCardsAction } from "../../actions";

export const metadata = { title: "Add account" };

export default async function AddAccount({ searchParams }: { searchParams: Promise<{ bank?: string }> }) {
  const user = await requireUser();
  const { bank } = await searchParams;
  const [cards, programs, wallet] = await Promise.all([loadCards(), loadPrograms(), getWallet(user.id)]);
  const held = new Set(wallet.map((w) => w.uc.catalogCardId));
  const banks = [...new Map(cards.map((c) => [c.issuerId, c.issuerName])).entries()].map(([id, name]) => ({ id, name, count: cards.filter((c) => c.issuerId === id).length })).sort((a, b) => a.name.localeCompare(b.name));
  const picked = banks.find((b) => b.id === bank);

  if (!picked) {
    return (
      <>
        <PageHeader title="Add account" sub="Choose your bank to see its cards." actions={<Link href="/accounts" className="btn btn-ghost">Cancel</Link>} />
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {banks.map((b) => (
            <li key={b.id}><Link href={`/accounts/add?bank=${b.id}`} className="card flex items-center gap-3 p-4 transition-transform hover:-translate-y-0.5"><BankAvatar name={b.name} /><span className="min-w-0 flex-1"><span className="block truncate font-semibold">{b.name}</span><span className="block text-[13px] text-muted">{b.count} card{b.count === 1 ? "" : "s"} in catalog</span></span><ChevronRight className="h-4 w-4 text-muted" /></Link></li>
          ))}
          {plaidProvider.info.status === "available" && plaidAllowedFor(user.email) && <li><Link href="/connections/new?provider=plaid" className="card flex items-center gap-3 border-accent/40 p-4 transition-transform hover:-translate-y-0.5"><span aria-hidden className="grid h-11 w-11 place-items-center rounded-xl bg-good-soft text-good"><Link2 className="h-5 w-5" /></span><span className="min-w-0 flex-1"><span className="block font-semibold">Connect a bank with Plaid</span><span className="block text-[13px] text-muted">Sync balances, due dates, and transactions</span></span><ChevronRight className="h-4 w-4 text-muted" /></Link></li>}
          <li><Link href="/connections/new?provider=sandbox" className="card flex items-center gap-3 border-dashed p-4 transition-transform hover:-translate-y-0.5"><span aria-hidden className="grid h-11 w-11 place-items-center rounded-xl bg-warn-soft text-warn"><FlaskConical className="h-5 w-5" /></span><span className="min-w-0 flex-1"><span className="block font-semibold">Sandbox bank</span><span className="block text-[13px] text-muted">Try automatic sync with simulated data</span></span><ChevronRight className="h-4 w-4 text-muted" /></Link></li>
          <li><Link href="/wallet/add?tab=custom" className="card flex items-center gap-3 border-dashed p-4 transition-transform hover:-translate-y-0.5"><span aria-hidden className="grid h-11 w-11 place-items-center rounded-xl bg-accent-soft text-accent"><PencilLine className="h-5 w-5" /></span><span className="min-w-0 flex-1"><span className="block font-semibold">My bank is not listed</span><span className="block text-[13px] text-muted">Create a custom card with your own rates</span></span><ChevronRight className="h-4 w-4 text-muted" /></Link></li>
        </ul>
      </>
    );
  }

  const mine = cards.filter((c) => c.issuerId === picked.id);
  const progName = new Map(programs.map((p) => [p.id, p.name]));
  return (
    <>
      <PageHeader title={picked.name} sub="Tick every card you hold from this bank." actions={<Link href="/accounts/add" className="btn btn-ghost">All banks</Link>} />
      <div className="mb-5"><Notice tone="info">Automatic sync with {picked.name} is not available yet, so these cards are added manually. Card terms come from the sample catalog and are not yet verified against the bank&apos;s current terms.</Notice></div>
      <form action={addBankCardsAction}>
        <input type="hidden" name="_back" value={`/accounts/add?bank=${picked.id}`} />
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {mine.map((c) => (
            <li key={c.id}>
              <label className="card group relative block cursor-pointer p-4 transition-shadow has-[:checked]:ring-2 has-[:checked]:ring-accent">
                <input type="checkbox" name="catalogCardId" value={c.id} className="peer absolute right-4 top-4 z-10 h-5 w-5 accent-[#c9482a]" aria-label={`Add ${c.name}`} />
                <CardArt id={c.id} name={c.name} issuer={c.issuerName} network={c.network} size="fluid" />
                <div className="mt-3 font-semibold">{c.name}</div>
                <div className="text-[13px] text-muted">{progName.get(c.programId) ?? c.programId} · {c.annualFeeCents ? `${money0(c.annualFeeCents)}/yr` : "no annual fee"}</div>
                <div className="mt-2 flex flex-wrap gap-1.5">{held.has(c.id) && <Badge tone="info">Already in wallet</Badge>}{c.status !== "active" && <Badge>Not open to new applicants</Badge>}</div>
              </label>
            </li>
          ))}
        </ul>
        <div className="sticky bottom-4 mt-6 flex justify-end"><Submit className="btn btn-primary px-6 shadow-lg" pendingText="Adding…">Add selected cards</Submit></div>
      </form>
    </>
  );
}
