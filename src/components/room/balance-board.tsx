import { Spade } from "lucide-react";

import { Balance } from "@/components/balance";
import { PlayerAvatar } from "@/components/player-avatar";
import { Badge } from "@/components/ui/badge";
import { formatCents } from "@/lib/finance/money";
import type { SessionStanding } from "@/lib/data/rooms";
import { cn } from "@/lib/utils";

export function BalanceBoard({
  standings,
  currencySymbol,
  viewerSessionParticipantId,
  dealerSessionParticipantId,
  showBuyIn = false,
  final = false,
}: {
  standings: SessionStanding[];
  currencySymbol: string;
  viewerSessionParticipantId: string | null;
  dealerSessionParticipantId: string | null;
  showBuyIn?: boolean;
  final?: boolean;
}) {
  const sorted = [...standings].sort(
    (a, b) => b.balanceCents - a.balanceCents || a.displayName.localeCompare(b.displayName),
  );
  const total = standings.reduce((sum, standing) => sum + standing.balanceCents, 0);

  return (
    <div className="overflow-hidden rounded-2xl border border-border/80 bg-card">
      <div className="flex items-center justify-between border-b border-border/70 px-4 py-3.5 sm:px-5">
        <div>
          <h2 className="text-sm font-bold">{final ? "Final balances" : "Live balances"}</h2>
          <p className="text-[10px] text-muted-foreground">
            {final ? "Snapshot at session close" : "Updates for everyone at the table"}
          </p>
        </div>
        <Badge variant={total === 0 ? "success" : "danger"} className="numeral">
          Sum {formatCents(total, currencySymbol)}
        </Badge>
      </div>

      <div className="divide-y divide-border/50">
        {sorted.map((standing, index) => {
          const isViewer = standing.sessionParticipantId === viewerSessionParticipantId;
          const isDealer = standing.sessionParticipantId === dealerSessionParticipantId;
          const details: string[] = [];
          if (isDealer) details.push("Dealing this round");
          else if (standing.isGuest) details.push("Guest player");
          if (showBuyIn && standing.startingBalanceCents > 0) {
            details.push(
              `${formatCents(standing.startingBalanceCents, currencySymbol)} stack`,
            );
          }
          const description = details.join(" · ");
          return (
            <div
              key={standing.sessionParticipantId}
              className={cn(
                "flex items-center gap-3 px-4 py-3 sm:px-5",
                isViewer && "bg-primary/[0.035]",
              )}
            >
              <span className="numeral w-4 text-center text-[11px] font-bold text-muted-foreground/60">
                {index + 1}
              </span>
              <div className="relative">
                <PlayerAvatar
                  name={standing.displayName}
                  src={standing.avatarUrl}
                  size="md"
                  ring={isDealer}
                />
                {isDealer ? (
                  <span className="absolute -bottom-1 -right-1 grid size-4 place-items-center rounded-full border-2 border-card bg-primary text-primary-foreground">
                    <Spade className="size-2 fill-current" />
                  </span>
                ) : null}
              </div>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 truncate text-[13px] font-semibold sm:text-sm">
                  {standing.displayName}
                  {isViewer ? (
                    <span className="text-[9px] font-bold uppercase tracking-wide text-primary">you</span>
                  ) : null}
                  {standing.isGuest ? (
                    <span className="text-[9px] font-semibold uppercase tracking-wide text-muted-foreground">
                      guest
                    </span>
                  ) : null}
                </p>
                {description ? (
                  <p className="text-[10px] text-muted-foreground">{description}</p>
                ) : null}
              </div>
              <Balance
                cents={standing.balanceCents}
                symbol={currencySymbol}
                size="lg"
                className="text-base sm:text-xl"
              />
            </div>
          );
        })}
      </div>

      <div className="flex items-center justify-between border-t border-border/70 bg-white/[0.015] px-4 py-2.5 text-[10px] text-muted-foreground sm:px-5">
        <span>{standings.length} players</span>
        <span>Zero-sum ledger · balances never drift</span>
      </div>
    </div>
  );
}
