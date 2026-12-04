-- Currency-aware Blackjack table limits for new rounds.
--
-- IDR defaults are 5.000 / 100.000. USD, SGD, and EUR keep 5.00 / 100.00.

create or replace function public.default_blackjack_min_bet_cents(p_currency text)
returns bigint
language sql
immutable
as $$
  select case when p_currency = 'IDR' then 500000::bigint else 500::bigint end;
$$;

create or replace function public.default_blackjack_max_bet_cents(p_currency text)
returns bigint
language sql
immutable
as $$
  select case when p_currency = 'IDR' then 10000000::bigint else 10000::bigint end;
$$;

create or replace function public.start_session(
  p_room_id uuid,
  p_dealer_participant_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_room public.rooms;
  v_session public.game_sessions;
  v_dealer public.session_participants;
  v_active_count integer;
  v_number integer;
begin
  select * into v_room from public.rooms where id = p_room_id for update;
  if not found then raise exception 'Room not found'; end if;
  if v_room.owner_id <> auth.uid() then raise exception 'Only the room owner can start a session'; end if;
  if v_room.status <> 'open' then raise exception 'This room is closed'; end if;
  if exists (select 1 from public.game_sessions where room_id = p_room_id and status = 'active') then
    raise exception 'A session is already active';
  end if;

  select count(*) into v_active_count
  from public.room_participants
  where room_id = p_room_id and removed_at is null;

  if v_active_count < 2 then raise exception 'At least two players are required'; end if;

  select coalesce(max(session_number), 0) + 1 into v_number
  from public.game_sessions where room_id = p_room_id;

  insert into public.game_sessions (room_id, session_number, game_type, started_by)
  select p_room_id, v_number, v_room.game_type, rp.id
  from public.room_participants rp
  where rp.room_id = p_room_id and rp.user_id = auth.uid()
  returning * into v_session;

  insert into public.session_participants (session_id, participant_id, starting_balance_cents)
  select v_session.id, rp.id, v_room.starting_balance_cents
  from public.room_participants rp
  where rp.room_id = p_room_id and rp.removed_at is null;

  -- The app always supplies a dealer; fall back to the owner's session row.
  if p_dealer_participant_id is null then
    select sp.* into v_dealer
    from public.session_participants sp
    join public.room_participants rp on rp.id = sp.participant_id
    where sp.session_id = v_session.id and rp.user_id = v_room.owner_id
    limit 1;
  else
    select * into v_dealer
    from public.session_participants
    where session_id = v_session.id and participant_id = p_dealer_participant_id;
  end if;

  if v_dealer.id is null then raise exception 'Dealer must be a session participant'; end if;

  insert into public.game_rounds (
    session_id, round_number, dealer_participant_id, created_by,
    min_bet_cents, max_bet_cents
  )
  select
    v_session.id,
    1,
    v_dealer.id,
    rp.id,
    public.default_blackjack_min_bet_cents(v_room.currency_symbol),
    public.default_blackjack_max_bet_cents(v_room.currency_symbol)
  from public.room_participants rp
  where rp.room_id = p_room_id and rp.user_id = auth.uid();

  return v_session.id;
end;
$$;

grant execute on function public.start_session(uuid, uuid) to authenticated;

-- Repair untouched active IDR rounds that still carry the old defaults.
update public.game_rounds gr
set min_bet_cents = public.default_blackjack_min_bet_cents(r.currency_symbol),
    max_bet_cents = public.default_blackjack_max_bet_cents(r.currency_symbol)
from public.game_sessions gs
join public.rooms r on r.id = gs.room_id
where gr.session_id = gs.id
  and gr.status = 'active'
  and gr.min_bet_cents = 500
  and gr.max_bet_cents = 10000
  and not exists (
    select 1
    from public.round_player_entries e
    where e.round_id = gr.id
      and (e.bet_cents is not null or e.result_type is not null)
  );

notify pgrst, 'reload schema';
