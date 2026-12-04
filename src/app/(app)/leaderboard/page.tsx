import Link from "next/link";
import type { ReactNode } from "react";
import { Crown, Sparkles, Trophy, Users } from "lucide-react";

import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { PlayerAvatar } from "@/components/player-avatar";
import { Balance } from "@/components/balance";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/auth";
import { getLeaderboard, type LeaderboardEntry } from "@/lib/data/stats";
import {
  CURRENCY_CODES,
  DEFAULT_CURRENCY,
  isCurrencyCode,
} from "@/lib/finance/currency";
import { formatCents } from "@/lib/finance/money";
import { cn } from "@/lib/utils";

export const metadata = { title: "Leaderboard" };

function LeaderboardEntryShell({
  entry,
  className,
  children,
}: {
  entry: LeaderboardEntry;
  className?: string;
  children: ReactNode;
}) {
  if (entry.isGuest) {
    return <div className={className}>{children}</div>;
  }
  return (
    <Link href={`/profile/${entry.userId}`} className={className}>
      {children}
    </Link>
  );
}

export default async function LeaderboardPage({
  searchParams,
}: {
  searchParams: Promise<{ scope?: string; currency?: string }>;
}) {
  const { user, profile } = await requireUser("/leaderboard");
  const params = await searchParams;
  const scope = profile && params.scope === "friends" ? "friends" : "global";
  const currencyParam = params.currency ?? "";
  const currency = isCurrencyCode(currencyParam) ? currencyParam : DEFAULT_CURRENCY;
  const viewerId = profile?.id ?? user.id;
  const entries = await getLeaderboard(viewerId, scope, currency);

  const podium = entries.slice(0, 3);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Leaderboard"
        title={scope === "friends" ? "Among friends" : "Global standings"}
        description={
          profile
            ? `Ranked by lifetime net profit in ${currency} — never by gross winnings. Only completed sessions in ${currency} count.`
            : `Ranked by lifetime net profit in ${currency}. Guest totals follow your anonymous session and latest completed-game name.`
        }
        action={
          <div className="flex flex-col items-start gap-2 sm:items-end">
            <div className="flex rounded-xl border border-border bg-[#0e1014] p-1">
              {CURRENCY_CODES.map((code) => (
                <Link
                  key={code}
                  href={`/leaderboard?scope=${scope}&currency=${code}`}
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
            {profile ? (
              <div className="flex rounded-xl border border-border bg-[#0e1014] p-1">
                {(
                  [
                    ["global", "Global"],
                    ["friends", "Friends"],
                  ] as const
                ).map(([value, label]) => (
                  <Link
                    key={value}
                    href={`/leaderboard?scope=${value}&currency=${currency}`}
                    className={cn(
                      "rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
                      scope === value
                        ? "bg-white/[0.08] text-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {label}
                  </Link>
                ))}
              </div>
            ) : null}
          </div>
        }
      />

      {entries.length === 0 ? (
        <EmptyState
          icon={<Trophy className="size-5" />}
          title={scope === "friends" ? "No friends on the board yet" : "No players yet"}
          description={
            scope === "friends"
              ? `Add friends to compare ${currency} results in private.`
              : `Completed ${currency} sessions will populate the standings.`
          }
          action={
            scope === "friends" ? (
              <Button asChild>
                <Link href="/friends">
                  <Users className="size-4" /> Find friends
                </Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          {podium.length > 0 ? (
            <div className="grid gap-3 sm:grid-cols-3 sm:items-end">
              {podium.map((entry) => {
                const isFirst = entry.rank === 1;
                return (
                  <LeaderboardEntryShell
                    key={entry.userId}
                    entry={entry}
                    className={cn(
                      "relative overflow-hidden rounded-2xl border p-4 text-center transition-transform hover:-translate-y-0.5",
                      isFirst
                        ? "border-gold/30 bg-gold/[0.06] gold-glow sm:order-2 sm:pb-7"
                        : entry.rank === 2
                          ? "border-silver/20 bg-silver/[0.03] sm:order-1"
                          : "border-bronze/20 bg-bronze/[0.03] sm:order-3",
                    )}
                  >
                    <div className="flex items-center justify-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.15em]">
                      {isFirst ? (
                        <>
                          <Crown className="size-3.5 text-gold" />
                          <span className="text-gold">Champion</span>
                        </>
                      ) : (
                        <span className={entry.rank === 2 ? "text-silver" : "text-bronze"}>
                          #{entry.rank} all-time
                        </span>
                      )}
                    </div>
                    <div className="relative mx-auto mt-3 w-fit">
                      <PlayerAvatar
                        name={entry.displayName}
                        src={entry.avatarUrl}
                        size={isFirst ? "2xl" : "xl"}
                        className={cn(
                          isFirst && "border-gold/40 ring-2 ring-gold/20",
                          entry.rank === 2 && "border-silver/30",
                          entry.rank === 3 && "border-bronze/30",
                        )}
                      />
                      <span
                        className={cn(
                          "absolute -bottom-1 -right-1 grid size-6 place-items-center rounded-full border-2 border-card text-[10px] font-extrabold",
                          isFirst
                            ? "bg-gold text-[#1b1302]"
                            : entry.rank === 2
                              ? "bg-silver text-[#111]"
                              : "bg-bronze text-[#1a0f06]",
                        )}
                      >
                        {entry.rank}
                      </span>
                    </div>
                    <div className="mt-3 flex items-center justify-center gap-1.5">
                      <p className="truncate text-sm font-bold">{entry.displayName}</p>
                      {entry.isGuest ? (
                        <Badge variant="secondary" className="h-4 px-1.5 text-[8px]">
                          Guest
                        </Badge>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-[10px] text-muted-foreground">
                      {entry.sessionsPlayed} sessions · {Math.round(entry.winRate * 100)}% win rate
                    </p>
                    <div className="mt-2">
                      <Balance cents={entry.netCents} symbol={currency} size="lg" />
                    </div>
                  </LeaderboardEntryShell>
                );
              })}
            </div>
          ) : null}

          <div className="overflow-hidden rounded-2xl border border-border/80 bg-card">
            <div className="flex items-center justify-between border-b border-border/70 px-4 py-3 sm:px-5">
              <h2 className="text-sm font-bold">Standings</h2>
              <span className="inline-flex items-center gap-1.5 text-[10px] text-muted-foreground">
                <Sparkles className="size-3" /> Net profit decides rank
              </span>
            </div>

            <div className="hidden grid-cols-[42px_1fr_80px_100px_100px_120px_80px] items-center gap-2 border-b border-border/60 px-5 py-2 text-[9px] font-bold uppercase tracking-[0.12em] text-muted-foreground sm:grid">
              <span>Rank</span>
              <span>Player</span>
              <span className="text-right">Sessions</span>
              <span className="text-right">Won</span>
              <span className="text-right">Lost</span>
              <span className="text-right">Net</span>
              <span className="text-right">Win %</span>
            </div>

            <div className="divide-y divide-border/50">
              {entries.map((entry) => (
                <LeaderboardEntryShell
                  key={entry.userId}
                  entry={entry}
                  className={cn(
                    "grid grid-cols-[34px_1fr_auto] items-center gap-2 px-4 py-3 transition-colors hover:bg-white/[0.025] sm:grid-cols-[42px_1fr_80px_100px_100px_120px_80px] sm:px-5",
                    entry.userId === viewerId && "bg-primary/[0.035]",
                  )}
                >
                  <span
                    className={cn(
                      "numeral text-[13px] font-bold",
                      entry.rank === 1
                        ? "text-gold"
                        : entry.rank === 2
                          ? "text-silver"
                          : entry.rank === 3
                            ? "text-bronze"
                            : "text-muted-foreground/60",
                    )}
                  >
                    {entry.rank}
                  </span>
                  <span className="flex min-w-0 items-center gap-2.5">
                    <PlayerAvatar name={entry.displayName} src={entry.avatarUrl} size="sm" />
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-[13px] font-semibold">{entry.displayName}</span>
                        {entry.isGuest ? (
                          <Badge variant="secondary" className="h-4 px-1.5 text-[8px]">
                            Guest
                          </Badge>
                        ) : null}
                        {entry.userId === viewerId ? (
                          <Badge variant="secondary" className="h-4 px-1.5 text-[8px]">
                            you
                          </Badge>
                        ) : null}
                      </span>
                      <span className="block text-[10px] text-muted-foreground sm:hidden">
                        {entry.sessionsPlayed} sessions · {formatCents(entry.totalWinningsCents, currency)} won
                      </span>
                    </span>
                  </span>
                  <span className="hidden text-right text-xs text-muted-foreground sm:block">
                    {entry.sessionsPlayed}
                  </span>
                  <span className="hidden text-right text-xs text-success sm:block">
                    {formatCents(entry.totalWinningsCents, currency)}
                  </span>
                  <span className="hidden text-right text-xs text-danger sm:block">
                    −{formatCents(entry.totalLossesCents, currency)}
                  </span>
                  <span className="text-right sm:text-right">
                    <Balance cents={entry.netCents} symbol={currency} size="sm" />
                  </span>
                  <span className="hidden text-right text-xs text-muted-foreground sm:block">
                    {entry.sessionsPlayed > 0 ? `${Math.round(entry.winRate * 100)}%` : "—"}
                  </span>
                </LeaderboardEntryShell>
              ))}
            </div>
          </div>

          <p className="text-center text-[10px] text-muted-foreground">
            Lifetime {currency} totals across completed sessions. Guest rows follow the anonymous
            session and latest completed-game name; a new guest session creates a separate entry.
          </p>
        </>
      )}
    </div>
  );
}
