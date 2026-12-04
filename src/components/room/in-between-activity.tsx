import { ArrowDownLeft, ArrowUpRight, History, SkipForward } from "lucide-react";

import type { InBetweenEntryView, InBetweenTurnView } from "@/lib/data/in-between";
import { entryKindLabel } from "@/lib/finance/in-between";
import { formatCents, formatSignedCents } from "@/lib/finance/money";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

type ActivityItem =
  | { type: "entry"; at: string; entry: InBetweenEntryView; potAfter: number }
  | { type: "skip"; at: string; turn: InBetweenTurnView };

export function InBetweenActivity({
  entries,
  turns,
  currencySymbol,
}: {
  entries: InBetweenEntryView[];
  turns: InBetweenTurnView[];
  currencySymbol: string;
}) {
  const entriesAsc = [...entries].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );
  const potAfter = new Map<string, number>();
  let runningPot = 0;
  for (const entry of entriesAsc) {
    runningPot += entry.direction * entry.amountCents;
    potAfter.set(entry.id, runningPot);
  }

  const items: ActivityItem[] = [
    ...entries.map((entry) => ({
      type: "entry" as const,
      at: entry.createdAt,
      entry,
      potAfter: potAfter.get(entry.id) ?? 0,
    })),
    ...turns
      .filter((turn) => turn.action === "skip" && !turn.reversedAt)
      .map((turn) => ({ type: "skip" as const, at: turn.createdAt, turn })),
  ]
    .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
    .slice(0, 80);

  return (
    <section className="overflow-hidden rounded-2xl border border-border/80 bg-card">
      <div className="flex items-center justify-between border-b border-border/70 px-4 py-3.5 sm:px-5">
        <div>
          <h2 className="flex items-center gap-1.5 text-sm font-bold">
            <History className="size-3.5" /> Pot activity
          </h2>
          <p className="text-[10px] text-muted-foreground">
            Refills, bets, shares, refunds, and skipped turns.
          </p>
        </div>
      </div>

      {items.length === 0 ? (
        <p className="px-4 py-6 text-center text-xs text-muted-foreground">
          No activity yet. The first pot is collected when the game starts.
        </p>
      ) : (
        <div className="divide-y divide-border/50">
          {items.map((item) => {
            if (item.type === "skip") {
              return (
                <div key={`skip-${item.turn.id}`} className="flex items-center gap-3 px-4 py-2.5 sm:px-5">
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
      )}
    </section>
  );
}
