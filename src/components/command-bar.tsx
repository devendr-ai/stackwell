"use client";
import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState, useTransition } from "react";
import { ArrowRight, CornerDownLeft, Search, Sparkles, X } from "lucide-react";
import { quickBestCard, type QuickAnswer, type QuickSuggestion } from "@/app/(app)/quick-actions";
import { CardPhoto } from "./card-photo";

const OPEN_EVENT = "stackwell:open-search";
const money = (c: number) => `$${(c / 100).toFixed(2)}`;

/** Opens the ⌘K bar from anywhere: a button, a fake input, the mobile tab bar. */
export function SearchTrigger({ className = "", children, label = "Find the best card" }: { className?: string; children?: React.ReactNode; label?: string }) {
  return (
    <button type="button" aria-label={label} aria-haspopup="dialog" className={className} onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}>
      {children ?? <><Search className="h-4 w-4" aria-hidden /> <span className="flex-1 text-left">Where are you shopping?</span> <Kbd /></>}
    </button>
  );
}

export function Kbd() {
  return <kbd className="hidden rounded-md border border-line bg-surface-2 px-1.5 py-0.5 font-sans text-[11px] font-medium text-muted sm:inline">⌘K</kbd>;
}

function CardFace({ image, name, issuer, last4 }: { image: string | null; name: string; issuer: string; last4: string | null }) {
  const art = (
    <div className="relative w-full overflow-hidden rounded-2xl p-4 text-white" style={{ aspectRatio: "1.586", background: "linear-gradient(135deg, #f0683f, #8f2a12)" }}>
      <div className="text-[11px] font-semibold uppercase tracking-[0.14em] opacity-90">{issuer}</div>
      <div className="absolute bottom-4 left-4 right-4"><div className="num text-[13px] tracking-[0.18em] opacity-90">•••• {last4 || "••••"}</div><div className="truncate font-semibold">{name}</div></div>
    </div>
  );
  return image ? <CardPhoto src={image} alt={`${issuer} ${name} card`} className="w-full" fallback={art} /> : art;
}

/**
 * ⌘K "which card?" bar. Type a store or category; the best card in the wallet flips into view with the math.
 * Read-only: it only calls quickBestCard. Keyboard: ⌘K / Ctrl+K opens, ↑↓ pick a suggestion, Enter chooses, Esc closes.
 */
export function CommandBar() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [suggestions, setSuggestions] = useState<QuickSuggestion[]>([]);
  const [answer, setAnswer] = useState<QuickAnswer | null>(null);
  const [active, setActive] = useState(0);
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const seq = useRef(0);
  const picked = useRef<string | null>(null);
  const listId = useId();

  const show = useCallback(() => { returnFocus.current = document.activeElement as HTMLElement | null; setOpen(true); }, []);
  const close = useCallback(() => { setOpen(false); returnFocus.current?.focus?.(); }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); if (open) close(); else show(); } };
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_EVENT, show);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener(OPEN_EVENT, show); };
  }, [open, show, close]);

  useEffect(() => { if (open) setTimeout(() => input.current?.focus(), 0); }, [open]);

  const run = useCallback((text: string, pick?: QuickSuggestion) => {
    const n = ++seq.current;
    start(async () => {
      const res = await quickBestCard(text, pick ? { kind: pick.kind, id: pick.id } : undefined);
      if (n !== seq.current) return; // a newer query won
      if (!pick) setSuggestions(res.suggestions);
      setAnswer(res.answer);
      setActive(0);
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    if (!q.trim() || q === picked.current) return;
    const t = setTimeout(() => run(q), 180);
    return () => clearTimeout(t);
  }, [q, open, run]);

  const choose = (s: QuickSuggestion) => { picked.current = s.label; setQ(s.label); setSuggestions([]); run(s.label, s); };

  if (!open) return null;
  const best = answer?.cards[0];
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/35 px-3 pt-[8vh] backdrop-blur-[2px] motion-safe:animate-[fade-in_.15s_ease-out]" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div role="dialog" aria-modal="true" aria-label="Find the best card" className="w-full max-w-xl overflow-hidden rounded-3xl border border-line bg-surface shadow-[0_30px_80px_-20px_rgb(60_20_5/0.45)] motion-safe:animate-[pop-in_.18s_cubic-bezier(.2,.9,.3,1.2)]"
        onKeyDown={(e) => {
          if (e.key === "Escape") { e.preventDefault(); close(); }
          if (e.key === "Tab") { // keep focus inside the dialog
            const f = [...e.currentTarget.querySelectorAll<HTMLElement>("input,button,a[href]")];
            if (!f.length) return;
            if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
            else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
          }
        }}>
        <div className="flex items-center gap-3 border-b border-line px-5 py-4">
          <Search className="h-5 w-5 shrink-0 text-accent" aria-hidden />
          <input ref={input} value={q} onChange={(e) => { setQ(e.target.value); if (!e.target.value.trim()) { seq.current++; setSuggestions([]); setAnswer(null); } }} placeholder="Where are you shopping? Try Whole Foods, Delta, gas…" aria-label="Store or category"
            role="combobox" aria-expanded={suggestions.length > 0} aria-controls={listId} aria-activedescendant={suggestions.length ? `${listId}-${active}` : undefined} autoComplete="off"
            className="min-w-0 flex-1 bg-transparent text-[17px] outline-none placeholder:text-muted/80 focus-visible:outline-none"
            onKeyDown={(e) => {
              if (e.key === "ArrowDown" && suggestions.length) { e.preventDefault(); setActive((a) => (a + 1) % suggestions.length); }
              if (e.key === "ArrowUp" && suggestions.length) { e.preventDefault(); setActive((a) => (a - 1 + suggestions.length) % suggestions.length); }
              if (e.key === "Enter" && suggestions[active]) { e.preventDefault(); choose(suggestions[active]); }
            }} />
          {pending && <span aria-hidden className="h-4 w-4 animate-spin rounded-full border-2 border-accent/30 border-t-accent" />}
          <button type="button" onClick={close} aria-label="Close" className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-ink"><X className="h-4 w-4" /></button>
        </div>

        {suggestions.length > 0 && (
          <ul id={listId} role="listbox" aria-label="Suggestions" className="max-h-56 overflow-y-auto border-b border-line p-2">
            {suggestions.map((s, i) => (
              <li key={s.kind + s.id} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
                <button type="button" tabIndex={-1} onMouseEnter={() => setActive(i)} onClick={() => choose(s)} className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left ${i === active ? "bg-accent-soft" : ""}`}>
                  {s.logo
                    // eslint-disable-next-line @next/next/no-img-element -- favicon from a public logo service, not optimized through our server
                    ? <img src={s.logo} alt="" className="h-8 w-8 rounded-lg bg-white object-contain p-0.5" referrerPolicy="no-referrer" />
                    : <span aria-hidden className="icon-tile grid h-8 w-8 place-items-center rounded-lg"><Sparkles className="h-4 w-4" /></span>}
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium">{s.label}</span><span className="block truncate text-[12.5px] text-muted">{s.sub}</span></span>
                  {i === active && <CornerDownLeft className="h-4 w-4 text-muted" aria-hidden />}
                </button>
              </li>
            ))}
          </ul>
        )}

        <div aria-live="polite" aria-atomic="true">
          {best && answer ? (
            <div className="p-5">
              <div className="grid items-center gap-5 sm:grid-cols-[200px_1fr]">
                <div key={best.cardId + answer.where} className="flip-in [perspective:900px]"><CardFace image={best.image} name={best.name} issuer={best.issuer} last4={best.last4} /></div>
                <div className="min-w-0">
                  <div className="text-[12px] font-semibold uppercase tracking-wider text-muted">Best card for {answer.where}</div>
                  <div className="mt-0.5 truncate text-xl font-bold">{best.name}</div>
                  <div className="mt-2 flex items-baseline gap-2"><span className="display num text-4xl font-bold text-good">{best.rateLabel}</span><span className="text-sm text-muted">{best.effectivePct.toFixed(1)}% back · {money(best.valueCents)} on $100</span></div>
                  <div className="mt-1 text-[13px] text-muted">Earns on {best.ruleLabel}</div>
                </div>
              </div>
              {answer.basisNote && <p className="mt-3 rounded-lg bg-info-soft px-3 py-2 text-[13px] text-info">{answer.basisNote}</p>}
              {answer.guessed && <p className="mt-3 rounded-lg bg-warn-soft px-3 py-2 text-[13px] text-warn">We don&apos;t recognize “{answer.query}”, so this uses the Everything else category.</p>}
              {answer.offers.length > 0 && (
                <div className="mt-4 rounded-2xl bg-good-soft/60 p-3">
                  <div className="text-[12px] font-semibold uppercase tracking-wider text-good">Offers at {answer.where}</div>
                  <ul className="mt-1.5 space-y-1.5 text-sm">{answer.offers.map((o, i) => (
                    <li key={i}><span className="font-semibold text-good">{o.reward}</span> <span className="text-muted">· {o.cards.map((c) => `${c.name}${c.added ? " (added)" : ""}`).join(", ")}</span></li>
                  ))}</ul>
                  <Link href={`/offers?q=${encodeURIComponent(answer.offers[0].merchant)}`} onClick={close} className="mt-1.5 inline-flex items-center gap-1 text-[13px] font-medium text-accent">See these offers <ArrowRight className="h-3.5 w-3.5" /></Link>
                </div>
              )}
              {answer.cards.length > 1 && (
                <ol className="mt-4 space-y-1.5 border-t border-line pt-3 text-sm">
                  {answer.cards.slice(1).map((c, i) => <li key={c.cardId} className="flex items-center gap-2"><span className="w-5 text-muted">{i + 2}.</span><span className="min-w-0 flex-1 truncate">{c.name}</span><span className="num text-muted">{c.rateLabel} · {money(c.valueCents)}</span></li>)}
                </ol>
              )}
              <Link href={answer.merchantName ? `/recommend?merchant=${encodeURIComponent(answer.merchantName)}` : `/recommend?category=${answer.category}`} onClick={close} className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-accent">See the full breakdown <ArrowRight className="h-4 w-4" /></Link>
            </div>
          ) : answer && !best ? (
            <p className="p-5 text-sm text-muted">Add an active card to your wallet to get an answer. <Link href="/accounts/add" onClick={close} className="link">Add account</Link></p>
          ) : !q ? (
            <div className="p-5 text-sm text-muted"><p>Type a store or a category. Stackwell picks the card in your wallet that earns the most, using your point valuations and activated offers.</p></div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
