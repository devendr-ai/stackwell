/**
 * Standalone job worker. Use with real Postgres (DATABASE_URL) and JOBS_INPROCESS=false on the web process.
 * Embedded PGlite allows a single process only, so in development the web process runs jobs itself.
 */
import { tick } from "../src/jobs/handlers";

if (!process.env.DATABASE_URL) { console.error("The worker needs DATABASE_URL. In development, jobs run inside `npm run dev`."); process.exit(1); }
const INTERVAL_MS = Number(process.env.WORKER_INTERVAL_MS ?? 30_000);
let stopping = false;
process.on("SIGTERM", () => { stopping = true; });
process.on("SIGINT", () => { stopping = true; });

(async () => {
  console.log(`[worker] started, interval ${INTERVAL_MS}ms`);
  while (!stopping) {
    try { const r = await tick(); if (r.claimed || r.scheduled) console.log("[worker]", JSON.stringify(r)); } catch (e) { console.error("[worker] tick failed", e); }
    await new Promise((r) => setTimeout(r, INTERVAL_MS));
  }
  console.log("[worker] stopped");
  process.exit(0);
})();
