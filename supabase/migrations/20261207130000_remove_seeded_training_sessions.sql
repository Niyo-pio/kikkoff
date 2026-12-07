-- The first migration seeded eight weeks of "First team training" placeholder sessions
-- so the app had something to show. Real sessions are now created by admins and always
-- belong to a club, so drop the placeholders (the only sessions without a club).
-- Bookings on them are removed by the bookings.slot_id ON DELETE CASCADE.

delete from public.training_slots
where club_id is null;
