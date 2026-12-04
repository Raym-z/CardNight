-- Add the In-Between game type as its own migration so the new enum value is
-- committed before it is referenced by the next migration.
alter type public.game_type add value if not exists 'in_between';
