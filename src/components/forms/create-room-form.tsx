"use client";

import { useActionState } from "react";
import { AlertCircle, ArrowRight, Loader2 } from "lucide-react";

import { createRoomAction } from "@/app/actions/rooms";
import { initialFormState } from "@/lib/action-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CURRENCY_OPTIONS, DEFAULT_CURRENCY } from "@/lib/finance/currency";

export function CreateRoomForm() {
  const [state, formAction, pending] = useActionState(createRoomAction, initialFormState);

  return (
    <form action={formAction} className="space-y-5">
      {state.error ? (
        <div className="flex items-start gap-2 rounded-xl border border-danger/25 bg-danger/8 px-3 py-2.5 text-[13px] text-danger">
          <AlertCircle className="mt-0.5 size-4 shrink-0" /> {state.error}
        </div>
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor="name">Room name</Label>
        <Input
          id="name"
          name="name"
          placeholder="Friday Night Gambling"
          maxLength={50}
          required
          autoFocus
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="currencySymbol">Currency</Label>
          <Select name="currencySymbol" defaultValue={DEFAULT_CURRENCY}>
            <SelectTrigger id="currencySymbol">
              <SelectValue placeholder="Choose a currency" />
            </SelectTrigger>
            <SelectContent>
              {CURRENCY_OPTIONS.map((currency) => (
                <SelectItem key={currency.value} value={currency.value}>
                  {currency.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p id="currency-hint" className="text-[11px] text-muted-foreground">
            Used next to every amount in this room.
          </p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="startingBalance">Starting stack (optional)</Label>
          <Input
            id="startingBalance"
            name="startingBalance"
            inputMode="decimal"
            placeholder="0"
            defaultValue="0"
          />
          <p className="text-[11px] text-muted-foreground">
            Shown as the buy-in. Net balances still start at zero.
          </p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="maxPlayers">Max players (optional)</Label>
          <Input
            id="maxPlayers"
            name="maxPlayers"
            type="number"
            min={2}
            max={20}
            placeholder="No limit"
          />
        </div>
        <div className="space-y-1.5">
          <Label>Visibility</Label>
          <Select name="visibility" defaultValue="private">
            <SelectTrigger>
              <SelectValue placeholder="Private" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="private">Private — invite only</SelectItem>
              <SelectItem value="public">Public — discoverable</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="password">Room password (optional)</Label>
        <Input
          id="password"
          name="password"
          type="password"
          placeholder="Leave empty for no password"
          autoComplete="new-password"
        />
        <p className="text-[11px] text-muted-foreground">
          Players must enter this before joining from an invite link.
        </p>
      </div>

      <div className="rounded-xl border border-border/70 bg-white/[0.02] px-3.5 py-3 text-[11px] leading-relaxed text-muted-foreground">
        You&apos;ll get a shareable invite link and an eight-character room code after creating the
        room.
      </div>

      <Button type="submit" size="lg" className="w-full" disabled={pending}>
        {pending ? <Loader2 className="size-4 animate-spin" /> : null}
        {pending ? "Creating room…" : "Create room"}
        {!pending ? <ArrowRight className="size-4" /> : null}
      </Button>
    </form>
  );
}
