"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  firstIssue,
  safeNextPath,
  type FormState,
} from "@/lib/action-state";
import { getAuthContext } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { signInSchema, signUpSchema } from "@/lib/validation";

export async function signUpAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = signUpSchema.safeParse({
    displayName: formData.get("displayName"),
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const admin = createAdminClient();
  const { data: existing } = await admin
    .from("profiles")
    .select("id")
    .eq("display_name", parsed.data.displayName)
    .maybeSingle();
  if (existing) return { error: "That display name is already taken" };

  const { supabase, user } = await getAuthContext();
  // Never convert an anonymous guest session into the new permanent account:
  // guest history stays attached to the guest identity and can be claimed later.
  if (user?.is_anonymous) {
    await supabase.auth.signOut();
  }

  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { display_name: parsed.data.displayName },
      emailRedirectTo: `${process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"}/dashboard`,
    },
  });

  if (error) return { error: error.message };
  if (!data.session) {
    return { success: "Check your email to confirm your account, then log in." };
  }

  revalidatePath("/", "layout");
  redirect("/dashboard");
}

export async function signInAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = signInSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const { supabase } = await getAuthContext();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: "Incorrect email or password" };

  revalidatePath("/", "layout");
  redirect(safeNextPath(formData.get("next")));
}

export async function signOutAction() {
  const { supabase } = await getAuthContext();
  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/");
}
