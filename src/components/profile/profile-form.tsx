"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, Upload } from "lucide-react";
import { toast } from "sonner";

import { updateProfileAction } from "@/app/actions/profile";
import { initialFormState } from "@/lib/action-state";
import { PlayerAvatar } from "@/components/player-avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export function ProfileForm({
  displayName,
  bio,
  avatarUrl,
}: {
  displayName: string;
  bio: string | null;
  avatarUrl: string | null;
}) {
  const [state, formAction, pending] = useActionState(updateProfileAction, initialFormState);
  const [preview, setPreview] = useState<string | null>(null);
  const [name, setName] = useState(displayName);
  const previewRef = useRef<string | null>(null);

  useEffect(() => {
    if (state.success) toast.success(state.success);
  }, [state.success]);

  useEffect(() => {
    return () => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    };
  }, []);

  function handleFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    const url = URL.createObjectURL(file);
    previewRef.current = url;
    setPreview(url);
  }

  return (
    <form action={formAction} className="space-y-5">
      {state.error ? (
        <div className="flex items-start gap-2 rounded-xl border border-danger/25 bg-danger/8 px-3 py-2.5 text-[13px] text-danger">
          <AlertCircle className="mt-0.5 size-4 shrink-0" /> {state.error}
        </div>
      ) : null}
      {state.success ? (
        <div className="flex items-start gap-2 rounded-xl border border-success/25 bg-success/8 px-3 py-2.5 text-[13px] text-success">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" /> {state.success}
        </div>
      ) : null}

      <div className="flex items-center gap-4">
        <PlayerAvatar name={name || displayName} src={preview ?? avatarUrl} size="2xl" />
        <div>
          <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-border px-3 text-xs font-semibold transition-colors hover:bg-white/[0.04]">
            <Upload className="size-3.5" /> Change photo
            <input
              type="file"
              name="avatar"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={handleFile}
            />
          </label>
          <p className="mt-1.5 text-[10px] text-muted-foreground">JPG, PNG, or WebP · max 2 MB</p>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="displayName">Display name</Label>
        <Input
          id="displayName"
          name="displayName"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={24}
          required
        />
        <p className="text-[11px] text-muted-foreground">
          Applies to active room lobbies. Historical sessions keep the name used at the time.
        </p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="bio">Bio (optional)</Label>
        <Textarea
          id="bio"
          name="bio"
          defaultValue={bio ?? ""}
          maxLength={160}
          placeholder="All-in on a pair of twos."
          className="min-h-20"
        />
        <p className="text-[11px] text-muted-foreground">Up to 160 characters.</p>
      </div>

      <Button type="submit" disabled={pending}>
        {pending ? <Loader2 className="size-4 animate-spin" /> : null}
        {pending ? "Saving…" : "Save profile"}
      </Button>
    </form>
  );
}
