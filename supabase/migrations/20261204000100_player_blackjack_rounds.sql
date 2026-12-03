-- Player-driven blackjack rounds.
--
-- The ledger remains the single source of financial truth. Players submit bets
-- and results against their own round entry; the active dealer verifies or
-- corrects those entries. Advancing to the next round is the only operation
-- that writes game_transactions, and it does so atomically.

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.round_entry_status as enum (
  'awaiting_bet',
  'bet_placed',
  'submitted',
  'verified',
  'corrected',
  'voided'
);

create type public.round_result_type as enum (
  'win',
  'lose',
  'draw',
  'blackjack',
  'manual'
);

-- ---------------------------------------------------------------------------
-- Round configuration + audit columns
-- ---------------------------------------------------------------------------
alter table public.game_rounds
  add column min_bet_cents bigint not null default 500
    check (min_bet_cents > 0),
  add column max_bet_cents bigint not null default 10000
    check (max_bet_cents >= min_bet_cents and max_bet_cents <= 1000000000),
  add column betting_locked_at timestamptz,
  add column finalized_at timestamptz,
  add column finalized_by uuid references public.room_participants(id) on delete set null,
  add column finalization_key uuid,
  add column next_round_id uuid references public.game_rounds(id) on delete set null;

create unique index game_rounds_finalization_key
  on public.game_rounds (finalization_key)
  where finalization_key is not null;

-- Needed for the composite FKs below.
create unique index if not exists session_participants_id_session_key
  on public.session_participants (id, session_id);

-- ---------------------------------------------------------------------------
-- Per-player round entries
-- ---------------------------------------------------------------------------
create table public.round_player_entries (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null,
  session_id uuid not null,
  participant_id uuid not null,
  bet_cents bigint
    check (bet_cents is null or (bet_cents > 0 and bet_cents <= 1000000000)),
  result_type public.round_result_type,
  manual_net_cents bigint
    check (manual_net_cents is null or abs(manual_net_cents) <= 1000000000),
  net_cents bigint
    check (net_cents is null or abs(net_cents) <= 1000000000),
  status public.round_entry_status not null default 'awaiting_bet',
  revision integer not null default 0 check (revision >= 0),
  bet_submitted_at timestamptz,
  result_submitted_at timestamptz,
  verified_at timestamptz,
  verified_by uuid references public.room_participants(id) on delete set null,
  voided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (round_id, participant_id),
  constraint round_player_entries_round_fk
    foreign key (round_id, session_id)
    references public.game_rounds(id, session_id) on delete cascade,
  constraint round_player_entries_seat_fk
    foreign key (participant_id, session_id)
    references public.session_participants(id, session_id) on delete restrict,
  constraint round_player_entries_manual_check
    check (result_type = 'manual' or manual_net_cents is null)
);

create index round_player_entries_session_idx
  on public.round_player_entries (session_id, round_id);
create index round_player_entries_participant_idx
  on public.round_player_entries (participant_id);

create trigger round_player_entries_touch_updated_at
before update on public.round_player_entries
for each row execute function public.touch_updated_at();

create table public.round_entry_corrections (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.round_player_entries(id) on delete cascade,
  round_id uuid not null references public.game_rounds(id) on delete cascade,
  session_id uuid not null references public.game_sessions(id) on delete cascade,
  corrected_by uuid references public.room_participants(id) on delete set null,
  previous_status public.round_entry_status,
  previous_result_type public.round_result_type,
  previous_manual_net_cents bigint,
  previous_net_cents bigint,
  new_result_type public.round_result_type not null,
  new_manual_net_cents bigint,
  new_net_cents bigint not null,
  reason text not null default 'Dealer correction'
    check (char_length(reason) <= 200),
  created_at timestamptz not null default now()
);

create index round_entry_corrections_entry_idx
  on public.round_entry_corrections (entry_id, created_at desc);
create index round_entry_corrections_session_idx
  on public.round_entry_corrections (session_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Auto-create entries whenever an active round is opened, and whenever a
-- player joins an active session. The dealer never gets a player entry.
-- ---------------------------------------------------------------------------
create or replace function public.create_round_player_entries()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'active' then
    insert into public.round_player_entries (round_id, session_id, participant_id)
    select new.id, new.session_id, sp.id
    from public.session_participants sp
    where sp.session_id = new.session_id
      and sp.id <> new.dealer_participant_id
    on conflict (round_id, participant_id) do nothing;
  end if;
  return new;
end;
$$;

create trigger game_rounds_create_player_entries
after insert on public.game_rounds
for each row execute function public.create_round_player_entries();

create or replace function public.create_round_entry_for_seat()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.round_player_entries (round_id, session_id, participant_id)
  select gr.id, new.session_id, new.id
  from public.game_rounds gr
  where gr.session_id = new.session_id
    and gr.status = 'active'
    and gr.dealer_participant_id <> new.id
  on conflict (round_id, participant_id) do nothing;
  return new;
end;
$$;

create trigger session_participants_create_round_entry
after insert on public.session_participants
for each row execute function public.create_round_entry_for_seat();

-- Backfill entries for any session that was already active before this
-- migration, so the dealer review screen is immediately usable.
insert into public.round_player_entries (round_id, session_id, participant_id)
select gr.id, gr.session_id, sp.id
from public.game_rounds gr
join public.session_participants sp on sp.session_id = gr.session_id
where gr.status = 'active'
  and sp.id <> gr.dealer_participant_id
on conflict (round_id, participant_id) do nothing;

-- ---------------------------------------------------------------------------
-- Pure result arithmetic (mirrored in src/lib/finance/blackjack.ts)
-- ---------------------------------------------------------------------------
create or replace function public.round_result_net_cents(
  p_result_type public.round_result_type,
  p_bet_cents bigint,
  p_manual_net_cents bigint default null,
  p_max_bet_cents bigint default null
)
returns bigint
language plpgsql
immutable
as $$
declare
  v_max_manual bigint;
begin
  if p_bet_cents is null or p_bet_cents <= 0 then
    raise exception 'A positive bet is required';
  end if;
  if p_result_type is null then
    raise exception 'Choose a result';
  end if;

  case p_result_type
    when 'win' then
      return p_bet_cents;
    when 'lose' then
      return -p_bet_cents;
    when 'draw' then
      return 0;
    when 'blackjack' then
      -- 1.5x net profit, rounded half-up to the nearest cent.
      return (p_bet_cents * 3 + 1) / 2;
    when 'manual' then
      if p_manual_net_cents is null then
        raise exception 'Enter a manual amount';
      end if;
      v_max_manual := least(
        1000000000::bigint,
        greatest(coalesce(p_max_bet_cents, p_bet_cents), p_bet_cents) * 20
      );
      if abs(p_manual_net_cents) > v_max_manual then
        raise exception 'Manual amount is outside the allowed range';
      end if;
      return p_manual_net_cents;
  end case;

  raise exception 'Unknown result type';
end;
$$;

-- ---------------------------------------------------------------------------
-- Authorization helper
-- ---------------------------------------------------------------------------
create or replace function public.is_round_dealer(p_round_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.game_rounds gr
    join public.session_participants sp on sp.id = gr.dealer_participant_id
    join public.room_participants rp on rp.id = sp.participant_id
    where gr.id = p_round_id
      and rp.user_id = auth.uid()
      and rp.removed_at is null
  );
$$;

-- ---------------------------------------------------------------------------
-- RLS + Realtime
-- ---------------------------------------------------------------------------
alter table public.round_player_entries enable row level security;
alter table public.round_entry_corrections enable row level security;

create policy "round entries readable by session members" on public.round_player_entries
  for select to authenticated using (public.is_session_member(session_id));

create policy "round corrections readable by session members" on public.round_entry_corrections
  for select to authenticated using (public.is_session_member(session_id));

grant select on public.round_player_entries to authenticated;
grant select on public.round_entry_corrections to authenticated;
grant all on public.round_player_entries to service_role;
grant all on public.round_entry_corrections to service_role;

alter publication supabase_realtime add table public.round_player_entries;
alter publication supabase_realtime add table public.round_entry_corrections;

-- ---------------------------------------------------------------------------
-- Bet limits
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
    where round_id = p_round_id and bet_cents is not null
  ) then
    raise exception 'Bet limits are locked once betting starts';
  end if;

  update public.game_rounds
  set min_bet_cents = p_min_bet_cents,
      max_bet_cents = p_max_bet_cents,
      betting_locked_at = coalesce(betting_locked_at, now())
  where id = p_round_id
  returning * into v_round;

  return v_round;
end;
$$;

grant execute on function public.set_round_bet_limits(uuid, bigint, bigint) to authenticated;

-- ---------------------------------------------------------------------------
-- Player bet submission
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
      revision = revision + 1,
      updated_at = now()
  where id = p_entry_id
  returning * into v_entry;

  return v_entry;
end;
$$;

grant execute on function public.submit_round_bet(uuid, bigint, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Player result submission
-- ---------------------------------------------------------------------------
create or replace function public.submit_round_result(
  p_entry_id uuid,
  p_result_type public.round_result_type,
  p_manual_net_cents bigint default null,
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
  v_net bigint;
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

  if p_expected_revision is not null
     and v_entry.revision = p_expected_revision + 1
     and v_entry.result_type = p_result_type
     and v_entry.manual_net_cents is not distinct from
         (case when p_result_type = 'manual' then p_manual_net_cents else null end)
     and v_entry.status in ('submitted', 'verified', 'corrected') then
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
    raise exception 'You can only submit your own result';
  end if;
  if v_entry.participant_id = v_round.dealer_participant_id then
    raise exception 'The dealer cannot submit a player result';
  end if;
  if v_entry.status not in ('bet_placed', 'submitted') then
    raise exception 'This result was already verified by the dealer';
  end if;
  if p_expected_revision is not null and v_entry.revision <> p_expected_revision then
    raise exception 'This result was updated elsewhere. Refresh and try again';
  end if;
  if v_entry.bet_cents is null then
    raise exception 'Confirm your bet before submitting a result';
  end if;

  v_net := public.round_result_net_cents(
    p_result_type,
    v_entry.bet_cents,
    case when p_result_type = 'manual' then p_manual_net_cents else null end,
    v_round.max_bet_cents
  );

  update public.round_player_entries
  set result_type = p_result_type,
      manual_net_cents = case when p_result_type = 'manual' then p_manual_net_cents else null end,
      net_cents = v_net,
      status = 'submitted',
      result_submitted_at = now(),
      verified_at = null,
      verified_by = null,
      revision = revision + 1,
      updated_at = now()
  where id = p_entry_id
  returning * into v_entry;

  return v_entry;
end;
$$;

grant execute on function public.submit_round_result(uuid, public.round_result_type, bigint, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Dealer verification + corrections
-- ---------------------------------------------------------------------------
create or replace function public.verify_round_entry(
  p_entry_id uuid,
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
  v_actor public.room_participants;
begin
  select * into v_entry from public.round_player_entries where id = p_entry_id for update;
  if not found then raise exception 'Round entry not found'; end if;
  select * into v_round from public.game_rounds where id = v_entry.round_id for update;
  if v_round.status <> 'active' or v_round.finalized_at is not null then
    raise exception 'This round is already closed';
  end if;
  if not public.is_round_dealer(v_round.id) then
    raise exception 'Only the active dealer can verify results';
  end if;
  if v_entry.status in ('verified', 'corrected') then
    return v_entry;
  end if;
  if p_expected_revision is not null and v_entry.revision <> p_expected_revision then
    raise exception 'This result was updated elsewhere. Refresh and try again';
  end if;
  if v_entry.status <> 'submitted' or v_entry.result_type is null then
    raise exception 'There is no submitted result to verify';
  end if;

  select * into v_actor from public.room_participants
  where room_id = (select room_id from public.game_sessions where id = v_entry.session_id)
    and user_id = auth.uid()
    and removed_at is null;

  update public.round_player_entries
  set status = 'verified',
      verified_at = now(),
      verified_by = v_actor.id,
      revision = revision + 1,
      updated_at = now()
  where id = p_entry_id
  returning * into v_entry;

  return v_entry;
end;
$$;

grant execute on function public.verify_round_entry(uuid, integer) to authenticated;

create or replace function public.verify_all_round_results(p_round_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_round public.game_rounds;
  v_actor public.room_participants;
  v_count integer;
begin
  select * into v_round from public.game_rounds where id = p_round_id for update;
  if not found then raise exception 'Round not found'; end if;
  if v_round.status <> 'active' or v_round.finalized_at is not null then
    raise exception 'This round is already closed';
  end if;
  if not public.is_round_dealer(p_round_id) then
    raise exception 'Only the active dealer can verify results';
  end if;

  select * into v_actor from public.room_participants
  where room_id = (select room_id from public.game_sessions where id = v_round.session_id)
    and user_id = auth.uid()
    and removed_at is null;

  update public.round_player_entries
  set status = 'verified',
      verified_at = now(),
      verified_by = v_actor.id,
      revision = revision + 1,
      updated_at = now()
  where round_id = p_round_id
    and status = 'submitted';

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

grant execute on function public.verify_all_round_results(uuid) to authenticated;

create or replace function public.correct_round_entry(
  p_entry_id uuid,
  p_result_type public.round_result_type,
  p_manual_net_cents bigint default null,
  p_reason text default null,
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
  v_actor public.room_participants;
  v_net bigint;
begin
  select * into v_entry from public.round_player_entries where id = p_entry_id for update;
  if not found then raise exception 'Round entry not found'; end if;
  select * into v_round from public.game_rounds where id = v_entry.round_id for update;
  select * into v_session from public.game_sessions where id = v_entry.session_id;
  if v_session.status <> 'active' then raise exception 'Session is not active'; end if;
  if v_round.status <> 'active' or v_round.finalized_at is not null then
    raise exception 'This round is already closed';
  end if;
  if not public.is_round_dealer(p_round_id => v_round.id) then
    raise exception 'Only the active dealer can correct results';
  end if;
  if v_entry.status not in ('submitted', 'verified', 'corrected') then
    raise exception 'There is no submitted result to correct';
  end if;
  if p_expected_revision is not null and v_entry.revision <> p_expected_revision then
    raise exception 'This result was updated elsewhere. Refresh and try again';
  end if;
  if v_entry.result_type = p_result_type
     and v_entry.manual_net_cents is not distinct from
         (case when p_result_type = 'manual' then p_manual_net_cents else null end) then
    raise exception 'This result is already recorded; verify it instead';
  end if;

  v_net := public.round_result_net_cents(
    p_result_type,
    v_entry.bet_cents,
    case when p_result_type = 'manual' then p_manual_net_cents else null end,
    v_round.max_bet_cents
  );

  select * into v_actor from public.room_participants
  where room_id = v_session.room_id and user_id = auth.uid() and removed_at is null;

  insert into public.round_entry_corrections (
    entry_id, round_id, session_id, corrected_by,
    previous_status, previous_result_type, previous_manual_net_cents, previous_net_cents,
    new_result_type, new_manual_net_cents, new_net_cents, reason
  ) values (
    v_entry.id, v_entry.round_id, v_entry.session_id, v_actor.id,
    v_entry.status, v_entry.result_type, v_entry.manual_net_cents, v_entry.net_cents,
    p_result_type,
    case when p_result_type = 'manual' then p_manual_net_cents else null end,
    v_net,
    left(coalesce(nullif(btrim(coalesce(p_reason, '')), ''), 'Dealer correction'), 200)
  );

  update public.round_player_entries
  set result_type = p_result_type,
      manual_net_cents = case when p_result_type = 'manual' then p_manual_net_cents else null end,
      net_cents = v_net,
      status = 'corrected',
      verified_at = now(),
      verified_by = v_actor.id,
      revision = revision + 1,
      updated_at = now()
  where id = p_entry_id
  returning * into v_entry;

  return v_entry;
end;
$$;

grant execute on function public.correct_round_entry(uuid, public.round_result_type, bigint, text, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Dealer changes (owner only, and only while the round has no submissions)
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
        and (bet_cents is not null or result_type is not null)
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
declare
  v_session public.game_sessions;
  v_active public.game_rounds;
begin
  select * into v_session from public.game_sessions where id = p_session_id for update;
  if not found then raise exception 'Session not found'; end if;
  if v_session.status <> 'active' then raise exception 'Session is not active'; end if;
  if not public.is_session_operator(p_session_id) then
    raise exception 'Only the dealer or room owner can end a round';
  end if;

  select * into v_active from public.game_rounds
  where session_id = p_session_id and status = 'active'
  for update;
  if not found then return; end if;

  if exists (
    select 1 from public.round_player_entries
    where round_id = v_active.id
      and (bet_cents is not null or result_type is not null)
  ) then
    raise exception 'Use Next Round to settle this round; it already has bets or results';
  end if;

  update public.game_rounds set status = 'closed', ended_at = now()
  where id = v_active.id;
end;
$$;

grant execute on function public.end_dealer_round(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Atomic finalization: write the net ledger entries and open the next round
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

  return v_next.id;
end;
$$;

grant execute on function public.finalize_blackjack_round(uuid, uuid, boolean) to authenticated;

notify pgrst, 'reload schema';
