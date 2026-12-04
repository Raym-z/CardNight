-- Carried-forward bets are defaults for the next round, not money committed to
-- the current round. They should not trap the owner in an endless round loop
-- when the table wants to finish for the night. Submitted results and explicit
-- bets still block completion.
create or replace function public.guard_session_completion()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'completed' and old.status is distinct from 'completed' then
    if exists (
      select 1
      from public.game_rounds gr
      join public.round_player_entries e on e.round_id = gr.id
      where gr.session_id = new.id
        and gr.finalized_at is null
        and gr.id = (
          select latest.id
          from public.game_rounds latest
          where latest.session_id = new.id
          order by latest.round_number desc
          limit 1
        )
        and e.status <> 'voided'
        and (
          e.result_type is not null
          or (e.bet_cents is not null and not e.bet_carried_forward)
        )
    ) then
      raise exception 'Finalize the current round before finishing the session';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists game_sessions_guard_completion on public.game_sessions;
create trigger game_sessions_guard_completion
before update on public.game_sessions
for each row execute function public.guard_session_completion();

notify pgrst, 'reload schema';
