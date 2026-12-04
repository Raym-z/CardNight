-- Bets persist into the next round. Players get their previous amount as an
-- already-placed bet, can edit it before submitting a result, and the dealer can
-- still adjust limits while every existing bet is only a carried-forward bet.

alter table public.round_player_entries
  add column bet_carried_forward boolean not null default false;

-- ---------------------------------------------------------------------------
-- Bet limits: allowed while only carried bets exist, locked after an explicit
-- player confirmation/edit.
-- ---------------------------------------------------------------------------
create or replace function public.set_round_bet_limits(
  p_round_id uuid,
  p_min_bet_cents bigint,
  p_max_bet_cents bigint
)
returns public.game_rounds
language plpgsql
security definer
set search_path = public
as $$
declare
  v_round public.game_rounds;
  v_session public.game_sessions;
begin
  select * into v_round from public.game_rounds where id = p_round_id for update;
  if not found then raise exception 'Round not found'; end if;

  select * into v_session from public.game_sessions where id = v_round.session_id;
  if v_session.status <> 'active' then raise exception 'Session is not active'; end if;
  if v_round.status <> 'active' or v_round.finalized_at is not null then
    raise exception 'This round is already closed';
  end if;
  if not public.is_round_dealer(p_round_id) then
    raise exception 'Only the active dealer can change bet limits';
  end if;
  if p_min_bet_cents is null or p_min_bet_cents <= 0 then
    raise exception 'Minimum bet must be greater than zero';
  end if;
  if p_max_bet_cents is null or p_max_bet_cents < p_min_bet_cents then
    raise exception 'Maximum bet must be at least the minimum';
  end if;
  if p_max_bet_cents > 1000000000 then
    raise exception 'Maximum bet is too large';
  end if;
  if exists (
    select 1 from public.round_player_entries
    where round_id = p_round_id
      and bet_cents is not null
      and not bet_carried_forward
  ) then
    raise exception 'Bet limits are locked once a player confirms a bet';
  end if;
  if exists (
    select 1 from public.round_player_entries
    where round_id = p_round_id
      and bet_cents is not null
      and (bet_cents < p_min_bet_cents or bet_cents > p_max_bet_cents)
  ) then
    raise exception 'New limits exclude an existing carried bet';
  end if;

  update public.game_rounds
  set min_bet_cents = p_min_bet_cents,
      max_bet_cents = p_max_bet_cents
  where id = p_round_id
  returning * into v_round;

  return v_round;
end;
$$;

grant execute on function public.set_round_bet_limits(uuid, bigint, bigint) to authenticated;

-- ---------------------------------------------------------------------------
-- Explicit player bet submission/edit clears the carried flag and locks limits.
-- ---------------------------------------------------------------------------
create or replace function public.submit_round_bet(
  p_entry_id uuid,
  p_bet_cents bigint,
  p_expected_revision integer default null
)
returns public.round_player_entries
language plpgsql
security definer
set search_path = public
as $$
declare
  v_entry public.round_player_entries;
  v_round public.game_rounds;
  v_session public.game_sessions;
  v_symbol text;
begin
  select * into v_entry from public.round_player_entries where id = p_entry_id for update;
  if not found then raise exception 'Round entry not found'; end if;

  select * into v_round from public.game_rounds where id = v_entry.round_id for update;
  if not found then raise exception 'Round not found'; end if;
  select * into v_session from public.game_sessions where id = v_entry.session_id;
  if v_session.status <> 'active' then raise exception 'Session is not active'; end if;
  if v_round.status <> 'active' or v_round.finalized_at is not null then
    raise exception 'This round is already closed';
  end if;

  -- Safe retry after an uncertain response: the same revision transition and
  -- value is treated as success rather than a conflict.
  if p_expected_revision is not null
     and v_entry.revision = p_expected_revision + 1
     and v_entry.bet_cents = p_bet_cents
     and v_entry.status in ('bet_placed', 'submitted') then
    return v_entry;
  end if;

  if not exists (
    select 1
    from public.session_participants sp
    join public.room_participants rp on rp.id = sp.participant_id
    where sp.id = v_entry.participant_id
      and rp.user_id = auth.uid()
      and rp.removed_at is null
  ) then
    raise exception 'You can only submit your own bet';
  end if;
  if v_entry.participant_id = v_round.dealer_participant_id then
    raise exception 'The dealer cannot place a player bet';
  end if;
  if v_entry.status not in ('awaiting_bet', 'bet_placed') then
    raise exception 'Your bet is locked after submitting a result';
  end if;
  if p_expected_revision is not null and v_entry.revision <> p_expected_revision then
    raise exception 'This bet was updated elsewhere. Refresh and try again';
  end if;
  if p_bet_cents is null or p_bet_cents <= 0 then
    raise exception 'Bet must be greater than zero';
  end if;
  if p_bet_cents < v_round.min_bet_cents or p_bet_cents > v_round.max_bet_cents then
    select currency_symbol into v_symbol from public.rooms where id = v_session.room_id;
    raise exception 'Bet must be between % and %',
      v_symbol || round(v_round.min_bet_cents / 100.0, 2),
      v_symbol || round(v_round.max_bet_cents / 100.0, 2);
  end if;

  if v_round.betting_locked_at is null then
    update public.game_rounds set betting_locked_at = now() where id = v_round.id;
  end if;

  update public.round_player_entries
  set bet_cents = p_bet_cents,
      status = 'bet_placed',
      bet_submitted_at = coalesce(bet_submitted_at, now()),
      bet_carried_forward = false,
      revision = revision + 1,
      updated_at = now()
  where id = p_entry_id
  returning * into v_entry;

  return v_entry;
end;
$$;

grant execute on function public.submit_round_bet(uuid, bigint, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Owner dealer changes preserve bets. They are only blocked once results exist.
-- ---------------------------------------------------------------------------
create or replace function public.assign_dealer(p_session_id uuid, p_dealer_participant_id uuid)
returns public.game_rounds
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session public.game_sessions;
  v_room public.rooms;
  v_dealer public.session_participants;
  v_active public.game_rounds;
  v_round public.game_rounds;
  v_number integer;
  v_actor public.room_participants;
  v_min bigint := 500;
  v_max bigint := 10000;
begin
  select * into v_session from public.game_sessions where id = p_session_id for update;
  if not found then raise exception 'Session not found'; end if;
  if v_session.status <> 'active' then raise exception 'Session is not active'; end if;

  select * into v_room from public.rooms where id = v_session.room_id;
  if v_room.owner_id <> auth.uid() then
    raise exception 'Only the room owner can change the dealer';
  end if;

  select * into v_dealer from public.session_participants
  where session_id = p_session_id and id = p_dealer_participant_id;
  if not found then raise exception 'Dealer must be a session participant'; end if;

  select * into v_active from public.game_rounds
  where session_id = p_session_id and status = 'active'
  for update;

  if found then
    if exists (
      select 1 from public.round_player_entries
      where round_id = v_active.id
        and (result_type is not null or status in ('submitted', 'verified', 'corrected'))
    ) then
      raise exception 'Finalize the current round before changing the dealer';
    end if;
    v_min := v_active.min_bet_cents;
    v_max := v_active.max_bet_cents;
    update public.game_rounds set status = 'closed', ended_at = now()
    where id = v_active.id;
  end if;

  select coalesce(max(round_number), 0) + 1 into v_number
  from public.game_rounds where session_id = p_session_id;

  select * into v_actor from public.room_participants
  where room_id = v_session.room_id and user_id = auth.uid() and removed_at is null;

  insert into public.game_rounds (
    session_id, round_number, dealer_participant_id, created_by,
    min_bet_cents, max_bet_cents
  ) values (
    p_session_id, v_number, p_dealer_participant_id, v_actor.id, v_min, v_max
  ) returning * into v_round;

  -- Keep everyone's bet when the deal changes. The new dealer gets no entry,
  -- so their old player bet is intentionally dropped with their old role.
  if v_active.id is not null then
    update public.round_player_entries e
    set bet_cents = prev.bet_cents,
        status = 'bet_placed',
        bet_submitted_at = coalesce(e.bet_submitted_at, now()),
        bet_carried_forward = true,
        revision = e.revision + 1,
        updated_at = now()
    from (
      select participant_id, bet_cents
      from public.round_player_entries
      where round_id = v_active.id and bet_cents is not null
    ) prev
    where e.round_id = v_round.id and e.participant_id = prev.participant_id;
  end if;

  return v_round;
end;
$$;

grant execute on function public.assign_dealer(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Finalization carries each player's bet into the fresh round.
-- ---------------------------------------------------------------------------
create or replace function public.finalize_blackjack_round(
  p_round_id uuid,
  p_idempotency_key uuid,
  p_allow_incomplete boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_round public.game_rounds;
  v_session public.game_sessions;
  v_actor public.room_participants;
  v_entry public.round_player_entries;
  v_next public.game_rounds;
  v_pending text;
  v_count integer;
  v_number integer;
  v_note text;
begin
  if p_idempotency_key is null then
    raise exception 'An idempotency key is required';
  end if;

  select * into v_round from public.game_rounds where id = p_round_id for update;
  if not found then raise exception 'Round not found'; end if;

  -- Replaying the exact finalization returns the same next round.
  if v_round.finalized_at is not null then
    if v_round.finalization_key = p_idempotency_key then
      return coalesce(v_round.next_round_id, p_round_id);
    end if;
    raise exception 'This round is already finalized';
  end if;
  if v_round.status <> 'active' then raise exception 'This round is no longer active'; end if;

  select * into v_session from public.game_sessions where id = v_round.session_id for update;
  if v_session.status <> 'active' then raise exception 'Session is not active'; end if;
  if not public.is_round_dealer(p_round_id) then
    raise exception 'Only the active dealer can start the next round';
  end if;

  select * into v_actor from public.room_participants
  where room_id = v_session.room_id and user_id = auth.uid() and removed_at is null;

  select count(*) into v_count
  from public.round_player_entries where round_id = p_round_id;
  if v_count = 0 then
    raise exception 'Add at least one player before starting the next round';
  end if;

  select string_agg(rp.display_name, ', ' order by rp.display_name)
  into v_pending
  from public.round_player_entries e
  join public.session_participants sp on sp.id = e.participant_id
  join public.room_participants rp on rp.id = sp.participant_id
  where e.round_id = p_round_id
    and e.status not in ('verified', 'corrected', 'voided');

  if v_pending is not null then
    if not p_allow_incomplete then
      raise exception 'These players still need a verified result: %', v_pending;
    end if;
    update public.round_player_entries
    set status = 'voided',
        voided_at = now(),
        verified_by = v_actor.id,
        revision = revision + 1,
        updated_at = now()
    where round_id = p_round_id
      and status not in ('verified', 'corrected', 'voided');
  end if;

  if exists (
    select 1 from public.round_player_entries
    where round_id = p_round_id
      and status in ('verified', 'corrected')
      and (bet_cents is null or net_cents is null)
  ) then
    raise exception 'A verified round entry is incomplete';
  end if;

  -- One net transfer per player. Positive player net = dealer pays player.
  for v_entry in
    select * from public.round_player_entries
    where round_id = p_round_id and status in ('verified', 'corrected')
    order by participant_id
  loop
    continue when v_entry.net_cents = 0;

    v_note := format(
      'Blackjack R%s: %s%s',
      v_round.round_number,
      v_entry.result_type,
      case when v_entry.status = 'corrected' then ' (corrected)' else '' end
    );

    if v_entry.net_cents > 0 then
      insert into public.game_transactions (
        session_id, round_id, kind, from_participant_id, to_participant_id,
        amount_cents, note, created_by, idempotency_key
      ) values (
        v_round.session_id, p_round_id, 'transfer',
        v_round.dealer_participant_id, v_entry.participant_id,
        v_entry.net_cents, v_note, v_actor.id, gen_random_uuid()
      );
    else
      insert into public.game_transactions (
        session_id, round_id, kind, from_participant_id, to_participant_id,
        amount_cents, note, created_by, idempotency_key
      ) values (
        v_round.session_id, p_round_id, 'transfer',
        v_entry.participant_id, v_round.dealer_participant_id,
        -v_entry.net_cents, v_note, v_actor.id, gen_random_uuid()
      );
    end if;
  end loop;

  update public.game_rounds
  set status = 'closed',
      ended_at = now(),
      finalized_at = now(),
      finalized_by = v_actor.id,
      finalization_key = p_idempotency_key
  where id = p_round_id
  returning * into v_round;

  select coalesce(max(round_number), 0) + 1 into v_number
  from public.game_rounds where session_id = v_session.id;

  insert into public.game_rounds (
    session_id, round_number, dealer_participant_id, created_by,
    min_bet_cents, max_bet_cents
  ) values (
    v_session.id, v_number, v_round.dealer_participant_id, v_actor.id,
    v_round.min_bet_cents, v_round.max_bet_cents
  ) returning * into v_next;

  update public.game_rounds set next_round_id = v_next.id where id = p_round_id;

  -- Keep the table moving: every player who had a bet starts the next round
  -- with the same amount already placed. They can edit it before their result.
  update public.round_player_entries e
  set bet_cents = prev.bet_cents,
      status = 'bet_placed',
      bet_submitted_at = coalesce(e.bet_submitted_at, now()),
      bet_carried_forward = true,
      revision = e.revision + 1,
      updated_at = now()
  from (
    select participant_id, bet_cents
    from public.round_player_entries
    where round_id = p_round_id and bet_cents is not null
  ) prev
  where e.round_id = v_next.id and e.participant_id = prev.participant_id;

  return v_next.id;
end;
$$;

grant execute on function public.finalize_blackjack_round(uuid, uuid, boolean) to authenticated;

notify pgrst, 'reload schema';
