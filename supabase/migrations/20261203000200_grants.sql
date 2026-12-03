-- Explicit API privileges.
--
-- Supabase Cloud does not always auto-expose new public tables to the Data API
-- roles (the local stack does). Row Level Security still constrains every
-- client read; these grants only make the Data API / Realtime paths reachable.
grant usage on schema public to anon, authenticated, service_role;

grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;

-- Realtime postgres_changes and the few user-scoped read actions need SELECT.
-- Write access stays behind SECURITY DEFINER RPCs.
grant select on all tables in schema public to authenticated;

-- Password hashes must never be exposed to browser roles, even though RLS has
-- no SELECT policy for this table.
revoke all on public.room_secrets from anon, authenticated;

grant execute on all functions in schema public to authenticated, service_role;

alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant select on tables to authenticated;

notify pgrst, 'reload schema';
