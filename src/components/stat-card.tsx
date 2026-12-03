import { cn } from "@/lib/utils";

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = "neutral",
  className,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  icon?: React.ReactNode;
  tone?: "neutral" | "positive" | "negative" | "gold";
  className?: string;
}) {
  const tones = {
    neutral: "text-foreground",
    positive: "text-success",
    negative: "text-danger",
    gold: "text-gold",
  } as const;

  return (
    <div className={cn("rounded-2xl border border-border/80 bg-card p-4", className)}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-bold uppercase tracking-[0.13em] text-muted-foreground">
          {label}
        </p>
        {icon ? <span className="text-muted-foreground/60">{icon}</span> : null}
      </div>
      <div className={cn("numeral mt-2 text-xl font-bold tracking-tight", tones[tone])}>{value}</div>
      {hint ? <p className="mt-1 text-[11px] text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
