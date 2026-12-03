import { describe, expect, it } from "vitest";

import {
  MAX_AUTO_RECONNECT_ATTEMPTS,
  RECONNECT_MAX_MS,
  canMutateInState,
  reconnectDelay,
  type RoomConnectionState,
} from "@/lib/realtime/reconnect";

describe("reconnectDelay", () => {
  it("grows exponentially and caps at 30 seconds", () => {
    const noJitter = () => 0.5;
    const delays = Array.from({ length: 9 }, (_, attempt) => reconnectDelay(attempt, noJitter));
    expect(delays[0]).toBe(1000);
    expect(delays[1]).toBe(2000);
    expect(delays[2]).toBe(4000);
    expect(delays[3]).toBe(8000);
    expect(delays[4]).toBe(16000);
    expect(delays[5]).toBe(30000);
    expect(delays[8]).toBe(30000);
  });

  it("keeps jitter bounded and never returns a sub-second delay", () => {
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const low = reconnectDelay(attempt, () => 0);
      const high = reconnectDelay(attempt, () => 1);
      expect(low).toBeGreaterThanOrEqual(1000);
      expect(high).toBeLessThanOrEqual(RECONNECT_MAX_MS);
      expect(high).toBeGreaterThanOrEqual(low);
    }
  });

  it("normalizes invalid attempts", () => {
    expect(reconnectDelay(-5, () => 0.5)).toBe(1000);
    expect(reconnectDelay(Number.NaN, () => 0.5)).toBe(1000);
  });

  it("exposes a bounded automatic attempt budget", () => {
    expect(MAX_AUTO_RECONNECT_ATTEMPTS).toBeGreaterThan(3);
    expect(MAX_AUTO_RECONNECT_ATTEMPTS).toBeLessThanOrEqual(10);
  });
});

describe("canMutateInState", () => {
  it("only allows financial mutations while fully connected", () => {
    const states: RoomConnectionState[] = ["connected", "reconnecting", "offline", "syncing"];
    expect(states.filter(canMutateInState)).toEqual(["connected"]);
  });
});
