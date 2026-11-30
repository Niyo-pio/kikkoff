create table if not exists public.clubs (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.playgrounds (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  address text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.club_members (
  club_id uuid not null references public.clubs(id) on delete cascade,
  member_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (club_id, member_id)
);

create table if not exists public.member_feedback (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references auth.users(id) on delete cascade,
  type text not null check (type in ('issue', 'testimonial')),
  message text not null check (char_length(btrim(message)) between 5 and 2000),
  contact_email text,
  display_name text,
  rating smallint,
  status text not null default 'new' check (status in ('new', 'reviewed', 'resolved', 'published', 'rejected')),
  created_at timestamptz not null default now(),
  constraint member_feedback_details_check check (
    (type = 'issue' and rating is null and display_name is null)
    or (
      type = 'testimonial'
      and rating is not null
      and rating between 1 and 5
      and display_name is not null
      and char_length(btrim(display_name)) between 1 and 80
    )
  )
);

create index if not exists member_feedback_status_created_idx
  on public.member_feedback (status, created_at desc);

alter table public.training_slots
  add column if not exists club_id uuid references public.clubs(id) on delete set null,
  add column if not exists playground_id uuid references public.playgrounds(id) on delete set null;

alter table public.training_slots
  drop constraint if exists training_slots_training_date_starts_at_session_name_key;

create unique index if not exists training_slots_club_schedule_unique_idx
  on public.training_slots (club_id, training_date, starts_at, session_name);

create index if not exists training_slots_club_date_idx
  on public.training_slots (club_id, training_date, starts_at);

create index if not exists training_slots_playground_date_idx
  on public.training_slots (playground_id, training_date, starts_at);

create or replace function public.is_club_admin()
returns boolean
language sql
stable
set search_path = public, pg_temp
as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false);
$$;

alter table public.clubs enable row level security;
alter table public.playgrounds enable row level security;
alter table public.club_members enable row level security;
alter table public.member_feedback enable row level security;

create policy "Authenticated users can view clubs"
  on public.clubs for select
  to authenticated
  using (true);

create policy "Admins can manage clubs"
  on public.clubs for all
  to authenticated
  using (public.is_club_admin())
  with check (public.is_club_admin());

create policy "Authenticated users can view playgrounds"
  on public.playgrounds for select
  to authenticated
  using (true);

create policy "Admins can manage playgrounds"
  on public.playgrounds for all
  to authenticated
  using (public.is_club_admin())
  with check (public.is_club_admin());

create policy "Members can view their club memberships"
  on public.club_members for select
  to authenticated
  using (member_id = (select auth.uid()) or public.is_club_admin());

create policy "Admins can manage club memberships"
  on public.club_members for all
  to authenticated
  using (public.is_club_admin())
  with check (public.is_club_admin());

create policy "Members can submit and view their own feedback"
  on public.member_feedback for select
  to authenticated
  using (member_id = (select auth.uid()) or public.is_club_admin());

create policy "Members can submit feedback"
  on public.member_feedback for insert
  to authenticated
  with check (
    member_id = (select auth.uid())
    and status = 'new'
  );

create policy "Admins can manage member feedback"
  on public.member_feedback for update
  to authenticated
  using (public.is_club_admin())
  with check (public.is_club_admin());

create policy "Admins can manage training slots"
  on public.training_slots for all
  to authenticated
  using (public.is_club_admin())
  with check (public.is_club_admin());

drop function if exists public.get_available_training_slots();

create function public.get_available_training_slots()
returns table (
  slot_id uuid,
  session_name text,
  training_date date,
  starts_at time,
  duration_minutes integer,
  capacity integer,
  location text,
  spots_left integer,
  club_id uuid,
  club_name text,
  playground_id uuid,
  playground_name text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    slot.id,
    slot.session_name,
    slot.training_date,
    slot.starts_at,
    slot.duration_minutes,
    slot.capacity,
    slot.location,
    (slot.capacity - count(booking.id))::integer as spots_left,
    slot.club_id,
    club.name,
    slot.playground_id,
    playground.name
  from public.training_slots as slot
  left join public.bookings as booking
    on booking.slot_id = slot.id
    and booking.status = 'confirmed'
  left join public.clubs as club on club.id = slot.club_id
  left join public.playgrounds as playground on playground.id = slot.playground_id
  where
    slot.training_date > current_date
    or (slot.training_date = current_date and slot.starts_at > localtime)
  group by slot.id, club.name, playground.name
  having count(booking.id) < slot.capacity
  order by slot.training_date, slot.starts_at;
$$;

revoke all on function public.get_available_training_slots() from public;
grant execute on function public.get_available_training_slots() to authenticated;
grant select on public.clubs, public.playgrounds, public.club_members to authenticated;
grant insert, update, delete on public.clubs, public.playgrounds, public.training_slots to authenticated;
grant select, insert, update on public.member_feedback to authenticated;

create or replace function public.get_public_testimonials()
returns table (
  display_name text,
  message text,
  rating smallint,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select feedback.display_name, feedback.message, feedback.rating, feedback.created_at
  from public.member_feedback as feedback
  where feedback.type = 'testimonial' and feedback.status = 'published'
  order by feedback.created_at desc
  limit 3;
$$;

revoke all on function public.get_public_testimonials() from public;
grant execute on function public.get_public_testimonials() to anon, authenticated;
