import Link from "next/link";
import {
  ArrowLeft,
  CalendarClock,
  CircleDollarSign,
  Coins,
  History,
  Info,
  Layers,
  Users,
} from "lucide-react";

import { Balance } from "@/components/balance";
import { BalanceBoard } from "@/components/room/balance-board";
import { CancelSessionDialog } from "@/components/room/cancel-session-dialog";
import { InBetweenActivity } from "@/components/room/in-between-activity";
import { InBetweenGameBoard } from "@/components/room/in-between-game-board";
import { ConnectionStatus, RoomConnectionProvider } from "@/components/room/room-connection";
import { SettlementView } from "@/components/room/settlement-view";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { InBetweenDetails } from "@/lib/data/in-between";
import type { SessionDetails } from "@/lib/data/rooms";
import { formatCents } from "@/lib/finance/money";
import { formatDateTime, formatDuration, formatLongDate, pluralize } from "@/lib/format";

export function InBetweenSessionView({
  details,
  inBetween,
}: {
  details: SessionDetails;
  inBetween: InBetweenDetails;
}) {
  const { session, room, standings, settlement, viewerSessionParticipantId, isOwner } = details;
  const isActive = session.status === "active";
  const isCompleted = session.status === "completed";
  const viewerSeat = inBetween.viewerSeat;
  const lastTurn = inBetween.turns.find((turn) => !turn.reversedAt) ?? null;

  const body = (
    <div className="space-y-5 pb-8">
      <div>
        <Link
          href={`/rooms/${room.id}`}
          className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" /> Back to room
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary" className="gap-1">
                <Layers className="size-2.5" /> In-Between
              </Badge>
              {isActive ? (
                <Badge variant="live" className="gap-1.5">
                  <span className="live-dot size-1.5 rounded-full bg-primary" /> Live
                </Badge>
              ) : isCompleted ? (
                <Badge variant="success">Completed</Badge>
              ) : (
                <Badge variant="danger">Cancelled</Badge>
              )}
              <span className="font-mono text-[10px] font-bold tracking-[0.16em] text-muted-foreground">
                SESSION #{session.session_number}
              </span>
            </div>
            <h1 className="mt-2 truncate text-2xl font-bold tracking-tight sm:text-3xl">
              {room.name}
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <CalendarClock className="size-3.5" /> {formatLongDate(session.started_at)}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <History className="size-3.5" /> {formatDuration(session.started_at, session.ended_at)}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Users className="size-3.5" /> {pluralize(standings.length, "player")}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CircleDollarSign className="size-3.5" /> {room.currency_symbol} currency
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Coins className="size-3.5" /> {formatCents(inBetween.refillCents, room.currency_symbol)} refill
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <ConnectionStatus />
            {!isActive ? (
              <Button asChild variant="outline" size="sm">
                <Link href={`/history?room=${room.id}`}>Open in history</Link>
              </Button>
            ) : null}
            {isActive && isOwner ? (
              <CancelSessionDialog sessionId={session.id} roomId={room.id} isOwner={isOwner} />
            ) : null}
          </div>
        </div>
      </div>

      {isActive ? (
        <div className="grid gap-5 lg:grid-cols-[1.55fr_1fr]">
          <div className="space-y-4">
            <InBetweenGameBoard
              sessionId={session.id}
              currencySymbol={room.currency_symbol}
              refillCents={inBetween.refillCents}
              seats={inBetween.seats}
              activePot={inBetween.activePot}
              currentTurnParticipantId={inBetween.currentTurnParticipantId}
              viewerSeatId={viewerSeat?.sessionParticipantId ?? null}
              isOwner={isOwner}
              lastTurn={lastTurn}
            />

            <InBetweenActivity
              entries={inBetween.entries}
              turns={inBetween.turns}
              currencySymbol={room.currency_symbol}
            />
          </div>

          <aside className="space-y-3">
            <div className="rounded-2xl border border-border/80 bg-card p-5">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                Live standings
              </p>
              <div className="mt-3 space-y-2">
                {[...inBetween.seats]
                  .sort((a, b) => b.netCents - a.netCents)
                  .map((seat) => (
                    <div
                      key={seat.sessionParticipantId}
                      className="flex items-center justify-between gap-3 rounded-lg border border-border/60 px-2.5 py-2"
                    >
                      <span className="truncate text-xs font-semibold">{seat.displayName}</span>
                      <Balance cents={seat.netCents} symbol={room.currency_symbol} size="sm" />
                    </div>
                  ))}
              </div>
            </div>

            <div className="rounded-2xl border border-border/80 bg-card p-5">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                How it works
              </p>
              <ul className="mt-3 space-y-3 text-[11px] leading-relaxed text-muted-foreground">
                <li className="flex gap-2">
                  <span className="mt-1.5 size-1 shrink-0 rounded-full bg-primary" />
                  Everyone in the pot pays the refill. Players take turns clockwise.
                </li>
                <li className="flex gap-2">
                  <span className="mt-1.5 size-1 shrink-0 rounded-full bg-muted-foreground" />
                  A winning bet takes from the pot. A losing bet adds to it. Bets cannot exceed the
                  pot.
                </li>
                <li className="flex gap-2">
                  <span className="mt-1.5 size-1 shrink-0 rounded-full bg-muted-foreground" />
                  Sit out to leave the next pot. Rejoin before the next collection to play again.
                </li>
                <li className="flex gap-2">
                  <span className="mt-1.5 size-1 shrink-0 rounded-full bg-muted-foreground" />
                  End game refunds a bet-free pot and generates the optimized settlement.
                </li>
              </ul>
            </div>

            <div className="rounded-2xl border border-border/80 bg-card p-5">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                Session details
              </p>
              <dl className="mt-3 space-y-2.5 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Started</dt>
                  <dd className="text-right font-semibold">{formatDateTime(session.started_at)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Pots played</dt>
                  <dd className="font-semibold">{inBetween.pots.length}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Your balance</dt>
                  <dd>
                    <Balance
                      cents={viewerSeat?.netCents ?? 0}
                      symbol={room.currency_symbol}
                      size="sm"
                    />
                  </dd>
                </div>
              </dl>
            </div>
          </aside>
        </div>
      ) : (
        <div className="space-y-5">
          {session.status === "cancelled" ? (
            <div className="rounded-2xl border border-danger/20 bg-danger/[0.05] px-4 py-3 text-[13px] text-danger">
              This In-Between game was cancelled. No settlement was generated.
            </div>
          ) : null}

          <BalanceBoard
            standings={standings}
            currencySymbol={room.currency_symbol}
            viewerSessionParticipantId={viewerSessionParticipantId}
            dealerSessionParticipantId={null}
            showBuyIn={false}
            final={!isActive}
          />

          {isCompleted && settlement ? (
            <SettlementView
              settlement={settlement}
              standings={standings}
              viewerSessionParticipantId={viewerSessionParticipantId}
              currencySymbol={room.currency_symbol}
            />
          ) : null}

          <InBetweenActivity
            entries={inBetween.entries}
            turns={inBetween.turns}
            currencySymbol={room.currency_symbol}
          />

          <div className="flex items-start gap-2 rounded-xl border border-border/70 bg-white/[0.02] px-3.5 py-3 text-[11px] leading-relaxed text-muted-foreground">
            <Info className="mt-0.5 size-3.5 shrink-0" />
            The pot is a virtual bank. Every player&apos;s net result is settled with the transfer plan
            above.
          </div>
        </div>
      )}
    </div>
  );

  return (
    <RoomConnectionProvider roomId={room.id} sessionId={session.id}>
      {body}
    </RoomConnectionProvider>
  );
}
