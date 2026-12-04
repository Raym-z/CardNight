"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChevronDown, Loader2, RotateCcw, Spade } from "lucide-react";
import { toast } from "sonner";

import { reverseTransactionAction } from "@/app/actions/session";
import { PlayerAvatar } from "@/components/player-avatar";
import { RoundEntryStatusBadge } from "@/components/room/round-status";
import { useRoomConnection } from "@/components/room/room-connection";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatCents, formatSignedCents } from "@/lib/finance/money";
import { resultLabel } from "@/lib/finance/blackjack";
import type { RoundView, TransactionView } from "@/lib/data/rooms";
import { formatTime, pluralize } from "@/lib/format";
import { cn } from "@/lib/utils";

export function RoundHistory({
  rounds,
  transactions,
  canOperate,
  currencySymbol,
  sessionActive,
}: {
  rounds: RoundView[];
  transactions: TransactionView[];
  canOperate: boolean;
  currencySymbol: string;
  sessionActive: boolean;
}) {
  const router = useRouter();
  const { canMutate } = useRoomConnection();
  const [reversingId, setReversingId] = useState<string | null>(null);

  async function reverse(transaction: TransactionView) {
    if (
      !window.confirm(
        `Reverse ${transaction.fromName}'s ${formatCents(transaction.amountCents, currencySymbol)} payment to ${transaction.toName}? A correcting entry will be added.`,
      )
    ) {
      return;
    }
    setReversingId(transaction.id);
    const result = await reverseTransactionAction({
      transactionId: transaction.id,
      idempotencyKey: crypto.randomUUID(),
      reason: "Correction from live ledger",
    });
    setReversingId(null);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success("Transaction reversed");
    router.refresh();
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
      {rounds.map((round) => {
        const roundTransactions = transactions.filter(
          (transaction) => transaction.roundId === round.id,
        );
        const hasEntries = round.entries.length > 0;
        return (
          <details
            key={round.id}
            open={round.status === "active"}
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
                <p className="truncate text-[10px] text-muted-foreground" suppressHydrationWarning>
                  {round.dealerName} dealing ·{" "}
                  {hasEntries ? `${pluralize(round.entries.length, "player")} · ` : ""}
                  {formatCents(round.minBetCents, currencySymbol)}–
                  {formatCents(round.maxBetCents, currencySymbol)} ·{" "}
                  {formatTime(round.startedAt)}
                  {round.endedAt ? `–${formatTime(round.endedAt)}` : ""}
                </p>
              </div>
              <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" />
            </summary>

            <div className="border-t border-border/60">
              {hasEntries ? (
                <div className="divide-y divide-border/50 border-b border-border/50">
                  {round.entries.map((entry) => (
                    <div key={entry.id} className="flex items-center gap-3 px-4 py-2.5 sm:px-5">
                      <PlayerAvatar name={entry.displayName} src={entry.avatarUrl} size="xs" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold">{entry.displayName}</p>
                        <p className="truncate text-[10px] text-muted-foreground">
                          {entry.betCents === null
                            ? "No bet"
                            : `Bet ${formatCents(entry.betCents, currencySymbol)}`}
                          {entry.betCarriedForward ? " · carried" : ""}
                          {entry.resultType ? ` · ${resultLabel(entry.resultType)}` : ""}
                          {entry.verifiedByName ? ` · ${entry.verifiedByName}` : ""}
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
              ) : null}

              {round.corrections.length > 0 ? (
                <div className="border-b border-border/50 bg-gold/[0.025] px-4 py-2.5 sm:px-5">
                  <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-gold">
                    Dealer corrections
                  </p>
                  <div className="mt-1.5 space-y-1">
                    {round.corrections.map((correction) => (
                      <p key={correction.id} className="text-[10px] leading-relaxed text-muted-foreground">
                        <span className="font-semibold text-foreground">
                          {correction.participantName}
                        </span>{" "}
                        {resultLabel(correction.previousResultType)}
                        {correction.previousNetCents !== null
                          ? ` (${formatSignedCents(correction.previousNetCents, currencySymbol)})`
                          : ""}{" "}
                        → {resultLabel(correction.newResultType)} (
                        {formatSignedCents(correction.newNetCents, currencySymbol)}) ·{" "}
                        {correction.reason}
                        {correction.correctedByName ? ` · ${correction.correctedByName}` : ""}
                      </p>
                    ))}
                  </div>
                </div>
              ) : null}

              {roundTransactions.length === 0 ? (
                <p className="px-5 py-4 text-[11px] text-muted-foreground">
                  {round.status === "active"
                    ? "No ledger entries yet. Balances update when the dealer starts the next round."
                    : "No ledger entries recorded in this round."}
                </p>
              ) : (
                <div className="divide-y divide-border/50">
                  {roundTransactions.map((transaction) => {
                    const isReversal = transaction.kind === "reversal";
                    const reversed = Boolean(transaction.reversedAt);
                    return (
                      <div
                        key={transaction.id}
                        className={cn(
                          "flex items-center gap-3 px-4 py-2.5 sm:px-5",
                          reversed && "opacity-50",
                        )}
                      >
                        <div className="min-w-0 flex-1">
                          <p
                            className={cn(
                              "truncate text-xs font-semibold",
                              reversed && "line-through",
                            )}
                          >
                            {transaction.fromName}{" "}
                            <span className="font-normal text-muted-foreground">paid</span>{" "}
                            {transaction.toName}
                          </p>
                          <p className="truncate text-[10px] text-muted-foreground" suppressHydrationWarning>
                            {formatTime(transaction.createdAt)}
                            {transaction.note ? ` · ${transaction.note}` : ""}
                            {transaction.kind === "adjustment" ? " · adjustment" : ""}
                            {isReversal ? " · correction" : ""}
                            {reversed ? " · reversed" : ""}
                          </p>
                        </div>
                        <span
                          className={cn(
                            "numeral text-xs font-bold",
                            isReversal || reversed ? "text-muted-foreground" : "text-foreground",
                          )}
                        >
                          {isReversal ? "−" : ""}
                          {formatCents(transaction.amountCents, currencySymbol)}
                        </span>
                        {sessionActive && canOperate && !reversed && !isReversal ? (
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label="Reverse transaction"
                            disabled={reversingId === transaction.id || !canMutate}
                            title={!canMutate ? "Reconnect to reverse transactions" : "Reverse transaction"}
                            onClick={() => reverse(transaction)}
                          >
                            {reversingId === transaction.id ? (
                              <Loader2 className="size-3.5 animate-spin" />
                            ) : (
                              <RotateCcw className="size-3.5" />
                            )}
                          </Button>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </details>
        );
      })}
    </div>
  );
}
