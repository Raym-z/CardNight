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

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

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

async function createRoom(client, name) {
  const code = `IT${Math.floor(Math.random() * 900000 + 100000)}`;
  const room = expectOk(
    await client.rpc("create_room", {
      p_name: name,
      p_code: code,
      p_currency_symbol: "$",
      p_starting_balance_cents: 0,
      p_max_players: null,
      p_visibility: "private",
      p_password_hash: null,
    }),
    `create room ${name}`,
  );
  createdRoomIds.push(room.id);
  return room;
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

  const { data: snapshotBefore } = await admin
    .from("session_participants")
    .select("*")
    .eq("session_id", sessionId);
  const { data: transfers } = await admin
    .from("settlement_transfers")
    .select("*")
    .eq("settlement_id", settlementId);
  const transfer = transfers[0];

  expectOk(
    await alice.client.rpc("mark_transfer_paid", { p_transfer_id: transfer.id }),
    "sender marks settlement transfer paid",
  );
  expectOk(
    await bob.client.rpc("confirm_transfer", { p_transfer_id: transfer.id }),
    "receiver confirms settlement receipt",
  );

  const { data: snapshotAfter } = await admin
    .from("session_participants")
    .select("*")
    .eq("session_id", sessionId);
  check(
    JSON.stringify(snapshotBefore) === JSON.stringify(snapshotAfter),
    "settlement completion does not modify game balances",
  );

  const { data: settlementAfter } = await admin
    .from("settlements")
    .select("*")
    .eq("id", settlementId)
    .single();
  check(settlementAfter.status === "settled", "settlement marked settled after all confirmations");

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
    .select("id, status, transfer_count")
    .eq("session_id", reconnectSessionId)
    .single();
  const { data: transfersWhileAway } = await bob.client
    .from("settlement_transfers")
    .select("id, status")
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
