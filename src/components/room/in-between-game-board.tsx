"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  Ban,
  Coins,
  Loader2,
  Maximize2,
  Minus,
  Plus,
  RotateCcw,
  Share2,
  SkipForward,
  Square,
  ThumbsDown,
  ThumbsUp,
  Trophy,
  Undo2,
  UserCheck,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "sonner";

import {
  adjustInBetweenPotAction,
  collectInBetweenPotAction,
  endInBetweenGameAction,
  recordInBetweenBetAction,
  reorderInBetweenSeatsAction,
  setInBetweenParticipationAction,
  setInBetweenTurnAction,
  shareInBetweenPotAction,
  skipInBetweenTurnAction,
  undoLastInBetweenTurnAction,
} from "@/app/actions/in-between";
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
import type {
  InBetweenPotView,
  InBetweenSeatView,
  InBetweenTurnView,
} from "@/lib/data/in-between";
import { splitPotEquallyCents } from "@/lib/finance/in-between";
import { formatCents, formatSignedCents } from "@/lib/finance/money";
import { cn } from "@/lib/utils";

type BetOutcome = "win" | "lose";

function amountToInput(cents: number): string {
  return (cents / 100).toString();
}

function idempotencyKey(): string {
  return globalThis.crypto.randomUUID();
}

export function InBetweenGameBoard({
  sessionId,
  currencySymbol,
  refillCents,
  seats,
  activePot,
  currentTurnParticipantId,
  viewerSeatId,
  isOwner,
  lastTurn,
}: {
  sessionId: string;
  currencySymbol: string;
  refillCents: number;
  seats: InBetweenSeatView[];
  activePot: InBetweenPotView | null;
  currentTurnParticipantId: string | null;
  viewerSeatId: string | null;
  isOwner: boolean;
  lastTurn: InBetweenTurnView | null;
}) {
  const router = useRouter();
  const { canMutate } = useRoomConnection();
  const [pending, setPending] = useState(false);
  const [tableMode, setTableMode] = useState(false);

  const [bet, setBet] = useState<{ seat: InBetweenSeatView; outcome: BetOutcome } | null>(null);
  const [betAmount, setBetAmount] = useState("");
  const [collectOpen, setCollectOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [endOpen, setEndOpen] = useState(false);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [adjustSeatId, setAdjustSeatId] = useState(viewerSeatId ?? seats[0]?.sessionParticipantId ?? "");
  const [adjustDirection, setAdjustDirection] = useState<"in" | "out">("in");
  const [adjustAmount, setAdjustAmount] = useState("");
  const [adjustNote, setAdjustNote] = useState("");

  const orderedSeats = useMemo(
    () => [...seats].sort((a, b) => a.turnOrder - b.turnOrder),
    [seats],
  );
  const currentSeats = useMemo(
    () => orderedSeats.filter((seat) => seat.isInCurrentPot),
    [orderedSeats],
  );
  const currentSeat = currentSeats.find(
    (seat) => seat.sessionParticipantId === currentTurnParticipantId,
  ) ?? null;
  const viewerSeat = seats.find((seat) => seat.sessionParticipantId === viewerSeatId) ?? null;
  const eligibleSeats = seats.filter((seat) => seat.wantsNextPot);
  const shareRecipients = currentSeats;
  const potCents = activePot?.potCents ?? 0;
  const hasBets = activePot?.hasBets ?? false;
  const canCollect = !activePot || potCents === 0;
  const canShare = Boolean(activePot) && potCents > 0;
  const canEnd = !activePot || potCents === 0 || !hasBets;
  const disabled = pending || !canMutate;

  const sharePlan = splitPotEquallyCents(
    potCents,
    shareRecipients.map((seat) => seat.sessionParticipantId),
  );

  async function run(action: () => Promise<{ ok: boolean; error?: string }>, success: string) {
    if (!canMutate) {
      toast.error("Reconnect before changing money");
      return;
    }
    setPending(true);
    try {
      const result = await action();
      if (!result.ok) {
        toast.error(result.error ?? "Something went wrong");
        return;
      }
      toast.success(success);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Something went wrong");
    } finally {
      setPending(false);
    }
  }

  function openBet(seat: InBetweenSeatView, outcome: BetOutcome) {
    setBet({ seat, outcome });
    setBetAmount(amountToInput(Math.min(refillCents, potCents)));
  }

  async function submitBet() {
    if (!bet) return;
    const key = idempotencyKey();
    await run(
      () =>
        recordInBetweenBetAction({
          sessionId,
          participantId: bet.seat.sessionParticipantId,
          amount: betAmount,
          outcome: bet.outcome,
          idempotencyKey: key,
        }),
      bet.outcome === "win" ? "Win recorded" : "Loss recorded",
    );
    setBet(null);
  }

  async function skipCurrentTurn() {
    await run(
      () =>
        skipInBetweenTurnAction({
          sessionId,
          idempotencyKey: idempotencyKey(),
        }),
      "Turn skipped",
    );
  }

  async function toggleParticipation(seat: InBetweenSeatView) {
    await run(
      () =>
        setInBetweenParticipationAction({
          sessionId,
          participantId: seat.sessionParticipantId,
          sitOut: seat.wantsNextPot,
        }),
      seat.wantsNextPot ? "Sitting out next pot" : "Rejoining next pot",
    );
  }

  async function moveSeat(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= orderedSeats.length) return;
    const ids = orderedSeats.map((seat) => seat.sessionParticipantId);
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];
    await run(
      () => reorderInBetweenSeatsAction({ sessionId, participantIds: ids }),
      "Turn order updated",
    );
  }

  async function setTurn(seat: InBetweenSeatView) {
    await run(
      () =>
        setInBetweenTurnAction({
          sessionId,
          participantId: seat.sessionParticipantId,
        }),
      `${seat.displayName} is up`,
    );
  }

  async function collectPot() {
    await run(
      () =>
        collectInBetweenPotAction({
          sessionId,
          idempotencyKey: idempotencyKey(),
        }),
      "New pot collected",
    );
    setCollectOpen(false);
  }

  async function sharePot() {
    await run(
      () =>
        shareInBetweenPotAction({
          sessionId,
          idempotencyKey: idempotencyKey(),
        }),
      "Pot shared equally",
    );
    setShareOpen(false);
  }

  async function endGame() {
    await run(
      () =>
        endInBetweenGameAction({
          sessionId,
          idempotencyKey: idempotencyKey(),
        }),
      "Game ended and settled",
    );
    setEndOpen(false);
  }

  async function adjustPot() {
    await run(
      () =>
        adjustInBetweenPotAction({
          sessionId,
          participantId: adjustSeatId,
          amount: adjustAmount,
          direction: adjustDirection,
          note: adjustNote || undefined,
          idempotencyKey: idempotencyKey(),
        }),
      adjustDirection === "in" ? "Added to pot" : "Removed from pot",
    );
    setAdjustOpen(false);
    setAdjustAmount("");
    setAdjustNote("");
  }

  const quickAmounts = [
    refillCents,
    refillCents * 2,
    Math.max(1, Math.floor(potCents / 2)),
    potCents,
  ].filter((value, index, all) => value > 0 && value <= potCents && all.indexOf(value) === index);

  return (
    <>
      <div className="grid gap-4 lg:grid-cols-[1.35fr_1fr]">
        <section className="overflow-hidden rounded-2xl border border-primary/25 bg-gradient-to-b from-primary/[0.08] to-card">
          <div className="p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-primary">
                  The pot
                </p>
                <p className="numeral mt-1 text-4xl font-bold tracking-tight sm:text-5xl">
                  {formatCents(potCents, currencySymbol)}
                </p>
                <p className="mt-1.5 text-[11px] text-muted-foreground">
                  {activePot
                    ? `Pot #${activePot.potNumber} · ${activePot.contributorCount} contributors · ${activePot.betCount} bets`
                    : "Waiting for a new pot to be collected"}
                </p>
              </div>
              <div className="flex flex-col items-end gap-2">
                <Badge variant={activePot ? "live" : "secondary"} className="gap-1.5">
                  <Coins className="size-3" />
                  {activePot ? "Live pot" : "No pot"}
                </Badge>
                <Button variant="ghost" size="sm" onClick={() => setTableMode(true)}>
                  <Maximize2 className="size-3.5" /> Table mode
                </Button>
              </div>
            </div>

            {currentSeat ? (
              <div className="mt-5 flex items-center gap-3 rounded-xl border border-primary/20 bg-primary/[0.05] px-3.5 py-3">
                <PlayerAvatar
                  name={currentSeat.displayName}
                  src={currentSeat.avatarUrl}
                  size="md"
                  ring
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-primary">
                    Current turn
                  </p>
                  <p className="truncate text-sm font-bold">{currentSeat.displayName}</p>
                </div>
                <span className="text-right">
                  <span className="block text-[9px] uppercase tracking-wider text-muted-foreground">
                    net
                  </span>
                  <span
                    className={cn(
                      "numeral text-sm font-bold",
                      currentSeat.netCents > 0
                        ? "text-success"
                        : currentSeat.netCents < 0
                          ? "text-danger"
                          : "text-muted-foreground",
                    )}
                  >
                    {formatSignedCents(currentSeat.netCents, currencySymbol)}
                  </span>
                </span>
              </div>
            ) : (
              <div className="mt-5 rounded-xl border border-dashed border-border px-3.5 py-3 text-xs text-muted-foreground">
                No player is currently in the pot. Collect a new pot or wait for players to rejoin.
              </div>
            )}

            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Button
                variant="secondary"
                disabled={disabled || !isOwner || !canCollect}
                onClick={() => setCollectOpen(true)}
              >
                <RotateCcw className="size-4" /> New pot
              </Button>
              <Button
                variant="secondary"
                disabled={disabled || !isOwner || !canShare}
                onClick={() => setShareOpen(true)}
              >
                <Share2 className="size-4" /> Share
              </Button>
              <Button
                variant="secondary"
                disabled={disabled || !isOwner || !canEnd}
                onClick={() => setEndOpen(true)}
              >
                <Square className="size-4" /> End
              </Button>
              <Button
                variant="secondary"
                disabled={disabled || !isOwner || !activePot}
                onClick={() => setAdjustOpen(true)}
              >
                <Wallet className="size-4" /> Adjust
              </Button>
            </div>

            {!isOwner ? (
              <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
                The host controls the pot. You can still check your balance and skip your turn or sit
                out the next pot.
              </p>
            ) : null}
          </div>

          {viewerSeat ? (
            <div className="border-t border-border/70 bg-white/[0.015] px-5 py-4 sm:px-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                    Your balance
                  </p>
                  <p
                    className={cn(
                      "numeral mt-0.5 text-2xl font-bold",
                      viewerSeat.netCents > 0
                        ? "text-success"
                        : viewerSeat.netCents < 0
                          ? "text-danger"
                          : "text-foreground",
                    )}
                  >
                    {formatSignedCents(viewerSeat.netCents, currencySymbol)}
                  </p>
                  <p className="mt-1 text-[10px] text-muted-foreground">
                    Paid {formatCents(viewerSeat.paidCents, currencySymbol)} · won{" "}
                    {formatCents(viewerSeat.wonCents, currencySymbol)}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {viewerSeat.sessionParticipantId === currentTurnParticipantId ? (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={disabled}
                      onClick={skipCurrentTurn}
                    >
                      <SkipForward className="size-3.5" /> Skip my turn
                    </Button>
                  ) : null}
                  <Button
                    variant={viewerSeat.wantsNextPot ? "outline" : "secondary"}
                    size="sm"
                    disabled={disabled}
                    onClick={() => toggleParticipation(viewerSeat)}
                  >
                    {viewerSeat.wantsNextPot ? (
                      <>
                        <Ban className="size-3.5" /> Sit out next pot
                      </>
                    ) : (
                      <>
                        <UserCheck className="size-3.5" /> Rejoin next pot
                      </>
                    )}
                  </Button>
                </div>
              </div>
            </div>
          ) : null}
        </section>

        <section className="rounded-2xl border border-border/80 bg-card p-4">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold">Turn order</h2>
              <p className="text-[11px] text-muted-foreground">
                Clockwise. The host can change the order.
              </p>
            </div>
            <Badge variant="secondary">{orderedSeats.length}</Badge>
          </div>

          <div className="space-y-2">
            {orderedSeats.map((seat, index) => {
              const isCurrent = seat.sessionParticipantId === currentTurnParticipantId;
              const isViewer = seat.sessionParticipantId === viewerSeatId;
              return (
                <div
                  key={seat.sessionParticipantId}
                  className={cn(
                    "rounded-xl border px-3 py-2.5 transition-colors",
                    isCurrent
                      ? "border-primary/40 bg-primary/[0.06]"
                      : "border-border/70 bg-white/[0.015]",
                  )}
                >
                  <div className="flex items-center gap-2.5">
                    <span className="numeral w-4 text-center text-[10px] font-bold text-muted-foreground">
                      {index + 1}
                    </span>
                    <PlayerAvatar
                      name={seat.displayName}
                      src={seat.avatarUrl}
                      size="sm"
                      ring={isCurrent}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1.5 truncate text-xs font-semibold">
                        {seat.displayName}
                        {isViewer ? (
                          <span className="text-[9px] uppercase text-primary">you</span>
                        ) : null}
                      </p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[9px] text-muted-foreground">
                        {seat.isInCurrentPot ? (
                          <span className="inline-flex items-center gap-1">
                            <span className="size-1 rounded-full bg-success" /> in this pot
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1">
                            <span className="size-1 rounded-full bg-muted-foreground/50" /> waiting
                          </span>
                        )}
                        {!seat.wantsNextPot ? <span>· sitting out</span> : null}
                      </p>
                    </div>
                    <span
                      className={cn(
                        "numeral text-[11px] font-bold",
                        seat.netCents > 0
                          ? "text-success"
                          : seat.netCents < 0
                            ? "text-danger"
                            : "text-muted-foreground",
                      )}
                    >
                      {formatSignedCents(seat.netCents, currencySymbol)}
                    </span>
                    {isOwner ? (
                      <span className="flex flex-col">
                        <button
                          type="button"
                          className="rounded p-0.5 text-muted-foreground hover:text-foreground disabled:opacity-30"
                          disabled={disabled || index === 0}
                          onClick={() => moveSeat(index, -1)}
                          aria-label="Move up"
                        >
                          <ArrowUp className="size-3" />
                        </button>
                        <button
                          type="button"
                          className="rounded p-0.5 text-muted-foreground hover:text-foreground disabled:opacity-30"
                          disabled={disabled || index === orderedSeats.length - 1}
                          onClick={() => moveSeat(index, 1)}
                          aria-label="Move down"
                        >
                          <ArrowDown className="size-3" />
                        </button>
                      </span>
                    ) : null}
                  </div>

                  {seat.isInCurrentPot ? (
                    <div className="mt-2 flex flex-wrap gap-1.5 pl-6">
                      {isOwner ? (
                        <>
                          <Button
                            size="sm"
                            variant="secondary"
                            className="h-7 px-2 text-[11px]"
                            disabled={disabled || potCents <= 0}
                            onClick={() => openBet(seat, "win")}
                          >
                            <ThumbsUp className="size-3" /> Win
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            className="h-7 px-2 text-[11px]"
                            disabled={disabled || potCents <= 0}
                            onClick={() => openBet(seat, "lose")}
                          >
                            <ThumbsDown className="size-3" /> Lose
                          </Button>
                          {isCurrent ? (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 px-2 text-[11px]"
                              disabled={disabled}
                              onClick={skipCurrentTurn}
                            >
                              <SkipForward className="size-3" /> Skip
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 px-2 text-[11px]"
                              disabled={disabled}
                              onClick={() => setTurn(seat)}
                            >
                              Set turn
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 px-2 text-[11px]"
                            disabled={disabled}
                            onClick={() => toggleParticipation(seat)}
                          >
                            <Ban className="size-3" /> {seat.wantsNextPot ? "Sit out" : "Rejoin"}
                          </Button>
                        </>
                      ) : (
                        <span className="text-[10px] text-muted-foreground">
                          {isCurrent ? "Their turn" : "Waiting for their turn"}
                        </span>
                      )}
                    </div>
                  ) : (
                    <div className="mt-2 flex flex-wrap items-center gap-2 pl-6">
                      <span className="text-[10px] text-muted-foreground">
                        {seat.wantsNextPot
                          ? "Joins the next pot."
                          : "Sitting out until they rejoin."}
                      </span>
                      {isOwner || isViewer ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-[11px]"
                          disabled={disabled}
                          onClick={() => toggleParticipation(seat)}
                        >
                          {seat.wantsNextPot ? (
                            <>
                              <Ban className="size-3" /> Sit out
                            </>
                          ) : (
                            <>
                              <UserCheck className="size-3" /> Rejoin
                            </>
                          )}
                        </Button>
                      ) : null}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {isOwner ? (
            <div className="mt-3 flex flex-wrap gap-2 border-t border-border/60 pt-3">
              <Button
                variant="ghost"
                size="sm"
                disabled={disabled || !currentSeat}
                onClick={skipCurrentTurn}
              >
                <SkipForward className="size-3.5" /> Skip current
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={disabled || !activePot}
                onClick={() =>
                  run(
                    () => undoLastInBetweenTurnAction(sessionId),
                    "Last turn undone",
                  )
                }
              >
                <Undo2 className="size-3.5" /> Undo last
              </Button>
            </div>
          ) : null}
        </section>
      </div>

      <Dialog open={Boolean(bet)} onOpenChange={(open) => (!open ? setBet(null) : null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {bet?.outcome === "win" ? "Record a win" : "Record a loss"}
            </DialogTitle>
            <DialogDescription>
              {bet
                ? `${bet.seat.displayName} ${bet.outcome === "win" ? "takes from" : "pays into"} the pot. Pot: ${formatCents(potCents, currencySymbol)}.`
                : null}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="bet-amount">Bet amount</Label>
              <Input
                id="bet-amount"
                inputMode="decimal"
                value={betAmount}
                onChange={(event) => setBetAmount(event.target.value)}
                placeholder="0"
                autoFocus
              />
              <div className="flex flex-wrap gap-1.5 pt-1">
                {quickAmounts.map((amount) => (
                  <Button
                    key={amount}
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 px-2 text-[11px]"
                    onClick={() => setBetAmount(amountToInput(amount))}
                  >
                    {amount === potCents ? "POT" : formatCents(amount, currencySymbol)}
                  </Button>
                ))}
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Maximum is the current pot. An all-in win empties the pot and automatically collects the
              next one.
            </p>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setBet(null)} disabled={pending}>
              Cancel
            </Button>
            <Button onClick={submitBet} disabled={pending || !betAmount}>
              {pending ? <Loader2 className="size-4 animate-spin" /> : <Trophy className="size-4" />}
              Record {bet?.outcome}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={collectOpen} onOpenChange={setCollectOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Collect a new pot</DialogTitle>
            <DialogDescription>
              Each player joining the pot pays the refill. Players sitting out are skipped.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="rounded-xl border border-primary/20 bg-primary/[0.04] p-4">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                New pot total
              </p>
              <p className="numeral mt-1 text-2xl font-bold">
                {formatCents(refillCents * eligibleSeats.length, currencySymbol)}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {eligibleSeats.length} players × {formatCents(refillCents, currencySymbol)}
              </p>
            </div>
            {eligibleSeats.length === 0 ? (
              <p className="text-[12px] text-danger">
                Nobody wants to join the next pot. Ask players to rejoin first.
              </p>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setCollectOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button
              onClick={collectPot}
              disabled={disabled || eligibleSeats.length === 0}
            >
              {pending ? <Loader2 className="size-4 animate-spin" /> : <RotateCcw className="size-4" />}
              Collect pot
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={shareOpen} onOpenChange={setShareOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Share the pot equally</DialogTitle>
            <DialogDescription>
              The remaining {formatCents(potCents, currencySymbol)} is credited to the players
              currently in the pot. The pot becomes empty.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {shareRecipients.map((seat) => {
              const share = sharePlan.find(
                (item) => item.sessionParticipantId === seat.sessionParticipantId,
              );
              return (
                <div
                  key={seat.sessionParticipantId}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border/70 px-3 py-2"
                >
                  <span className="truncate text-xs font-semibold">{seat.displayName}</span>
                  <span className="numeral text-xs font-bold">
                    {formatCents(share?.amountCents ?? 0, currencySymbol)}
                  </span>
                </div>
              );
            })}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setShareOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button onClick={sharePot} disabled={disabled || shareRecipients.length === 0}>
              {pending ? <Loader2 className="size-4 animate-spin" /> : <Share2 className="size-4" />}
              Share pot
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={endOpen} onOpenChange={setEndOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>End the game?</DialogTitle>
            <DialogDescription>
              The app will finalize every player&apos;s balance and generate the optimized settlement
              plan.
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-xl border border-border/70 bg-white/[0.02] p-3 text-[12px] leading-relaxed text-muted-foreground">
            {activePot && potCents > 0
              ? "The current pot has no bets and will be refunded to contributors before settlement."
              : "The pot is already empty. Every player's net result will be settled."}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setEndOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button onClick={endGame} disabled={disabled || !canEnd}>
              {pending ? <Loader2 className="size-4 animate-spin" /> : <Square className="size-4" />}
              End and settle
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={adjustOpen} onOpenChange={setAdjustOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Adjust the pot</DialogTitle>
            <DialogDescription>
              Every adjustment is attributed to a player so the final balances stay zero-sum.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Player</Label>
              <Select value={adjustSeatId} onValueChange={setAdjustSeatId}>
                <SelectTrigger>
                  <SelectValue placeholder="Choose a player" />
                </SelectTrigger>
                <SelectContent>
                  {orderedSeats.map((seat) => (
                    <SelectItem key={seat.sessionParticipantId} value={seat.sessionParticipantId}>
                      {seat.displayName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant={adjustDirection === "in" ? "secondary" : "outline"}
                onClick={() => setAdjustDirection("in")}
              >
                <Plus className="size-4" /> Add to pot
              </Button>
              <Button
                type="button"
                variant={adjustDirection === "out" ? "secondary" : "outline"}
                onClick={() => setAdjustDirection("out")}
              >
                <Minus className="size-4" /> Remove
              </Button>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="adjust-amount">Amount</Label>
              <Input
                id="adjust-amount"
                inputMode="decimal"
                value={adjustAmount}
                onChange={(event) => setAdjustAmount(event.target.value)}
                placeholder="0"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="adjust-note">Note (optional)</Label>
              <Input
                id="adjust-note"
                value={adjustNote}
                onChange={(event) => setAdjustNote(event.target.value)}
                placeholder="Correction"
                maxLength={200}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setAdjustOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button onClick={adjustPot} disabled={disabled || !adjustAmount}>
              {pending ? <Loader2 className="size-4 animate-spin" /> : <Wallet className="size-4" />}
              Save adjustment
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {tableMode ? (
        <div className="fixed inset-0 z-40 overflow-y-auto bg-background">
          <div className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col px-5 py-5">
            <div className="flex items-center justify-between">
              <Badge variant="live" className="gap-1.5">
                <span className="live-dot size-1.5 rounded-full bg-primary" /> In-Between table
              </Badge>
              <Button variant="ghost" size="sm" onClick={() => setTableMode(false)}>
                <X className="size-4" /> Close
              </Button>
            </div>

            <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-muted-foreground">
                The pot
              </p>
              <p className="numeral mt-2 text-6xl font-bold tracking-tight sm:text-8xl">
                {formatCents(potCents, currencySymbol)}
              </p>
              <p className="mt-2 text-xs text-muted-foreground">
                {activePot
                  ? `Pot #${activePot.potNumber} · ${activePot.contributorCount} contributors`
                  : "No active pot"}
              </p>

              {currentSeat ? (
                <div className="mt-8 flex items-center gap-3 rounded-2xl border border-primary/25 bg-primary/[0.06] px-5 py-3">
                  <PlayerAvatar
                    name={currentSeat.displayName}
                    src={currentSeat.avatarUrl}
                    size="lg"
                    ring
                  />
                  <div className="text-left">
                    <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-primary">
                      Current turn
                    </p>
                    <p className="text-lg font-bold">{currentSeat.displayName}</p>
                    <p className="numeral text-xs text-muted-foreground">
                      {formatSignedCents(currentSeat.netCents, currencySymbol)} net
                    </p>
                  </div>
                </div>
              ) : null}

              {lastTurn ? (
                <p className="mt-4 text-[11px] text-muted-foreground">
                  Last action: {lastTurn.displayName} ·{" "}
                  {lastTurn.action === "skip"
                    ? "skipped"
                    : `${lastTurn.action} ${formatCents(lastTurn.betCents ?? 0, currencySymbol)}`}
                </p>
              ) : null}

              {isOwner && currentSeat ? (
                <div className="mt-8 grid w-full max-w-md grid-cols-3 gap-2">
                  <Button size="lg" disabled={disabled || potCents <= 0} onClick={() => openBet(currentSeat, "win")}>
                    <ThumbsUp className="size-4" /> Win
                  </Button>
                  <Button
                    size="lg"
                    variant="secondary"
                    disabled={disabled || potCents <= 0}
                    onClick={() => openBet(currentSeat, "lose")}
                  >
                    <ThumbsDown className="size-4" /> Lose
                  </Button>
                  <Button size="lg" variant="outline" disabled={disabled} onClick={skipCurrentTurn}>
                    <SkipForward className="size-4" /> Skip
                  </Button>
                </div>
              ) : null}

              {isOwner ? (
                <div className="mt-3 flex flex-wrap justify-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={disabled || !canCollect}
                    onClick={() => setCollectOpen(true)}
                  >
                    <RotateCcw className="size-3.5" /> New pot
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={disabled || !canShare}
                    onClick={() => setShareOpen(true)}
                  >
                    <Share2 className="size-3.5" /> Share
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={disabled || !canEnd}
                    onClick={() => setEndOpen(true)}
                  >
                    <Square className="size-3.5" /> End
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={disabled || !activePot}
                    onClick={() => setAdjustOpen(true)}
                  >
                    <Wallet className="size-3.5" /> Adjust
                  </Button>
                </div>
              ) : null}
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              {orderedSeats.map((seat) => (
                <div
                  key={seat.sessionParticipantId}
                  className={cn(
                    "flex items-center gap-2 rounded-xl border px-3 py-2",
                    seat.sessionParticipantId === currentTurnParticipantId
                      ? "border-primary/40 bg-primary/[0.06]"
                      : "border-border/70",
                  )}
                >
                  <PlayerAvatar name={seat.displayName} src={seat.avatarUrl} size="sm" />
                  <span className="min-w-0 flex-1 truncate text-xs font-semibold">
                    {seat.displayName}
                  </span>
                  <span
                    className={cn(
                      "numeral text-[11px] font-bold",
                      seat.netCents > 0
                        ? "text-success"
                        : seat.netCents < 0
                          ? "text-danger"
                          : "text-muted-foreground",
                    )}
                  >
                    {formatSignedCents(seat.netCents, currencySymbol)}
                  </span>
                  {!seat.isInCurrentPot ? (
                    <span className="text-[9px] uppercase text-muted-foreground">out</span>
                  ) : null}
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
