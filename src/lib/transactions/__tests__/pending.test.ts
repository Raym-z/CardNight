import { describe, expect, it } from "vitest";

import {
  clearPendingTransaction,
  isUncertainSubmissionError,
  loadPendingTransaction,
  pendingTransactionStorageKey,
  savePendingTransaction,
  type PendingTransactionDraft,
} from "@/lib/transactions/pending";

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
}

const draft: PendingTransactionDraft = {
  sessionId: "session-1",
  idempotencyKey: "11111111-1111-4111-8111-111111111111",
  payerId: "payer-1",
  receiverId: "receiver-1",
  amount: "20",
  note: "Blackjack",
  createdAt: 1,
};

describe("pending transaction draft", () => {
  it("round-trips a confirmed-but-unproven submission", () => {
    const storage = memoryStorage();
    savePendingTransaction(draft, storage);
    expect(storage.getItem(pendingTransactionStorageKey("session-1"))).toBeTruthy();
    expect(loadPendingTransaction("session-1", storage)).toEqual(draft);
  });

  it("does not leak drafts across sessions", () => {
    const storage = memoryStorage();
    savePendingTransaction(draft, storage);
    expect(loadPendingTransaction("session-2", storage)).toBeNull();
  });

  it("clears only the matching idempotency key", () => {
    const storage = memoryStorage();
    savePendingTransaction(draft, storage);
    clearPendingTransaction("session-1", "another-key", storage);
    expect(loadPendingTransaction("session-1", storage)).toEqual(draft);
    clearPendingTransaction("session-1", draft.idempotencyKey, storage);
    expect(loadPendingTransaction("session-1", storage)).toBeNull();
  });

  it("ignores malformed storage data", () => {
    const storage = memoryStorage();
    storage.setItem(pendingTransactionStorageKey("session-1"), "{not-json");
    expect(loadPendingTransaction("session-1", storage)).toBeNull();
  });
});

describe("isUncertainSubmissionError", () => {
  it("treats transport failures as unknown outcomes", () => {
    expect(isUncertainSubmissionError(new TypeError("Failed to fetch"))).toBe(true);
    expect(isUncertainSubmissionError("NetworkError when attempting to fetch resource")).toBe(true);
    expect(isUncertainSubmissionError("The connection was reset")).toBe(true);
    expect(isUncertainSubmissionError("HTTP 503")).toBe(true);
  });

  it("treats validation errors as definitive", () => {
    expect(isUncertainSubmissionError("Amount must be greater than zero")).toBe(false);
    expect(isUncertainSubmissionError("Only the dealer or room owner can record transactions")).toBe(false);
  });
});
