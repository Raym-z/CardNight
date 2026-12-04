-- Leaderboard identities include registered players and anonymous guests.
--
-- Guests are keyed by their anonymous Supabase auth user id. Their display
-- name/avatar comes from the most recent completed session, so the same guest
-- identity keeps one combined row while a brand-new guest session remains a
-- separate row.

create or replace view public.v_leaderboard_stats
with (security_invoker = true) as
with guest_identities as (
  select distinct on (rp.user_id)
    rp.user_id,
    rp.display_name,
    rp.avatar_url
  from public.room_participants rp
  join public.session_participants sp on sp.participant_id = rp.id
  join public.game_sessions gs on gs.id = sp.session_id
  where rp.is_guest = true
    and rp.user_id is not null
    and gs.status = 'completed'
    and sp.final_balance_cents is not null
  order by rp.user_id, gs.ended_at desc nulls last, rp.joined_at desc
),
identities as (
  select distinct on (identity.user_id)
    identity.user_id,
    identity.display_name,
    identity.avatar_url,
    identity.is_guest
  from (
    select p.id as user_id, p.display_name, p.avatar_url, false as is_guest, 0 as priority
    from public.profiles p
    union all
    select g.user_id, g.display_name, g.avatar_url, true as is_guest, 1 as priority
    from guest_identities g
  ) identity
  order by identity.user_id, identity.priority
),
completed_results as (
  select
    rp.user_id,
    sp.session_id,
    sp.final_balance_cents
  from public.session_participants sp
  join public.game_sessions gs on gs.id = sp.session_id
  join public.room_participants rp on rp.id = sp.participant_id
  where gs.status = 'completed'
    and sp.final_balance_cents is not null
    and rp.user_id is not null
)
select
  i.user_id,
  i.display_name,
  i.avatar_url,
  i.is_guest,
  count(r.session_id)::bigint as sessions_played,
  coalesce(sum(case when r.final_balance_cents > 0 then r.final_balance_cents else 0 end), 0)::bigint
    as total_winnings_cents,
  coalesce(sum(case when r.final_balance_cents < 0 then -r.final_balance_cents else 0 end), 0)::bigint
    as total_losses_cents,
  coalesce(sum(r.final_balance_cents), 0)::bigint as net_cents,
  coalesce(count(*) filter (where r.final_balance_cents > 0), 0)::bigint as wins,
  coalesce(count(*) filter (where r.final_balance_cents < 0), 0)::bigint as losses
from identities i
left join completed_results r on r.user_id = i.user_id
group by i.user_id, i.display_name, i.avatar_url, i.is_guest;

grant select on public.v_leaderboard_stats to authenticated;
grant select on public.v_leaderboard_stats to service_role;

-- Keep the RPC available to guests too. The app uses the data module, but the
-- RPC should return the same combined standings if called directly.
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
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;
  if p_scope not in ('global', 'friends') then
    raise exception 'Invalid leaderboard scope';
  end if;

  return query
  with stats as (
    select * from public.v_leaderboard_stats
    where p_scope = 'global'
      or v_leaderboard_stats.user_id = auth.uid()
      or exists (
        select 1 from public.friendships f
        where f.user_id = auth.uid() and f.friend_id = v_leaderboard_stats.user_id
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

notify pgrst, 'reload schema';
