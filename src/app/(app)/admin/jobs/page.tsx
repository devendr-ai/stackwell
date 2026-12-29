import Link from "next/link";
import { Submit } from "@/components/client";
import { Badge, Empty, PageHeader, Panel, Stat } from "@/components/ui";
import { jobCounts, recentJobs } from "@/jobs/queue";
import { dateTime } from "@/lib/format";
import { requireAdmin } from "@/lib/session";
import { retryJobAction, runJobsAction } from "../../actions";

export const metadata = { title: "Background jobs" };
const TONE = { queued: "neutral", running: "info", succeeded: "good", failed: "warn", dead: "danger" } as const;

export default async function JobsPage() {
  await requireAdmin();
  const [counts, jobs] = await Promise.all([jobCounts(), recentJobs(60)]);
  return (
    <>
      <PageHeader title="Background jobs" sub={`Scheduler: ${process.env.JOBS_INPROCESS === "false" ? "external worker or cron" : "in-process, every 60 seconds"}.`} actions={<>
        <form action={runJobsAction}><input type="hidden" name="mode" value="tick" /><Submit className="btn btn-secondary" pendingText="Running…">Schedule and run now</Submit></form>
        <Link href="/admin" className="btn btn-ghost">Back to catalog</Link>
      </>} />
      <div className="mb-6 grid gap-3 sm:grid-cols-4">
        <Stat label="Queued" value={counts.queued ?? 0} /><Stat label="Running" value={counts.running ?? 0} /><Stat label="Succeeded" value={counts.succeeded ?? 0} /><Stat label="Failed permanently" value={counts.dead ?? 0} tone={counts.dead ? "danger" : undefined} />
      </div>
      <Panel title="Recent jobs">
        {jobs.length === 0 ? <Empty art="search" title="No jobs yet">Jobs are created by the scheduler for syncs, reminders, email, and cleanup.</Empty> : (
          <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>Type</th><th>Status</th><th>Attempts</th><th>Run at</th><th>Result or error</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>
            {jobs.map((j) => <tr key={j.id}><td className="font-mono text-[13px]">{j.type}</td><td><Badge tone={TONE[j.status]}>{j.status === "dead" ? "failed permanently" : j.status}</Badge></td><td className="num">{j.attempts}/{j.maxAttempts}</td><td className="whitespace-nowrap">{dateTime(j.runAt)}</td><td className="max-w-md truncate text-[13px] text-muted">{j.lastError ?? (j.result ? JSON.stringify(j.result) : "")}</td><td>{j.status === "dead" && <form action={retryJobAction}><input type="hidden" name="id" value={j.id} /><Submit className="link text-[13px]" pendingText="…">Retry</Submit></form>}</td></tr>)}
          </tbody></table></div>
        )}
      </Panel>
    </>
  );
}
