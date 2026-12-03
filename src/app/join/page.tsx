import Link from "next/link";
import { ArrowLeft, KeyRound } from "lucide-react";

import { Brand } from "@/components/brand";
import { JoinCodeForm } from "@/components/forms/join-code-form";

export default function JoinIndexPage() {
  return (
    <div className="app-atmosphere relative flex min-h-dvh flex-col">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between px-5 py-5 sm:px-8">
        <Brand href="/" />
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" /> Home
        </Link>
      </div>

      <div className="flex flex-1 items-center justify-center px-5 py-10">
        <div className="w-full max-w-sm text-center">
          <div className="mx-auto mb-5 grid size-12 place-items-center rounded-2xl border border-primary/20 bg-primary/10 text-primary">
            <KeyRound className="size-5" />
          </div>
          <h1 className="text-3xl font-bold tracking-tight">Got an invite?</h1>
          <p className="mx-auto mb-7 mt-2 max-w-xs text-sm leading-relaxed text-muted-foreground">
            Ask the host for the room code, or open the invitation link they shared with you.
          </p>
          <JoinCodeForm />
        </div>
      </div>
    </div>
  );
}
