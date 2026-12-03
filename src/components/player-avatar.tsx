import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { resolveAvatar } from "@/lib/avatars";
import { initials } from "@/lib/format";
import { cn } from "@/lib/utils";

const sizeClasses = {
  xs: "size-6 text-[9px]",
  sm: "size-8 text-[10px]",
  md: "size-10 text-xs",
  lg: "size-12 text-sm",
  xl: "size-16 text-lg",
  "2xl": "size-20 text-xl",
} as const;

export function PlayerAvatar({
  name,
  src,
  size = "md",
  className,
  ring = false,
}: {
  name: string;
  src?: string | null;
  size?: keyof typeof sizeClasses;
  className?: string;
  ring?: boolean;
}) {
  return (
    <Avatar
      className={cn(
        sizeClasses[size],
        "border border-white/10 bg-secondary",
        ring && "ring-2 ring-primary/50 ring-offset-2 ring-offset-background",
        className,
      )}
    >
      <AvatarImage src={resolveAvatar(name, src)} alt={name} loading="lazy" />
      <AvatarFallback className="bg-secondary font-bold text-muted-foreground">
        {initials(name)}
      </AvatarFallback>
    </Avatar>
  );
}
