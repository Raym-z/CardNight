import Link from "next/link";
import { ArrowUpRight, Radio, Users } from "lucide-react";

import { PlayerAvatar } from "@/components/player-avatar";
import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/format";
import type { RoomSummary } from "@/lib/data/rooms";
import { cn } from "@/lib/utils";

export function RoomCard({ summary, compact = false }: { summary: RoomSummary; compact?: boolean }) {
  const { room, participants, activeSessionId, latestSessionAt } = summary;
  const href = activeSessionId
    ? `/rooms/${room.id}/session/${activeSessionId}`
    : `/rooms/${room.id}`;

  return (
    <Link
      href={href}
      className={cn(
        "card-hover group block rounded-2xl border border-border/80 bg-card p-4",
        compact && "p-3.5",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {activeSessionId ? (
              <Badge variant="live" className="h-5 gap-1 px-2 text-[10px]">
                <span className="live-dot size-1.5 rounded-full bg-primary" /> Live
              </Badge>
            ) : room.status === "closed" ? (
              <Badge variant="secondary" className="h-5 px-2 text-[10px]">
                Closed
              </Badge>
            ) : (
              <Badge variant="secondary" className="h-5 px-2 text-[10px]">
                {room.visibility === "public" ? "Public" : "Private"}
              </Badge>
            )}
            <span className="font-mono text-[10px] font-bold tracking-[0.16em] text-muted-foreground">
              {room.code}
            </span>
            <span className="text-[9px] font-semibold uppercase tracking-wide text-muted-foreground">
              {room.game_type === "in_between" ? "In-Between" : "Blackjack"}
            </span>
          </div>
          <h3 className="mt-2 truncate text-[15px] font-bold tracking-tight transition-colors group-hover:text-primary">
            {room.name}
          </h3>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {activeSessionId
              ? "Session in progress"
              : latestSessionAt
                ? `Last played ${formatDateTime(latestSessionAt)}`
                : "No sessions yet"}
          </p>
        </div>
        <span className="grid size-7 shrink-0 place-items-center rounded-lg border border-border text-muted-foreground transition-colors group-hover:border-primary/30 group-hover:text-primary">
          <ArrowUpRight className="size-3.5" />
        </span>
      </div>

      <div className="mt-4 flex items-center justify-between">
        <div className="flex items-center">
          <div className="flex -space-x-2">
            {participants.slice(0, 4).map((participant) => (
              <PlayerAvatar
                key={participant.id}
                name={participant.display_name}
                src={participant.avatar_url}
                size="xs"
                className="ring-2 ring-card"
              />
            ))}
          </div>
          {participants.length > 4 ? (
            <span className="ml-2 text-[10px] font-semibold text-muted-foreground">
              +{participants.length - 4}
            </span>
          ) : null}
        </div>
        <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold text-muted-foreground">
          {activeSessionId ? <Radio className="size-3 text-primary" /> : <Users className="size-3" />}
          {participants.length} {participants.length === 1 ? "player" : "players"}
        </span>
      </div>
    </Link>
  );
}
