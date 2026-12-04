import "server-only";

import { cache } from "react";
import type { User } from "@supabase/supabase-js";
import { redirect } from "next/navigation";

import type { Database } from "@/lib/database.types";
import { createAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type Profile = Database["public"]["Tables"]["profiles"]["Row"];

export type AuthContext = {
  user: User | null;
  profile: Profile | null;
  isGuest: boolean;
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>;
};

async function ensureProfile(user: User): Promise<Profile | null> {
  const admin = createAdminClient();
  const { data: existing } = await admin.from("profiles").select("*").eq("id", user.id).maybeSingle();
  if (existing) return existing;

  const rawName =
    typeof user.user_metadata?.display_name === "string" ? user.user_metadata.display_name : "";
  const base = rawName.trim().slice(0, 18) || "Player";

  for (let attempt = 0; attempt < 6; attempt += 1) {
    const candidate =
      attempt === 0 ? base : `${base.slice(0, 16)} #${Math.floor(100 + Math.random() * 900)}`;
    const { data, error } = await admin
      .from("profiles")
      .insert({ id: user.id, display_name: candidate })
      .select("*")
      .single();
    if (data) return data;
    if (error?.code !== "23505") break;
  }
  return null;
}

/**
 * Reads the current identity. Anonymous Supabase users are guests: they never
 * get a profile row, but their completed results are still aggregated into the
 * leaderboard by anonymous auth user id.
 */
export const getAuthContext = cache(async (): Promise<AuthContext> => {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { user: null, profile: null, isGuest: false, supabase };
  }

  if (user.is_anonymous) {
    return { user, profile: null, isGuest: true, supabase };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  const resolved = profile ?? (await ensureProfile(user));
  if (!resolved) {
    return { user, profile: null, isGuest: false, supabase };
  }

  return { user, profile: resolved, isGuest: false, supabase };
});

export async function requireUser(next = "/dashboard"): Promise<AuthContext & { user: User }> {
  const context = await getAuthContext();
  if (!context.user) {
    redirect(`/login?next=${encodeURIComponent(next)}`);
  }
  return context as AuthContext & { user: User };
}

export async function requireProfile(next = "/dashboard"): Promise<AuthContext & { user: User; profile: Profile }> {
  const context = await requireUser(next);
  if (!context.profile) {
    redirect("/dashboard?guest=1");
  }
  return context as AuthContext & { user: User; profile: Profile };
}
