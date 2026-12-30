import { DoNextCard } from "@/components/do-next-card";
import { doNext } from "@/services/do-next";
import { Bell } from "lucide-react";
import Link from "next/link";
import { Submit } from "@/components/client";
import { Badge, Empty, PageHeader, Panel } from "@/components/ui";
import { emailTransport } from "@/notifications/email";
import { listNotifications, recentEmails } from "@/notifications/service";
import { ago, dateTime } from "@/lib/format";
import { requireUser } from "@/lib/session";
import { getSettings } from "@/services/accounts";
import { markReadAction, scanNowAction } from "../actions";

export const metadata = { title: "Notifications" };
const CAT: Record<string, string> = { offers: "Offer", benefits: "Benefit", bonuses: "Bonus", payments: "Payment", integrations: "Connection", catalog: "Catalog" };

export default async function NotificationsPage() {
  const user = await requireUser();
  const [list, emails, settings, actions] = await Promise.all([listNotifications(user.id), recentEmails(user.id, 5), getSettings(user.id), doNext(user.id).catch(() => [])]);
  const unread = list.filter((n) => !n.readAt).length;
  const transport = emailTransport();
  return (
    <>
      <PageHeader icon={<Bell />} title="Notifications" sub={unread ? `${unread} unread` : "You are all caught up."} actions={<>
        <form action={scanNowAction}><Submit className="btn btn-secondary" pendingText="Checking…">Check for reminders now</Submit></form>
        {unread > 0 && <form action={markReadAction}><Submit className="btn btn-secondary">Mark all read</Submit></form>}
        <Link href="/settings#notifications" className="btn btn-ghost">Preferences</Link>
      </>} />
      <div className="mb-6"><DoNextCard items={actions} total={actions.length} back="/notifications" /></div>
      {list.length === 0 ? <Empty art="notifications" title="No notifications yet">Reminders appear here for expiring offers, credits about to reset, bonus deadlines, payments due, and connection problems. They are checked a few times a day.</Empty> : (
        <ul className="space-y-2">
          {list.map((n) => (
            <li key={n.id} className={`flex flex-wrap items-start justify-between gap-3 rounded-xl border p-4 ${n.readAt ? "border-line bg-surface" : "border-accent/40 bg-accent-soft/40"}`}>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2"><Badge>{CAT[n.category] ?? n.category}</Badge><span className="font-medium">{n.title}</span>{!n.readAt && <span className="sr-only">(unread)</span>}</div>
                <p className="mt-0.5 text-sm text-muted">{n.body}</p>
                <div className="mt-1 text-[12.5px] text-muted">{ago(n.createdAt)}{n.emailState === "sent" ? " · emailed" : n.emailState === "pending" ? " · email pending" : ""}</div>
              </div>
              <div className="flex gap-2">
                {n.link && <Link href={n.link} className="btn btn-secondary btn-sm">Open</Link>}
                {!n.readAt && <form action={markReadAction}><input type="hidden" name="id" value={n.id} /><Submit className="btn btn-ghost btn-sm" pendingText="…">Mark read</Submit></form>}
              </div>
            </li>
          ))}
        </ul>
      )}
      <Panel title="Email delivery" className="mt-8" sub={settings.notifications.email ? `On · ${settings.notifications.frequency}` : "Off"}>
        {transport.simulated && <p className="mb-2 text-sm text-warn">No mail server is configured in this deployment. Emails are written to a local outbox file and are <strong>not actually sent</strong>.</p>}
        {emails.length === 0 ? <p className="text-sm text-muted">No emails yet.</p> : (
          <ul className="divide-y divide-line text-sm">{emails.map((e) => <li key={e.id} className="flex flex-wrap justify-between gap-2 py-2"><span>{e.subject}</span><span className="text-muted">{dateTime(e.createdAt)} · <Badge tone={e.status === "sent" ? (e.transport === "log" ? "warn" : "good") : e.status === "failed" ? "danger" : "neutral"}>{e.status === "sent" ? (e.transport === "log" ? "Logged, not sent" : "Sent") : e.status}</Badge></span></li>)}</ul>
        )}
      </Panel>
    </>
  );
}
