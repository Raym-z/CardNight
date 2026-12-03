import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  CalendarClock,
  CircleDollarSign,
  History,
  Info,
  Spade,
  Users,
} from "lucide-react";

import { Balance } from "@/components/balance";
import { BalanceBoard } from "@/components/room/balance-board";
import { CancelSessionDialog } from "@/components/room/cancel-session-dialog";
import { DealerPanel } from "@/components/room/dealer-panel";
import { DealerReviewPanel } from "@/components/room/dealer-review-panel";
import { FinishSessionDialog } from "@/components/room/finish-session-dialog";
import { PlayerRoundPanel } from "@/components/room/player-round-panel";
import {
  ConnectionStatus,
  RoomConnectionProvider,
} from "@/components/room/room-connection";
import { RoundHistory } from "@/components/room/round-history";
import { SettlementView } from "@/components/room/settlement-view";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/auth";
import { getSessionDetails } from "@/lib/data/rooms";
import { formatDateTime, formatDuration, formatLongDate, pluralize } from "@/lib/format";

export default async function SessionPage({
  params,
}: {
  params: Promise<{ id: string; sessionId: string }>;
}) {
  const { id, sessionId } = await params;
  const { user } = await requireUser(`/rooms/${id}/session/${sessionId}`);
  const details = await getSessionDetails(sessionId, user.id);

  if (!details || details.session.room_id !== id || !details.viewer) notFound();

  const {
    session,
    room,
    standings,
    rounds,
    transactions,
    activeRound,
    settlement,
    viewerSessionParticipantId,
    isOwner,
    isDealer,
    canOperate,
  } = details;

  const isActive = session.status === "active";
  const isCompleted = session.status === "completed";
  const viewerStanding = standings.find(
    (standing) => standing.sessionParticipantId === viewerSessionParticipantId,
  );
  const viewerEntry =
    activeRound?.entries.find(
      (entry) => entry.sessionParticipantId === viewerSessionParticipantId,
    ) ?? null;
  const totalMoved = standings
    .filter((standing) => standing.balanceCents > 0)
    .reduce((sum, standing) => sum + standing.balanceCents, 0);

  return (
    <RoomConnectionProvider roomId={room.id} sessionId={session.id}>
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
                <Spade className="size-2.5 fill-current" /> Blackjack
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
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <ConnectionStatus />
            {isActive && isOwner ? (
              <>
                <FinishSessionDialog
                  sessionId={session.id}
                  standings={standings}
                  currencySymbol={room.currency_symbol}
                />
                <CancelSessionDialog sessionId={session.id} roomId={room.id} isOwner={isOwner} />
              </>
            ) : null}
            {!isActive ? (
              <Button asChild variant="outline" size="sm">
                <Link href={`/history?room=${room.id}`}>Open in history</Link>
              </Button>
            ) : null}
          </div>
        </div>
      </div>

      {isCompleted && settlement ? (
        <div className="grid gap-3 rounded-2xl border border-border/80 bg-card p-4 sm:grid-cols-3 sm:p-5">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
              Your result
            </p>
            <Balance cents={viewerStanding?.balanceCents ?? 0} symbol={room.currency_symbol} size="xl" />
          </div>
          <div className="sm:border-x sm:border-border/60 sm:px-5">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
              Moved on the night
            </p>
            <p className="numeral mt-1 text-3xl font-bold">
              {room.currency_symbol}
              {(totalMoved / 100).toLocaleString("en-US")}
            </p>
          </div>
          <div className="sm:pl-5">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
              Settlement
            </p>
            <p className="mt-1 text-sm font-semibold">
              {settlement.optimizedTransfers.length === 0
                ? "Everyone even"
                : `${pluralize(settlement.optimizedTransfers.length, "transfer")} to settle`}
            </p>
            <p className="text-[10px] text-muted-foreground">
              {settlement.status === "settled" ? "All confirmed" : "Tracking payments"}
            </p>
          </div>
        </div>
      ) : null}

      {isActive ? (
        <div className="grid gap-5 lg:grid-cols-[1.55fr_1fr]">
          <div className="space-y-4">
            <DealerPanel
              sessionId={session.id}
              activeRound={activeRound}
              standings={standings}
              isOwner={isOwner}
              isDealer={isDealer}
              currencySymbol={room.currency_symbol}
              roundCount={rounds.length}
            />

            {isDealer && activeRound ? (
              <DealerReviewPanel
                key={activeRound.id}
                round={activeRound}
                currencySymbol={room.currency_symbol}
              />
            ) : activeRound && viewerEntry ? (
              <PlayerRoundPanel
                key={`${viewerEntry.id}-${viewerEntry.revision}`}
                round={activeRound}
                entry={viewerEntry}
                currencySymbol={room.currency_symbol}
              />
            ) : (
              <div className="flex items-start gap-2 rounded-xl border border-border/70 bg-white/[0.02] px-3.5 py-3 text-[11px] leading-relaxed text-muted-foreground">
                <Info className="mt-0.5 size-3.5 shrink-0" />
                {activeRound
                  ? `${activeRound.dealerName} is running this round. Your seat is being prepared.`
                  : isOwner
                    ? "Assign a dealer to open the next round."
                    : "Waiting for the owner to assign a dealer."}
              </div>
            )}

            <BalanceBoard
              standings={standings}
              currencySymbol={room.currency_symbol}
              viewerSessionParticipantId={viewerSessionParticipantId}
              dealerSessionParticipantId={activeRound?.dealerSessionParticipantId ?? null}
              showBuyIn={room.starting_balance_cents > 0}
            />


            <div>
              <h2 className="mb-2 px-1 text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">
                Round ledger
              </h2>
              <RoundHistory
                rounds={rounds}
                transactions={transactions}
                canOperate={canOperate}
                currencySymbol={room.currency_symbol}
                sessionActive
              />
            </div>
          </div>

          <aside className="space-y-3">
            <div className="rounded-2xl border border-border/80 bg-card p-5">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                How it works
              </p>
              <ul className="mt-3 space-y-3 text-[11px] leading-relaxed text-muted-foreground">
                <li className="flex gap-2">
                  <span className="mt-1.5 size-1 shrink-0 rounded-full bg-primary" />
                  Confirm your bet, then submit your hand result. The dealer verifies every result.
                </li>
                <li className="flex gap-2">
                  <span className="mt-1.5 size-1 shrink-0 rounded-full bg-muted-foreground" />
                  Next Round writes only net results to the ledger. The dealer and limits carry over.
                </li>
                <li className="flex gap-2">
                  <span className="mt-1.5 size-1 shrink-0 rounded-full bg-muted-foreground" />
                  Finish the session to generate a consolidated settlement plan.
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
                  <dt className="text-muted-foreground">Rounds</dt>
                  <dd className="font-semibold">{rounds.length}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Your role</dt>
                  <dd className="font-semibold">
                    {isDealer ? "Dealer" : isOwner ? "Host" : "Player"}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Your balance</dt>
                  <dd>
                    <Balance
                      cents={viewerStanding?.balanceCents ?? 0}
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
              This session was cancelled and is excluded from lifetime stats. No settlement was
              generated.
            </div>
          ) : null}

          <BalanceBoard
            standings={standings}
            currencySymbol={room.currency_symbol}
            viewerSessionParticipantId={viewerSessionParticipantId}
            dealerSessionParticipantId={null}
            showBuyIn={room.starting_balance_cents > 0}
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

          <div>
            <h2 className="mb-2 px-1 text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">
              Round-by-round
            </h2>
            <RoundHistory
              rounds={rounds}
              transactions={transactions}
              canOperate={false}
              currencySymbol={room.currency_symbol}
              sessionActive={false}
            />
          </div>
        </div>
      )}
    </div>
    </RoomConnectionProvider>
  );
}
