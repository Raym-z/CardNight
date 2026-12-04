import Link from "next/link";
import {
  ArrowRight,
  CalendarDays,
  Filter,
  History as HistoryIcon,
  SlidersHorizontal,
  Users,
} from "lucide-react";

import { Balance } from "@/components/balance";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { PlayerAvatar } from "@/components/player-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/auth";
import { getHistory, getHistoryFilterOptions } from "@/lib/data/stats";
import { formatDate, formatDuration, formatTime, pluralize } from "@/lib/format";

export const metadata = { title: "History" };

type SearchParams = {
  from?: string;
  to?: string;
  room?: string;
  player?: string;
  game?: string;
};

export default async function HistoryPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const { user } = await requireUser("/history");
  const params = await searchParams;

  const from = params.from ? `${params.from}T00:00:00.000Z` : undefined;
  const to = params.to ? `${params.to}T23:59:59.999Z` : undefined;

  const [sessions, options] = await Promise.all([
    getHistory(
      user.id,
      {
        from,
        to,
        roomId: params.room || undefined,
        playerId: params.player || undefined,
        gameType: params.game || undefined,
      },
      60,
    ),
    getHistoryFilterOptions(user.id),
  ]);

  const net = sessions.reduce((sum, session) => sum + session.viewerBalanceCents, 0);
  const best = sessions.reduce(
    (value, session) => Math.max(value, session.viewerBalanceCents),
    0,
  );
  const hasFilters = Boolean(params.from || params.to || params.room || params.player || params.game);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="History"
        title="The record book"
        description="Every completed session, with final standings, rounds, and settlements."
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-border/80 bg-card p-4">
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
            Sessions shown
          </p>
          <p className="numeral mt-1.5 text-2xl font-bold">{sessions.length}</p>
        </div>
        <div className="rounded-2xl border border-border/80 bg-card p-4">
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
            Your net in this view
          </p>
          <Balance cents={net} size="lg" className="mt-1 block" />
        </div>
        <div className="rounded-2xl border border-border/80 bg-card p-4">
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
            Best single session
          </p>
          <Balance cents={best} size="lg" className="mt-1 block" />
        </div>
      </div>

      <form method="get" className="rounded-2xl border border-border/80 bg-card p-4">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            <Filter className="size-3.5" /> Filters
          </div>
          {hasFilters ? (
            <Link href="/history" className="text-[11px] font-semibold text-muted-foreground hover:text-foreground">
              Clear all
            </Link>
          ) : null}
        </div>
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-[repeat(5,minmax(0,1fr))_auto] lg:items-end">
          <label className="min-w-0 space-y-1">
            <span className="text-[10px] font-semibold text-muted-foreground">From</span>
            <input
              type="date"
              name="from"
              defaultValue={params.from ?? ""}
              className="h-9 w-full rounded-lg border border-input bg-[#0d0f13] px-2.5 text-xs outline-none focus:border-ring/60"
            />
          </label>
          <label className="min-w-0 space-y-1">
            <span className="text-[10px] font-semibold text-muted-foreground">To</span>
            <input
              type="date"
              name="to"
              defaultValue={params.to ?? ""}
              className="h-9 w-full rounded-lg border border-input bg-[#0d0f13] px-2.5 text-xs outline-none focus:border-ring/60"
            />
          </label>
          <label className="min-w-0 space-y-1">
            <span className="text-[10px] font-semibold text-muted-foreground">Room</span>
            <select
              name="room"
              defaultValue={params.room ?? ""}
              className="h-9 w-full min-w-0 rounded-lg border border-input bg-[#0d0f13] px-2 text-xs outline-none focus:border-ring/60"
            >
              <option value="">All rooms</option>
              {options.rooms.map((room) => (
                <option key={room.id} value={room.id}>
                  {room.name}
                </option>
              ))}
            </select>
          </label>
          <label className="min-w-0 space-y-1">
            <span className="text-[10px] font-semibold text-muted-foreground">Player</span>
            <select
              name="player"
              defaultValue={params.player ?? ""}
              className="h-9 w-full min-w-0 rounded-lg border border-input bg-[#0d0f13] px-2 text-xs outline-none focus:border-ring/60"
            >
              <option value="">Anyone</option>
              {options.players.map((player) => (
                <option key={player.id} value={player.id}>
                  {player.displayName}
                </option>
              ))}
            </select>
          </label>
          <label className="min-w-0 space-y-1">
            <span className="text-[10px] font-semibold text-muted-foreground">Game</span>
            <select
              name="game"
              defaultValue={params.game ?? ""}
              className="h-9 w-full rounded-lg border border-input bg-[#0d0f13] px-2 text-xs outline-none focus:border-ring/60"
            >
              <option value="">All games</option>
              <option value="blackjack">Blackjack</option>
              <option value="in_between">In-Between</option>
            </select>
          </label>
          <div className="flex gap-2">
            <Button type="submit" size="sm" className="flex-1 lg:flex-none">
              <SlidersHorizontal className="size-3.5" /> Apply
            </Button>
          </div>
        </div>
      </form>

      {sessions.length === 0 ? (
        <EmptyState
          icon={<HistoryIcon className="size-5" />}
          title={hasFilters ? "No sessions match those filters" : "No completed sessions yet"}
          description={
            hasFilters
              ? "Try a wider date range or clear a filter."
              : "Finish a session in one of your rooms and it will appear here with its full breakdown."
          }
          action={
            hasFilters ? (
              <Button asChild variant="outline">
                <Link href="/history">Clear filters</Link>
              </Button>
            ) : (
              <Button asChild>
                <Link href="/rooms">
                  Go to rooms <ArrowRight className="size-4" />
                </Link>
              </Button>
            )
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {sessions.map(({ session, room, standings, viewerBalanceCents }) => (
            <Link
              key={session.id}
              href={`/rooms/${room.id}/session/${session.id}`}
              className="card-hover group rounded-2xl border border-border/80 bg-card p-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Badge variant="secondary" className="h-5 px-2 text-[9px] capitalize">
                      {session.game_type === "in_between" ? "In-Between" : "Blackjack"}
                    </Badge>
                    <span className="text-[10px] text-muted-foreground">
                      Session #{session.session_number}
                    </span>
                  </div>
                  <h3 className="mt-1.5 truncate text-[15px] font-bold group-hover:text-primary">
                    {room.name}
                  </h3>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-[10px] text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <CalendarDays className="size-3" /> {formatDate(session.started_at)} ·{" "}
                      {formatTime(session.started_at)}
                    </span>
                    <span>{formatDuration(session.started_at, session.ended_at)}</span>
                  </p>
                </div>
                <div className="text-right">
                  <Balance cents={viewerBalanceCents} symbol={room.currency_symbol} size="lg" />
                  <p className="text-[9px] uppercase tracking-wider text-muted-foreground">your night</p>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-border/60 pt-3">
                <div className="flex items-center -space-x-2">
                  {standings.slice(0, 5).map((standing) => (
                    <PlayerAvatar
                      key={standing.participantId}
                      name={standing.displayName}
                      src={standing.avatarUrl}
                      size="xs"
                      className="ring-2 ring-card"
                    />
                  ))}
                  {standings.length > 5 ? (
                    <span className="pl-2.5 text-[10px] font-semibold text-muted-foreground">
                      +{standings.length - 5}
                    </span>
                  ) : null}
                </div>
                <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold text-muted-foreground">
                  <Users className="size-3" /> {pluralize(standings.length, "player")}
                  <ArrowRight className="ml-1 size-3 text-muted-foreground/50 transition-transform group-hover:translate-x-0.5" />
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
