import Link from "next/link";
import { Suspense } from "react";
import { Flash } from "@/components/client";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main id="main" className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-5 py-10">
      <Link href="/" className="mb-6 text-sm font-semibold tracking-wide text-accent">STACKWELL</Link>
      <Suspense>
        <Flash />
      </Suspense>
      {children}
    </main>
  );
}
