"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ArrowRight,
  BadgeCheck,
  Check,
  Clock3,
  Loader2,
  ReceiptText,
  Sparkles,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";

import { confirmTransferAction, markTransferPaidAction } from "@/app/actions/session";
import { PlayerAvatar } from "@/components/player-avatar";
import { useRoomConnection } from "@/components/room/room-connection";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatCents } from "@/lib/finance/money";
import type { SettlementView, SessionStanding } from "@/lib/data/rooms";
import { pluralize } from "@/lib/format";
import { cn } from "@/lib/utils";

type DebtFilter = "all" | "owe" | "owed";

export function SettlementView({
  settlement,
  standings,
  viewerSessionParticipantId,
  currencySymbol,
}: {
  settlement: SettlementView;
  standings: SessionStanding[];
  viewerSessionParticipantId: string | null;
  currencySymbol: string;
}) {
  const router = useRouter();
  const { canMutate } = useRoomConnection();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [debtFilter, setDebtFilter] = useState<DebtFilter>("all");

  const standingById = new Map(
    standings.map((standing) => [standing.sessionParticipantId, standing]),
  );

  const filteredDebts = settlement.individualDebts.filter((debt) => {
    if (debtFilter === "owe") return debt.fromParticipantId === viewerSessionParticipantId;
    if (debtFilter === "owed") return debt.toParticipantId === viewerSessionParticipantId;
    return true;
  });

  async function markPaid(transferId: string) {
    setPendingId(transferId);
    const result = await markTransferPaidAction(transferId);
    setPendingId(null);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success("Marked as paid — waiting for the receiver to confirm");
    router.refresh();
  }

  async function confirm(transferId: string) {
    setPendingId(transferId);
    const result = await confirmTransferAction(transferId);
    setPendingId(null);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success("Receipt confirmed");
    router.refresh();
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-border/80 bg-card">
      <div className="border-b border-border/70 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="grid size-8 place-items-center rounded-xl border border-primary/20 bg-primary/10 text-primary">
                <Sparkles className="size-4" />
              </span>
              <h2 className="text-sm font-bold">Settlement</h2>
              {settlement.status === "settled" ? <Badge variant="success">Settled</Badge> : null}
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
              {settlement.optimizedTransfers.length === 0
                ? "Everyone finished exactly even. No transfers needed."
                : `${pluralize(settlement.optimizedTransfers.length, "transfer")} settle ${pluralize(standings.length, "player")}.`}
            </p>
          </div>
          <div className="flex gap-4 text-right">
            <div>
              <p className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                Total
              </p>
              <p className="numeral mt-0.5 text-sm font-bold">
                {formatCents(settlement.totalCents, currencySymbol)}
              </p>
            </div>
            <div>
              <p className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                Saved
              </p>
              <p className="numeral mt-0.5 text-sm font-bold text-primary">
                {settlement.savedTransfers}
              </p>
            </div>
          </div>
        </div>
        {settlement.savedTransfers > 0 ? (
          <p className="mt-3 rounded-lg border border-primary/15 bg-primary/[0.04] px-2.5 py-1.5 text-[10px] text-primary/90">
            Consolidated from {pluralize(settlement.individualDebts.length, "individual debt")} —
            {" "}
            {pluralize(settlement.savedTransfers, "transfer")} avoided.
          </p>
        ) : null}
      </div>

      <Tabs defaultValue="optimized" className="p-4 sm:p-5">
        <TabsList className="w-full">
          <TabsTrigger value="optimized">Optimized plan</TabsTrigger>
          <TabsTrigger value="individual">Individual debts</TabsTrigger>
        </TabsList>

        <TabsContent value="optimized" className="space-y-2">
          {settlement.optimizedTransfers.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-xs text-muted-foreground">
              All balances are zero. Nothing to settle.
            </div>
          ) : (
            settlement.optimizedTransfers.map((transfer) => {
              const from = standingById.get(transfer.fromParticipantId);
              const to = standingById.get(transfer.toParticipantId);
              const outgoing = transfer.fromParticipantId === viewerSessionParticipantId;
              const incoming = transfer.toParticipantId === viewerSessionParticipantId;
              const statusLabel =
                transfer.status === "confirmed"
                  ? "Confirmed"
                  : transfer.status === "paid"
                    ? "Paid · awaiting confirmation"
                    : "Pending";

              return (
                <div
                  key={transfer.id}
                  className={cn(
                    "rounded-xl border p-3.5",
                    transfer.status === "confirmed"
                      ? "border-success/20 bg-success/[0.035]"
                      : "border-border/80 bg-[#0d0f13]",
                  )}
                >
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <PlayerAvatar name={from?.displayName ?? transfer.fromName} src={from?.avatarUrl} size="sm" />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold">
                          {from?.displayName ?? transfer.fromName}
                          {outgoing ? <span className="ml-1 text-[9px] uppercase text-primary">you</span> : null}
                        </p>
                        <p className="text-[10px] text-muted-foreground">pays</p>
                      </div>
                      <ArrowRight className="mx-1 size-3.5 shrink-0 text-primary/70" />
                      <PlayerAvatar name={to?.displayName ?? transfer.toName} src={to?.avatarUrl} size="sm" />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold">
                          {to?.displayName ?? transfer.toName}
                          {incoming ? <span className="ml-1 text-[9px] uppercase text-primary">you</span> : null}
                        </p>
                        <p className="text-[10px] text-muted-foreground">receives</p>
                      </div>
                    </div>
                    <p className="numeral text-base font-bold">
                      {formatCents(transfer.amountCents, currencySymbol)}
                    </p>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-2.5">
                    <Badge
                      variant={
                        transfer.status === "confirmed"
                          ? "success"
                          : transfer.status === "paid"
                            ? "default"
                            : "gold"
                      }
                      className="gap-1"
                    >
                      {transfer.status === "confirmed" ? (
                        <BadgeCheck className="size-2.5" />
                      ) : transfer.status === "paid" ? (
                        <Check className="size-2.5" />
                      ) : (
                        <Clock3 className="size-2.5" />
                      )}
                      {statusLabel}
                    </Badge>

                    {outgoing && transfer.status === "pending" ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => markPaid(transfer.id)}
                        disabled={pendingId === transfer.id || !canMutate}
                        title={!canMutate ? "Reconnect to update settlement status" : undefined}
                      >
                        {pendingId === transfer.id ? <Loader2 className="size-3.5 animate-spin" /> : null}
                        Mark as paid
                      </Button>
                    ) : incoming && transfer.status === "paid" ? (
                      <Button
                        size="sm"
                        onClick={() => confirm(transfer.id)}
                        disabled={pendingId === transfer.id || !canMutate}
                        title={!canMutate ? "Reconnect to update settlement status" : undefined}
                      >
                        {pendingId === transfer.id ? <Loader2 className="size-3.5 animate-spin" /> : null}
                        Confirm receipt
                      </Button>
                    ) : null}
                  </div>
                </div>
              );
            })
          )}
          <p className="flex items-start gap-1.5 px-1 pt-1 text-[10px] leading-relaxed text-muted-foreground">
            <Wallet className="mt-0.5 size-3 shrink-0" />
            Marking a transfer paid never changes game balances. It only tracks the real-world payment.
          </p>
        </TabsContent>

        <TabsContent value="individual" className="space-y-3">
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            These are the net pairwise debts recorded during the session, before consolidation. The
            optimized plan above preserves every one of these obligations.
          </p>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["all", "All debts"],
                ["owe", "Who I owe"],
                ["owed", "Who owes me"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setDebtFilter(value)}
                className={cn(
                  "rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors",
                  debtFilter === value
                    ? "border-primary/40 bg-primary/10 text-primary"
                    : "border-border text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
              </button>
            ))}
          </div>

          {filteredDebts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-xs text-muted-foreground">
              {settlement.individualDebts.length === 0
                ? "No pairwise debts — everyone finished even."
                : "No debts match this filter."}
            </div>
          ) : (
            <div className="space-y-1.5">
              {filteredDebts.map((debt) => {
                const from = standingById.get(debt.fromParticipantId);
                const to = standingById.get(debt.toParticipantId);
                return (
                  <div
                    key={`${debt.fromParticipantId}-${debt.toParticipantId}-${debt.amountCents}`}
                    className="flex items-center gap-2.5 rounded-xl border border-border/70 bg-[#0d0f13] px-3 py-2.5"
                  >
                    <PlayerAvatar name={from?.displayName ?? "Player"} src={from?.avatarUrl} size="xs" />
                    <span className="min-w-0 flex-1 truncate text-xs">
                      <span className="font-semibold">{from?.displayName ?? "Player"}</span>
                      <span className="text-muted-foreground"> owes </span>
                      <span className="font-semibold">{to?.displayName ?? "Player"}</span>
                    </span>
                    <span className="numeral text-xs font-bold">
                      {formatCents(debt.amountCents, currencySymbol)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          <p className="flex items-start gap-1.5 text-[10px] leading-relaxed text-muted-foreground">
            <ReceiptText className="mt-0.5 size-3 shrink-0" />
            Derived from the immutable transaction ledger. Reversals are already included.
          </p>
        </TabsContent>
      </Tabs>
    </div>
  );
}
