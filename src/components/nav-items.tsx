import Link from "next/link";
import {
  History,
  LayoutDashboard,
  Layers,
  Trophy,
  UserRound,
  Users,
} from "lucide-react";

import { cn } from "@/lib/utils";

export const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/rooms", label: "Rooms", icon: Layers },
  { href: "/friends", label: "Friends", icon: Users },
  { href: "/leaderboard", label: "Leaderboard", icon: Trophy },
  { href: "/history", label: "History", icon: History },
  { href: "/profile", label: "Profile", icon: UserRound },
] as const;

export const MOBILE_NAV_ITEMS = NAV_ITEMS.filter((item) => item.href !== "/profile");

export function isNavItemActive(pathname: string, href: string) {
  if (href === "/dashboard") return pathname === "/dashboard";
  if (href === "/profile") {
    return pathname.startsWith("/profile") || pathname === "/settings";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function NavList({ pathname, guest }: { pathname: string; guest: boolean }) {
  const items = guest
    ? NAV_ITEMS.filter(
        (item) =>
          item.href === "/dashboard" ||
          item.href === "/rooms" ||
          item.href === "/leaderboard",
      )
    : NAV_ITEMS;

  return (
    <nav className="flex flex-col gap-1">
      {items.map((item) => {
        const active = isNavItemActive(pathname, item.href);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "group relative flex h-10 items-center gap-3 rounded-xl px-3 text-sm font-semibold transition-colors",
              active
                ? "bg-white/[0.07] text-foreground"
                : "text-muted-foreground hover:bg-white/[0.035] hover:text-foreground",
            )}
          >
            {active ? (
              <span className="absolute -left-[13px] top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-primary" />
            ) : null}
            <Icon
              className={cn(
                "size-[18px] transition-colors",
                active ? "text-primary" : "text-muted-foreground group-hover:text-foreground",
              )}
            />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function MobileNav({ pathname, guest }: { pathname: string; guest: boolean }) {
  const items = guest
    ? MOBILE_NAV_ITEMS.filter(
        (item) =>
          item.href === "/dashboard" ||
          item.href === "/rooms" ||
          item.href === "/leaderboard",
      )
    : MOBILE_NAV_ITEMS;

  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-border/80 bg-[#0c0e11]/92 pb-safe backdrop-blur-xl lg:hidden">
      <div
        className="mx-auto grid max-w-md items-center px-2 pt-1.5"
        style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
      >
        {items.map((item) => {
          const active = isNavItemActive(pathname, item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex h-14 flex-col items-center justify-center gap-1 rounded-xl text-[10px] font-semibold transition-colors",
                active ? "text-primary" : "text-muted-foreground",
              )}
            >
              <Icon className="size-[19px]" strokeWidth={active ? 2.4 : 2} />
              {item.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
