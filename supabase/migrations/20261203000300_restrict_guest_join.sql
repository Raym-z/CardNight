-- The broad "grant execute on all functions" in the previous migration must not
-- re-expose the service-role-only join RPC, which relies on the server action to
-- verify room passwords, capacity, and guest name allocation first.
revoke all on function public.join_room_as_user(uuid, uuid, boolean, text, text)
  from public, anon, authenticated;

grant execute on function public.join_room_as_user(uuid, uuid, boolean, text, text)
  to service_role;

notify pgrst, 'reload schema';
