"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  Ban,
  Coins,
  GripVertical,
  Loader2,
  Maximize2,
  Minus,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Share2,
  SkipForward,
  Square,
  ThumbsDown,
  ThumbsUp,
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type {
  InBetweenPotView,
  InBetweenSeatView,
  InBetweenTurnView,
} from "@/lib/data/in-between";
import {
  addBetCents,
  potFractionCents,
  quickBetPresetsCents,
  splitPotEquallyCents,
} from "@/lib/finance/in-between";
import { formatCents, formatSignedCents, parseAmountToCents } from "@/lib/finance/money";
import { cn } from "@/lib/utils";

type BetOutcome = "win" | "lose";

function amountToInput(cents: number): string {
  return (cents / 100).toString();
}

function idempotencyKey(): string {
  return globalThis.crypto.randomUUID();
}

function nextActiveTurnId(
  seats: InBetweenSeatView[],
  currentParticipantId: string | null,
): string | null {
  if (!currentParticipantId) return null;
  const active = seats
    .filter((seat) => seat.isInCurrentPot)
    .sort((a, b) => a.turnOrder - b.turnOrder);
  const index = active.findIndex(
    (seat) => seat.sessionParticipantId === currentParticipantId,
  );
  if (index < 0) return active[0]?.sessionParticipantId ?? null;
  return active[(index + 1) % active.length]?.sessionParticipantId ?? null;
}

function moveItem<T>(items: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) {
    return items;
  }
  const next = [...items];
  const [item] = next.splice(from, 1);
  if (item === undefined) return items;
  next.splice(to, 0, item);
  return next;
}

function BetComposer({
  potCents,
  currencySymbol,
  betInput,
  onBetInputChange,
  onAddPreset,
  onSetFraction,
  onAllIn,
  onClear,
  onWin,
  onLose,
  disabled,
  pending,
  large = false,
}: {
  potCents: number;
  currencySymbol: string;
  betInput: string;
  onBetInputChange: (value: string) => void;
  onAddPreset: (amountCents: number) => void;
  onSetFraction: (denominator: 2 | 4) => void;
  onAllIn: () => void;
  onClear: () => void;
  onWin: () => void;
  onLose: () => void;
  disabled: boolean;
  pending: boolean;
  large?: boolean;
}) {
  const presets = quickBetPresetsCents(currencySymbol);
  const trimmed = betInput.trim();
  const parsed = trimmed === "" ? null : parseAmountToCents(trimmed);
  const current = parsed ?? 0;
  const invalidInput = trimmed !== "" && parsed === null;
  const overPot = parsed !== null && parsed > potCents;
  const canSubmit = !disabled && parsed !== null && parsed > 0 && parsed <= potCents;
  const halfPot = potFractionCents(potCents, 2);
  const quarterPot = potFractionCents(potCents, 4);

  return (
    <div className={cn("space-y-3", large && "w-full max-w-lg")}>
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
            Bet amount
          </span>
          <span className="text-[10px] text-muted-foreground">
            Max {formatCents(potCents, currencySymbol)}
          </span>
        </div>
        <Input
          inputMode="decimal"
          value={betInput}
          onChange={(event) => onBetInputChange(event.target.value)}
          placeholder="0"
          className={cn("numeral text-lg font-bold", large && "h-14 text-2xl")}
          disabled={disabled}
        />
        {invalidInput || overPot ? (
          <p className="text-[11px] font-semibold text-danger">
            {overPot ? "Bet cannot exceed the pot." : "Enter a valid amount."}
          </p>
        ) : null}
      </div>

      <div>
        <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
          Pot
        </p>
        <div className="grid grid-cols-3 gap-1.5">
          <Button
            type="button"
            size={large ? "lg" : "sm"}
            variant="secondary"
            disabled={disabled || potCents <= 0}
            onClick={onAllIn}
          >
            ALL IN
          </Button>
          <Button
            type="button"
            size={large ? "lg" : "sm"}
            variant="outline"
            disabled={disabled || halfPot <= 0}
            onClick={() => onSetFraction(2)}
          >
            1/2
          </Button>
          <Button
            type="button"
            size={large ? "lg" : "sm"}
            variant="outline"
            disabled={disabled || quarterPot <= 0}
            onClick={() => onSetFraction(4)}
          >
            1/4
          </Button>
        </div>
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
            Add chips
          </p>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-6 px-2 text-[10px]"
            disabled={disabled || trimmed === ""}
            onClick={onClear}
          >
            <RotateCcw className="size-3" /> Clear
          </Button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {presets.map((preset) => {
            const chipDisabled =
              disabled || potCents <= 0 || addBetCents(current, preset, potCents) === null;
            return (
              <Button
                key={preset}
                type="button"
                size={large ? "default" : "sm"}
                variant="outline"
                className={cn(!large && "h-8 px-2.5 text-[11px]")}
                disabled={chipDisabled}
                onClick={() => onAddPreset(preset)}
              >
                {formatCents(preset, currencySymbol)}
              </Button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Button
          type="button"
          size={large ? "lg" : "default"}
          disabled={!canSubmit}
          onClick={onWin}
        >
          {pending ? <Loader2 className="size-4 animate-spin" /> : <ThumbsUp className="size-4" />}
          Win
        </Button>
        <Button
          type="button"
          size={large ? "lg" : "default"}
          variant="secondary"
          disabled={!canSubmit}
          onClick={onLose}
        >
          <ThumbsDown className="size-4" /> Lose
        </Button>
      </div>
    </div>
  );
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
  const [optimisticTurnId, setOptimisticTurnId] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOrder, setDragOrder] = useState<string[] | null>(null);
  const longPressTimer = useRef<number | null>(null);
  const rowRefs = useRef(new Map<string, HTMLDivElement>());
  const dragRowRects = useRef(new Map<string, { top: number; height: number }>());

  const [betInput, setBetInput] = useState("");
  const [collectOpen, setCollectOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [endOpen, setEndOpen] = useState(false);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [adjustSeatId, setAdjustSeatId] = useState(viewerSeatId ?? seats[0]?.sessionParticipantId ?? "");
  const [adjustDirection, setAdjustDirection] = useState<"in" | "out">("in");
  const [adjustAmount, setAdjustAmount] = useState("");
  const [adjustNote, setAdjustNote] = useState("");

  const serverOrderedSeats = useMemo(
    () => [...seats].sort((a, b) => a.turnOrder - b.turnOrder),
    [seats],
  );
  const orderedSeats = useMemo(() => {
    if (!dragOrder) return serverOrderedSeats;
    const byId = new Map(serverOrderedSeats.map((seat) => [seat.sessionParticipantId, seat]));
    return dragOrder
      .map((id) => byId.get(id))
      .filter((seat): seat is InBetweenSeatView => Boolean(seat));
  }, [serverOrderedSeats, dragOrder]);
  const currentSeats = useMemo(
    () => orderedSeats.filter((seat) => seat.isInCurrentPot),
    [orderedSeats],
  );
  const effectiveTurnParticipantId = optimisticTurnId ?? currentTurnParticipantId;
  const currentSeat = currentSeats.find(
    (seat) => seat.sessionParticipantId === effectiveTurnParticipantId,
  ) ?? null;
  const viewerSeat = seats.find((seat) => seat.sessionParticipantId === viewerSeatId) ?? null;
  const canSkipCurrent =
    Boolean(currentSeat) &&
    (isOwner || viewerSeat?.sessionParticipantId === currentSeat?.sessionParticipantId);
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

  useEffect(() => {
    setOptimisticTurnId(null);
  }, [currentTurnParticipantId]);

  useEffect(() => {
    setBetInput("");
  }, [effectiveTurnParticipantId, activePot?.id]);

  useEffect(() => {
    return () => {
      if (longPressTimer.current !== null) {
        window.clearTimeout(longPressTimer.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!dragOrder || dragId) return;
    const serverIds = serverOrderedSeats.map((seat) => seat.sessionParticipantId);
    if (serverIds.join(",") === dragOrder.join(",")) {
      setDragOrder(null);
    }
  }, [serverOrderedSeats, dragOrder, dragId]);

  async function run(
    action: () => Promise<{ ok: boolean; error?: string }>,
    success: string,
  ): Promise<boolean> {
    if (!canMutate) {
      toast.error("Reconnect before changing money");
      return false;
    }
    setPending(true);
    try {
      const result = await action();
      if (!result.ok) {
        toast.error(result.error ?? "Something went wrong");
        return false;
      }
      if (success) toast.success(success);
      router.refresh();
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Something went wrong");
      return false;
    } finally {
      setPending(false);
    }
  }

  function addPreset(amountCents: number) {
    const current = parseAmountToCents(betInput) ?? 0;
    const next = addBetCents(current, amountCents, potCents);
    if (next === null) {
      toast.error("Bet cannot exceed the pot");
      return;
    }
    setBetInput(amountToInput(next));
  }

  function setPotFraction(denominator: 2 | 4) {
    const amount = potFractionCents(potCents, denominator);
    if (amount <= 0) return;
    setBetInput(amountToInput(amount));
  }

  function setAllIn() {
    if (potCents <= 0) return;
    setBetInput(amountToInput(potCents));
  }

  async function recordBet(outcome: BetOutcome) {
    if (!currentSeat) return;
    const amount = betInput.trim() === "" ? null : parseAmountToCents(betInput);
    if (amount === null || amount <= 0) {
      toast.error("Enter a valid bet amount");
      return;
    }
    if (amount > potCents) {
      toast.error("Bet cannot exceed the pot");
      return;
    }

    const ok = await run(
      () =>
        recordInBetweenBetAction({
          sessionId,
          participantId: currentSeat.sessionParticipantId,
          amount: betInput,
          outcome,
          idempotencyKey: idempotencyKey(),
        }),
      outcome === "win" ? "Win recorded" : "Loss recorded",
    );
    if (ok) setBetInput("");
  }

  function beginDrag(
    seat: InBetweenSeatView,
    pointerId: number,
    element: HTMLButtonElement,
  ) {
    try {
      element.setPointerCapture(pointerId);
    } catch {
      // Pointer capture can fail if the browser already cancelled the pointer.
    }
    dragRowRects.current = new Map(
      serverOrderedSeats.flatMap((item) => {
        const row = rowRefs.current.get(item.sessionParticipantId);
        if (!row) return [];
        const rect = row.getBoundingClientRect();
        return [[item.sessionParticipantId, { top: rect.top, height: rect.height }] as const];
      }),
    );
    setDragId(seat.sessionParticipantId);
    setDragOrder(serverOrderedSeats.map((item) => item.sessionParticipantId));
  }

  function handleDragPointerDown(
    event: ReactPointerEvent<HTMLButtonElement>,
    seat: InBetweenSeatView,
  ) {
    if (!isOwner || disabled) return;
    const element = event.currentTarget;
    const pointerId = event.pointerId;

    if (event.pointerType === "mouse") {
      event.preventDefault();
      beginDrag(seat, pointerId, element);
      return;
    }

    if (longPressTimer.current !== null) {
      window.clearTimeout(longPressTimer.current);
    }
    longPressTimer.current = window.setTimeout(() => {
      longPressTimer.current = null;
      beginDrag(seat, pointerId, element);
    }, 320);
  }

  function handleDragPointerMove(event: ReactPointerEvent<HTMLButtonElement>) {
    if (!dragId) return;
    event.preventDefault();
    const order = dragOrder ?? serverOrderedSeats.map((item) => item.sessionParticipantId);
    if (order.length === 0) return;

    let target = order.length - 1;
    for (let index = 0; index < order.length; index += 1) {
      const stored = dragRowRects.current.get(order[index]!);
      const element = rowRefs.current.get(order[index]!);
      const rect = stored ?? element?.getBoundingClientRect();
      if (!rect) continue;
      if (event.clientY < rect.top + rect.height / 2) {
        target = index;
        break;
      }
    }

    const from = order.indexOf(dragId);
    if (from < 0 || from === target) return;
    setDragOrder(moveItem(order, from, target));
  }

  async function handleDragPointerUp(event: ReactPointerEvent<HTMLButtonElement>) {
    if (longPressTimer.current !== null) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
    if (!dragId) return;

    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Ignore release failures after a cancelled pointer.
    }

    const finalOrder = dragOrder;
    setDragId(null);
    dragRowRects.current.clear();
    if (!finalOrder) return;

    const serverIds = serverOrderedSeats.map((seat) => seat.sessionParticipantId);
    if (finalOrder.join(",") === serverIds.join(",")) {
      setDragOrder(null);
      return;
    }

    const ok = await run(
      () => reorderInBetweenSeatsAction({ sessionId, participantIds: finalOrder }),
      "Turn order updated",
    );
    if (!ok) setDragOrder(null);
  }

  function handleDragPointerCancel() {
    if (longPressTimer.current !== null) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
    setDragId(null);
    setDragOrder(null);
    dragRowRects.current.clear();
  }

  async function skipCurrentTurn() {
    const previousOptimisticTurnId = optimisticTurnId;
    setOptimisticTurnId(nextActiveTurnId(orderedSeats, effectiveTurnParticipantId));
    const ok = await run(
      () =>
        skipInBetweenTurnAction({
          sessionId,
          idempotencyKey: idempotencyKey(),
        }),
      "",
    );
    if (!ok) setOptimisticTurnId(previousOptimisticTurnId);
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

  return (
    <>
      <div className="grid gap-4 lg:grid-cols-[1.35fr_1fr]">
        <div className={cn("space-y-4", !isOwner && "lg:h-full")}>
          <section
            className={cn(
              "overflow-hidden rounded-2xl border border-primary/25 bg-gradient-to-b from-primary/[0.08] to-card",
              !isOwner && "lg:flex lg:h-full lg:flex-col",
            )}
          >
          <div className={cn("p-5 sm:p-6", !isOwner && "lg:flex-1")}>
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
                {canSkipCurrent ? (
                  <Button
                    variant="outline"
                    size="sm"
                    className="ml-auto shrink-0"
                    disabled={disabled}
                    onClick={skipCurrentTurn}
                  >
                    <SkipForward className="size-3.5" /> Skip
                  </Button>
                ) : null}
              </div>
            ) : (
              <div className="mt-5 rounded-xl border border-dashed border-border px-3.5 py-3 text-xs text-muted-foreground">
                No player is currently in the pot. Collect a new pot or wait for players to rejoin.
              </div>
            )}

            {isOwner && currentSeat ? (
              <div className="mt-4 rounded-xl border border-border/70 bg-white/[0.015] p-3.5">
                <BetComposer
                  potCents={potCents}
                  currencySymbol={currencySymbol}
                  betInput={betInput}
                  onBetInputChange={setBetInput}
                  onAddPreset={addPreset}
                  onSetFraction={setPotFraction}
                  onAllIn={setAllIn}
                  onClear={() => setBetInput("")}
                  onWin={() => recordBet("win")}
                  onLose={() => recordBet("lose")}
                  disabled={disabled}
                  pending={pending}
                />
              </div>
            ) : null}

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

          {isOwner ? (
            <section className="rounded-2xl border border-border/80 bg-card p-4">
              <div className="mb-3">
                <h2 className="text-sm font-bold">Host controls</h2>
                <p className="text-[11px] text-muted-foreground">
                  Pot management and corrections.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  variant="secondary"
                  disabled={disabled || !canCollect}
                  onClick={() => setCollectOpen(true)}
                >
                  <RotateCcw className="size-4" /> New pot
                </Button>
                <Button
                  variant="secondary"
                  disabled={disabled || !canShare}
                  onClick={() => setShareOpen(true)}
                >
                  <Share2 className="size-4" /> Share
                </Button>
                <Button
                  variant="secondary"
                  disabled={disabled || !canEnd}
                  onClick={() => setEndOpen(true)}
                >
                  <Square className="size-4" /> End
                </Button>
                <Button
                  variant="secondary"
                  disabled={disabled || !activePot}
                  onClick={() => setAdjustOpen(true)}
                >
                  <Wallet className="size-4" /> Adjust
                </Button>
              </div>
              <div className="mt-2 flex flex-wrap gap-2 border-t border-border/60 pt-3">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={disabled || !activePot}
                  onClick={() => run(() => undoLastInBetweenTurnAction(sessionId), "Last turn undone")}
                >
                  <Undo2 className="size-3.5" /> Undo last
                </Button>
              </div>
            </section>
          ) : null}
        </div>

        <section className="rounded-2xl border border-border/80 bg-card p-4">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold">Turn order</h2>
              <p className="text-[11px] text-muted-foreground">
                Clockwise. Drag the handle or use the arrows to reorder.
              </p>
            </div>
            <Badge variant="secondary">{orderedSeats.length}</Badge>
          </div>

          <div className="space-y-2">
            {orderedSeats.map((seat, index) => {
              const isCurrent = seat.sessionParticipantId === effectiveTurnParticipantId;
              const isViewer = seat.sessionParticipantId === viewerSeatId;
              const isDragging = seat.sessionParticipantId === dragId;
              return (
                <div
                  key={seat.sessionParticipantId}
                  ref={(element) => {
                    if (element) {
                      rowRefs.current.set(seat.sessionParticipantId, element);
                    } else {
                      rowRefs.current.delete(seat.sessionParticipantId);
                    }
                  }}
                  className={cn(
                    "rounded-xl border px-2.5 py-2.5 transition-colors",
                    isDragging
                      ? "border-primary/60 bg-primary/[0.09] shadow-lg"
                      : isCurrent
                        ? "border-primary/40 bg-primary/[0.06]"
                        : "border-border/70 bg-white/[0.015]",
                  )}
                >
                  <div className="flex items-center gap-2">
                    {isOwner ? (
                      <button
                        type="button"
                        aria-label={`Drag ${seat.displayName} to reorder`}
                        title="Drag to reorder"
                        disabled={disabled}
                        className="touch-none shrink-0 cursor-grab rounded p-1 text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-40"
                        onPointerDown={(event) => handleDragPointerDown(event, seat)}
                        onPointerMove={handleDragPointerMove}
                        onPointerUp={handleDragPointerUp}
                        onPointerCancel={handleDragPointerCancel}
                        onContextMenu={(event) => event.preventDefault()}
                      >
                        <GripVertical className="size-4" />
                      </button>
                    ) : null}
                    <span className="numeral w-4 shrink-0 text-center text-[10px] font-bold text-muted-foreground">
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
                        <span className="truncate">{seat.displayName}</span>
                        {isViewer ? (
                          <span className="shrink-0 text-[9px] uppercase text-primary">you</span>
                        ) : null}
                        {isOwner ? (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <button
                                type="button"
                                aria-label={`Edit ${seat.displayName}`}
                                className="grid size-5 shrink-0 place-items-center rounded text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground"
                              >
                                <Pencil className="size-3" />
                              </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="start">
                              <DropdownMenuItem
                                disabled={disabled || isCurrent || !seat.isInCurrentPot}
                                onClick={() => setTurn(seat)}
                              >
                                <Play className="size-3.5" /> Set as current turn
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                disabled={disabled}
                                onClick={() => toggleParticipation(seat)}
                              >
                                {seat.wantsNextPot ? (
                                  <>
                                    <Ban className="size-3.5" /> Sit out next pot
                                  </>
                                ) : (
                                  <>
                                    <UserCheck className="size-3.5" /> Rejoin next pot
                                  </>
                                )}
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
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
                        "numeral shrink-0 text-[11px] font-bold",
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
                      <span className="flex shrink-0 flex-col items-center justify-center">
                        <button
                          type="button"
                          className="rounded p-0.5 text-muted-foreground hover:text-foreground disabled:opacity-30"
                          disabled={disabled || index === 0}
                          onClick={() => moveSeat(index, -1)}
                          aria-label={`Move ${seat.displayName} up`}
                        >
                          <ArrowUp className="size-3" />
                        </button>
                        <button
                          type="button"
                          className="rounded p-0.5 text-muted-foreground hover:text-foreground disabled:opacity-30"
                          disabled={disabled || index === orderedSeats.length - 1}
                          onClick={() => moveSeat(index, 1)}
                          aria-label={`Move ${seat.displayName} down`}
                        >
                          <ArrowDown className="size-3" />
                        </button>
                      </span>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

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
                <div className="mt-8 w-full max-w-lg rounded-2xl border border-border/80 bg-card p-4 text-left">
                  <BetComposer
                    potCents={potCents}
                    currencySymbol={currencySymbol}
                    betInput={betInput}
                    onBetInputChange={setBetInput}
                    onAddPreset={addPreset}
                    onSetFraction={setPotFraction}
                    onAllIn={setAllIn}
                    onClear={() => setBetInput("")}
                    onWin={() => recordBet("win")}
                    onLose={() => recordBet("lose")}
                    disabled={disabled}
                    pending={pending}
                    large
                  />
                  <Button
                    type="button"
                    size="lg"
                    variant="outline"
                    className="mt-2 w-full"
                    disabled={disabled}
                    onClick={skipCurrentTurn}
                  >
                    <SkipForward className="size-4" /> Skip turn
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
                    seat.sessionParticipantId === effectiveTurnParticipantId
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
