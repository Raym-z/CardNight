-- New rooms default to Indonesian rupiah. Existing rooms keep their saved
-- currency so historical leaderboard totals remain unambiguous.
alter table public.rooms
  alter column currency_symbol set default 'IDR';

notify pgrst, 'reload schema';
