"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Loader2,
  Plus,
  ReceiptText,
} from "lucide-react";
import { toast } from "sonner";

import { recordTransactionAction } from "@/app/actions/session";
import { PlayerAvatar } from "@/components/player-avatar";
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
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<1 | 2>(1);
  const [payerId, setPayerId] = useState<string>("");
  const [receiverId, setReceiverId] = useState<string>("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const idempotencyKey = useRef<string | null>(null);

  const payer = standings.find((standing) => standing.sessionParticipantId === payerId);
  const receiver = standings.find((standing) => standing.sessionParticipantId === receiverId);
  const amountCents = parseAmountToCents(amount);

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

  async function confirm() {
    if (!payerId || !receiverId || !amountCents) return;
    if (!idempotencyKey.current) idempotencyKey.current = crypto.randomUUID();
    setPending(true);
    setError(null);

    const result = await recordTransactionAction({
      sessionId,
      fromParticipantId: payerId,
      toParticipantId: receiverId,
      amount,
      note: note || undefined,
      idempotencyKey: idempotencyKey.current,
    });

    if (!result.ok) {
      setError(result.error);
      setPending(false);
      return;
    }

    toast.success(`${payer?.displayName ?? "Player"} paid ${receiver?.displayName ?? "player"}`);
    setOpen(false);
    reset();
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button size="lg" className="w-full">
          <Plus className="size-4" /> Record a payment
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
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
              <Button onClick={confirm} disabled={pending}>
                {pending ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
                {pending ? "Saving…" : "Confirm payment"}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
