"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useFormStatus } from "react-dom";
import { Bell, ChartPie, Landmark, Compass, Gift, LayoutDashboard, Link2, Search, Settings, ShieldCheck, Sparkles, Receipt, Repeat, Scale, Tag, TrendingDown, Wallet } from "lucide-react";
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

const ICONS = { accounts: Landmark, overview: LayoutDashboard, wallet: Wallet, best: Sparkles, offers: Tag, benefits: Gift, analytics: ChartPie, discover: Compass, connections: Link2, notifications: Bell, settings: Settings, admin: ShieldCheck, missed: TrendingDown, transactions: Receipt, recurring: Repeat, value: Scale } as const;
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

const TABS: { href: string; label: string }[] = [{ href: "/dashboard", label: "Home" }, { href: "/wallet", label: "Wallet" }, { href: "/recommend", label: "Best card" }, { href: "/offers", label: "Offers" }, { href: "/benefits", label: "Benefits" }];
export const TAB_HREFS = TABS.map((t) => t.href);

/** Phone navigation: a floating tab bar with the five most used pages. Everything else is in the profile menu. */
export function MobileTabs({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  const isActive = (href: string) => pathname === href || pathname.startsWith(href + "/");
  return (
    <nav aria-label="Main" className="fixed inset-x-3 bottom-[max(12px,env(safe-area-inset-bottom))] z-30 rounded-[28px] border border-line bg-surface/85 p-1.5 shadow-[0_18px_40px_-18px_rgb(60_20_5/0.45)] backdrop-blur-xl lg:hidden">
      <div className="flex">
        {TABS.map((t) => {
          const i = items.find((x) => x.href === t.href);
          if (!i) return null;
          const Icon = ICONS[i.icon];
          const on = isActive(t.href);
          return (
            <Link key={t.href} href={t.href} aria-current={on ? "page" : undefined} className={`flex flex-1 flex-col items-center gap-0.5 rounded-[22px] py-1.5 text-[11px] font-semibold transition-colors ${on ? "bg-accent-soft text-accent" : "text-muted"}`}>
              <Icon aria-hidden className="h-[22px] w-[22px]" strokeWidth={on ? 2.4 : 2} />{t.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

/** Phone top bar: search, notifications with unread count, and a profile menu with the remaining pages. */
export function MobileTopBar({ items, initial, name, signOut }: { items: NavItem[]; initial: string; name: string; signOut: ReactNode }) {
  const pathname = usePathname();
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => { if (menu.current) menu.current.open = false; }, [pathname]);
  useEffect(() => {
    const close = (e: PointerEvent) => { if (menu.current?.open && !menu.current.contains(e.target as Node)) menu.current.open = false; };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);
  const notif = items.find((i) => i.href === "/notifications");
  const rest = items.filter((i) => !TAB_HREFS.includes(i.href) && i.href !== "/notifications");
  const pill = "grid h-10 w-10 place-items-center rounded-full border border-line bg-surface text-ink shadow-sm";
  return (
    <div className="flex items-center gap-2">
      {/* On Offers, search means searching offers; everywhere else it finds the best card for a store. */}
      <button type="button" aria-label={pathname.startsWith("/offers") ? "Search offers" : "Find the best card"} onClick={() => window.dispatchEvent(new Event(pathname.startsWith("/offers") ? "stackwell:focus-offer-search" : "stackwell:open-search"))} className={pill}><Search className="h-[18px] w-[18px]" /></button>
      <Link href="/notifications" aria-label={`Notifications${notif?.badge ? `, ${notif.badge} unread` : ""}`} className={`${pill} relative`}>
        <Bell className="h-[18px] w-[18px]" />
        {!!notif?.badge && <span className="num absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1 text-[10.5px] font-bold text-accent-ink">{notif.badge}</span>}
      </Link>
      <details ref={menu} className="relative">
        <summary aria-label="Menu" className="grid h-10 w-10 cursor-pointer list-none place-items-center rounded-full font-bold text-white shadow-sm [background:linear-gradient(135deg,#f28a5b,#c9482a)] [&::-webkit-details-marker]:hidden">{initial}</summary>
        <div className="absolute right-0 top-12 z-40 w-60 rounded-2xl border border-line bg-surface p-2 shadow-[0_20px_50px_-15px_rgb(60_20_5/0.45)]">
          <div className="truncate px-3 py-2 text-sm font-semibold">{name}</div>
          {rest.map((i) => { const Icon = ICONS[i.icon]; const on = pathname === i.href || pathname.startsWith(i.href + "/"); return (
            <Link key={i.href} href={i.href} aria-current={on ? "page" : undefined} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm ${on ? "bg-accent-soft font-semibold text-accent" : "hover:bg-surface-2"}`}><Icon aria-hidden className="h-[18px] w-[18px]" />{i.label}</Link>); })}
          <div className="mt-1 border-t border-line pt-1">{signOut}</div>
        </div>
      </details>
    </div>
  );
}
