import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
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
import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/auth";
import { CURRENCY_CODES, DEFAULT_CURRENCY, isCurrencyCode } from "@/lib/finance/currency";
import { formatCents } from "@/lib/finance/money";
import { formatDate, formatDateTime, pluralize } from "@/lib/format";
import { getRoomsForUser } from "@/lib/data/rooms";
import {
  getFriendActivity,
  getProfileStatsForCurrency,
  getRecentResults,
} from "@/lib/data/stats";
import { cn } from "@/lib/utils";

export const metadata = { title: "Dashboard" };

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ currency?: string }>;
}) {
  const { user, profile } = await requireUser();
  const params = await searchParams;
  const currencyParam = params.currency ?? "";
  const currency = isCurrencyCode(currencyParam) ? currencyParam : DEFAULT_CURRENCY;

  if (!profile) {
    const rooms = await getRoomsForUser(user.id);
    return (
      <div className="space-y-7">
        <PageHeader
          eyebrow="Guest mode"
          title="Your game nights"
          description="You're playing as a guest. Room balances work fully, and completed sessions count toward the guest leaderboard in each room's currency. A permanent account keeps that identity across browsers."
          action={
            <Button asChild>
              <Link href="/register">Create an account</Link>
            </Button>
          }
        />

        <div className="rounded-2xl border border-gold/20 bg-gold/[0.05] px-4 py-3 text-[13px] leading-relaxed text-gold/90">
          Guest rows follow this browser&apos;s anonymous session and use your latest completed-game
          name. Completed sessions appear on the leaderboard for the room&apos;s currency. A new
          anonymous session starts a separate entry.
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
                <Trophy className="mt-0.5 size-3.5 shrink-0 text-gold" /> Keep your lifetime
                winnings and leaderboard rank across browsers.
              </li>
              <li className="flex gap-2">
                <Users className="mt-0.5 size-3.5 shrink-0 text-primary" /> Add friends and compare
                results.
              </li>
              <li className="flex gap-2">
                <ReceiptText className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" /> Use one
                name, avatar, and history in every room.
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

  const [stats, rooms, recent, friendActivity] = await Promise.all([
    getProfileStatsForCurrency(user.id, currency),
    getRoomsForUser(user.id),
    getRecentResults(user.id, 5),
    getFriendActivity(user.id, 3),
  ]);

  const firstName = profile.display_name.split(" ")[0] ?? profile.display_name;
  const liveRooms = rooms.filter((summary) => summary.activeSessionId);

  return (
    <div className="space-y-7">
      <PageHeader
        eyebrow="Dashboard"
        title={`Welcome back, ${firstName}`}
        description={`Your night so far — ${currency} lifetime results, rooms, and settlement plans.`}
        action={
          <div className="flex flex-col items-stretch gap-2 sm:items-end">
            <div className="flex rounded-xl border border-border bg-[#0e1014] p-1">
              {CURRENCY_CODES.map((code) => (
                <Link
                  key={code}
                  href={`/dashboard?currency=${code}`}
                  aria-label={`Show lifetime stats in ${code}`}
                  className={cn(
                    "rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors",
                    currency === code
                      ? "bg-white/[0.08] text-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {code}
                </Link>
              ))}
            </div>
            <Button asChild size="lg">
              <Link href="/rooms/new">
                <Plus className="size-4" /> Create room
              </Link>
            </Button>
          </div>
        }
      />

      <div className="grid gap-3">
        <div className="relative overflow-hidden rounded-2xl border border-border/80 bg-card p-5 sm:p-6">
          <div className="pointer-events-none absolute -right-12 -top-16 size-48 rounded-full bg-primary/[0.06] blur-3xl" />
          <div className="relative">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.15em] text-muted-foreground">
                  Lifetime net
                </p>
                <div className="mt-2">
                  <Balance cents={stats.netCents} symbol={currency} size="hero" />
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  Across {pluralize(stats.sessionsPlayed, "completed session")} in {currency}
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
                  {formatCents(stats.totalWinningsCents, currency)}
                </p>
              </div>
              <div className="border-x border-border/70 px-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Lost
                </p>
                <p className="numeral mt-1 text-sm font-bold text-danger">
                  {stats.totalLossesCents > 0
                    ? `−${formatCents(stats.totalLossesCents, currency)}`
                    : formatCents(0, currency)}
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
