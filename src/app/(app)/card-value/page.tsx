import { VerdictStamp } from "@/components/verdict-stamp";
import { verdictOf } from "@/domain/card-detail";
import Link from "next/link";
import { Scale } from "lucide-react";
import { CardArt } from "@/components/card-art";
import { Badge, Empty, PageHeader, Progress, Stat } from "@/components/ui";
import { BASELINE_PCT } from "@/domain/card-value";
import { dateShort, inDays, money0 } from "@/lib/format";
import { requireUser } from "@/lib/session";
import { cardValues, type CardValueRow } from "@/services/card-value";

export const metadata = { title: "Card value & renewals" };

const VERDICT: Record<CardValueRow["verdict"], { tone: "good" | "warn" | "danger" | "neutral"; label: string }> = {
  keep: { tone: "good", label: "Pays for itself" }, close: { tone: "warn", label: "Close to break-even" }, review: { tone: "danger", label: "Not earning its fee" }, too_early: { tone: "neutral", label: "Too early to tell" }, no_fee: { tone: "neutral", label: "No annual fee" },
};

function advice(c: CardValueRow): string {
  const when = c.renewsOn ? `before it renews ${dateShort(c.renewsOn)}` : "before the fee posts";
  if (c.verdict === "keep") return `Ahead by ${money0(c.gotBackCents - c.feeCents)} over the fee. Keep it.`;
  if (c.verdict === "too_early") return `Only ${c.daysOfData} days of activity on file. Check again once more history syncs.`;
  if (c.verdict === "close") return `${money0(c.gapCents)} short of the fee. Use the credits you have left ${when}, and it likely pays for itself.`;
  const dg = c.downgrades.find((d) => !d.held) ?? c.downgrades[0];
  return `${money0(c.gapCents)} short of the fee. ${when[0].toUpperCase()}${when.slice(1)}, ask ${c.issuerName} for a retention offer${dg ? `, or ask to switch it to the ${dg.name}${dg.held ? " (you already have one)" : ""}, which keeps the account open` : ""}. Cancelling is the last step: keeping your oldest cards open helps your credit history.${dg?.note ? ` ${dg.note}` : ""}`;
}

export default async function CardValuePage() {
  const user = await requireUser();
  const rows = await cardValues(user.id);
  const fee = rows.filter((r) => r.feeCents > 0);
  const free = rows.filter((r) => r.feeCents <= 0);
  const fees = fee.reduce((s, r) => s + r.feeCents, 0);
  const back = fee.reduce((s, r) => s + r.gotBackCents, 0);
  const review = fee.filter((r) => r.verdict === "review" || r.verdict === "close").length;

  return (
    <>
      <PageHeader icon={<Scale />} title="Card value & renewals" sub={`What each card gave back over the last 12 months, compared with its annual fee. Rewards count only above what a no-fee ${BASELINE_PCT}% card would have earned.`} actions={<Link href="/wallet" className="btn btn-secondary">Wallet</Link>} />
      {fee.length === 0 ? <Empty art="cards" title="No cards with an annual fee">Nothing to weigh up: every active card in your wallet is free to keep.</Empty> : (
        <>
          <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <Stat label="Annual fees" value={money0(fees)} sub={`${fee.length} card${fee.length === 1 ? "" : "s"}`} />
            <Stat label="Got back" value={money0(back)} tone={back >= fees ? "good" : undefined} sub="last 12 months" />
            <Stat label="Net" value={money0(back - fees)} tone={back >= fees ? "good" : "danger"} sub="got back − fees" />
            <Stat label="To review" value={review} tone={review ? "warn" : "good"} sub="before renewal" />
          </div>
          <ul className="space-y-4">{fee.map((c) => {
            const v = VERDICT[c.verdict];
            return (
              <li key={c.cardId} className="card p-5">
                <div className="relative flex flex-wrap items-start gap-4">
                  <div className="absolute right-0 top-0 hidden sm:block"><VerdictStamp verdict={verdictOf(c)} size={76} /></div>
                  <Link href={`/wallet/${c.cardId}`} className="w-[120px] shrink-0"><CardArt id={c.catalogCardId} name={c.name} issuer={c.issuerName} last4={c.last4} size="fluid" /></Link>
                  <div className="w-full min-w-0 sm:w-auto sm:flex-1 sm:pr-24">
                    <div className="flex flex-wrap items-center gap-2"><h2 className="display text-xl font-bold">{c.name}</h2><Badge tone={v.tone}>{v.label}</Badge></div>
                    <div className="text-sm text-muted">{money0(c.feeCents)} annual fee{c.renewsOn ? ` · renews ${dateShort(c.renewsOn)} (${inDays(c.daysToRenewal)})` : " · renewal date not set"}</div>
                    <div className="mt-3"><Progress pct={Math.min(100, (c.gotBackCents / c.feeCents) * 100)} tone={c.verdict === "keep" ? "good" : c.verdict === "close" ? "warn" : "danger"} label={`${c.name} value against fee`} /></div>
                    <div className="num mt-1 text-sm"><strong>{money0(c.gotBackCents)}</strong> back of the {money0(c.feeCents)} fee</div>
                    <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
                      <div className="rounded-xl bg-surface-2 px-2 py-2"><dd className="num font-bold">{money0(c.creditsCents)}</dd><dt className="text-[12px] text-muted">Credits used</dt></div>
                      <div className="rounded-xl bg-surface-2 px-2 py-2"><dd className="num font-bold">{money0(c.offerSavingsCents)}</dd><dt className="text-[12px] text-muted">Offer savings</dt></div>
                      <div className="rounded-xl bg-surface-2 px-2 py-2"><dd className={`num font-bold ${c.extraRewardsCents < 0 ? "text-danger" : ""}`}>{c.extraRewardsCents < 0 ? "−" : ""}{money0(Math.abs(c.extraRewardsCents))}</dd><dt className="text-[12px] text-muted">Rewards vs {BASELINE_PCT}% card</dt></div>
                    </dl>
                    <p className="mt-3 text-[14.5px]">{advice(c)}</p>
                    <details className="mt-2 text-sm">
                      <summary className="link cursor-pointer text-[13px]">How this was worked out</summary>
                      <ul className="mt-2 space-y-1 text-[13px] text-muted">
                        <li>Since {dateShort(c.from)}: {money0(c.spendCents)} of purchases earned {money0(c.earnedCents)} in rewards at your point valuations. A no-fee {BASELINE_PCT}% card would have earned {money0(c.baselineCents)}.</li>
                        <li>Credits: statement credits found in your card activity, or the benefit use you recorded, whichever is larger.{c.creditItems.length ? ` Found: ${c.creditItems.slice(0, 6).map((x) => `${x.name} ${money0(x.amountCents)}`).join(", ")}${c.creditItems.length > 6 ? "…" : ""}.` : ""}</li>
                        <li>Offer savings: offer credits on this card. Points from welcome bonuses are not counted.</li>
                      </ul>
                    </details>
                  </div>
                </div>
              </li>);
          })}</ul>
        </>
      )}
      {free.length > 0 && (
        <section className="mt-6 card p-5">
          <h2 className="font-semibold">No annual fee</h2>
          <p className="text-sm text-muted">Free to keep. Older accounts help your credit history, so these are usually best left open.</p>
          <ul className="mt-2 flex flex-wrap gap-2 text-sm">{free.map((c) => <li key={c.cardId} className="rounded-full bg-surface-2 px-3 py-1">{c.name}{c.last4 ? ` ••${c.last4}` : ""}</li>)}</ul>
        </section>
      )}
    </>
  );
}
