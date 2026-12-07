-- Supabase grants EXECUTE on new public functions to the anon role directly, so the
-- earlier "revoke all ... from public" statements did not stop signed-out visitors
-- from calling them (the training schedule was readable with only the publishable key).
-- Only get_public_testimonials, shown on the sign-in page, should stay open to anon.

revoke execute on function public.get_available_training_slots() from anon;
revoke execute on function public.book_training_slot(uuid) from anon;
revoke execute on function public.is_club_admin() from anon;
revoke execute on function public.club_admin_exists() from anon;
revoke execute on function public.claim_club_admin() from anon;
revoke execute on function public.list_club_accounts() from anon;
revoke execute on function public.set_club_member_admin(uuid, boolean) from anon;

-- Functions added by later migrations start closed to signed-out visitors; grant
-- anon explicitly when a function really is public.
alter default privileges in schema public revoke execute on functions from anon;
