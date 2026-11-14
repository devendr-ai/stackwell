import Link from "next/link";
import { after } from "next/server";
import { Suspense } from "react";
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
    { href: "/dashboard", label: "Overview" },
    { href: "/wallet", label: "Wallet" },
    { href: "/recommend", label: "Best card" },
    { href: "/offers", label: "Offers" },
    { href: "/benefits", label: "Benefits" },
    { href: "/analytics", label: "Analytics" },
    { href: "/discover", label: "Discover" },
    { href: "/connections", label: "Connections" },
    { href: "/notifications", label: "Notifications", badge: unread },
    { href: "/settings", label: "Settings" },
    ...(user.role === "admin" ? [{ href: "/admin", label: "Catalog admin" }] : []),
  ];
  return (
    <div className="lg:grid lg:min-h-screen lg:grid-cols-[232px_1fr]">
      <aside className="hidden border-r border-line bg-surface lg:flex lg:flex-col">
        <Link href="/dashboard" className="px-5 py-5 text-sm font-semibold tracking-wide text-accent">STACKWELL</Link>
        <nav aria-label="Main" className="flex-1 space-y-0.5 px-3"><NavLinks items={items} orientation="side" /></nav>
        <div className="border-t border-line p-4 text-sm">
          <div className="truncate font-medium">{user.name}</div>
          <div className="truncate text-[13px] text-muted">{user.email}</div>
          <form action={logoutAction} className="mt-2"><button className="link text-[13px]">Sign out</button></form>
        </div>
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-20 border-b border-line bg-surface lg:hidden">
          <div className="flex items-center justify-between px-4 py-2.5">
            <Link href="/dashboard" className="text-sm font-semibold tracking-wide text-accent">STACKWELL</Link>
            <form action={logoutAction}><button className="text-[13px] text-muted underline underline-offset-2">Sign out</button></form>
          </div>
          <nav aria-label="Main" className="flex gap-1 overflow-x-auto px-3 pb-2"><NavLinks items={items} orientation="bar" /></nav>
        </header>
        <main id="main" className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
          <Suspense><Flash /></Suspense>
          {children}
        </main>
      </div>
    </div>
  );
}
