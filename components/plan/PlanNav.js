"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const PAGES = [
  { href: "/plan", label: "Master plan" },
  { href: "/plan/seeds", label: "Seed order" },
  { href: "/plan/notion", label: "Notion sync" },
  { href: "/plan/presets", label: "Crop presets" },
];

export default function PlanNav() {
  const pathname = usePathname();
  return (
    <nav className="segmented" aria-label="Crop plan">
      {PAGES.map((p) => (
        <Link key={p.href} href={p.href} className={pathname === p.href ? "active" : ""} aria-current={pathname === p.href ? "page" : undefined}>
          {p.label}
        </Link>
      ))}
    </nav>
  );
}
