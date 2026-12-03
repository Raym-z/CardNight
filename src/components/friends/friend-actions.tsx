"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, Loader2, UserMinus, UserRound, X } from "lucide-react";
import { toast } from "sonner";

import {
  cancelFriendRequestAction,
  removeFriendAction,
  respondFriendRequestAction,
} from "@/app/actions/friends";
import { PlayerAvatar } from "@/components/player-avatar";
import { Button } from "@/components/ui/button";
import { formatCents } from "@/lib/finance/money";

type Person = {
  id: string;
  displayName: string;
  avatarUrl: string | null;
};

export function IncomingRequestActions({ requestId }: { requestId: string }) {
  const router = useRouter();
  const [pending, setPending] = useState<"accept" | "reject" | null>(null);

  async function respond(accept: boolean) {
    setPending(accept ? "accept" : "reject");
    const result = await respondFriendRequestAction(requestId, accept);
    setPending(null);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(accept ? "Friend added" : "Request declined");
    router.refresh();
  }

  return (
    <div className="flex gap-1.5">
      <Button size="sm" onClick={() => respond(true)} disabled={Boolean(pending)}>
        {pending === "accept" ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
        Accept
      </Button>
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label="Decline"
        onClick={() => respond(false)}
        disabled={Boolean(pending)}
      >
        {pending === "reject" ? <Loader2 className="size-3.5 animate-spin" /> : <X className="size-3.5" />}
      </Button>
    </div>
  );
}

export function OutgoingRequestActions({ requestId }: { requestId: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function cancel() {
    setPending(true);
    const result = await cancelFriendRequestAction(requestId);
    setPending(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    router.refresh();
  }

  return (
    <Button size="sm" variant="ghost" onClick={cancel} disabled={pending}>
      {pending ? <Loader2 className="size-3.5 animate-spin" /> : <X className="size-3.5" />} Cancel
    </Button>
  );
}

export function FriendCard({
  person,
  netCents,
  sessionsPlayed,
}: {
  person: Person;
  netCents: number;
  sessionsPlayed: number;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function remove() {
    if (!window.confirm(`Remove ${person.displayName} from your friends?`)) return;
    setPending(true);
    const result = await removeFriendAction(person.id);
    setPending(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success("Friend removed");
    router.refresh();
  }

  return (
    <div className="group rounded-2xl border border-border/80 bg-card p-3.5 transition-colors hover:border-white/15">
      <div className="flex items-center gap-3">
        <Link href={`/profile/${person.id}`}>
          <PlayerAvatar name={person.displayName} src={person.avatarUrl} size="lg" />
        </Link>
        <div className="min-w-0 flex-1">
          <Link
            href={`/profile/${person.id}`}
            className="block truncate text-sm font-bold hover:text-primary"
          >
            {person.displayName}
          </Link>
          <p className="text-[10px] text-muted-foreground">{sessionsPlayed} completed sessions</p>
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between border-t border-border/60 pt-3">
        <span
          className={`numeral text-sm font-bold ${
            netCents > 0 ? "text-success" : netCents < 0 ? "text-danger" : "text-muted-foreground"
          }`}
        >
          {netCents > 0 ? "+" : netCents < 0 ? "−" : ""}
          {formatCents(Math.abs(netCents))}
        </span>
        <div className="flex gap-1">
          <Button asChild size="icon-sm" variant="ghost" aria-label="View profile">
            <Link href={`/profile/${person.id}`}>
              <UserRound className="size-3.5" />
            </Link>
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Remove friend"
            onClick={remove}
            disabled={pending}
          >
            {pending ? <Loader2 className="size-3.5 animate-spin" /> : <UserMinus className="size-3.5" />}
          </Button>
        </div>
      </div>
    </div>
  );
}
