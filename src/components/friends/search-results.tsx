"use client";

import { useState } from "react";
import { ArrowRight, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";

import { sendFriendRequestAction } from "@/app/actions/friends";
import { toast } from "sonner";

import { PlayerAvatar } from "@/components/player-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

type Result = {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  relationship: "friend" | "outgoing" | "incoming" | "none";
};

export function SearchResults({ results }: { results: Result[] }) {
  const router = useRouter();
  const [pendingId, setPendingId] = useState<string | null>(null);

  async function add(result: Result) {
    setPendingId(result.id);
    const response = await sendFriendRequestAction(result.id);
    setPendingId(null);
    if (!response.ok) {
      toast.error(response.error);
      return;
    }
    toast.success(result.relationship === "incoming" ? "Friend request accepted" : "Friend request sent");
    router.refresh();
  }

  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {results.map((result) => (
        <div
          key={result.id}
          className="flex items-center gap-3 rounded-xl border border-border/70 bg-card px-3 py-2.5"
        >
          <PlayerAvatar name={result.displayName} src={result.avatarUrl} size="md" />
          <p className="min-w-0 flex-1 truncate text-[13px] font-semibold">{result.displayName}</p>
          {result.relationship === "friend" ? (
            <Badge variant="secondary">Friend</Badge>
          ) : result.relationship === "outgoing" ? (
            <Badge variant="outline">Requested</Badge>
          ) : (
            <Button
              size="sm"
              variant={result.relationship === "incoming" ? "default" : "secondary"}
              onClick={() => add(result)}
              disabled={pendingId === result.id}
            >
              {pendingId === result.id ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : result.relationship === "incoming" ? (
                "Accept"
              ) : (
                <>
                  Add <ArrowRight className="size-3.5" />
                </>
              )}
            </Button>
          )}
        </div>
      ))}
    </div>
  );
}
