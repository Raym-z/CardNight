"use client";

import { usePathname } from "next/navigation";

import { MobileNav, NavList } from "@/components/nav-items";

export function SidebarNav({ guest }: { guest: boolean }) {
  const pathname = usePathname();
  return <NavList pathname={pathname} guest={guest} />;
}

export function MobileBottomNav({ guest }: { guest: boolean }) {
  const pathname = usePathname();
  return <MobileNav pathname={pathname} guest={guest} />;
}
