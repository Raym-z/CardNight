import Link from "next/link";
import { Plus } from "lucide-react";

import { MobileBottomNav, SidebarNav } from "@/components/app-nav";
import { Brand } from "@/components/brand";
import { UserMenu } from "@/components/user-menu";
import { Button } from "@/components/ui/button";

export function AppShell({
  children,
  displayName,
  avatarUrl,
  isGuest,
}: {
  children: React.ReactNode;
  displayName: string;
  avatarUrl: string | null;
  isGuest: boolean;
}) {
  return (
    <div className="app-atmosphere min-h-dvh">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[252px] flex-col border-r border-border/70 bg-[#0b0d10]/78 px-4 py-5 backdrop-blur-xl lg:flex">
        <div className="px-2">
          <Brand />
        </div>

        <div className="mt-7 flex-1">
          <p className="px-3 pb-2 text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground/70">
            Play
          </p>
          <SidebarNav guest={isGuest} />
        </div>

        <div className="space-y-2">
          {!isGuest ? (
            <Button asChild size="lg" className="w-full justify-start">
              <Link href="/rooms/new">
                <Plus className="size-4" /> Create room
              </Link>
            </Button>
          ) : (
            <Button asChild variant="secondary" size="lg" className="w-full justify-start">
              <Link href="/register">
                <Plus className="size-4" /> Save your stats
              </Link>
            </Button>
          )}
          <div className="rounded-xl border border-border/60 bg-white/[0.02]">
            <UserMenu displayName={displayName} avatarUrl={avatarUrl} isGuest={isGuest} />
          </div>
        </div>
      </aside>

      <div className="lg:pl-[252px]">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-border/60 bg-[#090a0c]/80 px-4 py-2.5 backdrop-blur-xl lg:hidden">
          <Brand />
          <div className="flex items-center gap-2">
            {!isGuest ? (
              <Button asChild size="icon-sm" variant="ghost" aria-label="Create room">
                <Link href="/rooms/new">
                  <Plus />
                </Link>
              </Button>
            ) : null}
            <UserMenu displayName={displayName} avatarUrl={avatarUrl} isGuest={isGuest} />
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1180px] px-4 pb-28 pt-5 sm:px-6 lg:px-8 lg:pb-16 lg:pt-9">
          {children}
        </main>
      </div>

      <MobileBottomNav guest={isGuest} />
    </div>
  );
}
