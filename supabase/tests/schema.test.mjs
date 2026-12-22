// Loads every file in supabase/migrations into PGlite (real Postgres in WASM) with
// minimal Supabase stubs, then exercises the route-day / rating rules as real users with RLS on.
import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';

const dir = new URL('../migrations/', import.meta.url);
const sql = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort().map((f) => readFileSync(new URL(f, dir), 'utf8')).join('\n');
const db = new PGlite();

const stubs = `
  create role anon; create role authenticated;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
  create publication supabase_realtime;
`;

let failures = 0;
const ok = (cond, msg) => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`);
  if (!cond) failures++;
};

async function as(uid, query, params = []) {
  await db.exec(`reset role; select set_config('test.uid', '${uid ?? ''}', false); set role authenticated;`);
  try {
    return await db.query(query, params);
  } finally {
    await db.exec('reset role');
  }
}
async function expectError(uid, query, params, pattern, msg) {
  try {
    await as(uid, query, params);
    ok(false, `${msg} (no error)`);
  } catch (e) {
    ok(pattern.test(e.message), `${msg} → "${e.message}"`);
  }
}

await db.exec(stubs);
await db.exec(sql);
await db.exec(`
  grant usage on schema public to authenticated, anon;
  grant select, insert, update, delete on all tables in schema public to authenticated;
  grant usage on all sequences in schema public to authenticated;
`);
console.log('schema loaded');

const A = '00000000-0000-0000-0000-00000000000a'; // donor, doorstep
const B = '00000000-0000-0000-0000-00000000000b'; // donor, in person
const C = '00000000-0000-0000-0000-00000000000c'; // donor, next week
const D = '00000000-0000-0000-0000-00000000000d'; // driver
const E = '00000000-0000-0000-0000-00000000000e'; // other driver
for (const [id, role, name] of [[A, 'donor', 'Ana López'], [B, 'donor', 'Beto Ruiz'], [C, 'donor', 'Carla Díaz'], [D, 'driver', 'Diego Vega'], [E, 'driver', 'Eva Soto']]) {
  await db.query('insert into auth.users (id, email) values ($1, $2)', [id, `${name.split(' ')[0].toLowerCase()}@example.com`]);
  await db.query("insert into profiles (id, role, full_name, community, whatsapp) values ($1, $2, $3, 'Ajijic', '+52 376 000 0000')", [id, role, name]);
}

// the launch schedule from 0003_launch_schedule.sql
const { rows: days } = await db.query('select community, weekday, active from route_schedule');
const dayOf = Object.fromEntries(days.map((r) => [r.community, r.active ? r.weekday : null]));
ok(dayOf.Chapala === 1 && dayOf['Riberas del Pilar'] === 2 && dayOf['San Antonio Tlayacapan'] === 3 && dayOf['Chula Vista'] === 3 && dayOf['La Floresta'] === 4 && dayOf.Ajijic === 5 && dayOf['West Ajijic'] === 6, 'launch collection days are set, with West Ajijic added');
ok(['El Chante', 'Jocotepec', 'San Juan Cosalá', 'Vista del Lago'].every((c) => c in dayOf && dayOf[c] === null), 'communities saved for later are listed but switched off');

// next two Ajijic route days that are still before the cutoff
const ajijicDay = dayOf.Ajijic;
const { rows: [d] } = await db.query(`
  select min(x::date)::text as d1, (min(x::date) + 7)::text as d2 from generate_series(lakeside_today() + 2, lakeside_today() + 9, interval '1 day') x
  where extract(dow from x) = ${ajijicDay}`);
const create = `select * from create_request($1::text[], null, $2, $3::date, $4::pickup_mode, null, 'Calle 1', 'Ajijic', 20.3, -103.26, $5)`;

// --- donors sign up ---
const { rows: [ra] } = await as(A, create, [['paper'], 3, d.d1, 'doorstep', 15]);
const { rows: [rb] } = await as(B, create, [['glass'], 2, d.d1, 'in_person', 10]);
ok(ra.status === 'open' && ra.route_id === rb.route_id, 'two donors share one open route');
await expectError(A, create, [['paper'], 1, d.d1.replace(/\d\d$/, (x) => String(Number(x) + 1).padStart(2, '0')), 'doorstep', 5], /Not a route day/, 'wrong weekday rejected');
await expectError(A, create, [['paper'], 1, new Date().toISOString().slice(0, 10), 'doorstep', 5], /Not a route day|closed/, 'past-cutoff / non-route date rejected');
await expectError(A, create, [['paper'], 4, d.d1, 'doorstep', 20], /up to 3 bags/, 'bag limit: more than the default 3 rejected while the route has no driver');

const { rows: mine } = await as(A, 'select id from pickup_requests');
ok(mine.length === 1 && mine[0].id === ra.id, 'RLS: donor only sees own requests');
await expectError(A, "insert into pickup_requests (donor_id, route_id, route_date, materials, bag_count, address, community, estimated_kg) values ($1, $2, lakeside_today(), '{paper}', 1, 'x', 'Ajijic', 1)", [A, ra.route_id], /permission|policy|row-level/i, 'RLS: no direct inserts');

// --- drivers claim ---
const { rows: board } = await as(D, 'select * from route_board(lakeside_today(), lakeside_today() + 14)');
ok(board.length === 1 && Number(board[0].stop_count) === 2, 'route board shows the route with 2 stops');
await expectError(A, 'select * from claim_route($1, false)', [ra.route_id], /Only drivers/, 'donor cannot claim');
await as(D, 'select * from claim_route($1, true)', [ra.route_id]);
const { rows: [afterClaim] } = await db.query('select status, driver_id from pickup_requests where id = $1', [ra.id]);
ok(afterClaim.status === 'claimed' && afterClaim.driver_id === D, 'claiming a route claims its stops');
await expectError(E, 'select * from claim_route($1, false)', [ra.route_id], /no longer available/, 'second driver cannot take the same route');

const { rows: driverSees } = await as(D, 'select full_name from profiles order by full_name');
ok(driverSees.length === 3, `RLS: driver sees own profile + donors on their route (${driverSees.map((x) => x.full_name).join(', ')})`);

// bag limit follows the driver's own setting, including on next week's route via the weekly commitment
await as(D, 'update profiles set max_bags = 5 where id = $1', [D]);
const { rows: [lim] } = await as(C, "select bag_limit('Ajijic', $1::date) as n", [d.d2]);
ok(lim.n === 5, `bag limit comes from the weekly driver (${lim.n})`);
await expectError(C, create, [['metal'], 6, d.d2, 'doorstep', 30], /up to 5 bags/, 'bag limit: more than the driver’s limit rejected');

// weekly commitment: a new sign-up next week lands on D's route automatically
const { rows: [rc] } = await as(C, create, [['metal'], 5, d.d2, 'doorstep', 25]);
ok(rc.status === 'claimed' && rc.driver_id === D, 'weekly driver gets next week’s route automatically');

// --- route day ---
await expectError(D, 'select * from start_route($1)', [ra.route_id], /on its day/, 'cannot start before the route day');
await db.query('update routes set route_date = lakeside_today() where id = $1', [ra.route_id]);
await db.query('update pickup_requests set route_date = lakeside_today() where route_id = $1', [ra.route_id]);
await as(D, 'insert into driver_locations (driver_id, lat, lng) values ($1, 20.3, -103.26)', [D]);
const { rows: seenBefore } = await as(A, 'select * from driver_locations');
ok(seenBefore.length === 0, 'location: donor cannot see the driver before the route starts');
await as(D, 'select * from start_route($1)', [ra.route_id]);
const { rows: [enr] } = await db.query('select status from pickup_requests where id = $1', [rb.id]);
ok(enr.status === 'en_route', 'starting the route puts stops en route');
const { rows: seenDuring } = await as(A, 'select * from driver_locations');
ok(seenDuring.length === 1, 'location: donor sees the driver while the route is in progress');

await expectError(D, 'select * from collect_stop($1, 12, null)', [ra.id], /photo/, 'doorstep needs a photo');
await as(D, "select * from collect_stop($1, 12, 'req/photo.jpg')", [ra.id]);

await expectError(D, "select * from no_show_stop($1, 'nobody home', null)", [rb.id], /Wait/, 'in-person no-show blocked before waiting');
await as(D, 'select * from mark_arrived($1)', [rb.id]);
await db.query("update pickup_requests set arrived_at = now() - interval '6 minutes' where id = $1", [rb.id]);
await expectError(D, "select * from no_show_stop($1, 'nobody home', null)", [rb.id], /Call or message/, 'in-person no-show blocked before contacting');
await as(D, 'select * from mark_contacted($1)', [rb.id]);
await as(D, "select * from no_show_stop($1, 'nobody home', null)", [rb.id]);

await as(D, 'select * from complete_route($1)', [ra.route_id]);
const { rows: [dep] } = await db.query('select status, actual_kg from pickup_requests where id = $1', [ra.id]);
ok(dep.status === 'deposited' && Number(dep.actual_kg) === 12, 'completing the route delivers collected stops');
const { rows: [locLeft] } = await db.query('select count(*)::int as n from driver_locations where driver_id = $1', [D]);
ok(locLeft.n === 0, 'location: sharing stops when the route is completed');

// --- private feedback & reputation ---
await as(A, `select * from rate_request($1, '{"pickedUp": true, "onTime": true, "problem": false}', 'Great')`, [ra.id]);
await as(D, `select * from rate_request($1, '{"bagsReady": true, "asListed": true, "problem": false}', null)`, [ra.id]);
await as(A, `select * from rate_request($1, '{"pickedUp": true, "onTime": false, "problem": false}', null)`, [ra.id]); // edit own
await expectError(E, `select * from rate_request($1, '{}', null)`, [ra.id], /Not your pickup/, 'outsider cannot give feedback');
await expectError(C, `select * from rate_request($1, '{}', null)`, [rc.id], /once the pickup is done/, 'cannot give feedback before pickup');
const { rows: [mineGiven] } = await as(A, 'select answers from ratings where rater_id = $1', [A]);
ok(mineGiven?.answers.onTime === false, 'feedback updated after edit');
const { rows: aboutMe } = await as(D, 'select * from ratings where ratee_id = $1', [D]);
ok(aboutMe.length === 0, 'feedback is private: the driver cannot read feedback about them');
const { rows: rep } = await as(A, 'select * from reputation($1::uuid[])', [[D, A, B]]);
const byId = Object.fromEntries(rep.map((r) => [r.user_id, r]));
ok(!('rating_avg' in byId[D]), 'reputation has no star average');
ok(Number(byId[A].completed) === 1 && Number(byId[B].no_shows) === 1, 'reputation counts completed and missed');

// --- skips and late drops ---
const { rows: [nextRoute] } = await db.query('select id from routes where id = $1', [rc.route_id]);
await as(D, 'select * from skip_route($1)', [nextRoute.id]);
const { rows: [skipped] } = await db.query('select r.status, p.status as stop_status, p.driver_id from routes r join pickup_requests p on p.route_id = r.id where r.id = $1', [nextRoute.id]);
ok(skipped.status === 'open' && skipped.stop_status === 'open' && skipped.driver_id === null, 'skipping reopens the route and its stops');
const { rows: [ev1] } = await db.query('select count(*)::int as n from reliability_events');
ok(ev1.n === 0, 'skipping before the cutoff is not a late drop');

// late cancel: move C’s route to tomorrow so we’re past the 20:00-the-night-before cutoff only if it's late; force it
await db.query("update pickup_requests set route_date = lakeside_today() where id = $1", [rc.id]);
await as(C, 'select * from cancel_request($1)', [rc.id]);
const { rows: [ev2] } = await db.query("select count(*)::int as n from reliability_events where user_id = $1", [C]);
ok(ev2.n === 1, 'cancelling on the route day records a late drop');

// no daily cap: one driver can take three routes on the same day
const same = [];
for (const community of ['Ajijic', 'La Floresta', 'Test Town']) {
  if (community === 'Test Town') await db.query("insert into route_schedule (community, weekday) values ('Test Town', 2)");
  const { rows: [r] } = await db.query("insert into routes (community, route_date) values ($1, $2) on conflict (community, route_date) do update set status = 'open', driver_id = null returning id", [community, d.d2]);
  same.push(r.id);
}
for (const id of same) await as(E, 'select * from claim_route($1, false)', [id]);
const { rows: [held] } = await db.query('select count(*)::int as n from routes where driver_id = $1 and route_date = $2', [E, d.d2]);
ok(held.n === 3, 'no daily cap: a driver can take 3 routes on one day');

const { rows: gone } = await db.query("select community from route_schedule where community in ('Mezcala', 'Santa Cruz de la Soledad')");
ok(gone.length === 0, 'Mezcala and Santa Cruz de la Soledad are out of the service area');

const { rows: lb } = await as(A, 'select * from leaderboard(null, 10)');
ok(lb.length === 1 && lb[0].display_name === 'Ana L.', `leaderboard shows "${lb[0]?.display_name}"`);

// --- coordinator ---
const K = '00000000-0000-0000-0000-0000000000cc';
await db.query("insert into coordinators (email) values ('kim@example.com')");
await db.query("insert into auth.users (id, email) values ($1, 'Kim@Example.com')", [K]);
await as(K, "insert into profiles (id, role, full_name, community) values ($1, 'driver', 'Kim Coordinator', 'Ajijic')", [K]);
const { rows: [kim] } = await db.query('select is_coordinator from profiles where id = $1', [K]);
ok(kim.is_coordinator === true, 'coordinator flag set from the coordinators list (email case ignored)');
await as(A, 'update profiles set is_coordinator = true where id = $1', [A]);
const { rows: [ana] } = await db.query('select is_coordinator from profiles where id = $1', [A]);
ok(ana.is_coordinator === false, 'nobody can make themselves a coordinator');
const { rows: allReq } = await as(K, 'select id from pickup_requests');
const { rows: [reqCount] } = await db.query('select count(*)::int as n from pickup_requests');
ok(allReq.length === reqCount.n, `coordinator sees every pickup (${allReq.length})`);
const { rows: allFeedback } = await as(K, 'select * from ratings');
ok(allFeedback.length === 2, `coordinator sees all feedback (${allFeedback.length})`);
const { rows: allPeople } = await as(K, 'select id from profiles');
ok(allPeople.length === 6, `coordinator sees every donor and driver (${allPeople.length})`);
const { rows: notCoord } = await as(A, 'select * from coordinators');
ok(notCoord.length === 0, 'the coordinator list is hidden from everyone else');
// coordinators may start a route before its day, to test the driver steps
const { rows: [early] } = await db.query("insert into routes (community, route_date) values ('Chapala', lakeside_today() + 3) returning id");
await as(K, 'select * from claim_route($1, false)', [early.id]);
await as(K, 'select * from start_route($1)', [early.id]);
const { rows: [earlyNow] } = await db.query('select status from routes where id = $1', [early.id]);
ok(earlyNow.status === 'in_progress', 'coordinator can start a route early for testing');
await expectError(E, 'select * from start_route($1)', [same[0]], /on its day/, 'other drivers still wait for the route day');

// --- inbox ---
const kinds = async (uid) => (await as(uid, 'select kind from notifications order by id')).rows.map((x) => x.kind);
const aKinds = await kinds(A);
ok(['driver_assigned', 'route_started', 'collected'].every((k) => aKinds.includes(k)), `donor inbox follows the pickup (${aKinds.join(', ')})`);
ok((await kinds(B)).includes('not_collected'), 'donor is told when bags could not be collected');
ok((await kinds(D)).includes('new_stop'), 'driver is told about a new stop on a route they hold');
ok((await kinds(C)).includes('driver_dropped'), 'donor is told when the driver hands the route back');
const { rows: othersNotes } = await as(A, 'select * from notifications where user_id <> $1', [A]);
ok(othersNotes.length === 0, 'RLS: people only read their own inbox');
await as(A, 'select mark_notifications_read()');
const { rows: [unread] } = await db.query('select count(*)::int as n from notifications where user_id = $1 and read_at is null', [A]);
ok(unread.n === 0, 'inbox can be marked read');
await as(B, `select * from rate_request($1, '{"pickedUp": false, "onTime": false, "problem": true}', 'Nobody came')`, [rb.id]);
ok((await kinds(K)).includes('problem_feedback'), 'feedback reporting a problem reaches the coordinator');

// --- editing a request ---
await db.query("update profiles set vehicle_plate = 'JAL-1' where id in ($1, $2)", [D, E]);
const { rows: [re] } = await as(A, create, [['paper'], 3, d.d2, 'doorstep', 15]);
ok(re.status === 'claimed' && re.driver_id === E, 'new request joins the route E holds');
const edit = `select * from update_request($1, $2::text[], null, $3, $4::date, $5::pickup_mode, $6, $7)`;
const { rows: [ed] } = await as(A, edit, [re.id, ['glass', 'metal'], 2, d.d2, 'in_person', 'Ring the bell', 10]);
ok(ed.bag_count === 2 && ed.pickup_mode === 'in_person' && ed.materials.length === 2 && ed.instructions === 'Ring the bell', 'donor edits a request before the cutoff');
ok((await kinds(E)).includes('stop_changed'), 'the driver is told the stop changed');
await expectError(A, edit, [re.id, ['glass'], 4, d.d2, 'doorstep', null, 20], /up to 3 bags/, 'edit respects the bag limit');
await expectError(B, edit, [re.id, ['glass'], 1, d.d2, 'doorstep', null, 5], /not found/i, 'nobody else can edit the request');
const { rows: [d3] } = await db.query("select ($1::date + 7)::text as d", [d.d2]);
const { rows: [moved] } = await as(A, edit, [re.id, ['glass'], 2, d3.d, 'doorstep', null, 10]);
ok(moved.route_date.toISOString?.().slice(0, 10) === d3.d || String(moved.route_date).includes(d3.d.slice(5)), 'edit can move the request to another route day');
ok(moved.driver_id === D && moved.status === 'claimed', 'moved request lands on the weekly driver’s route');
ok((await kinds(E)).includes('stop_cancelled'), 'the old driver is told the stop left their route');
await expectError(A, edit, [ra.id, ['glass'], 1, d.d2, 'doorstep', null, 5], /no longer be changed/, 'a finished request cannot be edited');

// --- coordinator actions ---
await expectError(A, 'select * from admin_assign_route($1, $2)', [moved.route_id, E], /Coordinators only/, 'only coordinators assign drivers');
await expectError(K, 'select * from admin_assign_route($1, $2)', [moved.route_id, A], /not an active driver/, 'a donor cannot be assigned a route');
await as(K, 'select * from admin_assign_route($1, $2)', [moved.route_id, E]);
const { rows: [asg] } = await db.query('select r.driver_id, p.driver_id as stop_driver from routes r join pickup_requests p on p.route_id = r.id where r.id = $1', [moved.route_id]);
ok(asg.driver_id === E && asg.stop_driver === E, 'coordinator assigns a route and its stops to a driver');
ok((await kinds(E)).includes('route_assigned') && (await kinds(D)).includes('route_unassigned'), 'both drivers are told about the reassignment');
await as(K, 'select * from admin_assign_route($1, null)', [moved.route_id]);
const { rows: [unasg] } = await db.query('select status, driver_id from routes where id = $1', [moved.route_id]);
ok(unasg.status === 'open' && unasg.driver_id === null, 'coordinator can put a route back up for grabs');
await as(K, 'select * from admin_assign_route($1, $2)', [moved.route_id, E]);

await expectError(A, "select * from admin_cancel_request($1, 'x')", [re.id], /Coordinators only/, 'only coordinators cancel other people’s pickups');
await expectError(K, "select * from admin_cancel_request($1, ' ')", [re.id], /Say what happened/, 'coordinator cancel needs a reason');
await as(K, "select * from admin_cancel_request($1, 'Center closed that day')", [re.id]);
const { rows: [canc] } = await db.query('select status, status_note from pickup_requests where id = $1', [re.id]);
ok(canc.status === 'cancelled' && canc.status_note === 'Center closed that day', 'coordinator cancels a pickup with a reason');
ok((await kinds(A)).includes('cancelled_by_coordinator'), 'the donor is told why');

// pause
await expectError(A, 'select * from admin_set_paused($1, true)', [E], /Coordinators only/, 'only coordinators pause accounts');
await expectError(K, 'select * from admin_set_paused($1, true)', [K], /cannot be paused/, 'a coordinator cannot be paused');
await as(K, 'select * from admin_set_paused($1, true)', [E]);
const { rows: [eHeld] } = await db.query("select count(*)::int as n from routes where driver_id = $1 and status = 'claimed'", [E]);
ok(eHeld.n === 0, 'pausing a driver hands back their routes');
await expectError(E, 'select * from claim_route($1, false)', [same[1]], /paused/, 'a paused driver cannot take routes');
await as(E, 'update profiles set paused_at = null where id = $1', [E]);
const { rows: [stillPaused] } = await db.query('select paused_at from profiles where id = $1', [E]);
ok(stillPaused.paused_at !== null, 'nobody can un-pause themselves');
await as(K, 'select * from admin_set_paused($1, false)', [E]);
await as(E, 'select * from claim_route($1, false)', [same[1]]);
ok(true, 'a resumed driver can take routes again');
await as(K, 'select * from admin_set_paused($1, true)', [B]);
await expectError(B, create, [['paper'], 1, d.d2, 'doorstep', 5], /paused/, 'a paused donor cannot ask for pickups');
await as(K, 'select * from admin_set_paused($1, false)', [B]);

// collection days
const otherDay = (ajijicDay + 1) % 7;
await expectError(A, `select * from admin_set_route_day('Ajijic', ${otherDay}, true)`, [], /Coordinators only/, 'only coordinators change collection days');
await as(K, `select * from admin_set_route_day('Ajijic', ${otherDay}, true)`);
await expectError(B, create, [['paper'], 1, d.d2, 'doorstep', 5], /Not a route day/, 'a changed collection day applies to new requests');
await as(K, `select * from admin_set_route_day('Ajijic', ${ajijicDay}, false)`);
await expectError(B, create, [['paper'], 1, d.d2, 'doorstep', 5], /No route serves/, 'a switched-off community takes no requests');
await as(K, `select * from admin_set_route_day('Ajijic', ${ajijicDay}, true)`);

// removal
await expectError(A, 'select admin_remove_user($1)', [C], /Coordinators only/, 'only coordinators remove people');
await expectError(K, 'select admin_remove_user($1)', [K], /cannot be paused or removed/, 'a coordinator cannot be removed');
await as(K, 'select admin_remove_user($1)', [C]);
const { rows: [cGone] } = await db.query('select (select count(*) from profiles where id = $1)::int as p, (select count(*) from auth.users where id = $1)::int as u, (select count(*) from pickup_requests where donor_id = $1)::int as r', [C]);
ok(cGone.p === 0 && cGone.u === 0 && cGone.r === 0, 'removing a person erases their sign-in, profile and requests');
await expectError(K, 'select delete_my_account()', [], /Finish the route/, 'cannot delete an account while driving a route');
await as(B, 'select delete_my_account()');
const { rows: [bGone] } = await db.query('select count(*)::int as n from profiles where id = $1', [B]);
ok(bGone.n === 0, 'anyone can delete their own account');
await expectError(A, "select notify($1, 'x', null, null, '{}')", [B], /permission denied/, 'inbox helpers are not callable from the app');

console.log(failures ? `\n${failures} FAILED` : '\nALL PASSED');
process.exit(failures ? 1 : 0);
