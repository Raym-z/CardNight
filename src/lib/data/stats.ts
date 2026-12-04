import "server-only";

import type { Database } from "@/lib/database.types";
import { createAdminClient } from "@/lib/supabase/admin";

export type ProfileRow = Database["public"]["Tables"]["profiles"]["Row"];
export type ParticipantRow = Database["public"]["Tables"]["room_participants"]["Row"];
export type SessionRow = Database["public"]["Tables"]["game_sessions"]["Row"];
export type RoomRow = Database["public"]["Tables"]["rooms"]["Row"];
export type FriendRequestRow = Database["public"]["Tables"]["friendship_requests"]["Row"];

export type ProfileStats = {
  sessionsPlayed: number;
  totalWinningsCents: number;
  totalLossesCents: number;
  netCents: number;
  wins: number;
  losses: number;
  winRate: number;
};

export const EMPTY_STATS: ProfileStats = {
  sessionsPlayed: 0,
  totalWinningsCents: 0,
  totalLossesCents: 0,
  netCents: 0,
  wins: 0,
  losses: 0,
  winRate: 0,
};

type StatsSource = {
  sessions_played: number | null;
  wins: number | null;
  total_winnings_cents: number | null;
  total_losses_cents: number | null;
  net_cents: number | null;
  losses: number | null;
};

function toStats(row: StatsSource | null | undefined): ProfileStats {
  if (!row) return EMPTY_STATS;
  const sessionsPlayed = Number(row.sessions_played ?? 0);
  const wins = Number(row.wins ?? 0);
  return {
    sessionsPlayed,
    totalWinningsCents: Number(row.total_winnings_cents ?? 0),
    totalLossesCents: Number(row.total_losses_cents ?? 0),
    netCents: Number(row.net_cents ?? 0),
    wins,
    losses: Number(row.losses ?? 0),
    winRate: sessionsPlayed > 0 ? wins / sessionsPlayed : 0,
  };
}

export async function getProfileStats(userId: string): Promise<ProfileStats> {
  const admin = createAdminClient();
  const { data } = await admin.from("v_profile_stats").select("*").eq("user_id", userId).maybeSingle();
  return toStats(data);
}

export type LeaderboardEntry = ProfileStats & {
  rank: number;
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  isGuest: boolean;
};

export async function getLeaderboard(
  viewerId: string,
  scope: "global" | "friends",
): Promise<LeaderboardEntry[]> {
  const admin = createAdminClient();
  const [{ data: rows }, { data: friendships }] = await Promise.all([
    admin.from("v_leaderboard_stats").select("*"),
    scope === "friends"
      ? admin.from("friendships").select("friend_id").eq("user_id", viewerId)
      : Promise.resolve({ data: [] as { friend_id: string }[] }),
  ]);

  const friendIds = new Set((friendships ?? []).map((friendship) => friendship.friend_id));
  type LeaderboardRow = Database["public"]["Views"]["v_leaderboard_stats"]["Row"];
  type IdentifiedRow = LeaderboardRow & { user_id: string };
  const filtered = (rows ?? []).filter((row): row is IdentifiedRow => {
    if (!row.user_id) return false;
    if (scope === "global") return true;
    return !row.is_guest && (friendIds.has(row.user_id) || row.user_id === viewerId);
  });

  return filtered
    .map((row) => {
      const stats = toStats(row);
      return {
        ...stats,
        rank: 0,
        userId: row.user_id,
        displayName: row.display_name ?? "Guest",
        avatarUrl: row.avatar_url,
        isGuest: Boolean(row.is_guest),
      };
    })
    .sort(
      (a, b) =>
        b.netCents - a.netCents ||
        b.totalWinningsCents - a.totalWinningsCents ||
        a.displayName.localeCompare(b.displayName),
    )
    .map((entry, index) => ({ ...entry, rank: index + 1 }));
}

export type SessionResult = {
  sessionId: string;
  roomId: string;
  roomName: string;
  gameType: SessionRow["game_type"];
  startedAt: string;
  endedAt: string | null;
  balanceCents: number;
  currencySymbol: string;
  participantCount: number;
  sessionNumber: number;
};

type ResultBundle = {
  results: SessionResult[];
  series: { date: string; balanceCents: number; cumulativeCents: number }[];
};

async function loadResults(
  userId: string,
  options: { limit: number; includeSeries: boolean },
): Promise<ResultBundle> {
  const admin = createAdminClient();

  const { data: participants } = await admin
    .from("room_participants")
    .select("*")
    .eq("user_id", userId);
  const participantIds = (participants ?? []).map((participant) => participant.id);
  if (participantIds.length === 0) return { results: [], series: [] };

  const { data: sessionParticipants } = await admin
    .from("session_participants")
    .select("*")
    .in("participant_id", participantIds)
    .not("final_balance_cents", "is", null)
    .order("created_at", { ascending: false });

  const relevant = sessionParticipants ?? [];
  if (relevant.length === 0) return { results: [], series: [] };

  const sessionIds = [...new Set(relevant.map((row) => row.session_id))];
  const { data: sessions } = await admin
    .from("game_sessions")
    .select("*")
    .in("id", sessionIds)
    .eq("status", "completed")
    .order("started_at", { ascending: false });

  if (!sessions?.length) return { results: [], series: [] };

  const roomIds = [...new Set(sessions.map((session) => session.room_id))];
  const [{ data: rooms }, { data: allSessionParticipants }] = await Promise.all([
    admin.from("rooms").select("*").in("id", roomIds),
    admin.from("session_participants").select("*").in("session_id", sessions.map((session) => session.id)),
  ]);

  const roomById = new Map((rooms ?? []).map((room) => [room.id, room]));
  const participantSessionIds = new Set(relevant.map((row) => row.session_id));
  const participantCountBySession = new Map<string, number>();
  (allSessionParticipants ?? []).forEach((row) => {
    participantCountBySession.set(
      row.session_id,
      (participantCountBySession.get(row.session_id) ?? 0) + 1,
    );
  });

  const balanceBySession = new Map<string, number>();
  relevant.forEach((row) => {
    balanceBySession.set(row.session_id, Number(row.final_balance_cents ?? 0));
  });

  const results: SessionResult[] = sessions
    .filter((session) => participantSessionIds.has(session.id))
    .slice(0, options.limit)
    .flatMap((session) => {
      const room = roomById.get(session.room_id);
      if (!room) return [];
      return [
        {
          sessionId: session.id,
          roomId: session.room_id,
          roomName: room.name,
          gameType: session.game_type,
          startedAt: session.started_at,
          endedAt: session.ended_at,
          balanceCents: balanceBySession.get(session.id) ?? 0,
          currencySymbol: room.currency_symbol,
          participantCount: participantCountBySession.get(session.id) ?? 0,
          sessionNumber: session.session_number,
        },
      ];
    });

  let series: ResultBundle["series"] = [];
  if (options.includeSeries) {
    let cumulative = 0;
    series = [...results]
      .reverse()
      .map((result) => {
        cumulative += result.balanceCents;
        return {
          date: result.startedAt,
          balanceCents: result.balanceCents,
          cumulativeCents: cumulative,
        };
      });
  }

  return { results, series };
}

export async function getRecentResults(userId: string, limit = 6): Promise<SessionResult[]> {
  return (await loadResults(userId, { limit, includeSeries: false })).results;
}

export async function getPerformanceSeries(userId: string) {
  return (await loadResults(userId, { limit: 100, includeSeries: true })).series;
}

export type FriendRequestView = {
  id: string;
  createdAt: string;
  profile: {
    id: string;
    displayName: string;
    avatarUrl: string | null;
  };
};

export type FriendView = {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  stats: ProfileStats;
};

export async function getFriendsData(userId: string) {
  const admin = createAdminClient();
  const [{ data: friendships }, { data: requests }, { data: statsRows }] = await Promise.all([
    admin.from("friendships").select("*").eq("user_id", userId),
    admin
      .from("friendship_requests")
      .select("*")
      .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`)
      .eq("status", "pending")
      .order("created_at", { ascending: false }),
    admin.from("v_profile_stats").select("*"),
  ]);

  const friendIds = (friendships ?? []).map((friendship) => friendship.friend_id);
  const requestProfileIds = (requests ?? []).flatMap((request) => [
    request.requester_id,
    request.addressee_id,
  ]);
  const profileIds = [...new Set([...friendIds, ...requestProfileIds])];

  const { data: profiles } = profileIds.length
    ? await admin.from("profiles").select("*").in("id", profileIds)
    : { data: [] as ProfileRow[] };

  const profileById = new Map((profiles ?? []).map((profile) => [profile.id, profile]));
  const statsById = new Map((statsRows ?? []).map((row) => [row.user_id, toStats(row)]));

  const friends: FriendView[] = friendIds.flatMap((friendId) => {
    const profile = profileById.get(friendId);
    if (!profile) return [];
    return [
      {
        id: profile.id,
        displayName: profile.display_name,
        avatarUrl: profile.avatar_url,
        stats: statsById.get(profile.id) ?? EMPTY_STATS,
      },
    ];
  });

  const incoming: FriendRequestView[] = (requests ?? [])
    .filter((request) => request.addressee_id === userId)
    .flatMap((request) => {
      const profile = profileById.get(request.requester_id);
      if (!profile) return [];
      return [
        {
          id: request.id,
          createdAt: request.created_at,
          profile: { id: profile.id, displayName: profile.display_name, avatarUrl: profile.avatar_url },
        },
      ];
    });

  const outgoing: FriendRequestView[] = (requests ?? [])
    .filter((request) => request.requester_id === userId)
    .flatMap((request) => {
      const profile = profileById.get(request.addressee_id);
      if (!profile) return [];
      return [
        {
          id: request.id,
          createdAt: request.created_at,
          profile: { id: profile.id, displayName: profile.display_name, avatarUrl: profile.avatar_url },
        },
      ];
    });

  return { friends, incoming, outgoing };
}

export async function searchProfiles(userId: string, query: string) {
  const admin = createAdminClient();
  const term = query.trim();
  if (term.length < 2) return [];
  const escaped = term.replace(/[%_]/g, (match) => `\\${match}`);
  const { data: profiles } = await admin
    .from("profiles")
    .select("*")
    .ilike("display_name", `%${escaped}%`)
    .neq("id", userId)
    .order("display_name")
    .limit(12);
  if (!profiles?.length) return [];

  const ids = profiles.map((profile) => profile.id);
  const [{ data: friends }, { data: requests }] = await Promise.all([
    admin.from("friendships").select("friend_id").eq("user_id", userId).in("friend_id", ids),
    admin
      .from("friendship_requests")
      .select("*")
      .eq("status", "pending")
      .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`),
  ]);

  const friendSet = new Set((friends ?? []).map((row) => row.friend_id));
  const requestByProfile = new Map<string, FriendRequestRow>();
  (requests ?? []).forEach((request) => {
    if (request.requester_id === userId) requestByProfile.set(request.addressee_id, request);
    else requestByProfile.set(request.requester_id, request);
  });

  return profiles.map((profile) => {
    const request = requestByProfile.get(profile.id);
    return {
      id: profile.id,
      displayName: profile.display_name,
      avatarUrl: profile.avatar_url,
      relationship: friendSet.has(profile.id)
        ? ("friend" as const)
        : request?.requester_id === userId
          ? ("outgoing" as const)
          : request
            ? ("incoming" as const)
            : ("none" as const),
    };
  });
}

export type FriendActivity = {
  user: { id: string; displayName: string; avatarUrl: string | null };
  result: SessionResult | null;
};

export async function getFriendActivity(userId: string, limit = 4): Promise<FriendActivity[]> {
  const { friends } = await getFriendsData(userId);
  const selected = friends.slice(0, limit);
  const results = await Promise.all(
    selected.map(async (friend) => {
      const recent = await getRecentResults(friend.id, 1);
      return {
        user: { id: friend.id, displayName: friend.displayName, avatarUrl: friend.avatarUrl },
        result: recent[0] ?? null,
      };
    }),
  );
  return results;
}

export type PendingSettlement = {
  transferId: string;
  sessionId: string;
  roomId: string;
  roomName: string;
  currencySymbol: string;
  amountCents: number;
  direction: "to_pay" | "to_receive";
  status: "pending" | "paid";
  counterpartName: string;
};

export async function getPendingSettlements(userId: string): Promise<PendingSettlement[]> {
  const admin = createAdminClient();
  const { data: participants } = await admin
    .from("room_participants")
    .select("id")
    .eq("user_id", userId);
  const roomParticipantIds = (participants ?? []).map((participant) => participant.id);
  if (roomParticipantIds.length === 0) return [];

  const { data: seatRows } = await admin
    .from("session_participants")
    .select("id")
    .in("participant_id", roomParticipantIds);
  const seatIds = (seatRows ?? []).map((seat) => seat.id);
  if (seatIds.length === 0) return [];

  const { data: transfers } = await admin
    .from("settlement_transfers")
    .select("*")
    .in("status", ["pending", "paid"])
    .or(`from_participant_id.in.(${seatIds.join(",")}),to_participant_id.in.(${seatIds.join(",")})`);

  if (!transfers?.length) return [];

  const settlementIds = [...new Set(transfers.map((transfer) => transfer.settlement_id))];
  const { data: settlements } = await admin
    .from("settlements")
    .select("*")
    .in("id", settlementIds);
  const sessionIds = [...new Set((settlements ?? []).map((settlement) => settlement.session_id))];
  const { data: sessions } = await admin.from("game_sessions").select("*").in("id", sessionIds);
  const roomIds = [...new Set((sessions ?? []).map((session) => session.room_id))];
  const [{ data: rooms }, { data: sessionParticipants }] = await Promise.all([
    admin.from("rooms").select("*").in("id", roomIds),
    admin.from("session_participants").select("*").in("session_id", sessionIds),
  ]);

  const settlementById = new Map((settlements ?? []).map((row) => [row.id, row]));
  const sessionById = new Map((sessions ?? []).map((row) => [row.id, row]));
  const roomById = new Map((rooms ?? []).map((row) => [row.id, row]));
  const participantById = new Map((sessionParticipants ?? []).map((row) => [row.id, row]));

  const standingNames = new Map<string, string>();
  if ((sessionParticipants ?? []).length) {
    const roomParticipantIds = (sessionParticipants ?? []).map((row) => row.participant_id);
    const { data: roomParticipants } = await admin
      .from("room_participants")
      .select("id, display_name")
      .in("id", roomParticipantIds);
    (roomParticipants ?? []).forEach((row) => standingNames.set(row.id, row.display_name));
  }

  return transfers.flatMap((transfer) => {
    const settlement = settlementById.get(transfer.settlement_id);
    if (!settlement) return [];
    const session = sessionById.get(settlement.session_id);
    if (!session) return [];
    const room = roomById.get(session.room_id);
    if (!room) return [];

    const outgoing = seatIds.includes(transfer.from_participant_id);
    const counterpartSessionParticipantId = outgoing
      ? transfer.to_participant_id
      : transfer.from_participant_id;
    const counterpart = participantById.get(counterpartSessionParticipantId);

    return [
      {
        transferId: transfer.id,
        sessionId: session.id,
        roomId: room.id,
        roomName: room.name,
        currencySymbol: room.currency_symbol,
        amountCents: Number(transfer.amount_cents),
        direction: outgoing ? ("to_pay" as const) : ("to_receive" as const),
        status: transfer.status === "paid" ? ("paid" as const) : ("pending" as const),
        counterpartName: counterpart
          ? (standingNames.get(counterpart.participant_id) ?? "Player")
          : "Player",
      },
    ];
  });
}

export type HistorySession = {
  session: SessionRow;
  room: RoomRow;
  standings: {
    participantId: string;
    userId: string | null;
    isGuest: boolean;
    displayName: string;
    avatarUrl: string | null;
    balanceCents: number;
  }[];
  viewerBalanceCents: number;
};

export type HistoryFilters = {
  from?: string;
  to?: string;
  roomId?: string;
  playerId?: string;
  gameType?: string;
};

export async function getHistory(
  userId: string,
  filters: HistoryFilters = {},
  limit = 50,
): Promise<HistorySession[]> {
  const admin = createAdminClient();
  const { data: memberships } = await admin
    .from("room_participants")
    .select("id, room_id")
    .eq("user_id", userId);
  if (!memberships?.length) return [];

  const allowedRoomIds = [...new Set(memberships.map((membership) => membership.room_id))];
  const scopedRoomIds = filters.roomId
    ? allowedRoomIds.filter((roomId) => roomId === filters.roomId)
    : allowedRoomIds;
  if (scopedRoomIds.length === 0) return [];

  let query = admin
    .from("game_sessions")
    .select("*")
    .eq("status", "completed")
    .in("room_id", scopedRoomIds)
    .order("started_at", { ascending: false })
    .limit(limit);

  if (filters.from) query = query.gte("started_at", filters.from);
  if (filters.to) query = query.lte("started_at", filters.to);
  if (filters.gameType && filters.gameType !== "all") {
    query = query.eq("game_type", filters.gameType as SessionRow["game_type"]);
  }

  const { data: sessions } = await query;
  if (!sessions?.length) return [];

  const sessionIds = sessions.map((session) => session.id);
  const [{ data: sessionParticipants }, { data: rooms }] = await Promise.all([
    admin.from("session_participants").select("*").in("session_id", sessionIds),
    admin.from("rooms").select("*").in("id", [...new Set(sessions.map((session) => session.room_id))]),
  ]);

  const participantIds = [...new Set((sessionParticipants ?? []).map((row) => row.participant_id))];
  const { data: roomParticipants } = await admin
    .from("room_participants")
    .select("*")
    .in("id", participantIds);

  const roomById = new Map((rooms ?? []).map((room) => [room.id, room]));
  const roomParticipantById = new Map((roomParticipants ?? []).map((row) => [row.id, row]));
  const participantIdsForViewer = new Set(memberships.map((membership) => membership.id));

  const result = sessions.flatMap((session) => {
    const room = roomById.get(session.room_id);
    if (!room) return [];
    const rows = (sessionParticipants ?? []).filter((row) => row.session_id === session.id);

    if (filters.playerId) {
      const hasPlayer = rows.some(
        (row) => roomParticipantById.get(row.participant_id)?.user_id === filters.playerId,
      );
      if (!hasPlayer) return [];
    }

    const standings = rows
      .map((row) => {
        const participant = roomParticipantById.get(row.participant_id);
        if (!participant) return null;
        return {
          participantId: row.participant_id,
          userId: participant.user_id,
          isGuest: participant.is_guest,
          displayName: participant.display_name,
          avatarUrl: participant.avatar_url,
          balanceCents: Number(row.final_balance_cents ?? 0),
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null)
      .sort((a, b) => b.balanceCents - a.balanceCents);

    const viewerRow = rows.find((row) => participantIdsForViewer.has(row.participant_id));

    return [
      {
        session,
        room,
        standings,
        viewerBalanceCents: Number(viewerRow?.final_balance_cents ?? 0),
      },
    ];
  });

  return result;
}

export async function getHistoryFilterOptions(userId: string) {
  const admin = createAdminClient();
  const { data: memberships } = await admin
    .from("room_participants")
    .select("id, room_id")
    .eq("user_id", userId);
  const roomIds = [...new Set((memberships ?? []).map((membership) => membership.room_id))];
  if (!roomIds.length) return { rooms: [] as RoomRow[], players: [] as { id: string; displayName: string }[] };

  const [{ data: rooms }, { data: participants }] = await Promise.all([
    admin.from("rooms").select("*").in("id", roomIds).order("name"),
    admin
      .from("room_participants")
      .select("*")
      .in("room_id", roomIds)
      .eq("is_guest", false)
      .not("user_id", "is", null),
  ]);

  const userIds = [...new Set((participants ?? []).map((participant) => participant.user_id))].filter(
    (value): value is string => Boolean(value),
  );
  const { data: profiles } = userIds.length
    ? await admin.from("profiles").select("id, display_name").in("id", userIds)
    : { data: [] as { id: string; display_name: string }[] };

  return {
    rooms: rooms ?? [],
    players: (profiles ?? [])
      .map((profile) => ({ id: profile.id, displayName: profile.display_name }))
      .sort((a, b) => a.displayName.localeCompare(b.displayName)),
  };
}

export async function getFriendshipState(viewerId: string, profileId: string) {
  const admin = createAdminClient();
  const [{ data: friendship }, { data: request }] = await Promise.all([
    admin
      .from("friendships")
      .select("user_id")
      .eq("user_id", viewerId)
      .eq("friend_id", profileId)
      .maybeSingle(),
    admin
      .from("friendship_requests")
      .select("*")
      .eq("status", "pending")
      .or(
        `and(requester_id.eq.${viewerId},addressee_id.eq.${profileId}),and(requester_id.eq.${profileId},addressee_id.eq.${viewerId})`,
      )
      .maybeSingle(),
  ]);

  return {
    isFriend: Boolean(friendship),
    pendingRequest: request ?? null,
  };
}
