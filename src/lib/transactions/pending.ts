/**
 * Crash-safe draft of a transaction that was confirmed but whose server
 * response has not been proven. sessionStorage survives refreshes and mobile
 * tab suspension; the key is the database's existing idempotency key.
 */
export type PendingTransactionDraft = {
  sessionId: string;
  idempotencyKey: string;
  payerId: string;
  receiverId: string;
  amount: string;
  note: string;
  createdAt: number;
};

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const STORAGE_PREFIX = "cardnight:pending-transaction:";

function browserStorage(): StorageLike | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function pendingTransactionStorageKey(sessionId: string): string {
  return `${STORAGE_PREFIX}${sessionId}`;
}

function isDraft(value: unknown): value is PendingTransactionDraft {
  if (!value || typeof value !== "object") return false;
  const draft = value as Record<string, unknown>;
  return (
    typeof draft.sessionId === "string" &&
    typeof draft.idempotencyKey === "string" &&
    typeof draft.payerId === "string" &&
    typeof draft.receiverId === "string" &&
    typeof draft.amount === "string" &&
    typeof draft.note === "string" &&
    typeof draft.createdAt === "number"
  );
}

export function loadPendingTransaction(
  sessionId: string,
  storage: StorageLike | null = browserStorage(),
): PendingTransactionDraft | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(pendingTransactionStorageKey(sessionId));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isDraft(parsed) && parsed.sessionId === sessionId ? parsed : null;
  } catch {
    return null;
  }
}

export function savePendingTransaction(
  draft: PendingTransactionDraft,
  storage: StorageLike | null = browserStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(pendingTransactionStorageKey(draft.sessionId), JSON.stringify(draft));
  } catch {
    // Storage may be unavailable in private mode; the in-memory dialog state
    // still keeps the same idempotency key for an immediate retry.
  }
}

/** Clears only when the stored draft is the one that was resolved. */
export function clearPendingTransaction(
  sessionId: string,
  idempotencyKey: string,
  storage: StorageLike | null = browserStorage(),
): void {
  if (!storage) return;
  try {
    const current = loadPendingTransaction(sessionId, storage);
    if (!current || current.idempotencyKey === idempotencyKey) {
      storage.removeItem(pendingTransactionStorageKey(sessionId));
    }
  } catch {
    // Ignore storage failures.
  }
}

/**
 * A thrown server-action call or a transport-shaped error has an unknown
 * outcome. Do not clear the idempotency draft in these cases.
 */
export function isUncertainSubmissionError(error: unknown): boolean {
  if (error instanceof TypeError) return true;
  const message =
    typeof error === "string"
      ? error
      : error && typeof error === "object" && "message" in error
        ? String((error as { message?: unknown }).message ?? "")
        : "";
  return /failed to fetch|fetch failed|networkerror|network request failed|load failed|timed out|timeout|connection (?:was )?(?:lost|closed|reset)|socket|offline|service unavailable|bad gateway|gateway timeout|http (?:502|503|504)/i.test(
    message,
  );
}
