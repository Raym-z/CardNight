-- CardNight — core schema, constraints, RLS and financial RPCs.
-- All monetary values are integer minor units (cents).

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.game_type as enum ('blackjack');
create type public.room_visibility as enum ('private', 'public');
create type public.room_status as enum ('open', 'closed');
create type public.session_status as enum ('active', 'completed', 'cancelled');
create type public.round_status as enum ('active', 'closed');
create type public.transaction_kind as enum ('transfer', 'adjustment', 'reversal');
create type public.settlement_status as enum ('open', 'settled');
create type public.transfer_status as enum ('pending', 'paid', 'confirmed');
create type public.friendship_request_status as enum ('pending', 'accepted', 'rejected', 'cancelled');

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 2 and 24),
  avatar_url text,
  bio text check (char_length(bio) <= 160),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index profiles_display_name_key on public.profiles (lower(display_name));

create table public.friendships (
  user_id uuid not null references public.profiles(id) on delete cascade,
  friend_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id),
  check (user_id <> friend_id)
);
create index friendships_friend_idx on public.friendships (friend_id);

create table public.friendship_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles(id) on delete cascade,
  addressee_id uuid not null references public.profiles(id) on delete cascade,
  status public.friendship_request_status not null default 'pending',
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  check (requester_id <> addressee_id)
);
create unique index friendship_requests_pending_pair on public.friendship_requests
  (least(requester_id, addressee_id), greatest(requester_id, addressee_id))
  where status = 'pending';
create index friendship_requests_addressee_idx on public.friendship_requests (addressee_id, status);
create index friendship_requests_requester_idx on public.friendship_requests (requester_id, status);

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9]{6,10}$'),
  name text not null check (char_length(name) between 2 and 50),
  game_type public.game_type not null default 'blackjack',
  currency_symbol text not null default '$' check (char_length(currency_symbol) between 1 and 3),
  starting_balance_cents bigint not null default 0 check (starting_balance_cents >= 0),
  max_players integer check (max_players between 2 and 20),
  visibility public.room_visibility not null default 'private',
  status public.room_status not null default 'open',
  owner_id uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  closed_at timestamptz
);
create index rooms_owner_idx on public.rooms (owner_id);
create index rooms_public_idx on public.rooms (visibility, status) where visibility = 'public';

-- Password hashes live in a table with no client-readable policy.
create table public.room_secrets (
  room_id uuid primary key references public.rooms(id) on delete cascade,
  password_hash text not null
);

create table public.room_participants (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  is_guest boolean not null default false,
  display_name text not null check (char_length(display_name) between 2 and 24),
  avatar_url text,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  removed_at timestamptz,
  -- Reserved for a future "claim this guest history" flow.
  claimed_by uuid references public.profiles(id) on delete set null,
  claimed_at timestamptz
);
create unique index room_participants_active_user on public.room_participants (room_id, user_id)
  where user_id is not null and removed_at is null;
create unique index room_participants_active_name on public.room_participants (room_id, lower(display_name))
  where removed_at is null;
create index room_participants_room_idx on public.room_participants (room_id) where removed_at is null;
create index room_participants_user_idx on public.room_participants (user_id);

create table public.game_sessions (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  session_number integer not null check (session_number > 0),
  game_type public.game_type not null default 'blackjack',
  status public.session_status not null default 'active',
  started_by uuid references public.room_participants(id) on delete set null,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  completed_by uuid references public.room_participants(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (room_id, session_number)
);
create unique index game_sessions_one_active on public.game_sessions (room_id) where status = 'active';
create index game_sessions_room_idx on public.game_sessions (room_id, started_at desc);
create index game_sessions_completed_idx on public.game_sessions (status, ended_at desc) where status = 'completed';

create table public.session_participants (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.game_sessions(id) on delete cascade,
  participant_id uuid not null references public.room_participants(id) on delete restrict,
  starting_balance_cents bigint not null default 0 check (starting_balance_cents >= 0),
  final_balance_cents bigint,
  created_at timestamptz not null default now(),
  unique (session_id, participant_id)
);
create index session_participants_participant_idx on public.session_participants (participant_id);

create table public.game_rounds (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.game_sessions(id) on delete cascade,
  round_number integer not null check (round_number > 0),
  dealer_participant_id uuid not null references public.session_participants(id) on delete restrict,
  status public.round_status not null default 'active',
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  created_by uuid references public.room_participants(id) on delete set null,
  unique (session_id, round_number),
  unique (id, session_id)
);
create unique index game_rounds_one_active on public.game_rounds (session_id) where status = 'active';
create index game_rounds_session_idx on public.game_rounds (session_id, round_number);

create table public.game_transactions (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.game_sessions(id) on delete cascade,
  round_id uuid not null,
  kind public.transaction_kind not null default 'transfer',
  from_participant_id uuid not null references public.session_participants(id) on delete restrict,
  to_participant_id uuid not null references public.session_participants(id) on delete restrict,
  amount_cents bigint not null check (amount_cents > 0 and amount_cents <= 1000000000),
  note text check (char_length(note) <= 200),
  created_by uuid references public.room_participants(id) on delete set null,
  idempotency_key uuid not null unique,
  reversal_of uuid unique references public.game_transactions(id),
  reversed_at timestamptz,
  reversed_by uuid references public.game_transactions(id),
  created_at timestamptz not null default now(),
  from_round_guard uuid,
  constraint game_transactions_distinct_parties check (from_participant_id <> to_participant_id),
  constraint game_transactions_round_fk foreign key (round_id, session_id)
    references public.game_rounds(id, session_id) on delete restrict,
  check ((kind = 'reversal' and reversal_of is not null) or (kind <> 'reversal' and reversal_of is null))
);
create index game_transactions_session_idx on public.game_transactions (session_id, created_at);
create index game_transactions_round_idx on public.game_transactions (round_id);
create index game_transactions_from_idx on public.game_transactions (from_participant_id);
create index game_transactions_to_idx on public.game_transactions (to_participant_id);

create table public.settlements (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null unique references public.game_sessions(id) on delete cascade,
  status public.settlement_status not null default 'open',
  total_cents bigint not null default 0 check (total_cents >= 0),
  transfer_count integer not null default 0 check (transfer_count >= 0),
  individual_debts jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  settled_at timestamptz
);

create table public.settlement_transfers (
  id uuid primary key default gen_random_uuid(),
  settlement_id uuid not null references public.settlements(id) on delete cascade,
  from_participant_id uuid not null references public.session_participants(id) on delete restrict,
  to_participant_id uuid not null references public.session_participants(id) on delete restrict,
  amount_cents bigint not null check (amount_cents > 0),
  status public.transfer_status not null default 'pending',
  paid_at timestamptz,
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  check (from_participant_id <> to_participant_id)
);
create index settlement_transfers_settlement_idx on public.settlement_transfers (settlement_id);
create index settlement_transfers_from_idx on public.settlement_transfers (from_participant_id);
create index settlement_transfers_to_idx on public.settlement_transfers (to_participant_id);

-- ---------------------------------------------------------------------------
-- Views
-- ---------------------------------------------------------------------------
create view public.v_session_balances
with (security_invoker = true) as
select
  sp.session_id,
  sp.id as session_participant_id,
  sp.participant_id as room_participant_id,
  coalesce(sum(
    case
      when t.to_participant_id = sp.id then t.amount_cents
      when t.from_participant_id = sp.id then -t.amount_cents
      else 0
    end
  ), 0)::bigint as balance_cents
from public.session_participants sp
left join public.game_transactions t
  on t.session_id = sp.session_id
  and (t.from_participant_id = sp.id or t.to_participant_id = sp.id)
group by sp.session_id, sp.id, sp.participant_id;

create view public.v_session_standings
with (security_invoker = true) as
select
  sp.session_id,
  sp.id as session_participant_id,
  sp.participant_id,
  rp.room_id,
  rp.user_id,
  rp.is_guest,
  rp.display_name,
  rp.avatar_url,
  sp.starting_balance_cents,
  case
    when gs.status = 'completed' then coalesce(sp.final_balance_cents, b.balance_cents)
    else b.balance_cents
  end as balance_cents,
  gs.status as session_status,
  gs.started_at,
  gs.ended_at
from public.session_participants sp
join public.game_sessions gs on gs.id = sp.session_id
join public.room_participants rp on rp.id = sp.participant_id
left join public.v_session_balances b
  on b.session_id = sp.session_id and b.session_participant_id = sp.id;

-- Lifetime stats (aggregate only; exposed through server code / leaderboard RPC).
create view public.v_profile_stats as
select
  p.id as user_id,
  p.display_name,
  p.avatar_url,
  count(r.session_id)::bigint as sessions_played,
  coalesce(sum(case when r.final_balance_cents > 0 then r.final_balance_cents else 0 end), 0)::bigint as total_winnings_cents,
  coalesce(sum(case when r.final_balance_cents < 0 then -r.final_balance_cents else 0 end), 0)::bigint as total_losses_cents,
  coalesce(sum(r.final_balance_cents), 0)::bigint as net_cents,
  coalesce(count(*) filter (where r.final_balance_cents > 0), 0)::bigint as wins,
  coalesce(count(*) filter (where r.final_balance_cents < 0), 0)::bigint as losses
from public.profiles p
left join (
  select sp.final_balance_cents, sp.session_id, rp.user_id
  from public.session_participants sp
  join public.game_sessions gs on gs.id = sp.session_id
  join public.room_participants rp on rp.id = sp.participant_id
  where gs.status = 'completed'
    and sp.final_balance_cents is not null
    and rp.is_guest = false
    and rp.user_id is not null
) r on r.user_id = p.id
group by p.id, p.display_name, p.avatar_url;

-- ---------------------------------------------------------------------------
-- Utility functions
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_touch_updated_at
before update on public.profiles
for each row execute function public.touch_updated_at();

-- Create a profile for every permanent (non-anonymous) auth user.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  base text;
  candidate text;
  suffix integer := 0;
begin
  if new.is_anonymous or new.email is null then
    return new;
  end if;

  base := nullif(btrim(coalesce(new.raw_user_meta_data->>'display_name', '')), '');
  if base is null or char_length(base) < 2 then
    base := 'Player';
  end if;
  base := left(base, 20);
  candidate := base;

  while exists (select 1 from public.profiles p where lower(p.display_name) = lower(candidate)) loop
    suffix := suffix + 1;
    candidate := left(base, 18) || ' #' || suffix::text;
  end loop;

  insert into public.profiles (id, display_name)
  values (new.id, candidate)
  on conflict (id) do nothing;

  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

create or replace function public.is_room_member(p_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.room_participants rp
    where rp.room_id = p_room_id
      and rp.user_id = auth.uid()
      and rp.removed_at is null
  );
$$;

create or replace function public.is_session_member(p_session_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.game_sessions gs
    join public.room_participants rp on rp.room_id = gs.room_id
    where gs.id = p_session_id
      and rp.user_id = auth.uid()
      and rp.removed_at is null
  );
$$;

create or replace function public.is_session_operator(p_session_id uuid)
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
    join public.room_participants rp on rp.room_id = gs.room_id
    where gs.id = p_session_id
      and rp.user_id = auth.uid()
      and rp.removed_at is null
      and (r.owner_id = auth.uid() or exists (
        select 1
        from public.game_rounds gr
        join public.session_participants seat on seat.id = gr.dealer_participant_id
        where gr.session_id = gs.id
          and gr.status = 'active'
          and seat.participant_id = rp.id
      ))
  );
$$;

-- ---------------------------------------------------------------------------
-- RLs
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.friendships enable row level security;
alter table public.friendship_requests enable row level security;
alter table public.rooms enable row level security;
alter table public.room_secrets enable row level security;
alter table public.room_participants enable row level security;
alter table public.game_sessions enable row level security;
alter table public.session_participants enable row level security;
alter table public.game_rounds enable row level security;
alter table public.game_transactions enable row level security;
alter table public.settlements enable row level security;
alter table public.settlement_transfers enable row level security;

create policy "profiles are readable" on public.profiles
  for select to authenticated using (true);
-- Profiles are created only by the auth trigger (or the service role). Allowing
-- client inserts would let anonymous sessions grant themselves a lifetime identity.
create policy "profiles update self" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy "friendships readable by owner" on public.friendships
  for select to authenticated using (user_id = auth.uid());

create policy "friend requests readable by parties" on public.friendship_requests
  for select to authenticated using (requester_id = auth.uid() or addressee_id = auth.uid());

create policy "rooms readable by members or public" on public.rooms
  for select to authenticated using (
    owner_id = auth.uid()
    or public.is_room_member(id)
    or (visibility = 'public' and status = 'open')
  );

create policy "participants readable by room members" on public.room_participants
  for select to authenticated using (
    user_id = auth.uid() or public.is_room_member(room_id)
  );

create policy "sessions readable by room members" on public.game_sessions
  for select to authenticated using (public.is_room_member(room_id));

create policy "session participants readable by room members" on public.session_participants
  for select to authenticated using (public.is_session_member(session_id));

create policy "rounds readable by room members" on public.game_rounds
  for select to authenticated using (public.is_session_member(session_id));

create policy "transactions readable by room members" on public.game_transactions
  for select to authenticated using (public.is_session_member(session_id));

create policy "settlements readable by room members" on public.settlements
  for select to authenticated using (public.is_session_member(session_id));

create policy "settlement transfers readable by room members" on public.settlement_transfers
  for select to authenticated using (
    exists (
      select 1 from public.settlements s
      where s.id = settlement_id and public.is_session_member(s.session_id)
    )
  );

-- No INSERT/UPDATE/DELETE policies: all writes go through validated RPCs.

-- ---------------------------------------------------------------------------
-- Guest / membership RPCs
-- ---------------------------------------------------------------------------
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
    on conflict do nothing;
  end if;

  return v_participant;
end;
$$;

revoke all on function public.join_room_as_user(uuid, uuid, boolean, text, text) from public, anon, authenticated;
grant execute on function public.join_room_as_user(uuid, uuid, boolean, text, text) to service_role;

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
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile public.profiles;
  v_room public.rooms;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  select * into v_profile from public.profiles where id = auth.uid();
  if not found then raise exception 'Only registered players can create rooms'; end if;

  if char_length(btrim(p_name)) < 2 then raise exception 'Room name is too short'; end if;
  if p_starting_balance_cents < 0 then raise exception 'Starting balance cannot be negative'; end if;
  if p_max_players is not null and (p_max_players < 2 or p_max_players > 20) then
    raise exception 'Player limit must be between 2 and 20';
  end if;

  insert into public.rooms (
    code, name, game_type, currency_symbol, starting_balance_cents,
    max_players, visibility, owner_id
  ) values (
    p_code, btrim(p_name), 'blackjack', p_currency_symbol,
    p_starting_balance_cents, p_max_players, p_visibility, auth.uid()
  ) returning * into v_room;

  insert into public.room_participants (room_id, user_id, is_guest, display_name, avatar_url, role)
  values (v_room.id, auth.uid(), false, v_profile.display_name, v_profile.avatar_url, 'owner');

  if p_password_hash is not null then
    insert into public.room_secrets (room_id, password_hash) values (v_room.id, p_password_hash);
  end if;

  return v_room;
end;
$$;

grant execute on function public.create_room(text, text, text, bigint, integer, public.room_visibility, text) to authenticated;

create or replace function public.remove_participant(p_participant_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_participant public.room_participants;
  v_room public.rooms;
begin
  select * into v_participant from public.room_participants where id = p_participant_id for update;
  if not found then raise exception 'Player not found'; end if;
  select * into v_room from public.rooms where id = v_participant.room_id;

  if v_room.owner_id <> auth.uid() then raise exception 'Only the room owner can remove players'; end if;
  if v_participant.user_id = auth.uid() then raise exception 'The owner cannot be removed'; end if;
  if exists (select 1 from public.game_sessions where room_id = v_room.id and status = 'active') then
    raise exception 'Finish or cancel the active session before removing players';
  end if;

  update public.room_participants set removed_at = now() where id = p_participant_id;
end;
$$;

grant execute on function public.remove_participant(uuid) to authenticated;

create or replace function public.close_room(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_room public.rooms;
begin
  select * into v_room from public.rooms where id = p_room_id for update;
  if not found then raise exception 'Room not found'; end if;
  if v_room.owner_id <> auth.uid() then raise exception 'Only the owner can close this room'; end if;
  if exists (select 1 from public.game_sessions where room_id = p_room_id and status = 'active') then
    raise exception 'Finish or cancel the active session first';
  end if;
  update public.rooms set status = 'closed', closed_at = now() where id = p_room_id;
end;
$$;

grant execute on function public.close_room(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Session / round RPCs
-- ---------------------------------------------------------------------------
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

  insert into public.game_rounds (session_id, round_number, dealer_participant_id, created_by)
  select v_session.id, 1, v_dealer.id, rp.id
  from public.room_participants rp
  where rp.room_id = p_room_id and rp.user_id = auth.uid();

  return v_session.id;
end;
$$;

grant execute on function public.start_session(uuid, uuid) to authenticated;

create or replace function public.assign_dealer(p_session_id uuid, p_dealer_participant_id uuid)
returns public.game_rounds
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session public.game_sessions;
  v_dealer public.session_participants;
  v_round public.game_rounds;
  v_number integer;
  v_actor public.room_participants;
begin
  select * into v_session from public.game_sessions where id = p_session_id for update;
  if not found then raise exception 'Session not found'; end if;
  if v_session.status <> 'active' then raise exception 'Session is not active'; end if;
  if not public.is_session_operator(p_session_id) then raise exception 'Only the dealer or room owner can change dealers'; end if;

  select * into v_dealer from public.session_participants
  where session_id = p_session_id and id = p_dealer_participant_id;
  if not found then raise exception 'Dealer must be a session participant'; end if;

  update public.game_rounds set status = 'closed', ended_at = now()
  where session_id = p_session_id and status = 'active';

  select coalesce(max(round_number), 0) + 1 into v_number
  from public.game_rounds where session_id = p_session_id;

  select * into v_actor from public.room_participants
  where room_id = v_session.room_id and user_id = auth.uid() and removed_at is null;

  insert into public.game_rounds (session_id, round_number, dealer_participant_id, created_by)
  values (p_session_id, v_number, p_dealer_participant_id, v_actor.id)
  returning * into v_round;

  return v_round;
end;
$$;

grant execute on function public.assign_dealer(uuid, uuid) to authenticated;

create or replace function public.end_dealer_round(p_session_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_session public.game_sessions;
begin
  select * into v_session from public.game_sessions where id = p_session_id for update;
  if not found then raise exception 'Session not found'; end if;
  if v_session.status <> 'active' then raise exception 'Session is not active'; end if;
  if not public.is_session_operator(p_session_id) then raise exception 'Only the dealer or room owner can end a round'; end if;
  update public.game_rounds set status = 'closed', ended_at = now()
  where session_id = p_session_id and status = 'active';
end;
$$;

grant execute on function public.end_dealer_round(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Transaction RPCs
-- ---------------------------------------------------------------------------
create or replace function public.validate_game_transaction()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.game_sessions
    where id = new.session_id and status = 'active'
  ) then
    raise exception 'Completed or cancelled sessions cannot be modified';
  end if;
  if not exists (
    select 1 from public.session_participants
    where session_id = new.session_id and id = new.from_participant_id
  ) or not exists (
    select 1 from public.session_participants
    where session_id = new.session_id and id = new.to_participant_id
  ) then
    raise exception 'Both players must be participants of this session';
  end if;
  return new;
end;
$$;

create trigger game_transactions_validate
before insert on public.game_transactions
for each row execute function public.validate_game_transaction();

create or replace function public.record_transaction(
  p_session_id uuid,
  p_from_participant_id uuid,
  p_to_participant_id uuid,
  p_amount_cents bigint,
  p_note text default null,
  p_idempotency_key uuid default gen_random_uuid(),
  p_kind public.transaction_kind default 'transfer'
)
returns public.game_transactions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session public.game_sessions;
  v_round public.game_rounds;
  v_tx public.game_transactions;
  v_actor public.room_participants;
  v_existing public.game_transactions;
begin
  select * into v_session from public.game_sessions where id = p_session_id for update;
  if not found then raise exception 'Session not found'; end if;
  if v_session.status <> 'active' then raise exception 'Session is not active'; end if;
  if not public.is_session_operator(p_session_id) then raise exception 'Only the dealer or room owner can record transactions'; end if;
  if p_kind not in ('transfer', 'adjustment') then raise exception 'Invalid transaction type'; end if;
  if p_amount_cents is null or p_amount_cents <= 0 then raise exception 'Amount must be greater than zero'; end if;
  if p_amount_cents > 1000000000 then raise exception 'Amount is too large'; end if;
  if p_from_participant_id = p_to_participant_id then raise exception 'A player cannot pay themselves'; end if;
  if p_from_participant_id is null or p_to_participant_id is null then raise exception 'Both players are required'; end if;

  select * into v_existing from public.game_transactions where idempotency_key = p_idempotency_key;
  if found then
    if v_existing.session_id <> p_session_id
      or v_existing.from_participant_id <> p_from_participant_id
      or v_existing.to_participant_id <> p_to_participant_id
      or v_existing.amount_cents <> p_amount_cents then
      raise exception 'Idempotency key was already used for a different transaction';
    end if;
    return v_existing;
  end if;

  select * into v_round from public.game_rounds
  where session_id = p_session_id and status = 'active' for update;
  if not found then raise exception 'Assign a dealer and start a round first'; end if;

  select * into v_actor from public.room_participants
  where room_id = v_session.room_id and user_id = auth.uid() and removed_at is null;

  insert into public.game_transactions (
    session_id, round_id, kind, from_participant_id, to_participant_id,
    amount_cents, note, created_by, idempotency_key
  ) values (
    p_session_id, v_round.id, p_kind, p_from_participant_id, p_to_participant_id,
    p_amount_cents, nullif(btrim(coalesce(p_note, '')), ''), v_actor.id, p_idempotency_key
  ) returning * into v_tx;

  return v_tx;
end;
$$;

grant execute on function public.record_transaction(uuid, uuid, uuid, bigint, text, uuid, public.transaction_kind) to authenticated;

create or replace function public.reverse_transaction(
  p_transaction_id uuid,
  p_reason text default null,
  p_idempotency_key uuid default gen_random_uuid()
)
returns public.game_transactions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_original public.game_transactions;
  v_session public.game_sessions;
  v_tx public.game_transactions;
  v_actor public.room_participants;
begin
  select * into v_original from public.game_transactions where id = p_transaction_id for update;
  if not found then raise exception 'Transaction not found'; end if;
  if v_original.reversed_at is not null then raise exception 'This transaction was already reversed'; end if;
  if v_original.kind = 'reversal' then raise exception 'A reversal cannot be reversed'; end if;

  select * into v_session from public.game_sessions where id = v_original.session_id for update;
  if v_session.status <> 'active' then raise exception 'Session is not active'; end if;
  if not public.is_session_operator(v_session.id) then
    raise exception 'Only the dealer or room owner can reverse transactions';
  end if;

  select * into v_actor from public.room_participants
  where room_id = v_session.room_id and user_id = auth.uid() and removed_at is null;

  insert into public.game_transactions (
    session_id, round_id, kind, from_participant_id, to_participant_id,
    amount_cents, note, created_by, idempotency_key, reversal_of
  ) values (
    v_original.session_id, v_original.round_id, 'reversal',
    v_original.to_participant_id, v_original.from_participant_id,
    v_original.amount_cents,
    left('Reversal: ' || coalesce(nullif(btrim(coalesce(p_reason, '')), ''), 'correction'), 200),
    v_actor.id, p_idempotency_key, v_original.id
  ) returning * into v_tx;

  update public.game_transactions
  set reversed_at = now(), reversed_by = v_tx.id
  where id = v_original.id;

  return v_tx;
end;
$$;

grant execute on function public.reverse_transaction(uuid, text, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Session completion + settlement
-- ---------------------------------------------------------------------------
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
  v_session public.game_sessions;
  v_room public.rooms;
  v_settlement_id uuid;
  v_balance_count integer;
  v_bad integer;
  v_total bigint;
  v_transfer_count integer;
  v_actor public.room_participants;
begin
  select * into v_session from public.game_sessions where id = p_session_id for update;
  if not found then raise exception 'Session not found'; end if;
  if v_session.status <> 'active' then raise exception 'Session is not active'; end if;

  select * into v_room from public.rooms where id = v_session.room_id;
  if v_room.owner_id <> auth.uid() then raise exception 'Only the room owner can finish a session'; end if;

  -- Snapshot balances and verify that every session sums to zero.
  update public.session_participants sp
  set final_balance_cents = b.balance_cents
  from public.v_session_balances b
  where sp.session_id = p_session_id
    and b.session_id = sp.session_id
    and b.session_participant_id = sp.id;

  select count(*), coalesce(sum(coalesce(final_balance_cents, 0)), 0)
  into v_balance_count, v_total
  from public.session_participants where session_id = p_session_id;

  if v_balance_count = 0 then raise exception 'Session has no participants'; end if;
  if v_total <> 0 then raise exception 'Session balances do not sum to zero'; end if;

  if p_optimized_transfers is null or jsonb_typeof(p_optimized_transfers) <> 'array' then
    raise exception 'Optimized transfers must be an array';
  end if;
  if p_individual_debts is null or jsonb_typeof(p_individual_debts) <> 'array' then
    raise exception 'Individual debts must be an array';
  end if;

  -- Validate optimized transfers: parties in session, positive integer amounts,
  -- and every participant's net flow exactly cancels their balance.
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

  -- Validate individual debt snapshot as a decomposition of the same balances.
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

  select * into v_actor from public.room_participants
  where room_id = v_session.room_id and user_id = auth.uid() and removed_at is null;

  update public.game_rounds set status = 'closed', ended_at = now()
  where session_id = p_session_id and status = 'active';

  update public.game_sessions
  set status = 'completed', ended_at = now(), completed_by = v_actor.id
  where id = p_session_id;

  return v_settlement_id;
end;
$$;

grant execute on function public.complete_session(uuid, jsonb, jsonb) to authenticated;

create or replace function public.cancel_session(p_session_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_session public.game_sessions;
declare v_room public.rooms;
begin
  select * into v_session from public.game_sessions where id = p_session_id for update;
  if not found then raise exception 'Session not found'; end if;
  select * into v_room from public.rooms where id = v_session.room_id;
  if v_room.owner_id <> auth.uid() then raise exception 'Only the room owner can cancel a session'; end if;
  if v_session.status <> 'active' then raise exception 'Only an active session can be cancelled'; end if;
  update public.game_rounds set status = 'closed', ended_at = now()
  where session_id = p_session_id and status = 'active';
  update public.game_sessions set status = 'cancelled', ended_at = now() where id = p_session_id;
end;
$$;

grant execute on function public.cancel_session(uuid) to authenticated;

create or replace function public.mark_transfer_paid(p_transfer_id uuid)
returns public.settlement_transfers
language plpgsql
security definer
set search_path = public
as $$
declare
  v_transfer public.settlement_transfers;
begin
  select st.* into v_transfer
  from public.settlement_transfers st
  join public.session_participants sp on sp.id = st.from_participant_id
  join public.room_participants rp on rp.id = sp.participant_id
  where st.id = p_transfer_id and rp.user_id = auth.uid() and st.status = 'pending'
  for update of st;

  if not found then
    raise exception 'Transfer not found, not yours, or already marked paid';
  end if;

  update public.settlement_transfers
  set status = 'paid', paid_at = now()
  where id = p_transfer_id
  returning * into v_transfer;

  return v_transfer;
end;
$$;

grant execute on function public.mark_transfer_paid(uuid) to authenticated;

create or replace function public.confirm_transfer(p_transfer_id uuid)
returns public.settlement_transfers
language plpgsql
security definer
set search_path = public
as $$
declare
  v_transfer public.settlement_transfers;
  v_settlement public.settlements;
begin
  select st.* into v_transfer
  from public.settlement_transfers st
  join public.session_participants sp on sp.id = st.to_participant_id
  join public.room_participants rp on rp.id = sp.participant_id
  where st.id = p_transfer_id and rp.user_id = auth.uid() and st.status = 'paid'
  for update of st;

  if not found then
    raise exception 'Transfer not found, not yours, or not marked paid yet';
  end if;

  update public.settlement_transfers
  set status = 'confirmed', confirmed_at = now()
  where id = p_transfer_id
  returning * into v_transfer;

  select * into v_settlement from public.settlements where id = v_transfer.settlement_id;

  if not exists (
    select 1 from public.settlement_transfers
    where settlement_id = v_settlement.id and status <> 'confirmed'
  ) then
    update public.settlements
    set status = 'settled', settled_at = now()
    where id = v_settlement.id;
  end if;

  return v_transfer;
end;
$$;

grant execute on function public.confirm_transfer(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Friends RPCs
-- ---------------------------------------------------------------------------
create or replace function public.send_friend_request(p_addressee_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_request public.friendship_requests;
  v_incoming public.friendship_requests;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  if p_addressee_id = auth.uid() then raise exception 'You cannot add yourself'; end if;
  if not exists (select 1 from public.profiles where id = p_addressee_id) then raise exception 'Player not found'; end if;
  if exists (
    select 1 from public.friendships where user_id = auth.uid() and friend_id = p_addressee_id
  ) then raise exception 'You are already friends'; end if;

  select * into v_incoming from public.friendship_requests
  where requester_id = p_addressee_id and addressee_id = auth.uid() and status = 'pending'
  limit 1;

  if found then
    update public.friendship_requests set status = 'accepted', responded_at = now()
    where id = v_incoming.id;
    insert into public.friendships (user_id, friend_id) values (auth.uid(), p_addressee_id), (p_addressee_id, auth.uid())
    on conflict do nothing;
    return v_incoming.id;
  end if;

  insert into public.friendship_requests (requester_id, addressee_id)
  values (auth.uid(), p_addressee_id)
  returning * into v_request;

  return v_request.id;
end;
$$;

grant execute on function public.send_friend_request(uuid) to authenticated;

create or replace function public.respond_friend_request(p_request_id uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_request public.friendship_requests;
begin
  select * into v_request from public.friendship_requests
  where id = p_request_id and addressee_id = auth.uid() and status = 'pending'
  for update;
  if not found then raise exception 'Friend request not found'; end if;

  if p_accept then
    update public.friendship_requests set status = 'accepted', responded_at = now() where id = p_request_id;
    insert into public.friendships (user_id, friend_id)
    values (v_request.requester_id, v_request.addressee_id), (v_request.addressee_id, v_request.requester_id)
    on conflict do nothing;
  else
    update public.friendship_requests set status = 'rejected', responded_at = now() where id = p_request_id;
  end if;
end;
$$;

grant execute on function public.respond_friend_request(uuid, boolean) to authenticated;

create or replace function public.cancel_friend_request(p_request_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.friendship_requests
  set status = 'cancelled', responded_at = now()
  where id = p_request_id and requester_id = auth.uid() and status = 'pending';
$$;

grant execute on function public.cancel_friend_request(uuid) to authenticated;

create or replace function public.remove_friend(p_friend_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_friend_id = auth.uid() then raise exception 'Invalid friend'; end if;
  delete from public.friendships
  where (user_id = auth.uid() and friend_id = p_friend_id)
     or (user_id = p_friend_id and friend_id = auth.uid());
end;
$$;

grant execute on function public.remove_friend(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Leaderboard RPC
-- ---------------------------------------------------------------------------
create or replace function public.get_leaderboard(p_scope text default 'global')
returns table (
  user_id uuid,
  display_name text,
  avatar_url text,
  sessions_played bigint,
  total_winnings_cents bigint,
  total_losses_cents bigint,
  net_cents bigint,
  wins bigint,
  win_rate numeric,
  rank_position bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles where id = auth.uid()) then
    raise exception 'A registered profile is required';
  end if;
  if p_scope not in ('global', 'friends') then
    raise exception 'Invalid leaderboard scope';
  end if;

  return query
  with stats as (
    select * from public.v_profile_stats
    where p_scope = 'global'
      or user_id = auth.uid()
      or exists (
        select 1 from public.friendships f
        where f.user_id = auth.uid() and f.friend_id = v_profile_stats.user_id
      )
  )
  select
    s.user_id,
    s.display_name,
    s.avatar_url,
    s.sessions_played,
    s.total_winnings_cents,
    s.total_losses_cents,
    s.net_cents,
    s.wins,
    case when s.sessions_played > 0 then round(s.wins::numeric / s.sessions_played, 3) else 0 end,
    row_number() over (order by s.net_cents desc, s.total_winnings_cents desc, lower(s.display_name) asc)
  from stats s
  order by rank_position;
end;
$$;

grant execute on function public.get_leaderboard(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Realtime publication
-- ---------------------------------------------------------------------------
alter publication supabase_realtime add table public.rooms;
alter publication supabase_realtime add table public.room_participants;
alter publication supabase_realtime add table public.game_sessions;
alter publication supabase_realtime add table public.session_participants;
alter publication supabase_realtime add table public.game_rounds;
alter publication supabase_realtime add table public.game_transactions;
alter publication supabase_realtime add table public.settlements;
alter publication supabase_realtime add table public.settlement_transfers;

-- ---------------------------------------------------------------------------
-- Storage
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "avatar images are public" on storage.objects
  for select using (bucket_id = 'avatars');
create policy "users upload own avatar" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text
  );
create policy "users update own avatar" on storage.objects
  for update to authenticated using (
    bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text
  );
create policy "users delete own avatar" on storage.objects
  for delete to authenticated using (
    bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text
  );

notify pgrst, 'reload schema';
