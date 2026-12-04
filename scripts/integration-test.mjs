/**
 * Database integration smoke test.
 *
 * Exercises the real RPCs against the local Supabase stack:
 * create/join, dealer authorization, negative amounts, idempotent duplicate
 * submissions, reversals, settlement completion, post-completion immutability,
 * session cancellation, and guest/outsider RLS isolation.
 *
 *   npm run test:integration
 */
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

import { deleteRoomGraph, deleteTestUsers } from "./db-cleanup.mjs";

if (!process.env.NEXT_PUBLIC_SUPABASE_URL && existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !anonKey || !serviceKey) {
  console.error("Missing Supabase environment variables");
  process.exit(1);
}
const isLocal = /^(https?:\/\/)?(127\.0\.0\.1|localhost)/.test(url);
if (isLocal && serviceKey.startsWith("sb_secret_")) {
  console.error(
    "The local GoTrue Admin API requires the JWT SERVICE_ROLE_KEY from `npx supabase status`, not an sb_secret_ key.",
  );
  process.exit(1);
}

const admin = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const createdUserIds = [];
const createdRoomIds = [];
let failures = 0;

function check(condition, label) {
  if (condition) {
    console.log(`  ✓ ${label}`);
  } else {
    failures += 1;
    console.error(`  ✗ ${label}`);
  }
}

function expectError(result, label) {
  check(Boolean(result.error), `${label} (rejected)`);
}

function expectOk(result, label) {
  check(!result.error, `${label}${result.error ? `: ${result.error.message}` : ""}`);
  return result.data;
}

function waitForSubscription(channel, label) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label}: subscribe timeout`)), 12_000);
    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        clearTimeout(timer);
        resolve();
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        clearTimeout(timer);
        reject(new Error(`${label}: ${status}`));
      }
    });
  });
}

async function waitFor(predicate, label, timeoutMs = 8_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (predicate()) return true;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return false;
}

async function createUser(label) {
  const email = `integration-${label}-${Date.now()}@cardnight.test`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: "cardnight123",
    email_confirm: true,
    user_metadata: { display_name: `IT ${label} ${Math.floor(Math.random() * 999)}` },
  });
  if (error || !data.user) throw new Error(`create user: ${error?.message}`);
  createdUserIds.push(data.user.id);
  const client = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const signIn = await client.auth.signInWithPassword({ email, password: "cardnight123" });
  if (signIn.error) throw new Error(`sign in: ${signIn.error.message}`);
  const { data: profile } = await admin.from("profiles").select("*").eq("id", data.user.id).single();
  return { id: data.user.id, client, profile };
}

async function createRoom(client, name, currency = "USD", options = {}) {
  const code = `IT${Math.floor(Math.random() * 900000 + 100000)}`;
  const request =
    options.gameType === "in_between"
      ? client.rpc("create_in_between_room", {
          p_name: name,
          p_code: code,
          p_currency_symbol: currency,
          p_pot_refill_cents: options.refillCents,
          p_max_players: null,
          p_visibility: "private",
          p_password_hash: null,
        })
      : client.rpc("create_room", {
          p_name: name,
          p_code: code,
          p_currency_symbol: currency,
          p_starting_balance_cents: 0,
          p_max_players: null,
          p_visibility: "private",
          p_password_hash: null,
        });
  const room = expectOk(await request, `create room ${name}`);
  createdRoomIds.push(room.id);
  return room;
}

function greedySettlement(rows) {
  const debtors = rows
    .filter((row) => Number(row.net_cents) < 0)
    .map((row) => ({ id: row.session_participant_id, remaining: -Number(row.net_cents) }))
    .sort((a, b) => b.remaining - a.remaining);
  const creditors = rows
    .filter((row) => Number(row.net_cents) > 0)
    .map((row) => ({ id: row.session_participant_id, remaining: Number(row.net_cents) }))
    .sort((a, b) => b.remaining - a.remaining);
  const transfers = [];
  let debtorIndex = 0;
  let creditorIndex = 0;
  while (debtorIndex < debtors.length && creditorIndex < creditors.length) {
    const debtor = debtors[debtorIndex];
    const creditor = creditors[creditorIndex];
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
  return transfers;
}

async function participantFor(roomId, userId) {
  const { data } = await admin
    .from("room_participants")
    .select("*")
    .eq("room_id", roomId)
    .eq("user_id", userId)
    .single();
  return data;
}

async function main() {
  console.log("\nCardNight database integration tests\n");

  const alice = await createUser("alice");
  const bob = await createUser("bob");
  const outsider = await createUser("outsider");

  const room = await createRoom(alice.client, "Integration Table");
  expectOk(
    await admin.rpc("join_room_as_user", {
      p_room_id: room.id,
      p_user_id: bob.id,
      p_is_guest: false,
      p_guest_name: null,
      p_guest_avatar: null,
    }),
    "registered player joins room",
  );

  const aliceP = await participantFor(room.id, alice.id);
  const bobP = await participantFor(room.id, bob.id);

  const sessionId = expectOk(
    await alice.client.rpc("start_session", {
      p_room_id: room.id,
      p_dealer_participant_id: aliceP.id,
    }),
    "owner starts session",
  );

  const { data: seats } = await admin
    .from("session_participants")
    .select("*")
    .eq("session_id", sessionId);
  const aliceSeat = seats.find((seat) => seat.participant_id === aliceP.id);
  const bobSeat = seats.find((seat) => seat.participant_id === bobP.id);
  check(Boolean(aliceSeat && bobSeat), "session seats created for all room players");

  const negative = await alice.client.rpc("record_transaction", {
    p_session_id: sessionId,
    p_from_participant_id: aliceSeat.id,
    p_to_participant_id: bobSeat.id,
    p_amount_cents: -500,
    p_note: "negative",
    p_idempotency_key: randomUUID(),
    p_kind: "transfer",
  });
  expectError(negative, "negative transaction amount");

  const key = randomUUID();
  const first = expectOk(
    await alice.client.rpc("record_transaction", {
      p_session_id: sessionId,
      p_from_participant_id: aliceSeat.id,
      p_to_participant_id: bobSeat.id,
      p_amount_cents: 2000,
      p_note: "duplicate test",
      p_idempotency_key: key,
      p_kind: "transfer",
    }),
    "valid transaction recorded",
  );

  const duplicate = expectOk(
    await alice.client.rpc("record_transaction", {
      p_session_id: sessionId,
      p_from_participant_id: aliceSeat.id,
      p_to_participant_id: bobSeat.id,
      p_amount_cents: 2000,
      p_note: "duplicate test",
      p_idempotency_key: key,
      p_kind: "transfer",
    }),
    "duplicate idempotency key replayed",
  );
  check(duplicate.id === first.id, "duplicate submission returns the original transaction");

  const { count: txCountBefore } = await admin
    .from("game_transactions")
    .select("id", { count: "exact", head: true })
    .eq("session_id", sessionId);
  check(txCountBefore === 1, "duplicate submission did not create a second ledger row");

  const nonDealer = await bob.client.rpc("record_transaction", {
    p_session_id: sessionId,
    p_from_participant_id: bobSeat.id,
    p_to_participant_id: aliceSeat.id,
    p_amount_cents: 100,
    p_note: "not the dealer",
    p_idempotency_key: randomUUID(),
    p_kind: "transfer",
  });
  expectError(nonDealer, "non-dealer/non-owner transaction");

  expectOk(
    await alice.client.rpc("reverse_transaction", {
      p_transaction_id: first.id,
      p_reason: "integration correction",
      p_idempotency_key: randomUUID(),
    }),
    "dealer reverses transaction",
  );

  const { data: balancesAfterReverse } = await admin
    .from("v_session_balances")
    .select("*")
    .eq("session_id", sessionId);
  check(
    balancesAfterReverse.every((row) => row.balance_cents === 0),
    "reversal returns every balance to zero",
  );

  expectOk(
    await alice.client.rpc("record_transaction", {
      p_session_id: sessionId,
      p_from_participant_id: aliceSeat.id,
      p_to_participant_id: bobSeat.id,
      p_amount_cents: 1500,
      p_note: "final hand",
      p_idempotency_key: randomUUID(),
      p_kind: "transfer",
    }),
    "transaction recorded after reversal",
  );

  const { data: finalBalances } = await admin
    .from("v_session_balances")
    .select("*")
    .eq("session_id", sessionId);
  const balanceSum = finalBalances.reduce((sum, row) => sum + Number(row.balance_cents), 0);
  check(balanceSum === 0, "session balances always sum to zero");

  const settlementId = expectOk(
    await alice.client.rpc("complete_session", {
      p_session_id: sessionId,
      p_optimized_transfers: [
        {
          fromParticipantId: aliceSeat.id,
          toParticipantId: bobSeat.id,
          amountCents: 1500,
        },
      ],
      p_individual_debts: [
        {
          fromParticipantId: aliceSeat.id,
          toParticipantId: bobSeat.id,
          amountCents: 1500,
        },
      ],
    }),
    "complete session and generate settlement",
  );

  const postCompletion = await alice.client.rpc("record_transaction", {
    p_session_id: sessionId,
    p_from_participant_id: aliceSeat.id,
    p_to_participant_id: bobSeat.id,
    p_amount_cents: 100,
    p_idempotency_key: randomUUID(),
    p_kind: "transfer",
  });
  expectError(postCompletion, "transaction on completed session");

  const { data: transfers } = await admin
    .from("settlement_transfers")
    .select("*")
    .eq("settlement_id", settlementId);
  check(
    transfers.length === 1 && Number(transfers[0].amount_cents) === 1500,
    "settlement stores the optimized transfer plan",
  );

  const { data: finalSeats } = await admin
    .from("session_participants")
    .select("*")
    .eq("session_id", sessionId);
  check(
    finalSeats.every((seat) => seat.final_balance_cents !== null),
    "settlement snapshots every final balance",
  );

  const { data: settlementAfter } = await admin
    .from("settlements")
    .select("id, total_cents, transfer_count")
    .eq("id", settlementId)
    .single();
  check(
    Number(settlementAfter.total_cents) === 1500 && settlementAfter.transfer_count === 1,
    "settlement plan totals remain intact",
  );

  // Cancellation flow
  const cancelRoom = await createRoom(alice.client, "Cancellation Table");
  expectOk(
    await admin.rpc("join_room_as_user", {
      p_room_id: cancelRoom.id,
      p_user_id: bob.id,
      p_is_guest: false,
      p_guest_name: null,
      p_guest_avatar: null,
    }),
    "player joins cancellation room",
  );
  const aliceCancelP = await participantFor(cancelRoom.id, alice.id);
  const cancelSessionId = expectOk(
    await alice.client.rpc("start_session", {
      p_room_id: cancelRoom.id,
      p_dealer_participant_id: aliceCancelP.id,
    }),
    "start session for cancellation",
  );
  expectOk(
    await alice.client.rpc("cancel_session", { p_session_id: cancelSessionId }),
    "owner cancels session",
  );
  const cancelWrite = await alice.client.rpc("record_transaction", {
    p_session_id: cancelSessionId,
    p_from_participant_id: aliceSeat.id,
    p_to_participant_id: bobSeat.id,
    p_amount_cents: 100,
    p_idempotency_key: randomUUID(),
    p_kind: "transfer",
  });
  expectError(cancelWrite, "transaction on cancelled session");

  // Reconnect + simultaneous submissions + completion while disconnected
  console.log("\n  Reconnect simulation");
  const reconnectRoom = await createRoom(alice.client, "Reconnect Table");
  expectOk(
    await admin.rpc("join_room_as_user", {
      p_room_id: reconnectRoom.id,
      p_user_id: bob.id,
      p_is_guest: false,
      p_guest_name: null,
      p_guest_avatar: null,
    }),
    "second player joins reconnect room",
  );
  const aliceReconnectP = await participantFor(reconnectRoom.id, alice.id);
  const bobReconnectP = await participantFor(reconnectRoom.id, bob.id);
  const reconnectSessionId = expectOk(
    await alice.client.rpc("start_session", {
      p_room_id: reconnectRoom.id,
      p_dealer_participant_id: aliceReconnectP.id,
    }),
    "reconnect test session starts",
  );
  const { data: reconnectSeats } = await admin
    .from("session_participants")
    .select("*")
    .eq("session_id", reconnectSessionId);
  const reconnectAliceSeat = reconnectSeats.find((seat) => seat.participant_id === aliceReconnectP.id);
  const reconnectBobSeat = reconnectSeats.find((seat) => seat.participant_id === bobReconnectP.id);

  let bobEvents = 0;
  const firstChannel = bob.client
    .channel(`reconnect-first-${Date.now()}`)
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "game_transactions",
        filter: `session_id=eq.${reconnectSessionId}`,
      },
      () => {
        bobEvents += 1;
      },
    );
  await waitForSubscription(firstChannel, "bob initial subscription");
  await bob.client.removeChannel(firstChannel); // simulate a dropped mobile connection

  const duplicateKey = randomUUID();
  const duplicatePayload = {
    p_session_id: reconnectSessionId,
    p_from_participant_id: reconnectBobSeat.id,
    p_to_participant_id: reconnectAliceSeat.id,
    p_amount_cents: 100,
    p_note: "concurrent retry",
    p_idempotency_key: duplicateKey,
    p_kind: "transfer",
  };
  const duplicateResults = await Promise.all(
    Array.from({ length: 5 }, () => alice.client.rpc("record_transaction", duplicatePayload)),
  );
  const duplicateIds = new Set(duplicateResults.map((result) => result.data?.id).filter(Boolean));
  check(
    duplicateResults.every((result) => !result.error) && duplicateIds.size === 1,
    "five simultaneous retries with one idempotency key resolve to one transaction",
  );
  const { count: duplicateRows } = await admin
    .from("game_transactions")
    .select("id", { count: "exact", head: true })
    .eq("idempotency_key", duplicateKey);
  check(duplicateRows === 1, "concurrent duplicate submissions create one ledger row");

  const [distinctOne, distinctTwo] = await Promise.all([
    alice.client.rpc("record_transaction", {
      p_session_id: reconnectSessionId,
      p_from_participant_id: reconnectBobSeat.id,
      p_to_participant_id: reconnectAliceSeat.id,
      p_amount_cents: 500,
      p_note: "simultaneous A",
      p_idempotency_key: randomUUID(),
      p_kind: "transfer",
    }),
    alice.client.rpc("record_transaction", {
      p_session_id: reconnectSessionId,
      p_from_participant_id: reconnectAliceSeat.id,
      p_to_participant_id: reconnectBobSeat.id,
      p_amount_cents: 200,
      p_note: "simultaneous B",
      p_idempotency_key: randomUUID(),
      p_kind: "transfer",
    }),
  ]);
  check(!distinctOne.error && !distinctTwo.error, "simultaneous distinct transactions both commit");
  check(
    bobEvents === 0,
    "disconnected client receives no Realtime events (forcing authoritative resync)",
  );

  // This is the authoritative read model the app fetches after a reconnect.
  const { data: bobSessionAfterMissedEvents } = await bob.client
    .from("game_sessions")
    .select("status")
    .eq("id", reconnectSessionId)
    .single();
  const { data: bobStandingsAfterMissedEvents } = await bob.client
    .from("v_session_standings")
    .select("*")
    .eq("session_id", reconnectSessionId);
  const { data: bobActiveRounds } = await bob.client
    .from("game_rounds")
    .select("*")
    .eq("session_id", reconnectSessionId)
    .eq("status", "active");
  const { data: bobTransactionsAfterMissedEvents } = await bob.client
    .from("game_transactions")
    .select("id")
    .eq("session_id", reconnectSessionId);
  const bobBalanceAfterMissedEvents = bobStandingsAfterMissedEvents.find(
    (standing) => standing.participant_id === bobReconnectP.id,
  );

  check(bobSessionAfterMissedEvents?.status === "active", "resync sees the still-active session");
  check(bobStandingsAfterMissedEvents.length === 2, "resync restores all participants");
  check(
    bobStandingsAfterMissedEvents.reduce((sum, row) => sum + Number(row.balance_cents), 0) === 0,
    "resynced balances still sum to zero",
  );
  check(
    Number(bobBalanceAfterMissedEvents?.balance_cents) === -400,
    "resync applies missed simultaneous transactions exactly once",
  );
  check(
    bobActiveRounds?.length === 1 &&
      bobActiveRounds[0].dealer_participant_id === reconnectAliceSeat.id,
    "resync restores the current round and dealer",
  );
  check(
    bobTransactionsAfterMissedEvents.length === 3,
    "resync restores the complete transaction history without duplicate rows",
  );

  let bobEventsAfterReconnect = 0;
  const secondChannel = bob.client
    .channel(`reconnect-second-${Date.now()}`)
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "game_transactions",
        filter: `session_id=eq.${reconnectSessionId}`,
      },
      () => {
        bobEventsAfterReconnect += 1;
      },
    );
  await waitForSubscription(secondChannel, "bob reconnected subscription");
  await new Promise((resolve) => setTimeout(resolve, 1_000));
  expectOk(
    await alice.client.rpc("record_transaction", {
      p_session_id: reconnectSessionId,
      p_from_participant_id: reconnectBobSeat.id,
      p_to_participant_id: reconnectAliceSeat.id,
      p_amount_cents: 200,
      p_note: "after reconnect",
      p_idempotency_key: randomUUID(),
      p_kind: "transfer",
    }),
    "transaction after realtime reconnect",
  );
  check(
    await waitFor(() => bobEventsAfterReconnect === 1, "reconnected event", 15_000),
    "reconnected Realtime subscription receives new events",
  );
  await bob.client.removeChannel(secondChannel); // disconnect again

  const { data: reconnectFinalBalances } = await admin
    .from("v_session_balances")
    .select("*")
    .eq("session_id", reconnectSessionId);
  const debtor = reconnectFinalBalances.find((row) => Number(row.balance_cents) < 0);
  const creditor = reconnectFinalBalances.find((row) => Number(row.balance_cents) > 0);
  const reconnectSettlementId = expectOk(
    await alice.client.rpc("complete_session", {
      p_session_id: reconnectSessionId,
      p_optimized_transfers: [
        {
          fromParticipantId: debtor.session_participant_id,
          toParticipantId: creditor.session_participant_id,
          amountCents: -Number(debtor.balance_cents),
        },
      ],
      p_individual_debts: [
        {
          fromParticipantId: debtor.session_participant_id,
          toParticipantId: creditor.session_participant_id,
          amountCents: -Number(debtor.balance_cents),
        },
      ],
    }),
    "owner completes session while other player is disconnected",
  );

  const { data: completedWhileAway } = await bob.client
    .from("game_sessions")
    .select("status")
    .eq("id", reconnectSessionId)
    .single();
  const { data: settlementWhileAway } = await bob.client
    .from("settlements")
    .select("id, transfer_count")
    .eq("session_id", reconnectSessionId)
    .single();
  const { data: transfersWhileAway } = await bob.client
    .from("settlement_transfers")
    .select("id")
    .eq("settlement_id", reconnectSettlementId);
  check(
    completedWhileAway?.status === "completed",
    "reconnect resync sees a session completed while offline",
  );
  check(
    settlementWhileAway?.transfer_count === 1 && transfersWhileAway?.length === 1,
    "reconnect resync restores the generated settlement",
  );
  expectError(
    await alice.client.rpc("record_transaction", {
      p_session_id: reconnectSessionId,
      p_from_participant_id: reconnectBobSeat.id,
      p_to_participant_id: reconnectAliceSeat.id,
      p_amount_cents: 100,
      p_idempotency_key: randomUUID(),
      p_kind: "transfer",
    }),
    "completed session rejects new transactions after reconnect",
  );

  const directJoin = await outsider.client.rpc("join_room_as_user", {
    p_room_id: room.id,
    p_user_id: outsider.id,
    p_is_guest: false,
    p_guest_name: null,
    p_guest_avatar: null,
  });
  expectError(directJoin, "authenticated clients cannot call the service-role join RPC directly");

  // Guest isolation
  const guestRoom = await createRoom(alice.client, "Guest Isolation Table");
  const guestClient = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const anonymous = await guestClient.auth.signInAnonymously();
  if (anonymous.data.user) createdUserIds.push(anonymous.data.user.id);
  const firstGuestJoin = expectOk(
    await admin.rpc("join_room_as_user", {
      p_room_id: guestRoom.id,
      p_user_id: anonymous.data.user.id,
      p_is_guest: true,
      p_guest_name: "Integration Duck",
      p_guest_avatar: null,
    }),
    "anonymous guest joins their room",
  );
  const repeatedGuestJoin = expectOk(
    await admin.rpc("join_room_as_user", {
      p_room_id: guestRoom.id,
      p_user_id: anonymous.data.user.id,
      p_is_guest: true,
      p_guest_name: "Integration Duck",
      p_guest_avatar: null,
    }),
    "anonymous guest refresh/rejoin is idempotent",
  );
  check(
    repeatedGuestJoin.id === firstGuestJoin.id,
    "rejoining with the same guest session returns the same membership",
  );
  const { count: guestMembershipCount } = await admin
    .from("room_participants")
    .select("id", { count: "exact", head: true })
    .eq("room_id", guestRoom.id)
    .eq("user_id", anonymous.data.user.id)
    .is("removed_at", null);
  check(guestMembershipCount === 1, "guest reconnection never creates a duplicate identity");

  const { data: ownRoomRows } = await guestClient.from("rooms").select("id").eq("id", guestRoom.id);
  check(ownRoomRows?.length === 1, "guest can read their own room");
  const { data: otherRoomRows } = await guestClient.from("rooms").select("id").eq("id", room.id);
  check(otherRoomRows?.length === 0, "guest cannot read unrelated rooms");

  const { data: outsiderRows } = await outsider.client.from("rooms").select("id").eq("id", room.id);
  check(outsiderRows?.length === 0, "non-member cannot read a private room");

  // -------------------------------------------------------------------------
  // Player-driven blackjack rounds
  // -------------------------------------------------------------------------
  console.log("\n  Player-driven blackjack rounds");

  const bjDealer = await createUser("bjdealer");
  const bjOne = await createUser("bjone");
  const bjTwo = await createUser("bjtwo");
  const bjThree = await createUser("bjthree");

  const bjRoom = await createRoom(bjDealer.client, "Integration Blackjack Round Table");
  for (const [label, player] of [
    ["first player", bjOne],
    ["second player", bjTwo],
  ]) {
    expectOk(
      await admin.rpc("join_room_as_user", {
        p_room_id: bjRoom.id,
        p_user_id: player.id,
        p_is_guest: false,
        p_guest_name: null,
        p_guest_avatar: null,
      }),
      `${label} joins blackjack room`,
    );
  }

  const bjDealerP = await participantFor(bjRoom.id, bjDealer.id);
  const bjOneP = await participantFor(bjRoom.id, bjOne.id);
  const bjTwoP = await participantFor(bjRoom.id, bjTwo.id);

  const bjSessionId = expectOk(
    await bjDealer.client.rpc("start_session", {
      p_room_id: bjRoom.id,
      p_dealer_participant_id: bjDealerP.id,
    }),
    "owner starts player-driven session",
  );

  const { data: bjSeats } = await admin
    .from("session_participants")
    .select("*")
    .eq("session_id", bjSessionId);
  const bjDealerSeat = bjSeats.find((seat) => seat.participant_id === bjDealerP.id);
  const bjOneSeat = bjSeats.find((seat) => seat.participant_id === bjOneP.id);
  const bjTwoSeat = bjSeats.find((seat) => seat.participant_id === bjTwoP.id);

  const { data: bjRound } = await admin
    .from("game_rounds")
    .select("*")
    .eq("session_id", bjSessionId)
    .eq("status", "active")
    .single();
  const { data: bjEntries } = await admin
    .from("round_player_entries")
    .select("*")
    .eq("round_id", bjRound.id);
  check(
    bjEntries.length === 2 &&
      bjEntries.every((entry) => entry.status === "awaiting_bet"),
    "round entries are created for every non-dealer",
  );

  const entryFor = (rows, seatId) => rows.find((entry) => entry.participant_id === seatId);

  expectOk(
    await bjDealer.client.rpc("set_round_bet_limits", {
      p_round_id: bjRound.id,
      p_min_bet_cents: 500,
      p_max_bet_cents: 10000,
    }),
    "dealer sets the table limits",
  );

  expectError(
    await bjOne.client.rpc("submit_round_bet", {
      p_entry_id: entryFor(bjEntries, bjOneSeat.id).id,
      p_bet_cents: 100,
      p_expected_revision: 0,
    }),
    "bet below the minimum",
  );
  expectError(
    await bjOne.client.rpc("submit_round_bet", {
      p_entry_id: entryFor(bjEntries, bjOneSeat.id).id,
      p_bet_cents: 10001,
      p_expected_revision: 0,
    }),
    "bet above the maximum",
  );
  expectError(
    await bjOne.client.rpc("submit_round_bet", {
      p_entry_id: entryFor(bjEntries, bjOneSeat.id).id,
      p_bet_cents: 0,
      p_expected_revision: 0,
    }),
    "zero bet",
  );
  expectError(
    await bjOne.client.rpc("submit_round_bet", {
      p_entry_id: entryFor(bjEntries, bjOneSeat.id).id,
      p_bet_cents: -500,
      p_expected_revision: 0,
    }),
    "negative bet",
  );
  expectError(
    await bjTwo.client.rpc("submit_round_bet", {
      p_entry_id: entryFor(bjEntries, bjOneSeat.id).id,
      p_bet_cents: 2000,
      p_expected_revision: 0,
    }),
    "another player's bet",
  );
  expectError(
    await bjDealer.client.rpc("submit_round_bet", {
      p_entry_id: entryFor(bjEntries, bjOneSeat.id).id,
      p_bet_cents: 2000,
      p_expected_revision: 0,
    }),
    "dealer attempting a player bet",
  );

  expectOk(
    await bjOne.client.rpc("submit_round_bet", {
      p_entry_id: entryFor(bjEntries, bjOneSeat.id).id,
      p_bet_cents: 2000,
      p_expected_revision: 0,
    }),
    "player confirms a valid bet",
  );
  expectOk(
    await bjTwo.client.rpc("submit_round_bet", {
      p_entry_id: entryFor(bjEntries, bjTwoSeat.id).id,
      p_bet_cents: 5000,
      p_expected_revision: 0,
    }),
    "second player confirms a valid bet",
  );
  expectError(
    await bjDealer.client.rpc("set_round_bet_limits", {
      p_round_id: bjRound.id,
      p_min_bet_cents: 1000,
      p_max_bet_cents: 20000,
    }),
    "bet limits lock after the first bet",
  );

  const { data: entriesAfterBets } = await admin
    .from("round_player_entries")
    .select("*")
    .eq("round_id", bjRound.id);
  const bjOneEntry = entryFor(entriesAfterBets, bjOneSeat.id);
  const bjTwoEntry = entryFor(entriesAfterBets, bjTwoSeat.id);

  expectOk(
    await bjOne.client.rpc("submit_round_result", {
      p_entry_id: bjOneEntry.id,
      p_result_type: "blackjack",
      p_manual_net_cents: null,
      p_expected_revision: bjOneEntry.revision,
    }),
    "player submits a blackjack result",
  );
  expectOk(
    await bjTwo.client.rpc("submit_round_result", {
      p_entry_id: bjTwoEntry.id,
      p_result_type: "lose",
      p_manual_net_cents: null,
      p_expected_revision: bjTwoEntry.revision,
    }),
    "player submits a loss",
  );

  const { data: entriesAfterResults } = await admin
    .from("round_player_entries")
    .select("*")
    .eq("round_id", bjRound.id);
  const bjOneResult = entryFor(entriesAfterResults, bjOneSeat.id);
  const bjTwoResult = entryFor(entriesAfterResults, bjTwoSeat.id);
  check(
    Number(bjOneResult.net_cents) === 3000,
    "blackjack calculates a 1.5x net profit",
  );
  check(Number(bjTwoResult.net_cents) === -5000, "lose calculates a 1x net loss");

  expectError(
    await bjOne.client.rpc("verify_round_entry", {
      p_entry_id: bjOneResult.id,
      p_expected_revision: bjOneResult.revision,
    }),
    "player verifying their own result",
  );
  expectOk(
    await bjDealer.client.rpc("verify_round_entry", {
      p_entry_id: bjOneResult.id,
      p_expected_revision: bjOneResult.revision,
    }),
    "dealer verifies a submitted result",
  );
  expectError(
    await bjOne.client.rpc("submit_round_result", {
      p_entry_id: bjOneResult.id,
      p_result_type: "lose",
      p_manual_net_cents: null,
      p_expected_revision: bjOneResult.revision + 1,
    }),
    "player modifying a verified result",
  );
  expectOk(
    await bjDealer.client.rpc("correct_round_entry", {
      p_entry_id: bjTwoResult.id,
      p_result_type: "win",
      p_manual_net_cents: null,
      p_reason: "Integration correction",
      p_expected_revision: bjTwoResult.revision,
    }),
    "dealer corrects a submitted result",
  );
  const { data: corrections } = await admin
    .from("round_entry_corrections")
    .select("*")
    .eq("round_id", bjRound.id);
  check(
    corrections.length === 1 && Number(corrections[0].new_net_cents) === 5000,
    "dealer correction is recorded in the audit history",
  );

  // A player joining mid-round receives an entry and must be resolved before
  // the dealer can advance.
  expectOk(
    await admin.rpc("join_room_as_user", {
      p_room_id: bjRoom.id,
      p_user_id: bjThree.id,
      p_is_guest: false,
      p_guest_name: null,
      p_guest_avatar: null,
    }),
    "third player joins during the round",
  );
  const bjThreeP = await participantFor(bjRoom.id, bjThree.id);
  const { data: bjThreeSeats } = await admin
    .from("session_participants")
    .select("*")
    .eq("session_id", bjSessionId)
    .eq("participant_id", bjThreeP.id);
  const bjThreeSeat = bjThreeSeats[0];
  const { data: entriesWithLateJoin } = await admin
    .from("round_player_entries")
    .select("*")
    .eq("round_id", bjRound.id);
  check(
    Boolean(entryFor(entriesWithLateJoin, bjThreeSeat.id)),
    "late joiner receives a round entry",
  );

  expectError(
    await bjDealer.client.rpc("assign_dealer", {
      p_session_id: bjSessionId,
      p_dealer_participant_id: bjOneSeat.id,
    }),
    "dealer change while the round has bets",
  );
  expectError(
    await bjDealer.client.rpc("finalize_blackjack_round", {
      p_round_id: bjRound.id,
      p_idempotency_key: randomUUID(),
      p_allow_incomplete: false,
    }),
    "finalize with an unresolved player",
  );

  const bjThreeEntry = entryFor(entriesWithLateJoin, bjThreeSeat.id);
  expectOk(
    await bjThree.client.rpc("submit_round_bet", {
      p_entry_id: bjThreeEntry.id,
      p_bet_cents: 1000,
      p_expected_revision: bjThreeEntry.revision,
    }),
    "late joiner confirms a bet",
  );
  const { data: entriesBeforeManual } = await admin
    .from("round_player_entries")
    .select("*")
    .eq("id", bjThreeEntry.id)
    .single();
  expectOk(
    await bjThree.client.rpc("submit_round_result", {
      p_entry_id: entriesBeforeManual.id,
      p_result_type: "manual",
      p_manual_net_cents: -1000,
      p_expected_revision: entriesBeforeManual.revision,
    }),
    "player submits a manual negative result",
  );
  const { data: lateResult } = await admin
    .from("round_player_entries")
    .select("*")
    .eq("id", bjThreeEntry.id)
    .single();
  expectOk(
    await bjDealer.client.rpc("verify_round_entry", {
      p_entry_id: lateResult.id,
      p_expected_revision: lateResult.revision,
    }),
    "dealer verifies the late result",
  );

  expectError(
    await bjDealer.client.rpc("complete_session", {
      p_session_id: bjSessionId,
      p_optimized_transfers: [],
      p_individual_debts: [],
    }),
    "finishing a session with an unsettled active round",
  );

  const finalizationKey = randomUUID();
  const nextRoundId = expectOk(
    await bjDealer.client.rpc("finalize_blackjack_round", {
      p_round_id: bjRound.id,
      p_idempotency_key: finalizationKey,
      p_allow_incomplete: false,
    }),
    "dealer finalizes the round and opens the next",
  );

  const { data: bjTransactions } = await admin
    .from("game_transactions")
    .select("*")
    .eq("round_id", bjRound.id)
    .order("amount_cents");
  check(bjTransactions.length === 3, "one net ledger transaction per non-zero player");
  check(
    bjTransactions.every((transaction) => Number(transaction.amount_cents) > 0),
    "finalized ledger entries never record the original bet",
  );
  const { data: bjBalances } = await admin
    .from("v_session_balances")
    .select("*")
    .eq("session_id", bjSessionId);
  check(
    bjBalances.reduce((sum, row) => sum + Number(row.balance_cents), 0) === 0,
    "finalized round keeps the zero-sum invariant",
  );
  const dealerBalance = bjBalances.find(
    (row) => row.session_participant_id === bjDealerSeat.id,
  );
  check(
    Number(dealerBalance.balance_cents) === -7000,
    "dealer balance is the inverse of all player results",
  );

  const replayRoundId = expectOk(
    await bjDealer.client.rpc("finalize_blackjack_round", {
      p_round_id: bjRound.id,
      p_idempotency_key: finalizationKey,
      p_allow_incomplete: false,
    }),
    "finalization replay is idempotent",
  );
  check(replayRoundId === nextRoundId, "replaying finalization returns the same next round");
  const { count: bjTransactionCount } = await admin
    .from("game_transactions")
    .select("id", { count: "exact", head: true })
    .eq("round_id", bjRound.id);
  check(bjTransactionCount === 3, "finalization replay does not duplicate ledger entries");
  expectError(
    await bjDealer.client.rpc("finalize_blackjack_round", {
      p_round_id: bjRound.id,
      p_idempotency_key: randomUUID(),
      p_allow_incomplete: false,
    }),
    "finalizing the same round twice with a new key",
  );

  const { data: bjNextRound } = await admin
    .from("game_rounds")
    .select("*")
    .eq("id", nextRoundId)
    .single();
  check(
    bjNextRound.dealer_participant_id === bjDealerSeat.id,
    "the dealer persists into the next round",
  );
  check(
    Number(bjNextRound.min_bet_cents) === 500 && Number(bjNextRound.max_bet_cents) === 10000,
    "bet limits persist into the next round",
  );
  const { data: nextEntries } = await admin
    .from("round_player_entries")
    .select("*")
    .eq("round_id", nextRoundId);
  check(
    nextEntries.length === 3 &&
      nextEntries.every(
        (entry) => entry.status === "bet_placed" && entry.bet_carried_forward === true,
      ),
    "the next round starts with carried-over bets",
  );
  const carriedByParticipant = new Map(
    nextEntries.map((entry) => [entry.participant_id, entry]),
  );
  check(
    Number(carriedByParticipant.get(bjOneSeat.id)?.bet_cents) === 2000 &&
      Number(carriedByParticipant.get(bjTwoSeat.id)?.bet_cents) === 5000 &&
      Number(carriedByParticipant.get(bjThreeSeat.id)?.bet_cents) === 1000,
    "each player's previous bet amount is preserved",
  );

  expectOk(
    await bjDealer.client.rpc("set_round_bet_limits", {
      p_round_id: nextRoundId,
      p_min_bet_cents: 1000,
      p_max_bet_cents: 10000,
    }),
    "dealer can adjust limits while bets are carried",
  );
  expectError(
    await bjDealer.client.rpc("set_round_bet_limits", {
      p_round_id: nextRoundId,
      p_min_bet_cents: 6000,
      p_max_bet_cents: 10000,
    }),
    "limits that exclude a carried bet",
  );

  // The owner can change the dealer only between rounds. The new dealer must
  // not receive a player entry.
  expectError(
    await bjOne.client.rpc("assign_dealer", {
      p_session_id: bjSessionId,
      p_dealer_participant_id: bjOneSeat.id,
    }),
    "non-owner changing the dealer",
  );
  expectOk(
    await bjDealer.client.rpc("assign_dealer", {
      p_session_id: bjSessionId,
      p_dealer_participant_id: bjOneSeat.id,
    }),
    "owner changes the dealer between rounds",
  );
  const { data: afterDealerChange } = await admin
    .from("game_rounds")
    .select("*")
    .eq("session_id", bjSessionId)
    .eq("status", "active")
    .single();
  check(
    afterDealerChange.dealer_participant_id === bjOneSeat.id,
    "new dealer is active for the fresh round",
  );
  const { data: dealerChangeEntries } = await admin
    .from("round_player_entries")
    .select("*")
    .eq("round_id", afterDealerChange.id);
  check(
    !entryFor(dealerChangeEntries, bjOneSeat.id) &&
      Boolean(entryFor(dealerChangeEntries, bjDealerSeat.id)),
    "the dealer never receives a player entry",
  );
  const carriedAfterDealerChange = entryFor(dealerChangeEntries, bjTwoSeat.id);
  check(
    Number(carriedAfterDealerChange?.bet_cents) === 5000 &&
      carriedAfterDealerChange?.bet_carried_forward === true,
    "bets carry across a dealer change",
  );

  // Realtime invalidates the page when a player submits a bet.
  let roundEntryEvents = 0;
  const roundEntryChannel = bjTwo.client
    .channel(`round-entry-${Date.now()}`)
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "round_player_entries",
        filter: `session_id=eq.${bjSessionId}`,
      },
      () => {
        roundEntryEvents += 1;
      },
    );
  await waitForSubscription(roundEntryChannel, "round entry subscription");
  const bjTwoNextEntry = entryFor(dealerChangeEntries, bjTwoSeat.id);
  expectOk(
    await bjTwo.client.rpc("submit_round_bet", {
      p_entry_id: bjTwoNextEntry.id,
      p_bet_cents: 1500,
      p_expected_revision: bjTwoNextEntry.revision,
    }),
    "player edits a carried bet after the dealer change",
  );
  const { data: editedCarriedBet } = await admin
    .from("round_player_entries")
    .select("*")
    .eq("id", bjTwoNextEntry.id)
    .single();
  check(
    Number(editedCarriedBet.bet_cents) === 1500 &&
      editedCarriedBet.bet_carried_forward === false,
    "an edited bet becomes a current-round bet",
  );
  expectError(
    await bjOne.client.rpc("set_round_bet_limits", {
      p_round_id: afterDealerChange.id,
      p_min_bet_cents: 1000,
      p_max_bet_cents: 20000,
    }),
    "limits lock after a player edits a carried bet",
  );
  check(
    await waitFor(() => roundEntryEvents >= 1, "round entry realtime event", 15_000),
    "Realtime publishes round-entry updates",
  );
  await bjTwo.client.removeChannel(roundEntryChannel);

  // -------------------------------------------------------------------------
  // Carried bets must not trap the owner at the end of the night
  // -------------------------------------------------------------------------
  console.log("\n  Carried bet completion guard");

  const carryOwner = await createUser("carryowner");
  const carryPlayer = await createUser("carryplayer");
  const carryRoom = await createRoom(carryOwner.client, "Integration Carry Completion");
  expectOk(
    await admin.rpc("join_room_as_user", {
      p_room_id: carryRoom.id,
      p_user_id: carryPlayer.id,
      p_is_guest: false,
      p_guest_name: null,
      p_guest_avatar: null,
    }),
    "carry completion player joins",
  );

  const carryOwnerParticipant = await participantFor(carryRoom.id, carryOwner.id);
  const carrySessionId = expectOk(
    await carryOwner.client.rpc("start_session", {
      p_room_id: carryRoom.id,
      p_dealer_participant_id: carryOwnerParticipant.id,
    }),
    "carry completion session starts",
  );
  const { data: carrySeats } = await admin
    .from("session_participants")
    .select("*")
    .eq("session_id", carrySessionId);
  const carryPlayerSeat = carrySeats.find(
    (seat) => seat.participant_id !== carryOwnerParticipant.id,
  );
  const { data: carryRound } = await admin
    .from("game_rounds")
    .select("*")
    .eq("session_id", carrySessionId)
    .eq("status", "active")
    .single();
  const { data: carryEntries } = await admin
    .from("round_player_entries")
    .select("*")
    .eq("round_id", carryRound.id);
  const carryEntry = entryFor(carryEntries, carryPlayerSeat.id);

  expectOk(
    await carryPlayer.client.rpc("submit_round_bet", {
      p_entry_id: carryEntry.id,
      p_bet_cents: 1000,
      p_expected_revision: carryEntry.revision,
    }),
    "carry completion player bets",
  );
  const { data: carryAfterBet } = await admin
    .from("round_player_entries")
    .select("*")
    .eq("id", carryEntry.id)
    .single();
  expectOk(
    await carryPlayer.client.rpc("submit_round_result", {
      p_entry_id: carryAfterBet.id,
      p_result_type: "draw",
      p_manual_net_cents: null,
      p_expected_revision: carryAfterBet.revision,
    }),
    "carry completion player draws",
  );
  const { data: carryAfterResult } = await admin
    .from("round_player_entries")
    .select("*")
    .eq("id", carryEntry.id)
    .single();
  expectOk(
    await carryOwner.client.rpc("verify_round_entry", {
      p_entry_id: carryAfterResult.id,
      p_expected_revision: carryAfterResult.revision,
    }),
    "carry completion dealer verifies",
  );
  const carryNextRoundId = expectOk(
    await carryOwner.client.rpc("finalize_blackjack_round", {
      p_round_id: carryRound.id,
      p_idempotency_key: randomUUID(),
      p_allow_incomplete: false,
    }),
    "carry completion finalizes to a new round",
  );
  const { data: carryNextEntries } = await admin
    .from("round_player_entries")
    .select("*")
    .eq("round_id", carryNextRoundId);
  check(
    carryNextEntries.length === 1 &&
      carryNextEntries[0].bet_carried_forward === true &&
      Number(carryNextEntries[0].bet_cents) === 1000,
    "the next round only has a carried default bet",
  );
  expectOk(
    await carryOwner.client.rpc("complete_session", {
      p_session_id: carrySessionId,
      p_optimized_transfers: [],
      p_individual_debts: [],
    }),
    "owner can finish with only carried defaults in the active round",
  );
  const { data: carryCompletedSession } = await admin
    .from("game_sessions")
    .select("status")
    .eq("id", carrySessionId)
    .single();
  check(
    carryCompletedSession?.status === "completed",
    "the session completed despite the carried default",
  );

  // -------------------------------------------------------------------------
  // Guest leaderboard identities
  // -------------------------------------------------------------------------
  console.log("\n  Guest leaderboard identities");

  const statsOwner = await createUser("leaderstats");

  async function completeGuestWin({
    guestId,
    guestName,
    amountCents,
    roomName,
    currency = "USD",
  }) {
    const guestRoom = await createRoom(statsOwner.client, roomName, currency);
    expectOk(
      await admin.rpc("join_room_as_user", {
        p_room_id: guestRoom.id,
        p_user_id: guestId,
        p_is_guest: true,
        p_guest_name: guestName,
        p_guest_avatar: null,
      }),
      `${guestName} joins ${roomName}`,
    );

    const ownerParticipant = await participantFor(guestRoom.id, statsOwner.id);
    const guestSessionId = expectOk(
      await statsOwner.client.rpc("start_session", {
        p_room_id: guestRoom.id,
        p_dealer_participant_id: ownerParticipant.id,
      }),
      `start guest stats session ${roomName}`,
    );

    const { data: guestSeats } = await admin
      .from("session_participants")
      .select("*")
      .eq("session_id", guestSessionId);
    const ownerSeat = guestSeats.find((seat) => seat.participant_id === ownerParticipant.id);
    const guestSeat = guestSeats.find((seat) => seat.participant_id !== ownerParticipant.id);

    expectOk(
      await statsOwner.client.rpc("record_transaction", {
        p_session_id: guestSessionId,
        p_from_participant_id: ownerSeat.id,
        p_to_participant_id: guestSeat.id,
        p_amount_cents: amountCents,
        p_note: `guest stats ${guestName}`,
        p_idempotency_key: randomUUID(),
        p_kind: "transfer",
      }),
      `record guest result ${roomName}`,
    );

    expectOk(
      await statsOwner.client.rpc("complete_session", {
        p_session_id: guestSessionId,
        p_optimized_transfers: [
          {
            fromParticipantId: ownerSeat.id,
            toParticipantId: guestSeat.id,
            amountCents,
          },
        ],
        p_individual_debts: [
          {
            fromParticipantId: ownerSeat.id,
            toParticipantId: guestSeat.id,
            amountCents,
          },
        ],
      }),
      `complete guest stats session ${roomName}`,
    );
  }

  const guestClientA = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const guestA = await guestClientA.auth.signInAnonymously();
  if (!guestA.data.user) throw new Error("guest leaderboard sign-in failed");
  createdUserIds.push(guestA.data.user.id);

  await completeGuestWin({
    guestId: guestA.data.user.id,
    guestName: "Anonymous Panda",
    amountCents: 5000,
    roomName: "Integration Guest Stats A",
  });
  await completeGuestWin({
    guestId: guestA.data.user.id,
    guestName: "Big Cow",
    amountCents: 2000,
    roomName: "Integration Guest Stats B",
  });
  await completeGuestWin({
    guestId: guestA.data.user.id,
    guestName: "Big Cow",
    amountCents: 150_000,
    roomName: "Integration Guest Stats IDR",
    currency: "IDR",
  });

  const { data: guestRows } = await admin
    .from("v_leaderboard_stats")
    .select("*")
    .eq("user_id", guestA.data.user.id);
  const guestUsdRow = guestRows?.find((row) => row.currency_symbol === "USD");
  const guestIdrRow = guestRows?.find((row) => row.currency_symbol === "IDR");
  check(guestRows?.length === 2, "leaderboard keeps currencies in separate rows");
  check(
    guestUsdRow?.display_name === "Big Cow",
    "guest leaderboard uses the latest completed name",
  );
  check(
    Number(guestUsdRow?.net_cents) === 7000 && Number(guestUsdRow?.sessions_played) === 2,
    "the same anonymous guest aggregates USD rooms",
  );
  check(
    Number(guestIdrRow?.net_cents) === 150_000 && Number(guestIdrRow?.sessions_played) === 1,
    "IDR totals are not mixed with USD",
  );
  check(guestUsdRow?.is_guest === true, "guest identity is marked as a guest");

  const guestClientB = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const guestB = await guestClientB.auth.signInAnonymously();
  if (!guestB.data.user) throw new Error("second guest leaderboard sign-in failed");
  createdUserIds.push(guestB.data.user.id);

  await completeGuestWin({
    guestId: guestB.data.user.id,
    guestName: "Big Cow",
    amountCents: 1000,
    roomName: "Integration Guest Stats C",
  });
  const { data: secondGuestRow } = await admin
    .from("v_leaderboard_stats")
    .select("*")
    .eq("user_id", guestB.data.user.id)
    .single();
  check(
    secondGuestRow?.user_id !== guestUsdRow?.user_id &&
      Number(secondGuestRow?.net_cents) === 1000,
    "a new guest session with the same name remains a separate identity",
  );

  const guestClientC = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const guestC = await guestClientC.auth.signInAnonymously();
  if (!guestC.data.user) throw new Error("third guest leaderboard sign-in failed");
  createdUserIds.push(guestC.data.user.id);

  const pendingGuestRoom = await createRoom(statsOwner.client, "Integration Guest Stats Pending");
  expectOk(
    await admin.rpc("join_room_as_user", {
      p_room_id: pendingGuestRoom.id,
      p_user_id: guestC.data.user.id,
      p_is_guest: true,
      p_guest_name: "Never Finished",
      p_guest_avatar: null,
    }),
    "guest joins without completing a session",
  );
  const { data: pendingGuestRow } = await admin
    .from("v_leaderboard_stats")
    .select("*")
    .eq("user_id", guestC.data.user.id)
    .maybeSingle();
  check(!pendingGuestRow, "a guest with no completed session is not ranked");

  const { data: ownerLeaderboardRow } = await admin
    .from("v_leaderboard_stats")
    .select("*")
    .eq("user_id", statsOwner.id)
    .eq("currency_symbol", "USD")
    .maybeSingle();
  check(ownerLeaderboardRow?.is_guest === false, "registered players remain non-guest");

  // -------------------------------------------------------------------------
  // Currency-aware Blackjack limits
  // -------------------------------------------------------------------------
  console.log("\n  Currency-aware Blackjack limits");

  const idrOwner = await createUser("idr-limits-owner");
  const idrPlayer = await createUser("idr-limits-player");
  const idrRoom = await createRoom(idrOwner.client, "Integration IDR Limits", "IDR");
  expectOk(
    await admin.rpc("join_room_as_user", {
      p_room_id: idrRoom.id,
      p_user_id: idrPlayer.id,
      p_is_guest: false,
      p_guest_name: null,
      p_guest_avatar: null,
    }),
    "IDR limits player joins",
  );
  const idrOwnerP = await participantFor(idrRoom.id, idrOwner.id);
  const idrSessionId = expectOk(
    await idrOwner.client.rpc("start_session", {
      p_room_id: idrRoom.id,
      p_dealer_participant_id: idrOwnerP.id,
    }),
    "IDR limits session starts",
  );
  const { data: idrRound } = await admin
    .from("game_rounds")
    .select("*")
    .eq("session_id", idrSessionId)
    .eq("status", "active")
    .single();
  check(Number(idrRound.min_bet_cents) === 500000, "IDR default minimum is 5.000");
  check(Number(idrRound.max_bet_cents) === 10000000, "IDR default maximum is 100.000");

  // -------------------------------------------------------------------------
  // In-Between
  // -------------------------------------------------------------------------
  console.log("\n  In-Between pot + turn flow");

  const ibOwner = await createUser("inbetween-owner");
  const ibSecond = await createUser("inbetween-second");
  const ibThird = await createUser("inbetween-third");

  const missingRefill = await ibOwner.client.rpc("create_in_between_room", {
    p_name: "In-Between Missing Refill",
    p_code: `IT${Math.floor(Math.random() * 900000 + 100000)}`,
    p_currency_symbol: "USD",
    p_pot_refill_cents: null,
    p_max_players: null,
    p_visibility: "private",
    p_password_hash: null,
  });
  expectError(missingRefill, "In-Between room without a refill");

  const ibRoom = await createRoom(ibOwner.client, "Integration In-Between", "USD", {
    gameType: "in_between",
    refillCents: 1000,
  });
  check(ibRoom.game_type === "in_between", "In-Between room stores its game type");
  check(Number(ibRoom.pot_refill_cents) === 1000, "In-Between room stores its refill");

  expectOk(
    await admin.rpc("join_room_as_user", {
      p_room_id: ibRoom.id,
      p_user_id: ibSecond.id,
      p_is_guest: false,
      p_guest_name: null,
      p_guest_avatar: null,
    }),
    "second In-Between player joins",
  );
  expectOk(
    await admin.rpc("join_room_as_user", {
      p_room_id: ibRoom.id,
      p_user_id: ibThird.id,
      p_is_guest: false,
      p_guest_name: null,
      p_guest_avatar: null,
    }),
    "third In-Between player joins",
  );

  const ibOwnerP = await participantFor(ibRoom.id, ibOwner.id);
  const ibSecondP = await participantFor(ibRoom.id, ibSecond.id);
  const ibThirdP = await participantFor(ibRoom.id, ibThird.id);

  expectError(
    await ibOwner.client.rpc("start_session", {
      p_room_id: ibRoom.id,
      p_dealer_participant_id: ibOwnerP.id,
    }),
    "Blackjack dealer session on an In-Between room",
  );

  const ibSessionId = expectOk(
    await ibOwner.client.rpc("start_in_between_session", { p_room_id: ibRoom.id }),
    "owner starts In-Between game",
  );

  const { data: ibSeatRows } = await admin
    .from("v_in_between_player_balances")
    .select("*")
    .eq("session_id", ibSessionId)
    .order("turn_order");
  const ibOwnerSeat = ibSeatRows.find((seat) => seat.room_participant_id === ibOwnerP.id);
  const ibSecondSeat = ibSeatRows.find((seat) => seat.room_participant_id === ibSecondP.id);
  const ibThirdSeat = ibSeatRows.find((seat) => seat.room_participant_id === ibThirdP.id);
  check(Boolean(ibOwnerSeat && ibSecondSeat && ibThirdSeat), "In-Between seats created");
  check(
    ibSeatRows.every((seat) => seat.is_in_current_pot && seat.wants_next_pot),
    "every player joins the first pot",
  );

  const { data: ibPots } = await admin
    .from("v_in_between_pot_totals")
    .select("*")
    .eq("session_id", ibSessionId)
    .order("pot_number");
  check(ibPots.length === 1, "first pot created");
  check(Number(ibPots[0].pot_cents) === 3000, "first pot equals refill × players");

  const { data: ibConfig } = await admin
    .from("in_between_sessions")
    .select("*")
    .eq("session_id", ibSessionId)
    .single();
  check(
    ibConfig.current_turn_participant_id === ibSeatRows[0].session_participant_id,
    "first player starts the turn order",
  );

  expectOk(
    await ibSecond.client.rpc("set_in_between_participation", {
      p_session_id: ibSessionId,
      p_session_participant_id: ibSecondSeat.session_participant_id,
      p_sit_out: true,
    }),
    "player sits out the next pot",
  );
  const { data: secondAfterSitOut } = await admin
    .from("v_in_between_player_balances")
    .select("*")
    .eq("session_participant_id", ibSecondSeat.session_participant_id)
    .single();
  check(secondAfterSitOut.wants_next_pot === false, "sit-out preference is sticky");
  check(secondAfterSitOut.is_in_current_pot === true, "sitting out keeps current pot entry");

  expectError(
    await ibOwner.client.rpc("cancel_session", { p_session_id: ibSessionId }),
    "cancel an In-Between game with money in the pot",
  );

  expectError(
    await ibSecond.client.rpc("record_in_between_bet", {
      p_session_id: ibSessionId,
      p_session_participant_id: ibOwnerSeat.session_participant_id,
      p_amount_cents: 100,
      p_outcome: "win",
      p_idempotency_key: randomUUID(),
    }),
    "non-host recording a bet",
  );

  expectOk(
    await ibOwner.client.rpc("record_in_between_bet", {
      p_session_id: ibSessionId,
      p_session_participant_id: ibOwnerSeat.session_participant_id,
      p_amount_cents: 3000,
      p_outcome: "win",
      p_idempotency_key: randomUUID(),
    }),
    "owner records an all-in win",
  );

  const { data: potsAfterAllIn } = await admin
    .from("v_in_between_pot_totals")
    .select("*")
    .eq("session_id", ibSessionId)
    .order("pot_number");
  check(potsAfterAllIn.length === 2, "all-in win automatically opens a new pot");
  const ibSecondPot = potsAfterAllIn.find((pot) => pot.pot_number === 2);
  check(Number(ibSecondPot.pot_cents) === 2000, "new pot skips the sitting-out player");

  const { data: configAfterAllIn } = await admin
    .from("in_between_sessions")
    .select("current_turn_participant_id")
    .eq("session_id", ibSessionId)
    .single();
  check(
    configAfterAllIn.current_turn_participant_id === ibThirdSeat.session_participant_id,
    "all-in winner passes the turn to the next active player",
  );

  const { data: seatsAfterAllIn } = await admin
    .from("v_in_between_player_balances")
    .select("*")
    .eq("session_id", ibSessionId)
    .order("turn_order");
  const secondSeatAfterAllIn = seatsAfterAllIn.find(
    (seat) => seat.session_participant_id === ibSecondSeat.session_participant_id,
  );
  check(secondSeatAfterAllIn.is_in_current_pot === false, "sitting-out player leaves rotation");

  expectError(
    await ibOwner.client.rpc("record_in_between_bet", {
      p_session_id: ibSessionId,
      p_session_participant_id: ibSecondSeat.session_participant_id,
      p_amount_cents: 100,
      p_outcome: "win",
      p_idempotency_key: randomUUID(),
    }),
    "bet for a player outside the current pot",
  );

  expectOk(
    await ibSecond.client.rpc("set_in_between_participation", {
      p_session_id: ibSessionId,
      p_session_participant_id: ibSecondSeat.session_participant_id,
      p_sit_out: false,
    }),
    "player rejoins for the next pot",
  );
  const { data: secondAfterRejoin } = await admin
    .from("v_in_between_player_balances")
    .select("*")
    .eq("session_participant_id", ibSecondSeat.session_participant_id)
    .single();
  check(secondAfterRejoin.wants_next_pot === true, "rejoin preference recorded");
  check(
    secondAfterRejoin.is_in_current_pot === false,
    "rejoin waits for the next pot collection",
  );

  expectError(
    await ibOwner.client.rpc("collect_in_between_pot", {
      p_session_id: ibSessionId,
      p_idempotency_key: randomUUID(),
    }),
    "collecting while the current pot has money",
  );

  expectOk(
    await ibOwner.client.rpc("share_in_between_pot", {
      p_session_id: ibSessionId,
      p_idempotency_key: randomUUID(),
    }),
    "share the current pot equally",
  );

  expectOk(
    await ibOwner.client.rpc("collect_in_between_pot", {
      p_session_id: ibSessionId,
      p_idempotency_key: randomUUID(),
    }),
    "collect a fresh pot after sharing",
  );

  const { data: potsAfterRejoin } = await admin
    .from("v_in_between_pot_totals")
    .select("*")
    .eq("session_id", ibSessionId)
    .order("pot_number");
  const thirdPot = potsAfterRejoin.find((pot) => pot.pot_number === 3);
  check(Number(thirdPot.pot_cents) === 3000, "rejoined player pays into the new pot");

  const { data: seatsAfterRejoin } = await admin
    .from("v_in_between_player_balances")
    .select("*")
    .eq("session_id", ibSessionId)
    .order("turn_order");
  check(
    seatsAfterRejoin.every((seat) => seat.is_in_current_pot),
    "rejoined player returns to the rotation",
  );

  expectOk(
    await ibOwner.client.rpc("record_in_between_bet", {
      p_session_id: ibSessionId,
      p_session_participant_id: ibSecondSeat.session_participant_id,
      p_amount_cents: 500,
      p_outcome: "lose",
      p_idempotency_key: randomUUID(),
    }),
    "record a losing bet",
  );
  expectOk(
    await ibOwner.client.rpc("record_in_between_bet", {
      p_session_id: ibSessionId,
      p_session_participant_id: ibThirdSeat.session_participant_id,
      p_amount_cents: 1000,
      p_outcome: "win",
      p_idempotency_key: randomUUID(),
    }),
    "record a winning bet",
  );

  expectError(
    await ibOwner.client.rpc("record_in_between_bet", {
      p_session_id: ibSessionId,
      p_session_participant_id: ibThirdSeat.session_participant_id,
      p_amount_cents: 999999,
      p_outcome: "win",
      p_idempotency_key: randomUUID(),
    }),
    "bet above the pot",
  );

  expectError(
    await ibOwner.client.rpc("end_in_between_game", {
      p_session_id: ibSessionId,
      p_optimized_transfers: [],
      p_individual_debts: [],
      p_idempotency_key: randomUUID(),
    }),
    "end game with an active pot that has bets",
  );

  expectOk(
    await ibOwner.client.rpc("share_in_between_pot", {
      p_session_id: ibSessionId,
      p_idempotency_key: randomUUID(),
    }),
    "share the pot before ending",
  );

  const { data: finalSeatRows } = await admin
    .from("v_in_between_player_balances")
    .select("*")
    .eq("session_id", ibSessionId);
  const ibTransfers = greedySettlement(finalSeatRows);
  const ibNet = finalSeatRows.reduce((sum, seat) => sum + Number(seat.net_cents), 0);
  check(ibNet === 0, "In-Between player balances sum to zero once the pot is empty");

  const ibSettlementId = expectOk(
    await ibOwner.client.rpc("end_in_between_game", {
      p_session_id: ibSessionId,
      p_optimized_transfers: ibTransfers,
      p_individual_debts: ibTransfers,
      p_idempotency_key: randomUUID(),
    }),
    "end and settle the In-Between game",
  );

  const { data: ibSessionAfter } = await admin
    .from("game_sessions")
    .select("*")
    .eq("id", ibSessionId)
    .single();
  check(ibSessionAfter.status === "completed", "In-Between session completes");
  const { data: ibSettlement } = await admin
    .from("settlements")
    .select("*")
    .eq("id", ibSettlementId)
    .single();
  check(Boolean(ibSettlement), "In-Between settlement stored");

  const { data: ibFinalSeats } = await admin
    .from("session_participants")
    .select("final_balance_cents")
    .eq("session_id", ibSessionId);
  const ibFinalSum = ibFinalSeats.reduce(
    (sum, seat) => sum + Number(seat.final_balance_cents ?? 0),
    0,
  );
  check(ibFinalSum === 0, "In-Between final balances sum to zero");

  const { data: ibOwnerFinal } = await admin
    .from("session_participants")
    .select("final_balance_cents")
    .eq("session_id", ibSessionId)
    .eq("participant_id", ibOwnerP.id)
    .single();
  const { data: ibLeaderboardRow } = await admin
    .from("v_leaderboard_stats")
    .select("*")
    .eq("user_id", ibOwner.id)
    .eq("currency_symbol", "USD")
    .maybeSingle();
  check(ibLeaderboardRow?.sessions_played === 1, "In-Between session enters the leaderboard");
  check(
    Number(ibLeaderboardRow?.net_cents) === Number(ibOwnerFinal?.final_balance_cents),
    "In-Between leaderboard net matches the final balance",
  );

  expectError(
    await ibOwner.client.rpc("complete_blackjack_session", {
      p_session_id: ibSessionId,
      p_optimized_transfers: [],
      p_individual_debts: [],
    }),
    "direct Blackjack completion of an In-Between session",
  );

  console.log(`\n${failures === 0 ? "All integration checks passed." : `${failures} check(s) failed.`}\n`);
  if (failures > 0) process.exitCode = 1;
}

async function cleanup() {
  const { data: rooms } = await admin.from("rooms").select("id, name");
  const leftoverIds = (rooms ?? [])
    .filter(
      (room) =>
        createdRoomIds.includes(room.id) ||
        room.name.startsWith("Integration") ||
        room.name.startsWith("Cancellation") ||
        room.name.startsWith("Reconnect") ||
        room.name.startsWith("Guest Isolation"),
    )
    .map((room) => room.id);

  await deleteRoomGraph(admin, leftoverIds);
  await deleteTestUsers(admin);

  for (const userId of createdUserIds) {
    await admin.auth.admin.deleteUser(userId);
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await cleanup();
  });
