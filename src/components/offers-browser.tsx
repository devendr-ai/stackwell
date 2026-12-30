"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { BadgeCheck, ExternalLink, Search, X } from "lucide-react";
import { deleteOfferAction, offerStatusAction } from "@/app/(app)/actions";
import { Submit } from "@/components/client";
import { LogoImg } from "@/components/logo-img";

export interface BrowserItem { id: string; cardId: string; cardName: string; state: "available" | "activated" | "used" | "expired"; source: string; addUrl: string | null; addLabel: string | null; savedCents: number | null; usedOn: string | null }
export interface BrowserGroup {
  key: string; merchant: string; logo: string | null; reward: string; reason: string | null; tier: "history" | "brand" | "other"; expiresOn: string | null; terms: string | null;
  minSpendCents: number | null; progress: { spentCents: number; pct: number | null; qualified: boolean; earnedCents: number; purchases: number } | null; items: BrowserItem[];
}

type Filter = "foryou" | "all" | "notadded" | "added" | "ending" | "used";
const FILTERS: [Filter, string][] = [["foryou", "For you"], ["all", "All open"], ["notadded", "Not added"], ["added", "Added"], ["ending", "Ending in 7 days"], ["used", "Used & expired"]];
const PAGE = 30;
const money = (c: number) => `$${(c / 100).toFixed(c % 100 ? 2 : 0)}`;
const short = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

function letter(name: string) {
  let h = 0; for (const ch of name) h = (h * 33 + ch.charCodeAt(0)) % 360;
  return <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-[15px] font-bold text-white" style={{ background: `linear-gradient(135deg, hsl(${h} 70% 52%), hsl(${(h + 40) % 360} 70% 38%))` }}>{name.trim().charAt(0).toUpperCase() || "?"}</span>;
}

function Tile({ g, today, back }: { g: BrowserGroup; today: string; back: string }) {
  const open = g.items.filter((i) => i.state === "available" || i.state === "activated");
  const added = g.items.filter((i) => i.state === "activated").length;
  const saved = g.items.find((i) => i.savedCents);
  const ending = g.expiresOn && g.expiresOn >= today && Date.parse(g.expiresOn) - Date.parse(today) <= 7 * 86400000;
  return (
    <li className="card card-hover flex flex-col p-5">
      <div className="flex items-start gap-3">
        {g.logo ? <LogoImg src={g.logo} alt={`${g.merchant} logo`} className="h-11 w-11 rounded-xl" fallback={letter(g.merchant)} /> : letter(g.merchant)}
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14px] font-semibold text-muted">{g.merchant}</div>
          <div className="display text-xl font-bold leading-tight text-good">{g.reward}</div>
        </div>
        {ending && <span className="shrink-0 rounded-full bg-warn-soft px-2 py-0.5 text-[11.5px] font-semibold text-warn">ends {short(g.expiresOn!)}</span>}
      </div>
      {g.reason && <div className="mt-2 text-[12.5px] font-medium text-accent">{g.reason}</div>}
      {saved ? <div className="mt-2 inline-flex w-fit items-center gap-1.5 rounded-full bg-good-soft px-2.5 py-1 text-[12.5px] font-semibold text-good"><BadgeCheck className="h-3.5 w-3.5" /> Credit posted {money(saved.savedCents!)}</div>
        : g.progress && g.minSpendCents ? (
          <div className="mt-2">
            <div className="h-2 overflow-hidden rounded-full bg-surface-2"><div className={`h-full rounded-full ${g.progress.qualified ? "bg-good" : "bg-warn"}`} style={{ width: `${Math.min(100, g.progress.pct ?? 0)}%` }} /></div>
            <div className="mt-1 text-[12.5px] text-muted">{g.progress.qualified ? <span className="font-semibold text-good">Qualified: {money(g.progress.earnedCents)} credit expected</span> : `Spent ${money(g.progress.spentCents)} of ${money(g.minSpendCents)}`}</div>
          </div>
        ) : null}
      <div className="mt-2 text-[12.5px] text-muted">{g.items.length > 1 ? `On ${g.items.length} cards · ${added ? `added on ${added}` : "not added yet"}` : added ? "Added" : open.length ? "Not added yet" : g.items[0].state === "used" ? "Used" : "Expired"}{g.expiresOn && !ending ? ` · ends ${short(g.expiresOn)}` : ""}</div>
      <details className="group mt-auto pt-3">
        <summary className="cursor-pointer list-none text-[13px] font-medium text-accent [&::-webkit-details-marker]:hidden"><span className="group-open:hidden">Cards and actions ›</span><span className="hidden group-open:inline">Hide</span></summary>
        <ul className="mt-2 divide-y divide-line rounded-xl border border-line text-[13px]">{g.items.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
            <span className="min-w-0 flex-1 truncate">{i.cardName}</span>
            <span className={`rounded-full px-2 py-0.5 text-[11.5px] font-semibold ${i.state === "activated" ? "bg-good-soft text-good" : i.state === "available" ? "bg-warn-soft text-warn" : "bg-surface-2 text-muted"}`}>{i.state === "activated" ? "Added" : i.state === "available" ? "Not added" : i.state === "used" ? "Used" : "Expired"}</span>
            {i.state === "available" && i.addUrl && <a href={i.addUrl} target="_blank" rel="noopener noreferrer" className="btn btn-primary btn-sm">Add at {i.addLabel} <ExternalLink className="h-3 w-3" /></a>}
            {i.source === "manual" && i.state === "available" && <form action={offerStatusAction}><input type="hidden" name="id" value={i.id} /><input type="hidden" name="status" value="activated" /><input type="hidden" name="_back" value={back} /><Submit className="btn btn-secondary btn-sm">Mark added</Submit></form>}
            {i.state === "activated" && <form action={offerStatusAction}><input type="hidden" name="id" value={i.id} /><input type="hidden" name="status" value="used" /><input type="hidden" name="_back" value={back} /><Submit className="btn btn-ghost btn-sm">Mark used</Submit></form>}
            {i.source === "manual" && <form action={deleteOfferAction}><input type="hidden" name="id" value={i.id} /><input type="hidden" name="_back" value={back} /><Submit className="btn btn-ghost btn-sm" confirm="Delete this offer?">Delete</Submit></form>}
          </li>))}
        </ul>
        {g.terms && <p className="mt-2 text-[12.5px] text-muted">{g.terms}</p>}
      </details>
    </li>
  );
}

/** Offers list with instant search, filters and a card picker. The same offer on several cards is one tile. */
export function OffersBrowser({ groups, cards, initialQ, today }: { groups: BrowserGroup[]; cards: { id: string; name: string }[]; initialQ: string; today: string }) {
  const [q, setQ] = useState(initialQ);
  const [filter, setFilter] = useState<Filter>("foryou");
  const [card, setCard] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const input = useRef<HTMLInputElement>(null);

  // The phone header's search button focuses this field on the Offers page.
  useEffect(() => {
    const focus = () => { input.current?.focus(); input.current?.scrollIntoView({ block: "center", behavior: "smooth" }); };
    window.addEventListener("stackwell:focus-offer-search", focus);
    return () => window.removeEventListener("stackwell:focus-offer-search", focus);
  }, []);

  const isOpen = (g: BrowserGroup) => g.items.some((i) => i.state === "available" || i.state === "activated");
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return groups.filter((g) => {
      if (card && !g.items.some((i) => i.cardId === card)) return false;
      if (needle) return `${g.merchant} ${g.reward} ${g.items.map((i) => i.cardName).join(" ")} ${g.terms ?? ""}`.toLowerCase().includes(needle) && (isOpen(g) || filter === "used");
      if (filter === "used") return !isOpen(g);
      if (!isOpen(g)) return false;
      if (filter === "foryou") return g.tier !== "other";
      if (filter === "notadded") return g.items.some((i) => i.state === "available");
      if (filter === "added") return g.items.some((i) => i.state === "activated");
      if (filter === "ending") return !!g.expiresOn && g.expiresOn >= today && Date.parse(g.expiresOn) - Date.parse(today) <= 7 * 86400000;
      return true;
    });
  }, [groups, q, filter, card, today]);

  return (
    <section aria-label="Offers">
      <div className="sticky top-14 z-10 -mx-4 mb-4 space-y-3 bg-bg/90 px-4 pb-3 pt-2 backdrop-blur lg:top-0 lg:mx-0 lg:px-0">
        <div className="flex items-center gap-2 rounded-2xl border border-line bg-surface px-4 py-2.5 shadow-sm focus-within:border-accent/60" role="search">
          <Search className="h-4 w-4 shrink-0 text-muted" aria-hidden />
          <label htmlFor="offer-search" className="sr-only">Search offers</label>
          <input ref={input} id="offer-search" value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE); }} placeholder="Search offers: store, reward or card" className="min-w-0 flex-1 bg-transparent text-[15px]" style={{ outline: "none" }} autoComplete="off" />
          {q && <button type="button" onClick={() => { setQ(""); setLimit(PAGE); }} aria-label="Clear search" className="grid h-7 w-7 place-items-center rounded-full text-muted hover:bg-surface-2"><X className="h-4 w-4" /></button>}
          {cards.length > 1 && (
            <select value={card} onChange={(e) => { setCard(e.target.value); setLimit(PAGE); }} aria-label="Card" className="max-w-[40%] rounded-lg border border-line bg-surface-2 px-2 py-1 text-[13px]">
              <option value="">All cards</option>{cards.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          )}
        </div>
        <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] lg:mx-0 lg:flex-wrap lg:px-0">
          {FILTERS.map(([k, l]) => (
            <button key={k} type="button" onClick={() => { setFilter(k); setQ(""); setLimit(PAGE); }} aria-pressed={!q && filter === k}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-semibold ${!q && filter === k ? "text-white [background:linear-gradient(135deg,#f0683f,#c8401c)]" : "border border-line bg-surface text-muted hover:text-ink"}`}>{l}</button>
          ))}
        </div>
        <p className="text-[13px] text-muted" aria-live="polite">{list.length} offer{list.length === 1 ? "" : "s"}{q ? ` matching “${q}”` : filter === "foryou" ? " at stores you shop at or popular brands" : ""}</p>
      </div>
      {list.length === 0 ? <p className="py-10 text-center text-sm text-muted">{q ? "No offers match. Try another store name." : "Nothing in this view."}</p> : (
        <>
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{list.slice(0, limit).map((g) => <Tile key={g.key} g={g} today={today} back="/offers" />)}</ul>
          {list.length > limit && <button type="button" onClick={() => setLimit((n) => n + PAGE)} className="btn btn-secondary mt-4 w-full">Show more ({list.length - limit} left)</button>}
        </>
      )}
    </section>
  );
}
