"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, Loader2, LockKeyhole, UserRoundPlus } from "lucide-react";
import { toast } from "sonner";

import { joinRoomAction } from "@/app/actions/rooms";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function JoinRoomPanel({
  code,
  hasPassword,
  viewerKind,
}: {
  code: string;
  hasPassword: boolean;
  viewerKind: "guest" | "registered" | "anonymous";
}) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const next = `/join/${code}`;

  async function join() {
    setPending(true);
    setError(null);
    const result = await joinRoomAction({ code, password: hasPassword ? password : undefined });
    if (!result.ok) {
      setError(result.error);
      setPending(false);
      return;
    }
    toast.success("You're in");
    router.push(`/rooms/${result.roomId}`);
  }

  return (
    <div className="space-y-4">
      {hasPassword ? (
        <div className="space-y-1.5">
          <Label htmlFor="room-password">
            <LockKeyhole className="size-3.5" /> Room password
          </Label>
          <Input
            id="room-password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Enter the password from the host"
            autoComplete="off"
          />
        </div>
      ) : null}

      {error ? (
        <p className="rounded-xl border border-danger/25 bg-danger/8 px-3 py-2.5 text-[13px] text-danger">
          {error}
        </p>
      ) : null}

      <Button size="lg" className="w-full" onClick={join} disabled={pending || (hasPassword && !password)}>
        {pending ? <Loader2 className="size-4 animate-spin" /> : <ArrowRight className="size-4" />}
        {pending
          ? "Joining…"
          : viewerKind === "guest"
            ? "Continue as guest"
            : viewerKind === "registered"
              ? "Join this room"
              : "Join as a guest"}
      </Button>

      {viewerKind === "anonymous" ? (
        <>
          <div className="flex items-center gap-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground/60">
            <span className="h-px flex-1 bg-border" /> or <span className="h-px flex-1 bg-border" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button asChild variant="outline">
              <Link href={`/login?next=${encodeURIComponent(next)}`}>Log in</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/register">
                <UserRoundPlus className="size-4" /> Register
              </Link>
            </Button>
          </div>
          <p className="text-center text-[11px] leading-relaxed text-muted-foreground">
            Guests get a random name and avatar. Join instantly — no account needed.
          </p>
        </>
      ) : null}

      {viewerKind === "guest" ? (
        <p className="text-center text-[11px] leading-relaxed text-muted-foreground">
          You&apos;ll join with a new funny name and avatar for this room.
        </p>
      ) : null}
    </div>
  );
}
