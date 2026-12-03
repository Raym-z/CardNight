"use client";

import { useActionState, useState } from "react";
import { AlertCircle, Flag, Loader2, Sparkles } from "lucide-react";

import { completeSessionAction } from "@/app/actions/session";
import { initialFormState } from "@/lib/action-state";
import { Balance } from "@/components/balance";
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
import type { SessionStanding } from "@/lib/data/rooms";

export function FinishSessionDialog({
  sessionId,
  standings,
  currencySymbol,
}: {
  sessionId: string;
  standings: SessionStanding[];
  currencySymbol: string;
}) {
  const [open, setOpen] = useState(false);
  const { canMutate } = useRoomConnection();
  const [state, formAction, pending] = useActionState(completeSessionAction, initialFormState);
  const sorted = [...standings].sort((a, b) => b.balanceCents - a.balanceCents);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Flag className="size-3.5" /> Finish session
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Finish this session?</DialogTitle>
          <DialogDescription>
            Final balances are snapshotted and an optimized settlement plan is generated. The
            session becomes read-only.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1 rounded-xl border border-border/80 bg-[#0d0f13] p-3">
            {sorted.map((standing) => (
              <div key={standing.sessionParticipantId} className="flex items-center justify-between py-1">
                <span className="truncate text-xs font-semibold">{standing.displayName}</span>
                <Balance cents={standing.balanceCents} symbol={currencySymbol} size="sm" />
              </div>
            ))}
          </div>
          <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-muted-foreground">
            <Sparkles className="mt-0.5 size-3.5 shrink-0 text-primary" />
            The settlement engine will consolidate debts automatically. Marking transfers paid later
            does not change these balances.
          </p>

          {state.error ? (
            <p className="flex items-start gap-2 rounded-xl border border-danger/25 bg-danger/8 px-3 py-2.5 text-[13px] text-danger">
              <AlertCircle className="mt-0.5 size-4 shrink-0" /> {state.error}
            </p>
          ) : null}
        </div>

        <form action={formAction}>
          <input type="hidden" name="sessionId" value={sessionId} />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending || !canMutate}>
              {pending ? <Loader2 className="size-4 animate-spin" /> : <Flag className="size-4" />}
              {pending ? "Settling…" : canMutate ? "Finish & settle" : "Reconnect to settle"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
