"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useFormStatus } from "react-dom";
import type { ReactNode } from "react";

export function Submit({ children, className = "btn btn-primary", pendingText, confirm: confirmText }: { children: ReactNode; className?: string; pendingText?: string; confirm?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending} aria-busy={pending} onClick={confirmText ? (e) => { if (!window.confirm(confirmText)) e.preventDefault(); } : undefined}>
      {pending ? pendingText ?? "Working…" : children}
    </button>
  );
}

export function Flash() {
  const sp = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const ok = sp.get("ok");
  const err = sp.get("err");
  if (!ok && !err) return null;
  const dismiss = () => {
    const next = new URLSearchParams(sp.toString());
    next.delete("ok");
    next.delete("err");
    router.replace(next.size ? `${pathname}?${next}` : pathname, { scroll: false });
  };
  return (
    <div role={err ? "alert" : "status"} className={`mb-4 flex items-start justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-sm ${err ? "border-danger/30 bg-danger-soft text-danger" : "border-accent/30 bg-accent-soft text-accent"}`}>
      <span>{err ?? ok}</span>
      <button type="button" onClick={dismiss} className="shrink-0 underline underline-offset-2">Dismiss</button>
    </div>
  );
}

export interface NavItem { href: string; label: string; badge?: number }

export function NavLinks({ items, orientation }: { items: NavItem[]; orientation: "side" | "bar" }) {
  const pathname = usePathname();
  return (
    <>
      {items.map((i) => {
        const active = pathname === i.href || pathname.startsWith(i.href + "/");
        const base = orientation === "side" ? "flex items-center justify-between rounded-lg px-3 py-2 text-sm" : "shrink-0 rounded-lg px-3 py-2 text-sm";
        return (
          <Link key={i.href} href={i.href} aria-current={active ? "page" : undefined} className={`${base} ${active ? "bg-accent-soft font-medium text-accent" : "text-muted hover:bg-surface-2 hover:text-ink"}`}>
            <span>{i.label}</span>
            {!!i.badge && <span className="num ml-2 rounded-full bg-accent px-1.5 text-[11px] font-semibold text-accent-ink">{i.badge}</span>}
          </Link>
        );
      })}
    </>
  );
}

/** Copies the current values of a GET form into a shareable link. */
export function CopyLink({ label = "Copy link" }: { label?: string }) {
  return (
    <button type="button" className="btn btn-secondary btn-sm" onClick={async (e) => {
      const b = e.currentTarget;
      try { await navigator.clipboard.writeText(window.location.href); b.textContent = "Copied"; } catch { b.textContent = "Copy failed"; }
      setTimeout(() => { b.textContent = label; }, 1500);
    }}>{label}</button>
  );
}
