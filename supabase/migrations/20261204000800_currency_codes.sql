-- Currency is now a fixed code (IDR / USD / SGD / EUR) instead of free text.
update public.rooms
set currency_symbol = case currency_symbol
  when '$' then 'USD'
  when '€' then 'EUR'
  when 'Rp' then 'IDR'
  when 'S$' then 'SGD'
  when 'SGD$' then 'SGD'
  when 'IDR' then 'IDR'
  when 'USD' then 'USD'
  when 'SGD' then 'SGD'
  when 'EUR' then 'EUR'
  else 'USD'
end
where currency_symbol not in ('IDR', 'USD', 'SGD', 'EUR');

alter table public.rooms
  alter column currency_symbol set default 'USD';

alter table public.rooms
  drop constraint if exists rooms_currency_code_check;

alter table public.rooms
  add constraint rooms_currency_code_check
  check (currency_symbol in ('IDR', 'USD', 'SGD', 'EUR'));

notify pgrst, 'reload schema';
