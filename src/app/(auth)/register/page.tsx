import type { Metadata } from "next";
import Link from "next/link";

import { RegisterForm } from "@/components/forms/register-form";
import { getAuthContext } from "@/lib/auth";

export const metadata: Metadata = { title: "Create account" };

export default async function RegisterPage() {
  const { isGuest } = await getAuthContext();

  return (
    <div>
      <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-primary">Join CardNight</p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight">Create your player card</h1>
      <p className="mb-7 mt-2 text-sm leading-relaxed text-muted-foreground">
        One identity across every room, with lifetime stats and a permanent spot on the leaderboard.
      </p>

      {isGuest ? (
        <div className="mb-5 rounded-xl border border-gold/25 bg-gold/[0.06] px-3 py-2.5 text-[12px] leading-relaxed text-gold/90">
          You&apos;re currently playing as a guest. Registering creates a new account and does not
          automatically claim your guest history.{" "}
          <Link href="/dashboard" className="font-semibold underline underline-offset-2">
            Keep playing as guest
          </Link>
        </div>
      ) : null}

      <RegisterForm />
    </div>
  );
}
