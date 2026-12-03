"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

export function RealtimeRefresh({
  roomId,
  sessionId,
  className,
}: {
  roomId: string;
  sessionId?: string;
  className?: string;
}) {
  const router = useRouter();
  const timeoutRef = useRef<number | null>(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let removeChannel: (() => void) | null = null;
    const supabase = createSupabaseBrowserClient();

    const refresh = () => {
      if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
      timeoutRef.current = window.setTimeout(() => router.refresh(), 180);
    };

    async function subscribe() {
      // The cookie session must be loaded before the Realtime socket joins;
      // otherwise RLS evaluates the change against the anonymous role.
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (session?.access_token) {
        await supabase.realtime.setAuth(session.access_token);
      }
      if (cancelled) return;

      const channel = supabase.channel(`room-live:${roomId}:${Date.now()}`);
      const tables: { table: string; filter?: string }[] = [
        { table: "rooms", filter: `id=eq.${roomId}` },
        { table: "room_participants", filter: `room_id=eq.${roomId}` },
        { table: "game_sessions", filter: `room_id=eq.${roomId}` },
      ];

      if (sessionId) {
        tables.push(
          { table: "session_participants", filter: `session_id=eq.${sessionId}` },
          { table: "game_rounds", filter: `session_id=eq.${sessionId}` },
          { table: "game_transactions", filter: `session_id=eq.${sessionId}` },
          { table: "settlements", filter: `session_id=eq.${sessionId}` },
          { table: "settlement_transfers" },
        );
      }

      for (const entry of tables) {
        channel.on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: entry.table,
            ...(entry.filter ? { filter: entry.filter } : {}),
          },
          refresh,
        );
      }

      channel.subscribe((status) => {
        if (!cancelled) setConnected(status === "SUBSCRIBED");
      });

      removeChannel = () => {
        void supabase.removeChannel(channel);
      };
    }

    void subscribe();

    return () => {
      cancelled = true;
      if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
      removeChannel?.();
    };
  }, [roomId, sessionId, router]);

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground",
        className,
      )}
    >
      <span
        className={cn(
          "size-1.5 rounded-full",
          connected ? "live-dot bg-success" : "bg-muted-foreground/40",
        )}
      />
      {connected ? "Live" : "Connecting"}
    </span>
  );
}
