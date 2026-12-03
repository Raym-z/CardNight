"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { DoorClosed, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { closeRoomAction } from "@/app/actions/rooms";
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

export function CloseRoomButton({ roomId, disabled }: { roomId: string; disabled: boolean }) {
  const router = useRouter();
  const { canMutate } = useRoomConnection();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);

  async function close() {
    setPending(true);
    const result = await closeRoomAction(roomId);
    setPending(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success("Room closed");
    setOpen(false);
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" className="text-danger hover:text-danger" disabled={disabled}>
          <DoorClosed className="size-3.5" /> Close room
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Close this room?</DialogTitle>
          <DialogDescription>
            No new sessions can be started and new players cannot join. Past sessions and stats stay
            intact.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={close} disabled={pending || !canMutate}>
            {pending ? <Loader2 className="size-4 animate-spin" /> : null}
            {canMutate ? "Close room" : "Reconnect to close"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
