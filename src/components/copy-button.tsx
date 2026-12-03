"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";

export function CopyButton({
  value,
  label = "Copy",
  className,
  variant = "icon",
}: {
  value: string;
  label?: string;
  className?: string;
  variant?: "icon" | "button";
}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast.success("Copied to clipboard");
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Could not copy");
    }
  }

  if (variant === "button") {
    return (
      <button
        type="button"
        onClick={copy}
        className={cn(
          "inline-flex h-10 items-center gap-2 rounded-xl border border-border px-3.5 text-sm font-semibold transition-colors hover:bg-white/[0.04]",
          className,
        )}
      >
        {copied ? <Check className="size-4 text-success" /> : <Copy className="size-4" />}
        {copied ? "Copied" : label}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={copy}
      aria-label={label}
      className={cn(
        "grid size-8 place-items-center rounded-lg border border-border text-muted-foreground transition-colors hover:bg-white/[0.04] hover:text-foreground",
        className,
      )}
    >
      {copied ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
    </button>
  );
}
