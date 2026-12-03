"use server";

import { revalidatePath } from "next/cache";

import { errorMessage, type ActionResult } from "@/lib/action-state";
import { getAuthContext, requireProfile } from "@/lib/auth";

export async function sendFriendRequestAction(profileId: string): Promise<ActionResult> {
  await requireProfile("/friends");
  const { supabase } = await getAuthContext();
  const { error } = await supabase.rpc("send_friend_request", { p_addressee_id: profileId });
  if (error) return { ok: false, error: errorMessage(error) };
  revalidatePath("/friends");
  return { ok: true };
}

export async function respondFriendRequestAction(
  requestId: string,
  accept: boolean,
): Promise<ActionResult> {
  await requireProfile("/friends");
  const { supabase } = await getAuthContext();
  const { error } = await supabase.rpc("respond_friend_request", {
    p_request_id: requestId,
    p_accept: accept,
  });
  if (error) return { ok: false, error: errorMessage(error) };
  revalidatePath("/friends");
  return { ok: true };
}

export async function cancelFriendRequestAction(requestId: string): Promise<ActionResult> {
  await requireProfile("/friends");
  const { supabase } = await getAuthContext();
  const { error } = await supabase.rpc("cancel_friend_request", { p_request_id: requestId });
  if (error) return { ok: false, error: errorMessage(error) };
  revalidatePath("/friends");
  return { ok: true };
}

export async function removeFriendAction(friendId: string): Promise<ActionResult> {
  await requireProfile("/friends");
  const { supabase } = await getAuthContext();
  const { error } = await supabase.rpc("remove_friend", { p_friend_id: friendId });
  if (error) return { ok: false, error: errorMessage(error) };
  revalidatePath("/friends");
  return { ok: true };
}
