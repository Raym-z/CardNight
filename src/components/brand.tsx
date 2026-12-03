import Link from "next/link";
import { Spade } from "lucide-react";

import { cn } from "@/lib/utils";

export function Brand({
  href = "/dashboard",
  compact = false,
  className,
}: {
  href?: string;
  compact?: boolean;
  className?: string;
}) {
  return (
    <Link href={href} className={cn("group inline-flex items-center gap-2.5", className)}>
      <span className="grid size-8 place-items-center rounded-[10px] bg-primary text-primary-foreground shadow-[0_1px_0_rgba(255,255,255,0.35)_inset] transition-transform group-hover:-rotate-3">
        <Spade className="size-[17px] fill-current" strokeWidth={1.5} />
      </span>
      {!compact ? (
        <span className="text-[15px] font-extrabold tracking-tight">
          Card<span className="text-muted-foreground">Night</span>
        </span>
      ) : null}
    </Link>
  );
}
