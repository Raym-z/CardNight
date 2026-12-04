"use server";

import { revalidatePath } from "next/cache";

import { errorMessage, firstIssue, type ActionResult } from "@/lib/action-state";
import { getAuthContext, requireUser } from "@/lib/auth";
import { getInBetweenDetails } from "@/lib/data/in-between";
import { parseAmountToCents } from "@/lib/finance/money";
import {
  computeInBetweenFinalBalances,
  type InBetweenLedgerEntry,
} from "@/lib/finance/in-between";
import {
  assertZeroSum,
  optimizeSettlements,
  validateTransfersAgainstBalances,
} from "@/lib/finance/settlement";
import {
  inBetweenAdjustSchema,
  inBetweenBetSchema,
  inBetweenEndSchema,
  inBetweenIdempotencySchema,
  inBetweenParticipationSchema,
  inBetweenReorderSchema,
  inBetweenSetTurnSchema,
  inBetweenSkipSchema,
} from "@/lib/validation";

function refreshRoomPaths() {
  revalidatePath("/rooms", "layout");
  revalidatePath("/dashboard");
}

export async function recordInBetweenBetAction(
  input: unknown,
): Promise<ActionResult<{ entryId: string }>> {
  await requireUser();
  const parsed = inBetweenBetSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };

  const amountCents = parseAmountToCents(parsed.data.amount);
  if (amountCents === null) return { ok: false, error: "Enter a bet greater than zero" };

  const { supabase } = await getAuthContext();
  const { data, error } = await supabase.rpc("record_in_between_bet", {
    p_session_id: parsed.data.sessionId,
    p_session_participant_id: parsed.data.participantId,
    p_amount_cents: amountCents,
    p_outcome: parsed.data.outcome,
    p_idempotency_key: parsed.data.idempotencyKey,
  });
  if (error || !data) return { ok: false, error: errorMessage(error) };
  refreshRoomPaths();
  return { ok: true, entryId: data };
}

export async function skipInBetweenTurnAction(input: unknown): Promise<ActionResult> {
  await requireUser();
  const parsed = inBetweenSkipSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };

  const { supabase } = await getAuthContext();
  const { error } = await supabase.rpc("skip_in_between_turn", {
    p_session_id: parsed.data.sessionId,
    p_idempotency_key: parsed.data.idempotencyKey,
  });
  if (error) return { ok: false, error: errorMessage(error) };
  refreshRoomPaths();
  return { ok: true };
}

export async function setInBetweenParticipationAction(input: unknown): Promise<ActionResult> {
  await requireUser();
  const parsed = inBetweenParticipationSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };

  const { supabase } = await getAuthContext();
  const { error } = await supabase.rpc("set_in_between_participation", {
    p_session_id: parsed.data.sessionId,
    p_session_participant_id: parsed.data.participantId,
    p_sit_out: parsed.data.sitOut,
  });
  if (error) return { ok: false, error: errorMessage(error) };
  refreshRoomPaths();
  return { ok: true };
}

export async function reorderInBetweenSeatsAction(input: unknown): Promise<ActionResult> {
  await requireUser();
  const parsed = inBetweenReorderSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };

  const { supabase } = await getAuthContext();
  const { error } = await supabase.rpc("reorder_in_between_seats", {
    p_session_id: parsed.data.sessionId,
    p_session_participant_ids: parsed.data.participantIds,
  });
  if (error) return { ok: false, error: errorMessage(error) };
  refreshRoomPaths();
  return { ok: true };
}

export async function setInBetweenTurnAction(input: unknown): Promise<ActionResult> {
  await requireUser();
  const parsed = inBetweenSetTurnSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };

  const { supabase } = await getAuthContext();
  const { error } = await supabase.rpc("set_in_between_turn", {
    p_session_id: parsed.data.sessionId,
    p_session_participant_id: parsed.data.participantId,
  });
  if (error) return { ok: false, error: errorMessage(error) };
  refreshRoomPaths();
  return { ok: true };
}

export async function adjustInBetweenPotAction(input: unknown): Promise<ActionResult> {
  await requireUser();
  const parsed = inBetweenAdjustSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };

  const amountCents = parseAmountToCents(parsed.data.amount);
  if (amountCents === null) return { ok: false, error: "Enter an amount greater than zero" };

  const { supabase } = await getAuthContext();
  const { error } = await supabase.rpc("adjust_in_between_pot", {
    p_session_id: parsed.data.sessionId,
    p_session_participant_id: parsed.data.participantId,
    p_amount_cents: amountCents,
    p_direction: parsed.data.direction === "in" ? 1 : -1,
    p_note: parsed.data.note ?? undefined,
    p_idempotency_key: parsed.data.idempotencyKey,
  });
  if (error) return { ok: false, error: errorMessage(error) };
  refreshRoomPaths();
  return { ok: true };
}

export async function collectInBetweenPotAction(input: unknown): Promise<ActionResult> {
  await requireUser();
  const parsed = inBetweenIdempotencySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };

  const { supabase } = await getAuthContext();
  const { error } = await supabase.rpc("collect_in_between_pot", {
    p_session_id: parsed.data.sessionId,
    p_idempotency_key: parsed.data.idempotencyKey,
  });
  if (error) return { ok: false, error: errorMessage(error) };
  refreshRoomPaths();
  return { ok: true };
}

export async function shareInBetweenPotAction(input: unknown): Promise<ActionResult> {
  await requireUser();
  const parsed = inBetweenIdempotencySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };

  const { supabase } = await getAuthContext();
  const { error } = await supabase.rpc("share_in_between_pot", {
    p_session_id: parsed.data.sessionId,
    p_idempotency_key: parsed.data.idempotencyKey,
  });
  if (error) return { ok: false, error: errorMessage(error) };
  refreshRoomPaths();
  return { ok: true };
}

export async function undoLastInBetweenTurnAction(sessionId: string): Promise<ActionResult> {
  await requireUser();
  const { supabase } = await getAuthContext();
  const { error } = await supabase.rpc("undo_last_in_between_turn", {
    p_session_id: sessionId,
  });
  if (error) return { ok: false, error: errorMessage(error) };
  refreshRoomPaths();
  return { ok: true };
}

export async function endInBetweenGameAction(
  input: unknown,
): Promise<ActionResult<{ settlementId: string }>> {
  const { user } = await requireUser();
  const parsed = inBetweenEndSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };

  const details = await getInBetweenDetails(parsed.data.sessionId, user.id);
  if (!details) return { ok: false, error: "Session not found" };
  if (!details.isOwner) return { ok: false, error: "Only the room owner can end the game" };
  if (details.session.status !== "active") return { ok: false, error: "Session is not active" };

  const activePot = details.activePot;
  if (activePot && activePot.potCents > 0 && activePot.hasBets) {
    return { ok: false, error: "Share the pot or wait until it is empty before ending the game" };
  }

  const entries: InBetweenLedgerEntry[] = details.entries.map((entry) => ({
    potId: entry.potId,
    sessionParticipantId: entry.sessionParticipantId,
    kind: entry.kind,
    direction: entry.direction,
    amountCents: entry.amountCents,
  }));

  const balances = computeInBetweenFinalBalances({
    seats: details.seats.map((seat) => ({ sessionParticipantId: seat.sessionParticipantId })),
    entries,
    activePotId: activePot?.id ?? null,
    hasBets: activePot?.hasBets ?? false,
  });

  try {
    assertZeroSum(balances);
    const optimization = optimizeSettlements(balances);
    validateTransfersAgainstBalances(balances, optimization.transfers);
    const payload = optimization.transfers.map((transfer) => ({
      fromParticipantId: transfer.fromParticipantId,
      toParticipantId: transfer.toParticipantId,
      amountCents: transfer.amountCents,
    }));

    const { supabase } = await getAuthContext();
    const { data, error } = await supabase.rpc("end_in_between_game", {
      p_session_id: parsed.data.sessionId,
      p_optimized_transfers: payload,
      p_individual_debts: payload,
      p_idempotency_key: parsed.data.idempotencyKey,
    });
    if (error || !data) return { ok: false, error: errorMessage(error) };
    refreshRoomPaths();
    return { ok: true, settlementId: data };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}
