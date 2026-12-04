# Architecture

## 1. System shape

```
Browser (Next.js client components)
  ├── Server Components / Server Actions  ──> Supabase Postgres (RPCs + RLS)
  ├── Supabase Auth cookie (registered or anonymous)
  └── Supabase Realtime (postgres_changes) ──> router.refresh()
```

- **Reads** are performed by server components through server-only data modules. Pages compose data before rendering; no balances are calculated on the client.
- **Writes** are server actions or user-scoped RPCs. The browser never sends a balance; it only sends a payer, receiver, and positive amount.
- **Realtime** is used as an invalidation signal. The client subscribes to room/session tables and debounces `router.refresh()`, so every viewer receives the same server-rendered source of truth.

This deliberately avoids duplicating financial logic in the browser. A malicious client cannot submit a balance, and a race between two clients is resolved by the DB transaction.

## 2. Identity model

### Registered players

- Supabase Auth email/password users.
- An `auth.users` insert trigger (`handle_new_user`) creates a `profiles` row with a unique, case-insensitive display name, appending a numeric suffix if a race occurs.
- `profiles.id` is the same UUID as `auth.users.id`.
- A registered user joining a room gets a `room_participants` row with `user_id = auth.uid()` and `is_guest = false`.

### Guests

- Guests are Supabase **anonymous** users: an auth session with no email, password, or profile row.
- They never receive a `profiles` row. Their completed sessions still aggregate into `v_leaderboard_stats`, keyed by the anonymous auth user UUID, using their latest completed-game name and avatar.
- Their room identity is a `room_participants` row with `is_guest = true` and the anonymous user's UUID. This gives RLS and Realtime a real `auth.uid()` to authorize, without creating a permanent account.
- Identity survives refreshes through Supabase's auth cookie. Clearing it or using another browser creates a new leaderboard identity; there is no automatic merge.
- Display names come from `GUEST_ADJECTIVES × GUEST_NOUNS` (4,096 combinations), with collision retries inside `join_room_as_user`. Avatars are deterministic DiceBear SVGs seeded by the name.
- A unique partial index `(room_id, lower(display_name)) where removed_at is null` guarantees uniqueness inside the room.

### Guest → account claiming

The model is intentionally not auto-claiming:

- `room_participants.claimed_by` and `claimed_at` are reserved.
- Registering while anonymous signs the anonymous session out before `signUp`, so the new permanent account gets a new `auth.uid()`.
- Historical `session_participants` still point to the old guest participant rows.
- The old anonymous leaderboard identity and the new registered profile remain separate.
- A future claim flow can set `claimed_by` on selected guest participants and optionally backfill a profile link, without merging identities implicitly.

### Authorization resolution

`getAuthContext()` (React `cache`d per request):

1. `supabase.auth.getUser()`
2. anonymous → `{ isGuest: true, profile: null }`
3. permanent → load `profiles`, with a fallback create if the trigger did not run

`middleware.ts` refreshes the auth cookie on every request and redirects unauthenticated users away from app routes. `/join/*` stays public so invites work before login. Anonymous sessions are allowed into the app shell but get a reduced guest navigation.

## 3. Database schema

| Table | Purpose | Notable constraints |
| --- | --- | --- |
| `profiles` | Permanent registered identities | unique lower(display_name), 2–24 chars |
| `friendships` | Mutual friend edges | two rows per pair, self-friend prevented |
| `friendship_requests` | Pending/accepted/rejected requests | one pending request per unordered pair |
| `rooms` | Game room + settings | unique code, owner FK, status, visibility |
| `room_secrets` | Room password hashes | RLS enabled, no client policies |
| `room_participants` | Unified in-room identity (registered or guest) | unique active `(room_id,user_id)`, unique active name per room |
| `game_sessions` | One activity session per room | one active session per room (partial unique index) |
| `session_participants` | Seat snapshot for a session | unique `(session_id, participant_id)` |
| `game_rounds` | Dealer rounds inside a session | one active round per session, bet limits, finalization key |
| `round_player_entries` | One player's bet/result per round | unique `(round_id, participant_id)`, revision, dealer verification |
| `round_entry_corrections` | Append-only dealer correction audit | previous/new result + net, actor, reason |
| `game_transactions` | Append-only ledger | positive amount, distinct parties, idempotency key unique, reversal link unique |
| `settlements` | One settlement per completed session | unique `session_id`, stores individual debt snapshot |
| `settlement_transfers` | Stored optimized plan rows | positive amount, sender/receiver distinct |

### Why two participant IDs?

`room_participants` is the identity in the room (may be reused across sessions).
`session_participants` is the seat in one session. Ledger entries reference the
**session seat** so historical sessions remain immutable even if a player is
removed or renames themselves later. Views expose both IDs explicitly:
`v_session_balances` and `v_session_standings` provide `session_participant_id`
and room-level `participant_id`.

## 4. Financial integrity

- `amount_cents` is `bigint` with `> 0` and an upper bound; all arithmetic is integer.
- A transaction is always a two-party transfer. Inserting one row creates `−amount` for the payer and `+amount` for the receiver.
- Balance views compute `SUM(CASE to → +amount, from → −amount)`; no stored mutable balance exists.
- `game_transactions` is append-only at the application level:
  - correction = new `reversal` row with `reversal_of` pointing at the original;
  - original gets `reversed_at` / `reversed_by`;
  - unique `reversal_of` prevents double reversal.
- A `BEFORE INSERT` trigger rejects transactions for non-active sessions and for players not seated in the session.
- A round is finalized only by the active dealer. Finalization locks the round, writes at most one net transfer per player, records `finalization_key`, and opens the next round in the same transaction. A replay with the same key returns the same next round without duplicating entries.
- Player bets/results use a `revision` column for optimistic concurrency. A stale client cannot overwrite a newer submission; the dealer can still correct a result explicitly.
- `complete_session` verifies `SUM(balance) = 0` and that the submitted transfer list exactly cancels every balance before writing the settlement.
- Idempotency: a client-generated UUID is stored on finalized rounds and transactions. The unique key and RPC replay logic return the existing row for exact retries.
- Session completion snapshots `final_balance_cents`; the completed session can never accept ordinary transactions again.

## 5. RPC catalog

All functions are `SECURITY DEFINER` with `search_path = public` and explicit checks.

| RPC | Caller rule |
| --- | --- |
| `create_room` | authenticated registered profile |
| `join_room_as_user` | service role only (server action validates password/capacity) |
| `start_session` | room owner, ≥2 active players, dealer seat |
| `assign_dealer` | room owner only; results block it, bets carry into the new round |
| `end_dealer_round` | owner or current dealer; only an empty round |
| `set_round_bet_limits` | active dealer; allowed while only carried bets exist |
| `submit_round_bet` | the player who owns the entry; within round limits |
| `submit_round_result` | the player who owns the entry; bet required |
| `verify_round_entry` / `verify_all_round_results` | active dealer |
| `correct_round_entry` | active dealer; append-only correction audit |
| `finalize_blackjack_round` | active dealer; all entries resolved unless explicit override |
| `record_transaction` | owner or current dealer, active session + round (legacy/manual adjustment path) |
| `reverse_transaction` | owner or current dealer, active session |
| `complete_session` | room owner; validates zero-sum + plan |
| `cancel_session` | room owner |
| `remove_participant` / `close_room` | room owner |
| `send_friend_request` / `respond_friend_request` / `cancel_friend_request` / `remove_friend` | authenticated registered user |
| `get_leaderboard` | authenticated user (registered or guest), scoped per currency |

`record_transaction` re-checks:
- session active
- dealer/owner authorization
- positive amount within bounds
- distinct seated participants
- idempotency key consistency

## 6. RLS summary

- `rooms`: visible to active members, the owner, or anyone if `visibility='public' AND status='open'`.
- `room_participants`: visible if it is your row or you are a member of that room.
- `game_sessions`, `game_rounds`, `round_player_entries`, `round_entry_corrections`, `game_transactions`, `settlements`, `settlement_transfers`, `session_participants`: readable only by active room members (via `is_room_member` / `is_session_member`).
- `profiles`: readable by authenticated users (needed for search/leaderboards), writable only by the owner.
- `friendships` / `friendship_requests`: readable only by the involved parties.
- No client INSERT/UPDATE/DELETE policies exist for financial tables. Writes must use RPCs.

The service role bypasses RLS, so every server data module/action performs its own membership/ownership check before using `createAdminClient()`.

## 7. Realtime

Migration adds these tables to `supabase_realtime`:

- `rooms`, `room_participants`, `game_sessions`, `session_participants`,
  `game_rounds`, `round_player_entries`, `round_entry_corrections`,
  `game_transactions`, `settlements`, `settlement_transfers`.

`RoomConnectionProvider` subscribes with room/session filters and debounces `router.refresh()`. Postgres changes are filtered through RLS by Supabase Realtime, so a guest cannot receive another room's rows even if they guess the channel.

The provider also owns explicit connection states, token re-authentication, bounded reconnect backoff, online/visibility resume handling, and authoritative resync. Financial mutations are disabled unless the state is `Connected`, and unknown transaction outcomes are reconciled by idempotency key. See [RECONNECTION.md](RECONNECTION.md).

## 8. Session lifecycle

```
Room (open)
  └── start_session ──> Session (active)
        ├── Round 1 (dealer A, active, limits)
        ├── players submit bets ──> round_player_entries
        ├── players submit results ──> entries waiting for dealer
        ├── dealer verifies / corrects ──> verified entries + audit
        ├── finalize_blackjack_round ──> ledger transfers + Round 2 (same dealer)
        ├── assign_dealer ──> close empty Round N, open Round N+1 (owner only)
        ├── reverse_transaction ──> correction entry
        ├── complete_session ──> Session (completed)
        │     ├── snapshot final balances
        │     ├── settlement + optimized transfers
        │     └── individual debts snapshot
        └── cancel_session ──> Session (cancelled), excluded from stats
```

Changing a dealer never touches `game_transactions` or balances. It is blocked once results are submitted; before that, every player's bet carries into the new round. `complete_session` is also guarded: an unfinalized round with bets or results must be finalized or explicitly overridden before the session can be completed.

## 9. Statistics & leaderboards

`v_profile_stats` aggregates **completed** sessions only for registered profiles,
joining `session_participants.final_balance_cents` to permanent
`room_participants` rows. It is used by profile pages and friends.

`v_leaderboard_stats` combines:

- registered profiles (`is_guest = false`) using the profile name/avatar;
- anonymous guest identities (`is_guest = true`) keyed by auth user ID, using
  the name/avatar from their most recent completed session.

Rows are grouped by `(user_id, currency_symbol)`, so a player who plays IDR and
USD has separate standings, and one currency's cents are never added to another.
The leaderboard defaults to IDR and can be filtered to USD, SGD, or EUR.

For each currency:

- total winnings = sum of positive finals
- total losses = absolute sum of negative finals
- net = winnings − losses
- wins = sessions with positive final
- win rate = wins / sessions

Guests with no completed session are excluded. Guests cannot appear in the
Friends scope because friendships are profile-based. Leaderboard rank is net
descending, then gross winnings, then name. Gross winnings alone is never the
ranking key.

## 10. Tradeoffs & extension points

- **Exact settlement threshold** is 14 non-zero players. 3^14/2 subset transitions is acceptable for a request-scoped computation; above that, greedy runs. The solver is a pure module and can be swapped for ILP/annealing without touching UI or DB.
- **Realtime as invalidation** costs a server render per change burst, but guarantees consistency and keeps financial logic out of the client.
- **Anonymous Auth** is the pragmatic way to get RLS + Realtime for guests without email/password. The guest is still a temporary room-scoped identity, never a profile.
- **Multi-currency** amounts are per-room. Lifetime statistics aggregate raw cents; a production multi-currency deployment should add a normalized base-currency column.
- **Claiming guest history** is intentionally not implemented automatically; the schema columns are ready for an explicit admin/user flow.

## 11. In-Between extension

In-Between rooms share the same room/session/participant/settlement shell but use a different financial ledger:

| Table | Purpose |
| --- | --- |
| `in_between_sessions` | Per-session refill snapshot, current turn, auto-refill switch |
| `in_between_seats` | Turn order, sticky `wants_next_pot`, current-pot eligibility |
| `in_between_pots` | Pot generations; one active pot per session |
| `in_between_pot_entries` | Append-only pot/player ledger (`direction = +1` player→pot, `−1` pot→player) |
| `in_between_turns` | Turn actions (`win`, `lose`, `skip`) and undo audit |

The pot is a virtual bank and is never a participant. Pot balance is derived as `sum(direction × amount)`, and player net is the inverse. A session can only complete once every pot is zero, so player balances sum to zero and the existing optimized settlement engine applies unchanged.

The host controls refills, bets, adjustments, sharing, and ending; players can self-serve turn skips and sticky sit-out/rejoin. All writes are RPC-only, append-only, idempotent, and guarded by game-type checks. Existing Blackjack RPCs reject In-Between sessions, and In-Between RPCs reject Blackjack sessions.
