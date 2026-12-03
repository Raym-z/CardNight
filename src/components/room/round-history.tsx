"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChevronDown, Loader2, RotateCcw, Spade } from "lucide-react";
import { toast } from "sonner";

import { reverseTransactionAction } from "@/app/actions/session";
import { useRoomConnection } from "@/components/room/room-connection";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatCents } from "@/lib/finance/money";
import type { RoundView, TransactionView } from "@/lib/data/rooms";
import { formatTime } from "@/lib/format";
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
                <p className="flex items-center gap-2 text-[13px] font-semibold">
                  Round {round.roundNumber}
                  {round.status === "active" ? <Badge variant="live">Active</Badge> : null}
                </p>
                <p className="truncate text-[10px] text-muted-foreground" suppressHydrationWarning>
                  {round.dealerName} dealing · {round.transactionCount}{" "}
                  {round.transactionCount === 1 ? "entry" : "entries"} · {formatTime(round.startedAt)}
                  {round.endedAt ? `–${formatTime(round.endedAt)}` : ""}
                </p>
              </div>
              <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" />
            </summary>

            <div className="border-t border-border/60">
              {roundTransactions.length === 0 ? (
                <p className="px-5 py-4 text-[11px] text-muted-foreground">
                  No payments recorded in this round yet.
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
