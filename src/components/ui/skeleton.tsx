import { cn } from "@/lib/utils";

function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn("animate-pulse rounded-lg bg-white/[0.055]", className)}
      aria-hidden="true"
      {...props}
    />
  );
}

export { Skeleton };
