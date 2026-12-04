/** Ordered deletion of a room graph. Financial FKs are restrictive by design. */
export async function deleteRoomGraph(admin, roomIds) {
  if (!roomIds.length) return;

  const { data: sessions, error: sessionError } = await admin
    .from("game_sessions")
    .select("id")
    .in("room_id", roomIds);
  if (sessionError) throw new Error(`load sessions: ${sessionError.message}`);
  const sessionIds = (sessions ?? []).map((session) => session.id);

  if (sessionIds.length) {
    const { data: settlements } = await admin
      .from("settlements")
      .select("id")
      .in("session_id", sessionIds);
    const settlementIds = (settlements ?? []).map((settlement) => settlement.id);

    if (settlementIds.length) {
      const { error } = await admin
        .from("settlement_transfers")
        .delete()
        .in("settlement_id", settlementIds);
      if (error) throw new Error(`delete settlement transfers: ${error.message}`);
      const { error: settlementError } = await admin
        .from("settlements")
        .delete()
        .in("id", settlementIds);
      if (settlementError) throw new Error(`delete settlements: ${settlementError.message}`);
    }

    const { error: txError } = await admin
      .from("game_transactions")
      .delete()
      .in("session_id", sessionIds);
    if (txError) throw new Error(`delete transactions: ${txError.message}`);

    const { error: roundError } = await admin
      .from("game_rounds")
      .delete()
      .in("session_id", sessionIds);
    if (roundError) throw new Error(`delete rounds: ${roundError.message}`);

    const { error: turnError } = await admin
      .from("in_between_turns")
      .delete()
      .in("session_id", sessionIds);
    if (turnError) throw new Error(`delete in-between turns: ${turnError.message}`);

    const { error: entryError } = await admin
      .from("in_between_pot_entries")
      .delete()
      .in("session_id", sessionIds);
    if (entryError) throw new Error(`delete in-between entries: ${entryError.message}`);

    const { error: potError } = await admin
      .from("in_between_pots")
      .delete()
      .in("session_id", sessionIds);
    if (potError) throw new Error(`delete in-between pots: ${potError.message}`);

    const { error: inBetweenSeatError } = await admin
      .from("in_between_seats")
      .delete()
      .in("session_id", sessionIds);
    if (inBetweenSeatError) throw new Error(`delete in-between seats: ${inBetweenSeatError.message}`);

    const { error: inBetweenSessionError } = await admin
      .from("in_between_sessions")
      .delete()
      .in("session_id", sessionIds);
    if (inBetweenSessionError)
      throw new Error(`delete in-between sessions: ${inBetweenSessionError.message}`);

    const { error: seatError } = await admin
      .from("session_participants")
      .delete()
      .in("session_id", sessionIds);
    if (seatError) throw new Error(`delete session participants: ${seatError.message}`);

    const { error: gameSessionError } = await admin
      .from("game_sessions")
      .delete()
      .in("id", sessionIds);
    if (gameSessionError) throw new Error(`delete sessions: ${gameSessionError.message}`);
  }

  const { error: participantError } = await admin
    .from("room_participants")
    .delete()
    .in("room_id", roomIds);
  if (participantError) throw new Error(`delete participants: ${participantError.message}`);

  const { error: secretError } = await admin.from("room_secrets").delete().in("room_id", roomIds);
  if (secretError) throw new Error(`delete room secrets: ${secretError.message}`);

  const { error: roomError } = await admin.from("rooms").delete().in("id", roomIds);
  if (roomError) throw new Error(`delete rooms: ${roomError.message}`);
}

export async function deleteTestUsers(admin, emailSuffix = "@cardnight.test") {
  const { data } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  for (const user of data.users) {
    if (user.email?.endsWith(emailSuffix)) {
      const { error } = await admin.auth.admin.deleteUser(user.id);
      if (error) console.warn(`Could not delete ${user.email}: ${error.message}`);
    }
  }
}
