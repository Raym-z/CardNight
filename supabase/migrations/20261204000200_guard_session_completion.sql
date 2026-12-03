-- Finishing a session must not silently discard a round that already has
-- money on the table. The owner can still cancel the session, or ask the
-- dealer to finalize/override the active round first.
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
        and e.status <> 'voided'
        and (e.bet_cents is not null or e.result_type is not null)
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
