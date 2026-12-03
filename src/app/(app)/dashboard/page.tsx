import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Banknote,
  Clock3,
  Inbox,
  Plus,
  ReceiptText,
  Trophy,
  Users,
  Wallet,
} from "lucide-react";

import { Balance } from "@/components/balance";
import { EmptyState } from "@/components/empty-state";
import { JoinCodeForm } from "@/components/forms/join-code-form";
import { PageHeader } from "@/components/page-header";
import { PlayerAvatar } from "@/components/player-avatar";
import { RoomCard } from "@/components/room-card";
import { StatCard } from "@/components/stat-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/auth";
import { formatCents } from "@/lib/finance/money";
import { formatDate, formatDateTime, pluralize } from "@/lib/format";
import { getRoomsForUser } from "@/lib/data/rooms";
import {
  getFriendActivity,
  getPendingSettlements,
  getProfileStats,
  getRecentResults,
} from "@/lib/data/stats";

export const metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const { user, profile, isGuest } = await requireUser();

  if (!profile) {
    const rooms = await getRoomsForUser(user.id);
    return (
      <div className="space-y-7">
        <PageHeader
          eyebrow="Guest mode"
          title="Your game nights"
          description="You're playing as a guest. Room balances work fully; lifetime stats need a permanent account."
          action={
            <Button asChild>
              <Link href="/register">Create an account</Link>
            </Button>
          }
        />

        <div className="rounded-2xl border border-gold/20 bg-gold/[0.05] px-4 py-3 text-[13px] leading-relaxed text-gold/90">
          Guest identities are scoped to each room and never appear on the global leaderboard.
          {isGuest ? " Your identity stays active in this browser session." : null}
        </div>

        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-[15px] font-bold">Rooms you&apos;re in</h2>
            <Button asChild variant="ghost" size="sm">
              <Link href="/rooms">
                All rooms <ArrowRight className="size-3.5" />
              </Link>
            </Button>
          </div>
          {rooms.length === 0 ? (
            <EmptyState
              icon={<Inbox className="size-5" />}
              title="No rooms yet"
              description="Ask a friend for an invite link, or enter a room code below."
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {rooms.map((summary) => (
                <RoomCard key={summary.room.id} summary={summary} />
              ))}
            </div>
          )}
        </section>

        <section className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-border/80 bg-card p-5">
            <h3 className="text-sm font-bold">Join another room</h3>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              Enter the eight-character code from your host.
            </p>
            <div className="mt-4">
              <JoinCodeForm />
            </div>
          </div>
          <div className="rounded-2xl border border-border/80 bg-card p-5">
            <h3 className="text-sm font-bold">Why register?</h3>
            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-muted-foreground">
              <li className="flex gap-2">
                <Trophy className="mt-0.5 size-3.5 shrink-0 text-gold" /> Keep lifetime winnings and
                a leaderboard rank.
              </li>
              <li className="flex gap-2">
                <Users className="mt-0.5 size-3.5 shrink-0 text-primary" /> Add friends and compare
                results.
              </li>
              <li className="flex gap-2">
                <ReceiptText className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" /> Your guest
                history can be claimed later.
              </li>
            </ul>
            <Button asChild variant="secondary" className="mt-4 w-full">
              <Link href="/register">Register</Link>
            </Button>
          </div>
        </section>
      </div>
    );
  }

  const [stats, rooms, recent, pending, friendActivity] = await Promise.all([
    getProfileStats(user.id),
    getRoomsForUser(user.id),
    getRecentResults(user.id, 5),
    getPendingSettlements(user.id),
    getFriendActivity(user.id, 3),
  ]);

  const firstName = profile.display_name.split(" ")[0] ?? profile.display_name;
  const liveRooms = rooms.filter((summary) => summary.activeSessionId);

  return (
    <div className="space-y-7">
      <PageHeader
        eyebrow="Dashboard"
        title={`Welcome back, ${firstName}`}
        description="Your night so far — balances, rooms, and what still needs settling."
        action={
          <Button asChild size="lg">
            <Link href="/rooms/new">
              <Plus className="size-4" /> Create room
            </Link>
          </Button>
        }
      />

      <div className="grid gap-3 lg:grid-cols-[1.35fr_1fr]">
        <div className="relative overflow-hidden rounded-2xl border border-border/80 bg-card p-5 sm:p-6">
          <div className="pointer-events-none absolute -right-12 -top-16 size-48 rounded-full bg-primary/[0.06] blur-3xl" />
          <div className="relative">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.15em] text-muted-foreground">
                  Lifetime net
                </p>
                <div className="mt-2">
                  <Balance cents={stats.netCents} size="hero" />
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  Across {pluralize(stats.sessionsPlayed, "completed session")}
                </p>
              </div>
              <span className="grid size-10 place-items-center rounded-xl border border-border bg-white/[0.03] text-muted-foreground">
                <Wallet className="size-4" />
              </span>
            </div>

            <div className="mt-6 grid grid-cols-3 border-t border-border/70 pt-4">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Won
                </p>
                <p className="numeral mt-1 text-sm font-bold text-success">
                  {formatCents(stats.totalWinningsCents)}
                </p>
              </div>
              <div className="border-x border-border/70 px-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Lost
                </p>
                <p className="numeral mt-1 text-sm font-bold text-danger">
                  {stats.totalLossesCents > 0 ? `−${formatCents(stats.totalLossesCents)}` : formatCents(0)}
                </p>
              </div>
              <div className="pl-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Win rate
                </p>
                <p className="numeral mt-1 text-sm font-bold">
                  {stats.sessionsPlayed > 0 ? `${Math.round(stats.winRate * 100)}%` : "—"}
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-border/80 bg-card p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Banknote className="size-4 text-muted-foreground" />
              <h2 className="text-sm font-bold">Settlements</h2>
            </div>
            {pending.length > 0 ? <Badge variant="gold">{pending.length} open</Badge> : null}
          </div>

          {pending.length === 0 ? (
            <div className="flex h-[calc(100%-2rem)] min-h-32 flex-col items-center justify-center text-center">
              <div className="mb-2 grid size-9 place-items-center rounded-xl bg-success/10 text-success">
                <ReceiptText className="size-4" />
              </div>
              <p className="text-xs font-semibold">All square</p>
              <p className="mt-1 max-w-[210px] text-[11px] leading-relaxed text-muted-foreground">
                No pending transfers. Your recent sessions are settled.
              </p>
            </div>
          ) : (
            <div className="mt-3 space-y-2">
              {pending.slice(0, 3).map((settlement) => (
                <Link
                  key={settlement.transferId}
                  href={`/rooms/${settlement.roomId}/session/${settlement.sessionId}`}
                  className="flex items-center gap-3 rounded-xl border border-border/70 bg-white/[0.02] px-3 py-2.5 transition-colors hover:border-white/15"
                >
                  <span
                    className={`grid size-8 shrink-0 place-items-center rounded-lg ${
                      settlement.direction === "to_pay"
                        ? "bg-danger/10 text-danger"
                        : "bg-success/10 text-success"
                    }`}
                  >
                    <ArrowUpRight className="size-3.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-semibold">
                      {settlement.direction === "to_pay" ? "You pay" : "You receive from"}{" "}
                      {settlement.counterpartName}
                    </span>
                    <span className="block truncate text-[10px] text-muted-foreground">
                      {settlement.roomName} · <span className="capitalize">{settlement.status}</span>
                    </span>
                  </span>
                  <span className="numeral text-xs font-bold">
                    {formatCents(settlement.amountCents, settlement.currencySymbol)}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard
          label="Sessions"
          value={stats.sessionsPlayed}
          hint="Completed games with results"
          icon={<Clock3 className="size-4" />}
        />
        <StatCard
          label="Wins"
          value={stats.wins}
          hint={`${stats.losses} losing sessions`}
          tone="positive"
          icon={<Trophy className="size-4" />}
        />
        <StatCard
          label="Active rooms"
          value={rooms.length}
          hint={`${liveRooms.length} session${liveRooms.length === 1 ? "" : "s"} in progress`}
          icon={<Users className="size-4" />}
        />
      </div>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[15px] font-bold">Your rooms</h2>
          <Button asChild variant="ghost" size="sm">
            <Link href="/rooms">
              View all <ArrowRight className="size-3.5" />
            </Link>
          </Button>
        </div>
        {rooms.length === 0 ? (
          <EmptyState
            icon={<Inbox className="size-5" />}
            title="No rooms yet"
            description="Create a room for your next card night or join one with a code."
            action={
              <Button asChild>
                <Link href="/rooms/new">
                  <Plus className="size-4" /> Create room
                </Link>
              </Button>
            }
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {rooms.slice(0, 6).map((summary) => (
              <RoomCard key={summary.room.id} summary={summary} />
            ))}
          </div>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        <section className="rounded-2xl border border-border/80 bg-card">
          <div className="flex items-center justify-between border-b border-border/70 px-5 py-4">
            <h2 className="text-sm font-bold">Recent sessions</h2>
            <Button asChild variant="ghost" size="sm">
              <Link href="/history">
                History <ArrowRight className="size-3.5" />
              </Link>
            </Button>
          </div>
          {recent.length === 0 ? (
            <div className="px-5 py-10 text-center text-xs text-muted-foreground">
              Completed sessions will appear here.
            </div>
          ) : (
            <div className="divide-y divide-border/60">
              {recent.map((result) => (
                <Link
                  key={result.sessionId}
                  href={`/rooms/${result.roomId}/session/${result.sessionId}`}
                  className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-white/[0.02]"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-semibold">{result.roomName}</p>
                    <p className="text-[10px] text-muted-foreground">
                      {formatDate(result.startedAt)} · {result.participantCount} players
                    </p>
                  </div>
                  <Balance cents={result.balanceCents} symbol={result.currencySymbol} size="sm" />
                  <ArrowUpRight className="size-3.5 text-muted-foreground/50" />
                </Link>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-border/80 bg-card">
          <div className="flex items-center justify-between border-b border-border/70 px-5 py-4">
            <h2 className="text-sm font-bold">Friends&apos; activity</h2>
            <Button asChild variant="ghost" size="sm">
              <Link href="/friends">
                Friends <ArrowRight className="size-3.5" />
              </Link>
            </Button>
          </div>
          {friendActivity.length === 0 ? (
            <div className="px-5 py-10 text-center text-xs text-muted-foreground">
              Add friends to see how their nights went.
            </div>
          ) : (
            <div className="divide-y divide-border/60">
              {friendActivity.map((activity) => (
                <div key={activity.user.id} className="flex items-center gap-3 px-5 py-3">
                  <PlayerAvatar name={activity.user.displayName} src={activity.user.avatarUrl} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-semibold">{activity.user.displayName}</p>
                    <p className="truncate text-[10px] text-muted-foreground">
                      {activity.result
                        ? `${activity.result.roomName} · ${formatDateTime(activity.result.startedAt)}`
                        : "No completed sessions yet"}
                    </p>
                  </div>
                  {activity.result ? (
                    <Balance
                      cents={activity.result.balanceCents}
                      symbol={activity.result.currencySymbol}
                      size="sm"
                    />
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
