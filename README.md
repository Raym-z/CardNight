# CardNight

A private, real-time scorekeeper for physical card nights. Players keep playing Blackjack or In-Between with real cards; CardNight tracks who won, who lost, who is dealing, the pot, and the smallest possible set of payments needed to settle up.

No card dealing, no hand evaluation, no slot-machine gimmicks — just an honest, live ledger.

## Highlights

- **Live zero-sum balances** across every phone at the table (Supabase Realtime).
- **Reconnect-hardened realtime** with Connected / Reconnecting / Offline / Syncing states, token re-auth, resume resync, bounded backoff, manual recovery, and crash-safe idempotency recovery.
- **Player-driven rounds** — each player submits their own bet and result; the dealer verifies, corrects, and advances the round.
- **Dealer rounds** that carry the same dealer and bet limits forward without ever resetting session balances.
- **Append-only ledger** with idempotent submissions and reversible corrections.
- **Optimized debt settlement** using an exact minimum-transfer solver for groups up to 14, with a greedy fallback.
- **Individual debts view** preserved alongside the optimized plan.
- **Guest-first joining** — one tap, funny name, DiceBear avatar, no account.
- **Fixed currency choices** — IDR by default, plus USD, SGD, and EUR. Leaderboards are filtered per currency.
- **Guest leaderboard identities** — guests are ranked by their anonymous session, with their latest completed-game name, without a claim flow.
- **Registered identity** with unique display names, avatars, friendships, lifetime stats, and leaderboards.
- **Full history** with paginated round-by-round bets, results, corrections, and settlement plans.
- **Mobile-first active-session UI** with large touch targets, one-tap result buttons, and dealer review.

## Stack

- Next.js 15 App Router + TypeScript (strict)
- Tailwind CSS 4 + shadcn-style Radix primitives
- Supabase: Postgres, Auth, Realtime, Storage (local via Docker)
- Zod validation
- Vercel Analytics
- Vitest unit tests + a database integration suite

## Quick start

Requirements: Node.js 20+, Docker Desktop, npm.

```bash
npm install
npx supabase start          # local stack (this project uses ports 54421/54422)

# macOS / Linux
cp .env.example .env.local
# Windows PowerShell
# Copy-Item .env.example .env.local

npm run db:reset            # applies migrations + RLS + RPCs
npm run seed                # demo players, rooms, and sessions
npm run dev                 # http://localhost:3000
```

Then fill `.env.local` with the keys printed by `npx supabase status`.

> For local development, use the **`ANON_KEY`** and **`SERVICE_ROLE_KEY`** JWT
> values. The newer `sb_publishable_…` / `sb_secret_…` pair works for the
> browser/PostgREST client, but the local GoTrue Admin API used by
> `npm run seed` and the integration suite expects the JWT service-role key.

> This repo's `supabase/config.jsonc` deliberately moves the local stack to
> **54421 (API) / 54422 (DB) / 54423 (Studio) / 54424 (Mailpit)** so it can run
> alongside other Supabase projects on the same machine.

Grab the local credentials with:

```bash
npx supabase status
```

Put them into `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54421
NEXT_PUBLIC_SUPABASE_ANON_KEY=<ANON_KEY>
SUPABASE_SERVICE_ROLE_KEY=<SERVICE_ROLE_KEY>
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

### Hosted Supabase

For a cloud project, link it and push migrations explicitly (the CLI defaults
`db push` to the local stack):

```bash
npx supabase link --project-ref <project-ref>
npx supabase db push --remote
```

Enable **Allow anonymous sign-ins** in the hosted Auth settings so guest room
joining works. Set `NEXT_PUBLIC_SITE_URL` to the deployed URL so invitation links
point at the right host.

### Demo data

`npm run seed` creates six accounts (password **`cardnight123`):

| Email | Name |
| --- | --- |
| `alex@cardnight.demo` | Alex Rivera |
| `sam@cardnight.demo` | Sam Okafor |
| `jordan@cardnight.demo` | Jordan Lee |
| `riley@cardnight.demo` | Riley Chen |
| `casey@cardnight.demo` | Casey Novak |
| `morgan@cardnight.demo` | Morgan Blake |

Rooms:

- `FRIYAY88` — **Friday Night Gambling**, a completed session with 3 individual debts consolidated into 2 transfers, plus one transfer awaiting confirmation.
- `THURSDY9` — **Thursday Night Blackjack**, a live session with a guest and an active dealer round.
- `PUBLIC42` — **Rookie Table**, a public/discoverable room.

Invitation URLs look like `http://localhost:3000/join/FRIYAY88`.

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Next.js dev server |
| `npm run build` | Production build |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Financial unit tests (Vitest) |
| `npm run test:integration` | Live RPC/RLS integration suite against local Supabase |
| `npm run seed` | Recreate demo accounts, friendships, rooms and sessions |
| `npm run db:reset` | Reset local DB and re-apply migrations |
| `npm run db:types` | Regenerate `src/lib/database.types.ts` |
| `npm run db:start` / `db:stop` | Start / stop local Supabase |

The integration suite creates isolated test users and rooms, exercises every
financial RPC (including negative amounts, duplicate submissions, reversals,
completion, cancellation and guest RLS isolation), simulates missed realtime
events and reconnects with simultaneous transactions, then deletes its data.
See [docs/RECONNECTION.md](docs/RECONNECTION.md) for the connection state
machine and recovery rules.

## Project structure

```
src/
  app/
    (auth)/                 login + register
    (app)/                  authenticated shell: dashboard, rooms, friends,
                            leaderboard, history, profile, settings
    join/[code]/            public invite landing + guest join
    actions/                server actions (auth, rooms, sessions, friends, profile)
    globals.css             dark design system + Tailwind theme
  components/
    room/                   live tracker, dealer panel, settlement, round ledger
    profile/                stats chart, profile form/actions
    friends/                request + search actions
    ui/                     shadcn-style primitives
  lib/
    finance/                pure money + settlement algorithms and tests
    data/                   server-only read queries
    supabase/               browser, server and service-role clients
    auth.ts                 session + profile resolution
supabase/
  migrations/               schema, RLS, views and all financial RPCs
  config.jsonc              local ports / anonymous auth enabled
  seed.sql                  intentionally empty (seed uses the Admin API)
scripts/
  seed.mjs                  demo data
  integration-test.mjs      end-to-end database checks
docs/
  ARCHITECTURE.md
  FINANCIAL-MODEL.md
  RECONNECTION.md
```

## Player-driven blackjack rounds

1. The room owner assigns a dealer. The dealer sets a minimum and maximum bet; limits lock when the first bet is placed.
2. Every other player confirms **their own** bet within those limits. Bets carry into the next round by default and can be edited before submitting a result.
3. Each player submits a result: **Win**, **Lose**, **Draw**, **Blackjack** (1.5× net profit), or a **manual net amount**.
4. The dealer verifies each submission or corrects it. Corrections are auditable in round history.
5. **Next Round** atomically writes one net ledger transfer per player, updates balances, closes the round, and opens a fresh round with the same dealer, limits, and carried bets. Pending entries block advancing unless the dealer explicitly overrides; overrides are marked **Not settled** and write no transaction.

Only net results are recorded — the original stake is never a separate payment. Bet and result submissions use optimistic revision checks, and finalization is idempotent, so retries cannot double-count a round. A session cannot be finished while an unfinalized round still has bets or results; finalize the round (or explicitly override it) first.

## In-Between pot tracker

In-Between rooms are a second game type chosen when the room is created. The pot is **virtual**: every player has a live net balance (`winnings − refills − losses`), and the app generates the final player-to-player settlement when the host ends the game.

1. Starting the game immediately opens the first pot and charges every player the room's **pot refill** amount.
2. Players take turns clockwise. The host records **Win** or **Lose** for any player in the current pot; a win takes from the pot, a loss adds to it. Bets cannot exceed the pot, and an all-in win empties the pot and automatically collects the next one.
3. Players can skip a bad hand without verification. They can also **sit out** the next pot; sitting out is sticky until they explicitly rejoin, and removes them from that pot's refill, turn rotation, winnings, and share. Rejoining takes effect at the next pot collection.
4. The host can reorder players, set the current turn, adjust the pot (attributed to a player so balances stay zero-sum), share the pot equally, or end the game.
5. Ending with a bet-free current pot refunds each contributor exactly. Ending with an active pot that has bets is blocked until the host shares it or the pot reaches zero.
6. Completion writes every player's final balance and reuses the optimized settlement engine. Live balances, pot activity, history, and the leaderboard all update through the existing realtime/read model.

## Financial model in one minute

- Every amount is an **integer number of cents**. No floating point math anywhere.
- A session starts at `0` net for every player. The room's optional “starting stack” is informational (a buy-in label) and never enters the zero-sum ledger.
- A transaction is always a positive transfer `from → to`. One entry moves `−amount` and `+amount`; therefore `SUM(balances) = 0` by construction.
- A finalized round creates one transfer per non-zero player net: a player win is paid by the dealer, and a player loss is paid to the dealer. The dealer’s balance is always the inverse of the combined player results.
- Transactions are **append-only**. Corrections insert a reversal entry and mark the original reversed; nothing is overwritten.
- Completed and cancelled sessions are immutable at the database level.
- Settlement plans are derived from the ledger and **never** modify game balances.

Read [docs/FINANCIAL-MODEL.md](docs/FINANCIAL-MODEL.md) for the exact settlement algorithm and test matrix.

## Authentication & guest identity

- Registered players use Supabase email/password auth and have a `profiles` row.
- Guests use a Supabase **anonymous session** — no email, no password, no profile. Their identity lives in `room_participants` with `is_guest = true`, scoped to one room and persisted by the auth cookie across refreshes.
- Guest names are generated from a 64 × 64 word list (4,096 combinations), retried on collision, and avatars are deterministic DiceBear SVGs.
- Guests appear on the leaderboard under their anonymous auth identity. Their row uses the latest completed-game name and aggregates completed results in the selected currency. A new anonymous session creates a separate identity; there is no automatic history merge.
- `room_participants.claimed_by` / `claimed_at` are reserved so guest history can be explicitly claimed later. Registration deliberately **does not** link anonymous history; signing up while anonymous signs the guest session out first.

More detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#identity-model).

## Settlement algorithm

1. Net every pair of players from the transaction ledger → the “individual debts” view.
2. Compute final balances.
3. For ≤ 14 non-zero players, find the **exact minimum number of transfers** via bitmask DP: minimise transfers ⇔ partition accounts into the maximum number of disjoint zero-sum groups, then settle each group greedily.
4. For larger groups (or as a fast fallback) use deterministic largest-debtor / largest-creditor matching.
5. Validate the plan in TypeScript and again in Postgres (`complete_session`) before persisting.
6. Store the optimized transfer list **and** a snapshot of the individual debts, so history never loses the derivation.

Example: A → B $20, B → C $20 becomes **A → C $20** (2 debts, 1 transfer).

## Security model

- RLS on every table. Room data is readable only by active room members; public rooms expose only their room row for discovery.
- All writes go through `SECURITY DEFINER` RPCs with explicit `auth.uid()` checks, or through server actions that verify ownership.
- The service-role key is server-only (`src/lib/supabase/admin.ts` imports `server-only`).
- Financial RPCs validate amounts, participants, dealer/owner role, session state, idempotency key, and settlement balance cancellation.
- Guests can only read/write the room they hold a participant row in.
- Password hashes live in `room_secrets`, a table with RLS enabled and no client policy.

## Known scope / deliberate choices

- Rooms are Blackjack or In-Between, fixed at creation. No card/deck gameplay is simulated; In-Between is a pot, turn, and balance tracker.
- Public-room discovery is implemented as a visibility flag; private rooms are link-only.
- Leaderboards are filtered per room currency, so IDR, USD, SGD, and EUR totals are never mixed. IDR amounts use Indonesian thousands separators, e.g. `IDR 15.000`.
- The settlement snapshot is generated at session completion. New transactions are blocked afterwards; corrections require a future explicit audit workflow.
- Profile images are validated (type/size) and stored in the public `avatars` bucket.
