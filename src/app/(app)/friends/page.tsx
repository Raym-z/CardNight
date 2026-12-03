import Link from "next/link";
import { Inbox, Search, Trophy, UserPlus, Users } from "lucide-react";

import { EmptyState } from "@/components/empty-state";
import {
  FriendCard,
  IncomingRequestActions,
  OutgoingRequestActions,
} from "@/components/friends/friend-actions";
import { SearchResults } from "@/components/friends/search-results";
import { PageHeader } from "@/components/page-header";
import { PlayerAvatar } from "@/components/player-avatar";
import { StatCard } from "@/components/stat-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requireProfile } from "@/lib/auth";
import { getFriendsData, searchProfiles } from "@/lib/data/stats";
import { formatDate } from "@/lib/format";

export const metadata = { title: "Friends" };

export default async function FriendsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { profile } = await requireProfile("/friends");
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q : "";
  const [data, searchResults] = await Promise.all([
    getFriendsData(profile.id),
    query.trim().length >= 2 ? searchProfiles(profile.id, query) : Promise.resolve([]),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Friends"
        title="Your card-night circle"
        description="Add the people you actually play with. Compare lifetime results and spot the easy targets."
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Friends" value={data.friends.length} icon={<Users className="size-4" />} />
        <StatCard
          label="Incoming requests"
          value={data.incoming.length}
          tone={data.incoming.length > 0 ? "gold" : "neutral"}
          icon={<Inbox className="size-4" />}
        />
        <StatCard
          label="Sent requests"
          value={data.outgoing.length}
          icon={<UserPlus className="size-4" />}
        />
      </div>

      <section className="rounded-2xl border border-border/80 bg-card p-4 sm:p-5">
        <div className="flex items-center gap-2">
          <Search className="size-4 text-muted-foreground" />
          <h2 className="text-sm font-bold">Find players</h2>
        </div>
        <form method="get" className="mt-3 flex flex-col gap-2 sm:flex-row">
          <Input
            name="q"
            defaultValue={query}
            placeholder="Search by display name…"
            minLength={2}
            className="flex-1"
          />
          <Button type="submit" variant="secondary">
            Search
          </Button>
        </form>

        {query.trim().length >= 2 ? (
          <div className="mt-4">
            {searchResults.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-xs text-muted-foreground">
                No players found for “{query}”.
              </p>
            ) : (
              <SearchResults results={searchResults} />
            )}
          </div>
        ) : null}
      </section>

      {data.incoming.length > 0 ? (
        <section>
          <h2 className="mb-3 flex items-center gap-2 text-[15px] font-bold">
            <Inbox className="size-4 text-gold" /> Friend requests
            <span className="rounded-full bg-gold/15 px-1.5 text-[10px] text-gold">
              {data.incoming.length}
            </span>
          </h2>
          <div className="space-y-2">
            {data.incoming.map((request) => (
              <div
                key={request.id}
                className="flex items-center gap-3 rounded-2xl border border-gold/20 bg-gold/[0.035] px-4 py-3"
              >
                <PlayerAvatar
                  name={request.profile.displayName}
                  src={request.profile.avatarUrl}
                  size="md"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-semibold">{request.profile.displayName}</p>
                  <p className="text-[10px] text-muted-foreground">
                    Sent {formatDate(request.createdAt)}
                  </p>
                </div>
                <IncomingRequestActions requestId={request.id} />
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {data.outgoing.length > 0 ? (
        <section>
          <h2 className="mb-3 text-[15px] font-bold">Sent requests</h2>
          <div className="space-y-2">
            {data.outgoing.map((request) => (
              <div
                key={request.id}
                className="flex items-center gap-3 rounded-2xl border border-border/70 bg-card px-4 py-3"
              >
                <PlayerAvatar
                  name={request.profile.displayName}
                  src={request.profile.avatarUrl}
                  size="sm"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-semibold">{request.profile.displayName}</p>
                  <p className="text-[10px] text-muted-foreground">Waiting for a response</p>
                </div>
                <OutgoingRequestActions requestId={request.id} />
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[15px] font-bold">Friends</h2>
          <Button asChild variant="ghost" size="sm">
            <Link href="/leaderboard?scope=friends">
              <Trophy className="size-3.5" /> Friends leaderboard
            </Link>
          </Button>
        </div>
        {data.friends.length === 0 ? (
          <EmptyState
            icon={<Users className="size-5" />}
            title="No friends yet"
            description="Search for players by their display name and send a request. Friendships are mutual."
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {data.friends.map((friend) => (
              <FriendCard
                key={friend.id}
                person={friend}
                netCents={friend.stats.netCents}
                sessionsPlayed={friend.stats.sessionsPlayed}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
