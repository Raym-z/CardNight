"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { AlertCircle, Loader2, Play } from "lucide-react";
import { toast } from "sonner";

import { startInBetweenSessionAction } from "@/app/actions/rooms";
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
import { formatCents } from "@/lib/finance/money";

export function StartInBetweenDialog({
  roomId,
  players,
  refillCents,
  currencySymbol,
}: {
  roomId: string;
  players: { id: string; displayName: string; avatarUrl: string | null; role: string }[];
  refillCents: number;
  currencySymbol: string;
}) {
  const router = useRouter();
  const { canMutate } = useRoomConnection();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const total = refillCents * players.length;

  async function start() {
    setPending(true);
    setError(null);
    const result = await startInBetweenSessionAction(roomId);
    if (!result.ok) {
      setError(result.error);
      setPending(false);
      return;
    }
    toast.success("In-Between game started");
    setOpen(false);
    router.push(`/rooms/${roomId}/session/${result.sessionId}`);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="lg" className="w-full sm:w-auto">
          <Play className="size-4 fill-current" /> Start game
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Start In-Between</DialogTitle>
          <DialogDescription>
            Everyone currently in the room is included. The first pot is collected immediately.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="rounded-2xl border border-primary/20 bg-primary/[0.04] p-4">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
              First pot
            </p>
            <p className="numeral mt-1 text-3xl font-bold">{formatCents(total, currencySymbol)}</p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {players.length} players × {formatCents(refillCents, currencySymbol)} refill
            </p>
          </div>

          <div className="space-y-2">
            {players.map((player) => (
              <div
                key={player.id}
                className="flex items-center gap-3 rounded-xl border border-border/70 px-3 py-2"
              >
                <PlayerAvatar name={player.displayName} src={player.avatarUrl} size="sm" />
                <span className="min-w-0 flex-1 truncate text-xs font-semibold">
                  {player.displayName}
                </span>
                <span className="text-[11px] text-muted-foreground">
                  {formatCents(refillCents, currencySymbol)}
                </span>
              </div>
            ))}
          </div>

          {error ? (
            <p className="flex items-start gap-2 rounded-xl border border-danger/25 bg-danger/8 px-3 py-2.5 text-[13px] text-danger">
              <AlertCircle className="mt-0.5 size-4 shrink-0" /> {error}
            </p>
          ) : null}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
            Cancel
          </Button>
          <Button onClick={start} disabled={pending || players.length < 2 || !canMutate}>
            {pending ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}
            {pending ? "Starting…" : canMutate ? "Start game" : "Reconnect to start"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
