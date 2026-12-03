"use client";

import Link from "next/link";
import { useActionState } from "react";
import { AlertCircle, ArrowRight, CheckCircle2, Loader2 } from "lucide-react";

import { signUpAction } from "@/app/actions/auth";
import { initialFormState } from "@/lib/action-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function RegisterForm() {
  const [state, formAction, pending] = useActionState(signUpAction, initialFormState);

  if (state.success) {
    return (
      <div className="rounded-2xl border border-success/25 bg-success/8 p-5 text-sm">
        <CheckCircle2 className="mb-2 size-5 text-success" />
        <p className="font-semibold">Almost there</p>
        <p className="mt-1 text-muted-foreground">{state.success}</p>
      </div>
    );
  }

  return (
    <form action={formAction} className="space-y-4">
      {state.error ? (
        <div className="flex items-start gap-2 rounded-xl border border-danger/25 bg-danger/8 px-3 py-2.5 text-[13px] text-danger">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          {state.error}
        </div>
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor="displayName">Display name</Label>
        <Input
          id="displayName"
          name="displayName"
          placeholder="Lucky Wizard"
          autoComplete="nickname"
          maxLength={24}
          required
        />
        <p className="text-[11px] text-muted-foreground">This is your permanent card-night identity.</p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          name="email"
          type="email"
          placeholder="you@example.com"
          autoComplete="email"
          required
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="password">Password</Label>
        <Input
          id="password"
          name="password"
          type="password"
          placeholder="At least 8 characters"
          autoComplete="new-password"
          minLength={8}
          required
        />
      </div>

      <Button type="submit" size="lg" className="w-full" disabled={pending}>
        {pending ? <Loader2 className="size-4 animate-spin" /> : null}
        {pending ? "Creating account…" : "Create account"}
        {!pending ? <ArrowRight className="size-4" /> : null}
      </Button>

      <p className="pt-1 text-center text-[13px] text-muted-foreground">
        Already have an account?{" "}
        <Link href="/login" className="font-semibold text-foreground hover:text-primary">
          Log in
        </Link>
      </p>
    </form>
  );
}
