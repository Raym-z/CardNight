import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { CreateRoomForm } from "@/components/forms/create-room-form";
import { PageHeader } from "@/components/page-header";
import { requireProfile } from "@/lib/auth";

export const metadata = { title: "Create room" };

export default async function NewRoomPage() {
  await requireProfile("/rooms/new");

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <Link
          href="/rooms"
          className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" /> Back to rooms
        </Link>
        <PageHeader
          title="Create a room"
          description="Set the table once. Balances and history stay organised across every session."
        />
      </div>

      <div className="rounded-2xl border border-border/80 bg-card p-5 sm:p-6">
        <CreateRoomForm />
      </div>
    </div>
  );
}
