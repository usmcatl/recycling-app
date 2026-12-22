-- Recycle Connect — launch collection days (run after 0002_full_service.sql).
--
-- The days the program coordinator set in December 2026, replacing the placeholder days from
-- 0001_init.sql. West Ajijic is added, and four communities are saved for later: they stay
-- listed, with collection switched off. Pickups already booked keep their date, and
-- coordinators can change any of this later from the app. Keep in step with ROUTE_SCHEDULE
-- and NOT_SERVED_YET in src/lib/constants.ts.

insert into public.route_schedule (community, weekday, active) values ('West Ajijic', 6, true)
on conflict (community) do update set weekday = excluded.weekday, active = excluded.active;

update public.route_schedule s
   set weekday = v.weekday, active = true
  from (values
    ('Chapala', 1),
    ('Riberas del Pilar', 2),
    ('San Antonio Tlayacapan', 3),
    ('Chula Vista', 3),
    ('La Floresta', 4),
    ('Ajijic', 5)
  ) as v (community, weekday)
 where s.community = v.community;

update public.route_schedule
   set active = false
 where community in ('El Chante', 'Jocotepec', 'San Juan Cosalá', 'Vista del Lago');
