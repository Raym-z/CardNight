"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Search, Spade, X } from "lucide-react";

import { PlayerAvatar } from "@/components/player-avatar";
import { RoundEntryStatusBadge } from "@/components/room/round-status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatCents, formatSignedCents } from "@/lib/finance/money";
import { resultLabel } from "@/lib/finance/blackjack";
import type { RoundView } from "@/lib/data/rooms";
import { pluralize } from "@/lib/format";
import { cn } from "@/lib/utils";

const ROUNDS_PER_PAGE = 5;

function displayResult(resultType: RoundView["entries"][number]["resultType"]): string {
  return resultType === "manual" ? "Custom" : resultLabel(resultType);
}

export function RoundHistory({
  rounds,
  currencySymbol,
}: {
  rounds: RoundView[];
  currencySymbol: string;
}) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const filteredRounds = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return rounds;

    const numericQuery = query.replace(/^#/, "").replace(/^round\s*/, "");
    return rounds.filter((round) => {
      if (/^\d+$/.test(numericQuery)) {
        return String(round.roundNumber) === numericQuery;
      }
      if (round.dealerName.toLowerCase().includes(query)) return true;
      if (round.entries.some((entry) => entry.displayName.toLowerCase().includes(query))) {
        return true;
      }
      return round.corrections.some(
        (correction) =>
          correction.participantName.toLowerCase().includes(query) ||
          correction.reason.toLowerCase().includes(query),
      );
    });
  }, [rounds, search]);

  const pageCount = Math.max(1, Math.ceil(filteredRounds.length / ROUNDS_PER_PAGE));
  const currentPage = Math.min(page, pageCount);
  const visibleRounds = filteredRounds.slice(
    (currentPage - 1) * ROUNDS_PER_PAGE,
    currentPage * ROUNDS_PER_PAGE,
  );

  useEffect(() => {
    setPage((current) => Math.min(current, pageCount));
  }, [pageCount]);

  function updateSearch(value: string) {
    setSearch(value);
    setPage(1);
  }

  if (rounds.length === 0) {
    return (
      <div className="rounded-2xl border border-border/80 bg-card px-5 py-8 text-center text-xs text-muted-foreground">
        No rounds have been played yet.
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-col gap-2 rounded-2xl border border-border/70 bg-card p-3 sm:flex-row sm:items-center">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => updateSearch(event.target.value)}
            placeholder="Search round #, dealer, or player"
            className="h-9 pl-9 pr-9 text-xs"
            inputMode="search"
            aria-label="Search rounds"
          />
          {search ? (
            <button
              type="button"
              onClick={() => updateSearch("")}
              aria-label="Clear round search"
              className="absolute right-2 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          ) : null}
        </div>
        <p className="shrink-0 text-[10px] font-semibold text-muted-foreground">
          {search
            ? `${filteredRounds.length} of ${pluralize(rounds.length, "round")}`
            : pluralize(rounds.length, "round")}
        </p>
      </div>

      {visibleRounds.length === 0 ? (
        <div className="rounded-2xl border border-border/80 bg-card px-5 py-8 text-center text-xs text-muted-foreground">
          No rounds match “{search.trim()}”.
        </div>
      ) : null}

      {visibleRounds.map((round) => (
        <details
          key={round.id}
          open={round.status === "active" || Boolean(search.trim())}
          className="group overflow-hidden rounded-2xl border border-border/80 bg-card [&_summary::-webkit-details-marker]:hidden"
        >
          <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3.5 transition-colors hover:bg-white/[0.02] sm:px-5">
            <div className="grid size-9 place-items-center rounded-xl border border-border bg-white/[0.025] text-muted-foreground group-open:border-primary/25 group-open:bg-primary/10 group-open:text-primary">
              <Spade className="size-4" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 text-[13px] font-semibold">
                Round {round.roundNumber}
                {round.status === "active" ? <Badge variant="live">Active</Badge> : null}
                {round.finalizedAt ? <Badge variant="success">Settled</Badge> : null}
              </p>
            </div>
            <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" />
          </summary>

          <div className="border-t border-border/60">
            <div className="divide-y divide-border/50">
              <div className="flex items-center gap-3 px-4 py-2.5 sm:px-5">
                <PlayerAvatar
                  name={round.dealerName}
                  src={round.dealerAvatarUrl}
                  size="xs"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold">{round.dealerName}</p>
                  <p className="truncate text-[10px] text-muted-foreground">
                    Dealing {pluralize(round.entries.length, "player")}
                  </p>
                </div>
                <Badge variant="gold">Dealer</Badge>
              </div>

              {round.entries.map((entry) => (
                <div key={entry.id} className="flex items-center gap-3 px-4 py-2.5 sm:px-5">
                  <PlayerAvatar name={entry.displayName} src={entry.avatarUrl} size="xs" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold">{entry.displayName}</p>
                    <p className="truncate text-[10px] text-muted-foreground">
                      {entry.betCents === null
                        ? "No bet"
                        : formatCents(entry.betCents, currencySymbol)}
                      {" · "}
                      {displayResult(entry.resultType)}
                    </p>
                  </div>
                  <span
                    className={cn(
                      "numeral text-xs font-bold",
                      (entry.netCents ?? 0) > 0
                        ? "text-success"
                        : (entry.netCents ?? 0) < 0
                          ? "text-danger"
                          : "text-muted-foreground",
                    )}
                  >
                    {entry.netCents === null
                      ? "—"
                      : formatSignedCents(entry.netCents, currencySymbol)}
                  </span>
                  <RoundEntryStatusBadge status={entry.status} />
                </div>
              ))}
            </div>

            {round.corrections.length > 0 ? (
              <div className="border-t border-border/50 bg-gold/[0.025] px-4 py-2.5 sm:px-5">
                <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-gold">
                  Dealer corrections
                </p>
                <div className="mt-1.5 space-y-1">
                  {round.corrections.map((correction) => (
                    <p
                      key={correction.id}
                      className="text-[10px] leading-relaxed text-muted-foreground"
                    >
                      <span className="font-semibold text-foreground">
                        {correction.participantName}
                      </span>{" "}
                      {displayResult(correction.previousResultType)}
                      {correction.previousNetCents !== null
                        ? ` (${formatSignedCents(correction.previousNetCents, currencySymbol)})`
                        : ""}{" "}
                      → {displayResult(correction.newResultType)} (
                      {formatSignedCents(correction.newNetCents, currencySymbol)}) ·{" "}
                      {correction.reason}
                      {correction.correctedByName ? ` · ${correction.correctedByName}` : ""}
                    </p>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </details>
      ))}

      {pageCount > 1 ? (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-border/70 bg-card px-3 py-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setPage((current) => Math.max(1, current - 1))}
            disabled={currentPage === 1}
          >
            <ChevronLeft className="size-3.5" /> Previous
          </Button>
          <span className="text-[10px] font-semibold text-muted-foreground">
            Page {currentPage} of {pageCount}
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setPage((current) => Math.min(pageCount, current + 1))}
            disabled={currentPage === pageCount}
          >
            Next <ChevronRight className="size-3.5" />
          </Button>
        </div>
      ) : null}
    </div>
  );
}
