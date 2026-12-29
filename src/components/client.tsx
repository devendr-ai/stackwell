"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useFormStatus } from "react-dom";
import { Bell, ChartPie, Landmark, Compass, Gift, LayoutDashboard, Link2, Menu, Search, Settings, ShieldCheck, Sparkles, Tag, TrendingDown, Wallet } from "lucide-react";
import { useEffect, useRef } from "react";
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
    <div role={err ? "alert" : "status"} className={`mb-4 flex items-start justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-sm ${err ? "border-danger/30 bg-danger-soft text-danger" : "border-good/30 bg-good-soft text-good"}`}>
      <span>{err ?? ok}</span>
      <button type="button" onClick={dismiss} className="shrink-0 underline underline-offset-2">Dismiss</button>
    </div>
  );
}

const ICONS = { accounts: Landmark, overview: LayoutDashboard, wallet: Wallet, best: Sparkles, offers: Tag, benefits: Gift, analytics: ChartPie, discover: Compass, connections: Link2, notifications: Bell, settings: Settings, admin: ShieldCheck, missed: TrendingDown } as const;
export interface NavItem { href: string; label: string; icon: keyof typeof ICONS; badge?: number }

export function NavLinks({ items, orientation }: { items: NavItem[]; orientation: "side" | "bar" }) {
  const pathname = usePathname();
  return (
    <>
      {items.map((i) => {
        const active = pathname === i.href || pathname.startsWith(i.href + "/") || (i.href === "/accounts" && pathname.startsWith("/connections"));
        const Icon = ICONS[i.icon];
        const base = orientation === "side" ? "group flex items-center gap-3 rounded-xl px-3 py-2.5 text-[14.5px] transition-colors" : "flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-sm";
        const tone = active ? "font-semibold text-white shadow-[0_6px_14px_-6px_rgb(232_83_47/0.7)] [background:linear-gradient(135deg,#f0683f,#c8401c)]" : "text-muted hover:bg-accent-soft hover:text-ink";
        return (
          <Link key={i.href} href={i.href} aria-current={active ? "page" : undefined} className={`${base} ${tone}`}>
            <Icon aria-hidden className={`h-[18px] w-[18px] ${active ? "" : "opacity-80"}`} strokeWidth={2} />
            <span className={orientation === "side" ? "flex-1" : ""}>{i.label}</span>
            {!!i.badge && <span className="num rounded-full bg-accent px-1.5 text-[11px] font-bold text-accent-ink">{i.badge}</span>}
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

const TAB_HREFS = ["/dashboard", "/wallet", "/offers"];

/** Phone navigation: a bottom tab bar with the ⌘K search in the middle and everything else under More. */
export function MobileTabs({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  const more = useRef<HTMLDetailsElement>(null);
  useEffect(() => { if (more.current) more.current.open = false; }, [pathname]);
  const isActive = (href: string) => pathname === href || pathname.startsWith(href + "/");
  const tab = (href: string) => {
    const i = items.find((x) => x.href === href)!;
    const Icon = ICONS[i.icon];
    const on = isActive(href);
    return (
      <Link key={href} href={href} aria-current={on ? "page" : undefined} className={`flex flex-1 flex-col items-center gap-0.5 py-1.5 text-[11px] font-medium ${on ? "text-accent" : "text-muted"}`}>
        <Icon aria-hidden className="h-[22px] w-[22px]" strokeWidth={on ? 2.4 : 2} />{i.label}
      </Link>
    );
  };
  const rest = items.filter((i) => !TAB_HREFS.includes(i.href));
  const restActive = rest.some((i) => isActive(i.href));
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg lg:hidden">
      <div className="mx-auto flex max-w-md items-end px-2">
        {tab("/dashboard")}{tab("/wallet")}
        <div className="flex flex-1 justify-center">
          <button type="button" aria-label="Find the best card" onClick={() => window.dispatchEvent(new Event("stackwell:open-search"))} className="-mt-5 grid h-14 w-14 place-items-center rounded-full text-white shadow-[0_10px_24px_-8px_rgb(232_83_47/0.8)] [background:linear-gradient(135deg,#f0683f,#c8401c)]">
            <Search className="h-6 w-6" aria-hidden />
          </button>
        </div>
        {tab("/offers")}
        <details ref={more} className="group relative flex flex-1">
          <summary className={`flex flex-1 cursor-pointer list-none flex-col items-center gap-0.5 py-1.5 text-[11px] font-medium [&::-webkit-details-marker]:hidden ${restActive ? "text-accent" : "text-muted"}`}><Menu aria-hidden className="h-[22px] w-[22px]" />More</summary>
          <div className="absolute bottom-[calc(100%+10px)] right-0 w-56 rounded-2xl border border-line bg-surface p-2 shadow-[0_20px_50px_-15px_rgb(60_20_5/0.4)]">
            {rest.map((i) => { const Icon = ICONS[i.icon]; const on = isActive(i.href); return (
              <Link key={i.href} href={i.href} aria-current={on ? "page" : undefined} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm ${on ? "bg-accent-soft font-semibold text-accent" : "hover:bg-surface-2"}`}>
                <Icon aria-hidden className="h-[18px] w-[18px]" /><span className="flex-1">{i.label}</span>{!!i.badge && <span className="num rounded-full bg-accent px-1.5 text-[11px] font-bold text-accent-ink">{i.badge}</span>}
              </Link>); })}
          </div>
        </details>
      </div>
    </nav>
  );
}
