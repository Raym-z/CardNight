import { ProfileActions } from "@/components/profile/profile-actions";
import { ProfileView } from "@/components/profile/profile-view";
import { requireProfile } from "@/lib/auth";
import { getPerformanceSeries, getProfileStats, getRecentResults } from "@/lib/data/stats";

export const metadata = { title: "Profile" };

export default async function OwnProfilePage() {
  const { profile } = await requireProfile("/profile");
  const [stats, series, recent] = await Promise.all([
    getProfileStats(profile.id),
    getPerformanceSeries(profile.id),
    getRecentResults(profile.id, 8),
  ]);

  return (
    <ProfileView
      profile={profile}
      stats={stats}
      series={series}
      recent={recent}
      isSelf
      isFriend={false}
      actions={
        <ProfileActions
          profileId={profile.id}
          displayName={profile.display_name}
          isSelf
          isFriend={false}
          pendingDirection={null}
          pendingRequestId={null}
        />
      }
    />
  );
}
