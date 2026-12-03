import { redirect } from "next/navigation";

import { AppShell } from "@/components/app-shell";
import { getAuthContext } from "@/lib/auth";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, profile, isGuest } = await getAuthContext();
  if (!user) redirect("/login");

  return (
    <AppShell
      displayName={profile?.display_name ?? "Guest player"}
      avatarUrl={profile?.avatar_url ?? null}
      isGuest={isGuest || !profile}
    >
      {children}
    </AppShell>
  );
}
