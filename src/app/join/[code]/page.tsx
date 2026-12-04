import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, LockKeyhole, Radio, Users } from "lucide-react";

import { Brand } from "@/components/brand";
import { JoinRoomPanel } from "@/components/forms/join-room-panel";
import { PlayerAvatar } from "@/components/player-avatar";
import { Badge } from "@/components/ui/badge";
import { getAuthContext } from "@/lib/auth";
import { getJoinRoomPreview } from "@/lib/data/rooms";
import { formatCents } from "@/lib/finance/money";
import { pluralize } from "@/lib/format";

export default async function JoinRoomPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const { user, profile, isGuest } = await getAuthContext();
  const preview = await getJoinRoomPreview(code, user?.id ?? null);

  if (!preview) notFound();
  if (preview.viewer) redirect(`/rooms/${preview.room.id}`);

  const viewerKind = profile ? "registered" : isGuest ? "guest" : "anonymous";

  return (
    <div className="app-atmosphere relative flex min-h-dvh flex-col">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between px-5 py-5 sm:px-8">
        <Brand href="/" />
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" /> Home
        </Link>
      </div>

      <div className="flex flex-1 items-center justify-center px-5 py-8">
        <div className="w-full max-w-md overflow-hidden rounded-3xl border border-border bg-card shadow-2xl">
          <div className="relative border-b border-border/70 bg-[#0d0f13] p-6">
            <div className="surface-grid pointer-events-none absolute inset-0 opacity-50" />
            <div className="relative">
              <div className="flex items-start justify-between gap-3">
                <Badge variant="secondary" className="gap-1.5">
                  <span className="size-1.5 rounded-full bg-primary" />
                  {preview.room.game_type === "in_between" ? "In-Between" : "Blackjack"}
                </Badge>
                <span className="font-mono text-[11px] font-bold tracking-[0.2em] text-muted-foreground">
                  {preview.room.code}
                </span>
              </div>
              <h1 className="mt-4 text-2xl font-bold tracking-tight">{preview.room.name}</h1>
              <p className="mt-1.5 text-sm text-muted-foreground">
                Hosted by {preview.owner?.display_name ?? "the dealer"}
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-3 text-[11px] font-semibold text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <Users className="size-3.5" /> {pluralize(preview.participantCount, "player")}
                </span>
                {preview.room.max_players ? <span>Max {preview.room.max_players}</span> : null}
                {preview.room.game_type === "in_between" && preview.room.pot_refill_cents ? (
                  <span>
                    {formatCents(Number(preview.room.pot_refill_cents), preview.room.currency_symbol)} pot
                    refill
                  </span>
                ) : null}
                {preview.hasPassword ? (
                  <span className="inline-flex items-center gap-1.5 text-gold">
                    <LockKeyhole className="size-3.5" /> Password
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-success">
                    <Radio className="size-3.5" /> No password
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="space-y-5 p-6">
            {preview.participants.length > 0 ? (
              <div>
                <p className="mb-2.5 text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
                  Already at the table
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {preview.participants.slice(0, 6).map((participant) => (
                    <span
                      key={participant.id}
                      className="inline-flex items-center gap-1.5 rounded-full border border-border bg-white/[0.025] py-1 pl-1 pr-2.5 text-[11px] font-semibold"
                    >
                      <PlayerAvatar
                        name={participant.display_name}
                        src={participant.avatar_url}
                        size="xs"
                      />
                      {participant.display_name}
                      {participant.is_guest ? (
                        <span className="text-[9px] uppercase text-muted-foreground">guest</span>
                      ) : null}
                    </span>
                  ))}
                  {preview.participants.length > 6 ? (
                    <span className="text-[11px] text-muted-foreground">
                      +{preview.participants.length - 6} more
                    </span>
                  ) : null}
                </div>
              </div>
            ) : null}

            {preview.room.status !== "open" ? (
              <div className="rounded-xl border border-danger/25 bg-danger/8 px-3 py-2.5 text-[13px] text-danger">
                This room is closed and no longer accepting players.
              </div>
            ) : (
              <JoinRoomPanel
                code={preview.room.code}
                hasPassword={preview.hasPassword}
                viewerKind={viewerKind}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
