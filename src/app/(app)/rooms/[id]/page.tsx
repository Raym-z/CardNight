import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Coins,
  Hash,
  LockKeyhole,
  Play,
  Settings2,
  Users,
} from "lucide-react";

import { CopyButton } from "@/components/copy-button";
import { JoinRoomPanel } from "@/components/forms/join-room-panel";
import { CloseRoomButton } from "@/components/room/close-room-button";
import {
  ConnectionStatus,
  RoomConnectionProvider,
} from "@/components/room/room-connection";
import { ParticipantGrid } from "@/components/room/participant-grid";
import { RoomSettingsDialog } from "@/components/room/room-settings-dialog";
import { StartInBetweenDialog } from "@/components/room/start-in-between-dialog";
import { StartSessionDialog } from "@/components/room/start-session-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/auth";
import { env } from "@/lib/env";
import { getRoomOverview } from "@/lib/data/rooms";
import { formatCents } from "@/lib/finance/money";
import { formatDate, formatDateTime, pluralize } from "@/lib/format";

export default async function RoomPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user, profile } = await requireUser(`/rooms/${id}`);
  const overview = await getRoomOverview(id, user.id);
  if (!overview) notFound();

  const { room, participants, viewer, activeSession, latestSession, hasPassword, isOwner } = overview;
  const inviteUrl = `${env.siteUrl}/join/${room.code}`;
  const gameLabel = room.game_type === "in_between" ? "In-Between" : "Blackjack";
  const potRefillCents = Number(room.pot_refill_cents ?? 0);

  if (!viewer) {
    if (room.visibility !== "public" || room.status !== "open") notFound();
    return (
      <div className="mx-auto max-w-xl space-y-6 py-6">
        <Link
          href="/rooms"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" /> Back to rooms
        </Link>
        <div className="rounded-2xl border border-border bg-card p-6">
          <Badge variant="secondary">{room.visibility === "public" ? "Public room" : "Private"}</Badge>
          <h1 className="mt-3 text-2xl font-bold tracking-tight">{room.name}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {pluralize(participants.length, "player")} at the table · {room.currency_symbol} currency
          </p>
          <div className="mt-6">
            <JoinRoomPanel
              code={room.code}
              hasPassword={hasPassword}
              viewerKind={profile ? "registered" : "guest"}
            />
          </div>
        </div>
      </div>
    );
  }

  const canStart = isOwner && !activeSession && room.status === "open" && participants.length >= 2;
  const playerData = participants.map((participant) => ({
    id: participant.id,
    userId: participant.user_id,
    displayName: participant.display_name,
    avatarUrl: participant.avatar_url,
    isGuest: participant.is_guest,
    role: participant.role,
  }));

  return (
    <RoomConnectionProvider roomId={room.id}>
    <div className="space-y-6">
      <div>
        <Link
          href="/rooms"
          className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" /> Back to rooms
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">{gameLabel}</Badge>
              {room.status === "closed" ? (
                <Badge variant="danger">Closed</Badge>
              ) : activeSession ? (
                <Badge variant="live" className="gap-1.5">
                  <span className="live-dot size-1.5 rounded-full bg-primary" /> Session live
                </Badge>
              ) : (
                <Badge variant="secondary">Lobby</Badge>
              )}
              {hasPassword ? (
                <Badge variant="outline" className="gap-1">
                  <LockKeyhole className="size-2.5" /> Password
                </Badge>
              ) : null}
            </div>
            <h1 className="mt-3 text-3xl font-bold tracking-tight">{room.name}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <Hash className="size-3.5" /> {room.code}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Users className="size-3.5" /> {participants.length}
                {room.max_players ? ` / ${room.max_players}` : ""} players
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Coins className="size-3.5" /> {room.currency_symbol}
                {room.game_type === "in_between"
                  ? ` · ${formatCents(potRefillCents, room.currency_symbol)} pot refill`
                  : room.starting_balance_cents > 0
                    ? ` · ${(room.starting_balance_cents / 100).toLocaleString("en-US")} starting stack`
                    : " · zero starting stack"}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="size-3.5" /> Created {formatDate(room.created_at)}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <ConnectionStatus />
            {isOwner ? (
              <RoomSettingsDialog
                roomId={room.id}
                name={room.name}
                currencySymbol={room.currency_symbol}
                gameType={room.game_type}
                potRefillCents={room.pot_refill_cents === null ? null : Number(room.pot_refill_cents)}
                startingBalanceCents={Number(room.starting_balance_cents)}
                maxPlayers={room.max_players}
                visibility={room.visibility}
                hasPassword={hasPassword}
              />
            ) : null}
            {canStart ? (
              room.game_type === "in_between" ? (
                <StartInBetweenDialog
                  roomId={room.id}
                  players={playerData}
                  refillCents={potRefillCents}
                  currencySymbol={room.currency_symbol}
                />
              ) : (
                <StartSessionDialog roomId={room.id} players={playerData} />
              )
            ) : null}
          </div>
        </div>
      </div>

      {activeSession ? (
        <div className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-primary/25 bg-primary/[0.055] p-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-xl bg-primary/15 text-primary">
              <Play className="size-4 fill-current" />
            </span>
            <div>
              <p className="text-sm font-bold">Session #{activeSession.session_number} is in progress</p>
              <p className="text-[11px] text-muted-foreground">
                Started {formatDateTime(activeSession.started_at)} · balances are live
              </p>
            </div>
          </div>
          <Button asChild>
            <Link href={`/rooms/${room.id}/session/${activeSession.id}`}>
              Resume session <ArrowRight className="size-4" />
            </Link>
          </Button>
        </div>
      ) : room.status === "closed" ? (
        <div className="rounded-2xl border border-danger/20 bg-danger/[0.05] px-4 py-3 text-[13px] text-danger">
          This room is closed. You can still browse its completed sessions in history.
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <div className="flex flex-col gap-5">
          <section className="flex-1 rounded-2xl border border-border/80 bg-card p-5">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold">Players at the table</h2>
                <p className="text-[11px] text-muted-foreground">
                  {isOwner ? "You can remove players while no session is active." : "Everyone here shares the same ledger."}
                </p>
              </div>
              <Badge variant="secondary">{participants.length}</Badge>
            </div>
            <ParticipantGrid
              roomId={room.id}
              participants={playerData}
              canManage={isOwner}
              currentUserId={user.id}
              activeSession={Boolean(activeSession)}
            />
          </section>

          {latestSession ? (
            <section className="rounded-2xl border border-border/80 bg-card p-5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold">Last completed session</h2>
                  <p className="text-[11px] text-muted-foreground">
                    Session #{latestSession.session_number} · {formatDateTime(latestSession.started_at)}
                  </p>
                </div>
                <Button asChild variant="outline" size="sm">
                  <Link href={`/rooms/${room.id}/session/${latestSession.id}`}>
                    View results <ArrowRight className="size-3.5" />
                  </Link>
                </Button>
              </div>
            </section>
          ) : null}

          {!activeSession && !latestSession && room.status === "open" ? (
            <div className="rounded-2xl border border-dashed border-border bg-white/[0.015] p-6 text-center">
              <div className="mx-auto mb-3 grid size-10 place-items-center rounded-xl bg-secondary text-muted-foreground">
                <Settings2 className="size-4" />
              </div>
              <p className="text-sm font-semibold">Ready when you are</p>
              <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">
                Invite at least one more player, then start a game
                {room.game_type === "blackjack" ? ". The first dealer is chosen when the session begins." : "."}
              </p>
              {!isOwner ? (
                <p className="mt-3 text-[11px] font-semibold text-gold">
                  Waiting for the host to start the session.
                </p>
              ) : null}
            </div>
          ) : null}
        </div>

        <aside className="space-y-3">
          <div className="rounded-2xl border border-border/80 bg-card p-5">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
              Invite players
            </p>
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-border bg-[#0d0f13] px-3 py-2.5">
              <span className="font-mono text-lg font-bold tracking-[0.22em]">{room.code}</span>
              <CopyButton value={inviteUrl} label="Copy invite link" className="ml-auto" />
            </div>
            <Button asChild variant="secondary" className="mt-2 w-full">
              <Link href={`/join/${room.code}`}>Open invite page</Link>
            </Button>
            <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
              Anyone with the link can join as a guest. Registered players keep their lifetime
              identity.
            </p>
          </div>

          <div className="rounded-2xl border border-border/80 bg-card p-5">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
              Room rules
            </p>
            <dl className="mt-3 space-y-2.5 text-xs">
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Game</dt>
                <dd className="font-semibold">{gameLabel}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Currency</dt>
                <dd className="font-semibold">{room.currency_symbol}</dd>
              </div>
              {room.game_type === "in_between" ? (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Pot refill</dt>
                  <dd className="font-semibold">
                    {formatCents(potRefillCents, room.currency_symbol)} / player
                  </dd>
                </div>
              ) : (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Starting stack</dt>
                  <dd className="font-semibold">
                    {room.starting_balance_cents > 0
                      ? `${room.currency_symbol}${(room.starting_balance_cents / 100).toLocaleString("en-US")}`
                      : "None"}
                  </dd>
                </div>
              )}
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Visibility</dt>
                <dd className="font-semibold capitalize">{room.visibility}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Player limit</dt>
                <dd className="font-semibold">{room.max_players ?? "Unlimited"}</dd>
              </div>
            </dl>
          </div>

          {isOwner ? (
            <div className="rounded-2xl border border-border/80 bg-card p-4">
              <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
                Host controls
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <CloseRoomButton roomId={room.id} disabled={Boolean(activeSession) || room.status === "closed"} />
              </div>
              {activeSession ? (
                <p className="mt-2 text-[10px] leading-relaxed text-muted-foreground">
                  Close the room after the active session ends.
                </p>
              ) : null}
            </div>
          ) : null}
        </aside>
      </div>
    </div>
    </RoomConnectionProvider>
  );
}
