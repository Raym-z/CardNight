/**
 * Reconnect policy shared by the client connection manager and unit tests.
 *
 * Supabase already reconnects its websocket internally, but channel-level
 * failures (expired JWT, app suspension, network hand-off) need an explicit,
 * bounded retry loop. Backoff is exponential with small jitter so a room full
 * of phones does not stampede the Realtime server.
 */
export const RECONNECT_BASE_MS = 1_000;
export const RECONNECT_MAX_MS = 30_000;
export const MAX_AUTO_RECONNECT_ATTEMPTS = 6;

export function reconnectDelay(attempt: number, random: () => number = Math.random): number {
  const normalizedAttempt = Number.isFinite(attempt) ? Math.max(0, Math.floor(attempt)) : 0;
  const exponential = RECONNECT_BASE_MS * 2 ** Math.min(normalizedAttempt, 5);
  const capped = Math.min(RECONNECT_MAX_MS, exponential);
  const jitter = 0.85 + random() * 0.3;
  return Math.max(RECONNECT_BASE_MS, Math.min(RECONNECT_MAX_MS, Math.round(capped * jitter)));
}

export type RoomConnectionState = "connected" | "reconnecting" | "offline" | "syncing";

export function canMutateInState(state: RoomConnectionState): boolean {
  return state === "connected";
}
