"use client";

import { useActionState, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, Settings2 } from "lucide-react";
import { toast } from "sonner";

import { updateRoomAction } from "@/app/actions/rooms";
import { initialFormState } from "@/lib/action-state";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  CURRENCY_OPTIONS,
  DEFAULT_CURRENCY,
  isCurrencyCode,
} from "@/lib/finance/currency";

export function RoomSettingsDialog({
  roomId,
  name,
  currencySymbol,
  gameType,
  potRefillCents,
  startingBalanceCents,
  maxPlayers,
  visibility,
  hasPassword,
}: {
  roomId: string;
  name: string;
  currencySymbol: string;
  gameType: "blackjack" | "in_between";
  potRefillCents: number | null;
  startingBalanceCents: number;
  maxPlayers: number | null;
  visibility: "private" | "public";
  hasPassword: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(updateRoomAction, initialFormState);
  const currentCurrency = isCurrencyCode(currencySymbol) ? currencySymbol : DEFAULT_CURRENCY;

  useEffect(() => {
    if (state.success) {
      toast.success(state.success);
      setOpen(false);
    }
  }, [state.success]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Settings2 className="size-3.5" /> Settings
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Room settings</DialogTitle>
          <DialogDescription>
            New settings apply immediately. The starting stack only affects future sessions.
          </DialogDescription>
        </DialogHeader>

        <form action={formAction} className="space-y-4">
          <input type="hidden" name="roomId" value={roomId} />
          <input type="hidden" name="gameType" value={gameType} />

          {state.error ? (
            <div className="flex items-start gap-2 rounded-xl border border-danger/25 bg-danger/8 px-3 py-2.5 text-[13px] text-danger">
              <AlertCircle className="mt-0.5 size-4 shrink-0" /> {state.error}
            </div>
          ) : null}
          {state.success ? (
            <div className="flex items-start gap-2 rounded-xl border border-success/25 bg-success/8 px-3 py-2.5 text-[13px] text-success">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0" /> {state.success}
            </div>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="room-name">Room name</Label>
            <Input id="room-name" name="name" defaultValue={name} maxLength={50} required />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="room-currency">Currency</Label>
              <Select name="currencySymbol" defaultValue={currentCurrency}>
                <SelectTrigger id="room-currency">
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
            </div>
            {gameType === "in_between" ? (
              <div className="space-y-1.5">
                <Label htmlFor="room-refill">Pot refill per player</Label>
                <Input
                  id="room-refill"
                  name="potRefill"
                  inputMode="decimal"
                  defaultValue={((potRefillCents ?? 0) / 100).toString()}
                  required
                />
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label htmlFor="room-starting">Starting stack</Label>
                <Input
                  id="room-starting"
                  name="startingBalance"
                  inputMode="decimal"
                  defaultValue={(startingBalanceCents / 100).toString()}
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="room-max">Max players</Label>
              <Input
                id="room-max"
                name="maxPlayers"
                type="number"
                min={2}
                max={20}
                defaultValue={maxPlayers ?? ""}
                placeholder="No limit"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Visibility</Label>
              <Select name="visibility" defaultValue={visibility}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="private">Private</SelectItem>
                  <SelectItem value="public">Public</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="room-password">
              {hasPassword ? "New password (leave blank to keep)" : "Add a password (optional)"}
            </Label>
            <Input
              id="room-password"
              name="password"
              type="password"
              autoComplete="new-password"
              placeholder={hasPassword ? "Unchanged" : "No password"}
            />
          </div>

          {hasPassword ? (
            <label className="flex items-center justify-between gap-3 rounded-xl border border-border/70 px-3 py-2.5">
              <span className="text-xs font-semibold">Remove room password</span>
              <Switch name="removePassword" />
            </label>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 className="size-4 animate-spin" /> : null}
              {pending ? "Saving…" : "Save settings"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
