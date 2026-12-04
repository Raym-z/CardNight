"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  AlertCircle,
  ArrowRightLeft,
  Crown,
  Loader2,
  Pencil,
  Play,
  ShieldCheck,
  Spade,
} from "lucide-react";
import { toast } from "sonner";

import { assignDealerAction, setRoundBetLimitsAction } from "@/app/actions/session";
import { PlayerAvatar } from "@/components/player-avatar";
import { useRoomConnection } from "@/components/room/room-connection";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { RoundView, SessionStanding } from "@/lib/data/rooms";
import { defaultBlackjackBetLimitsCents } from "@/lib/finance/blackjack";
import { formatCents } from "@/lib/finance/money";
import { formatTime, pluralize } from "@/lib/format";

export function DealerPanel({
  sessionId,
  activeRound,
  standings,
  isOwner,
  isDealer,
  currencySymbol,
  roundCount,
}: {
  sessionId: string;
  activeRound: RoundView | null;
  standings: SessionStanding[];
  isOwner: boolean;
  isDealer: boolean;
  currencySymbol: string;
  roundCount: number;
}) {
  const router = useRouter();
  const { canMutate } = useRoomConnection();
  const defaultLimits = defaultBlackjackBetLimitsCents(currencySymbol);
  const [limitsOpen, setLimitsOpen] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);
  const [minAmount, setMinAmount] = useState(
    activeRound
      ? String(activeRound.minBetCents / 100)
      : String(defaultLimits.minBetCents / 100),
  );
  const [maxAmount, setMaxAmount] = useState(
    activeRound
      ? String(activeRound.maxBetCents / 100)
      : String(defaultLimits.maxBetCents / 100),
  );
  const [dealerId, setDealerId] = useState(
    activeRound?.dealerSessionParticipantId ?? standings[0]?.sessionParticipantId ?? "",
  );
  const [pending, setPending] = useState<"limits" | "dealer" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const dealer = activeRound
    ? standings.find((standing) => standing.sessionParticipantId === activeRound.dealerSessionParticipantId)
    : null;
  const hasResults = Boolean(
    activeRound?.entries.some(
      (entry) =>
        entry.resultType !== null ||
        entry.status === "submitted" ||
        entry.status === "verified" ||
        entry.status === "corrected",
    ),
  );
  const hasCarriedBets = Boolean(
    activeRound?.entries.some((entry) => entry.betCarriedForward),
  );
  const hasConfirmedBets = Boolean(
    activeRound?.entries.some((entry) => entry.betCents !== null && !entry.betCarriedForward),
  );
  const submittedCount = activeRound
    ? activeRound.entries.filter((entry) => entry.status === "submitted").length
    : 0;
  const verifiedCount = activeRound
    ? activeRound.entries.filter(
        (entry) => entry.status === "verified" || entry.status === "corrected",
      ).length
    : 0;

  function openLimits() {
    setMinAmount(String((activeRound?.minBetCents ?? defaultLimits.minBetCents) / 100));
    setMaxAmount(String((activeRound?.maxBetCents ?? defaultLimits.maxBetCents) / 100));
    setError(null);
    setLimitsOpen(true);
  }

  function openAssign() {
    setDealerId(
      activeRound?.dealerSessionParticipantId ?? standings[0]?.sessionParticipantId ?? "",
    );
    setError(null);
    setAssignOpen(true);
  }

  async function saveLimits() {
    if (!activeRound) return;
    setPending("limits");
    setError(null);
    const result = await setRoundBetLimitsAction({
      roundId: activeRound.id,
      minAmount,
      maxAmount,
    });
    setPending(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    toast.success("Bet limits saved");
    setLimitsOpen(false);
    router.refresh();
  }

  async function assign() {
    if (!dealerId) return;
    setPending("dealer");
    setError(null);
    const result = await assignDealerAction(sessionId, dealerId);
    setPending(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    toast.success("Dealer changed — a fresh round is ready");
    setAssignOpen(false);
    router.refresh();
  }

  return (
    <div className="relative overflow-hidden rounded-2xl border border-border/80 bg-card p-4 sm:p-5">
      <div className="pointer-events-none absolute -right-16 -top-20 size-52 rounded-full bg-primary/[0.07] blur-3xl" />
      <div className="relative space-y-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-3.5">
            <div className="relative">
              <PlayerAvatar
                name={dealer?.displayName ?? "No dealer"}
                src={dealer?.avatarUrl}
                size="lg"
                ring={isDealer}
              />
              <span className="absolute -bottom-1 -right-1 grid size-5 place-items-center rounded-full border-2 border-card bg-primary text-primary-foreground">
                <Spade className="size-2.5 fill-current" />
              </span>
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
                  {activeRound ? `Dealer · Round ${activeRound.roundNumber}` : "No active round"}
                </p>
                {isDealer ? <Badge variant="gold">You&apos;re dealing</Badge> : null}
                {isOwner && !isDealer ? (
                  <Badge variant="secondary" className="gap-1">
                    <Crown className="size-2.5" /> Host
                  </Badge>
                ) : null}
              </div>
              <p className="mt-0.5 truncate text-lg font-bold tracking-tight">
                Dealer: {dealer?.displayName ?? "Assign a dealer to continue"}
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground" suppressHydrationWarning>
                {activeRound
                  ? `Round ${activeRound.roundNumber} of ${roundCount} · started ${formatTime(activeRound.startedAt)}`
                  : "The last round was closed. The owner can assign a dealer to open the next round."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {isDealer && activeRound ? (
              <Button
                variant="outline"
                size="sm"
                onClick={openLimits}
                disabled={pending !== null || !canMutate || hasConfirmedBets}
                title={
                  hasConfirmedBets
                    ? "Limits lock after a player confirms a bet"
                    : "Change table limits"
                }
              >
                <Pencil className="size-3.5" /> Bet limits
              </Button>
            ) : null}
            {isOwner ? (
              <Button
                variant={activeRound ? "outline" : "default"}
                size="sm"
                onClick={openAssign}
                disabled={pending !== null || !canMutate}
                title={
                  hasResults
                    ? "Finalize the current round before changing the dealer"
                    : "Change the dealer (bets carry over)"
                }
              >
                <ArrowRightLeft className="size-3.5" /> {activeRound ? "Change dealer" : "Start round"}
              </Button>
            ) : null}
          </div>
        </div>

        <div className="grid gap-2 sm:grid-cols-3">
          <div className="rounded-xl border border-border/70 bg-white/[0.02] px-3.5 py-3">
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
              Bet limits
            </p>
            <p className="numeral mt-0.5 text-sm font-bold">
              {activeRound
                ? `${formatCents(activeRound.minBetCents, currencySymbol)} – ${formatCents(activeRound.maxBetCents, currencySymbol)}`
                : "Set on the next round"}
            </p>
            <p className="mt-0.5 text-[10px] text-muted-foreground">
              {activeRound?.bettingLockedAt || hasConfirmedBets
                ? "Locked once a player confirms a bet"
                : hasCarriedBets
                  ? "Carried bets · limits still editable"
                  : "Dealer can edit"}
            </p>
          </div>
          <div className="rounded-xl border border-border/70 bg-white/[0.02] px-3.5 py-3">
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
              Submissions
            </p>
            <p className="mt-0.5 text-sm font-bold">
              {activeRound ? `${submittedCount} awaiting verification` : "No round open"}
            </p>
            <p className="mt-0.5 text-[10px] text-muted-foreground">
              {activeRound ? pluralize(activeRound.entries.length, "player") : "Waiting for dealer"}
            </p>
          </div>
          <div className="rounded-xl border border-border/70 bg-white/[0.02] px-3.5 py-3">
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
              Verified
            </p>
            <p className="mt-0.5 text-sm font-bold">
              {activeRound ? `${verifiedCount} / ${activeRound.entries.length}` : "—"}
            </p>
            <p className="mt-0.5 text-[10px] text-muted-foreground">
              {activeRound
                ? verifiedCount === activeRound.entries.length && activeRound.entries.length > 0
                  ? "Ready for Next Round"
                  : "Waiting for verification"
                : "No results to review"}
            </p>
          </div>
        </div>

        {isOwner && hasResults ? (
          <p className="flex items-start gap-2 rounded-xl border border-gold/20 bg-gold/[0.045] px-3 py-2.5 text-[11px] leading-relaxed text-gold">
            <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
            The dealer is locked in once results are submitted. Changing dealers before that keeps
            every player&apos;s bet.
          </p>
        ) : null}

        {!isDealer && !isOwner ? (
          <p className="text-[11px] text-muted-foreground">
            The dealer reviews and verifies every result. Your balance updates when the dealer starts
            the next round.
          </p>
        ) : null}
      </div>

      <Dialog open={limitsOpen} onOpenChange={setLimitsOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Set the table limits</DialogTitle>
            <DialogDescription>
              Every non-dealer bet must fall inside this range. Limits lock as soon as the first bet
              is placed.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="min-bet">Minimum</Label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-muted-foreground">
                  {currencySymbol}
                </span>
                <Input
                  id="min-bet"
                  inputMode="decimal"
                  value={minAmount}
                  onChange={(event) => setMinAmount(event.target.value)}
                  className="numeral pl-14 font-bold"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="max-bet">Maximum</Label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-muted-foreground">
                  {currencySymbol}
                </span>
                <Input
                  id="max-bet"
                  inputMode="decimal"
                  value={maxAmount}
                  onChange={(event) => setMaxAmount(event.target.value)}
                  className="numeral pl-14 font-bold"
                />
              </div>
            </div>
          </div>
          {error ? (
            <p className="flex items-start gap-2 rounded-xl border border-danger/25 bg-danger/8 px-3 py-2.5 text-[13px] text-danger">
              <AlertCircle className="mt-0.5 size-4 shrink-0" /> {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setLimitsOpen(false)} disabled={pending !== null}>
              Cancel
            </Button>
            <Button onClick={saveLimits} disabled={pending !== null || !canMutate}>
              {pending === "limits" ? <Loader2 className="size-4 animate-spin" /> : null}
              Save limits
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={assignOpen} onOpenChange={setAssignOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{activeRound ? "Change the dealer" : "Start the next round"}</DialogTitle>
            <DialogDescription>
              {activeRound
                ? "Only the room owner can change the dealer. This is blocked once any player has placed a bet or submitted a result."
                : "Choose who deals. The same dealer stays across rounds unless the owner changes it."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <p className="text-[13px] font-semibold">Next dealer</p>
              <Select value={dealerId} onValueChange={setDealerId}>
                <SelectTrigger>
                  <SelectValue placeholder="Choose a dealer" />
                </SelectTrigger>
                <SelectContent>
                  {standings.map((standing) => (
                    <SelectItem key={standing.sessionParticipantId} value={standing.sessionParticipantId}>
                      {standing.displayName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {dealerId ? (
              <div className="flex items-center gap-3 rounded-xl border border-primary/20 bg-primary/[0.04] px-3 py-2.5">
                <PlayerAvatar
                  name={
                    standings.find((standing) => standing.sessionParticipantId === dealerId)
                      ?.displayName ?? "Dealer"
                  }
                  src={standings.find((standing) => standing.sessionParticipantId === dealerId)?.avatarUrl}
                  size="sm"
                />
                <div>
                  <p className="text-xs font-semibold">
                    {standings.find((standing) => standing.sessionParticipantId === dealerId)?.displayName}
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    Sets limits, verifies results, and starts the next round
                  </p>
                </div>
              </div>
            ) : null}
            {hasResults ? (
              <p className="rounded-xl border border-gold/25 bg-gold/[0.05] px-3 py-2.5 text-[12px] text-gold">
                This round already has submitted results. Finalize it before changing the dealer.
              </p>
            ) : hasCarriedBets ? (
              <p className="rounded-xl border border-border/70 bg-white/[0.02] px-3 py-2.5 text-[12px] text-muted-foreground">
                Players&apos; bets will carry into the new round. They can still edit them before
                submitting results.
              </p>
            ) : null}
            {error ? (
              <p className="flex items-start gap-2 rounded-xl border border-danger/25 bg-danger/8 px-3 py-2.5 text-[13px] text-danger">
                <AlertCircle className="mt-0.5 size-4 shrink-0" /> {error}
              </p>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setAssignOpen(false)} disabled={pending !== null}>
              Cancel
            </Button>
            <Button
              onClick={assign}
              disabled={pending !== null || !dealerId || !canMutate || hasResults}
            >
              {pending === "dealer" ? (
                <Loader2 className="size-4 animate-spin" />
              ) : activeRound ? (
                <ArrowRightLeft className="size-4" />
              ) : (
                <Play className="size-4" />
              )}
              {activeRound ? "Save and change dealer" : "Start round"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
