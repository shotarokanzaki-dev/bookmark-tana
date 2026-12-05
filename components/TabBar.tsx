"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/", label: "読む", icon: <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5v-13ZM13 4h5.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H13V4Z" /> },
  { href: "/shelf", label: "棚", icon: <path d="M4 20h16M6 17V6h3v11M10.5 17V4h3v13M15 17l2-10 2.8.6-2 10" /> },
  { href: "/categories", label: "カテゴリ", icon: <path d="M4 6h16M4 12h16M4 18h10" /> },
];

export function TabBar() {
  const path = usePathname();
  return (
    <div className="tabbar">
      <nav aria-label="メイン">
        {TABS.map((t) => {
          const on = t.href === "/" ? path === "/" : path.startsWith(t.href);
          return (
            <Link key={t.href} href={t.href} aria-current={on ? "page" : undefined}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                {t.icon}
              </svg>
              {t.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

export function AccountLink() {
  return (
    <Link href="/account" className="icon-btn" aria-label="アカウント">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden>
        <circle cx="12" cy="8.5" r="3.5" />
        <path d="M5 19.5c1.2-3.2 4-5 7-5s5.8 1.8 7 5" />
      </svg>
    </Link>
  );
}
