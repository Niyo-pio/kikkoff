-- Admin access follows the trusted app_metadata.role = "admin" claim, which regular
-- members cannot set. The functions below give the very first signed-in member a way
-- to claim that role while the club has no admin yet. Once an admin exists, the claim
-- function refuses, so later members still need an existing admin to promote them.

create or replace function public.club_admin_exists()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from auth.users
    where coalesce(raw_app_meta_data ->> 'role', '') = 'admin'
  );
$$;

revoke all on function public.club_admin_exists() from public;
grant execute on function public.club_admin_exists() to authenticated;

create or replace function public.claim_club_admin()
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  claimer uuid := auth.uid();
begin
  if claimer is null then
    return false;
  end if;

  -- Serialise concurrent claims so two members cannot both become the first admin.
  perform pg_advisory_xact_lock(hashtext('kickoffs.club_admin_claim'));

  if exists (
    select 1
    from auth.users
    where coalesce(raw_app_meta_data ->> 'role', '') = 'admin'
  ) then
    return false;
  end if;

  update auth.users
  set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb)
    || jsonb_build_object('role', 'admin')
  where id = claimer;

  return found;
end;
$$;

revoke all on function public.claim_club_admin() from public;
grant execute on function public.claim_club_admin() to authenticated;
