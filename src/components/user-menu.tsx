"use client";

import Link from "next/link";
import { LogOut, Settings, UserRound } from "lucide-react";

import { signOutAction } from "@/app/actions/auth";
import { PlayerAvatar } from "@/components/player-avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function UserMenu({
  displayName,
  avatarUrl,
  isGuest,
}: {
  displayName: string;
  avatarUrl: string | null;
  isGuest: boolean;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex w-full items-center gap-2.5 rounded-xl p-2 text-left outline-none transition-colors hover:bg-white/[0.04] focus-visible:ring-2 focus-visible:ring-ring/50">
        <PlayerAvatar name={displayName} src={avatarUrl} size="sm" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-semibold">{displayName}</span>
          {isGuest && displayName === "Guest player" ? null : (
            <span className="block text-[11px] text-muted-foreground">
              {isGuest ? "Guest player" : "Registered player"}
            </span>
          )}
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side="top" className="w-56">
        <DropdownMenuLabel>{isGuest ? "Temporary identity" : "Your account"}</DropdownMenuLabel>
        {isGuest ? (
          <>
            <DropdownMenuItem asChild>
              <Link href="/register">
                <UserRound /> Create an account
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <form action={signOutAction}>
              <button
                type="submit"
                className="relative flex w-full cursor-default items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-destructive outline-none transition-colors hover:bg-destructive/10"
              >
                <LogOut className="size-4" /> Leave guest session
              </button>
            </form>
          </>
        ) : (
          <>
            <DropdownMenuItem asChild>
              <Link href="/profile">
                <UserRound /> Profile
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/settings">
                <Settings /> Settings
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <form action={signOutAction}>
              <button
                type="submit"
                className="relative flex w-full cursor-default items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-destructive outline-none transition-colors hover:bg-destructive/10"
              >
                <LogOut className="size-4" /> Log out
              </button>
            </form>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
