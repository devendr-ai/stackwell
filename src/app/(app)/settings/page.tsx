import { Settings } from "lucide-react";
import { desc, eq } from "drizzle-orm";
import { Submit } from "@/components/client";
import { CreateExtensionToken } from "@/components/extension-token";
import { Field, Notice, PageHeader, Panel } from "@/components/ui";
import { loadPrograms } from "@/catalog/service";
import { getDb, schema } from "@/db";
import { dateTime } from "@/lib/format";
import { requireUser } from "@/lib/session";
import { getSettings } from "@/services/accounts";
import { listExtensionTokens } from "@/services/browser-offers";
import { revokeTokenAction } from "../extension-actions";
import { deleteAccountAction, notificationPrefsAction, passwordAction, preferenceAction, signOutAllAction, valuationsAction } from "../actions";

export const metadata = { title: "Settings" };
const CATS: [string, string, string][] = [["offers", "Offers", "Weekly reminder to refresh offers from your banks (shopping offers themselves never send alerts)"], ["benefits", "Card benefits", "New monthly and quarterly credits, credits about to reset, credits that need enrollment, and annual fee dates"], ["bonuses", "Bonuses", "Welcome bonus and spending deadlines"], ["payments", "Payments", "Payments due soon when autopay is off or unknown"], ["integrations", "Connections", "Sync failures and reconnect requests"], ["catalog", "Catalog", "Changes to terms of cards you hold"]];
const ACTION_LABEL = (a: string) => a.replace(/[._]/g, " ");

export default async function SettingsPage() {
  const user = await requireUser();
  const db = await getDb();
  const [settings, programs, tokens, auditRows] = await Promise.all([getSettings(user.id), loadPrograms(), listExtensionTokens(user.id), db.select().from(schema.auditLog).where(eq(schema.auditLog.userId, user.id)).orderBy(desc(schema.auditLog.createdAt)).limit(40)]);
  const hasPassword = !!user.passwordHash;
  const n = settings.notifications;
  const p = settings.preference;

  return (
    <>
      <PageHeader icon={<Settings />} title="Settings" sub={`Signed in as ${user.email}`} />
      <div className="space-y-6">
        <Panel title="Reward preference" sub="Breaks close calls in favor of the rewards you would rather earn. Reported values are never changed.">
          <form action={preferenceAction} className="grid gap-3 sm:grid-cols-3">
            <Field label="I prefer"><select name="mode" className="input" defaultValue={p.mode}><option value="max_value">Highest estimated value</option><option value="cash">Cash back</option><option value="travel">Travel points and miles</option><option value="program">A specific program</option></select></Field>
            <Field label="Program (if specific)"><select name="programId" className="input" defaultValue={p.programId ?? ""}><option value="">—</option>{programs.filter((x) => x.kind !== "cash").map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
            <Field label="Preference strength (%)" hint="A preferred card wins if it is within this much of the top value."><input name="boostPct" className="input" inputMode="numeric" defaultValue={p.boostPct} /></Field>
            <div className="sm:col-span-3"><Submit className="btn btn-secondary">Save preference</Submit></div>
          </form>
        </Panel>

        <Panel id="valuations" title="Point valuations" sub="Cents per point used in every recommendation and analytics figure. Defaults are Stackwell's own conservative estimates, not facts. Leave blank to use the default.">
          <form action={valuationsAction}>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {programs.filter((x) => x.kind !== "cash").map((x) => (
                <Field key={x.id} label={x.name} hint={`Default ${x.defaultCpp}¢`}><input name={`cpp:${x.id}`} className="input" inputMode="decimal" defaultValue={settings.valuations[x.id] ?? ""} placeholder={String(x.defaultCpp)} /></Field>
              ))}
            </div>
            <div className="mt-4"><Submit className="btn btn-secondary">Save valuations</Submit></div>
          </form>
        </Panel>

        <Panel id="notifications" title="Notifications">
          <form action={notificationPrefsAction} className="space-y-4">
            <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" name="inApp" defaultChecked={n.inApp} /> In-app notifications</label>
              <label className="flex items-center gap-2"><input type="checkbox" name="email" defaultChecked={n.email} /> Email</label>
              <label className="flex items-center gap-2">Email frequency <select name="frequency" className="input w-auto" defaultValue={n.frequency}><option value="instant">As they happen</option><option value="daily">Daily digest</option><option value="weekly">Weekly digest</option></select></label>
            </div>
            <fieldset><legend className="label">Categories</legend>
              <div className="grid gap-2 sm:grid-cols-2">{CATS.map(([k, label, help]) => <label key={k} className="flex items-start gap-2 text-sm"><input type="checkbox" name={`cat:${k}`} defaultChecked={n.categories[k as keyof typeof n.categories]} className="mt-1" /><span><span className="font-medium">{label}</span><span className="block text-[13px] text-muted">{help}</span></span></label>)}</div>
            </fieldset>
            <div className="grid gap-3 sm:grid-cols-4">
              <Field label="Offer expiry (days before)"><input name="offerLeadDays" className="input" inputMode="numeric" defaultValue={n.offerLeadDays} /></Field>
              <Field label="Credit reset (days before)"><input name="benefitLeadDays" className="input" inputMode="numeric" defaultValue={n.benefitLeadDays} /></Field>
              <Field label="Bonus deadline (days before)"><input name="bonusLeadDays" className="input" inputMode="numeric" defaultValue={n.bonusLeadDays} /></Field>
              <Field label="Payment due (days before)"><input name="paymentLeadDays" className="input" inputMode="numeric" defaultValue={n.paymentLeadDays} /></Field>
            </div>
            <Submit className="btn btn-secondary">Save notification settings</Submit>
          </form>
        </Panel>

        <Panel id="extension" title="Connected apps and browser extension" sub="Stackwell Offer Sync reads the offers on your bank's offers page while you are signed in and updates your list here. Read-only: it never clicks or changes anything at your bank and never sees your bank password.">
          <ol className="list-decimal space-y-1.5 pl-5 text-sm">
            <li><a className="link" href="/stackwell-offer-sync.zip" download>Download the extension</a> and unzip it.</li>
            <li>In Chrome, open <code>chrome://extensions</code>, turn on <strong>Developer mode</strong>, click <strong>Load unpacked</strong>, and choose the unzipped folder.</li>
            <li>Create a token below, then click the Stackwell icon in Chrome&apos;s toolbar and paste it.</li>
            <li>Open your card&apos;s offers page at American Express, Chase, Citi, or Capital One. Offers appear under Offers in Stackwell within seconds.</li>
          </ol>
          <div className="mt-4"><CreateExtensionToken /></div>
          {tokens.length > 0 && (
            <ul className="mt-4 divide-y divide-line rounded-xl border border-line text-sm">{tokens.map((t) => (
              <li key={t.id} className="flex items-center gap-3 px-3 py-2.5">
                <span className="min-w-0 flex-1"><span className="block font-medium">{t.kind === "mobile" ? "iPhone app" : "Browser extension"} · {t.label}</span><span className="block text-[12.5px] text-muted">Created {dateTime(t.createdAt)} · {t.lastUsedAt ? `last used ${dateTime(t.lastUsedAt)}` : "not used yet"}</span></span>
                <form action={revokeTokenAction}><input type="hidden" name="id" value={t.id} /><Submit className="btn btn-danger btn-sm" confirm="Revoke this token? The extension using it will stop syncing.">Revoke</Submit></form>
              </li>))}
            </ul>
          )}
          <p className="hint mt-3">Tokens can only send offers. They cannot read your account or change anything else. Stackwell stores only a fingerprint of each token.</p>
        </Panel>

        <Panel id="security" title="Security">
          <form action={passwordAction} className="grid gap-3 sm:grid-cols-3">
            {hasPassword ? <Field label="Current password"><input type="password" name="current" className="input" autoComplete="current-password" required /></Field> : <p className="self-center text-sm text-muted">You sign in with Google and have no password. Set one to also sign in with email.</p>}
            <Field label="New password" hint="At least 10 characters."><input type="password" name="next" className="input" autoComplete="new-password" required minLength={10} /></Field>
            <div className="self-end pb-[22px]"><Submit className="btn btn-secondary">{hasPassword ? "Change password" : "Set password"}</Submit></div>
          </form>
          <p className="mt-1 text-[13px] text-muted">Changing your password signs you out everywhere.{user.googleSub ? " Google sign-in is linked to this account." : ""}</p>
          <form action={signOutAllAction} className="mt-4"><Submit className="btn btn-secondary">Sign out on all devices</Submit></form>
        </Panel>

        <Panel title="Your data">
          <p className="text-sm text-muted">Download everything Stackwell holds about you as JSON: cards, transactions, offers, benefit history, connections, notifications, and your activity log. Passwords and provider access tokens are never included.</p>
          <a href="/api/export" className="btn btn-secondary mt-3" download>Download my data</a>
        </Panel>

        <Panel title="Activity log" sub="Account connections, syncs, offer actions, and important changes. Latest 40.">
          {auditRows.length === 0 ? <p className="text-sm text-muted">No activity yet.</p> : (
            <div className="max-h-80 overflow-auto"><table className="tbl"><thead><tr><th>When</th><th>Action</th><th>By</th></tr></thead><tbody>
              {auditRows.map((a) => <tr key={a.id}><td className="whitespace-nowrap">{dateTime(a.createdAt)}</td><td className="capitalize">{ACTION_LABEL(a.action)}</td><td className="capitalize text-muted">{a.actor === "user" ? "You" : a.actor}</td></tr>)}
            </tbody></table></div>
          )}
        </Panel>

        <Panel id="danger" title="Delete account">
          <Notice tone="danger">This permanently deletes your account, cards, transactions, offers, benefit history, and notifications, and revokes every connection. It cannot be undone. Download your data first if you want a copy.</Notice>
          <form action={deleteAccountAction} className="mt-3 grid gap-3 sm:grid-cols-3">
            {hasPassword && <Field label="Password"><input type="password" name="password" className="input" autoComplete="current-password" required /></Field>}
            <Field label="Type DELETE to confirm"><input name="confirm" className="input" autoComplete="off" required /></Field>
            <div className="self-end"><Submit className="btn btn-danger" pendingText="Deleting…">Delete my account</Submit></div>
          </form>
        </Panel>
      </div>
    </>
  );
}
