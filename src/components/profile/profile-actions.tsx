"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, Loader2, Pencil, UserMinus, UserPlus } from "lucide-react";
import { toast } from "sonner";

import {
  cancelFriendRequestAction,
  removeFriendAction,
  sendFriendRequestAction,
} from "@/app/actions/friends";
import { Button } from "@/components/ui/button";

export function ProfileActions({
  profileId,
  displayName,
  isSelf,
  isFriend,
  pendingDirection,
  pendingRequestId,
}: {
  profileId: string;
  displayName: string;
  isSelf: boolean;
  isFriend: boolean;
  pendingDirection: "incoming" | "outgoing" | null;
  pendingRequestId: string | null;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function run(action: () => Promise<{ ok: boolean; error?: string }>, success: string) {
    setPending(true);
    const result = await action();
    setPending(false);
    if (!result.ok) {
      toast.error(result.error ?? "Something went wrong");
      return;
    }
    toast.success(success);
    router.refresh();
  }

  if (isSelf) {
    return (
      <Button asChild variant="outline" size="sm">
        <Link href="/settings">
          <Pencil className="size-3.5" /> Edit profile
        </Link>
      </Button>
    );
  }

  if (isFriend) {
    return (
      <Button
        variant="ghost"
        size="sm"
        disabled={pending}
        onClick={() =>
          run(
            () => removeFriendAction(profileId),
            "Friend removed",
          )
        }
      >
        {pending ? <Loader2 className="size-3.5 animate-spin" /> : <UserMinus className="size-3.5" />}
        Remove friend
      </Button>
    );
  }

  if (pendingDirection === "outgoing" && pendingRequestId) {
    return (
      <Button
        variant="outline"
        size="sm"
        disabled={pending}
        onClick={() => run(() => cancelFriendRequestAction(pendingRequestId), "Request cancelled")}
      >
        {pending ? <Loader2 className="size-3.5 animate-spin" /> : null} Request sent
      </Button>
    );
  }

  return (
    <Button
      size="sm"
      disabled={pending}
      onClick={() =>
        run(
          () => sendFriendRequestAction(profileId),
          pendingDirection === "incoming" ? "Friend request accepted" : `Friend request sent to ${displayName}`,
        )
      }
    >
      {pending ? (
        <Loader2 className="size-3.5 animate-spin" />
      ) : pendingDirection === "incoming" ? (
        <Check className="size-3.5" />
      ) : (
        <UserPlus className="size-3.5" />
      )}
      {pendingDirection === "incoming" ? "Accept request" : "Add friend"}
    </Button>
  );
}
