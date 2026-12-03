import { Mail, ShieldCheck } from "lucide-react";

import { signOutAction } from "@/app/actions/auth";
import { PageHeader } from "@/components/page-header";
import { ProfileForm } from "@/components/profile/profile-form";
import { Button } from "@/components/ui/button";
import { requireProfile } from "@/lib/auth";
import { formatDate } from "@/lib/format";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const { profile, user } = await requireProfile("/settings");

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader
        eyebrow="Settings"
        title="Player profile"
        description="This identity follows you across every room and feeds your lifetime stats."
      />

      <section className="rounded-2xl border border-border/80 bg-card p-5">
        <ProfileForm
          displayName={profile.display_name}
          bio={profile.bio}
          avatarUrl={profile.avatar_url}
        />
      </section>

      <section className="rounded-2xl border border-border/80 bg-card p-5">
        <h2 className="text-sm font-bold">Account</h2>
        <dl className="mt-3 space-y-2 text-xs">
          <div className="flex items-center justify-between gap-3">
            <dt className="inline-flex items-center gap-1.5 text-muted-foreground">
              <Mail className="size-3.5" /> Email
            </dt>
            <dd className="truncate font-semibold">{user.email}</dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="inline-flex items-center gap-1.5 text-muted-foreground">
              <ShieldCheck className="size-3.5" /> Member since
            </dt>
            <dd className="font-semibold">{formatDate(profile.created_at)}</dd>
          </div>
        </dl>
        <form action={signOutAction} className="mt-4 border-t border-border/60 pt-4">
          <Button type="submit" variant="outline" size="sm">
            Log out
          </Button>
        </form>
      </section>
    </div>
  );
}
