"use server";

import { randomInt } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  errorMessage,
  firstIssue,
  type ActionResult,
  type FormState,
} from "@/lib/action-state";
import { getAuthContext, requireProfile } from "@/lib/auth";
import { avatarFor } from "@/lib/avatars";
import { createAdminClient } from "@/lib/supabase/admin";
import { hashPassword, verifyPassword } from "@/lib/password";
import { parseAmountToCents } from "@/lib/finance/money";
import { randomGuestName } from "@/lib/guest-names";
import { joinRoomSchema, roomSchema, roomSettingsSchema } from "@/lib/validation";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateRoomCode(): string {
  let code = "";
  for (let index = 0; index < 8; index += 1) {
    code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  }
  return code;
}

export async function createRoomAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { profile, supabase } = await requireProfile("/rooms/new");
  if (!profile) return { error: "Only registered players can create rooms" };

  const parsed = roomSchema.safeParse({
    name: formData.get("name"),
    password: formData.get("password"),
    currencySymbol: formData.get("currencySymbol"),
    gameType: formData.get("gameType") ?? "blackjack",
    potRefill: formData.get("potRefill") ?? "",
    startingBalance: formData.get("startingBalance") ?? "0",
    maxPlayers: formData.get("maxPlayers"),
    visibility: formData.get("visibility") ?? "private",
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const { name, password, currencySymbol, gameType, potRefill, startingBalance, maxPlayers, visibility } =
    parsed.data;
  if (password && password.length < 4) {
    return { error: "Room password must be at least 4 characters" };
  }

  const startingBalanceCents =
    startingBalance.trim() === "" || startingBalance.trim() === "0"
      ? 0
      : parseAmountToCents(startingBalance);
  if (startingBalanceCents === null) {
    return { error: "Starting balance must be a positive amount" };
  }

  let potRefillCents: number | null = null;
  if (gameType === "in_between") {
    potRefillCents = parseAmountToCents(potRefill);
    if (potRefillCents === null) {
      return { error: "Enter a pot refill amount greater than zero" };
    }
  }

  if (maxPlayers !== null && (!Number.isInteger(maxPlayers) || maxPlayers < 2 || maxPlayers > 20)) {
    return { error: "Player limit must be between 2 and 20" };
  }

  const passwordHash = password ? hashPassword(password) : null;

  for (let attempt = 0; attempt < 6; attempt += 1) {
    const code = generateRoomCode();
    const request =
      gameType === "in_between"
        ? supabase.rpc("create_in_between_room", {
            p_name: name,
            p_code: code,
            p_currency_symbol: currencySymbol,
            p_pot_refill_cents: potRefillCents as number,
            p_max_players: maxPlayers as number,
            p_visibility: visibility,
            p_password_hash: passwordHash ?? undefined,
          })
        : supabase.rpc("create_room", {
            p_name: name,
            p_code: code,
            p_currency_symbol: currencySymbol,
            p_starting_balance_cents: startingBalanceCents,
            p_max_players: maxPlayers as number,
            p_visibility: visibility,
            p_password_hash: passwordHash ?? undefined,
          });
    const { data: room, error } = await request;

    if (!error && room) {
      revalidatePath("/rooms");
      revalidatePath("/dashboard");
      redirect(`/rooms/${room.id}`);
    }

    if (error?.code !== "23505") {
      return { error: errorMessage(error) };
    }
  }

  return { error: "Could not generate a room code. Please try again." };
}

export async function joinRoomAction(input: {
  code: string;
  password?: string;
}): Promise<ActionResult<{ roomId: string }>> {
  const code = input.code.trim().toUpperCase();
  if (!code) return { ok: false, error: "Enter a room code" };

  const admin = createAdminClient();
  const { data: room } = await admin.from("rooms").select("*").eq("code", code).maybeSingle();
  if (!room) return { ok: false, error: "Room not found" };
  if (room.status !== "open") return { ok: false, error: "This room is closed" };

  const { data: secret } = await admin
    .from("room_secrets")
    .select("password_hash")
    .eq("room_id", room.id)
    .maybeSingle();

  if (secret && !verifyPassword(input.password ?? "", secret.password_hash)) {
    return { ok: false, error: "Incorrect room password" };
  }

  const context = await getAuthContext();
  let userId = context.user?.id ?? null;

  // Guests use an anonymous Supabase session, never an email/password account.
  if (!userId) {
    const { data, error } = await context.supabase.auth.signInAnonymously();
    if (error || !data.user) {
      return {
        ok: false,
        error: "Guest access is unavailable right now. Please create an account.",
      };
    }
    userId = data.user.id;
  }

  const isGuest = !context.profile;
  let guestName: string | null = null;
  let guestAvatar: string | null = null;

  for (let attempt = 0; attempt < 6; attempt += 1) {
    if (isGuest) {
      guestName = randomGuestName();
      guestAvatar = avatarFor(guestName);
    }

    const { data: participant, error } = await admin.rpc("join_room_as_user", {
      p_room_id: room.id,
      p_user_id: userId,
      p_is_guest: isGuest,
      p_guest_name: guestName ?? undefined,
      p_guest_avatar: guestAvatar ?? undefined,
    });

    if (!error && participant) {
      revalidatePath("/", "layout");
      return { ok: true, roomId: room.id };
    }

    if (!isGuest) return { ok: false, error: errorMessage(error) };
    const message = errorMessage(error);
    if (!/already taken|duplicate|unique/i.test(message)) {
      return { ok: false, error: message };
    }
  }

  return { ok: false, error: "Could not reserve a guest name. Please try again." };
}

export async function joinRoomWithPasswordAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = joinRoomSchema.safeParse({ password: formData.get("password") });
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const code = String(formData.get("code") ?? "");
  const result = await joinRoomAction({ code, password: parsed.data.password });
  if (!result.ok) return { error: result.error };
  redirect(`/rooms/${result.roomId}`);
}

export async function updateRoomAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const roomId = String(formData.get("roomId") ?? "");
  const { profile, user } = await requireProfile(`/rooms/${roomId}`);
  if (!profile) return { error: "Only registered players can edit rooms" };

  const parsed = roomSettingsSchema.safeParse({
    name: formData.get("name"),
    password: formData.get("password"),
    currencySymbol: formData.get("currencySymbol"),
    gameType: formData.get("gameType") ?? "blackjack",
    potRefill: formData.get("potRefill") ?? "",
    startingBalance: formData.get("startingBalance") ?? "0",
    maxPlayers: formData.get("maxPlayers"),
    visibility: formData.get("visibility") ?? "private",
    removePassword: formData.get("removePassword") ?? undefined,
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const admin = createAdminClient();
  const { data: room } = await admin.from("rooms").select("*").eq("id", roomId).maybeSingle();
  if (!room) return { error: "Room not found" };
  if (room.owner_id !== user.id) return { error: "Only the room owner can edit settings" };
  if (parsed.data.gameType !== room.game_type) {
    return { error: "The game type cannot be changed after the room is created" };
  }

  const startingBalanceCents =
    room.game_type === "in_between"
      ? 0
      : parsed.data.startingBalance.trim() === "" || parsed.data.startingBalance.trim() === "0"
        ? 0
        : parseAmountToCents(parsed.data.startingBalance);
  if (startingBalanceCents === null) return { error: "Invalid starting balance" };

  let potRefillCents: number | null = null;
  if (room.game_type === "in_between") {
    potRefillCents = parseAmountToCents(parsed.data.potRefill);
    if (potRefillCents === null) return { error: "Enter a pot refill amount greater than zero" };
    if (potRefillCents !== Number(room.pot_refill_cents)) {
      const { data: activeSession } = await admin
        .from("game_sessions")
        .select("id")
        .eq("room_id", roomId)
        .eq("status", "active")
        .maybeSingle();
      if (activeSession) {
        return { error: "Finish the active game before changing the pot refill amount" };
      }
    }
  }

  const { count } = await admin
    .from("room_participants")
    .select("id", { count: "exact", head: true })
    .eq("room_id", roomId)
    .is("removed_at", null);

  if (parsed.data.maxPlayers !== null && (count ?? 0) > parsed.data.maxPlayers) {
    return { error: "Player limit cannot be lower than the current number of players" };
  }

  const { error } = await admin
    .from("rooms")
    .update({
      name: parsed.data.name,
      currency_symbol: parsed.data.currencySymbol,
      starting_balance_cents: startingBalanceCents,
      pot_refill_cents: potRefillCents,
      max_players: parsed.data.maxPlayers,
      visibility: parsed.data.visibility,
    })
    .eq("id", roomId);
  if (error) return { error: errorMessage(error) };

  if (parsed.data.removePassword === "on") {
    await admin.from("room_secrets").delete().eq("room_id", roomId);
  } else if (parsed.data.password) {
    if (parsed.data.password.length < 4) return { error: "Room password must be at least 4 characters" };
    await admin
      .from("room_secrets")
      .upsert({ room_id: roomId, password_hash: hashPassword(parsed.data.password) });
  }

  revalidatePath(`/rooms/${roomId}`);
  revalidatePath("/rooms");
  return { success: "Room settings updated" };
}

export async function removePlayerAction(
  roomId: string,
  participantId: string,
): Promise<ActionResult> {
  await requireProfile(`/rooms/${roomId}`);
  const { supabase } = await getAuthContext();
  const { error } = await supabase.rpc("remove_participant", { p_participant_id: participantId });
  if (error) return { ok: false, error: errorMessage(error) };
  revalidatePath(`/rooms/${roomId}`);
  return { ok: true };
}

export async function closeRoomAction(roomId: string): Promise<ActionResult> {
  await requireProfile(`/rooms/${roomId}`);
  const { supabase } = await getAuthContext();
  const { error } = await supabase.rpc("close_room", { p_room_id: roomId });
  if (error) return { ok: false, error: errorMessage(error) };
  revalidatePath("/rooms");
  revalidatePath(`/rooms/${roomId}`);
  return { ok: true };
}

export async function startSessionAction(
  roomId: string,
  dealerParticipantId: string,
): Promise<ActionResult<{ sessionId: string }>> {
  await requireProfile(`/rooms/${roomId}`);
  const { supabase } = await getAuthContext();
  const { data, error } = await supabase.rpc("start_session", {
    p_room_id: roomId,
    p_dealer_participant_id: dealerParticipantId,
  });
  if (error || !data) return { ok: false, error: errorMessage(error) };
  revalidatePath(`/rooms/${roomId}`);
  revalidatePath("/dashboard");
  return { ok: true, sessionId: data };
}

export async function startInBetweenSessionAction(
  roomId: string,
): Promise<ActionResult<{ sessionId: string }>> {
  await requireProfile(`/rooms/${roomId}`);
  const { supabase } = await getAuthContext();
  const { data, error } = await supabase.rpc("start_in_between_session", {
    p_room_id: roomId,
  });
  if (error || !data) return { ok: false, error: errorMessage(error) };
  revalidatePath(`/rooms/${roomId}`);
  revalidatePath("/dashboard");
  return { ok: true, sessionId: data };
}
