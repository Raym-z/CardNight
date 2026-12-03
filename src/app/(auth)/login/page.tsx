import type { Metadata } from "next";

import { LoginForm } from "@/components/forms/login-form";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;
  const next =
    typeof params.next === "string" && params.next.startsWith("/") && !params.next.startsWith("//")
      ? params.next
      : "/dashboard";

  return (
    <div>
      <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-primary">Welcome back</p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight">Log in to CardNight</h1>
      <p className="mb-7 mt-2 text-sm leading-relaxed text-muted-foreground">
        Pick up your balances, rooms, and lifetime stats where you left off.
      </p>
      <LoginForm next={next} />
    </div>
  );
}
