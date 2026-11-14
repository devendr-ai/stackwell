"use client";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div role="alert" className="mx-auto max-w-lg rounded-xl border border-danger/30 bg-danger-soft p-6 text-center">
      <h1 className="text-lg font-semibold text-danger">This page could not load</h1>
      <p className="mt-1 text-sm">Your data has not been changed. Try again, and if it keeps happening, check Connections for a failing sync.</p>
      {error.digest && <p className="mt-2 font-mono text-[12px] text-muted">Reference: {error.digest}</p>}
      <button onClick={reset} className="btn btn-secondary mt-4">Try again</button>
    </div>
  );
}
