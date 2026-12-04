# Financial model & settlement engine

## 1. Units

Every monetary value is an integer number of **minor units** (cents).

- Parsed by `parseAmountToCents()` from human input (`"12.5"` → `1250`).
- Stored as Postgres `bigint` (`amount_cents`, `balance_cents`).
- Never converted to a float for arithmetic. Formatting is the only place division
  by 100 happens, via `Intl.NumberFormat`.
- IDR uses Indonesian grouping (`IDR 15.000`); USD, SGD, and EUR use `en-US`
  grouping. Leaderboard totals are filtered per currency.

Negative input is rejected at three layers:

1. Zod form validation.
2. `parseAmountToCents()` (`-5` → `null`).
3. Postgres check constraint (`amount_cents > 0`).

## 2. Ledger invariant

A session seat starts at zero. The only mutation is a transfer:

```
from.balance -= amount
to.balance   += amount
```

So for every insertion:

```
SUM(all session balances) = 0
```

`v_session_balances` is a computed aggregate over `game_transactions`. There is no
mutable “current balance” column to drift. `complete_session` asserts the sum is
zero before snapshotting; the session detail UI continuously shows the sum badge.

The optional **starting stack** on a room is informational (buy-in label). It is
stored on `session_participants.starting_balance_cents` but is not part of the
net zero-sum balance.

## 2b. Round result → ledger

A player's round entry stores the bet, result type, and final net cents:

| Result | Net cents |
| --- | --- |
| Win | `+bet` |
| Lose | `−bet` |
| Draw | `0` |
| Blackjack | `round(bet × 1.5)` — half-up in integer cents |
| Manual | the entered signed amount |

Only the **net** is written to the ledger when the dealer finalizes the round:

```
player net > 0  →  dealer pays player
player net < 0  →  player pays dealer
player net = 0  →  no transaction
```

The original bet is never a separate transfer, so a blackjack is one `+1.5×`
entry, not a stake payment plus a payout. The dealer's balance is therefore the
inverse of the sum of player nets, and the session stays zero-sum by
construction.

Finalization is a single Postgres transaction:

1. lock the round and verify the dealer;
2. require every entry to be verified/corrected (or explicitly voided by an
   override);
3. insert the net transfers with the round’s finalization key;
4. close the round and create the next round with the same dealer and limits;
5. carry every existing bet into the next round as an editable, already-placed bet.

The finalization key makes an uncertain retry return the same next round. A
second different key cannot finalize the round again. Finishing the session is
blocked while any unfinalized round still has bets or results, so verified
money cannot be silently discarded.

## 3. Append-only corrections

- Normal entry: `kind = 'transfer'`, `from ≠ to`, positive amount.
- Adjustment: `kind = 'adjustment'` (same two-party shape, note explains why).
- Reversal:
  1. insert a new row with `from`/`to` swapped, `kind='reversal'`, `reversal_of=original`;
  2. set `original.reversed_at` and `original.reversed_by`;
  3. unique `reversal_of` blocks a second reversal.

Reversals remain in history and are visibly struck through. Balances include both
the original and the reversal, so the reversal cancels it exactly.

Completed/cancelled sessions reject all new inserts (trigger + RPC checks).

Idempotency: a client-generated UUID is unique on `game_transactions`. The RPC
returns the original transaction if the key and payload match, and rejects the key
if it is reused for a different payload. This makes double-taps/network retries
safe.

## 4. Individual debts

Before consolidation, every pair of players is netted:

```
pairNet(A,B) = sum(A→B) − sum(B→A)
```

- `pairNet > 0` means A paid B net → **A owes B**.
- `pairNet < 0` means B owes A.

This produces the “Who I owe / Who owes me / All individual debts” view. It is
derived from the immutable ledger, so it can always be reproduced.

Example:

```
A → B $20
B → C $20
```

Individual debts: A owes B $20; B owes C $20. Balances: A −20, B 0, C +20.

## 5. Optimized settlement

### Greedy (fallback, and inside exact groups)

1. Split balances into debtors (`<0`) and creditors (`>0`), discard zeroes.
2. Sort both descending by remaining amount (tie-break by participant ID).
3. Match largest debtor with largest creditor for `min(remaining)`.
4. Advance whichever side reaches zero.
5. Total transfers = number of nonzero accounts − 1.

This is deterministic, always valid, and near-optimal in typical cases.

### Exact minimum transfers (≤ 14 non-zero accounts)

A set of accounts that sums to zero can always be settled with `k − 1` transfers
for `k` accounts. Minimising transfers is therefore equivalent to **partitioning
the accounts into the maximum number of disjoint zero-sum groups**:

```
minTransfers = n − maxZeroSumGroups
```

The solver:

1. Enumerates all bitmasks and computes their balance sums.
2. DP over masks: `groups[mask] = max(1 + groups[mask \ sub])` over zero-sum
   submasks that contain the mask's lowest set bit (avoids duplicate partitions).
3. Reconstructs the disjoint zero-sum groups.
4. Runs greedy inside each group; a group with no proper zero-sum subset needs
   exactly `k − 1` transfers.

Complexity is `O(3^n)` time and `O(2^n)` memory. Above 14 accounts the solver
falls back to greedy and reports `exact: false`.

### Multiple valid solutions

The solver returns one deterministic minimum plan. Tests assert transfer count,
total transferred, and exact cancellation, not a single expected permutation.

### Validation layers

1. `validateTransfersAgainstBalances()` in TypeScript before the RPC.
2. `complete_session` in Postgres:
   - parties must be session seats;
   - amounts positive integers;
   - distinct parties;
   - per-seat `sent − received = −finalBalance`;
   - total transferred = total positive balance;
   - individual debt snapshot independently satisfies the same per-seat equation;
   - balance sum is zero.

If any check fails, the whole function transaction rolls back.

## 6. Worked examples

### One debt each way

```
A  −2000
B  +2000
```

Plan: A → B 2000 (1 transfer).

### Four players, three debtors/creditors

```
A −5000, B −3000, C +4000, D +4000
```

Greedy/exact: A→C 4000, B→D 3000, A→D 1000 (3 transfers).

### Consolidating a chain

Ledger: B→A 20, C→B 15, D→C 15.

Final: A +2000, B −500, C 0, D −1500.

- Individual debts: B→A 2000, C→B 1500, D→C 1500 (3).
- Optimized: D→A 1500, B→A 500 (2).
- Saved: 1 transfer.

This exact scenario is seeded in **Friday Night Gambling**.

### All zero

No transfers; settlement is created with `total_cents = 0` and
`transfer_count = 0`. UI says “Everyone finished exactly even.”

## 7. Settlement plan

Settlement is a derived plan, not a payment tracker:

- `complete_session` stores the optimized transfer list and the individual debt
  snapshot.
- The plan is read-only after creation. There is no pending/paid/confirmed state.
- Finishing the session never changes `game_transactions` or
  `session_participants.final_balance_cents`.
- The UI presents the optimized plan and the underlying pairwise debts.

## 8. Test matrix

`npm test` covers:

| Case | Test |
| --- | --- |
| One debtor / one creditor | `settlement.test.ts` |
| Multiple debtors and creditors | same |
| Zero-balance players filtered | same |
| Exactly offsetting balances | same |
| Multiple valid combinations / minimum count | same |
| Win / lose / draw / blackjack / manual nets | `blackjack.test.ts` |
| Blackjack half-cent rounding | `blackjack.test.ts` |
| Bet below/above limits, zero/negative bets | `blackjack.test.ts` + integration suite |
| Dealer cannot bet; only entry owner submits | integration suite |
| Dealer verification and correction audit | integration suite |
| Verified results cannot be player-edited | integration suite |
| Finalize requires resolved entries; override voids explicitly | integration suite |
| Dealer and limits persist into the next round | integration suite |
| Bets carry into the next round and remain editable | integration suite |
| Carried bets survive a dealer change | integration suite |
| Finalization is idempotent and writes once | integration suite |
| Realtime round-entry updates | integration suite |
| Guest leaderboard aggregation | integration suite (same guest across rooms, latest completed name, separate new guest identity) |
| Leaderboard currency separation | integration suite (USD and IDR rows stay separate) |
| IDR thousands separators | `money.test.ts` (`IDR 15.000`) |
| Decimal currency amounts | `money.test.ts` + settlement cents |
| Negative / zero transaction attempts | money + `computeBalances` |
| Duplicate submissions | integration suite (idempotency replay, single row) |
| Session cancellation | integration suite (write rejected) |
| Transaction reversal | unit balance + integration RPC |
| Settlement completion stores the plan without changing final balances | integration suite |
| Sum of balances = 0 | unit invariants + integration view assertion |
| Large group fallback | 20-account greedy test |
| Invalid/unbalanced plan | `validateTransfersAgainstBalances` tests |

Run:

```bash
npm test
npm run test:integration
```

## 9. In-Between pot ledger

In-Between uses the same integer-cent and zero-sum rules, with a virtual pot as the bank:

```
pot      = Σ(direction × amount_cents)   // +1 player→pot, −1 pot→player
playerNet = Σ(−direction × amount_cents) // winnings − refills − losses
```

- Refills, losing bets, and manual deposits go **into** the pot.
- Winning bets, equal shares, refunds, and manual withdrawals come **out**.
- Entries are append-only; undo inserts an opposite `reversal` entry and marks the original.
- The pot cannot go negative: a win/withdrawal is validated against the current pot.
- At completion the pot must be `0`, so player nets sum to zero. The end-game snapshot is then run through the same exact/greedy settlement solver as Blackjack.
- A bet-free current pot is refunded exactly to each contributor on end; a pot with bets must be shared or emptied first.
- All of the above is implemented in `end_in_between_game`, which is separate from `complete_session`; Blackjack completion rejects In-Between sessions and vice versa.
