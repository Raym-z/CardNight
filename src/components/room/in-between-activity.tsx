"use client";

import { useMemo, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  History,
  SkipForward,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import type { InBetweenEntryView, InBetweenTurnView } from "@/lib/data/in-between";
import { entryKindLabel } from "@/lib/finance/in-between";
import { formatCents, formatSignedCents } from "@/lib/finance/money";
import { formatDateTime, pluralize } from "@/lib/format";
import { cn } from "@/lib/utils";

const ITEMS_PER_PAGE = 10;

export function InBetweenActivity({
  entries,
  turns,
  currencySymbol,
}: {
  entries: InBetweenEntryView[];
  turns: InBetweenTurnView[];
  currencySymbol: string;
}) {
  const [page, setPage] = useState(1);

  const items = useMemo(() => {
    const entriesAsc = [...entries].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
    );
    const potAfter = new Map<string, number>();
    let runningPot = 0;
    for (const entry of entriesAsc) {
      runningPot += entry.direction * entry.amountCents;
      potAfter.set(entry.id, runningPot);
    }

    return [
      ...entries.map((entry) => ({
        type: "entry" as const,
        at: entry.createdAt,
        entry,
        potAfter: potAfter.get(entry.id) ?? 0,
      })),
      ...turns
        .filter((turn) => turn.action === "skip" && !turn.reversedAt)
        .map((turn) => ({ type: "skip" as const, at: turn.createdAt, turn })),
    ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
  }, [entries, turns]);

  const pageCount = Math.max(1, Math.ceil(items.length / ITEMS_PER_PAGE));
  const currentPage = Math.min(page, pageCount);
  const visibleItems = items.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE,
  );

  return (
    <section className="overflow-hidden rounded-2xl border border-border/80 bg-card">
      <div className="flex items-center justify-between border-b border-border/70 px-4 py-3.5 sm:px-5">
        <div>
          <h2 className="flex items-center gap-1.5 text-sm font-bold">
            <History className="size-3.5" /> Pot history
          </h2>
          <p className="text-[10px] text-muted-foreground">
            Refills, bets, shares, refunds, and skipped turns.
          </p>
        </div>
        <span className="text-[10px] font-semibold text-muted-foreground">
          {pluralize(items.length, "event")}
        </span>
      </div>

      {items.length === 0 ? (
        <p className="px-4 py-6 text-center text-xs text-muted-foreground">
          No activity yet. The first pot is collected when the game starts.
        </p>
      ) : (
        <>
          <div className="divide-y divide-border/50">
            {visibleItems.map((item) => {
              if (item.type === "skip") {
                return (
                  <div
                    key={`skip-${item.turn.id}`}
                    className="flex items-center gap-3 px-4 py-2.5 sm:px-5"
                  >
                    <span className="grid size-7 place-items-center rounded-lg bg-secondary text-muted-foreground">
                      <SkipForward className="size-3.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold">
                        {item.turn.displayName} skipped their turn
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        {formatDateTime(item.at)}
                      </p>
                    </div>
                    <span className="text-[10px] text-muted-foreground">No bet</span>
                  </div>
                );
              }

              const { entry } = item;
              const playerEffect = -entry.direction * entry.amountCents;
              const positive = playerEffect > 0;
              const reversed = Boolean(entry.reversedAt);
              return (
                <div
                  key={entry.id}
                  className={cn(
                    "flex items-center gap-3 px-4 py-2.5 sm:px-5",
                    reversed && "opacity-45",
                  )}
                >
                  <span
                    className={cn(
                      "grid size-7 place-items-center rounded-lg",
                      positive
                        ? "bg-success/10 text-success"
                        : "bg-danger/10 text-danger",
                    )}
                  >
                    {positive ? (
                      <ArrowDownLeft className="size-3.5" />
                    ) : (
                      <ArrowUpRight className="size-3.5" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className={cn("truncate text-xs font-semibold", reversed && "line-through")}>
                      {entry.displayName} · {entryKindLabel(entry.kind)}
                      {entry.isAllIn ? " · all-in" : ""}
                    </p>
                    <p className="truncate text-[10px] text-muted-foreground">
                      {formatDateTime(item.at)}
                      {entry.note ? ` · ${entry.note}` : ""}
                    </p>
                  </div>
                  <div className="text-right">
                    <p
                      className={cn(
                        "numeral text-xs font-bold",
                        reversed
                          ? "text-muted-foreground"
                          : positive
                            ? "text-success"
                            : "text-danger",
                      )}
                    >
                      {formatSignedCents(playerEffect, currencySymbol)}
                    </p>
                    <p className="text-[9px] text-muted-foreground">
                      pot {formatCents(item.potAfter, currencySymbol)}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          {pageCount > 1 ? (
            <div className="flex items-center justify-between gap-2 border-t border-border/70 px-3 py-2">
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
        </>
      )}
    </section>
  );
}
