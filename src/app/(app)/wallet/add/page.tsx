import Link from "next/link";
import { Submit } from "@/components/client";
import { Back, Badge, CardTile, Empty, Field, Notice, PageHeader, Panel, Tabs, VerifyBadge } from "@/components/ui";
import { loadPrograms, searchCatalog } from "@/catalog/service";
import { CATEGORIES } from "@/domain/categories";
import { money0 } from "@/lib/format";
import { requireUser } from "@/lib/session";
import { getWallet } from "@/services/wallet";
import { addCatalogCardAction, addCustomCardAction } from "../../actions";

export const metadata = { title: "Add card" };

function Details() {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <Field label="Nickname (optional)"><input name="nickname" className="input" maxLength={60} /></Field>
      <Field label="Last 4 digits (optional)" hint="Never enter the full card number."><input name="last4" className="input" inputMode="numeric" pattern="\d{4}" maxLength={4} autoComplete="off" /></Field>
      <Field label="Date opened (optional)" hint="Needed for anniversary credits and fee dates."><input name="openedOn" type="date" className="input" /></Field>
    </div>
  );
}

export default async function AddCard({ searchParams }: { searchParams: Promise<{ q?: string; tab?: string }> }) {
  const user = await requireUser();
  const { q = "", tab = "catalog" } = await searchParams;
  const [results, programs, wallet] = await Promise.all([tab === "catalog" ? searchCatalog(q, 60) : [], loadPrograms(), getWallet(user.id)]);
  const held = new Set(wallet.map((w) => w.uc.catalogCardId));
  const progName = new Map(programs.map((p) => [p.id, p.name]));

  return (
    <>
      <PageHeader title="Add a card" sub="Pick from the catalog, or define a custom card if yours is not listed." actions={<Link href="/wallet" className="btn btn-ghost">Cancel</Link>} />
      <Tabs current={tab} items={[{ key: "catalog", label: "From catalog", href: "/wallet/add" }, { key: "custom", label: "Custom card", href: "/wallet/add?tab=custom" }]} />

      {tab === "catalog" ? (
        <>
          <form className="mb-4 flex gap-2" role="search">
            <label htmlFor="q" className="sr-only">Search cards</label>
            <input id="q" name="q" defaultValue={q} className="input max-w-md" placeholder="Search by card or issuer name" autoFocus />
            <button className="btn btn-secondary">Search</button>
          </form>
          <div className="mb-4"><Notice tone="warn">The starter catalog is sample data that has not been verified against current issuer terms. Each card shows its review status.</Notice></div>
          {results.length === 0 ? (
            <Empty title={q ? `No cards match “${q}”` : "The catalog is empty"} action={<Link className="btn btn-secondary" href="/wallet/add?tab=custom">Create a custom card</Link>}>Try a shorter search, or add the card yourself with its earning rates.</Empty>
          ) : (
            <ul className="space-y-2">
              {results.map((c) => (
                <li key={c.id} className="rounded-xl border border-line bg-surface">
                  <details>
                    <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3 p-3">
                      <CardTile name={c.name} issuer={c.issuerName} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">{c.name}</span>
                        <span className="block text-[13px] text-muted">{c.issuerName} · {progName.get(c.programId) ?? c.programId} · {c.annualFeeCents ? `${money0(c.annualFeeCents)}/yr` : "no annual fee"}</span>
                      </span>
                      {held.has(c.id) && <Badge tone="info">In wallet</Badge>}
                      {c.status !== "active" && <Badge>{c.status === "discontinued" ? "Discontinued" : "Invite only"}</Badge>}
                      <VerifyBadge verification={c.verification} />
                      <span className="btn btn-secondary btn-sm">Select</span>
                    </summary>
                    <form action={addCatalogCardAction} className="space-y-3 border-t border-line p-4">
                      <input type="hidden" name="catalogCardId" value={c.id} />
                      <Back href={`/wallet/add${q ? `?q=${encodeURIComponent(q)}` : ""}`} />
                      <Details />
                      <Submit pendingText="Adding…">Add {c.name}</Submit>
                    </form>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <Panel title="Custom card" sub="You define the terms. Stackwell uses exactly what you enter.">
          <form action={addCustomCardAction} className="space-y-5">
            <Back href="/wallet/add?tab=custom" />
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Card name"><input name="name" className="input" required maxLength={80} /></Field>
              <Field label="Issuer"><input name="issuerName" className="input" maxLength={60} /></Field>
              <Field label="Network"><select name="network" className="input"><option>Visa</option><option>Mastercard</option><option>Amex</option><option>Discover</option><option>Other</option></select></Field>
              <Field label="Rewards program"><select name="programId" className="input" defaultValue="cash">{programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
              <Field label="Annual fee ($)"><input name="annualFee" className="input" inputMode="decimal" defaultValue="0" /></Field>
              <Field label="Base rate" hint="Percent for cash back, points per $1 otherwise."><input name="baseRate" className="input" inputMode="decimal" defaultValue="1" required /></Field>
            </div>
            <fieldset>
              <legend className="label">Bonus categories (optional)</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="flex gap-2">
                    <select name={`bonusCategory${i}`} aria-label={`Bonus category ${i + 1}`} className="input" defaultValue=""><option value="">No category</option>{CATEGORIES.filter((c) => c.id !== "other").map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select>
                    <input name={`bonusRate${i}`} aria-label={`Bonus rate ${i + 1}`} className="input w-24" inputMode="decimal" placeholder="Rate" />
                  </div>
                ))}
              </div>
            </fieldset>
            <Details />
            <Submit pendingText="Adding…">Add custom card</Submit>
          </form>
        </Panel>
      )}
    </>
  );
}
