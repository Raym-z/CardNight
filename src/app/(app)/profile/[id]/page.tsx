import { notFound, redirect } from "next/navigation";

import { ProfileActions } from "@/components/profile/profile-actions";
import { ProfileView } from "@/components/profile/profile-view";
import { requireProfile } from "@/lib/auth";
import {
  getFriendshipState,
  getPerformanceSeries,
  getProfileStats,
  getRecentResults,
} from "@/lib/data/stats";
import { createAdminClient } from "@/lib/supabase/admin";

export default async function PlayerProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { profile: viewer } = await requireProfile(`/profile/${id}`);
  if (id === viewer.id) redirect("/profile");

  const admin = createAdminClient();
  const { data: profile } = await admin.from("profiles").select("*").eq("id", id).maybeSingle();
  if (!profile) notFound();

  const [stats, series, recent, friendship] = await Promise.all([
    getProfileStats(profile.id),
    getPerformanceSeries(profile.id),
    getRecentResults(profile.id, 8),
    getFriendshipState(viewer.id, profile.id),
  ]);

  const request = friendship.pendingRequest;
  const pendingDirection = request
    ? request.requester_id === viewer.id
      ? ("outgoing" as const)
      : ("incoming" as const)
    : null;

  return (
    <ProfileView
      profile={profile}
      stats={stats}
      series={series}
      recent={recent}
      isSelf={false}
      isFriend={friendship.isFriend}
      actions={
        <ProfileActions
          profileId={profile.id}
          displayName={profile.display_name}
          isSelf={false}
          isFriend={friendship.isFriend}
          pendingDirection={pendingDirection}
          pendingRequestId={request?.id ?? null}
        />
      }
    />
  );
}
