"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  AlertCircle,
  ArrowRightLeft,
  Crown,
  Loader2,
  Play,
  Spade,
  Square,
} from "lucide-react";
import { toast } from "sonner";

import { assignDealerAction, endRoundAction } from "@/app/actions/session";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { RoundView, SessionStanding } from "@/lib/data/rooms";
import { formatTime } from "@/lib/format";

export function DealerPanel({
  sessionId,
  activeRound,
  standings,
  canOperate,
  viewerSessionParticipantId,
  isOwner,
  roundCount,
}: {
  sessionId: string;
  activeRound: RoundView | null;
  standings: SessionStanding[];
  canOperate: boolean;
  viewerSessionParticipantId: string | null;
  isOwner: boolean;
  roundCount: number;
}) {
  const router = useRouter();
  const { canMutate } = useRoomConnection();
  const [assignOpen, setAssignOpen] = useState(false);
  const [dealerId, setDealerId] = useState(
    activeRound?.dealerSessionParticipantId ?? standings[0]?.sessionParticipantId ?? "",
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dealer = activeRound
    ? standings.find((standing) => standing.sessionParticipantId === activeRound.dealerSessionParticipantId)
    : null;
  const isViewerDealer = Boolean(
    dealer && viewerSessionParticipantId && dealer.sessionParticipantId === viewerSessionParticipantId,
  );

  async function assign() {
    if (!dealerId) return;
    setPending(true);
    setError(null);
    const result = await assignDealerAction(sessionId, dealerId);
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    toast.success("Dealer changed — new round started");
    setAssignOpen(false);
    router.refresh();
  }

  async function endRound() {
    if (!window.confirm("End this round? Balances stay exactly as they are.")) return;
    setPending(true);
    const result = await endRoundAction(sessionId);
    setPending(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success("Round closed");
    router.refresh();
  }

  return (
    <div className="relative overflow-hidden rounded-2xl border border-border/80 bg-card p-4 sm:p-5">
      <div className="pointer-events-none absolute -right-16 -top-20 size-52 rounded-full bg-primary/[0.07] blur-3xl" />
      <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-3.5">
          <div className="relative">
            <PlayerAvatar
              name={dealer?.displayName ?? "No dealer"}
              src={dealer?.avatarUrl}
              size="lg"
              ring={isViewerDealer}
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
              {isViewerDealer ? <Badge variant="gold">You&apos;re dealing</Badge> : null}
              {isOwner && !isViewerDealer ? (
                <Badge variant="secondary" className="gap-1">
                  <Crown className="size-2.5" /> Host
                </Badge>
              ) : null}
            </div>
            <p className="mt-0.5 truncate text-lg font-bold tracking-tight">
              {dealer?.displayName ?? "Assign a dealer to continue"}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground" suppressHydrationWarning>
              {activeRound
                ? `Round ${activeRound.roundNumber} of ${roundCount} · started ${formatTime(activeRound.startedAt)}`
                : "The last round was closed. Start a new one to record payments."}
            </p>
          </div>
        </div>

        {canOperate ? (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setAssignOpen(true)}
              disabled={pending || !canMutate}
            >
              <ArrowRightLeft className="size-3.5" /> Pass dealer
            </Button>
            {activeRound ? (
              <Button variant="ghost" size="sm" onClick={endRound} disabled={pending || !canMutate}>
                {pending ? <Loader2 className="size-3.5 animate-spin" /> : <Square className="size-3 fill-current" />}
                End round
              </Button>
            ) : (
              <Button size="sm" onClick={() => setAssignOpen(true)} disabled={pending || !canMutate}>
                <Play className="size-3.5" /> Start round
              </Button>
            )}
          </div>
        ) : (
          <p className="text-[11px] text-muted-foreground sm:max-w-[190px] sm:text-right">
            {dealer?.displayName ?? "The dealer"} records payments this round.
          </p>
        )}
      </div>

      <Dialog open={assignOpen} onOpenChange={setAssignOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{activeRound ? "Pass the deal" : "Start a new round"}</DialogTitle>
            <DialogDescription>
              The current round is saved and a new round begins. Session balances are never reset.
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
                  name={standings.find((standing) => standing.sessionParticipantId === dealerId)?.displayName ?? "Dealer"}
                  src={standings.find((standing) => standing.sessionParticipantId === dealerId)?.avatarUrl}
                  size="sm"
                />
                <div>
                  <p className="text-xs font-semibold">
                    {standings.find((standing) => standing.sessionParticipantId === dealerId)?.displayName}
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    Can record and reverse transactions for this round
                  </p>
                </div>
              </div>
            ) : null}
            {error ? (
              <p className="flex items-start gap-2 rounded-xl border border-danger/25 bg-danger/8 px-3 py-2.5 text-[13px] text-danger">
                <AlertCircle className="mt-0.5 size-4 shrink-0" /> {error}
              </p>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setAssignOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button onClick={assign} disabled={pending || !dealerId || !canMutate}>
              {pending ? <Loader2 className="size-4 animate-spin" /> : null}
              {activeRound ? "Save round & pass deal" : "Start round"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
