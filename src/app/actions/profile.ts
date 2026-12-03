"use server";

import { revalidatePath } from "next/cache";

import {
  errorMessage,
  firstIssue,
  type FormState,
} from "@/lib/action-state";
import { requireProfile } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { profileSchema } from "@/lib/validation";

const AVATAR_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export async function updateProfileAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { profile, user } = await requireProfile("/settings");
  if (!profile) return { error: "Only registered players have profiles" };

  const parsed = profileSchema.safeParse({
    displayName: formData.get("displayName"),
    bio: formData.get("bio") ?? "",
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const admin = createAdminClient();
  const { data: nameTaken } = await admin
    .from("profiles")
    .select("id")
    .eq("display_name", parsed.data.displayName)
    .neq("id", user.id)
    .maybeSingle();
  if (nameTaken) return { error: "That display name is already taken" };

  let avatarUrl = profile.avatar_url;
  const file = formData.get("avatar");
  if (file instanceof File && file.size > 0) {
    if (file.size > 2 * 1024 * 1024) return { error: "Avatar must be 2 MB or smaller" };
    const extension = AVATAR_TYPES[file.type];
    if (!extension) return { error: "Avatar must be a JPG, PNG, or WebP image" };

    const path = `${user.id}/${Date.now()}.${extension}`;
    const buffer = Buffer.from(await file.arrayBuffer());
    const { error: uploadError } = await admin.storage.from("avatars").upload(path, buffer, {
      contentType: file.type,
      upsert: true,
      cacheControl: "3600",
    });
    if (uploadError) return { error: errorMessage(uploadError) };
    const { data: publicUrl } = admin.storage.from("avatars").getPublicUrl(path);
    avatarUrl = publicUrl.publicUrl;
  }

  const { error } = await admin
    .from("profiles")
    .update({
      display_name: parsed.data.displayName,
      bio: parsed.data.bio?.trim() || null,
      avatar_url: avatarUrl,
    })
    .eq("id", user.id);
  if (error) return { error: errorMessage(error) };

  // Keep active room lobbies in sync. Historical sessions retain the name used
  // at the time they were played.
  const { data: memberships } = await admin
    .from("room_participants")
    .select("id, room_id")
    .eq("user_id", user.id)
    .is("removed_at", null);

  for (const membership of memberships ?? []) {
    await admin
      .from("room_participants")
      .update({ display_name: parsed.data.displayName, avatar_url: avatarUrl })
      .eq("id", membership.id);
  }

  revalidatePath("/", "layout");
  return { success: "Profile updated" };
}
