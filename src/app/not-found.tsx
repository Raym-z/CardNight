import Link from "next/link";
import { ArrowLeft, Spade } from "lucide-react";

import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="app-atmosphere relative flex min-h-dvh flex-col">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between px-5 py-5 sm:px-8">
        <Brand href="/dashboard" />
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" /> Dashboard
        </Link>
      </div>
      <div className="flex flex-1 items-center justify-center px-5 pb-20">
        <div className="max-w-md text-center">
          <div className="mx-auto mb-5 grid size-14 place-items-center rounded-2xl border border-border bg-card text-muted-foreground">
            <Spade className="size-6" />
          </div>
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-primary">404</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight">This table doesn&apos;t exist</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            The room, session, or player you&apos;re looking for may have been moved, closed, or
            never dealt in.
          </p>
          <div className="mt-6 flex justify-center gap-2">
            <Button asChild>
              <Link href="/dashboard">Back to dashboard</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/rooms">Your rooms</Link>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
