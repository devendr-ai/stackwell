import Link from "next/link";
import { after } from "next/server";
import { Suspense } from "react";
import { LogOut } from "lucide-react";
import { Brand } from "@/components/brand";
import { Flash, NavLinks, type NavItem } from "@/components/client";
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
    { href: "/discover", label: "Discover", icon: "discover" },
    { href: "/notifications", label: "Notifications", icon: "notifications", badge: unread },
    { href: "/settings", label: "Settings", icon: "settings" },
    ...(user.role === "admin" ? [{ href: "/admin", label: "Catalog admin", icon: "admin" as const }] : []),
  ];
  const initial = user.name.trim().charAt(0).toUpperCase() || "?";
  return (
    <div className="lg:grid lg:min-h-screen lg:grid-cols-[248px_1fr]">
      <aside className="sticky top-0 hidden h-screen flex-col bg-nav lg:flex" style={{ backgroundImage: "radial-gradient(120% 60% at 0% 0%, rgb(91 107 255 / 0.28), transparent 60%), radial-gradient(90% 50% at 100% 100%, rgb(25 195 160 / 0.16), transparent 60%)" }}>
        <Link href="/dashboard" className="px-5 pb-5 pt-6"><Brand /></Link>
        <nav aria-label="Main" className="flex-1 space-y-1 overflow-y-auto px-3"><NavLinks items={items} orientation="side" /></nav>
        <div className="m-3 flex items-center gap-3 rounded-2xl bg-white/6 p-3">
          <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-full font-bold text-white" style={{ background: "linear-gradient(135deg, #5b6bff, #19c3a0)" }}>{initial}</span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold text-white">{user.name}</div>
            <div className="truncate text-[12px] text-nav-ink">{user.email}</div>
          </div>
          <form action={logoutAction}><button aria-label="Sign out" title="Sign out" className="grid h-8 w-8 place-items-center rounded-lg text-nav-ink hover:bg-white/10 hover:text-white"><LogOut className="h-4 w-4" /></button></form>
        </div>
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-20 bg-nav lg:hidden">
          <div className="flex items-center justify-between px-4 py-3">
            <Link href="/dashboard"><Brand /></Link>
            <form action={logoutAction}><button className="text-[13px] text-nav-ink underline underline-offset-2">Sign out</button></form>
          </div>
          <nav aria-label="Main" className="flex gap-1 overflow-x-auto px-3 pb-2.5"><NavLinks items={items} orientation="bar" /></nav>
        </header>
        <main id="main" className="mx-auto max-w-6xl px-4 py-6 sm:px-8 lg:py-9">
          <Suspense><Flash /></Suspense>
          {children}
        </main>
      </div>
    </div>
  );
}
