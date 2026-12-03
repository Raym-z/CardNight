import { MoneyError, assertCents } from "@/lib/finance/money";

export type LedgerEntry = {
  fromParticipantId: string;
  toParticipantId: string;
  amountCents: number;
};

export type Balance = {
  participantId: string;
  balanceCents: number;
};

export type SettlementTransfer = {
  fromParticipantId: string;
  toParticipantId: string;
  amountCents: number;
};

export type IndividualDebt = SettlementTransfer;

export type OptimizationResult = {
  transfers: SettlementTransfer[];
  /** True when the exact minimum-transfer solver was used. */
  exact: boolean;
  /** Number of nonzero balances considered. */
  accountCount: number;
};

const DEFAULT_EXACT_THRESHOLD = 14;

function validateEntry(entry: LedgerEntry) {
  assertCents(entry.amountCents);
  if (entry.amountCents <= 0) throw new MoneyError("Transaction amount must be positive");
  if (!entry.fromParticipantId || !entry.toParticipantId) {
    throw new MoneyError("Both participants are required");
  }
  if (entry.fromParticipantId === entry.toParticipantId) {
    throw new MoneyError("A player cannot pay themselves");
  }
}

export function computeBalances(participantIds: string[], entries: LedgerEntry[]): Balance[] {
  const balances = new Map<string, number>();
  participantIds.forEach((id) => balances.set(id, 0));

  for (const entry of entries) {
    validateEntry(entry);
    if (!balances.has(entry.fromParticipantId)) {
      throw new MoneyError("Payer is not a session participant");
    }
    if (!balances.has(entry.toParticipantId)) {
      throw new MoneyError("Receiver is not a session participant");
    }
    balances.set(
      entry.fromParticipantId,
      (balances.get(entry.fromParticipantId) ?? 0) - entry.amountCents,
    );
    balances.set(
      entry.toParticipantId,
      (balances.get(entry.toParticipantId) ?? 0) + entry.amountCents,
    );
  }

  return participantIds.map((participantId) => ({
    participantId,
    balanceCents: balances.get(participantId) ?? 0,
  }));
}

export function totalCents(balances: Balance[]): number {
  return balances.reduce((sum, balance) => sum + assertCents(balance.balanceCents), 0);
}

export function assertZeroSum(balances: Balance[]): void {
  if (totalCents(balances) !== 0) {
    throw new MoneyError("Participant balances must sum to zero");
  }
}

/**
 * Nets every ledger flow between a pair of players. The result is the
 * "individual debts" view: what each player owes each other player if every
 * pair settles directly, before consolidation.
 */
export function pairwiseDebts(entries: LedgerEntry[]): IndividualDebt[] {
  const netByPair = new Map<string, { low: string; high: string; net: number }>();

  for (const entry of entries) {
    validateEntry(entry);
    const low =
      entry.fromParticipantId < entry.toParticipantId
        ? entry.fromParticipantId
        : entry.toParticipantId;
    const high =
      entry.fromParticipantId < entry.toParticipantId
        ? entry.toParticipantId
        : entry.fromParticipantId;
    const key = `${low}|${high}`;
    const current = netByPair.get(key) ?? { low, high, net: 0 };
    current.net += entry.fromParticipantId === low ? entry.amountCents : -entry.amountCents;
    netByPair.set(key, current);
  }

  const debts: IndividualDebt[] = [];
  for (const { low, high, net } of netByPair.values()) {
    if (net === 0) continue;
    if (net > 0) {
      // Low paid high net; high is the net winner.
      debts.push({ fromParticipantId: low, toParticipantId: high, amountCents: net });
    } else {
      debts.push({ fromParticipantId: high, toParticipantId: low, amountCents: -net });
    }
  }

  return debts.sort(
    (a, b) =>
      b.amountCents - a.amountCents ||
      a.fromParticipantId.localeCompare(b.fromParticipantId) ||
      a.toParticipantId.localeCompare(b.toParticipantId),
  );
}

function clampToZero(value: number): number {
  return Math.abs(value) <= 0 ? 0 : value;
}

/** Greedy largest-debtor / largest-creditor matching. Deterministic. */
export function settleGreedy(balances: Balance[]): SettlementTransfer[] {
  assertZeroSum(balances);

  const debtors = balances
    .filter((balance) => balance.balanceCents < 0)
    .map((balance) => ({
      id: balance.participantId,
      remaining: -balance.balanceCents,
    }))
    .sort((a, b) => b.remaining - a.remaining || a.id.localeCompare(b.id));

  const creditors = balances
    .filter((balance) => balance.balanceCents > 0)
    .map((balance) => ({
      id: balance.participantId,
      remaining: balance.balanceCents,
    }))
    .sort((a, b) => b.remaining - a.remaining || a.id.localeCompare(b.id));

  const transfers: SettlementTransfer[] = [];
  let debtorIndex = 0;
  let creditorIndex = 0;

  while (debtorIndex < debtors.length && creditorIndex < creditors.length) {
    const debtor = debtors[debtorIndex]!;
    const creditor = creditors[creditorIndex]!;
    const amount = Math.min(debtor.remaining, creditor.remaining);
    if (amount > 0) {
      transfers.push({
        fromParticipantId: debtor.id,
        toParticipantId: creditor.id,
        amountCents: amount,
      });
    }
    debtor.remaining -= amount;
    creditor.remaining -= amount;
    if (debtor.remaining === 0) debtorIndex += 1;
    if (creditor.remaining === 0) creditorIndex += 1;
  }

  const leftoverDebt = debtors.reduce((sum, debtor) => sum + debtor.remaining, 0);
  const leftoverCredit = creditors.reduce((sum, creditor) => sum + creditor.remaining, 0);
  if (leftoverDebt !== 0 || leftoverCredit !== 0) {
    throw new MoneyError("Could not settle all balances");
  }

  return transfers;
}

/**
 * Exact minimum-transfer solver for small groups.
 *
 * A set of accounts that sums to zero can always be settled with at most k-1
 * transfers. Minimising transfers is therefore equivalent to partitioning the
 * accounts into the maximum number of disjoint zero-sum groups. We find that
 * partition with a bitmask DP, then settle each group greedily.
 */
function settleExact(balances: Balance[]): SettlementTransfer[] {
  const n = balances.length;
  if (n === 0) return [];
  if (n === 1) {
    if (balances[0]!.balanceCents !== 0) throw new MoneyError("Balances do not sum to zero");
    return [];
  }

  const size = 1 << n;
  const sums = new Array<number>(size).fill(0);
  for (let mask = 1; mask < size; mask += 1) {
    const lowestBit = mask & -mask;
    const index = 31 - Math.clz32(lowestBit);
    sums[mask] = sums[mask ^ lowestBit]! + balances[index]!.balanceCents;
  }

  const groups = new Int16Array(size).fill(-1);
  const choice = new Int32Array(size).fill(0);
  groups[0] = 0;

  for (let mask = 1; mask < size; mask += 1) {
    if (sums[mask] !== 0) continue;
    const pivot = mask & -mask;
    const rest = mask ^ pivot;
    let best = -1;
    let bestSub = 0;

    // Every subset considered contains the pivot, which avoids enumerating
    // the same partition twice.
    for (let subRest = rest; ; subRest = (subRest - 1) & rest) {
      const sub = subRest | pivot;
      if (sums[sub] === 0) {
        const remainingGroups = groups[mask ^ sub]!;
        if (remainingGroups >= 0 && remainingGroups + 1 > best) {
          best = remainingGroups + 1;
          bestSub = sub;
        }
      }
      if (subRest === 0) break;
    }

    if (best >= 0) {
      groups[mask] = best;
      choice[mask] = bestSub;
    }
  }

  if (groups[size - 1]! < 0) {
    // Should be unreachable because the full set sums to zero.
    return settleGreedy(balances);
  }

  const transfers: SettlementTransfer[] = [];
  let mask = size - 1;
  while (mask !== 0) {
    const sub = choice[mask]!;
    if (sub === 0) return settleGreedy(balances);
    const subset = balances.filter((_, index) => (sub & (1 << index)) !== 0);
    transfers.push(...settleGreedy(subset));
    mask ^= sub;
  }

  return transfers;
}

export function optimizeSettlements(
  balances: Balance[],
  options: { exactThreshold?: number } = {},
): OptimizationResult {
  assertZeroSum(balances);
  const threshold = options.exactThreshold ?? DEFAULT_EXACT_THRESHOLD;
  const active = balances
    .filter((balance) => balance.balanceCents !== 0)
    .map((balance) => ({
      participantId: balance.participantId,
      balanceCents: clampToZero(balance.balanceCents),
    }));

  if (active.length === 0) {
    return { transfers: [], exact: true, accountCount: 0 };
  }

  if (active.length <= threshold) {
    return {
      transfers: settleExact(active).sort(sortTransfers),
      exact: true,
      accountCount: active.length,
    };
  }

  return {
    transfers: settleGreedy(active).sort(sortTransfers),
    exact: false,
    accountCount: active.length,
  };
}

function sortTransfers(a: SettlementTransfer, b: SettlementTransfer) {
  return (
    b.amountCents - a.amountCents ||
    a.fromParticipantId.localeCompare(b.fromParticipantId) ||
    a.toParticipantId.localeCompare(b.toParticipantId)
  );
}

/**
 * Confirms that a settlement transfer list exactly cancels every balance. Used
 * before sending a plan to the database, which validates it again.
 */
export function validateTransfersAgainstBalances(
  balances: Balance[],
  transfers: SettlementTransfer[],
): void {
  assertZeroSum(balances);
  const netSent = new Map<string, number>();
  const participantIds = new Set(balances.map((balance) => balance.participantId));

  for (const transfer of transfers) {
    if (!Number.isSafeInteger(transfer.amountCents) || transfer.amountCents <= 0) {
      throw new MoneyError("Transfer amount must be positive");
    }
    if (!participantIds.has(transfer.fromParticipantId) || !participantIds.has(transfer.toParticipantId)) {
      throw new MoneyError("Transfer references an unknown participant");
    }
    if (transfer.fromParticipantId === transfer.toParticipantId) {
      throw new MoneyError("A player cannot pay themselves");
    }
    netSent.set(
      transfer.fromParticipantId,
      (netSent.get(transfer.fromParticipantId) ?? 0) + transfer.amountCents,
    );
    netSent.set(
      transfer.toParticipantId,
      (netSent.get(transfer.toParticipantId) ?? 0) - transfer.amountCents,
    );
  }

  for (const balance of balances) {
    if ((netSent.get(balance.participantId) ?? 0) !== -balance.balanceCents) {
      throw new MoneyError("Transfers do not settle every balance");
    }
  }
}

export function transferCountSaved(individualDebts: number, optimizedTransfers: number): number {
  return Math.max(0, individualDebts - optimizedTransfers);
}
