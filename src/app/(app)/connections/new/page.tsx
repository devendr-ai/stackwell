import Link from "next/link";
import { notFound } from "next/navigation";
import { Submit } from "@/components/client";
import { Notice, PageHeader, Panel } from "@/components/ui";
import { providerById } from "@/integrations/service";
import { SCOPE_LABELS } from "@/integrations/types";
import { requireUser } from "@/lib/session";
import { connectAction } from "../../actions";

export const metadata = { title: "New connection" };

export default async function NewConnection({ searchParams }: { searchParams: Promise<{ provider?: string }> }) {
  await requireUser();
  const provider = providerById((await searchParams).provider ?? "");
  if (!provider || provider.info.status !== "available") notFound();
  const institutions = await provider.institutions();
  const sandbox = provider.info.kind === "sandbox";

  return (
    <>
      <PageHeader title={`Connect with ${provider.info.name}`} actions={<Link href="/connections" className="btn btn-ghost">Cancel</Link>} />
      {sandbox && <div className="mb-4"><Notice tone="warn" title="This is a simulation">The sandbox uses made-up institutions and generated data. It never contacts a real bank. Cards, balances, transactions, and offers it creates are labeled “Simulated” everywhere.</Notice></div>}
      <form action={connectAction} className="space-y-6">
        <input type="hidden" name="providerId" value={provider.info.id} />
        <input type="hidden" name="_back" value={`/connections/new?provider=${provider.info.id}`} />
        <Panel title="1. Choose an institution">
          <fieldset className="space-y-2"><legend className="sr-only">Institution</legend>
            {institutions.map((i, idx) => (
              <label key={i.id} className="flex cursor-pointer items-start gap-3 rounded-lg border border-line p-3 hover:bg-surface-2">
                <input type="radio" name="institutionId" value={i.id} defaultChecked={idx === 0} required className="mt-1" />
                <span><span className="font-medium">{i.name}</span><span className="block text-[13px] text-muted">{i.note}</span></span>
              </label>
            ))}
          </fieldset>
        </Panel>
        <Panel title="2. Choose what to share" sub="Only checked items are requested. You can revoke everything later from Connections.">
          <fieldset className="space-y-2"><legend className="sr-only">Access</legend>
            {provider.info.capabilities.map((s) => (
              <label key={s} className="flex items-start gap-3 rounded-lg border border-line p-3">
                <input type="checkbox" name="scopes" value={s} defaultChecked={s !== "offers_activate"} className="mt-1" />
                <span><span className="font-medium">{SCOPE_LABELS[s].label}{s === "accounts" ? " (required)" : ""}</span><span className="block text-[13px] text-muted">{SCOPE_LABELS[s].detail}</span></span>
              </label>
            ))}
          </fieldset>
        </Panel>
        <Panel title="3. Authorize">
          <ul className="mb-3 list-disc space-y-1 pl-5 text-sm text-muted">
            <li>Stackwell never sees your bank username or password, and never stores full card numbers.</li>
            <li>The access token is encrypted at rest and deleted when you revoke.</li>
            <li>Syncs run a few times a day. Every sync and consent change is recorded in your activity log.</li>
          </ul>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="consent" required className="mt-1" /> <span>I authorize Stackwell to access the data selected above from this institution{sandbox ? " (simulated)" : ""} until I revoke it.</span></label>
          <div className="mt-4"><Submit pendingText="Connecting…">Authorize and connect</Submit></div>
        </Panel>
      </form>
    </>
  );
}
