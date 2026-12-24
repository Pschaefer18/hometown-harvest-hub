"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { auth } from "@/lib/firebase";
import { signOutEverywhere } from "./AuthGate";

const TABS = [
  { href: "/orders", label: "Orders" },
  { href: "/members", label: "CSA" },
  { href: "/plan", label: "Crop Plan" },
  { href: "/beds", label: "Layout" },
  { href: "/germination", label: "Germination" },
  { href: "/greenhouse", label: "Greenhouse" },
];

const HIDDEN = "hub-menu-hidden";

export default function Tabs() {
  const pathname = usePathname();
  // Only drawn after sign-in, in the browser, so storage is there to read.
  const [hidden, setHidden] = useState(() => typeof window !== "undefined" && localStorage.getItem(HIDDEN) === "1");
  const toggle = () => { localStorage.setItem(HIDDEN, hidden ? "0" : "1"); setHidden(!hidden); };
  if (hidden) return <header className="topbar mini no-print"><button onClick={toggle}>▾ Show menu</button></header>;
  return (
    <header className="topbar no-print">
      <div className="topbar-row">
        <span className="brand">Hometown Harvest Hub</span>
        <span className="topbar-actions">
          <button className="link-btn" onClick={toggle}>▴ Hide menu</button>
          <button className="link-btn" onClick={signOutEverywhere} title={auth.currentUser?.email}>
            Sign out
          </button>
        </span>
      </div>
      <nav className="tabs">
        {TABS.map((t) => (
          <Link key={t.href} href={t.href} className={pathname.startsWith(t.href) ? "tab active" : "tab"}>
            {t.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
