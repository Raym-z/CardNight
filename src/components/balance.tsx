import { DEFAULT_CURRENCY } from "@/lib/finance/currency";
import { formatCents, formatSignedCents } from "@/lib/finance/money";
import { cn } from "@/lib/utils";

export function Balance({
  cents,
  symbol = DEFAULT_CURRENCY,
  signed = true,
  className,
  size = "md",
}: {
  cents: number;
  symbol?: string;
  signed?: boolean;
  className?: string;
  size?: "sm" | "md" | "lg" | "xl" | "hero";
}) {
  const tone = cents > 0 ? "text-success" : cents < 0 ? "text-danger" : "text-muted-foreground";
  const sizes = {
    sm: "text-sm",
    md: "text-[15px]",
    lg: "text-xl",
    xl: "text-3xl",
    hero: "text-5xl sm:text-6xl",
  } as const;

  return (
    <span className={cn("numeral font-bold tracking-tight", sizes[size], tone, className)}>
      {signed ? formatSignedCents(cents, symbol) : formatCents(cents, symbol)}
    </span>
  );
}
