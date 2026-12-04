"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Check,
  CloudOff,
  Loader2,
  Pencil,
  Spade,
  Target,
} from "lucide-react";
import { toast } from "sonner";

import { submitRoundBetAction, submitRoundResultAction } from "@/app/actions/session";
import { PlayerAvatar } from "@/components/player-avatar";
import { RoundEntryStatusBadge } from "@/components/room/round-status";
import { useRoomConnection } from "@/components/room/room-connection";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { RoundEntryView, RoundView } from "@/lib/data/rooms";
import {
  netForResultCents,
  resultLabel,
  validateBetCents,
  validateManualNetCents,
  type RoundResultType,
} from "@/lib/finance/blackjack";
import {
  formatCents,
  formatSignedCents,
  parseAmountToCents,
  parseSignedAmountToCents,
} from "@/lib/finance/money";
import { cn } from "@/lib/utils";

const RESULT_OPTIONS: { type: RoundResultType; label: string; hint: string }[] = [
  { type: "win", label: "Win", hint: "+1× bet" },
  { type: "lose", label: "Lose", hint: "−1× bet" },
  { type: "draw", label: "Draw", hint: "Push · $0" },
  { type: "blackjack", label: "Blackjack", hint: "+1.5× bet" },
];

function quickBetAmounts(minBetCents: number, maxBetCents: number): number[] {
  const values = [minBetCents, minBetCents * 2, minBetCents * 4, maxBetCents];
  return Array.from(new Set(values)).filter(
    (value) => value >= minBetCents && value <= maxBetCents && value > 0,
  );
}

export function PlayerRoundPanel({
  round,
  entry,
  currencySymbol,
}: {
  round: RoundView;
  entry: RoundEntryView;
  currencySymbol: string;
}) {
  const router = useRouter();
  const { state: connectionState, canMutate, reconnect } = useRoomConnection();
  const [betAmount, setBetAmount] = useState(
    entry.betCents ? String(entry.betCents / 100) : "",
  );
  const [editingBet, setEditingBet] = useState(entry.betCents === null);
  const [selectedResult, setSelectedResult] = useState<RoundResultType | null>(null);
  const [manualAmount, setManualAmount] = useState("");
  const [editingResult, setEditingResult] = useState(false);
  const [pending, setPending] = useState<"bet" | "result" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const betCents = parseAmountToCents(betAmount);
  const betError = validateBetCents(betCents, round.minBetCents, round.maxBetCents);
  const manualCents = selectedResult === "manual" ? parseSignedAmountToCents(manualAmount) : null;
  const manualError =
    selectedResult === "manual" && entry.betCents
      ? validateManualNetCents(manualCents, entry.betCents, round.maxBetCents)
      : null;

  let previewNet: number | null = null;
  if (selectedResult && entry.betCents) {
    if (selectedResult === "manual") {
      previewNet = manualError ? null : manualCents;
    } else {
      previewNet = netForResultCents(selectedResult, entry.betCents);
    }
  }

  async function confirmBet() {
    if (betError || !betCents) {
      setError(betError ?? "Enter a valid bet");
      return;
    }
    if (!canMutate) {
      setError("You're offline or reconnecting. Reconnect before confirming your bet.");
      return;
    }

    setPending("bet");
    setError(null);
    const result = await submitRoundBetAction({
      entryId: entry.id,
      amount: betAmount,
      expectedRevision: entry.revision,
    });
    setPending(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    toast.success(`Bet confirmed: ${formatCents(betCents, currencySymbol)}`);
    setEditingBet(false);
    router.refresh();
  }

  async function confirmResult() {
    if (!selectedResult) {
      setError("Choose a result");
      return;
    }
    if (!entry.betCents) {
      setError("Confirm your bet before submitting a result");
      return;
    }
    if (selectedResult === "manual") {
      const manualError = validateManualNetCents(
        manualCents,
        entry.betCents,
        round.maxBetCents,
      );
      if (manualError) {
        setError(manualError);
        return;
      }
    }
    if (!canMutate) {
      setError("You're offline or reconnecting. Reconnect before submitting a result.");
      return;
    }

    setPending("result");
    setError(null);
    const result = await submitRoundResultAction({
      entryId: entry.id,
      resultType: selectedResult,
      manualAmount: selectedResult === "manual" ? manualAmount : undefined,
      expectedRevision: entry.revision,
    });
    setPending(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    toast.success("Result submitted — waiting for the dealer to verify");
    setEditingResult(false);
    setSelectedResult(null);
    router.refresh();
  }

  function beginResultChange() {
    setEditingResult(true);
    setSelectedResult(entry.resultType);
    setManualAmount(
      entry.manualNetCents !== null ? String(entry.manualNetCents / 100) : "",
    );
    setError(null);
  }

  const isVerified = entry.status === "verified" || entry.status === "corrected";
  const canEditBet = entry.status === "awaiting_bet" || entry.status === "bet_placed";
  const canSubmitResult = entry.status === "bet_placed" || entry.status === "submitted";
  const hasCarriedBets = round.entries.some((roundEntry) => roundEntry.betCarriedForward);

  return (
    <section className="overflow-hidden rounded-2xl border border-border/80 bg-card">
      <header className="flex items-center gap-3 border-b border-border/60 px-4 py-3.5 sm:px-5">
        <PlayerAvatar name={entry.displayName} src={entry.avatarUrl} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
            Your round {round.roundNumber}
          </p>
          <p className="truncate text-sm font-bold">{entry.displayName}</p>
        </div>
        <RoundEntryStatusBadge status={entry.status} />
      </header>

      <div className="space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-white/[0.02] px-3.5 py-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
              Table limits
            </p>
            <p className="numeral mt-0.5 text-sm font-bold">
              {formatCents(round.minBetCents, currencySymbol)} –{" "}
              {formatCents(round.maxBetCents, currencySymbol)}
            </p>
          </div>
          <Badge variant={round.bettingLockedAt ? "secondary" : "outline"}>
            {round.bettingLockedAt
              ? "Limits locked"
              : hasCarriedBets
                ? "Carried bets"
                : "Betting open"}
          </Badge>
        </div>

        {entry.betCents !== null && !editingBet ? (
          <div className="rounded-2xl border border-primary/20 bg-primary/[0.05] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                  Your bet
                </p>
                <p className="numeral mt-0.5 text-3xl font-extrabold tracking-tight">
                  {formatCents(entry.betCents, currencySymbol)}
                </p>
                {entry.betCarriedForward && entry.resultType === null ? (
                  <p className="mt-1 text-[10px] text-muted-foreground">
                    Carried over from last round. Edit it anytime before submitting your result.
                  </p>
                ) : null}
              </div>
              {canEditBet && entry.resultType === null ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setEditingBet(true);
                    setBetAmount(String(entry.betCents! / 100));
                    setError(null);
                  }}
                  disabled={!canMutate}
                >
                  <Pencil className="size-3.5" /> Edit bet
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}

        {canEditBet && editingBet ? (
          <div className="space-y-3 rounded-2xl border border-border/80 bg-[#0d0f13] p-4">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor={`bet-${entry.id}`}>Enter your bet</Label>
              <span className="text-[10px] text-muted-foreground">
                {formatCents(round.minBetCents, currencySymbol)} –{" "}
                {formatCents(round.maxBetCents, currencySymbol)}
              </span>
            </div>
            <div className="relative">
              <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-xl font-bold text-muted-foreground">
                {currencySymbol}
              </span>
              <Input
                id={`bet-${entry.id}`}
                inputMode="decimal"
                placeholder="0"
                value={betAmount}
                onChange={(event) => setBetAmount(event.target.value)}
                className="numeral h-14 pl-10 text-2xl font-bold"
                autoComplete="off"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {quickBetAmounts(round.minBetCents, round.maxBetCents).map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setBetAmount(String(value / 100))}
                  className="rounded-lg border border-border px-2.5 py-1 text-[11px] font-semibold text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
                >
                  {formatCents(value, currencySymbol)}
                </button>
              ))}
            </div>
            {betError && betAmount ? (
              <p className="text-[11px] text-danger">{betError}</p>
            ) : null}
            <div className="flex gap-2">
              <Button
                className="flex-1"
                onClick={confirmBet}
                disabled={pending === "bet" || !betCents || Boolean(betError) || !canMutate}
              >
                {pending === "bet" ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : canMutate ? (
                  <Check className="size-4" />
                ) : (
                  <CloudOff className="size-4" />
                )}
                {entry.betCents === null ? "Confirm bet" : "Save bet"}
              </Button>
              {entry.betCents !== null ? (
                <Button
                  variant="ghost"
                  onClick={() => {
                    setEditingBet(false);
                    setBetAmount(String(entry.betCents! / 100));
                    setError(null);
                  }}
                >
                  Cancel
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}

        {entry.resultType !== null && !editingResult ? (
          <div
            className={cn(
              "rounded-2xl border p-4",
              isVerified
                ? "border-success/25 bg-success/[0.05]"
                : "border-gold/25 bg-gold/[0.05]",
            )}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                  Your submitted result
                </p>
                <p className="mt-1 flex items-center gap-2 text-lg font-bold">
                  {resultLabel(entry.resultType)}
                  <span
                    className={cn(
                      "numeral text-base",
                      (entry.netCents ?? 0) > 0
                        ? "text-success"
                        : (entry.netCents ?? 0) < 0
                          ? "text-danger"
                          : "text-muted-foreground",
                    )}
                  >
                    {formatSignedCents(entry.netCents ?? 0, currencySymbol)}
                  </span>
                </p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {isVerified
                    ? entry.status === "corrected"
                      ? `Corrected by the dealer${entry.verifiedByName ? ` (${entry.verifiedByName})` : ""}.`
                      : `Verified by the dealer${entry.verifiedByName ? ` (${entry.verifiedByName})` : ""}.`
                    : "Waiting for the dealer to verify. You can still change it."}
                </p>
              </div>
              {entry.status === "submitted" ? (
                <Button variant="outline" size="sm" onClick={beginResultChange} disabled={!canMutate}>
                  <Pencil className="size-3.5" /> Change result
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}

        {canSubmitResult && (!entry.resultType || editingResult) ? (
          <div className="space-y-3">
            <div>
              <p className="text-[13px] font-bold">How did you do?</p>
              <p className="text-[11px] text-muted-foreground">
                Submit your result. The dealer verifies it before anything reaches the ledger.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {RESULT_OPTIONS.map((option) => {
                const selected = selectedResult === option.type;
                const net = entry.betCents
                  ? netForResultCents(option.type, entry.betCents)
                  : 0;
                return (
                  <button
                    key={option.type}
                    type="button"
                    onClick={() => {
                      setSelectedResult(option.type);
                      setError(null);
                    }}
                    className={cn(
                      "rounded-xl border px-3 py-3 text-left transition-colors",
                      selected
                        ? "border-primary/60 bg-primary/10"
                        : "border-border/70 bg-white/[0.02] hover:border-white/20",
                    )}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold">{option.label}</span>
                      {option.type === "blackjack" ? (
                        <Spade className="size-3.5 text-primary" />
                      ) : null}
                    </span>
                    <span
                      className={cn(
                        "numeral mt-1 block text-xs font-semibold",
                        net > 0 ? "text-success" : net < 0 ? "text-danger" : "text-muted-foreground",
                      )}
                    >
                      {formatSignedCents(net, currencySymbol)}
                    </span>
                    <span className="mt-0.5 block text-[10px] text-muted-foreground">
                      {option.hint}
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => {
                setSelectedResult("manual");
                setError(null);
              }}
              className={cn(
                "flex w-full items-center justify-between gap-2 rounded-xl border px-3.5 py-3 text-left transition-colors",
                selectedResult === "manual"
                  ? "border-primary/60 bg-primary/10"
                  : "border-border/70 bg-white/[0.02] hover:border-white/20",
              )}
            >
              <span className="flex items-center gap-2">
                <Target className="size-4 text-muted-foreground" />
                <span className="text-sm font-bold">Manual amount</span>
              </span>
              <span className="text-[10px] text-muted-foreground">House rule</span>
            </button>

            {selectedResult === "manual" ? (
              <div className="space-y-1.5 rounded-xl border border-border/80 bg-[#0d0f13] p-3.5">
                <Label htmlFor={`manual-${entry.id}`}>Net profit or loss</Label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-lg font-bold text-muted-foreground">
                    {currencySymbol}
                  </span>
                  <Input
                    id={`manual-${entry.id}`}
                    inputMode="text"
                    placeholder="35 or -10"
                    value={manualAmount}
                    onChange={(event) => setManualAmount(event.target.value)}
                    className="numeral h-12 pl-10 text-xl font-bold"
                    autoComplete="off"
                  />
                </div>
                <p className="text-[10px] text-muted-foreground">
                  Use a minus sign for a loss. This becomes the final net result for the hand.
                </p>
                {manualError && manualAmount ? (
                  <p className="text-[11px] text-danger">{manualError}</p>
                ) : null}
              </div>
            ) : null}

            {selectedResult ? (
              <div className="rounded-xl border border-primary/25 bg-primary/[0.05] px-3.5 py-3">
                <div className="flex items-center justify-between gap-3 text-xs">
                  <span className="text-muted-foreground">Bet</span>
                  <span className="numeral font-bold">
                    {formatCents(entry.betCents ?? 0, currencySymbol)}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-3 text-xs">
                  <span className="text-muted-foreground">Result</span>
                  <span className="font-bold">{resultLabel(selectedResult)}</span>
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-3 text-xs">
                  <span className="text-muted-foreground">Net</span>
                  <span
                    className={cn(
                      "numeral font-bold",
                      (previewNet ?? 0) > 0
                        ? "text-success"
                        : (previewNet ?? 0) < 0
                          ? "text-danger"
                          : "text-muted-foreground",
                    )}
                  >
                    {previewNet === null
                      ? "—"
                      : formatSignedCents(previewNet, currencySymbol)}
                  </span>
                </div>
              </div>
            ) : null}

            <div className="flex gap-2">
              <Button
                className="flex-1"
                onClick={confirmResult}
                disabled={
                  pending === "result" ||
                  !selectedResult ||
                  previewNet === null ||
                  !canMutate
                }
              >
                {pending === "result" ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : canMutate ? (
                  <Check className="size-4" />
                ) : (
                  <CloudOff className="size-4" />
                )}
                {entry.resultType && editingResult ? "Save result" : "Submit result"}
              </Button>
              {editingResult ? (
                <Button
                  variant="ghost"
                  onClick={() => {
                    setEditingResult(false);
                    setSelectedResult(null);
                    setError(null);
                  }}
                >
                  Cancel
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}

        {entry.status === "awaiting_bet" ? (
          <p className="text-[11px] text-muted-foreground">
            Confirm your bet to unlock the result buttons.
          </p>
        ) : null}

        {entry.status === "voided" ? (
          <p className="rounded-xl border border-danger/20 bg-danger/[0.05] px-3.5 py-3 text-[11px] leading-relaxed text-danger">
            The dealer advanced this round without settling your entry. No ledger transaction was
            created for you.
          </p>
        ) : null}

        {!canMutate ? (
          <p className="flex items-start gap-2 rounded-xl border border-gold/25 bg-gold/[0.055] px-3 py-2.5 text-[11px] leading-relaxed text-gold">
            <CloudOff className="mt-0.5 size-3.5 shrink-0" />
            <span>
              {connectionState === "offline" ? "You're offline." : "The room is resyncing."}{" "}
              <button
                type="button"
                onClick={reconnect}
                className="font-semibold underline underline-offset-2"
              >
                Reconnect now
              </button>
            </span>
          </p>
        ) : null}

        {error ? (
          <p className="flex items-start gap-2 rounded-xl border border-danger/25 bg-danger/8 px-3 py-2.5 text-[13px] text-danger">
            <AlertCircle className="mt-0.5 size-4 shrink-0" /> {error}
          </p>
        ) : null}
      </div>
    </section>
  );
}
