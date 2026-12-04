-- In-Between: virtual pot, player net ledger, turn rotation, and settlement.
--
-- The pot is never a participant. It is a virtual bank derived from append-only
-- entries. Every entry is attributed to a session seat so the final player
-- balances always sum to zero once the pot is emptied.

-- ---------------------------------------------------------------------------
-- Enums + room configuration
-- ---------------------------------------------------------------------------
create type public.in_between_pot_status as enum ('active', 'closed');
create type public.in_between_entry_kind as enum (
  'refill',
  'bet_loss',
  'deposit',
  'bet_win',
  'share',
  'refund',
  'withdrawal',
  'reversal'
);
create type public.in_between_turn_action as enum ('win', 'lose', 'skip');

alter table public.rooms
  add column pot_refill_cents bigint
    check (pot_refill_cents is null or (pot_refill_cents > 0 and pot_refill_cents <= 1000000000));

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.in_between_sessions (
  session_id uuid primary key references public.game_sessions(id) on delete cascade,
  refill_cents bigint not null check (refill_cents > 0 and refill_cents <= 1000000000),
  current_turn_participant_id uuid references public.session_participants(id) on delete set null,
  auto_refill boolean not null default true,
  created_at timestamptz not null default now(),
  ended_at timestamptz
);

create table public.in_between_seats (
  session_participant_id uuid primary key references public.session_participants(id) on delete cascade,
  session_id uuid not null references public.game_sessions(id) on delete cascade,
  turn_order integer not null check (turn_order >= 0),
  wants_next_pot boolean not null default true,
  is_in_current_pot boolean not null default false,
  created_at timestamptz not null default now()
);
create index in_between_seats_session_idx
  on public.in_between_seats (session_id, turn_order);

create table public.in_between_pots (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.game_sessions(id) on delete cascade,
  pot_number integer not null check (pot_number > 0),
  status public.in_between_pot_status not null default 'active',
  opened_reason text not null default 'manual'
    check (opened_reason in ('initial', 'all_in_won', 'manual')),
  opened_by uuid references public.room_participants(id) on delete set null,
  closed_by uuid references public.room_participants(id) on delete set null,
  idempotency_key uuid not null unique default gen_random_uuid(),
  close_idempotency_key uuid unique,
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  unique (session_id, pot_number)
);
create unique index in_between_pots_one_active
  on public.in_between_pots (session_id) where status = 'active';
create index in_between_pots_session_idx
  on public.in_between_pots (session_id, pot_number desc);

create table public.in_between_pot_entries (
  id uuid primary key default gen_random_uuid(),
  pot_id uuid not null references public.in_between_pots(id) on delete cascade,
  session_id uuid not null references public.game_sessions(id) on delete cascade,
  session_participant_id uuid not null references public.session_participants(id) on delete restrict,
  kind public.in_between_entry_kind not null,
  direction smallint not null check (direction in (-1, 1)),
  amount_cents bigint not null check (amount_cents > 0 and amount_cents <= 1000000000),
  is_all_in boolean not null default false,
  note text check (note is null or char_length(note) <= 200),
  created_by uuid references public.room_participants(id) on delete set null,
  idempotency_key uuid not null unique default gen_random_uuid(),
  reversal_of uuid unique references public.in_between_pot_entries(id),
  reversed_at timestamptz,
  reversed_by uuid references public.in_between_pot_entries(id),
  created_at timestamptz not null default now(),
  check ((kind = 'reversal' and reversal_of is not null) or (kind <> 'reversal' and reversal_of is null))
);
create index in_between_entries_session_idx
  on public.in_between_pot_entries (session_id, created_at);
create index in_between_entries_pot_idx
  on public.in_between_pot_entries (pot_id, created_at);
create index in_between_entries_seat_idx
  on public.in_between_pot_entries (session_participant_id);
create unique index in_between_entries_one_refill
  on public.in_between_pot_entries (pot_id, session_participant_id)
  where kind = 'refill';

create table public.in_between_turns (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.game_sessions(id) on delete cascade,
  pot_id uuid not null references public.in_between_pots(id) on delete cascade,
  session_participant_id uuid not null references public.session_participants(id) on delete restrict,
  action public.in_between_turn_action not null,
  bet_cents bigint check (bet_cents is null or (bet_cents > 0 and bet_cents <= 1000000000)),
  entry_id uuid references public.in_between_pot_entries(id) on delete set null,
  created_by uuid references public.room_participants(id) on delete set null,
  idempotency_key uuid not null unique default gen_random_uuid(),
  reversed_at timestamptz,
  created_at timestamptz not null default now()
);
create index in_between_turns_session_idx
  on public.in_between_turns (session_id, created_at);

-- ---------------------------------------------------------------------------
-- Views
-- ---------------------------------------------------------------------------
create view public.v_in_between_pot_totals
with (security_invoker = true) as
select
  p.id as pot_id,
  p.session_id,
  p.pot_number,
  p.status,
  p.opened_reason,
  p.opened_at,
  p.closed_at,
  coalesce(sum(e.direction::bigint * e.amount_cents), 0)::bigint as pot_cents,
  coalesce(count(distinct e.session_participant_id) filter (where e.kind = 'refill'), 0)::bigint
    as contributor_count,
  coalesce(count(*) filter (where e.kind in ('bet_win', 'bet_loss') and e.reversed_at is null), 0)::bigint
    as bet_count,
  exists (
    select 1
    from public.in_between_pot_entries b
    where b.pot_id = p.id
      and b.kind in ('bet_win', 'bet_loss')
      and b.reversed_at is null
  ) as has_bets
from public.in_between_pots p
left join public.in_between_pot_entries e on e.pot_id = p.id
group by p.id, p.session_id, p.pot_number, p.status, p.opened_reason, p.opened_at, p.closed_at;

create view public.v_in_between_player_balances
with (security_invoker = true) as
select
  s.session_id,
  s.session_participant_id,
  sp.participant_id as room_participant_id,
  rp.user_id,
  rp.is_guest,
  rp.display_name,
  rp.avatar_url,
  s.turn_order,
  s.wants_next_pot,
  s.is_in_current_pot,
  coalesce(sum(case when e.direction = 1 then e.amount_cents else 0 end), 0)::bigint
    as paid_cents,
  coalesce(sum(case when e.direction = -1 then e.amount_cents else 0 end), 0)::bigint
    as won_cents,
  coalesce(sum(-e.direction::bigint * e.amount_cents), 0)::bigint
    as net_cents
from public.in_between_seats s
join public.session_participants sp on sp.id = s.session_participant_id
join public.room_participants rp on rp.id = sp.participant_id
left join public.in_between_pot_entries e
  on e.session_participant_id = s.session_participant_id
  and e.session_id = s.session_id
group by
  s.session_id,
  s.session_participant_id,
  sp.participant_id,
  rp.user_id,
  rp.is_guest,
  rp.display_name,
  rp.avatar_url,
  s.turn_order,
  s.wants_next_pot,
  s.is_in_current_pot;

-- ---------------------------------------------------------------------------
-- RLS + Realtime
-- ---------------------------------------------------------------------------
alter table public.in_between_sessions enable row level security;
alter table public.in_between_seats enable row level security;
alter table public.in_between_pots enable row level security;
alter table public.in_between_pot_entries enable row level security;
alter table public.in_between_turns enable row level security;

create policy "in between sessions readable by members" on public.in_between_sessions
  for select to authenticated using (public.is_session_member(session_id));

create policy "in between seats readable by members" on public.in_between_seats
  for select to authenticated using (public.is_session_member(session_id));

create policy "in between pots readable by members" on public.in_between_pots
  for select to authenticated using (public.is_session_member(session_id));

create policy "in between entries readable by members" on public.in_between_pot_entries
  for select to authenticated using (public.is_session_member(session_id));

create policy "in between turns readable by members" on public.in_between_turns
  for select to authenticated using (public.is_session_member(session_id));

grant select on public.in_between_sessions to authenticated;
grant select on public.in_between_seats to authenticated;
grant select on public.in_between_pots to authenticated;
grant select on public.in_between_pot_entries to authenticated;
grant select on public.in_between_turns to authenticated;
grant select on public.v_in_between_pot_totals to authenticated;
grant select on public.v_in_between_player_balances to authenticated;

grant select on public.in_between_sessions to service_role;
grant select on public.in_between_seats to service_role;
grant select on public.in_between_pots to service_role;
grant select on public.in_between_pot_entries to service_role;
grant select on public.in_between_turns to service_role;
grant select on public.v_in_between_pot_totals to service_role;
grant select on public.v_in_between_player_balances to service_role;

alter publication supabase_realtime add table public.in_between_sessions;
alter publication supabase_realtime add table public.in_between_seats;
alter publication supabase_realtime add table public.in_between_pots;
alter publication supabase_realtime add table public.in_between_pot_entries;
alter publication supabase_realtime add table public.in_between_turns;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.in_between_pot_cents(p_pot_id uuid)
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(e.direction::bigint * e.amount_cents), 0)::bigint
  from public.in_between_pot_entries e
  where e.pot_id = p_pot_id;
$$;

create or replace function public.in_between_pot_has_bets(p_pot_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.in_between_pot_entries e
    where e.pot_id = p_pot_id
      and e.kind in ('bet_win', 'bet_loss')
      and e.reversed_at is null
  );
$$;

create or replace function public.is_in_between_host(p_session_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.game_sessions gs
    join public.rooms r on r.id = gs.room_id
    where gs.id = p_session_id
      and r.owner_id = auth.uid()
  );
$$;

create or replace function public.in_between_advance_turn(
  p_session_id uuid,
  p_after_session_participant_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_after_order integer;
  v_next uuid;
begin
  if p_after_session_participant_id is not null then
    select s.turn_order into v_after_order
    from public.in_between_seats s
    where s.session_id = p_session_id
      and s.session_participant_id = p_after_session_participant_id;
  end if;

  select s.session_participant_id into v_next
  from public.in_between_seats s
  where s.session_id = p_session_id
    and s.is_in_current_pot
    and (p_after_session_participant_id is null or s.turn_order > coalesce(v_after_order, -1))
  order by s.turn_order
  limit 1;

  if v_next is null and p_after_session_participant_id is not null then
    select s.session_participant_id into v_next
    from public.in_between_seats s
    where s.session_id = p_session_id
      and s.is_in_current_pot
    order by s.turn_order
    limit 1;
  end if;

  update public.in_between_sessions
  set current_turn_participant_id = v_next
  where session_id = p_session_id;

  return v_next;
end;
$$;

create or replace function public.in_between_open_pot(
  p_session_id uuid,
  p_reason text,
  p_idempotency_key uuid,
  p_actor uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_game public.in_between_sessions;
  v_existing public.in_between_pots;
  v_active public.in_between_pots;
  v_pot public.in_between_pots;
  v_pot_number integer;
  v_eligible integer;
  v_pot_id uuid;
begin
  select * into v_existing from public.in_between_pots where idempotency_key = p_idempotency_key;
  if found then
    if v_existing.session_id <> p_session_id then
      raise exception 'Idempotency key was already used for another pot';
    end if;
    return v_existing.id;
  end if;

  select * into v_game from public.in_between_sessions where session_id = p_session_id for update;
  if not found then raise exception 'In-Between session not found'; end if;

  select * into v_active
  from public.in_between_pots
  where session_id = p_session_id and status = 'active'
  for update;

  if found then
    if public.in_between_pot_cents(v_active.id) > 0 then
      raise exception 'Empty, share, or refund the current pot before collecting a new one';
    end if;
    update public.in_between_pots
    set status = 'closed', closed_at = now(), closed_by = p_actor
    where id = v_active.id;
  end if;

  select count(*) into v_eligible
  from public.in_between_seats
  where session_id = p_session_id and wants_next_pot;

  if v_eligible = 0 then
    update public.in_between_sessions
    set current_turn_participant_id = null
    where session_id = p_session_id;
    return null;
  end if;

  select coalesce(max(pot_number), 0) + 1 into v_pot_number
  from public.in_between_pots
  where session_id = p_session_id;

  insert into public.in_between_pots (
    session_id, pot_number, status, opened_reason, opened_by, idempotency_key
  ) values (
    p_session_id, v_pot_number, 'active', p_reason, p_actor, p_idempotency_key
  ) returning id into v_pot_id;

  insert into public.in_between_pot_entries (
    pot_id, session_id, session_participant_id, kind, direction, amount_cents,
    note, created_by, idempotency_key
  )
  select
    v_pot_id,
    p_session_id,
    s.session_participant_id,
    'refill',
    1,
    v_game.refill_cents,
    'Pot #' || v_pot_number::text || ' refill',
    p_actor,
    gen_random_uuid()
  from public.in_between_seats s
  where s.session_id = p_session_id
    and s.wants_next_pot;

  update public.in_between_seats
  set is_in_current_pot = wants_next_pot
  where session_id = p_session_id;

  perform public.in_between_advance_turn(p_session_id, null);

  return v_pot_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Room + session lifecycle
-- ---------------------------------------------------------------------------
drop function if exists public.create_room(text, text, text, bigint, integer, public.room_visibility, text);

create or replace function public.create_room_internal(
  p_name text,
  p_code text,
  p_currency_symbol text,
  p_starting_balance_cents bigint,
  p_max_players integer,
  p_visibility public.room_visibility,
  p_password_hash text,
  p_game_type public.game_type,
  p_pot_refill_cents bigint
)
returns public.rooms
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile public.profiles;
  v_room public.rooms;
  v_starting_balance bigint := p_starting_balance_cents;
  v_refill bigint := p_pot_refill_cents;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  select * into v_profile from public.profiles where id = auth.uid();
  if not found then raise exception 'Only registered players can create rooms'; end if;

  if char_length(btrim(p_name)) < 2 then raise exception 'Room name is too short'; end if;
  if p_starting_balance_cents < 0 then raise exception 'Starting balance cannot be negative'; end if;
  if p_max_players is not null and (p_max_players < 2 or p_max_players > 20) then
    raise exception 'Player limit must be between 2 and 20';
  end if;

  if p_game_type = 'in_between' then
    if v_refill is null or v_refill <= 0 then
      raise exception 'In-Between rooms need a positive pot refill amount';
    end if;
    if v_refill > 1000000000 then raise exception 'Pot refill amount is too large'; end if;
    v_starting_balance := 0;
  else
    v_refill := null;
  end if;

  insert into public.rooms (
    code, name, game_type, currency_symbol, starting_balance_cents,
    max_players, visibility, owner_id, pot_refill_cents
  ) values (
    p_code, btrim(p_name), p_game_type, p_currency_symbol,
    v_starting_balance, p_max_players, p_visibility, auth.uid(), v_refill
  ) returning * into v_room;

  insert into public.room_participants (room_id, user_id, is_guest, display_name, avatar_url, role)
  values (v_room.id, auth.uid(), false, v_profile.display_name, v_profile.avatar_url, 'owner');

  if p_password_hash is not null then
    insert into public.room_secrets (room_id, password_hash) values (v_room.id, p_password_hash);
  end if;

  return v_room;
end;
$$;

revoke all on function public.create_room_internal(text, text, text, bigint, integer, public.room_visibility, text, public.game_type, bigint) from public, anon, authenticated;

create or replace function public.create_room(
  p_name text,
  p_code text,
  p_currency_symbol text,
  p_starting_balance_cents bigint,
  p_max_players integer,
  p_visibility public.room_visibility,
  p_password_hash text default null
)
returns public.rooms
language sql
security definer
set search_path = public
as $$
  select public.create_room_internal(
    p_name, p_code, p_currency_symbol, p_starting_balance_cents,
    p_max_players, p_visibility, p_password_hash, 'blackjack', null
  );
$$;

grant execute on function public.create_room(text, text, text, bigint, integer, public.room_visibility, text) to authenticated;

create or replace function public.create_in_between_room(
  p_name text,
  p_code text,
  p_currency_symbol text,
  p_pot_refill_cents bigint,
  p_max_players integer,
  p_visibility public.room_visibility,
  p_password_hash text default null
)
returns public.rooms
language sql
security definer
set search_path = public
as $$
  select public.create_room_internal(
    p_name, p_code, p_currency_symbol, 0,
    p_max_players, p_visibility, p_password_hash, 'in_between', p_pot_refill_cents
  );
$$;

grant execute on function public.create_in_between_room(text, text, text, bigint, integer, public.room_visibility, text) to authenticated;

create or replace function public.join_room_as_user(
  p_room_id uuid,
  p_user_id uuid,
  p_is_guest boolean,
  p_guest_name text default null,
  p_guest_avatar text default null
)
returns public.room_participants
language plpgsql
security definer
set search_path = public
as $$
declare
  v_room public.rooms;
  v_profile public.profiles;
  v_existing public.room_participants;
  v_participant public.room_participants;
  v_name text;
  v_avatar text;
  v_count integer;
  v_session public.game_sessions;
  v_session_participant public.session_participants;
  v_seat_order integer;
begin
  if p_user_id is null then
    raise exception 'A user identity is required';
  end if;

  select * into v_room from public.rooms where id = p_room_id for update;
  if not found then raise exception 'Room not found'; end if;
  if v_room.status <> 'open' then raise exception 'This room is closed'; end if;

  select * into v_existing
  from public.room_participants
  where room_id = p_room_id and user_id = p_user_id and removed_at is null;

  if found then
    return v_existing;
  end if;

  select count(*) into v_count
  from public.room_participants
  where room_id = p_room_id and removed_at is null;

  if v_room.max_players is not null and v_count >= v_room.max_players then
    raise exception 'This room is full';
  end if;

  if p_is_guest then
    v_name := btrim(coalesce(p_guest_name, ''));
    if char_length(v_name) < 2 then raise exception 'Guest name is required'; end if;
    v_avatar := p_guest_avatar;
    if exists (
      select 1 from public.room_participants
      where room_id = p_room_id and removed_at is null and lower(display_name) = lower(v_name)
    ) then
      raise exception 'That guest name is already taken in this room';
    end if;
  else
    select * into v_profile from public.profiles where id = p_user_id;
    if not found then raise exception 'Create a profile before joining'; end if;
    v_name := v_profile.display_name;
    v_avatar := v_profile.avatar_url;
    if exists (
      select 1 from public.room_participants
      where room_id = p_room_id and removed_at is null and lower(display_name) = lower(v_name) and user_id <> p_user_id
    ) then
      raise exception 'Another player in this room already uses that display name';
    end if;
  end if;

  insert into public.room_participants (room_id, user_id, is_guest, display_name, avatar_url, role)
  values (p_room_id, p_user_id, p_is_guest, v_name, v_avatar, 'member')
  returning * into v_participant;

  select * into v_session from public.game_sessions
  where room_id = p_room_id and status = 'active';

  if found then
    insert into public.session_participants (session_id, participant_id, starting_balance_cents)
    values (v_session.id, v_participant.id, v_room.starting_balance_cents)
    on conflict do nothing
    returning * into v_session_participant;

    if v_session_participant.id is not null and v_session.game_type = 'in_between' then
      select coalesce(max(s.turn_order), -1) + 1 into v_seat_order
      from public.in_between_seats s
      where s.session_id = v_session.id;

      insert into public.in_between_seats (
        session_participant_id, session_id, turn_order, wants_next_pot, is_in_current_pot
      ) values (
        v_session_participant.id, v_session.id, v_seat_order, true, false
      ) on conflict do nothing;
    end if;
  end if;

  return v_participant;
end;
$$;

revoke all on function public.join_room_as_user(uuid, uuid, boolean, text, text) from public, anon, authenticated;
grant execute on function public.join_room_as_user(uuid, uuid, boolean, text, text) to service_role;

create or replace function public.start_in_between_session(p_room_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_room public.rooms;
  v_actor public.room_participants;
  v_session public.game_sessions;
  v_number integer;
  v_active_count integer;
  v_pot_id uuid;
begin
  select * into v_room from public.rooms where id = p_room_id for update;
  if not found then raise exception 'Room not found'; end if;
  if v_room.owner_id <> auth.uid() then raise exception 'Only the room owner can start a session'; end if;
  if v_room.status <> 'open' then raise exception 'This room is closed'; end if;
  if v_room.game_type <> 'in_between' then raise exception 'This room is not an In-Between room'; end if;
  if v_room.pot_refill_cents is null or v_room.pot_refill_cents <= 0 then
    raise exception 'Set a pot refill amount before starting';
  end if;
  if exists (select 1 from public.game_sessions where room_id = p_room_id and status = 'active') then
    raise exception 'A session is already active';
  end if;

  select count(*) into v_active_count
  from public.room_participants
  where room_id = p_room_id and removed_at is null;

  if v_active_count < 2 then raise exception 'At least two players are required'; end if;

  select * into v_actor
  from public.room_participants
  where room_id = p_room_id and user_id = auth.uid() and removed_at is null;

  select coalesce(max(session_number), 0) + 1 into v_number
  from public.game_sessions where room_id = p_room_id;

  insert into public.game_sessions (room_id, session_number, game_type, started_by)
  values (p_room_id, v_number, 'in_between', v_actor.id)
  returning * into v_session;

  insert into public.session_participants (session_id, participant_id, starting_balance_cents)
  select v_session.id, rp.id, 0
  from public.room_participants rp
  where rp.room_id = p_room_id and rp.removed_at is null;

  insert into public.in_between_sessions (session_id, refill_cents, current_turn_participant_id)
  values (v_session.id, v_room.pot_refill_cents, null);

  insert into public.in_between_seats (
    session_participant_id, session_id, turn_order, wants_next_pot, is_in_current_pot
  )
  select
    sp.id,
    v_session.id,
    row_number() over (order by rp.joined_at, rp.id) - 1,
    true,
    false
  from public.session_participants sp
  join public.room_participants rp on rp.id = sp.participant_id
  where sp.session_id = v_session.id;

  v_pot_id := public.in_between_open_pot(
    v_session.id, 'initial', gen_random_uuid(), v_actor.id
  );

  if v_pot_id is null then
    raise exception 'Could not create the first pot';
  end if;

  return v_session.id;
end;
$$;

grant execute on function public.start_in_between_session(uuid) to authenticated;

create or replace function public.cancel_session(p_session_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session public.game_sessions;
  v_room public.rooms;
  v_pot_cents bigint;
begin
  select * into v_session from public.game_sessions where id = p_session_id for update;
  if not found then raise exception 'Session not found'; end if;
  select * into v_room from public.rooms where id = v_session.room_id;
  if v_room.owner_id <> auth.uid() then raise exception 'Only the room owner can cancel a session'; end if;
  if v_session.status <> 'active' then raise exception 'Only an active session can be cancelled'; end if;

  if v_session.game_type = 'in_between' then
    select coalesce(t.pot_cents, 0) into v_pot_cents
    from public.v_in_between_pot_totals t
    where t.session_id = p_session_id and t.status = 'active';
    if coalesce(v_pot_cents, 0) <> 0 then
      raise exception 'Refund or share the pot before cancelling an In-Between game';
    end if;
  end if;

  update public.game_rounds set status = 'closed', ended_at = now()
  where session_id = p_session_id and status = 'active';
  update public.game_sessions set status = 'cancelled', ended_at = now() where id = p_session_id;

  update public.in_between_sessions set ended_at = now() where session_id = p_session_id;
  update public.in_between_pots
  set status = 'closed', closed_at = now()
  where session_id = p_session_id and status = 'active';
end;
$$;

grant execute on function public.cancel_session(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Pot actions
-- ---------------------------------------------------------------------------
create or replace function public.collect_in_between_pot(
  p_session_id uuid,
  p_idempotency_key uuid default gen_random_uuid()
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session public.game_sessions;
  v_actor public.room_participants;
  v_pot_id uuid;
begin
  if not public.is_in_between_host(p_session_id) then
    raise exception 'Only the room owner can collect the pot';
  end if;

  select * into v_session from public.game_sessions where id = p_session_id for update;
  if not found then raise exception 'Session not found'; end if;
  if v_session.status <> 'active' then raise exception 'Session is not active'; end if;
  if v_session.game_type <> 'in_between' then raise exception 'This is not an In-Between session'; end if;

  select * into v_actor
  from public.room_participants
  where room_id = v_session.room_id and user_id = auth.uid() and removed_at is null;

  v_pot_id := public.in_between_open_pot(
    p_session_id, 'manual', p_idempotency_key, v_actor.id
  );

  if v_pot_id is null then
    raise exception 'No players want to join the pot';
  end if;

  return v_pot_id;
end;
$$;

grant execute on function public.collect_in_between_pot(uuid, uuid) to authenticated;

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

create or replace function public.skip_in_between_turn(
  p_session_id uuid,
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
  v_pot public.in_between_pots;
  v_turn public.session_participants;
  v_current_user uuid;
  v_actor public.room_participants;
  v_turn_id uuid;
begin
  select * into v_session from public.game_sessions where id = p_session_id for update;
  if not found then raise exception 'Session not found'; end if;
  if v_session.status <> 'active' then raise exception 'Session is not active'; end if;
  if v_session.game_type <> 'in_between' then raise exception 'This is not an In-Between session'; end if;

  select * into v_game from public.in_between_sessions where session_id = p_session_id for update;
  if not found then raise exception 'In-Between session is not configured'; end if;

  select * into v_pot
  from public.in_between_pots
  where session_id = p_session_id and status = 'active'
  for update;
  if not found then raise exception 'Collect a new pot first'; end if;

  if v_game.current_turn_participant_id is null then
    raise exception 'There is no current turn';
  end if;

  select * into v_turn
  from public.session_participants
  where session_id = p_session_id and id = v_game.current_turn_participant_id;
  if not found then raise exception 'Current turn player is missing'; end if;

  select rp.user_id into v_current_user
  from public.room_participants rp
  where rp.id = v_turn.participant_id;

  if not public.is_in_between_host(p_session_id) and v_current_user <> auth.uid() then
    raise exception 'Only the current player or the host can skip this turn';
  end if;

  select * into v_actor
  from public.room_participants
  where room_id = v_session.room_id and user_id = auth.uid() and removed_at is null;

  insert into public.in_between_turns (
    session_id, pot_id, session_participant_id, action, created_by, idempotency_key
  ) values (
    p_session_id, v_pot.id, v_game.current_turn_participant_id, 'skip', v_actor.id, p_idempotency_key
  ) returning id into v_turn_id;

  perform public.in_between_advance_turn(p_session_id, v_game.current_turn_participant_id);

  return v_turn_id;
end;
$$;

grant execute on function public.skip_in_between_turn(uuid, uuid) to authenticated;

create or replace function public.set_in_between_participation(
  p_session_id uuid,
  p_session_participant_id uuid,
  p_sit_out boolean
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session public.game_sessions;
  v_seat public.in_between_seats;
  v_owner_user uuid;
begin
  select * into v_session from public.game_sessions where id = p_session_id for update;
  if not found then raise exception 'Session not found'; end if;
  if v_session.status <> 'active' then raise exception 'Session is not active'; end if;
  if v_session.game_type <> 'in_between' then raise exception 'This is not an In-Between session'; end if;

  select s.* into v_seat
  from public.in_between_seats s
  where s.session_id = p_session_id and s.session_participant_id = p_session_participant_id
  for update;

  if not found then raise exception 'Player is not seated in this session'; end if;

  select rp.user_id into v_owner_user
  from public.session_participants sp
  join public.room_participants rp on rp.id = sp.participant_id
  where sp.id = v_seat.session_participant_id;

  if not public.is_in_between_host(p_session_id) and v_owner_user <> auth.uid() then
    raise exception 'Only the player or the host can change participation';
  end if;

  update public.in_between_seats
  set wants_next_pot = not p_sit_out
  where session_id = p_session_id and session_participant_id = p_session_participant_id;
end;
$$;

grant execute on function public.set_in_between_participation(uuid, uuid, boolean) to authenticated;

create or replace function public.reorder_in_between_seats(
  p_session_id uuid,
  p_session_participant_ids uuid[]
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
  v_input_count integer;
  v_distinct_count integer;
begin
  if not public.is_in_between_host(p_session_id) then
    raise exception 'Only the room owner can reorder players';
  end if;

  if not exists (
    select 1 from public.game_sessions where id = p_session_id and status = 'active' and game_type = 'in_between'
  ) then
    raise exception 'Session is not an active In-Between game';
  end if;

  select count(*) into v_count from public.in_between_seats where session_id = p_session_id;
  select cardinality(p_session_participant_ids) into v_input_count;
  select count(distinct item) into v_distinct_count from unnest(p_session_participant_ids) as item;

  if v_input_count <> v_count or v_distinct_count <> v_count then
    raise exception 'The order must contain every player exactly once';
  end if;

  if exists (
    select 1
    from unnest(p_session_participant_ids) as item
    where not exists (
      select 1 from public.in_between_seats s
      where s.session_id = p_session_id and s.session_participant_id = item
    )
  ) then
    raise exception 'The order contains a player outside this session';
  end if;

  update public.in_between_seats s
  set turn_order = ordered.position - 1
  from (
    select item as session_participant_id, ordinality as position
    from unnest(p_session_participant_ids) with ordinality as t(item, ordinality)
  ) ordered
  where s.session_id = p_session_id
    and s.session_participant_id = ordered.session_participant_id;
end;
$$;

grant execute on function public.reorder_in_between_seats(uuid, uuid[]) to authenticated;

create or replace function public.set_in_between_turn(
  p_session_id uuid,
  p_session_participant_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_in_between_host(p_session_id) then
    raise exception 'Only the room owner can change the turn';
  end if;

  if not exists (
    select 1
    from public.in_between_seats s
    join public.game_sessions gs on gs.id = s.session_id
    where s.session_id = p_session_id
      and s.session_participant_id = p_session_participant_id
      and s.is_in_current_pot
      and gs.status = 'active'
      and gs.game_type = 'in_between'
  ) then
    raise exception 'Player is not in the current pot';
  end if;

  update public.in_between_sessions
  set current_turn_participant_id = p_session_participant_id
  where session_id = p_session_id;
end;
$$;

grant execute on function public.set_in_between_turn(uuid, uuid) to authenticated;

create or replace function public.adjust_in_between_pot(
  p_session_id uuid,
  p_session_participant_id uuid,
  p_amount_cents bigint,
  p_direction smallint,
  p_note text default null,
  p_idempotency_key uuid default gen_random_uuid()
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session public.game_sessions;
  v_actor public.room_participants;
  v_pot public.in_between_pots;
  v_entry_id uuid;
  v_pot_cents bigint;
begin
  if not public.is_in_between_host(p_session_id) then
    raise exception 'Only the room owner can adjust the pot';
  end if;

  select * into v_session from public.game_sessions where id = p_session_id for update;
  if not found then raise exception 'Session not found'; end if;
  if v_session.status <> 'active' then raise exception 'Session is not active'; end if;
  if v_session.game_type <> 'in_between' then raise exception 'This is not an In-Between session'; end if;

  if p_amount_cents is null or p_amount_cents <= 0 then raise exception 'Amount must be greater than zero'; end if;
  if p_amount_cents > 1000000000 then raise exception 'Amount is too large'; end if;
  if p_direction not in (-1, 1) then raise exception 'Direction must be 1 or -1'; end if;

  if not exists (
    select 1 from public.in_between_seats
    where session_id = p_session_id and session_participant_id = p_session_participant_id
  ) then
    raise exception 'Player is not seated in this session';
  end if;

  select * into v_pot
  from public.in_between_pots
  where session_id = p_session_id and status = 'active'
  for update;
  if not found then raise exception 'Collect a pot first'; end if;

  v_pot_cents := public.in_between_pot_cents(v_pot.id);
  if p_direction = -1 and p_amount_cents > v_pot_cents then
    raise exception 'Cannot remove more than the pot holds';
  end if;

  select * into v_actor
  from public.room_participants
  where room_id = v_session.room_id and user_id = auth.uid() and removed_at is null;

  insert into public.in_between_pot_entries (
    pot_id, session_id, session_participant_id, kind, direction, amount_cents,
    note, created_by, idempotency_key
  ) values (
    v_pot.id,
    p_session_id,
    p_session_participant_id,
    case when p_direction = 1 then 'deposit'::public.in_between_entry_kind else 'withdrawal'::public.in_between_entry_kind end,
    p_direction,
    p_amount_cents,
    nullif(btrim(coalesce(p_note, '')), ''),
    v_actor.id,
    p_idempotency_key
  ) returning id into v_entry_id;

  return v_entry_id;
end;
$$;

grant execute on function public.adjust_in_between_pot(uuid, uuid, bigint, smallint, text, uuid) to authenticated;

create or replace function public.share_in_between_pot(
  p_session_id uuid,
  p_idempotency_key uuid default gen_random_uuid()
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session public.game_sessions;
  v_actor public.room_participants;
  v_pot public.in_between_pots;
  v_pot_cents bigint;
  v_recipient_count integer;
  v_base bigint;
  v_remainder bigint;
begin
  if not public.is_in_between_host(p_session_id) then
    raise exception 'Only the room owner can share the pot';
  end if;

  select * into v_session from public.game_sessions where id = p_session_id for update;
  if not found then raise exception 'Session not found'; end if;
  if v_session.status <> 'active' then raise exception 'Session is not active'; end if;
  if v_session.game_type <> 'in_between' then raise exception 'This is not an In-Between session'; end if;

  if exists (select 1 from public.in_between_pots where close_idempotency_key = p_idempotency_key) then
    return;
  end if;

  select * into v_pot
  from public.in_between_pots
  where session_id = p_session_id and status = 'active'
  for update;
  if not found then raise exception 'Collect a pot first'; end if;

  v_pot_cents := public.in_between_pot_cents(v_pot.id);
  if v_pot_cents <= 0 then raise exception 'The pot is empty'; end if;

  select count(*) into v_recipient_count
  from public.in_between_seats
  where session_id = p_session_id and is_in_current_pot;

  if v_recipient_count = 0 then raise exception 'No players are in the current pot'; end if;

  v_base := v_pot_cents / v_recipient_count;
  v_remainder := v_pot_cents % v_recipient_count;

  select * into v_actor
  from public.room_participants
  where room_id = v_session.room_id and user_id = auth.uid() and removed_at is null;

  insert into public.in_between_pot_entries (
    pot_id, session_id, session_participant_id, kind, direction, amount_cents,
    note, created_by, idempotency_key
  )
  select
    v_pot.id,
    p_session_id,
    s.session_participant_id,
    'share',
    -1,
    v_base + case when s.turn_order < v_remainder then 1 else 0 end,
    'Pot shared equally',
    v_actor.id,
    gen_random_uuid()
  from public.in_between_seats s
  where s.session_id = p_session_id
    and s.is_in_current_pot
    and (v_base + case when s.turn_order < v_remainder then 1 else 0 end) > 0;

  update public.in_between_pots
  set status = 'closed', closed_at = now(), closed_by = v_actor.id,
      close_idempotency_key = p_idempotency_key
  where id = v_pot.id;

  update public.in_between_sessions
  set current_turn_participant_id = null
  where session_id = p_session_id;
end;
$$;

grant execute on function public.share_in_between_pot(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Ending an In-Between game
-- ---------------------------------------------------------------------------
create or replace function public.end_in_between_game(
  p_session_id uuid,
  p_optimized_transfers jsonb,
  p_individual_debts jsonb,
  p_idempotency_key uuid default gen_random_uuid()
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session public.game_sessions;
  v_room public.rooms;
  v_actor public.room_participants;
  v_pot public.in_between_pots;
  v_pot_cents bigint;
  v_has_bets boolean;
  v_existing_settlement public.settlements;
  v_settlement_id uuid;
  v_total bigint;
  v_transfer_count integer;
  v_bad integer;
  v_seat record;
  v_contribution bigint;
begin
  select * into v_session from public.game_sessions where id = p_session_id for update;
  if not found then raise exception 'Session not found'; end if;

  select * into v_existing_settlement from public.settlements where session_id = p_session_id;
  if found then return v_existing_settlement.id; end if;

  if v_session.status <> 'active' then raise exception 'Session is not active'; end if;
  if v_session.game_type <> 'in_between' then raise exception 'This is not an In-Between session'; end if;

  select * into v_room from public.rooms where id = v_session.room_id;
  if v_room.owner_id <> auth.uid() then raise exception 'Only the room owner can end the game'; end if;

  select * into v_actor
  from public.room_participants
  where room_id = v_session.room_id and user_id = auth.uid() and removed_at is null;

  select * into v_pot
  from public.in_between_pots
  where session_id = p_session_id and status = 'active'
  for update;

  if found then
    v_pot_cents := public.in_between_pot_cents(v_pot.id);
    v_has_bets := public.in_between_pot_has_bets(v_pot.id);

    if v_pot_cents > 0 and v_has_bets then
      raise exception 'Share the pot or wait until it is empty before ending the game';
    end if;

    if v_pot_cents > 0 and not v_has_bets then
      -- Refund each player's net contribution to this pot exactly.
      for v_seat in
        select s.session_participant_id
        from public.in_between_seats s
        where s.session_id = p_session_id
      loop
        select coalesce(sum(e.direction::bigint * e.amount_cents), 0)
        into v_contribution
        from public.in_between_pot_entries e
        where e.pot_id = v_pot.id
          and e.session_participant_id = v_seat.session_participant_id;

        if v_contribution > 0 then
          insert into public.in_between_pot_entries (
            pot_id, session_id, session_participant_id, kind, direction, amount_cents,
            note, created_by, idempotency_key
          ) values (
            v_pot.id, p_session_id, v_seat.session_participant_id,
            'refund', -1, v_contribution, 'End-of-game refund', v_actor.id, gen_random_uuid()
          );
        elsif v_contribution < 0 then
          insert into public.in_between_pot_entries (
            pot_id, session_id, session_participant_id, kind, direction, amount_cents,
            note, created_by, idempotency_key
          ) values (
            v_pot.id, p_session_id, v_seat.session_participant_id,
            'deposit', 1, -v_contribution, 'End-of-game refund correction', v_actor.id, gen_random_uuid()
          );
        end if;
      end loop;

      v_pot_cents := public.in_between_pot_cents(v_pot.id);
      if v_pot_cents <> 0 then
        raise exception 'Could not refund the pot cleanly';
      end if;
    end if;

    update public.in_between_pots
    set status = 'closed', closed_at = now(), closed_by = v_actor.id,
        close_idempotency_key = p_idempotency_key
    where id = v_pot.id;
  end if;

  -- Snapshot final player balances from the pot ledger.
  update public.session_participants sp
  set final_balance_cents = coalesce(ledger.net_cents, 0)
  from (
    select
      s.session_participant_id,
      coalesce(sum(-e.direction::bigint * e.amount_cents), 0)::bigint as net_cents
    from public.in_between_seats s
    left join public.in_between_pot_entries e
      on e.session_id = s.session_id
      and e.session_participant_id = s.session_participant_id
    where s.session_id = p_session_id
    group by s.session_participant_id
  ) ledger
  where sp.session_id = p_session_id
    and sp.id = ledger.session_participant_id;

  select coalesce(sum(coalesce(final_balance_cents, 0)), 0)
  into v_total
  from public.session_participants
  where session_id = p_session_id;

  if v_total <> 0 then raise exception 'Session balances do not sum to zero'; end if;

  if p_optimized_transfers is null or jsonb_typeof(p_optimized_transfers) <> 'array' then
    raise exception 'Optimized transfers must be an array';
  end if;
  if p_individual_debts is null or jsonb_typeof(p_individual_debts) <> 'array' then
    raise exception 'Individual debts must be an array';
  end if;

  create temporary table if not exists pg_temp.cardnight_transfer_input (
    from_id uuid, to_id uuid, amount bigint
  ) on commit drop;
  truncate pg_temp.cardnight_transfer_input;

  insert into pg_temp.cardnight_transfer_input (from_id, to_id, amount)
  select
    (item->>'fromParticipantId')::uuid,
    (item->>'toParticipantId')::uuid,
    (item->>'amountCents')::bigint
  from jsonb_array_elements(p_optimized_transfers) as item;

  if exists (
    select 1 from pg_temp.cardnight_transfer_input t
    where t.amount is null or t.from_id is null or t.to_id is null
       or t.amount <= 0
       or t.from_id = t.to_id
       or not exists (select 1 from public.session_participants sp where sp.session_id = p_session_id and sp.id = t.from_id)
       or not exists (select 1 from public.session_participants sp where sp.session_id = p_session_id and sp.id = t.to_id)
  ) then
    raise exception 'Invalid optimized transfer';
  end if;

  select count(*) into v_bad
  from public.session_participants sp
  left join (
    select participant_id, sum(sent) - sum(received) as net_sent
    from (
      select from_id as participant_id, amount as sent, 0::bigint as received from pg_temp.cardnight_transfer_input
      union all
      select to_id as participant_id, 0::bigint as sent, amount as received from pg_temp.cardnight_transfer_input
    ) flows
    group by participant_id
  ) f on f.participant_id = sp.id
  where sp.session_id = p_session_id
    and coalesce(f.net_sent, 0) <> -coalesce(sp.final_balance_cents, 0);

  if v_bad > 0 then raise exception 'Settlement transfers do not match session balances'; end if;

  select coalesce(sum(amount), 0), count(*)::integer
  into v_total, v_transfer_count
  from pg_temp.cardnight_transfer_input;

  if v_total <> coalesce((select sum(greatest(final_balance_cents, 0)) from public.session_participants where session_id = p_session_id), 0) then
    raise exception 'Settlement total does not match debts';
  end if;

  create temporary table if not exists pg_temp.cardnight_debt_input (
    from_id uuid, to_id uuid, amount bigint
  ) on commit drop;
  truncate pg_temp.cardnight_debt_input;

  insert into pg_temp.cardnight_debt_input (from_id, to_id, amount)
  select
    (item->>'fromParticipantId')::uuid,
    (item->>'toParticipantId')::uuid,
    (item->>'amountCents')::bigint
  from jsonb_array_elements(p_individual_debts) as item;

  if exists (
    select 1 from pg_temp.cardnight_debt_input d
    where d.amount is null or d.from_id is null or d.to_id is null
       or d.amount <= 0 or d.from_id = d.to_id
       or not exists (select 1 from public.session_participants sp where sp.session_id = p_session_id and sp.id = d.from_id)
       or not exists (select 1 from public.session_participants sp where sp.session_id = p_session_id and sp.id = d.to_id)
  ) then
    raise exception 'Invalid individual debt';
  end if;

  select count(*) into v_bad
  from public.session_participants sp
  left join (
    select participant_id, sum(sent) - sum(received) as net_sent
    from (
      select from_id as participant_id, amount as sent, 0::bigint as received from pg_temp.cardnight_debt_input
      union all
      select to_id as participant_id, 0::bigint as sent, amount as received from pg_temp.cardnight_debt_input
    ) flows
    group by participant_id
  ) f on f.participant_id = sp.id
  where sp.session_id = p_session_id
    and coalesce(f.net_sent, 0) <> -coalesce(sp.final_balance_cents, 0);

  if v_bad > 0 then raise exception 'Individual debts do not match session balances'; end if;

  insert into public.settlements (session_id, total_cents, transfer_count, individual_debts)
  values (p_session_id, v_total, v_transfer_count, p_individual_debts)
  returning id into v_settlement_id;

  insert into public.settlement_transfers (settlement_id, from_participant_id, to_participant_id, amount_cents)
  select v_settlement_id, from_id, to_id, amount from pg_temp.cardnight_transfer_input;

  update public.in_between_sessions set ended_at = now() where session_id = p_session_id;
  update public.in_between_pots
  set status = 'closed', closed_at = coalesce(closed_at, now()), closed_by = coalesce(closed_by, v_actor.id)
  where session_id = p_session_id and status = 'active';

  update public.game_rounds set status = 'closed', ended_at = now()
  where session_id = p_session_id and status = 'active';

  update public.game_sessions
  set status = 'completed', ended_at = now(), completed_by = v_actor.id
  where id = p_session_id;

  return v_settlement_id;
end;
$$;

grant execute on function public.end_in_between_game(uuid, jsonb, jsonb, uuid) to authenticated;

create or replace function public.undo_last_in_between_turn(p_session_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session public.game_sessions;
  v_pot public.in_between_pots;
  v_turn public.in_between_turns;
  v_entry public.in_between_pot_entries;
  v_actor public.room_participants;
  v_reversal public.in_between_pot_entries;
begin
  if not public.is_in_between_host(p_session_id) then
    raise exception 'Only the room owner can undo a turn';
  end if;

  select * into v_session from public.game_sessions where id = p_session_id for update;
  if not found then raise exception 'Session not found'; end if;
  if v_session.status <> 'active' then raise exception 'Session is not active'; end if;
  if v_session.game_type <> 'in_between' then raise exception 'This is not an In-Between session'; end if;

  select * into v_pot
  from public.in_between_pots
  where session_id = p_session_id and status = 'active'
  for update;
  if not found then raise exception 'There is no active pot to undo'; end if;

  select * into v_turn
  from public.in_between_turns
  where session_id = p_session_id and pot_id = v_pot.id and reversed_at is null
  order by created_at desc
  limit 1;
  if not found then raise exception 'There is no turn to undo in this pot'; end if;

  select * into v_actor
  from public.room_participants
  where room_id = v_session.room_id and user_id = auth.uid() and removed_at is null;

  if v_turn.entry_id is not null then
    select * into v_entry from public.in_between_pot_entries where id = v_turn.entry_id;
    if found and v_entry.reversed_at is null then
      insert into public.in_between_pot_entries (
        pot_id, session_id, session_participant_id, kind, direction, amount_cents,
        is_all_in, note, created_by, idempotency_key, reversal_of
      ) values (
        v_entry.pot_id, v_entry.session_id, v_entry.session_participant_id,
        'reversal', (-1 * v_entry.direction)::smallint, v_entry.amount_cents,
        v_entry.is_all_in, 'Undo last turn', v_actor.id, gen_random_uuid(), v_entry.id
      ) returning * into v_reversal;

      update public.in_between_pot_entries
      set reversed_at = now(), reversed_by = v_reversal.id
      where id = v_entry.id;
    end if;
  end if;

  update public.in_between_turns set reversed_at = now() where id = v_turn.id;
  update public.in_between_sessions
  set current_turn_participant_id = v_turn.session_participant_id
  where session_id = p_session_id;
end;
$$;

grant execute on function public.undo_last_in_between_turn(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Existing RPC guards
-- ---------------------------------------------------------------------------
create or replace function public.guard_blackjack_round()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.game_sessions
    where id = new.session_id and game_type = 'blackjack'
  ) then
    raise exception 'Only Blackjack sessions can have dealer rounds';
  end if;
  return new;
end;
$$;

drop trigger if exists game_rounds_blackjack_only on public.game_rounds;
create trigger game_rounds_blackjack_only
before insert on public.game_rounds
for each row execute function public.guard_blackjack_round();

-- Wrap complete_session so In-Between sessions must use end_in_between_game.
alter function public.complete_session(uuid, jsonb, jsonb) rename to complete_blackjack_session;
revoke all on function public.complete_blackjack_session(uuid, jsonb, jsonb) from public, anon, authenticated;

create or replace function public.complete_session(
  p_session_id uuid,
  p_optimized_transfers jsonb,
  p_individual_debts jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_game_type public.game_type;
begin
  select game_type into v_game_type from public.game_sessions where id = p_session_id;
  if not found then raise exception 'Session not found'; end if;
  if v_game_type <> 'blackjack' then
    raise exception 'In-Between sessions must be completed with end_in_between_game';
  end if;
  return public.complete_blackjack_session(p_session_id, p_optimized_transfers, p_individual_debts);
end;
$$;

grant execute on function public.complete_session(uuid, jsonb, jsonb) to authenticated;

notify pgrst, 'reload schema';
