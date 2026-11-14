/** Starts the in-process job ticker. Disable with JOBS_INPROCESS=false when a separate worker or external cron drives jobs. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // Serverless functions are frozen between requests, so an interval timer is unreliable there.
  // On Vercel, jobs are driven by the cron route and by the after-response tick in the app layout.
  if (process.env.JOBS_INPROCESS === "false" || process.env.VERCEL) return;
  const g = globalThis as unknown as { __stackwellTicker?: ReturnType<typeof setInterval>; __stackwellTicking?: boolean };
  if (g.__stackwellTicker) return;
  const run = async () => {
    if (g.__stackwellTicking) return;
    g.__stackwellTicking = true;
    try {
      const { tick } = await import("@/jobs/handlers");
      await tick();
    } catch (e) {
      console.error("[jobs] tick failed", e);
    } finally {
      g.__stackwellTicking = false;
    }
  };
  g.__stackwellTicker = setInterval(run, 60_000);
  setTimeout(run, 5_000);
}
