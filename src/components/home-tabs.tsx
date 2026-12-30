"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/dashboard", label: "Overview" },
  { href: "/analytics", label: "Insights" },
  { href: "/transactions", label: "Transactions" },
  { href: "/recurring", label: "Recurring" },
  { href: "/accounts", label: "Accounts" },
];

/** Home sections as one scrollable tab strip, like a phone app's top tabs. */
export function HomeTabs() {
  const pathname = usePathname();
  return (
    <nav aria-label="Home sections" className="-mx-4 mb-5 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden">
      <ul className="flex w-max gap-1.5">
        {TABS.map((t) => {
          const on = pathname === t.href || pathname.startsWith(t.href + "/") || (t.href === "/accounts" && pathname.startsWith("/connections"));
          return (
            <li key={t.href}>
              <Link href={t.href} aria-current={on ? "page" : undefined} className={`block whitespace-nowrap rounded-full px-4 py-2 text-[14px] font-semibold transition-colors ${on ? "text-white shadow-[0_6px_14px_-6px_rgb(232_83_47/0.7)] [background:linear-gradient(135deg,#f0683f,#c8401c)]" : "border border-line bg-surface text-muted hover:text-ink"}`}>{t.label}</Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
