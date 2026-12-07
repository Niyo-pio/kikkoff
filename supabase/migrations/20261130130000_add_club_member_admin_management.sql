-- Admins need to see who has signed up and promote existing accounts. Both actions touch
-- auth.users, which only the service role can read or write, so they go through
-- security-definer functions that verify the caller's admin claim first.

create or replace function public.list_club_accounts()
returns table (
  id uuid,
  email text,
  display_name text,
  role text,
  created_at timestamptz,
  last_sign_in_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_club_admin() then
    raise exception 'admin_required' using errcode = '42501';
  end if;

  return query
  select
    users.id,
    coalesce(users.email, '')::text,
    coalesce(
      nullif(users.raw_user_meta_data ->> 'full_name', ''),
      nullif(users.raw_user_meta_data ->> 'name', ''),
      nullif(users.email, ''),
      'Club member'
    )::text,
    coalesce(users.raw_app_meta_data ->> 'role', 'member')::text,
    users.created_at,
    users.last_sign_in_at
  from auth.users as users
  order by
    (coalesce(users.raw_app_meta_data ->> 'role', '') = 'admin') desc,
    users.created_at;
end;
$$;

revoke all on function public.list_club_accounts() from public;
grant execute on function public.list_club_accounts() to authenticated;

create or replace function public.set_club_member_admin(target_id uuid, make_admin boolean)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  caller uuid := auth.uid();
begin
  if caller is null or not public.is_club_admin() then
    raise exception 'admin_required' using errcode = '42501';
  end if;

  -- Keep every admin from locking themselves out; another admin can change their role.
  if target_id = caller then
    raise exception 'cannot_change_own_role' using errcode = '22023';
  end if;

  update auth.users
  set raw_app_meta_data = case
    when make_admin then coalesce(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role', 'admin')
    else coalesce(raw_app_meta_data, '{}'::jsonb) - 'role'
  end
  where id = target_id;

  return found;
end;
$$;

revoke all on function public.set_club_member_admin(uuid, boolean) from public;
grant execute on function public.set_club_member_admin(uuid, boolean) to authenticated;
