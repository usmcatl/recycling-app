-- Recycle Connect — full-service additions (run after 0001_init.sql).
--
--   notifications        an inbox per person: "a driver took your route", "your bags were collected"…
--                        (emailed_at is reserved for sending the same notes by email later)
--   profiles.paused_at   a coordinator can pause an account: no new requests, no new routes
--   route_schedule.active  a coordinator can change a community's collection day, or switch it off
--   update_request       a donor changes a request before the cutoff
--   admin_*              coordinator actions: assign a driver, cancel a pickup, pause or remove a person
--   delete_my_account    anyone can erase their own account and everything tied to it

-- ---------------------------------------------------------------------------
-- Paused accounts
-- ---------------------------------------------------------------------------

alter table public.profiles add column if not exists paused_at timestamptz;

-- Runs on every profile save: the coordinator flag follows the coordinators list, and
-- people cannot pause or un-pause themselves.
create or replace function public.set_coordinator_flag()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  new.is_coordinator := exists (
    select 1 from coordinators c join auth.users u on lower(u.email) = c.email where u.id = new.id
  );
  if auth.uid() = new.id then
    new.paused_at := case when tg_op = 'UPDATE' then old.paused_at else null end;
  end if;
  return new;
end;
$$;

create or replace function public.is_paused()
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce((select paused_at is not null from profiles where id = auth.uid()), false);
$$;

-- ---------------------------------------------------------------------------
-- Collection days
-- ---------------------------------------------------------------------------

alter table public.route_schedule add column if not exists active boolean not null default true;

-- ---------------------------------------------------------------------------
-- Inbox
-- ---------------------------------------------------------------------------

create table if not exists public.notifications (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  kind        text not null,
  request_id  uuid references public.pickup_requests (id) on delete cascade,
  route_id    uuid references public.routes (id) on delete set null,
  data        jsonb not null default '{}', -- what the app needs to word the note: date, community, case, name, note
  created_at  timestamptz not null default now(),
  read_at     timestamptz,
  emailed_at  timestamptz
);

create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);

alter table public.notifications enable row level security;
drop policy if exists "notifications: read own" on public.notifications;
create policy "notifications: read own" on public.notifications for select using (user_id = auth.uid());

-- One note for one person. Nobody is told about something they did themselves.
create or replace function public.notify(p_user uuid, p_kind text, p_request uuid, p_route uuid, p_data jsonb)
returns void
language sql security definer set search_path = public
as $$
  insert into notifications (user_id, kind, request_id, route_id, data)
  select p_user, p_kind, p_request, p_route, coalesce(p_data, '{}')
   where p_user is not null and p_user is distinct from auth.uid();
$$;

-- The same note to every donor with a stop still waiting on a route.
create or replace function public.notify_route_donors(p_route uuid, p_kind text)
returns void
language sql security definer set search_path = public
as $$
  insert into notifications (user_id, kind, request_id, route_id, data)
  select p.donor_id, p_kind, p.id, r.id,
         jsonb_build_object('case', p.case_code, 'date', r.route_date, 'community', r.community,
                            'name', (select full_name from profiles where id = r.driver_id))
    from routes r
    join pickup_requests p on p.route_id = r.id and p.status in ('open', 'claimed', 'en_route')
   where r.id = p_route and p.donor_id is distinct from auth.uid();
$$;

create or replace function public.route_data(r routes)
returns jsonb
language sql stable security definer set search_path = public
as $$
  select jsonb_build_object('date', r.route_date, 'community', r.community,
                            'name', (select full_name from profiles where id = r.driver_id));
$$;

create or replace function public.request_data(p pickup_requests)
returns jsonb
language sql stable security definer set search_path = public
as $$
  select jsonb_build_object('case', p.case_code, 'date', p.route_date, 'community', p.community,
                            'name', (select full_name from profiles where id = p.donor_id));
$$;

create or replace function public.mark_notifications_read()
returns void
language sql security definer set search_path = public
as $$
  update notifications set read_at = now() where user_id = auth.uid() and read_at is null;
$$;

-- ---------------------------------------------------------------------------
-- Donor actions (replacing the 0001 versions: paused accounts, inbox notes)
-- ---------------------------------------------------------------------------

create or replace function public.create_request(
  p_materials text[], p_other_material text, p_bag_count int, p_route_date date, p_mode pickup_mode,
  p_instructions text, p_address text, p_community text, p_lat double precision, p_lng double precision,
  p_estimated_kg numeric
)
returns pickup_requests
language plpgsql security definer set search_path = public
as $$
declare
  sched route_schedule;
  r routes;
  result pickup_requests;
begin
  if is_paused() then raise exception 'This account is paused'; end if;
  select * into sched from route_schedule where community = p_community and active;
  if sched.community is null then raise exception 'No route serves %', p_community; end if;
  if extract(dow from p_route_date) <> sched.weekday then raise exception 'Not a route day for %', p_community; end if;
  if now() >= route_cutoff(p_route_date) then raise exception 'Requests for this day are closed'; end if;

  r := ensure_route(p_community, p_route_date);
  if r.status in ('in_progress', 'completed') then raise exception 'This route has already started'; end if;
  if p_bag_count > bag_limit(p_community, p_route_date) then
    raise exception 'Drivers on this route take up to % bags per pickup', bag_limit(p_community, p_route_date);
  end if;

  insert into pickup_requests (donor_id, driver_id, route_id, route_date, status, pickup_mode, materials,
    other_material, bag_count, instructions, address, community, lat, lng, estimated_kg)
  values (auth.uid(), r.driver_id, r.id, p_route_date,
    case when r.driver_id is null then 'open' else 'claimed' end::request_status,
    p_mode, p_materials, p_other_material, p_bag_count, p_instructions, p_address, p_community, p_lat, p_lng,
    p_estimated_kg)
  returning * into result;
  perform notify(r.driver_id, 'new_stop', result.id, r.id, request_data(result));
  return result;
end;
$$;

-- Donor changes a request before the cutoff: what, how much, how, and which route day.
create or replace function public.update_request(
  p_request uuid, p_materials text[], p_other_material text, p_bag_count int, p_route_date date,
  p_mode pickup_mode, p_instructions text, p_estimated_kg numeric
)
returns pickup_requests
language plpgsql security definer set search_path = public
as $$
declare
  p pickup_requests;
  sched route_schedule;
  r routes;
  old_driver uuid;
begin
  select * into p from pickup_requests where id = p_request and donor_id = auth.uid() for update;
  if p.id is null then raise exception 'Request not found'; end if;
  if p.status not in ('open', 'claimed') or now() >= route_cutoff(p.route_date) then
    raise exception 'This request can no longer be changed';
  end if;
  old_driver := p.driver_id;

  if p_route_date <> p.route_date then
    select * into sched from route_schedule where community = p.community and active;
    if sched.community is null then raise exception 'No route serves %', p.community; end if;
    if extract(dow from p_route_date) <> sched.weekday then raise exception 'Not a route day for %', p.community; end if;
    if now() >= route_cutoff(p_route_date) then raise exception 'Requests for this day are closed'; end if;
    r := ensure_route(p.community, p_route_date);
    if r.status in ('in_progress', 'completed') then raise exception 'This route has already started'; end if;
  else
    select * into r from routes where id = p.route_id;
  end if;
  if p_bag_count > bag_limit(p.community, p_route_date) then
    raise exception 'Drivers on this route take up to % bags per pickup', bag_limit(p.community, p_route_date);
  end if;

  update pickup_requests
     set materials = p_materials, other_material = p_other_material, bag_count = p_bag_count,
         pickup_mode = p_mode, instructions = p_instructions, estimated_kg = p_estimated_kg,
         route_id = r.id, route_date = r.route_date, driver_id = r.driver_id,
         status = case when r.driver_id is null then 'open' else 'claimed' end::request_status,
         updated_at = now()
   where id = p_request
  returning * into p;

  if old_driver is distinct from r.driver_id then
    perform notify(old_driver, 'stop_cancelled', p.id, null, request_data(p));
    perform notify(r.driver_id, 'new_stop', p.id, r.id, request_data(p));
  else
    perform notify(r.driver_id, 'stop_changed', p.id, r.id, request_data(p));
  end if;
  return p;
end;
$$;

create or replace function public.cancel_request(request_id uuid)
returns pickup_requests
language plpgsql security definer set search_path = public
as $$
declare
  result pickup_requests;
begin
  update pickup_requests set status = 'cancelled', updated_at = now()
   where id = request_id and donor_id = auth.uid() and status in ('open', 'claimed', 'en_route')
  returning * into result;
  if result.id is null then raise exception 'Request cannot be cancelled'; end if;
  if now() >= route_cutoff(result.route_date) then
    insert into reliability_events (user_id, kind, request_id) values (auth.uid(), 'late_drop', result.id);
  end if;
  perform notify(result.driver_id, 'stop_cancelled', result.id, result.route_id, request_data(result));
  return result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Driver actions (replacing the 0001 versions: paused accounts, inbox notes)
-- ---------------------------------------------------------------------------

create or replace function public.claim_route(p_route uuid, p_every_week boolean default false)
returns routes
language plpgsql security definer set search_path = public
as $$
declare
  r routes;
  later record;
begin
  if not is_driver() then raise exception 'Only drivers can claim routes'; end if;
  if is_paused() then raise exception 'This account is paused'; end if;
  select * into r from routes where id = p_route for update;
  if r.id is null or r.status <> 'open' then raise exception 'This route is no longer available'; end if;
  if r.route_date < lakeside_today() then raise exception 'This route has passed'; end if;

  if p_every_week then
    insert into route_commitments (community, driver_id) values (r.community, auth.uid())
    on conflict (community) do nothing;
    if not exists (select 1 from route_commitments where community = r.community and driver_id = auth.uid()) then
      raise exception 'Another driver already holds % every week', r.community;
    end if;
  end if;

  update routes set driver_id = auth.uid(), status = 'claimed', recurring = p_every_week where id = p_route
  returning * into r;
  perform sync_stops(r.id);
  perform notify_route_donors(r.id, 'driver_assigned');

  if p_every_week then
    for later in
      update routes set driver_id = auth.uid(), status = 'claimed', recurring = true
       where community = r.community and route_date > r.route_date and status = 'open'
      returning id
    loop
      perform sync_stops(later.id);
      perform notify_route_donors(later.id, 'driver_assigned');
    end loop;
  end if;
  return r;
end;
$$;

create or replace function public.skip_route(p_route uuid)
returns routes
language plpgsql security definer set search_path = public
as $$
declare
  r routes;
begin
  update routes set driver_id = null, status = 'open', recurring = false
   where id = p_route and driver_id = auth.uid() and status = 'claimed'
  returning * into r;
  if r.id is null then raise exception 'Route cannot be skipped'; end if;
  perform sync_stops(r.id);
  perform notify_route_donors(r.id, 'driver_dropped');
  if now() >= route_cutoff(r.route_date) then
    insert into reliability_events (user_id, kind, route_id) values (auth.uid(), 'late_drop', r.id);
  end if;
  return r;
end;
$$;

create or replace function public.start_route(p_route uuid)
returns routes
language plpgsql security definer set search_path = public
as $$
declare
  r routes;
begin
  update routes set status = 'in_progress', started_at = now()
   where id = p_route and driver_id = auth.uid() and status = 'claimed'
     -- coordinators may start early, to try the driver steps while testing
     and (route_date <= lakeside_today() or is_coordinator())
  returning * into r;
  if r.id is null then raise exception 'Route can only be started on its day'; end if;
  perform sync_stops(r.id);
  perform notify_route_donors(r.id, 'route_started');
  return r;
end;
$$;

create or replace function public.collect_stop(request_id uuid, kg numeric default null, photo text default null)
returns pickup_requests
language plpgsql security definer set search_path = public
as $$
declare
  p pickup_requests;
begin
  select * into p from pickup_requests where id = request_id and driver_id = auth.uid() and status = 'en_route' for update;
  if p.id is null then raise exception 'Stop is not active'; end if;
  if p.pickup_mode = 'doorstep' and coalesce(photo, p.photo_url) is null then
    raise exception 'Take a photo of the bags first';
  end if;
  update pickup_requests
     set status = 'picked_up', actual_kg = coalesce(kg, actual_kg), photo_url = coalesce(photo, photo_url),
         picked_up_at = now(), updated_at = now()
   where id = request_id
  returning * into p;
  perform notify(p.donor_id, 'collected', p.id, p.route_id, request_data(p));
  return p;
end;
$$;

create or replace function public.no_show_stop(request_id uuid, note text, photo text default null)
returns pickup_requests
language plpgsql security definer set search_path = public
as $$
declare
  p pickup_requests;
begin
  select * into p from pickup_requests where id = request_id and driver_id = auth.uid() and status = 'en_route' for update;
  if p.id is null then raise exception 'Stop is not active'; end if;
  if coalesce(trim(note), '') = '' then raise exception 'Say what happened'; end if;
  if p.pickup_mode = 'in_person' then
    if p.arrived_at is null or now() < p.arrived_at + no_show_wait() then
      raise exception 'Wait % minutes after arriving first', (extract(epoch from no_show_wait()) / 60)::int;
    end if;
    if p.contacted_at is null then raise exception 'Call or message the donor first'; end if;
  end if;
  update pickup_requests
     set status = 'no_show', status_note = note, photo_url = coalesce(photo, photo_url), updated_at = now()
   where id = request_id
  returning * into p;
  perform notify(p.donor_id, 'not_collected', p.id, p.route_id, request_data(p) || jsonb_build_object('note', note));
  return p;
end;
$$;

-- Feedback that reports a problem also lands in every coordinator's inbox.
create or replace function public.rate_request(p_request uuid, p_answers jsonb, p_comment text)
returns ratings
language plpgsql security definer set search_path = public
as $$
declare
  p pickup_requests;
  other uuid;
  result ratings;
begin
  select * into p from pickup_requests where id = p_request;
  if p.id is null or p.status not in ('picked_up', 'deposited', 'no_show') then
    raise exception 'You can rate once the pickup is done';
  end if;
  if auth.uid() = p.donor_id then other := p.driver_id;
  elsif auth.uid() = p.driver_id then other := p.donor_id;
  else raise exception 'Not your pickup';
  end if;
  if other is null then raise exception 'Nobody to rate'; end if;

  insert into ratings (request_id, rater_id, ratee_id, answers, comment)
  values (p_request, auth.uid(), other, coalesce(p_answers, '{}'), nullif(trim(p_comment), ''))
  on conflict (request_id, rater_id) do update
    set answers = excluded.answers, comment = excluded.comment, created_at = now()
  returning * into result;

  if result.answers ->> 'problem' = 'true' then
    insert into notifications (user_id, kind, request_id, data)
    select c.id, 'problem_feedback', p.id,
           jsonb_build_object('case', p.case_code, 'date', p.route_date, 'community', p.community,
                              'name', (select full_name from profiles where id = auth.uid()))
      from profiles c where c.is_coordinator;
  end if;
  return result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Coordinator actions
-- ---------------------------------------------------------------------------

-- Give a route that hasn't started to a driver, or (p_driver null) put it back up for grabs.
create or replace function public.admin_assign_route(p_route uuid, p_driver uuid)
returns routes
language plpgsql security definer set search_path = public
as $$
declare
  r routes;
  old_driver uuid;
begin
  if not is_coordinator() then raise exception 'Coordinators only'; end if;
  select * into r from routes where id = p_route for update;
  if r.id is null then raise exception 'Route not found'; end if;
  if r.status not in ('open', 'claimed') then raise exception 'This route has already started'; end if;
  if p_driver is not null and not exists (
    select 1 from profiles where id = p_driver and vehicle_plate is not null and paused_at is null
  ) then
    raise exception 'That person is not an active driver';
  end if;
  old_driver := r.driver_id;
  if old_driver is not distinct from p_driver then return r; end if;

  update routes
     set driver_id = p_driver, recurring = false,
         status = case when p_driver is null then 'open' else 'claimed' end::route_status
   where id = p_route
  returning * into r;
  perform sync_stops(r.id);
  perform notify(old_driver, 'route_unassigned', null, r.id, route_data(r));
  perform notify(p_driver, 'route_assigned', null, r.id, route_data(r));
  perform notify_route_donors(r.id, case when p_driver is null then 'driver_dropped' else 'driver_assigned' end);
  return r;
end;
$$;

-- Cancel a pickup that hasn't been collected, with a reason the donor (and driver) will see.
create or replace function public.admin_cancel_request(p_request uuid, p_note text)
returns pickup_requests
language plpgsql security definer set search_path = public
as $$
declare
  p pickup_requests;
begin
  if not is_coordinator() then raise exception 'Coordinators only'; end if;
  if coalesce(trim(p_note), '') = '' then raise exception 'Say what happened'; end if;
  update pickup_requests set status = 'cancelled', status_note = trim(p_note), updated_at = now()
   where id = p_request and status in ('open', 'claimed', 'en_route')
  returning * into p;
  if p.id is null then raise exception 'Request cannot be cancelled'; end if;
  perform notify(p.donor_id, 'cancelled_by_coordinator', p.id, p.route_id, request_data(p) || jsonb_build_object('note', trim(p_note)));
  perform notify(p.driver_id, 'stop_cancelled', p.id, p.route_id, request_data(p));
  return p;
end;
$$;

-- Hand back every route a driver holds that hasn't started, and their weekly commitments.
create or replace function public.release_routes(p_driver uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  r record;
begin
  delete from route_commitments where driver_id = p_driver;
  for r in
    update routes set driver_id = null, status = 'open', recurring = false
     where driver_id = p_driver and status = 'claimed'
    returning id
  loop
    perform sync_stops(r.id);
    perform notify_route_donors(r.id, 'driver_dropped');
  end loop;
end;
$$;

-- Pause: the person can still sign in and finish what is under way, but cannot ask for
-- pickups or take routes. Their routes that haven't started go back up for grabs.
create or replace function public.admin_set_paused(p_user uuid, p_paused boolean)
returns profiles
language plpgsql security definer set search_path = public
as $$
declare
  result profiles;
begin
  if not is_coordinator() then raise exception 'Coordinators only'; end if;
  if exists (select 1 from profiles where id = p_user and is_coordinator) then
    raise exception 'Coordinators cannot be paused or removed';
  end if;
  update profiles set paused_at = case when p_paused then coalesce(paused_at, now()) else null end
   where id = p_user
  returning * into result;
  if result.id is null then raise exception 'Person not found'; end if;
  if p_paused then perform release_routes(p_user); end if;
  perform notify(p_user, case when p_paused then 'account_paused' else 'account_resumed' end, null, null, '{}');
  return result;
end;
$$;

-- Erase a person: their sign-in, profile, requests and feedback. Not while they are driving a route.
create or replace function public.erase_user(p_user uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  p record;
begin
  if exists (select 1 from routes where driver_id = p_user and status = 'in_progress') then
    raise exception 'Finish the route in progress first';
  end if;
  perform release_routes(p_user);
  -- tell the drivers who were going to collect this person's bags
  for p in
    select * from pickup_requests where donor_id = p_user and status in ('claimed', 'en_route') and driver_id is not null
  loop
    insert into notifications (user_id, kind, route_id, data)
    values (p.driver_id, 'stop_cancelled', p.route_id,
            jsonb_build_object('case', p.case_code, 'date', p.route_date, 'community', p.community));
  end loop;
  delete from auth.users where id = p_user;
  delete from profiles where id = p_user; -- already gone where auth.users cascades
end;
$$;

create or replace function public.admin_remove_user(p_user uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not is_coordinator() then raise exception 'Coordinators only'; end if;
  if exists (select 1 from profiles where id = p_user and is_coordinator) then
    raise exception 'Coordinators cannot be paused or removed';
  end if;
  if not exists (select 1 from profiles where id = p_user) then raise exception 'Person not found'; end if;
  perform erase_user(p_user);
end;
$$;

create or replace function public.delete_my_account()
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  perform erase_user(auth.uid());
end;
$$;

-- Change the weekday a community is collected, or switch its collection off.
-- Pickups already booked keep their date.
create or replace function public.admin_set_route_day(p_community text, p_weekday int, p_active boolean)
returns route_schedule
language plpgsql security definer set search_path = public
as $$
declare
  result route_schedule;
begin
  if not is_coordinator() then raise exception 'Coordinators only'; end if;
  update route_schedule set weekday = p_weekday, active = p_active where community = p_community
  returning * into result;
  if result.community is null then raise exception 'No route serves %', p_community; end if;
  return result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants: internal helpers are not callable from the app
-- ---------------------------------------------------------------------------

revoke execute on function public.notify(uuid, text, uuid, uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.notify_route_donors(uuid, text) from public, anon, authenticated;
revoke execute on function public.route_data(routes) from public, anon, authenticated;
revoke execute on function public.request_data(pickup_requests) from public, anon, authenticated;
revoke execute on function public.release_routes(uuid) from public, anon, authenticated;
revoke execute on function public.erase_user(uuid) from public, anon, authenticated;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
