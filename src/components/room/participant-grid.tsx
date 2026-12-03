"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Crown, Loader2, UserMinus } from "lucide-react";
import { toast } from "sonner";

import { removePlayerAction } from "@/app/actions/rooms";
import { PlayerAvatar } from "@/components/player-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

type Participant = {
  id: string;
  userId: string | null;
  displayName: string;
  avatarUrl: string | null;
  isGuest: boolean;
  role: string;
};

export function ParticipantGrid({
  roomId,
  participants,
  canManage,
  currentUserId,
  activeSession,
}: {
  roomId: string;
  participants: Participant[];
  canManage: boolean;
  currentUserId: string;
  activeSession: boolean;
}) {
  const router = useRouter();
  const [removing, setRemoving] = useState<string | null>(null);

  async function remove(participant: Participant) {
    if (!window.confirm(`Remove ${participant.displayName} from this room?`)) return;
    setRemoving(participant.id);
    const result = await removePlayerAction(roomId, participant.id);
    setRemoving(null);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success("Player removed");
    router.refresh();
  }

  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {participants.map((participant) => (
        <div
          key={participant.id}
          className="flex items-center gap-3 rounded-xl border border-border/70 bg-white/[0.018] px-3 py-2.5"
        >
          <PlayerAvatar name={participant.displayName} src={participant.avatarUrl} size="md" />
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 truncate text-[13px] font-semibold">
              {participant.displayName}
              {participant.userId === currentUserId ? (
                <span className="text-[9px] font-bold uppercase tracking-wide text-primary">you</span>
              ) : null}
            </p>
            <p className="text-[10px] text-muted-foreground">
              {participant.role === "owner"
                ? "Host"
                : participant.isGuest
                  ? "Guest player"
                  : "Registered player"}
            </p>
          </div>
          {participant.role === "owner" ? (
            <Badge variant="gold" className="gap-1 border-gold/25 px-2 text-[9px]">
              <Crown className="size-2.5" /> Host
            </Badge>
          ) : canManage && participant.userId !== currentUserId ? (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Remove ${participant.displayName}`}
              title={activeSession ? "Finish the session before removing players" : "Remove player"}
              disabled={activeSession || removing === participant.id}
              onClick={() => remove(participant)}
            >
              {removing === participant.id ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <UserMinus className="size-3.5" />
              )}
            </Button>
          ) : null}
        </div>
      ))}
    </div>
  );
}
