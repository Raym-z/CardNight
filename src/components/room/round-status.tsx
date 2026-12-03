import { Badge } from "@/components/ui/badge";
import type { RoundEntryStatus } from "@/lib/data/rooms";

export function entryStatusMeta(status: RoundEntryStatus): {
  label: string;
  variant: "default" | "secondary" | "success" | "danger" | "gold" | "outline";
} {
  switch (status) {
    case "awaiting_bet":
      return { label: "Awaiting bet", variant: "secondary" };
    case "bet_placed":
      return { label: "Bet confirmed", variant: "default" };
    case "submitted":
      return { label: "Submitted", variant: "gold" };
    case "verified":
      return { label: "Verified", variant: "success" };
    case "corrected":
      return { label: "Corrected", variant: "success" };
    case "voided":
      return { label: "Not settled", variant: "danger" };
  }
}

export function RoundEntryStatusBadge({ status }: { status: RoundEntryStatus }) {
  const meta = entryStatusMeta(status);
  return <Badge variant={meta.variant}>{meta.label}</Badge>;
}
