import Link from "next/link";
import { ArrowLeft, Quote, Spade } from "lucide-react";

import { Brand } from "@/components/brand";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[0.9fr_1.1fr]">
      <aside className="relative hidden overflow-hidden border-r border-border/70 bg-[#0c0e12] p-10 lg:flex lg:flex-col">
        <div className="surface-grid pointer-events-none absolute inset-0 opacity-60" />
        <div className="relative">
          <Brand href="/" />
        </div>
        <div className="relative my-auto max-w-md">
          <div className="mb-8 grid size-12 place-items-center rounded-2xl border border-primary/20 bg-primary/10 text-primary">
            <Spade className="size-6 fill-current" />
          </div>
          <blockquote className="text-[26px] font-bold leading-tight tracking-tight">
            “The cards stay on the table.
            <br />
            The scoreboard stays honest.”
          </blockquote>
          <p className="mt-5 text-sm leading-relaxed text-muted-foreground">
            Live balances, dealer rounds, and debt settlements that actually make sense. Built for
            private games with people you know.
          </p>
          <Quote className="mt-10 size-10 text-border" />
        </div>
        <div className="relative flex items-center gap-2 text-[11px] text-muted-foreground">
          <span className="size-1.5 rounded-full bg-success" />
          All balances always sum to zero
        </div>
      </aside>

      <main className="relative flex min-h-dvh flex-col">
        <div className="flex items-center justify-between p-5 lg:hidden">
          <Brand href="/" />
          <Link
            href="/"
            className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" /> Home
          </Link>
        </div>
        <div className="flex flex-1 items-center justify-center px-5 py-8 sm:px-8">
          <div className="w-full max-w-[400px]">{children}</div>
        </div>
        <div className="hidden justify-center p-6 lg:flex">
          <Link
            href="/"
            className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" /> Back to home
          </Link>
        </div>
      </main>
    </div>
  );
}
