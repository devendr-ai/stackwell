import Link from "next/link";

export default function NotFound() {
  return (
    <main id="main" className="mx-auto max-w-md px-5 py-24 text-center">
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="mt-2 text-muted">That page does not exist, or it belongs to a different account.</p>
      <Link href="/dashboard" className="btn btn-primary mt-6">Go to overview</Link>
    </main>
  );
}
