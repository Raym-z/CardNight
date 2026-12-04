"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCheck,
  CloudOff,
  Loader2,
  Pencil,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";

import {
  correctRoundEntryAction,
  finalizeRoundAction,
  verifyAllRoundResultsAction,
  verifyRoundEntryAction,
} from "@/app/actions/session";
import { PlayerAvatar } from "@/components/player-avatar";
import { RoundEntryStatusBadge } from "@/components/room/round-status";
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
import type { RoundEntryView, RoundView } from "@/lib/data/rooms";
import {
  netForResultCents,
  resultLabel,
  validateManualNetCents,
  type RoundResultType,
} from "@/lib/finance/blackjack";
import {
  formatCents,
  formatSignedCents,
  parseSignedAmountToCents,
} from "@/lib/finance/money";
import { cn } from "@/lib/utils";

const RESULT_OPTIONS: { type: RoundResultType; label: string }[] = [
  { type: "win", label: "Win" },
  { type: "lose", label: "Lose" },
  { type: "draw", label: "Draw" },
  { type: "blackjack", label: "Blackjack" },
  { type: "manual", label: "Manual" },
];

export function DealerReviewPanel({
  round,
  currencySymbol,
}: {
  round: RoundView;
  currencySymbol: string;
}) {
  const router = useRouter();
  const { canMutate } = useRoomConnection();
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [correctionEntry, setCorrectionEntry] = useState<RoundEntryView | null>(null);
  const [correctionType, setCorrectionType] = useState<RoundResultType>("win");
  const [correctionManual, setCorrectionManual] = useState("");
  const [correctionReason, setCorrectionReason] = useState("");
  const [finalizeOpen, setFinalizeOpen] = useState(false);
  const [allowIncomplete, setAllowIncomplete] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const finalizeKey = useRef<string | null>(null);

  useEffect(() => {
    finalizeKey.current = null;
    setFinalizeOpen(false);
    setAllowIncomplete(false);
    setError(null);
  }, [round.id]);

  const pendingEntries = useMemo(
    () =>
      round.entries.filter(
        (entry) => !["verified", "corrected", "voided"].includes(entry.status),
      ),
    [round.entries],
  );
  const submittedCount = useMemo(
    () =>
      round.entries.filter((entry) =>
        ["submitted", "verified", "corrected"].includes(entry.status),
      ).length,
    [round.entries],
  );
  const verifiedEntries = useMemo(
    () =>
      round.entries.filter(
        (entry) => entry.status === "verified" || entry.status === "corrected",
      ),
    [round.entries],
  );
  const winnings = verifiedEntries.reduce(
    (sum, entry) => sum + Math.max(0, entry.netCents ?? 0),
    0,
  );
  const losses = verifiedEntries.reduce(
    (sum, entry) => sum + Math.abs(Math.min(0, entry.netCents ?? 0)),
    0,
  );
  const dealerNet = losses - winnings;

  const correctionPreview =
    correctionEntry?.betCents != null
      ? correctionType === "manual"
        ? parseSignedAmountToCents(correctionManual)
        : netForResultCents(correctionType, correctionEntry.betCents)
      : null;
  const correctionManualError =
    correctionEntry?.betCents != null && correctionType === "manual"
      ? validateManualNetCents(
          correctionPreview,
          correctionEntry.betCents,
          round.maxBetCents,
        )
      : null;

  async function verify(entry: RoundEntryView) {
    setPendingAction(entry.id);
    setError(null);
    const result = await verifyRoundEntryAction({
      entryId: entry.id,
      expectedRevision: entry.revision,
    });
    setPendingAction(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    toast.success(`${entry.displayName}'s result verified`);
    router.refresh();
  }

  async function verifyAll() {
    setPendingAction("all");
    setError(null);
    const result = await verifyAllRoundResultsAction(round.id);
    setPendingAction(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    toast.success(
      result.count === 0 ? "Nothing left to verify" : `${result.count} result(s) verified`,
    );
    router.refresh();
  }

  function openCorrection(entry: RoundEntryView) {
    setCorrectionEntry(entry);
    setCorrectionType(entry.resultType ?? "win");
    setCorrectionManual(
      entry.manualNetCents !== null ? String(entry.manualNetCents / 100) : "",
    );
    setCorrectionReason("");
    setError(null);
  }

  async function correct() {
    if (!correctionEntry || !correctionEntry.betCents) return;
    if (correctionType === "manual" && correctionManualError) {
      setError(correctionManualError);
      return;
    }
    setPendingAction(correctionEntry.id);
    setError(null);
    const result = await correctRoundEntryAction({
      entryId: correctionEntry.id,
      resultType: correctionType,
      manualAmount: correctionType === "manual" ? correctionManual : undefined,
      reason: correctionReason || undefined,
      expectedRevision: correctionEntry.revision,
    });
    setPendingAction(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    toast.success(`${correctionEntry.displayName}'s result corrected`);
    setCorrectionEntry(null);
    router.refresh();
  }

  async function finalize() {
    if (!finalizeKey.current) finalizeKey.current = crypto.randomUUID();
    setFinalizing(true);
    setError(null);
    const result = await finalizeRoundAction({
      roundId: round.id,
      idempotencyKey: finalizeKey.current,
      allowIncomplete,
    });
    setFinalizing(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    toast.success("Round finalized — balances updated and the next round is ready");
    setFinalizeOpen(false);
    router.refresh();
  }

  function openFinalize(force: boolean) {
    setAllowIncomplete(force);
    setError(null);
    setFinalizeOpen(true);
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-border/80 bg-card">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 px-4 py-3.5 sm:px-5">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
            Dealer review
          </p>
          <p className="mt-0.5 text-sm font-bold">
            Round {round.roundNumber} ·{" "}
            {formatCents(round.minBetCents, currencySymbol)} –{" "}
            {formatCents(round.maxBetCents, currencySymbol)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="secondary">
            {submittedCount} / {round.entries.length} submitted
          </Badge>
          <Badge variant="success">
            {verifiedEntries.length} / {round.entries.length} verified
          </Badge>
        </div>
      </header>

      <div className="space-y-4 p-4 sm:p-5">
        {round.entries.length === 0 ? (
          <p className="rounded-xl border border-border/70 bg-white/[0.02] px-3.5 py-4 text-xs text-muted-foreground">
            No players are seated for this round yet.
          </p>
        ) : (
          <div className="space-y-2">
            {round.entries.map((entry) => {
              const canVerify = entry.status === "submitted";
              const canCorrect = ["submitted", "verified", "corrected"].includes(entry.status);
              return (
                <div
                  key={entry.id}
                  className="rounded-xl border border-border/70 bg-white/[0.02] p-3"
                >
                  <div className="flex items-start gap-3">
                    <PlayerAvatar name={entry.displayName} src={entry.avatarUrl} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-xs font-bold">{entry.displayName}</p>
                        <RoundEntryStatusBadge status={entry.status} />
                      </div>
                      <div className="mt-1.5 grid grid-cols-3 gap-2 text-[10px]">
                        <div>
                          <p className="text-muted-foreground">Bet</p>
                          <p className="numeral text-xs font-semibold">
                            {entry.betCents === null
                              ? "—"
                              : formatCents(entry.betCents, currencySymbol)}
                          </p>
                        </div>
                        <div>
                          <p className="text-muted-foreground">Result</p>
                          <p className="text-xs font-semibold">{resultLabel(entry.resultType)}</p>
                        </div>
                        <div>
                          <p className="text-muted-foreground">Net</p>
                          <p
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
                          </p>
                        </div>
                      </div>
                      {entry.betCarriedForward ? (
                        <p className="mt-1.5 text-[10px] text-muted-foreground">
                          Bet carried from last round; the player can still edit it.
                        </p>
                      ) : null}
                      {entry.status === "corrected" && entry.verifiedByName ? (
                        <p className="mt-1.5 text-[10px] text-success">
                          Corrected by {entry.verifiedByName}
                        </p>
                      ) : null}
                      {entry.status === "voided" ? (
                        <p className="mt-1.5 text-[10px] text-danger">
                          Skipped this round by the dealer.
                        </p>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 flex-col gap-1.5">
                      {canVerify ? (
                        <Button
                          size="sm"
                          onClick={() => verify(entry)}
                          disabled={pendingAction !== null || !canMutate}
                        >
                          {pendingAction === entry.id ? (
                            <Loader2 className="size-3.5 animate-spin" />
                          ) : (
                            <Check className="size-3.5" />
                          )}
                          Verify
                        </Button>
                      ) : null}
                      {canCorrect ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openCorrection(entry)}
                          disabled={pendingAction !== null || !canMutate}
                        >
                          <Pencil className="size-3.5" /> Correct
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="grid gap-2 sm:grid-cols-3">
          <div className="rounded-xl border border-success/20 bg-success/[0.04] px-3.5 py-3">
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
              Player winnings
            </p>
            <p className="numeral mt-0.5 text-lg font-bold text-success">
              {formatCents(winnings, currencySymbol)}
            </p>
          </div>
          <div className="rounded-xl border border-danger/20 bg-danger/[0.04] px-3.5 py-3">
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
              Player losses
            </p>
            <p className="numeral mt-0.5 text-lg font-bold text-danger">
              {formatCents(losses, currencySymbol)}
            </p>
          </div>
          <div className="rounded-xl border border-primary/20 bg-primary/[0.04] px-3.5 py-3">
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
              Dealer net
            </p>
            <p
              className={cn(
                "numeral mt-0.5 text-lg font-bold",
                dealerNet > 0 ? "text-success" : dealerNet < 0 ? "text-danger" : "text-foreground",
              )}
            >
              {formatSignedCents(dealerNet, currencySymbol)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {round.entries.length > 0 && pendingEntries.length === 0 ? (
            <Button
              className="flex-1 sm:flex-none"
              size="lg"
              onClick={() => openFinalize(false)}
              disabled={!canMutate || finalizing}
            >
              <Sparkles className="size-4" /> Next Round
              <ArrowRight className="size-4" />
            </Button>
          ) : (
            <Button
              className="flex-1 sm:flex-none"
              size="lg"
              onClick={verifyAll}
              disabled={
                !canMutate ||
                pendingAction !== null ||
                submittedCount === verifiedEntries.length
              }
            >
              {pendingAction === "all" ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <CheckCheck className="size-4" />
              )}
              Verify all
            </Button>
          )}
          <Button
            variant="outline"
            size="lg"
            onClick={() => openFinalize(true)}
            disabled={!canMutate || pendingEntries.length === 0}
          >
            <ShieldAlert className="size-4" /> Force end round
          </Button>
        </div>

        {pendingEntries.length > 0 ? (
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            Waiting on {pendingEntries.map((entry) => entry.displayName).join(", ")}. Use Force
            end round only when the table agrees to skip an entry; skipped players get no ledger
            transaction.
          </p>
        ) : (
          <p className="text-[11px] text-muted-foreground">
            Everything is verified. Next Round writes one net ledger entry per player and opens a
            fresh round with the same dealer and limits.
          </p>
        )}

        {!canMutate ? (
          <p className="flex items-start gap-2 rounded-xl border border-gold/25 bg-gold/[0.055] px-3 py-2.5 text-[11px] leading-relaxed text-gold">
            <CloudOff className="mt-0.5 size-3.5 shrink-0" />
            Reconnect before verifying results or advancing the round.
          </p>
        ) : null}

        {error && !correctionEntry && !finalizeOpen ? (
          <p className="flex items-start gap-2 rounded-xl border border-danger/25 bg-danger/8 px-3 py-2.5 text-[13px] text-danger">
            <AlertCircle className="mt-0.5 size-4 shrink-0" /> {error}
          </p>
        ) : null}
      </div>

      <Dialog
        open={Boolean(correctionEntry)}
        onOpenChange={(open) => {
          if (!open) setCorrectionEntry(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Correct {correctionEntry?.displayName}&apos;s result</DialogTitle>
            <DialogDescription>
              The correction is recorded in the round history and becomes the final net result.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="rounded-xl border border-border/70 bg-white/[0.02] px-3.5 py-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Bet</span>
                <span className="numeral font-bold">
                  {correctionEntry?.betCents === null || correctionEntry?.betCents === undefined
                    ? "—"
                    : formatCents(correctionEntry.betCents, currencySymbol)}
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between">
                <span className="text-muted-foreground">Submitted</span>
                <span className="font-semibold">
                  {resultLabel(correctionEntry?.resultType ?? null)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {RESULT_OPTIONS.map((option) => (
                <button
                  key={option.type}
                  type="button"
                  onClick={() => setCorrectionType(option.type)}
                  className={cn(
                    "rounded-xl border px-2 py-2 text-xs font-bold transition-colors",
                    correctionType === option.type
                      ? "border-primary/60 bg-primary/10 text-foreground"
                      : "border-border/70 bg-white/[0.02] text-muted-foreground hover:text-foreground",
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>

            {correctionType === "manual" ? (
              <div className="space-y-1.5">
                <Label htmlFor="correction-manual">Manual net amount</Label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-muted-foreground">
                    {currencySymbol}
                  </span>
                  <Input
                    id="correction-manual"
                    inputMode="text"
                    value={correctionManual}
                    onChange={(event) => setCorrectionManual(event.target.value)}
                    placeholder="35 or -10"
                    className="numeral pl-14 font-bold"
                  />
                </div>
                {correctionManualError ? (
                  <p className="text-[11px] text-danger">{correctionManualError}</p>
                ) : null}
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="correction-reason">Reason (optional)</Label>
              <Input
                id="correction-reason"
                value={correctionReason}
                onChange={(event) => setCorrectionReason(event.target.value)}
                placeholder="Dealer saw a bust"
                maxLength={200}
              />
            </div>

            <div className="flex items-center justify-between rounded-xl border border-primary/25 bg-primary/[0.05] px-3.5 py-3 text-xs">
              <span className="text-muted-foreground">New net result</span>
              <span
                className={cn(
                  "numeral font-bold",
                  (correctionPreview ?? 0) > 0
                    ? "text-success"
                    : (correctionPreview ?? 0) < 0
                      ? "text-danger"
                      : "text-muted-foreground",
                )}
              >
                {correctionPreview === null
                  ? "—"
                  : formatSignedCents(correctionPreview, currencySymbol)}
              </span>
            </div>

            {error ? (
              <p className="flex items-start gap-2 rounded-xl border border-danger/25 bg-danger/8 px-3 py-2.5 text-[13px] text-danger">
                <AlertCircle className="mt-0.5 size-4 shrink-0" /> {error}
              </p>
            ) : null}
          </div>
          <DialogFooter>
            <Button
              variant="ghost"
              onClick={() => setCorrectionEntry(null)}
              disabled={pendingAction !== null}
            >
              Cancel
            </Button>
            <Button
              onClick={correct}
              disabled={pendingAction !== null || !canMutate || correctionManualError !== null}
            >
              {pendingAction !== null ? <Loader2 className="size-4 animate-spin" /> : null}
              Save correction
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={finalizeOpen} onOpenChange={setFinalizeOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {allowIncomplete ? "Force end round" : "Start the next round"}
            </DialogTitle>
            <DialogDescription>
              {allowIncomplete
                ? "Pending players are skipped for this round. Verified results are written to the ledger, and the dealer and limits carry into the next round."
                : "One ledger transfer is written per verified player. The dealer and bet limits carry into the next round."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl border border-success/20 bg-success/[0.04] px-2 py-2.5">
                <p className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                  Wins
                </p>
                <p className="numeral mt-0.5 text-sm font-bold text-success">
                  {formatCents(winnings, currencySymbol)}
                </p>
              </div>
              <div className="rounded-xl border border-danger/20 bg-danger/[0.04] px-2 py-2.5">
                <p className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                  Losses
                </p>
                <p className="numeral mt-0.5 text-sm font-bold text-danger">
                  {formatCents(losses, currencySymbol)}
                </p>
              </div>
              <div className="rounded-xl border border-primary/20 bg-primary/[0.04] px-2 py-2.5">
                <p className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                  Dealer
                </p>
                <p className="numeral mt-0.5 text-sm font-bold">
                  {formatSignedCents(dealerNet, currencySymbol)}
                </p>
              </div>
            </div>

            {allowIncomplete && pendingEntries.length > 0 ? (
              <div className="rounded-xl border border-danger/25 bg-danger/[0.05] px-3 py-2.5 text-[12px] leading-relaxed text-danger">
                <p className="font-semibold">These users will be skipped this round</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-5">
                  {pendingEntries.map((entry) => (
                    <li key={entry.id}>{entry.displayName}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            {error ? (
              <p className="flex items-start gap-2 rounded-xl border border-danger/25 bg-danger/8 px-3 py-2.5 text-[13px] text-danger">
                <AlertCircle className="mt-0.5 size-4 shrink-0" /> {error}
              </p>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setFinalizeOpen(false)} disabled={finalizing}>
              Cancel
            </Button>
            <Button onClick={finalize} disabled={finalizing || !canMutate}>
              {finalizing ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
              {allowIncomplete ? "Force end round" : "Finalize & next round"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
