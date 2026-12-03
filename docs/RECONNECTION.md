# Room reconnection & authoritative resync

## 1. What already existed

Before this hardening pass, CardNight had several reconnect-adjacent pieces:

- **Supabase Auth cookie refresh** on every request via `src/middleware.ts`.
- **One browser Supabase client per tab** (`src/lib/supabase/client.ts`).
- **Realtime auth before subscribe**: the old `RealtimeRefresh` awaited `getSession()` and called `realtime.setAuth()` before joining, avoiding RLS evaluating changes as `anon`.
- **Supabase Realtime socket recovery** (the library's internal websocket retry/heartbeat).
- **Server-rendered source of truth**: realtime events only triggered `router.refresh()`, so balances were never derived from broadcast payloads.
- **Database idempotency**: `game_transactions.idempotency_key` is unique and `record_transaction` replays the original row for an identical retry.
- **Idempotent joining**: `join_room_as_user` returns the existing active participant for the same `(room, user)` instead of inserting a duplicate. The unique index enforces this under concurrency.
- **Anonymous guest sessions** persisted across refreshes by Supabase auth cookies.

## 2. Gaps found

| Gap | Risk |
| --- | --- |
| Only `SUBSCRIBED` was handled; `CHANNEL_ERROR`, `TIMED_OUT`, and `CLOSED` were ignored | Dead subscription until a full page reload |
| No explicit token refresh before rejoin | Expired JWT could make RLS reject changes after resume |
| No `online` / `offline` handling | Stale screen while offline |
| No `visibilitychange` / `pageshow` resync | Missed events after mobile tab suspension/bfcache |
| No visible connection state | Users could not tell live from stale |
| Payments could be confirmed while offline/reconnecting | Failed or unclear submissions, user uncertainty |
| Unknown server outcome was shown as a generic error | Retrying could use a fresh idempotency key and duplicate a payment |
| No manual recovery | Automatic recovery failure required a reload |
| No explicit reconnect tests | Missed-event and concurrency regressions were invisible |

## 3. Implementation

### Connection manager

`src/components/room/room-connection.tsx` wraps room and session pages in
`RoomConnectionProvider`. It owns:

- explicit states: **Connected**, **Reconnecting**, **Offline**, **Syncing**;
- one Realtime channel per room/session, recreated after channel failure;
- `getSession()` before every join, with `refreshSession()` when the token is
  within 60 seconds of expiry;
- `realtime.setAuth()` after refresh and on `TOKEN_REFRESHED`;
- exponential backoff with jitter (`1s, 2s, 4s, 8s, 16s, 30s`), capped at
  **6 automatic attempts**;
- a **12 second join timeout** for mobile browsers that miss websocket timeouts;
- `navigator.onLine`, `online`, `offline`, `visibilitychange`, and persisted
  `pageshow` handlers;
- a 1-second throttle on resume checks to avoid reconnect stampedes;
- authoritative `router.refresh()` after every successful (re)join and on every
  resume, plus the existing debounced refresh on Realtime events;
- a manual `Reconnect now` / `Resync` action.

The provider is a client boundary around server-rendered content, so the
server components still fetch all balances, rounds, dealers, round entries,
corrections, transactions, settlements, and session status from Postgres.

### UI

- A status pill is always visible in room/session headers.
- A sticky banner appears for Offline, Reconnecting, and Syncing states.
- When automatic attempts are exhausted, the banner switches to a manual
  reconnect action instead of looping forever.
- Financial action buttons are disabled outside `Connected`:
  bet/result submissions, verification, round finalization, reversals, dealer
  changes, session start/finish/cancel, settlement paid/confirmed transitions,
  and room close.

### Transaction recovery

`src/lib/transactions/pending.ts` stores a draft in `sessionStorage` **before**
the server action is called:

```ts
{ sessionId, idempotencyKey, payerId, receiverId, amount, note, createdAt }
```

- The idempotency key is generated once when the composer opens.
- A thrown request or transport-shaped error is treated as an **unknown
  outcome**, not a success and not a definitive failure.
- The draft survives refreshes and mobile tab suspension.
- On reconnect, the composer calls the read-only
  `resolveTransactionSubmissionAction` (RLS-scoped) to ask whether the key
  already exists.
  - found → clears the draft, shows success, refreshes balances;
  - not found and session still active → offers a safe retry with the **same**
    key;
  - not found and session completed/cancelled → clears the draft and tells the
    user no entry was created.
- A definitive validation/permission error clears the draft.
- The `Confirm` button is disabled while Offline/Reconnecting/Syncing.

The database remains the final arbiter. Even if two retries race, the unique
idempotency key plus session row lock mean only one ledger entry can commit.

### Round submission recovery

Bet and result submissions carry the entry's `revision` as an optimistic
concurrency check:

- a stale tab receives `This bet/result was updated elsewhere` and refreshes
  instead of overwriting a newer submission;
- an exact retry after an uncertain response matches the next revision and the
  same value, so it succeeds without creating a duplicate;
- a verified/corrected entry rejects further player edits; the dealer must use
  the audited correction flow;
- finalization uses a client idempotency key stored on the round. Replaying the
  same key returns the same next round; a different key cannot finalize the
  round twice.

The round-entry and correction tables are part of the Realtime publication, so
bets, results, verifications, corrections, and new rounds all invalidate the
session page for every connected player.

### Guest identity & memberships

No second guest mechanism was introduced. Reconnection continues to use the
existing anonymous Supabase session cookie. Rejoining uses the existing
`join_room_as_user` lookup and unique active-membership index, so refreshes,
reconnect attempts, and duplicate taps cannot create another guest identity.
The integration suite explicitly asserts repeated guest joins return the same
participant row.

## 4. Event → action matrix

| Event | Action |
| --- | --- |
| Channel `SUBSCRIBED` | Connected → authoritative sync |
| Channel `CHANNEL_ERROR` / `TIMED_OUT` / `CLOSED` | Reconnecting → backoff reconnect |
| Join not subscribed within 12s | Tear down channel → backoff reconnect |
| `offline` | Offline → teardown channel, mutations disabled |
| `online` | Reset attempts → reconnect → authoritative sync |
| Tab becomes visible | Throttled sync; reconnect if channel is down |
| `pageshow` from bfcache | Same resume path |
| Auth token refreshed | Push token into Realtime socket |
| Realtime change while connected | Debounced server refresh |
| Manual reconnect | Reset attempt budget → immediate join + sync |

## 5. Reconciliation rules

1. Realtime payloads are **signals**, never financial data.
2. Balances and standings always come from the server (views + RLS).
3. On reconnect/resume the app fetches the current session status, round,
   dealer, seats, round entries, corrections, balances, transactions, and
   settlement again.
4. A session completed or cancelled while away therefore renders as completed
   or cancelled on the next authoritative refresh.
5. The client never writes an optimistic balance or transaction row.
6. Unknown transaction outcomes are reconciled by idempotency key, not assumed.
7. Unknown round submissions are reconciled by revision; finalization is
   reconciled by its round key.

## 6. Tests

- `src/lib/realtime/__tests__/reconnect.test.ts` — backoff bounds, jitter,
  attempt budget, mutation gating.
- `src/lib/transactions/__tests__/pending.test.ts` — draft persistence,
  matching-key clearing, malformed storage, uncertain-vs-definitive errors.
- `scripts/integration-test.mjs` now also verifies:
  - five simultaneous submissions with one idempotency key produce one row;
  - two distinct simultaneous transactions both commit;
  - after a simulated disconnect, the RLS-scoped authoritative read restores
    participants, active round/dealer, balances, and full transaction history
    without duplicates;
  - a reconnected Realtime channel receives new events;
  - a session completed while the other player is disconnected is observed as
    completed with its settlement on resync;
  - a completed session rejects further transactions;
  - repeated guest joins return the same participant and never create a second
    active membership;
  - bets respect limits and entry ownership, and the dealer cannot bet;
  - win/lose/blackjack/manual nets, dealer verification, correction audit,
    blocked player edits after verification, late joiners, pending-finalize
    rejection, idempotent finalization, dealer/limit carry-over, and Realtime
    round-entry updates.

Run:

```bash
npm test
npm run test:integration
```

## 7. Known limits

- This is in-app recovery, not a service worker/offline write queue. The app
  deliberately does not queue financial writes while offline.
- `sessionStorage` is per tab; draft recovery survives refresh/suspension but
  closing the tab may drop the draft. The database idempotency key still
  prevents duplicates if the transaction did commit.
- If Supabase revokes an anonymous refresh token, the guest session cannot be
  restored without creating a new identity. The app never silently creates a
  second guest identity.
