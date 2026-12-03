"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CloudOff,
  Loader2,
  Plus,
  ReceiptText,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";

import {
  recordTransactionAction,
  resolveTransactionSubmissionAction,
} from "@/app/actions/session";
import { PlayerAvatar } from "@/components/player-avatar";
import { useRoomConnection } from "@/components/room/room-connection";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatCents, parseAmountToCents } from "@/lib/finance/money";
import type { SessionStanding } from "@/lib/data/rooms";
import {
  clearPendingTransaction,
  isUncertainSubmissionError,
  loadPendingTransaction,
  savePendingTransaction,
  type PendingTransactionDraft,
} from "@/lib/transactions/pending";
import { cn } from "@/lib/utils";

const QUICK_AMOUNTS = [5, 10, 20, 50, 100];

export function TransactionComposer({
  sessionId,
  standings,
  currencySymbol,
  viewerSessionParticipantId,
}: {
  sessionId: string;
  standings: SessionStanding[];
  currencySymbol: string;
  viewerSessionParticipantId: string | null;
}) {
  const router = useRouter();
  const { state: connectionState, canMutate, reconnect } = useRoomConnection();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<1 | 2>(1);
  const [payerId, setPayerId] = useState<string>("");
  const [receiverId, setReceiverId] = useState<string>("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recovery, setRecovery] = useState<PendingTransactionDraft | null>(null);
  const [resolving, setResolving] = useState(false);
  const idempotencyKey = useRef<string | null>(null);
  const resolvedRecoveryKey = useRef<string | null>(null);

  const payer = standings.find((standing) => standing.sessionParticipantId === payerId);
  const receiver = standings.find((standing) => standing.sessionParticipantId === receiverId);
  const amountCents = parseAmountToCents(amount);
  const recoveryAmountCents = recovery ? parseAmountToCents(recovery.amount) : null;
  const recoveryPayer = recovery
    ? standings.find((standing) => standing.sessionParticipantId === recovery.payerId)
    : null;
  const recoveryReceiver = recovery
    ? standings.find((standing) => standing.sessionParticipantId === recovery.receiverId)
    : null;

  useEffect(() => {
    const stored = loadPendingTransaction(sessionId);
    if (stored) setRecovery(stored);
  }, [sessionId]);

  const checkRecovery = useCallback(
    async (draft: PendingTransactionDraft, silent: boolean) => {
      setResolving(true);
      try {
        const result = await resolveTransactionSubmissionAction({
          sessionId: draft.sessionId,
          idempotencyKey: draft.idempotencyKey,
        });

        if (!result.ok) {
          if (!silent) toast.error(result.error);
          return;
        }

        if (result.found) {
          clearPendingTransaction(draft.sessionId, draft.idempotencyKey);
          setRecovery(null);
          toast.success("Your previous payment was saved before the connection dropped.");
          router.refresh();
          return;
        }

        if (result.sessionStatus && result.sessionStatus !== "active") {
          clearPendingTransaction(draft.sessionId, draft.idempotencyKey);
          setRecovery(null);
          toast.message(
            "The session ended before that payment was saved. No ledger entry was created.",
          );
          router.refresh();
          return;
        }

        if (!silent) {
          toast.message("That payment was not saved. You can restore the draft and retry safely.");
        }
      } catch {
        if (!silent) {
          toast.error("Could not check the payment status. Reconnect and try again.");
        }
      } finally {
        setResolving(false);
      }
    },
    [router],
  );

  useEffect(() => {
    if (connectionState !== "connected") {
      resolvedRecoveryKey.current = null;
      return;
    }
    if (!recovery) return;
    if (resolvedRecoveryKey.current === recovery.idempotencyKey) return;
    resolvedRecoveryKey.current = recovery.idempotencyKey;
    void checkRecovery(recovery, true);
  }, [recovery, connectionState, checkRecovery]);

  function reset() {
    setStep(1);
    setPayerId("");
    setReceiverId("");
    setAmount("");
    setNote("");
    setError(null);
    setPending(false);
    idempotencyKey.current = null;
  }

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (next) {
      reset();
      idempotencyKey.current = crypto.randomUUID();
    }
  }

  function choosePayer(id: string) {
    setPayerId(id);
    if (receiverId === id) setReceiverId("");
  }

  function review() {
    if (!payerId || !receiverId) {
      setError("Choose who pays and who receives");
      return;
    }
    if (!amountCents) {
      setError("Enter an amount greater than zero");
      return;
    }
    setError(null);
    setStep(2);
  }

  function restoreRecovery() {
    if (!recovery) return;
    const payerExists = standings.some(
      (standing) => standing.sessionParticipantId === recovery.payerId,
    );
    const receiverExists = standings.some(
      (standing) => standing.sessionParticipantId === recovery.receiverId,
    );
    if (!payerExists || !receiverExists) {
      toast.error("Those players are no longer part of this session.");
      return;
    }
    setPayerId(recovery.payerId);
    setReceiverId(recovery.receiverId);
    setAmount(recovery.amount);
    setNote(recovery.note);
    setError(null);
    setStep(2);
    idempotencyKey.current = recovery.idempotencyKey;
    setOpen(true);
  }

  function discardRecovery() {
    if (!recovery) return;
    if (
      !window.confirm(
        "Dismiss this unconfirmed payment? If it was saved, it already appears in the authoritative ledger.",
      )
    ) {
      return;
    }
    clearPendingTransaction(recovery.sessionId, recovery.idempotencyKey);
    resolvedRecoveryKey.current = null;
    setRecovery(null);
  }

  async function confirm() {
    if (!payerId || !receiverId || !amountCents) return;
    if (!canMutate) {
      setError("You're offline or reconnecting. Reconnect and resync before confirming a payment.");
      return;
    }
    if (!idempotencyKey.current) idempotencyKey.current = crypto.randomUUID();

    const draft: PendingTransactionDraft = {
      sessionId,
      idempotencyKey: idempotencyKey.current,
      payerId,
      receiverId,
      amount,
      note,
      createdAt: Date.now(),
    };

    // Persist before the request so a refresh/tab kill cannot cause an unknown
    // submission to be retried under a new idempotency key.
    savePendingTransaction(draft);
    setPending(true);
    setError(null);

    try {
      const result = await recordTransactionAction({
        sessionId,
        fromParticipantId: payerId,
        toParticipantId: receiverId,
        amount,
        note: note || undefined,
        idempotencyKey: idempotencyKey.current,
      });

      if (!result.ok) {
        if (isUncertainSubmissionError(result.error)) {
          setRecovery(draft);
          setError(
            "The server response was unclear, so we have not assumed this payment succeeded. Reconnect, then use Check status or retry — the same idempotency key prevents duplicates.",
          );
        } else {
          clearPendingTransaction(sessionId, draft.idempotencyKey);
          setError(result.error);
        }
        setPending(false);
        return;
      }

      clearPendingTransaction(sessionId, draft.idempotencyKey);
      resolvedRecoveryKey.current = null;
      setRecovery(null);
      toast.success(`${payer?.displayName ?? "Player"} paid ${receiver?.displayName ?? "player"}`);
      setOpen(false);
      reset();
      router.refresh();
    } catch (submissionError) {
      // A thrown fetch/server-action call means we do not know whether the
      // transaction committed. Keep the exact same idempotency key.
      setRecovery(draft);
      setError(
        isUncertainSubmissionError(submissionError)
          ? "The connection dropped before we received a response. We have not assumed success. Reconnect and retry safely — duplicates are blocked by the idempotency key."
          : "We could not confirm whether this payment was saved. Reconnect and check status before retrying.",
      );
      setPending(false);
    }
  }

  return (
    <div className="space-y-2">
      {recovery ? (
        <div className="rounded-xl border border-gold/25 bg-gold/[0.055] px-3.5 py-3">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-gold" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-gold">Unconfirmed payment</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                {recoveryPayer?.displayName ?? "A player"} →{" "}
                {recoveryReceiver?.displayName ?? "a player"}
                {recoveryAmountCents ? ` · ${formatCents(recoveryAmountCents, currencySymbol)}` : ""}.
                We have not assumed it succeeded. Checking status is read-only and safe.
              </p>
            </div>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void checkRecovery(recovery, false)}
              disabled={resolving || !canMutate}
            >
              {resolving ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <RefreshCw className="size-3.5" />
              )}
              Check status
            </Button>
            <Button size="sm" variant="outline" onClick={restoreRecovery} disabled={!canMutate}>
              Retry payment
            </Button>
            <Button size="sm" variant="ghost" onClick={discardRecovery}>
              Dismiss
            </Button>
          </div>
        </div>
      ) : null}

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogTrigger asChild>
          <Button
            size="lg"
            className="w-full"
            disabled={Boolean(recovery)}
            title={recovery ? "Resolve the unconfirmed payment above first" : undefined}
          >
            <Plus className="size-4" /> Record a payment
          </Button>
        </DialogTrigger>
        <DialogContent className="sm:max-w-lg">
          {!canMutate ? (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-gold/25 bg-gold/[0.055] px-3 py-2.5 text-[12px] leading-relaxed text-gold">
              <CloudOff className="mt-0.5 size-4 shrink-0" />
              <div>
                <p className="font-semibold">
                  {connectionState === "offline" ? "You're offline" : "Room is resyncing"}
                </p>
                <p className="font-normal text-muted-foreground">
                  You can prepare this entry, but confirming is blocked until the live connection is
                  restored.{" "}
                  <button
                    type="button"
                    onClick={reconnect}
                    className="font-semibold text-gold underline underline-offset-2"
                  >
                    Reconnect now
                  </button>
                </p>
              </div>
            </div>
          ) : null}

          {step === 1 ? (
          <>
            <DialogHeader>
              <DialogTitle>Record a payment</DialogTitle>
              <DialogDescription>
                Enter the hand result. Balances update for everyone the moment you confirm.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Who pays?</Label>
                <div className="grid grid-cols-2 gap-1.5">
                  {standings.map((standing) => {
                    const selected = payerId === standing.sessionParticipantId;
                    return (
                      <button
                        key={standing.sessionParticipantId}
                        type="button"
                        aria-label={`Payer: ${standing.displayName}`}
                        onClick={() => choosePayer(standing.sessionParticipantId)}
                        className={cn(
                          "flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-xs font-semibold transition-colors",
                          selected
                            ? "border-danger/50 bg-danger/10 text-foreground"
                            : "border-border/70 bg-white/[0.02] text-muted-foreground hover:border-white/20 hover:text-foreground",
                        )}
                      >
                        <PlayerAvatar
                          name={standing.displayName}
                          src={standing.avatarUrl}
                          size="xs"
                        />
                        <span className="truncate">{standing.displayName}</span>
                        {standing.sessionParticipantId === viewerSessionParticipantId ? (
                          <span className="ml-auto text-[8px] uppercase text-primary">you</span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <Label>Who receives?</Label>
                <div className="grid grid-cols-2 gap-1.5">
                  {standings
                    .filter((standing) => standing.sessionParticipantId !== payerId)
                    .map((standing) => {
                      const selected = receiverId === standing.sessionParticipantId;
                      return (
                        <button
                          key={standing.sessionParticipantId}
                          type="button"
                          aria-label={`Receiver: ${standing.displayName}`}
                          onClick={() => setReceiverId(standing.sessionParticipantId)}
                          className={cn(
                            "flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-xs font-semibold transition-colors",
                            selected
                              ? "border-success/50 bg-success/10 text-foreground"
                              : "border-border/70 bg-white/[0.02] text-muted-foreground hover:border-white/20 hover:text-foreground",
                          )}
                        >
                          <PlayerAvatar
                            name={standing.displayName}
                            src={standing.avatarUrl}
                            size="xs"
                          />
                          <span className="truncate">{standing.displayName}</span>
                          {standing.sessionParticipantId === viewerSessionParticipantId ? (
                            <span className="ml-auto text-[8px] uppercase text-primary">you</span>
                          ) : null}
                        </button>
                      );
                    })}
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="amount">Amount</Label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-xl font-bold text-muted-foreground">
                    {currencySymbol}
                  </span>
                  <Input
                    id="amount"
                    inputMode="decimal"
                    placeholder="0"
                    value={amount}
                    onChange={(event) => setAmount(event.target.value)}
                    className="numeral h-14 pl-10 text-2xl font-bold"
                    autoComplete="off"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_AMOUNTS.map((value) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setAmount(String(value))}
                      className="rounded-lg border border-border px-2.5 py-1 text-[11px] font-semibold text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
                    >
                      {currencySymbol}
                      {value}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="note">Note (optional)</Label>
                <Input
                  id="note"
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="Blackjack, round 3…"
                  maxLength={200}
                />
              </div>

              {error ? (
                <p className="flex items-start gap-2 rounded-xl border border-danger/25 bg-danger/8 px-3 py-2.5 text-[13px] text-danger">
                  <AlertCircle className="mt-0.5 size-4 shrink-0" /> {error}
                </p>
              ) : null}
            </div>

            <DialogFooter>
              <Button variant="ghost" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button onClick={review} disabled={!payerId || !receiverId || !amountCents}>
                Review <ArrowRight className="size-4" />
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Confirm payment</DialogTitle>
              <DialogDescription>
                Check the details. The ledger is append-only — mistakes can be reversed later.
              </DialogDescription>
            </DialogHeader>

            <div className="rounded-2xl border border-border bg-[#0d0f13] p-5 text-center">
              <div className="flex items-center justify-center gap-3">
                {payer ? (
                  <div className="flex flex-col items-center gap-1.5">
                    <PlayerAvatar name={payer.displayName} src={payer.avatarUrl} size="lg" />
                    <span className="max-w-24 truncate text-xs font-semibold">{payer.displayName}</span>
                  </div>
                ) : null}
                <div className="flex flex-col items-center px-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    pays
                  </span>
                  <span className="numeral mt-1 text-3xl font-extrabold text-foreground">
                    {amountCents ? formatCents(amountCents, currencySymbol) : "—"}
                  </span>
                </div>
                {receiver ? (
                  <div className="flex flex-col items-center gap-1.5">
                    <PlayerAvatar name={receiver.displayName} src={receiver.avatarUrl} size="lg" />
                    <span className="max-w-24 truncate text-xs font-semibold">{receiver.displayName}</span>
                  </div>
                ) : null}
              </div>
              {note ? (
                <p className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-[11px] text-muted-foreground">
                  <ReceiptText className="size-3" /> {note}
                </p>
              ) : null}
            </div>

            <div className="rounded-xl border border-border/70 bg-white/[0.02] px-3.5 py-3 text-[11px] leading-relaxed text-muted-foreground">
              <Check className="mb-1 size-3.5 text-success" /> This adds a new ledger entry; it never
              overwrites history. Reversals are available to the dealer or host.
            </div>

            {error ? (
              <p className="mt-3 flex items-start gap-2 rounded-xl border border-danger/25 bg-danger/8 px-3 py-2.5 text-[13px] text-danger">
                <AlertCircle className="mt-0.5 size-4 shrink-0" /> {error}
              </p>
            ) : null}

            <DialogFooter>
              <Button variant="ghost" onClick={() => setStep(1)} disabled={pending}>
                <ArrowLeft className="size-4" /> Back
              </Button>
              <Button onClick={confirm} disabled={pending || !canMutate}>
                {pending ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : canMutate ? (
                  <Check className="size-4" />
                ) : (
                  <CloudOff className="size-4" />
                )}
                {pending ? "Saving…" : canMutate ? "Confirm payment" : "Reconnect to confirm"}
              </Button>
            </DialogFooter>
          </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
