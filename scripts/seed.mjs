/**
 * Development seed. Run after `npx supabase db reset`:
 *
 *   npm run seed
 *
 * Creates demo accounts (password: cardnight123), friendships, a completed
 * session with an optimized settlement, an active session, and a public room.
 */
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

import { deleteRoomGraph } from "./db-cleanup.mjs";

if (existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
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

const PASSWORD = "cardnight123";
const EMAIL_DOMAIN = "@cardnight.demo";

const users = [
  { key: "alex", email: `alex${EMAIL_DOMAIN}`, name: "Alex Rivera" },
  { key: "sam", email: `sam${EMAIL_DOMAIN}`, name: "Sam Okafor" },
  { key: "jordan", email: `jordan${EMAIL_DOMAIN}`, name: "Jordan Lee" },
  { key: "riley", email: `riley${EMAIL_DOMAIN}`, name: "Riley Chen" },
  { key: "casey", email: `casey${EMAIL_DOMAIN}`, name: "Casey Novak" },
  { key: "morgan", email: `morgan${EMAIL_DOMAIN}`, name: "Morgan Blake" },
];

function avatar(seed) {
  const params = new URLSearchParams({
    seed,
    backgroundColor: "b6e3f4,c0aede,d1d4f9,ffd5dc,ffdfbf,c8f560",
    backgroundType: "gradientLinear",
    radius: "50",
    size: "128",
  });
  return `https://api.dicebear.com/9.x/adventurer/svg?${params.toString()}`;
}

function assert(result, label) {
  if (result.error) {
    throw new Error(`${label}: ${result.error.message}`);
  }
  return result.data;
}

async function cleanup() {
  const { data } = await admin.from("rooms").select("id, code, owner_id");
  const demoRooms = (data ?? []).filter((room) => ["FRIYAY88", "THURSDY9", "PUBLIC42"].includes(room.code));
  await deleteRoomGraph(admin, demoRooms.map((room) => room.id));

  const { data: list } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  for (const user of list.users) {
    if (user.email?.endsWith(EMAIL_DOMAIN)) {
      const { error } = await admin.auth.admin.deleteUser(user.id);
      if (error) throw new Error(`delete user ${user.email}: ${error.message}`);
    }
  }
}

async function createUsers() {
  const byKey = new Map();
  for (const spec of users) {
    const { data, error } = await admin.auth.admin.createUser({
      email: spec.email,
      password: PASSWORD,
      email_confirm: true,
      user_metadata: { display_name: spec.name },
    });
    if (error || !data.user) throw new Error(`create user ${spec.email}: ${error?.message}`);

    const { data: profile, error: profileError } = await admin
      .from("profiles")
      .select("*")
      .eq("id", data.user.id)
      .single();
    if (profileError || !profile) throw new Error(`profile ${spec.email}: ${profileError?.message}`);

    if (!profile.avatar_url) {
      assert(
        await admin.from("profiles").update({ avatar_url: avatar(profile.display_name) }).eq("id", profile.id),
        "set avatar",
      );
      profile.avatar_url = avatar(profile.display_name);
    }
    byKey.set(spec.key, { ...spec, id: profile.id, avatar: profile.avatar_url });
  }

  // Everyone is friends with everyone in the demo circle.
  const ids = [...byKey.values()].map((user) => user.id);
  const friendshipRows = [];
  for (const a of ids) {
    for (const b of ids) {
      if (a !== b) friendshipRows.push({ user_id: a, friend_id: b });
    }
  }
  assert(await admin.from("friendships").insert(friendshipRows), "friendships");
  return byKey;
}

async function createRoom({ name, code, owner, visibility = "private" }) {
  return assert(
    await admin
      .from("rooms")
      .insert({
        name,
        code,
        owner_id: owner.id,
        game_type: "blackjack",
        currency_symbol: "USD",
        starting_balance_cents: 0,
        visibility,
        max_players: visibility === "public" ? 8 : null,
      })
      .select("*")
      .single(),
    `room ${name}`,
  );
}

async function addParticipant(roomId, player, role = "member") {
  return assert(
    await admin
      .from("room_participants")
      .insert({
        room_id: roomId,
        user_id: player.id,
        is_guest: false,
        display_name: player.name,
        avatar_url: player.avatar,
        role,
      })
      .select("*")
      .single(),
    `participant ${player.name}`,
  );
}

async function addGuest(roomId, name) {
  return assert(
    await admin
      .from("room_participants")
      .insert({
        room_id: roomId,
        user_id: null,
        is_guest: true,
        display_name: name,
        avatar_url: avatar(name),
        role: "member",
      })
      .select("*")
      .single(),
    `guest ${name}`,
  );
}

async function seedCompletedSession(room, participants) {
  const session = assert(
    await admin
      .from("game_sessions")
      .insert({
        room_id: room.id,
        session_number: 1,
        game_type: "blackjack",
        status: "active",
        started_by: participants[0].id,
        started_at: new Date(Date.now() - 26 * 60 * 60 * 1000).toISOString(),
      })
      .select("*")
      .single(),
    "completed session",
  );

  const seats = new Map();
  for (const participant of participants) {
    const seat = assert(
      await admin
        .from("session_participants")
        .insert({ session_id: session.id, participant_id: participant.id })
        .select("*")
        .single(),
      "session seat",
    );
    seats.set(participant.id, seat);
  }

  const roundOne = assert(
    await admin
      .from("game_rounds")
      .insert({
        session_id: session.id,
        round_number: 1,
        dealer_participant_id: seats.get(participants[0].id).id,
        status: "closed",
        started_at: new Date(Date.now() - 26 * 60 * 60 * 1000).toISOString(),
        ended_at: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString(),
        created_by: participants[0].id,
      })
      .select("*")
      .single(),
    "round 1",
  );

  const roundTwo = assert(
    await admin
      .from("game_rounds")
      .insert({
        session_id: session.id,
        round_number: 2,
        dealer_participant_id: seats.get(participants[1].id).id,
        status: "closed",
        started_at: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString(),
        ended_at: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
        created_by: participants[1].id,
      })
      .select("*")
      .single(),
    "round 2",
  );

  const transactions = [
    { from: participants[1], to: participants[0], amount: 2000, round: roundOne, note: "Blackjack" },
    { from: participants[2], to: participants[1], amount: 1500, round: roundOne, note: "Blackjack" },
    { from: participants[3], to: participants[2], amount: 1500, round: roundTwo, note: "Blackjack" },
  ];

  for (const transaction of transactions) {
    assert(
      await admin.from("game_transactions").insert({
        session_id: session.id,
        round_id: transaction.round.id,
        kind: "transfer",
        from_participant_id: seats.get(transaction.from.id).id,
        to_participant_id: seats.get(transaction.to.id).id,
        amount_cents: transaction.amount,
        note: transaction.note,
        created_by: transaction.from.id,
        idempotency_key: randomUUID(),
      }),
      "completed transaction",
    );
  }

  const finals = {
    [participants[0].id]: 2000,
    [participants[1].id]: -500,
    [participants[2].id]: 0,
    [participants[3].id]: -1500,
  };
  for (const participant of participants) {
    assert(
      await admin
        .from("session_participants")
        .update({ final_balance_cents: finals[participant.id] })
        .eq("id", seats.get(participant.id).id),
      "final balance",
    );
  }

  const individualDebts = [
    { fromParticipantId: seats.get(participants[1].id).id, toParticipantId: seats.get(participants[0].id).id, amountCents: 2000 },
    { fromParticipantId: seats.get(participants[2].id).id, toParticipantId: seats.get(participants[1].id).id, amountCents: 1500 },
    { fromParticipantId: seats.get(participants[3].id).id, toParticipantId: seats.get(participants[2].id).id, amountCents: 1500 },
  ];

  const settlement = assert(
    await admin
      .from("settlements")
      .insert({
        session_id: session.id,
        status: "open",
        total_cents: 2000,
        transfer_count: 2,
        individual_debts: individualDebts,
      })
      .select("*")
      .single(),
    "settlement",
  );

  const transferOne = assert(
    await admin
      .from("settlement_transfers")
      .insert({
        settlement_id: settlement.id,
        from_participant_id: seats.get(participants[3].id).id,
        to_participant_id: seats.get(participants[0].id).id,
        amount_cents: 1500,
        status: "confirmed",
        paid_at: new Date(Date.now() - 20 * 60 * 60 * 1000).toISOString(),
        confirmed_at: new Date(Date.now() - 19 * 60 * 60 * 1000).toISOString(),
      })
      .select("*")
      .single(),
    "confirmed transfer",
  );

  assert(
    await admin.from("settlement_transfers").insert({
      settlement_id: settlement.id,
      from_participant_id: seats.get(participants[1].id).id,
      to_participant_id: seats.get(participants[0].id).id,
      amount_cents: 500,
      status: "paid",
      paid_at: new Date(Date.now() - 18 * 60 * 60 * 1000).toISOString(),
    }),
    "pending transfer",
  );

  assert(
    await admin
      .from("game_sessions")
      .update({
        status: "completed",
        ended_at: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
        completed_by: participants[0].id,
      })
      .eq("id", session.id),
    "complete session",
  );

  return { session, transferOne };
}

async function seedActiveSession(room, participants) {
  const session = assert(
    await admin
      .from("game_sessions")
      .insert({
        room_id: room.id,
        session_number: 1,
        game_type: "blackjack",
        status: "active",
        started_by: participants[0].id,
        started_at: new Date(Date.now() - 70 * 60 * 1000).toISOString(),
      })
      .select("*")
      .single(),
    "active session",
  );

  const seats = new Map();
  for (const participant of participants) {
    const seat = assert(
      await admin
        .from("session_participants")
        .insert({ session_id: session.id, participant_id: participant.id })
        .select("*")
        .single(),
      "active seat",
    );
    seats.set(participant.id, seat);
  }

  const settledRound = assert(
    await admin
      .from("game_rounds")
      .insert({
        session_id: session.id,
        round_number: 1,
        dealer_participant_id: seats.get(participants[0].id).id,
        status: "closed",
        started_at: new Date(Date.now() - 70 * 60 * 1000).toISOString(),
        ended_at: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
        finalized_at: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
        finalized_by: participants[0].id,
        finalization_key: randomUUID(),
        min_bet_cents: 500,
        max_bet_cents: 10000,
        created_by: participants[0].id,
      })
      .select("*")
      .single(),
    "settled round",
  );

  const results = [
    { participant: participants[1], bet: 3000, result: "lose", net: -3000 },
    { participant: participants[2], bet: 2000, result: "lose", net: -2000 },
    { participant: participants[3], bet: 1000, result: "win", net: 1000 },
  ];

  for (const result of results) {
    assert(
      await admin.from("round_player_entries").insert({
        round_id: settledRound.id,
        session_id: session.id,
        participant_id: seats.get(result.participant.id).id,
        bet_cents: result.bet,
        result_type: result.result,
        net_cents: result.net,
        status: "verified",
        revision: 2,
        bet_submitted_at: new Date(Date.now() - 69 * 60 * 1000).toISOString(),
        result_submitted_at: new Date(Date.now() - 68 * 60 * 1000).toISOString(),
        verified_at: new Date(Date.now() - 67 * 60 * 1000).toISOString(),
        verified_by: participants[0].id,
      }),
      "settled round entry",
    );
  }

  const transactions = [
    { from: participants[1], to: participants[0], amount: 3000, note: "Blackjack R1: lose" },
    { from: participants[2], to: participants[0], amount: 2000, note: "Blackjack R1: lose" },
    { from: participants[0], to: participants[3], amount: 1000, note: "Blackjack R1: win" },
  ];

  for (const transaction of transactions) {
    assert(
      await admin.from("game_transactions").insert({
        session_id: session.id,
        round_id: settledRound.id,
        kind: "transfer",
        from_participant_id: seats.get(transaction.from.id).id,
        to_participant_id: seats.get(transaction.to.id).id,
        amount_cents: transaction.amount,
        note: transaction.note,
        created_by: transaction.from.id,
        idempotency_key: randomUUID(),
      }),
      "active transaction",
    );
  }

  // A fresh round is already open, so the demo table can immediately take bets.
  assert(
    await admin
      .from("game_rounds")
      .insert({
        session_id: session.id,
        round_number: 2,
        dealer_participant_id: seats.get(participants[0].id).id,
        status: "active",
        min_bet_cents: 500,
        max_bet_cents: 10000,
        created_by: participants[0].id,
      })
      .select("*")
      .single(),
    "active round",
  );

  return session;
}

async function main() {
  console.log("Cleaning previous demo data…");
  await cleanup();

  console.log("Creating demo players…");
  const people = await createUsers();
  const alex = people.get("alex");
  const sam = people.get("sam");
  const jordan = people.get("jordan");
  const riley = people.get("riley");
  const casey = people.get("casey");
  const morgan = people.get("morgan");

  console.log("Creating rooms…");
  const friday = await createRoom({ name: "Friday Night Gambling", code: "FRIYAY88", owner: alex });
  const thursday = await createRoom({ name: "Thursday Night Blackjack", code: "THURSDY9", owner: sam });
  const publicRoom = await createRoom({ name: "Rookie Table", code: "PUBLIC42", owner: casey, visibility: "public" });

  const alexP = await addParticipant(friday.id, alex, "owner");
  const samP = await addParticipant(friday.id, sam);
  const jordanP = await addParticipant(friday.id, jordan);
  const rileyP = await addParticipant(friday.id, riley);
  await addGuest(friday.id, "Suspicious Potato");

  await seedCompletedSession(friday, [alexP, samP, jordanP, rileyP]);

  const samP2 = await addParticipant(thursday.id, sam, "owner");
  const jordanP2 = await addParticipant(thursday.id, jordan);
  const rileyP2 = await addParticipant(thursday.id, riley);
  const guestP = await addGuest(thursday.id, "Tax Evading Duck");

  await seedActiveSession(thursday, [samP2, jordanP2, rileyP2, guestP]);

  await addParticipant(publicRoom.id, casey, "owner");
  await addParticipant(publicRoom.id, morgan);
  await addParticipant(publicRoom.id, alex);

  console.log("\nSeed complete.\n");
  console.log("Accounts (password: cardnight123)");
  for (const user of people.values()) console.log(`  ${user.email.padEnd(28)} ${user.name}`);
  console.log("\nRooms");
  console.log("  FRIYAY88   Friday Night Gambling   (completed session + pending settlement)");
  console.log("  THURSDY9   Thursday Night Blackjack (live session)");
  console.log("  PUBLIC42   Rookie Table            (public discovery)");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
