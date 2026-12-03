import "server-only";

import type { Database } from "@/lib/database.types";
import { createAdminClient } from "@/lib/supabase/admin";
import type { IndividualDebt, SettlementTransfer } from "@/lib/finance/settlement";
import { pairwiseDebts, type LedgerEntry } from "@/lib/finance/settlement";
import type { Json } from "@/lib/database.types";

export type RoomRow = Database["public"]["Tables"]["rooms"]["Row"];
export type ParticipantRow = Database["public"]["Tables"]["room_participants"]["Row"];
export type SessionRow = Database["public"]["Tables"]["game_sessions"]["Row"];
export type RoundRow = Database["public"]["Tables"]["game_rounds"]["Row"];
export type TransactionRow = Database["public"]["Tables"]["game_transactions"]["Row"];
export type SettlementRow = Database["public"]["Tables"]["settlements"]["Row"];
export type SettlementTransferRow = Database["public"]["Tables"]["settlement_transfers"]["Row"];

export type SessionStanding = {
  sessionParticipantId: string;
  participantId: string;
  userId: string | null;
  isGuest: boolean;
  displayName: string;
  avatarUrl: string | null;
  balanceCents: number;
  startingBalanceCents: number;
};

export type RoundView = {
  id: string;
  roundNumber: number;
  dealerSessionParticipantId: string;
  dealerName: string;
  dealerAvatarUrl: string | null;
  status: RoundRow["status"];
  startedAt: string;
  endedAt: string | null;
  transactionCount: number;
};

export type TransactionView = {
  id: string;
  kind: TransactionRow["kind"];
  roundId: string;
  fromParticipantId: string;
  toParticipantId: string;
  fromName: string;
  toName: string;
  amountCents: number;
  note: string | null;
  createdAt: string;
  reversedAt: string | null;
  createdByName: string | null;
  roundNumber: number;
};

export type SettlementTransferView = {
  id: string;
  fromParticipantId: string;
  toParticipantId: string;
  fromName: string;
  toName: string;
  amountCents: number;
  status: SettlementTransferRow["status"];
  paidAt: string | null;
  confirmedAt: string | null;
};

export type SettlementView = {
  id: string;
  status: SettlementRow["status"];
  totalCents: number;
  transferCount: number;
  optimizedTransfers: SettlementTransferView[];
  individualDebts: IndividualDebt[];
  savedTransfers: number;
  settledAt: string | null;
};

export type RoomOverview = {
  room: RoomRow;
  participants: ParticipantRow[];
  viewer: ParticipantRow | null;
  activeSession: SessionRow | null;
  latestSession: SessionRow | null;
  hasPassword: boolean;
  isOwner: boolean;
};

export type SessionDetails = {
  session: SessionRow;
  room: RoomRow;
  standings: SessionStanding[];
  rounds: RoundView[];
  transactions: TransactionView[];
  activeRound: RoundView | null;
  settlement: SettlementView | null;
  viewer: ParticipantRow | null;
  viewerSessionParticipantId: string | null;
  isOwner: boolean;
  canOperate: boolean;
};

function memberCount(participants: ParticipantRow[]): number {
  return participants.filter((participant) => !participant.removed_at).length;
}

export async function getRoomByCode(code: string): Promise<RoomRow | null> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("rooms")
    .select("*")
    .eq("code", code.trim().toUpperCase())
    .maybeSingle();
  return data;
}

export async function getJoinRoomPreview(code: string, userId: string | null) {
  const admin = createAdminClient();
  const room = await getRoomByCode(code);
  if (!room) return null;

  const [{ data: participants }, { data: secrets }, { data: owner }] = await Promise.all([
    admin.from("room_participants").select("*").eq("room_id", room.id).is("removed_at", null),
    admin.from("room_secrets").select("room_id").eq("room_id", room.id).maybeSingle(),
    admin.from("profiles").select("id, display_name, avatar_url").eq("id", room.owner_id).maybeSingle(),
  ]);

  const viewer = userId
    ? ((participants ?? []).find((participant) => participant.user_id === userId) ?? null)
    : null;

  return {
    room,
    participants: participants ?? [],
    participantCount: memberCount(participants ?? []),
    hasPassword: Boolean(secrets),
    owner: owner ?? null,
    viewer,
  };
}

export async function getRoomOverview(roomId: string, userId: string | null): Promise<RoomOverview | null> {
  const admin = createAdminClient();
  const { data: room } = await admin.from("rooms").select("*").eq("id", roomId).maybeSingle();
  if (!room) return null;

  const [{ data: participants }, { data: activeSession }, { data: latestSession }, { data: secrets }] =
    await Promise.all([
      admin.from("room_participants").select("*").eq("room_id", roomId).is("removed_at", null).order("joined_at"),
      admin
        .from("game_sessions")
        .select("*")
        .eq("room_id", roomId)
        .eq("status", "active")
        .maybeSingle(),
      admin
        .from("game_sessions")
        .select("*")
        .eq("room_id", roomId)
        .neq("status", "active")
        .order("started_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      admin.from("room_secrets").select("room_id").eq("room_id", roomId).maybeSingle(),
    ]);

  const viewer = userId
    ? ((participants ?? []).find((participant) => participant.user_id === userId) ?? null)
    : null;

  return {
    room,
    participants: participants ?? [],
    viewer,
    activeSession: activeSession ?? null,
    latestSession: latestSession ?? null,
    hasPassword: Boolean(secrets),
    isOwner: room.owner_id === userId,
  };
}

type StandingRow = Database["public"]["Views"]["v_session_standings"]["Row"];

function toStanding(row: StandingRow): SessionStanding {
  return {
    sessionParticipantId: row.session_participant_id,
    participantId: row.participant_id,
    userId: row.user_id,
    isGuest: row.is_guest,
    displayName: row.display_name,
    avatarUrl: row.avatar_url,
    balanceCents: Number(row.balance_cents ?? 0),
    startingBalanceCents: Number(row.starting_balance_cents ?? 0),
  };
}

export async function getSessionDetails(
  sessionId: string,
  userId: string | null,
): Promise<SessionDetails | null> {
  const admin = createAdminClient();
  const { data: session } = await admin.from("game_sessions").select("*").eq("id", sessionId).maybeSingle();
  if (!session) return null;

  const { data: room } = await admin.from("rooms").select("*").eq("id", session.room_id).maybeSingle();
  if (!room) return null;

  const [
    { data: participants },
    { data: standingsRows },
    { data: rounds },
    { data: transactions },
    { data: settlement },
  ] = await Promise.all([
    admin
      .from("room_participants")
      .select("*")
      .eq("room_id", session.room_id)
      .is("removed_at", null),
    admin.from("v_session_standings").select("*").eq("session_id", sessionId),
    admin
      .from("game_rounds")
      .select("*")
      .eq("session_id", sessionId)
      .order("round_number", { ascending: false }),
    admin
      .from("game_transactions")
      .select("*")
      .eq("session_id", sessionId)
      .order("created_at", { ascending: false }),
    admin.from("settlements").select("*").eq("session_id", sessionId).maybeSingle(),
  ]);

  const viewer = userId
    ? ((participants ?? []).find((participant) => participant.user_id === userId) ?? null)
    : null;

  const standings = (standingsRows ?? []).map(toStanding);
  const standingById = new Map(standings.map((standing) => [standing.sessionParticipantId, standing]));
  const roomParticipantName = new Map(
    (participants ?? []).map((participant) => [participant.id, participant.display_name]),
  );

  const transactionsWithNames = (transactions ?? []) as TransactionRow[];
  const roundById = new Map((rounds ?? []).map((round) => [round.id, round]));

  const transactionViews: TransactionView[] = transactionsWithNames.map((transaction) => {
    const round = roundById.get(transaction.round_id);
    return {
      id: transaction.id,
      kind: transaction.kind,
      roundId: transaction.round_id,
      fromParticipantId: transaction.from_participant_id,
      toParticipantId: transaction.to_participant_id,
      fromName: standingById.get(transaction.from_participant_id)?.displayName ?? "Unknown",
      toName: standingById.get(transaction.to_participant_id)?.displayName ?? "Unknown",
      amountCents: Number(transaction.amount_cents),
      note: transaction.note,
      createdAt: transaction.created_at,
      reversedAt: transaction.reversed_at,
      createdByName: transaction.created_by
        ? (roomParticipantName.get(transaction.created_by) ?? null)
        : null,
      roundNumber: round?.round_number ?? 0,
    };
  });

  const transactionCountByRound = new Map<string, number>();
  transactionsWithNames.forEach((transaction) => {
    transactionCountByRound.set(
      transaction.round_id,
      (transactionCountByRound.get(transaction.round_id) ?? 0) + 1,
    );
  });

  const roundViews: RoundView[] = (rounds ?? []).map((round) => {
    const dealer = standingById.get(round.dealer_participant_id);
    return {
      id: round.id,
      roundNumber: round.round_number,
      dealerSessionParticipantId: round.dealer_participant_id,
      dealerName: dealer?.displayName ?? "Unknown",
      dealerAvatarUrl: dealer?.avatarUrl ?? null,
      status: round.status,
      startedAt: round.started_at,
      endedAt: round.ended_at,
      transactionCount: transactionCountByRound.get(round.id) ?? 0,
    };
  });

  const activeRound = roundViews.find((round) => round.status === "active") ?? null;

  let settlementView: SettlementView | null = null;
  if (settlement) {
    const { data: transfers } = await admin
      .from("settlement_transfers")
      .select("*")
      .eq("settlement_id", settlement.id)
      .order("amount_cents", { ascending: false });

    const optimized: SettlementTransferView[] = (transfers ?? []).map((transfer) => ({
      id: transfer.id,
      fromParticipantId: transfer.from_participant_id,
      toParticipantId: transfer.to_participant_id,
      fromName: standingById.get(transfer.from_participant_id)?.displayName ?? "Unknown",
      toName: standingById.get(transfer.to_participant_id)?.displayName ?? "Unknown",
      amountCents: Number(transfer.amount_cents),
      status: transfer.status,
      paidAt: transfer.paid_at,
      confirmedAt: transfer.confirmed_at,
    }));

    const debtsFromJson = Array.isArray(settlement.individual_debts)
      ? (settlement.individual_debts as unknown[])
          .map((item) => {
            if (!item || typeof item !== "object") return null;
            const record = item as Record<string, unknown>;
            if (
              typeof record.fromParticipantId !== "string" ||
              typeof record.toParticipantId !== "string" ||
              typeof record.amountCents !== "number"
            ) {
              return null;
            }
            return {
              fromParticipantId: record.fromParticipantId,
              toParticipantId: record.toParticipantId,
              amountCents: record.amountCents,
            } satisfies IndividualDebt;
          })
          .filter((item): item is IndividualDebt => item !== null)
      : [];

    const fallbackDebts = pairwiseDebts(
      transactionsWithNames.map(
        (transaction): LedgerEntry => ({
          fromParticipantId: transaction.from_participant_id,
          toParticipantId: transaction.to_participant_id,
          amountCents: Number(transaction.amount_cents),
        }),
      ),
    );

    const individualDebts = debtsFromJson.length > 0 ? sortDebts(debtsFromJson) : fallbackDebts;

    settlementView = {
      id: settlement.id,
      status: settlement.status,
      totalCents: Number(settlement.total_cents),
      transferCount: settlement.transfer_count,
      optimizedTransfers: optimized,
      individualDebts,
      savedTransfers: Math.max(0, individualDebts.length - optimized.length),
      settledAt: settlement.settled_at,
    };
  }

  const activeDealer = activeRound
    ? standingById.get(activeRound.dealerSessionParticipantId)
    : null;
  const viewerStanding = viewer
    ? standings.find((standing) => standing.participantId === viewer.id)
    : null;

  return {
    session,
    room,
    standings,
    rounds: roundViews,
    transactions: transactionViews,
    activeRound,
    settlement: settlementView,
    viewer,
    viewerSessionParticipantId: viewerStanding?.sessionParticipantId ?? null,
    isOwner: Boolean(userId && room.owner_id === userId),
    canOperate: Boolean(
      userId &&
        (room.owner_id === userId ||
          (activeDealer?.userId && activeDealer.userId === userId)),
    ),
  };
}

function sortDebts(debts: IndividualDebt[]): IndividualDebt[] {
  return [...debts].sort(
    (a, b) =>
      b.amountCents - a.amountCents ||
      a.fromParticipantId.localeCompare(b.fromParticipantId),
  );
}

export type RoomSummary = {
  room: RoomRow;
  participants: ParticipantRow[];
  activeSessionId: string | null;
  latestSessionAt: string | null;
  role: ParticipantRow["role"];
};

export async function getRoomsForUser(userId: string): Promise<RoomSummary[]> {
  const admin = createAdminClient();
  const { data: memberships } = await admin
    .from("room_participants")
    .select("*")
    .eq("user_id", userId)
    .is("removed_at", null);

  if (!memberships?.length) return [];

  const roomIds = memberships.map((membership) => membership.room_id);
  const [{ data: rooms }, { data: participants }, { data: sessions }] = await Promise.all([
    admin.from("rooms").select("*").in("id", roomIds).order("created_at", { ascending: false }),
    admin.from("room_participants").select("*").in("room_id", roomIds).is("removed_at", null),
    admin
      .from("game_sessions")
      .select("*")
      .in("room_id", roomIds)
      .order("started_at", { ascending: false }),
  ]);

  const membershipByRoom = new Map(memberships.map((membership) => [membership.room_id, membership]));

  return (rooms ?? []).map((room) => {
    const roomParticipants = (participants ?? []).filter((participant) => participant.room_id === room.id);
    const roomSessions = (sessions ?? []).filter((session) => session.room_id === room.id);
    return {
      room,
      participants: roomParticipants,
      activeSessionId: roomSessions.find((session) => session.status === "active")?.id ?? null,
      latestSessionAt:
        roomSessions.find((session) => session.status !== "active")?.started_at ?? null,
      role: membershipByRoom.get(room.id)?.role ?? "member",
    };
  });
}

export async function getPublicRooms(userId: string): Promise<RoomSummary[]> {
  const admin = createAdminClient();
  const { data: memberships } = await admin
    .from("room_participants")
    .select("room_id")
    .eq("user_id", userId)
    .is("removed_at", null);
  const joined = new Set((memberships ?? []).map((membership) => membership.room_id));

  const { data: rooms } = await admin
    .from("rooms")
    .select("*")
    .eq("visibility", "public")
    .eq("status", "open")
    .order("created_at", { ascending: false })
    .limit(24);

  const open = (rooms ?? []).filter((room) => !joined.has(room.id));
  if (!open.length) return [];

  const roomIds = open.map((room) => room.id);
  const [{ data: participants }, { data: sessions }] = await Promise.all([
    admin.from("room_participants").select("*").in("room_id", roomIds).is("removed_at", null),
    admin
      .from("game_sessions")
      .select("*")
      .in("room_id", roomIds)
      .order("started_at", { ascending: false }),
  ]);

  return open.map((room) => ({
    room,
    participants: (participants ?? []).filter((participant) => participant.room_id === room.id),
    activeSessionId:
      (sessions ?? []).find((session) => session.room_id === room.id && session.status === "active")?.id ??
      null,
    latestSessionAt:
      (sessions ?? []).find((session) => session.room_id === room.id && session.status !== "active")
        ?.started_at ?? null,
    role: "member",
  }));
}

export function parseIndividualDebts(value: Json): IndividualDebt[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const record = item as Record<string, unknown>;
    if (
      typeof record.fromParticipantId === "string" &&
      typeof record.toParticipantId === "string" &&
      typeof record.amountCents === "number"
    ) {
      return [
        {
          fromParticipantId: record.fromParticipantId,
          toParticipantId: record.toParticipantId,
          amountCents: record.amountCents,
        },
      ];
    }
    return [];
  });
}

export type { SettlementTransfer };
