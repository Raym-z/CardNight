-- Settlement tracking is plan-only. CardNight no longer records whether a
-- real-world payment was sent or confirmed.
drop function if exists public.mark_transfer_paid(uuid);
drop function if exists public.confirm_transfer(uuid);

alter table public.settlement_transfers
  drop column if exists status,
  drop column if exists paid_at,
  drop column if exists confirmed_at;

alter table public.settlements
  drop column if exists status,
  drop column if exists settled_at;

drop type if exists public.transfer_status;
drop type if exists public.settlement_status;

notify pgrst, 'reload schema';
