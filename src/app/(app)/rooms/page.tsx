import Link from "next/link";
import { Compass, DoorOpen, Plus } from "lucide-react";

import { EmptyState } from "@/components/empty-state";
import { JoinCodeForm } from "@/components/forms/join-code-form";
import { PageHeader } from "@/components/page-header";
import { RoomCard } from "@/components/room-card";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/auth";
import { getPublicRooms, getRoomsForUser } from "@/lib/data/rooms";

export const metadata = { title: "Rooms" };

export default async function RoomsPage() {
  const { user, profile } = await requireUser();
  const [rooms, publicRooms] = await Promise.all([
    getRoomsForUser(user.id),
    profile ? getPublicRooms(user.id) : Promise.resolve([]),
  ]);

  const live = rooms.filter((room) => room.activeSessionId);
  const idle = rooms.filter((room) => !room.activeSessionId);

  return (
    <div className="space-y-7">
      <PageHeader
        eyebrow="Rooms"
        title="Your tables"
        description="Every room keeps its own players, sessions, and running balances."
        action={
          profile ? (
            <Button asChild size="lg">
              <Link href="/rooms/new">
                <Plus className="size-4" /> Create room
              </Link>
            </Button>
          ) : (
            <Button asChild size="lg" variant="secondary">
              <Link href="/register">Register to host</Link>
            </Button>
          )
        }
      />

      <div className="rounded-2xl border border-border/80 bg-card p-4 sm:p-5">
        <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-bold">Joining a room?</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Enter the code your host shared, or open their invite link.
            </p>
          </div>
          <div className="w-full sm:max-w-xs">
            <JoinCodeForm />
          </div>
        </div>
      </div>

      {live.length > 0 ? (
        <section>
          <div className="mb-3 flex items-center gap-2">
            <span className="live-dot size-1.5 rounded-full bg-primary" />
            <h2 className="text-[15px] font-bold">Live now</h2>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {live.map((summary) => (
              <RoomCard key={summary.room.id} summary={summary} />
            ))}
          </div>
        </section>
      ) : null}

      <section>
        <h2 className="mb-3 text-[15px] font-bold">
          {live.length > 0 ? "Other rooms" : "Your rooms"}
        </h2>
        {idle.length === 0 && live.length === 0 ? (
          <EmptyState
            icon={<DoorOpen className="size-5" />}
            title="You haven't joined a room yet"
            description={
              profile
                ? "Create a private room for your group, or join one with an invite code."
                : "Ask a friend for their invite link. Guest players can join in one tap."
            }
            action={
              profile ? (
                <Button asChild>
                  <Link href="/rooms/new">
                    <Plus className="size-4" /> Create your first room
                  </Link>
                </Button>
              ) : undefined
            }
          />
        ) : idle.length === 0 ? (
          <p className="rounded-2xl border border-border/70 bg-card px-4 py-6 text-center text-xs text-muted-foreground">
            Everything you&apos;re in is currently live.
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {idle.map((summary) => (
              <RoomCard key={summary.room.id} summary={summary} />
            ))}
          </div>
        )}
      </section>

      {profile && publicRooms.length > 0 ? (
        <section className="border-t border-border/60 pt-6">
          <div className="mb-3 flex items-center gap-2">
            <Compass className="size-4 text-muted-foreground" />
            <h2 className="text-[15px] font-bold">Public rooms</h2>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {publicRooms.map((summary) => (
              <RoomCard key={summary.room.id} summary={summary} />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
