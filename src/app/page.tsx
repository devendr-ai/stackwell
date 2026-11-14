import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/session";

const FEATURES = [
  ["Best card for every purchase", "Pick a merchant or category and see which card earns the most, with the math and assumptions shown."],
  ["Offers in one place", "Track card-linked offers, activation status, minimum spend, and expiry across every card."],
  ["Credits and bonuses, on time", "See what is left on each statement credit, when it resets, and how far along a welcome bonus is."],
  ["Honest about data", "Every number shows where it came from: entered by you, simulated, or synced. Unverified card terms are labeled."],
];

export default async function Landing() {
  if (await currentUser()) redirect("/dashboard");
  return (
    <main id="main" className="mx-auto max-w-5xl px-5 py-12 sm:py-20">
      <div className="text-sm font-semibold tracking-wide text-accent">STACKWELL</div>
      <h1 className="mt-3 max-w-3xl text-4xl font-semibold sm:text-5xl">Get full value from the cards already in your wallet.</h1>
      <p className="mt-4 max-w-2xl text-lg text-muted">Stackwell keeps your cards, offers, credits, and bonuses in one place and tells you which card to use, without ever asking for a card number or a bank password.</p>
      <div className="mt-7 flex flex-wrap gap-3">
        <Link href="/signup" className="btn btn-primary">Create an account</Link>
        <Link href="/login" className="btn btn-secondary">Sign in</Link>
      </div>
      <ul className="mt-14 grid gap-4 sm:grid-cols-2">
        {FEATURES.map(([t, d]) => (
          <li key={t} className="rounded-xl border border-line bg-surface p-5">
            <h2 className="font-semibold">{t}</h2>
            <p className="mt-1 text-sm text-muted">{d}</p>
          </li>
        ))}
      </ul>
      <p className="mt-10 max-w-2xl text-[13px] text-muted">Stackwell is an independent tool. It is not affiliated with, endorsed by, or sponsored by any card issuer or network. Card names are used only to identify products. Reward values are estimates, not financial advice.</p>
    </main>
  );
}
