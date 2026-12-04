-- After an all-in win empties the pot, the newly collected pot starts with
-- the player after the winner instead of resetting to the first seat.

create or replace function public.record_in_between_bet(
  p_session_id uuid,
  p_session_participant_id uuid,
  p_amount_cents bigint,
  p_outcome text,
  p_idempotency_key uuid default gen_random_uuid()
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session public.game_sessions;
  v_game public.in_between_sessions;
  v_actor public.room_participants;
  v_pot public.in_between_pots;
  v_seat public.in_between_seats;
  v_existing public.in_between_turns;
  v_pot_before bigint;
  v_entry public.in_between_pot_entries;
  v_direction smallint;
  v_kind public.in_between_entry_kind;
  v_is_all_in boolean;
begin
  if not public.is_in_between_host(p_session_id) then
    raise exception 'Only the room owner can record bets';
  end if;

  select * into v_session from public.game_sessions where id = p_session_id for update;
  if not found then raise exception 'Session not found'; end if;
  if v_session.status <> 'active' then raise exception 'Session is not active'; end if;
  if v_session.game_type <> 'in_between' then raise exception 'This is not an In-Between session'; end if;

  select * into v_existing from public.in_between_turns where idempotency_key = p_idempotency_key;
  if found then
    if v_existing.session_id <> p_session_id then
      raise exception 'Idempotency key was already used for another session';
    end if;
    return v_existing.entry_id;
  end if;

  if p_outcome not in ('win', 'lose') then raise exception 'Outcome must be win or lose'; end if;
  if p_amount_cents is null or p_amount_cents <= 0 then raise exception 'Bet must be greater than zero'; end if;
  if p_amount_cents > 1000000000 then raise exception 'Bet is too large'; end if;

  select * into v_game from public.in_between_sessions where session_id = p_session_id for update;
  if not found then raise exception 'In-Between session is not configured'; end if;

  select * into v_pot
  from public.in_between_pots
  where session_id = p_session_id and status = 'active'
  for update;
  if not found then raise exception 'Collect a new pot first'; end if;

  select * into v_seat
  from public.in_between_seats
  where session_id = p_session_id and session_participant_id = p_session_participant_id;
  if not found then raise exception 'Player is not seated in this session'; end if;
  if not v_seat.is_in_current_pot then raise exception 'This player is not in the current pot'; end if;

  v_pot_before := public.in_between_pot_cents(v_pot.id);
  if v_pot_before <= 0 then raise exception 'Collect a new pot first'; end if;
  if p_amount_cents > v_pot_before then raise exception 'Bet cannot exceed the pot'; end if;

  v_is_all_in := p_amount_cents = v_pot_before;
  if p_outcome = 'win' then
    v_direction := -1;
    v_kind := 'bet_win';
  else
    v_direction := 1;
    v_kind := 'bet_loss';
  end if;

  select * into v_actor
  from public.room_participants
  where room_id = v_session.room_id and user_id = auth.uid() and removed_at is null;

  insert into public.in_between_pot_entries (
    pot_id, session_id, session_participant_id, kind, direction, amount_cents,
    is_all_in, note, created_by, idempotency_key
  ) values (
    v_pot.id, p_session_id, p_session_participant_id, v_kind, v_direction, p_amount_cents,
    v_is_all_in, 'Bet ' || p_outcome, v_actor.id, gen_random_uuid()
  ) returning * into v_entry;

  insert into public.in_between_turns (
    session_id, pot_id, session_participant_id, action, bet_cents, entry_id,
    created_by, idempotency_key
  ) values (
    p_session_id, v_pot.id, p_session_participant_id,
    case when p_outcome = 'win' then 'win'::public.in_between_turn_action else 'lose'::public.in_between_turn_action end,
    p_amount_cents, v_entry.id, v_actor.id, p_idempotency_key
  );

  perform public.in_between_advance_turn(p_session_id, p_session_participant_id);

  if p_outcome = 'win' and public.in_between_pot_cents(v_pot.id) = 0 then
    update public.in_between_pots
    set status = 'closed', closed_at = now(), closed_by = v_actor.id
    where id = v_pot.id;

    if v_game.auto_refill then
      perform public.in_between_open_pot(
        p_session_id, 'all_in_won', gen_random_uuid(), v_actor.id
      );
      -- The all-in winner passes the turn to the next player in the new pot.
      perform public.in_between_advance_turn(p_session_id, p_session_participant_id);
    else
      update public.in_between_sessions
      set current_turn_participant_id = null
      where session_id = p_session_id;
    end if;
  end if;

  return v_entry.id;
end;
$$;

grant execute on function public.record_in_between_bet(uuid, uuid, bigint, text, uuid) to authenticated;

notify pgrst, 'reload schema';
