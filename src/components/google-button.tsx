import { googleEnabled } from "@/lib/google";

/** Text-only button (no third-party logo). Rendered only when Google sign-in is configured. A plain link: the flow starts with a GET. */
export function GoogleButton({ label, next }: { label: string; next?: string | null }) {
  if (!googleEnabled()) return null;
  return (
    <>
      <a href={next ? `/api/auth/google/start?next=${encodeURIComponent(next)}` : "/api/auth/google/start"} className="btn btn-secondary mt-5 w-full">{label}</a>
      <div className="my-4 flex items-center gap-3 text-[12.5px] text-muted" role="separator"><span className="h-px flex-1 bg-line" />or use email<span className="h-px flex-1 bg-line" /></div>
    </>
  );
}
