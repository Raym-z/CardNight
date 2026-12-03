import Link from "next/link";
import { ArrowRight, CalendarDays, History, Sparkles, Trophy, UserRound } from "lucide-react";

import { Balance } from "@/components/balance";
import { EmptyState } from "@/components/empty-state";
import { PerformanceChart } from "@/components/profile/performance-chart";
import { PlayerAvatar } from "@/components/player-avatar";
import { StatCard } from "@/components/stat-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatCents } from "@/lib/finance/money";
import { formatDate, pluralize } from "@/lib/format";
import type { ProfileRow, ProfileStats, SessionResult } from "@/lib/data/stats";

export function ProfileView({
  profile,
  stats,
  series,
  recent,
  isSelf,
  isFriend,
  actions,
}: {
  profile: ProfileRow;
  stats: ProfileStats;
  series: { date: string; cumulativeCents: number }[];
  recent: SessionResult[];
  isSelf: boolean;
  isFriend: boolean;
  actions: React.ReactNode;
}) {
  return (
    <div className="space-y-5">
      <div className="relative overflow-hidden rounded-3xl border border-border/80 bg-card p-5 sm:p-6">
        <div className="pointer-events-none absolute -right-20 -top-28 size-72 rounded-full bg-primary/[0.05] blur-3xl" />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center">
          <PlayerAvatar
            name={profile.display_name}
            src={profile.avatar_url}
            size="2xl"
            className="border-white/15"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-2xl font-bold tracking-tight sm:text-3xl">
                {profile.display_name}
              </h1>
              {isSelf ? <Badge variant="secondary">You</Badge> : null}
              {isFriend ? (
                <Badge variant="default" className="gap-1">
                  <UserRound className="size-2.5" /> Friend
                </Badge>
              ) : null}
            </div>
            <p className="mt-1.5 max-w-lg text-sm leading-relaxed text-muted-foreground">
              {profile.bio || "No bio yet. Let the cards do the talking."}
            </p>
            <p className="mt-2 flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <CalendarDays className="size-3.5" /> Playing since {formatDate(profile.created_at)}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">{actions}</div>
        </div>

        <div className="relative mt-6 grid grid-cols-2 gap-3 border-t border-border/60 pt-5 sm:grid-cols-4">
          <div>
            <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
              Net profit
            </p>
            <Balance cents={stats.netCents} size="lg" className="mt-0.5 block" />
          </div>
          <div>
            <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
              Total won
            </p>
            <p className="numeral mt-0.5 text-lg font-bold text-success">
              {formatCents(stats.totalWinningsCents)}
            </p>
          </div>
          <div>
            <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
              Total lost
            </p>
            <p className="numeral mt-0.5 text-lg font-bold text-danger">
              −{formatCents(stats.totalLossesCents)}
            </p>
          </div>
          <div>
            <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
              Win rate
            </p>
            <p className="numeral mt-0.5 text-lg font-bold">
              {stats.sessionsPlayed > 0 ? `${Math.round(stats.winRate * 100)}%` : "—"}
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard
          label="Sessions played"
          value={stats.sessionsPlayed}
          hint={pluralize(stats.wins, "winning session")}
          icon={<History className="size-4" />}
        />
        <StatCard
          label="Winning sessions"
          value={stats.wins}
          hint={`${stats.losses} losing sessions`}
          tone="positive"
          icon={<Trophy className="size-4" />}
        />
        <StatCard
          label="Average session"
          value={
            stats.sessionsPlayed > 0
              ? formatCents(Math.round(stats.netCents / stats.sessionsPlayed))
              : "—"
          }
          hint="Net per completed session"
          icon={<Sparkles className="size-4" />}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <section className="rounded-2xl border border-border/80 bg-card p-4 sm:p-5">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold">Performance over time</h2>
              <p className="text-[10px] text-muted-foreground">Cumulative net across completed sessions</p>
            </div>
            <Trophy className="size-4 text-muted-foreground/50" />
          </div>
          <PerformanceChart series={series} />
        </section>

        <section className="rounded-2xl border border-border/80 bg-card p-4 sm:p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold">Recent sessions</h2>
            {isSelf ? (
              <Button asChild variant="ghost" size="sm">
                <Link href="/history">
                  All <ArrowRight className="size-3.5" />
                </Link>
              </Button>
            ) : null}
          </div>
          {recent.length === 0 ? (
            <EmptyState
              className="border-0 bg-transparent px-0 py-8"
              title="No completed sessions yet"
              description="Their first finished session will show up here."
            />
          ) : (
            <div className="divide-y divide-border/60">
              {recent.slice(0, 6).map((result) => (
                <Link
                  key={result.sessionId}
                  href={`/rooms/${result.roomId}/session/${result.sessionId}`}
                  className="flex items-center gap-2 py-2.5 transition-colors hover:text-primary"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold">{result.roomName}</p>
                    <p className="text-[10px] text-muted-foreground">
                      {formatDate(result.startedAt)} · {result.participantCount} players
                    </p>
                  </div>
                  <Balance cents={result.balanceCents} symbol={result.currencySymbol} size="sm" />
                  <ArrowRight className="size-3 text-muted-foreground/40" />
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
