-- Sessions no longer have a name in the app; a session is its club, place and time.
alter table public.training_slots
  alter column session_name set default 'Training';

-- True when a slot starts later than now.
create or replace function public.slot_is_upcoming(p_slot public.training_slots)
returns boolean
language sql
stable
set search_path = public, pg_temp
as $$
  select p_slot.training_date > current_date
    or (p_slot.training_date = current_date and p_slot.starts_at > localtime);
$$;

-- Members cancel their own upcoming bookings; admins can cancel anyone's.
create or replace function public.cancel_booking(p_booking_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  caller uuid := auth.uid();
  admin boolean := public.is_club_admin();
  target public.bookings%rowtype;
  slot public.training_slots%rowtype;
begin
  if caller is null then
    raise exception 'sign_in_required' using errcode = '28000';
  end if;

  select * into target from public.bookings where id = p_booking_id for update;
  if not found or (target.member_id <> caller and not admin) then
    raise exception 'booking_not_found' using errcode = 'P0001';
  end if;

  select * into slot from public.training_slots where id = target.slot_id;
  if not admin and not public.slot_is_upcoming(slot) then
    raise exception 'slot_has_passed' using errcode = 'P0001';
  end if;

  delete from public.bookings where id = p_booking_id;
  return true;
end;
$$;

-- Move a booking to another upcoming session with space. Same rules as booking:
-- the new session must not have started, must have room, and the member must not
-- already be booked into it.
create or replace function public.change_booking(p_booking_id uuid, p_new_slot_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  caller uuid := auth.uid();
  admin boolean := public.is_club_admin();
  target public.bookings%rowtype;
  old_slot public.training_slots%rowtype;
  new_slot public.training_slots%rowtype;
  taken integer;
begin
  if caller is null then
    raise exception 'sign_in_required' using errcode = '28000';
  end if;

  select * into target from public.bookings where id = p_booking_id for update;
  if not found or (target.member_id <> caller and not admin) then
    raise exception 'booking_not_found' using errcode = 'P0001';
  end if;

  if target.slot_id = p_new_slot_id then
    return true;
  end if;

  select * into old_slot from public.training_slots where id = target.slot_id;
  if not admin and not public.slot_is_upcoming(old_slot) then
    raise exception 'slot_has_passed' using errcode = 'P0001';
  end if;

  select * into new_slot from public.training_slots where id = p_new_slot_id for update;
  if not found then
    raise exception 'slot_not_found' using errcode = 'P0001';
  end if;
  if not public.slot_is_upcoming(new_slot) then
    raise exception 'slot_has_passed' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.bookings
    where slot_id = p_new_slot_id and member_id = target.member_id and status = 'confirmed'
  ) then
    raise exception 'booking_exists' using errcode = 'P0001';
  end if;

  select count(*)::integer into taken
    from public.bookings
    where slot_id = p_new_slot_id and status = 'confirmed';
  if taken >= new_slot.capacity then
    raise exception 'slot_full' using errcode = 'P0001';
  end if;

  update public.bookings set slot_id = p_new_slot_id where id = p_booking_id;
  return true;
end;
$$;

-- Admin view of every upcoming booking with the member's name and email.
create or replace function public.list_upcoming_bookings()
returns table (
  booking_id uuid,
  member_id uuid,
  member_name text,
  member_email text,
  slot_id uuid,
  training_date date,
  starts_at time,
  duration_minutes integer,
  location text,
  club_name text,
  playground_name text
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
      booking.id,
      booking.member_id,
      coalesce(member.raw_user_meta_data ->> 'full_name', member.raw_user_meta_data ->> 'name', member.email)::text,
      member.email::text,
      slot.id,
      slot.training_date,
      slot.starts_at,
      slot.duration_minutes,
      slot.location,
      club.name,
      playground.name
    from public.bookings as booking
    join public.training_slots as slot on slot.id = booking.slot_id
    join auth.users as member on member.id = booking.member_id
    left join public.clubs as club on club.id = slot.club_id
    left join public.playgrounds as playground on playground.id = slot.playground_id
    where booking.status = 'confirmed' and public.slot_is_upcoming(slot)
    order by slot.training_date, slot.starts_at, 3;
end;
$$;

-- Admins remove a member's account. Their bookings, club memberships and messages
-- go with it (ON DELETE CASCADE). Admins must be demoted first, and nobody can
-- remove themselves.
create or replace function public.remove_club_member(target_id uuid)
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

  if target_id = caller then
    raise exception 'cannot_remove_self' using errcode = '22023';
  end if;

  if exists (
    select 1 from auth.users
    where id = target_id and coalesce(raw_app_meta_data ->> 'role', '') = 'admin'
  ) then
    raise exception 'cannot_remove_admin' using errcode = '22023';
  end if;

  delete from auth.users where id = target_id;
  return found;
end;
$$;

revoke all on function public.slot_is_upcoming(public.training_slots) from public, anon;
revoke all on function public.cancel_booking(uuid) from public, anon;
revoke all on function public.change_booking(uuid, uuid) from public, anon;
revoke all on function public.list_upcoming_bookings() from public, anon;
revoke all on function public.remove_club_member(uuid) from public, anon;
grant execute on function public.slot_is_upcoming(public.training_slots) to authenticated;
grant execute on function public.cancel_booking(uuid) to authenticated;
grant execute on function public.change_booking(uuid, uuid) to authenticated;
grant execute on function public.list_upcoming_bookings() to authenticated;
grant execute on function public.remove_club_member(uuid) to authenticated;
