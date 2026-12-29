import { Link2 } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Submit } from "@/components/client";
import { Notice, PageHeader, Panel } from "@/components/ui";
import { PlaidLinkButton } from "@/components/plaid-link";
import { plaidAllowedFor, plaidEnv } from "@/integrations/plaid";
import { providerById } from "@/integrations/service";
import { SCOPE_LABELS } from "@/integrations/types";
import { requireUser } from "@/lib/session";
import { connectAction } from "../../actions";

export const metadata = { title: "New connection" };

export default async function NewConnection({ searchParams }: { searchParams: Promise<{ provider?: string }> }) {
  const user = await requireUser();
  const provider = providerById((await searchParams).provider ?? "");
  if (!provider || provider.info.status !== "available") notFound();
  if (provider.info.id === "plaid") {
    if (!plaidAllowedFor(user.email)) {
      return (<><PageHeader title="Connect with Plaid" actions={<Link href="/connections" className="btn btn-ghost">Back</Link>} /><Notice tone="info">Bank connections through Plaid are limited to the site owner&apos;s account. You can still add cards by hand on the Accounts page.</Notice></>);
    }
    return (
      <>
        <PageHeader icon={<Link2 />} title="Connect your bank" sub="Plaid opens in a secure window. You log in to your bank there, not here." actions={<Link href="/connections" className="btn btn-ghost">Cancel</Link>} />
        {plaidEnv() === "sandbox" && <div className="mb-4"><Notice tone="warn" title="Plaid Sandbox">This deployment uses Plaid&apos;s test environment. Choose a test bank and log in with username <code>user_good</code> and password <code>pass_good</code>. Real banks will not work until the deployment is switched to Plaid production.</Notice></div>}
        <form id="plaid-consent" className="space-y-6">
          <Panel title="1. Choose what to share" sub="Only checked items are requested. Plaid shows only your credit card accounts to Stackwell.">
            <fieldset className="space-y-2"><legend className="sr-only">Access</legend>
              {provider.info.capabilities.map((s) => (
                <label key={s} className="flex items-start gap-3 rounded-lg border border-line p-3">
                  <input type="checkbox" name="scopes" value={s} defaultChecked className="mt-1" disabled={s === "accounts"} />
                  {s === "accounts" && <input type="hidden" name="scopes" value="accounts" />}
                  <span><span className="font-medium">{SCOPE_LABELS[s].label}{s === "accounts" ? " (required)" : ""}</span><span className="block text-[13px] text-muted">{SCOPE_LABELS[s].detail}</span></span>
                </label>
              ))}
            </fieldset>
          </Panel>
          <Panel title="2. Authorize">
            <ul className="mb-3 list-disc space-y-1 pl-5 text-sm text-muted">
              <li>You log in on Plaid&apos;s or your bank&apos;s own screen. Stackwell never sees your bank username or password.</li>
              <li>Stackwell stores an encrypted access token that you can revoke at any time on the Connections page.</li>
              <li>Cards that match ones already in your wallet (same last 4 digits) are linked instead of added twice.</li>
            </ul>
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="consent" required className="mt-1" /> <span>I authorize Stackwell to access the data selected above from my bank through Plaid until I revoke it.</span></label>
            <div className="mt-4"><PlaidLinkButton mode="new" formId="plaid-consent" label="Continue to Plaid" /></div>
          </Panel>
        </form>
      </>
    );
  }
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
