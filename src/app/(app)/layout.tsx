import Link from "next/link";
import { after } from "next/server";
import { Suspense } from "react";
import { LogOut, Search } from "lucide-react";
import { Brand } from "@/components/brand";
import { Flash, MobileTabs, NavLinks, type NavItem } from "@/components/client";
import { CommandBar, Kbd, SearchTrigger } from "@/components/command-bar";
import { lazyTick } from "@/jobs/handlers";
import { requireUser } from "@/lib/session";
import { unreadCount } from "@/notifications/service";
import { logoutAction } from "../(auth)/actions";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const unread = await unreadCount(user.id);
  // On serverless hosting there is no long-lived ticker; keep jobs moving after the response is sent.
  if (process.env.VERCEL) after(lazyTick);
  const items: NavItem[] = [
    { href: "/dashboard", label: "Overview", icon: "overview" },
    { href: "/accounts", label: "Accounts", icon: "accounts" },
    { href: "/wallet", label: "Wallet", icon: "wallet" },
    { href: "/recommend", label: "Best card", icon: "best" },
    { href: "/offers", label: "Offers", icon: "offers" },
    { href: "/benefits", label: "Benefits", icon: "benefits" },
    { href: "/analytics", label: "Analytics", icon: "analytics" },
    { href: "/missed-rewards", label: "Missed rewards", icon: "missed" },
    { href: "/discover", label: "Discover", icon: "discover" },
    { href: "/notifications", label: "Notifications", icon: "notifications", badge: unread },
    { href: "/settings", label: "Settings", icon: "settings" },
    ...(user.role === "admin" ? [{ href: "/admin", label: "Catalog admin", icon: "admin" as const }] : []),
  ];
  const initial = user.name.trim().charAt(0).toUpperCase() || "?";
  return (
    <div className="lg:grid lg:min-h-screen lg:grid-cols-[248px_1fr]">
      <aside className="sticky top-0 hidden h-screen flex-col border-r border-line bg-surface lg:flex">
        <Link href="/dashboard" className="px-5 pb-4 pt-6"><Brand /></Link>
        <SearchTrigger className="mx-3 mb-4 flex items-center gap-2 rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm text-muted transition-colors hover:border-accent/40 hover:text-ink"><Search className="h-4 w-4" aria-hidden /><span className="flex-1 text-left">Search stores</span><Kbd /></SearchTrigger>
        <nav aria-label="Main" className="flex-1 space-y-1 overflow-y-auto px-3"><NavLinks items={items} orientation="side" /></nav>
        <div className="m-3 flex items-center gap-3 rounded-2xl bg-surface-2 p-3">
          <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-full font-bold text-white" style={{ background: "linear-gradient(135deg, #f28a5b, #c9482a)" }}>{initial}</span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold">{user.name}</div>
            <div className="truncate text-[12px] text-muted">{user.email}</div>
          </div>
          <form action={logoutAction}><button aria-label="Sign out" title="Sign out" className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-line/60 hover:text-ink"><LogOut className="h-4 w-4" /></button></form>
        </div>
      </aside>
      <div className="page-glow min-w-0 min-h-screen">
        <header className="sticky top-0 z-20 border-b border-line bg-surface lg:hidden">
          <div className="flex items-center justify-between px-4 py-3">
            <Link href="/dashboard"><Brand /></Link>
            <div className="flex items-center gap-1">
              <SearchTrigger label="Find the best card" className="grid h-9 w-9 place-items-center rounded-xl text-muted hover:bg-accent-soft hover:text-ink"><Search className="h-[18px] w-[18px]" aria-hidden /></SearchTrigger>
              <form action={logoutAction}><button aria-label="Sign out" className="grid h-9 w-9 place-items-center rounded-xl text-muted hover:bg-accent-soft hover:text-ink"><LogOut className="h-[18px] w-[18px]" /></button></form>
            </div>
          </div>
        </header>
        <main id="main" className="mx-auto max-w-6xl px-4 pb-28 pt-6 sm:px-8 lg:py-9">
          <Suspense><Flash /></Suspense>
          {children}
        </main>
      </div>
      <MobileTabs items={items} />
      <CommandBar />
    </div>
  );
}
