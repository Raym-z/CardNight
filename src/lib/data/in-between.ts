import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/lib/database.types";
import type { RoomRow, SessionRow } from "@/lib/data/rooms";

export type InBetweenEntryKind = Database["public"]["Enums"]["in_between_entry_kind"];
export type InBetweenTurnAction = Database["public"]["Enums"]["in_between_turn_action"];
export type InBetweenPotStatus = Database["public"]["Enums"]["in_between_pot_status"];

export type InBetweenSeatView = {
  sessionParticipantId: string;
  participantId: string;
  userId: string | null;
  isGuest: boolean;
  displayName: string;
  avatarUrl: string | null;
  turnOrder: number;
  wantsNextPot: boolean;
  isInCurrentPot: boolean;
  paidCents: number;
  wonCents: number;
  netCents: number;
};

export type InBetweenPotView = {
  id: string;
  potNumber: number;
  status: InBetweenPotStatus;
  openedReason: string;
  potCents: number;
  contributorCount: number;
  betCount: number;
  hasBets: boolean;
  openedAt: string;
  closedAt: string | null;
};

export type InBetweenEntryView = {
  id: string;
  potId: string;
  sessionParticipantId: string;
  displayName: string;
  kind: InBetweenEntryKind;
  direction: number;
  amountCents: number;
  isAllIn: boolean;
  note: string | null;
  reversedAt: string | null;
  createdAt: string;
};

export type InBetweenTurnView = {
  id: string;
  potId: string;
  sessionParticipantId: string;
  displayName: string;
  action: InBetweenTurnAction;
  betCents: number | null;
  reversedAt: string | null;
  createdAt: string;
};

export type InBetweenDetails = {
  session: SessionRow;
  room: RoomRow;
  seats: InBetweenSeatView[];
  pots: InBetweenPotView[];
  activePot: InBetweenPotView | null;
  entries: InBetweenEntryView[];
  turns: InBetweenTurnView[];
  currentTurnParticipantId: string | null;
  refillCents: number;
  viewerSeat: InBetweenSeatView | null;
  isOwner: boolean;
};

export async function getInBetweenDetails(
  sessionId: string,
  userId: string | null,
): Promise<InBetweenDetails | null> {
  const admin = createAdminClient();

  const { data: session } = await admin.from("game_sessions").select("*").eq("id", sessionId).maybeSingle();
  if (!session) return null;

  const { data: room } = await admin.from("rooms").select("*").eq("id", session.room_id).maybeSingle();
  if (!room) return null;

  const [
    { data: seatRows },
    { data: potRows },
    { data: entryRows },
    { data: turnRows },
    { data: config },
  ] = await Promise.all([
    admin
      .from("v_in_between_player_balances")
      .select("*")
      .eq("session_id", sessionId)
      .order("turn_order", { ascending: true }),
    admin
      .from("v_in_between_pot_totals")
      .select("*")
      .eq("session_id", sessionId)
      .order("pot_number", { ascending: false }),
    admin
      .from("in_between_pot_entries")
      .select("*")
      .eq("session_id", sessionId)
      .order("created_at", { ascending: false }),
    admin
      .from("in_between_turns")
      .select("*")
      .eq("session_id", sessionId)
      .order("created_at", { ascending: false })
      .limit(150),
    admin.from("in_between_sessions").select("*").eq("session_id", sessionId).maybeSingle(),
  ]);

  const seats: InBetweenSeatView[] = (seatRows ?? []).map((row) => ({
    sessionParticipantId: row.session_participant_id,
    participantId: row.room_participant_id,
    userId: row.user_id,
    isGuest: row.is_guest,
    displayName: row.display_name,
    avatarUrl: row.avatar_url,
    turnOrder: row.turn_order,
    wantsNextPot: row.wants_next_pot,
    isInCurrentPot: row.is_in_current_pot,
    paidCents: Number(row.paid_cents ?? 0),
    wonCents: Number(row.won_cents ?? 0),
    netCents: Number(row.net_cents ?? 0),
  }));
  const seatById = new Map(seats.map((seat) => [seat.sessionParticipantId, seat]));

  const pots: InBetweenPotView[] = (potRows ?? []).map((row) => ({
    id: row.pot_id,
    potNumber: row.pot_number,
    status: row.status,
    openedReason: row.opened_reason,
    potCents: Number(row.pot_cents ?? 0),
    contributorCount: Number(row.contributor_count ?? 0),
    betCount: Number(row.bet_count ?? 0),
    hasBets: Boolean(row.has_bets),
    openedAt: row.opened_at,
    closedAt: row.closed_at,
  }));

  const entries: InBetweenEntryView[] = (entryRows ?? []).map((row) => ({
    id: row.id,
    potId: row.pot_id,
    sessionParticipantId: row.session_participant_id,
    displayName: seatById.get(row.session_participant_id)?.displayName ?? "Unknown",
    kind: row.kind,
    direction: row.direction,
    amountCents: Number(row.amount_cents),
    isAllIn: row.is_all_in,
    note: row.note,
    reversedAt: row.reversed_at,
    createdAt: row.created_at,
  }));

  const turns: InBetweenTurnView[] = (turnRows ?? []).map((row) => ({
    id: row.id,
    potId: row.pot_id,
    sessionParticipantId: row.session_participant_id,
    displayName: seatById.get(row.session_participant_id)?.displayName ?? "Unknown",
    action: row.action,
    betCents: row.bet_cents === null ? null : Number(row.bet_cents),
    reversedAt: row.reversed_at,
    createdAt: row.created_at,
  }));

  const viewerSeat = userId ? (seats.find((seat) => seat.userId === userId) ?? null) : null;

  return {
    session,
    room,
    seats,
    pots,
    activePot: pots.find((pot) => pot.status === "active") ?? null,
    entries,
    turns,
    currentTurnParticipantId: config?.current_turn_participant_id ?? null,
    refillCents: Number(config?.refill_cents ?? room.pot_refill_cents ?? 0),
    viewerSeat,
    isOwner: room.owner_id === userId,
  };
}
