"use client";
import { useState, type ReactNode } from "react";

export interface StackCard { id: string; label: string; art: ReactNode; details: ReactNode }

/**
 * Wallet as a physical card stack (Apple Wallet style). Each card shows its top strip; choosing one reveals it
 * in full and shows its details beside the stack (below it on phones). Margins in % are relative to the
 * stack's width, so a card's height is 63% (1 / 1.586) of it.
 */
export function WalletStack({ cards }: { cards: StackCard[] }) {
  const [sel, setSel] = useState(0);
  const current = cards[sel] ?? cards[0];
  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,420px)_1fr]">
      <ul aria-label="Your cards" className="mx-auto w-full max-w-[420px] pb-2">
        {cards.map((c, i) => (
          <li key={c.id} className="relative transition-[margin] duration-500 ease-[cubic-bezier(.2,.8,.2,1)]" style={{ marginTop: i === 0 ? 0 : i === sel + 1 ? "14px" : "calc(-63.05% + 60px)", zIndex: i }}>
            <button type="button" onClick={() => setSel(i)} aria-pressed={i === sel} aria-label={c.label}
              className={`block w-full rounded-2xl text-left transition-transform duration-300 hover:-translate-y-1.5 focus-visible:-translate-y-1.5 ${i === sel ? "-translate-y-1" : ""}`}>
              {c.art}
            </button>
          </li>
        ))}
      </ul>
      <div key={current.id} className="rise lg:sticky lg:top-8" aria-live="polite">{current.details}</div>
    </div>
  );
}
