"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export function SquadTabs({ squadId }: { squadId: string }) {
  const pathname = usePathname();
  const base = `/squads/${squadId}`;
  const tabs = [
    { href: base, label: "Today" },
    { href: `${base}/chat`, label: "Chat" },
    { href: `${base}/room`, label: "Room" },
    { href: `${base}/week`, label: "Week" },
  ];
  return (
    <nav aria-label="Squad" className="sticky top-0 z-30 -mx-4 mb-4 bg-background/90 px-4 py-2 backdrop-blur">
      <ul className="grid grid-cols-4 gap-1 rounded-xl bg-muted p-1">
        {tabs.map((t) => {
          const active = pathname === t.href;
          return (
            <li key={t.href}>
              <Link
                href={t.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "block rounded-lg py-1.5 text-center text-sm font-bold transition-colors",
                  active ? "bg-card text-foreground shadow-sm" : "text-muted-foreground",
                )}
              >
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
