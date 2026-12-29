import Link from "next/link";
import { Suspense } from "react";
import { Brand } from "@/components/brand";
import { HeroArt } from "@/components/illustrations";
import { Flash } from "@/components/client";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <aside className="hero hidden flex-col justify-between border-y-0 border-l-0 p-10 lg:flex">
        <Link href="/"><Brand /></Link>
        <div>
          <HeroArt className="mx-auto w-full max-w-sm" />
          <p className="mx-auto mt-10 max-w-sm text-center text-2xl font-semibold leading-snug">The right card for every purchase.</p>
          <p className="mx-auto mt-2 max-w-sm text-center text-ink/70">Offers, credits, and bonuses, tracked in one place.</p>
        </div>
        <p className="text-[12.5px] text-ink/55">Stackwell never asks for card numbers or bank passwords.</p>
      </aside>
      <main id="main" className="mx-auto flex w-full max-w-md flex-col justify-center px-5 py-10">
        <Link href="/" className="mb-8 lg:hidden"><Brand /></Link>
        <Suspense><Flash /></Suspense>
        {children}
      </main>
    </div>
  );
}
