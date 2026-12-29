"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

const reduced = () => typeof window !== "undefined" && (window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.reduceMotion !== undefined);
const useIso = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** A dollar amount that counts up from zero once on mount. Server-rendered with the final value; no motion for people who ask for less. */
export function CountUp({ cents, className = "" }: { cents: number; className?: string }) {
  const [shown, setShown] = useState(cents);
  useIso(() => {
    if (reduced() || cents <= 0 || document.visibilityState !== "visible") { setShown(cents); return; }
    let raf = 0;
    const t0 = performance.now();
    const dur = 1100;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / dur);
      setShown(cents * (1 - Math.pow(1 - k, 3)));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    setShown(0);
    raf = requestAnimationFrame(step);
    // Browsers pause animation frames in background tabs; make sure the real number always lands.
    const settle = setTimeout(() => { cancelAnimationFrame(raf); setShown(cents); }, dur + 400);
    return () => { cancelAnimationFrame(raf); clearTimeout(settle); };
  }, [cents]);
  return <span className={`num ${className}`}>${Math.round(shown / 100).toLocaleString("en-US")}</span>;
}

/**
 * Two concentric progress rings (Apple Fitness style). Outer: reward capture. Inner: credits used.
 * A null value draws an empty track. The numbers are always written out next to the ring.
 */
export function Rings({ outer, inner, size = 148 }: { outer: number | null; inner: number | null; size?: number }) {
  const [on, setOn] = useState(false);
  useEffect(() => { const id = requestAnimationFrame(() => setOn(true)); return () => cancelAnimationFrame(id); }, []);
  const ring = (r: number, w: number, pct: number | null, track: string, color: string) => {
    const c = 2 * Math.PI * r;
    const v = pct == null ? 0 : Math.max(0, Math.min(100, pct));
    return (
      <>
        <circle cx="60" cy="60" r={r} fill="none" stroke={track} strokeWidth={w} />
        {v > 0 && <circle cx="60" cy="60" r={r} fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={on || reduced() ? c * (1 - v / 100) : c} transform="rotate(-90 60 60)" style={{ transition: "stroke-dashoffset 1.2s cubic-bezier(.2,.8,.2,1)" }} />}
      </>
    );
  };
  return (
    <svg viewBox="0 0 120 120" width={size} height={size} aria-hidden>
      {ring(50, 12, outer, "var(--accent-soft)", "#e8532f")}
      {ring(33, 10, inner, "var(--warn-soft)", "#f5a524")}
    </svg>
  );
}

/** A one-time confetti burst, shown once per storage key (for example once per month for a milestone). */
export function Celebrate({ storageKey }: { storageKey: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    try { if (reduced() || localStorage.getItem(storageKey)) return; localStorage.setItem(storageKey, "1"); } catch { return; }
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const dpr = window.devicePixelRatio || 1;
    el.width = innerWidth * dpr; el.height = innerHeight * dpr; ctx.scale(dpr, dpr);
    const colors = ["#e8532f", "#ff8a65", "#ffc75f", "#7fd8b8", "#f4b9a3"];
    const parts = Array.from({ length: 140 }, () => ({ x: innerWidth / 2 + (Math.random() - 0.5) * 120, y: innerHeight * 0.32, vx: (Math.random() - 0.5) * 13, vy: -Math.random() * 13 - 4, r: Math.random() * 6 + 4, a: Math.random() * 6, va: (Math.random() - 0.5) * 0.3, c: colors[(Math.random() * colors.length) | 0] }));
    let raf = 0;
    const t0 = performance.now();
    const draw = (t: number) => {
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      for (const p of parts) {
        p.vy += 0.32; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.a += p.va;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = p.c; ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); ctx.restore();
      }
      if (t - t0 < 2400) raf = requestAnimationFrame(draw); else ctx.clearRect(0, 0, innerWidth, innerHeight);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [storageKey]);
  return <canvas ref={canvas} aria-hidden className="pointer-events-none fixed inset-0 z-50 h-full w-full" />;
}
