"use client";
import { useState } from "react";
import type { Redemption } from "@/domain/card-detail";

const usd = (c: number) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

/** "How you redeem your points" picker plus a points-to-dollars calculator. */
export function PointsCalculator({ redemptions, points, unit, programName }: { redemptions: Redemption[]; points: number | null; unit: string; programName: string }) {
  const [pick, setPick] = useState(0);
  const [text, setText] = useState(points ? String(points) : "10000");
  const r = redemptions[pick];
  const pts = Number(text.replace(/[^\d]/g, "")) || 0;
  return (
    <div>
      {points != null && <p className="mb-3 text-sm text-muted">You have <strong className="text-ink">{points.toLocaleString("en-US")} {unit}</strong>, worth about <strong className="text-good">{usd(Math.round(points * r.cpp))}</strong>.</p>}
      {redemptions.length > 1 && (
        <div role="radiogroup" aria-label="How you redeem" className="mb-3 flex flex-wrap gap-1.5">
          {redemptions.map((x, n) => (
            <button key={x.key} type="button" role="radio" aria-checked={n === pick} onClick={() => setPick(n)}
              className={`rounded-full px-3 py-1.5 text-[13px] font-semibold ${n === pick ? "text-white [background:linear-gradient(135deg,#f0683f,#c8401c)]" : "border border-line bg-surface text-muted hover:text-ink"}`}>{x.label} · {x.cpp}¢</button>
          ))}
        </div>
      )}
      <div className="flex items-center gap-2">
        <label className="flex min-w-0 flex-1 items-center rounded-xl border border-line bg-surface-2 px-3 focus-within:border-accent/60">
          <span className="sr-only">{unit}</span>
          <input value={text} onChange={(e) => setText(e.target.value)} inputMode="numeric" className="num min-w-0 flex-1 bg-transparent py-2.5 text-lg font-bold" style={{ outline: "none" }} />
          <span className="text-[13px] text-muted">{unit}</span>
        </label>
        <span className="text-muted" aria-hidden>=</span>
        <output className="num flex-1 rounded-xl bg-good-soft px-3 py-2.5 text-lg font-extrabold text-good" aria-live="polite">{usd(Math.round(pts * r.cpp))}</output>
      </div>
      <p className="mt-2 text-[12.5px] text-muted">{programName} · 1 point = {r.cpp}¢. {r.note}</p>
    </div>
  );
}
