export default function Loading() {
  return (
    <div role="status" aria-live="polite" className="animate-pulse space-y-4">
      <span className="sr-only">Loading…</span>
      <div className="h-8 w-56 rounded-lg bg-line/60" />
      <div className="grid gap-3 sm:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="h-24 rounded-xl bg-line/40" />)}</div>
      <div className="h-64 rounded-xl bg-line/40" />
    </div>
  );
}
