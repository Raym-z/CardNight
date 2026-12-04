"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { RefreshCw, Wifi, WifiOff } from "lucide-react";
import { toast } from "sonner";

import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  MAX_AUTO_RECONNECT_ATTEMPTS,
  canMutateInState,
  reconnectDelay,
  type RoomConnectionState,
} from "@/lib/realtime/reconnect";
import { cn } from "@/lib/utils";

type RoomConnectionContextValue = {
  state: RoomConnectionState;
  canMutate: boolean;
  automaticRetriesExhausted: boolean;
  reconnect: () => void;
  resync: () => void;
};

const DEFAULT_CONTEXT: RoomConnectionContextValue = {
  state: "connected",
  canMutate: true,
  automaticRetriesExhausted: false,
  reconnect: () => {},
  resync: () => {},
};

const RoomConnectionContext = createContext<RoomConnectionContextValue | null>(null);

export function useRoomConnection(): RoomConnectionContextValue {
  return useContext(RoomConnectionContext) ?? DEFAULT_CONTEXT;
}

const STATUS_META: Record<
  RoomConnectionState,
  { label: string; className: string; icon: typeof Wifi; spin?: boolean }
> = {
  connected: {
    label: "Connected",
    className: "border-success/25 bg-success/[0.06] text-success",
    icon: Wifi,
  },
  reconnecting: {
    label: "Reconnecting",
    className: "border-gold/30 bg-gold/[0.07] text-gold",
    icon: RefreshCw,
    spin: true,
  },
  offline: {
    label: "Offline",
    className: "border-danger/30 bg-danger/[0.07] text-danger",
    icon: WifiOff,
  },
  syncing: {
    label: "Syncing",
    className: "border-primary/25 bg-primary/[0.06] text-primary",
    icon: RefreshCw,
    spin: true,
  },
};

export function RoomConnectionProvider({
  roomId,
  sessionId,
  children,
}: {
  roomId: string;
  sessionId?: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const [state, setState] = useState<RoomConnectionState>("syncing");
  const [automaticRetriesExhausted, setAutomaticRetriesExhausted] = useState(false);
  const reconnectRef = useRef<() => void>(() => {});
  const resyncRef = useRef<() => void>(() => {});

  useEffect(() => {
    let disposed = false;
    let channel: RealtimeChannel | null = null;
    let connecting = false;
    let subscribed = false;
    let attempts = 0;
    let retryTimer: number | null = null;
    let subscriptionTimer: number | null = null;
    let refreshTimer: number | null = null;
    let syncTimer: number | null = null;
    let syncSequence = 0;
    let lastResumeAt = 0;
    let authSubscription: { unsubscribe: () => void } | null = null;

    const supabase = createSupabaseBrowserClient();

    const updateState = (next: RoomConnectionState) => {
      if (!disposed) setState(next);
    };

    const clearRetryTimer = () => {
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
        retryTimer = null;
      }
    };

    const clearSubscriptionTimer = () => {
      if (subscriptionTimer !== null) {
        window.clearTimeout(subscriptionTimer);
        subscriptionTimer = null;
      }
    };

    const teardownChannel = () => {
      clearSubscriptionTimer();
      const current = channel;
      channel = null;
      subscribed = false;
      if (current) void supabase.removeChannel(current);
    };

    const beginSync = () => {
      if (disposed) return;
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        updateState("offline");
        return;
      }
      const sequence = ++syncSequence;
      updateState("syncing");
      router.refresh();
      if (syncTimer !== null) window.clearTimeout(syncTimer);
      syncTimer = window.setTimeout(() => {
        if (disposed || sequence !== syncSequence) return;
        if (typeof navigator !== "undefined" && !navigator.onLine) {
          updateState("offline");
        } else {
          updateState(subscribed ? "connected" : "reconnecting");
        }
      }, 650);
    };

    const refreshFromEvent = () => {
      if (disposed || !navigator.onLine) return;
      if (refreshTimer !== null) window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => {
        refreshTimer = null;
        router.refresh();
      }, 180);
    };

    const scheduleReconnect = (manual = false) => {
      if (disposed) return;
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        updateState("offline");
        return;
      }
      if (manual) {
        attempts = 0;
        setAutomaticRetriesExhausted(false);
        clearRetryTimer();
      }
      if (retryTimer !== null) return;

      if (!manual && attempts >= MAX_AUTO_RECONNECT_ATTEMPTS) {
        setAutomaticRetriesExhausted(true);
        updateState("reconnecting");
        return;
      }

      const delay = reconnectDelay(attempts);
      attempts += 1;
      updateState("reconnecting");
      retryTimer = window.setTimeout(() => {
        retryTimer = null;
        void connect(false);
      }, delay);
    };

    const freshAccessToken = async () => {
      // Refresh the cookie session, then push the current access token onto
      // the Realtime socket. Expired tokens otherwise cause RLS to evaluate
      // changes as an anonymous user.
      const {
        data: { session },
        error,
      } = await supabase.auth.getSession();
      if (error || !session) throw error ?? new Error("Session unavailable");

      // Reauthenticate shortly before expiry. getSession does not guarantee a
      // fresh token on every resume, especially on mobile browsers.
      if (session.expires_at && session.expires_at * 1000 <= Date.now() + 60_000) {
        const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession();
        if (refreshError || !refreshed.session) {
          throw refreshError ?? new Error("Session refresh failed");
        }
        return refreshed.session.access_token;
      }
      return session.access_token;
    };

    const connect = async (manual: boolean) => {
      if (disposed || connecting) return;
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        updateState("offline");
        return;
      }

      connecting = true;
      clearRetryTimer();
      clearSubscriptionTimer();

      try {
        const accessToken = await freshAccessToken();
        await supabase.realtime.setAuth(accessToken);
        if (disposed) return;

        teardownChannel();
        const nextChannel = supabase.channel(
          `room-live:${roomId}:${sessionId ?? "lobby"}`,
        );
        channel = nextChannel;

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
            { table: "round_player_entries", filter: `session_id=eq.${sessionId}` },
            { table: "round_entry_corrections", filter: `session_id=eq.${sessionId}` },
            { table: "in_between_sessions", filter: `session_id=eq.${sessionId}` },
            { table: "in_between_seats", filter: `session_id=eq.${sessionId}` },
            { table: "in_between_pots", filter: `session_id=eq.${sessionId}` },
            { table: "in_between_pot_entries", filter: `session_id=eq.${sessionId}` },
            { table: "in_between_turns", filter: `session_id=eq.${sessionId}` },
          );
        }

        for (const entry of tables) {
          nextChannel.on(
            "postgres_changes",
            {
              event: "*",
              schema: "public",
              table: entry.table,
              ...(entry.filter ? { filter: entry.filter } : {}),
            },
            refreshFromEvent,
          );
        }

        nextChannel.subscribe((status) => {
          if (disposed || channel !== nextChannel) return;
          if (status === "SUBSCRIBED") {
            subscribed = true;
            attempts = 0;
            setAutomaticRetriesExhausted(false);
            clearSubscriptionTimer();
            updateState("connected");
            beginSync();
            return;
          }
          if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
            subscribed = false;
            scheduleReconnect(false);
          }
        });

        // Mobile browsers can miss a websocket timeout entirely. Treat a join
        // that never completes as a failed attempt so recovery is bounded.
        subscriptionTimer = window.setTimeout(() => {
          if (disposed || channel !== nextChannel || subscribed) return;
          teardownChannel();
          scheduleReconnect(false);
        }, 12_000);
      } catch {
        scheduleReconnect(manual);
      } finally {
        connecting = false;
      }
    };

    const handleOffline = () => {
      clearRetryTimer();
      teardownChannel();
      updateState("offline");
    };

    const handleOnline = () => {
      attempts = 0;
      setAutomaticRetriesExhausted(false);
      clearRetryTimer();
      if (subscribed) {
        beginSync();
      } else {
        void connect(true);
      }
    };

    const handleResume = () => {
      if (disposed || document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - lastResumeAt < 1_000) return;
      lastResumeAt = now;

      if (typeof navigator !== "undefined" && !navigator.onLine) {
        handleOffline();
        return;
      }

      void (async () => {
        try {
          const token = await freshAccessToken();
          await supabase.realtime.setAuth(token);
        } catch {
          scheduleReconnect(true);
          return;
        }
        if (subscribed) {
          beginSync();
        } else {
          attempts = 0;
          setAutomaticRetriesExhausted(false);
          void connect(true);
        }
      })();
    };

    const handlePageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      handleResume();
    };

    reconnectRef.current = () => {
      attempts = 0;
      setAutomaticRetriesExhausted(false);
      clearRetryTimer();
      clearSubscriptionTimer();
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        updateState("offline");
        return;
      }
      if (subscribed) {
        beginSync();
      } else {
        void connect(true);
      }
    };

    resyncRef.current = () => {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        updateState("offline");
        return;
      }
      if (subscribed) {
        beginSync();
      } else {
        attempts = 0;
        setAutomaticRetriesExhausted(false);
        void connect(true);
      }
    };

    authSubscription = supabase.auth.onAuthStateChange((event, session) => {
      if (session?.access_token) {
        void supabase.realtime.setAuth(session.access_token).catch(() => {});
      }
      if (event === "SIGNED_OUT") {
        teardownChannel();
        updateState("offline");
      } else if (event === "TOKEN_REFRESHED" && !subscribed && navigator.onLine) {
        void connect(false);
      }
    }).data.subscription;

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("pageshow", handlePageShow);
    document.addEventListener("visibilitychange", handleResume);

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      updateState("offline");
    } else {
      void connect(false);
    }

    return () => {
      disposed = true;
      clearRetryTimer();
      clearSubscriptionTimer();
      if (refreshTimer !== null) window.clearTimeout(refreshTimer);
      if (syncTimer !== null) window.clearTimeout(syncTimer);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("pageshow", handlePageShow);
      document.removeEventListener("visibilitychange", handleResume);
      authSubscription?.unsubscribe();
      teardownChannel();
    };
  }, [roomId, sessionId, router]);

  const value = useMemo<RoomConnectionContextValue>(
    () => ({
      state,
      canMutate: canMutateInState(state),
      automaticRetriesExhausted,
      reconnect: () => reconnectRef.current(),
      resync: () => resyncRef.current(),
    }),
    [state, automaticRetriesExhausted],
  );

  return (
    <RoomConnectionContext.Provider value={value}>
      <ConnectionBanner />
      {children}
    </RoomConnectionContext.Provider>
  );
}

export function ConnectionStatus({ className }: { className?: string }) {
  const { state, reconnect, resync, automaticRetriesExhausted } = useRoomConnection();
  const meta = STATUS_META[state];
  const Icon = meta.icon;

  return (
    <button
      type="button"
      onClick={() => (state === "connected" ? resync() : reconnect())}
      aria-live="polite"
      title={
        state === "connected"
          ? "Connected. Click to fetch the latest room state."
          : automaticRetriesExhausted
            ? "Automatic recovery paused. Click to reconnect now."
            : "Click to reconnect now."
      }
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[10px] font-bold uppercase tracking-wider transition-colors hover:brightness-110",
        meta.className,
        className,
      )}
    >
      <Icon className={cn("size-3", meta.spin && "animate-spin")} />
      {meta.label}
    </button>
  );
}

function ConnectionBanner() {
  const { state, reconnect, automaticRetriesExhausted } = useRoomConnection();

  useEffect(() => {
    if (state !== "syncing") {
      toast.dismiss("room-sync");
      return;
    }

    const timer = window.setTimeout(() => {
      toast.loading("Syncing latest room state", {
        id: "room-sync",
        description:
          "Fetching the authoritative participants, dealer, balances, and transactions.",
        duration: Infinity,
      });
    }, 200);

    return () => {
      window.clearTimeout(timer);
      toast.dismiss("room-sync");
    };
  }, [state]);

  if (state === "connected" || state === "syncing") return null;

  const content =
    state === "offline"
      ? {
          title: "You're offline",
          description:
            "Balances may be out of date and payments are disabled. The room will resync when your connection returns.",
          action: "Retry now",
          icon: WifiOff,
        }
      : {
          title: "Reconnecting",
          description: automaticRetriesExhausted
            ? "Automatic recovery paused after several attempts. Check your connection and reconnect manually."
            : "Live updates are paused. Retrying automatically with backoff.",
          action: "Reconnect now",
          icon: RefreshCw,
        };

  const Icon = content.icon;

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "sticky top-[57px] z-30 mb-4 flex flex-wrap items-center gap-3 rounded-xl border px-3.5 py-2.5 text-xs shadow-lg backdrop-blur lg:top-2",
        state === "offline"
          ? "border-danger/30 bg-[#1a0d10]/92 text-danger"
          : "border-gold/25 bg-[#19150a]/92 text-gold",
      )}
    >
      <Icon
        className={cn("size-4 shrink-0", state === "reconnecting" && "animate-spin")}
      />
      <div className="min-w-0 flex-1">
        <p className="font-bold">{content.title}</p>
        <p className="text-[11px] font-normal text-muted-foreground">{content.description}</p>
      </div>
      {content.action ? (
        <button
          type="button"
          onClick={reconnect}
          className="rounded-lg border border-current/30 px-2.5 py-1.5 text-[11px] font-semibold transition-colors hover:bg-white/[0.05]"
        >
          {content.action}
        </button>
      ) : null}
    </div>
  );
}
