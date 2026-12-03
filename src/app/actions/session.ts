"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  errorMessage,
  firstIssue,
  type ActionResult,
  type FormState,
} from "@/lib/action-state";
import { getAuthContext, requireUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  assertZeroSum,
  computeBalances,
  optimizeSettlements,
  pairwiseDebts,
  validateTransfersAgainstBalances,
  type LedgerEntry,
} from "@/lib/finance/settlement";
import { parseAmountToCents, parseSignedAmountToCents } from "@/lib/finance/money";
import {
  correctRoundEntrySchema,
  finalizeRoundSchema,
  resolveTransactionSchema,
  reverseTransactionSchema,
  roundBetLimitsSchema,
  submitRoundBetSchema,
  submitRoundResultSchema,
  transactionSchema,
  verifyRoundEntrySchema,
} from "@/lib/validation";

export async function recordTransactionAction(
  input: unknown,
): Promise<ActionResult<{ transactionId: string }>> {
  const context = await requireUser();
  const parsed = transactionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };

  const amountCents = parseAmountToCents(parsed.data.amount);
  if (!amountCents) return { ok: false, error: "Enter an amount greater than zero" };
  if (parsed.data.fromParticipantId === parsed.data.toParticipantId) {
    return { ok: false, error: "Choose two different players" };
  }

  const { data, error } = await context.supabase.rpc("record_transaction", {
    p_session_id: parsed.data.sessionId,
    p_from_participant_id: parsed.data.fromParticipantId,
    p_to_participant_id: parsed.data.toParticipantId,
    p_amount_cents: amountCents,
    p_note: parsed.data.note ?? undefined,
    p_idempotency_key: parsed.data.idempotencyKey,
    p_kind: "transfer",
  });

  if (error || !data) return { ok: false, error: errorMessage(error) };
  return { ok: true, transactionId: data.id };
}

/**
 * Read-only reconciliation for a submission whose client never received a
 * response. RLS ensures the caller can only inspect their own room's session.
 */
export async function resolveTransactionSubmissionAction(input: unknown): Promise<
  ActionResult<{
    found: boolean;
    transactionId: string | null;
    sessionStatus: "active" | "completed" | "cancelled" | null;
  }>
> {
  const context = await requireUser();
  const parsed = resolveTransactionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };

  const [{ data: transaction, error: transactionError }, { data: session, error: sessionError }] =
    await Promise.all([
      context.supabase
        .from("game_transactions")
        .select("id")
        .eq("idempotency_key", parsed.data.idempotencyKey)
        .eq("session_id", parsed.data.sessionId)
        .maybeSingle(),
      context.supabase
        .from("game_sessions")
        .select("status")
        .eq("id", parsed.data.sessionId)
        .maybeSingle(),
    ]);

  if (transactionError) return { ok: false, error: errorMessage(transactionError) };
  if (sessionError) return { ok: false, error: errorMessage(sessionError) };
  if (!session) return { ok: false, error: "Session unavailable" };

  return {
    ok: true,
    found: Boolean(transaction),
    transactionId: transaction?.id ?? null,
    sessionStatus: session.status,
  };
}

export async function reverseTransactionAction(
  input: unknown,
): Promise<ActionResult<{ transactionId: string }>> {
  const context = await requireUser();
  const parsed = reverseTransactionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };

  const { data, error } = await context.supabase.rpc("reverse_transaction", {
    p_transaction_id: parsed.data.transactionId,
    p_reason: parsed.data.reason ?? undefined,
    p_idempotency_key: parsed.data.idempotencyKey,
  });
  if (error || !data) return { ok: false, error: errorMessage(error) };
  return { ok: true, transactionId: data.id };
}

export async function assignDealerAction(
  sessionId: string,
  dealerSessionParticipantId: string,
): Promise<ActionResult> {
  await requireUser();
  const { supabase } = await getAuthContext();
  const { error } = await supabase.rpc("assign_dealer", {
    p_session_id: sessionId,
    p_dealer_participant_id: dealerSessionParticipantId,
  });
  if (error) return { ok: false, error: errorMessage(error) };
  return { ok: true };
}

export async function endRoundAction(sessionId: string): Promise<ActionResult> {
  await requireUser();
  const { supabase } = await getAuthContext();
  const { error } = await supabase.rpc("end_dealer_round", { p_session_id: sessionId });
  if (error) return { ok: false, error: errorMessage(error) };
  return { ok: true };
}

export async function setRoundBetLimitsAction(input: unknown): Promise<ActionResult> {
  await requireUser();
  const parsed = roundBetLimitsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };

  const minCents = parseAmountToCents(parsed.data.minAmount);
  const maxCents = parseAmountToCents(parsed.data.maxAmount);
  if (!minCents) return { ok: false, error: "Enter a minimum bet greater than zero" };
  if (!maxCents) return { ok: false, error: "Enter a maximum bet greater than zero" };
  if (maxCents < minCents) {
    return { ok: false, error: "Maximum bet must be at least the minimum" };
  }

  const { supabase } = await getAuthContext();
  const { error } = await supabase.rpc("set_round_bet_limits", {
    p_round_id: parsed.data.roundId,
    p_min_bet_cents: minCents,
    p_max_bet_cents: maxCents,
  });
  if (error) return { ok: false, error: errorMessage(error) };
  return { ok: true };
}

export async function submitRoundBetAction(
  input: unknown,
): Promise<ActionResult<{ revision: number }>> {
  await requireUser();
  const parsed = submitRoundBetSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };

  const betCents = parseAmountToCents(parsed.data.amount);
  if (!betCents) return { ok: false, error: "Enter a bet greater than zero" };

  const { supabase } = await getAuthContext();
  const { data, error } = await supabase.rpc("submit_round_bet", {
    p_entry_id: parsed.data.entryId,
    p_bet_cents: betCents,
    p_expected_revision: parsed.data.expectedRevision,
  });
  if (error || !data) return { ok: false, error: errorMessage(error) };
  return { ok: true, revision: data.revision };
}

export async function submitRoundResultAction(
  input: unknown,
): Promise<ActionResult<{ revision: number }>> {
  await requireUser();
  const parsed = submitRoundResultSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };

  let manualCents: number | null = null;
  if (parsed.data.resultType === "manual") {
    manualCents = parseSignedAmountToCents(parsed.data.manualAmount ?? "");
    if (manualCents === null) {
      return { ok: false, error: "Enter a valid manual net amount" };
    }
  }

  const { supabase } = await getAuthContext();
  const { data, error } = await supabase.rpc("submit_round_result", {
    p_entry_id: parsed.data.entryId,
    p_result_type: parsed.data.resultType,
    p_manual_net_cents: manualCents ?? undefined,
    p_expected_revision: parsed.data.expectedRevision,
  });
  if (error || !data) return { ok: false, error: errorMessage(error) };
  return { ok: true, revision: data.revision };
}

export async function verifyRoundEntryAction(input: unknown): Promise<ActionResult> {
  await requireUser();
  const parsed = verifyRoundEntrySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };

  const { supabase } = await getAuthContext();
  const { error } = await supabase.rpc("verify_round_entry", {
    p_entry_id: parsed.data.entryId,
    p_expected_revision: parsed.data.expectedRevision,
  });
  if (error) return { ok: false, error: errorMessage(error) };
  return { ok: true };
}

export async function verifyAllRoundResultsAction(roundId: string): Promise<ActionResult<{ count: number }>> {
  await requireUser();
  const { supabase } = await getAuthContext();
  const { data, error } = await supabase.rpc("verify_all_round_results", { p_round_id: roundId });
  if (error) return { ok: false, error: errorMessage(error) };
  return { ok: true, count: data ?? 0 };
}

export async function correctRoundEntryAction(
  input: unknown,
): Promise<ActionResult<{ revision: number }>> {
  await requireUser();
  const parsed = correctRoundEntrySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };

  let manualCents: number | null = null;
  if (parsed.data.resultType === "manual") {
    manualCents = parseSignedAmountToCents(parsed.data.manualAmount ?? "");
    if (manualCents === null) {
      return { ok: false, error: "Enter a valid manual net amount" };
    }
  }

  const { supabase } = await getAuthContext();
  const { data, error } = await supabase.rpc("correct_round_entry", {
    p_entry_id: parsed.data.entryId,
    p_result_type: parsed.data.resultType,
    p_manual_net_cents: manualCents ?? undefined,
    p_reason: parsed.data.reason ?? undefined,
    p_expected_revision: parsed.data.expectedRevision,
  });
  if (error || !data) return { ok: false, error: errorMessage(error) };
  return { ok: true, revision: data.revision };
}

export async function finalizeRoundAction(
  input: unknown,
): Promise<ActionResult<{ nextRoundId: string }>> {
  await requireUser();
  const parsed = finalizeRoundSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };

  const { supabase } = await getAuthContext();
  const { data, error } = await supabase.rpc("finalize_blackjack_round", {
    p_round_id: parsed.data.roundId,
    p_idempotency_key: parsed.data.idempotencyKey,
    p_allow_incomplete: parsed.data.allowIncomplete,
  });
  if (error || !data) return { ok: false, error: errorMessage(error) };
  return { ok: true, nextRoundId: data };
}

export async function cancelSessionAction(sessionId: string): Promise<ActionResult> {
  const { user, supabase } = await requireUser();
  if (!user) return { ok: false, error: "Not signed in" };
  const { error } = await supabase.rpc("cancel_session", { p_session_id: sessionId });
  if (error) return { ok: false, error: errorMessage(error) };
  revalidatePath("/dashboard");
  revalidatePath("/history");
  return { ok: true };
}

export async function markTransferPaidAction(transferId: string): Promise<ActionResult> {
  await requireUser();
  const { supabase } = await getAuthContext();
  const { error } = await supabase.rpc("mark_transfer_paid", { p_transfer_id: transferId });
  if (error) return { ok: false, error: errorMessage(error) };
  return { ok: true };
}

export async function confirmTransferAction(transferId: string): Promise<ActionResult> {
  await requireUser();
  const { supabase } = await getAuthContext();
  const { error } = await supabase.rpc("confirm_transfer", { p_transfer_id: transferId });
  if (error) return { ok: false, error: errorMessage(error) };
  return { ok: true };
}

export async function completeSessionAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const sessionId = String(formData.get("sessionId") ?? "");
  const { user } = await requireUser();
  const admin = createAdminClient();

  const { data: session } = await admin.from("game_sessions").select("*").eq("id", sessionId).maybeSingle();
  if (!session) return { error: "Session not found" };
  if (session.status !== "active") return { error: "This session is not active" };

  const { data: room } = await admin.from("rooms").select("*").eq("id", session.room_id).maybeSingle();
  if (!room) return { error: "Room not found" };
  if (room.owner_id !== user.id) return { error: "Only the room owner can finish a session" };

  const [{ data: sessionParticipants }, { data: transactions }] = await Promise.all([
    admin.from("session_participants").select("*").eq("session_id", sessionId),
    admin
      .from("game_transactions")
      .select("*")
      .eq("session_id", sessionId)
      .order("created_at", { ascending: true }),
  ]);

  if (!sessionParticipants?.length) return { error: "Session has no participants" };

  const participantIds = sessionParticipants.map((participant) => participant.id);
  const ledger: LedgerEntry[] = (transactions ?? []).map((transaction) => ({
    fromParticipantId: transaction.from_participant_id,
    toParticipantId: transaction.to_participant_id,
    amountCents: Number(transaction.amount_cents),
  }));

  try {
    const balances = computeBalances(participantIds, ledger);
    assertZeroSum(balances);
    const individualDebts = pairwiseDebts(ledger);
    const optimization = optimizeSettlements(balances);
    validateTransfersAgainstBalances(balances, optimization.transfers);

    const payloadTransfers = optimization.transfers.map((transfer) => ({
      fromParticipantId: transfer.fromParticipantId,
      toParticipantId: transfer.toParticipantId,
      amountCents: transfer.amountCents,
    }));
    const payloadDebts = individualDebts.map((debt) => ({
      fromParticipantId: debt.fromParticipantId,
      toParticipantId: debt.toParticipantId,
      amountCents: debt.amountCents,
    }));

    const { supabase } = await getAuthContext();
    const { error } = await supabase.rpc("complete_session", {
      p_session_id: sessionId,
      p_optimized_transfers: payloadTransfers,
      p_individual_debts: payloadDebts,
    });
    if (error) return { error: errorMessage(error) };
  } catch (error) {
    return { error: errorMessage(error) };
  }

  revalidatePath("/", "layout");
  redirect(`/rooms/${session.room_id}/session/${sessionId}?settled=1`);
}
