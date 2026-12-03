"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Loader2, XCircle } from "lucide-react";
import { toast } from "sonner";

import { cancelSessionAction } from "@/app/actions/session";
import { useRoomConnection } from "@/components/room/room-connection";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

export function CancelSessionDialog({
  sessionId,
  roomId,
  isOwner,
}: {
  sessionId: string;
  roomId: string;
  isOwner: boolean;
}) {
  const router = useRouter();
  const { canMutate } = useRoomConnection();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);

  async function cancel() {
    setPending(true);
    const result = await cancelSessionAction(sessionId);
    setPending(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success("Session cancelled");
    setOpen(false);
    router.push(`/rooms/${roomId}`);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" className="text-danger hover:text-danger" disabled={!isOwner}>
          <XCircle className="size-3.5" /> Cancel session
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Cancel this session?</DialogTitle>
          <DialogDescription>
            The session is excluded from lifetime stats and history. No settlement is generated.
            Round history is preserved for the room record.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
            Keep playing
          </Button>
          <Button variant="destructive" onClick={cancel} disabled={pending || !canMutate}>
            {pending ? <Loader2 className="size-4 animate-spin" /> : null}
            {canMutate ? "Cancel session" : "Reconnect to cancel"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
