import { redirect } from "next/navigation";

import { AppShell } from "@/components/app-shell";
import { getAuthContext } from "@/lib/auth";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, profile, isGuest, supabase } = await getAuthContext();
  if (!user) redirect("/login");

  let guestName: string | null = null;
  let guestAvatar: string | null = null;

  if (!profile) {
    const { data: participant } = await supabase
      .from("room_participants")
      .select("display_name, avatar_url")
      .eq("user_id", user.id)
      .eq("is_guest", true)
      .is("removed_at", null)
      .order("joined_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    guestName = participant?.display_name ?? null;
    guestAvatar = participant?.avatar_url ?? null;
  }

  return (
    <AppShell
      displayName={profile?.display_name ?? guestName ?? "Guest player"}
      avatarUrl={profile?.avatar_url ?? guestAvatar ?? null}
      isGuest={isGuest || !profile}
    >
      {children}
    </AppShell>
  );
}
