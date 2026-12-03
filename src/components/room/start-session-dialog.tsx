"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { AlertCircle, Loader2, Play, Spade } from "lucide-react";
import { toast } from "sonner";

import { startSessionAction } from "@/app/actions/rooms";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Player = {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  role: string;
};

export function StartSessionDialog({
  roomId,
  players,
}: {
  roomId: string;
  players: Player[];
}) {
  const router = useRouter();
  const { canMutate } = useRoomConnection();
  const [open, setOpen] = useState(false);
  const [dealerId, setDealerId] = useState(
    players.find((player) => player.role === "owner")?.id ?? players[0]?.id ?? "",
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    if (!dealerId) return;
    setPending(true);
    setError(null);
    const result = await startSessionAction(roomId, dealerId);
    if (!result.ok) {
      setError(result.error);
      setPending(false);
      return;
    }
    toast.success("Session started");
    setOpen(false);
    router.push(`/rooms/${roomId}/session/${result.sessionId}`);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="lg" className="w-full sm:w-auto">
          <Play className="size-4 fill-current" /> Start session
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Start a session</DialogTitle>
          <DialogDescription>
            Everyone currently in the room is included. Choose who deals the first round.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <p className="text-[13px] font-semibold">First dealer</p>
            <Select value={dealerId} onValueChange={setDealerId}>
              <SelectTrigger>
                <SelectValue placeholder="Choose a dealer" />
              </SelectTrigger>
              <SelectContent>
                {players.map((player) => (
                  <SelectItem key={player.id} value={player.id}>
                    {player.displayName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {dealerId ? (
            <div className="flex items-center gap-3 rounded-xl border border-primary/20 bg-primary/[0.04] px-3 py-2.5">
              <PlayerAvatar
                name={players.find((player) => player.id === dealerId)?.displayName ?? "Dealer"}
                src={players.find((player) => player.id === dealerId)?.avatarUrl}
                size="sm"
              />
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold">
                  {players.find((player) => player.id === dealerId)?.displayName}
                </p>
                <p className="text-[10px] text-muted-foreground">
                  Dealer for round 1 · sets limits and verifies results
                </p>
              </div>
              <Spade className="ml-auto size-4 text-primary" />
            </div>
          ) : null}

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
          <Button
            onClick={start}
            disabled={pending || players.length < 2 || !dealerId || !canMutate}
          >
            {pending ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}
            {pending ? "Starting…" : canMutate ? "Start session" : "Reconnect to start"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
