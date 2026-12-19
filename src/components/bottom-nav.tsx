"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { HomeIcon, PlusIcon, SparklesIcon, UsersIcon, UserIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/home", label: "Home", Icon: HomeIcon },
  { href: "/squads", label: "Squads", Icon: UsersIcon },
  { href: "/checkin", label: "Check in", Icon: PlusIcon, primary: true },
  { href: "/ai", label: "Ask AI", Icon: SparklesIcon },
  { href: "/profile", label: "Me", Icon: UserIcon },
] as const;

/** Uses the current path, so it must render inside <Suspense> on dynamic routes. */
export function BottomNav() {
  return <BottomNavView pathname={usePathname()} />;
}

/** Renders without reading the URL; used as the prerendered fallback. */
export function BottomNavView({ pathname }: { pathname: string | null }) {
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/75"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <ul className="mx-auto flex max-w-lg items-end justify-around px-2 pt-1.5 pb-1">
        {ITEMS.map((item) => {
          const active = !!pathname && (pathname === item.href || pathname.startsWith(`${item.href}/`));
          const { Icon } = item;
          if ("primary" in item) {
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className="-mt-6 flex flex-col items-center gap-0.5 text-[11px] font-bold text-primary"
                >
                  <span className="flex size-14 items-center justify-center rounded-full bg-gradient-to-br from-flame to-flame-2 text-white shadow-lg shadow-flame/30 transition-transform active:scale-95">
                    <Icon className="size-7" strokeWidth={3} />
                  </span>
                  {item.label}
                </Link>
              </li>
            );
          }
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-w-14 flex-col items-center gap-0.5 rounded-xl px-2 py-1.5 text-[11px] font-semibold transition-colors",
                  active ? "text-primary" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="size-6" strokeWidth={active ? 2.6 : 2} />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
