"use client";

import Link from "next/link";
import { Wallet } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CURRENCY_CODES, type CurrencyCode } from "@/lib/finance/currency";

export function DashboardCurrencyMenu({ currency }: { currency: CurrencyCode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          aria-label={`Change currency, currently ${currency}`}
          className="border-border bg-white/[0.03] text-muted-foreground hover:text-foreground"
        >
          <Wallet className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>Lifetime currency</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {CURRENCY_CODES.map((code) => (
          <DropdownMenuItem key={code} asChild>
            <Link
              href={`/dashboard?currency=${code}`}
              className="flex items-center justify-between gap-4"
            >
              <span>{code}</span>
              {code === currency ? (
                <span className="text-[10px] font-bold uppercase tracking-wider text-primary">
                  Current
                </span>
              ) : null}
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
