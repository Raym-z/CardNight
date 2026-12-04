-- Qualify the leaderboard view column. In a RETURNS TABLE function, `user_id`
-- is also an output variable, so the unqualified reference is ambiguous.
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
