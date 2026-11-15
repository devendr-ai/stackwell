import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, BadgeCheck, Gift, ShieldCheck, Sparkles, Tag, TrendingUp } from "lucide-react";
import { Brand } from "@/components/brand";
import { CardFan, SHOWCASE } from "@/components/card-fan";
import { CategoryIcon } from "@/components/visuals";
import { currentUser } from "@/lib/session";

const FEATURES = [
  [Sparkles, "Best card, every purchase", "Type a store or pick a category. See which of your cards earns the most, with the math shown."],
  [Tag, "Every offer in one place", "Track card-linked offers, what is activated, minimum spend, and what expires this week."],
  [Gift, "Never waste a credit", "See what is left on each statement credit, when it resets, and get reminded before it does."],
  [TrendingUp, "Know what your wallet is worth", "Rewards earned, credits used, fees paid, and the net value of every card you hold."],
] as const;

export default async function Landing() {
  if (await currentUser()) redirect("/dashboard");
  return (
    <main id="main">
      <section className="hero">
        <div className="mx-auto max-w-6xl px-5 pb-16 pt-6 sm:pb-24">
          <div className="flex items-center justify-between">
            <Brand />
            <div className="flex gap-2"><Link href="/login" className="btn text-white hover:bg-white/10">Sign in</Link><Link href="/signup" className="btn bg-white text-[#0b1030] hover:bg-white/90">Get started</Link></div>
          </div>
          <div className="mt-14 grid items-center gap-12 lg:grid-cols-[1.1fr_1fr]">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-[13px] font-medium text-white/90"><BadgeCheck className="h-4 w-4 text-[#6ee7c5]" /> No card numbers. No bank passwords.</div>
              <h1 className="mt-5 text-4xl font-bold leading-[1.08] sm:text-6xl">Earn more from the cards you already have.</h1>
              <p className="mt-5 max-w-xl text-lg text-white/75">Stackwell tells you which card to use, keeps track of your offers and credits, and shows what your wallet is really worth.</p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link href="/signup" className="btn bg-white px-5 text-base text-[#0b1030] hover:bg-white/90">Create free account <ArrowRight className="h-4 w-4" /></Link>
                <Link href="/login" className="btn border border-white/25 px-5 text-base text-white hover:bg-white/10">Sign in</Link>
              </div>
            </div>
            <div className="relative">
              <CardFan cards={SHOWCASE} />
              <div className="mx-auto mt-8 max-w-sm rounded-2xl bg-white/95 p-4 text-[#0d1226] shadow-2xl">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#3b4cf5]">Example · Best card for groceries</div>
                <div className="mt-2 flex items-center gap-3">
                  <CategoryIcon id="groceries" size="lg" />
                  <div className="min-w-0 flex-1"><div className="font-semibold">Gold Card</div><div className="text-[13px] text-[#5a6382]">4x points on $120</div></div>
                  <div className="text-right"><div className="num text-2xl font-bold text-[#06956f]">$5.76</div><div className="text-[12px] text-[#5a6382]">4.8% back</div></div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-16">
        <h2 className="text-center text-3xl font-bold">Everything your cards can do, in one view</h2>
        <ul className="mt-10 grid gap-5 sm:grid-cols-2">
          {FEATURES.map(([Icon, t, d]) => (
            <li key={t} className="card flex gap-4 p-6">
              <span aria-hidden className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent"><Icon className="h-6 w-6" /></span>
              <div><h3 className="text-lg font-semibold">{t}</h3><p className="mt-1 text-muted">{d}</p></div>
            </li>
          ))}
        </ul>
        <div className="card mt-5 flex flex-wrap items-center gap-4 p-6">
          <span aria-hidden className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-good-soft text-good"><ShieldCheck className="h-6 w-6" /></span>
          <div className="min-w-0 flex-1"><h3 className="text-lg font-semibold">Honest about your data</h3><p className="mt-1 text-muted">Every number shows where it came from: entered by you, simulated, or synced. You can export or delete everything at any time.</p></div>
          <Link href="/signup" className="btn btn-primary px-5">Get started</Link>
        </div>
        <p className="mx-auto mt-10 max-w-3xl text-center text-[13px] text-muted">Stackwell is an independent tool. It is not affiliated with, endorsed by, or sponsored by any card issuer or network. Card names are used only to identify products, and card images are our own illustrations, not issuer artwork. Reward values are estimates, not financial advice.</p>
      </section>
    </main>
  );
}
