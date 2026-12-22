# Recycle Connect: what changed in each version

Each version's Android app stays downloadable from
[Releases](https://github.com/usmcatl/recycling-app/releases). Issue numbers like 1.2-03 refer
to the review tracker for that version.

## 1.4.1 — launch details from the program coordinator

- Real collection days: Chapala on Monday, Riberas del Pilar on Tuesday, San Antonio Tlayacapan
  and Chula Vista on Wednesday, La Floresta on Thursday, Ajijic on Friday.
- West Ajijic is a new community, collected on Saturday.
- El Chante, Jocotepec, San Juan Cosalá and Vista del Lago are saved for later. They are still
  listed, with collection switched off until a coordinator turns it on.
- The recycling center's real name, address and map location (Carretera Jocotepec - Chapala
  917A, Ajijic). Drivers see the address and delivery hours (Monday to Saturday, 9 AM to 2 PM)
  on a route in progress, and Help has a new question about where and when to deliver.
- Help and the privacy page show the program's contact email, with an "Email us" button.
- Help's "What items are recyclable?" and the first step of a pickup request link to the
  center's own recycling page.
- Levels are described as recognition only for now, instead of "rewards coming soon".
- Database migration `0003_launch_schedule.sql` (the collection days above).

## 1.4.0 — coordinator tools, editing and the inbox

**New**
- Donors can edit a request (materials, bags, day, pickup instructions) until 8 PM the evening
  before pickup; the driver is told about the change (1.2-21).
- Inbox: a bell on every screen shows updates about your pickups and routes, such as a driver
  taking your route, the driver being on the way, a pickup collected or not collected, and a
  new or changed stop for drivers. Email delivery of these comes later.
- Coordinators can now act, not only look: assign or change a route's driver, cancel a pickup
  with a reason the donor sees, pause or remove an account, and set each community's
  collection day (or turn a community off) from the app.
- Coordinators get an inbox note when feedback reports a problem (1.2-24).
- Privacy and terms page, linked from Home and Account.
- "Delete my account" in Account removes a person's profile, requests and history.

**Under the hood**
- Database migration `0002_full_service.sql` (notifications, paused accounts, coordinator
  actions, request editing). Collection days are read from the database when the app starts.

## 1.3.1
- A typed pickup address is checked against the map when a donor saves their profile. If the
  street isn't found in their community, they're asked to fix it or pin their location; they
  can still keep it, and the coordinator sees it marked "Address not on map."
- A pinned location outside the service area (Jocotepec to Chapala) is refused.

## 1.3.0 — the real app

Recycle Connect now runs on a real online database (Supabase): accounts, pickups, routes and
feedback are saved and shared between everyone's phones. The earlier sample-data version is
still available as the **demo** at https://usmcatl.github.io/recycling-app/demo/.

**New**
- Real accounts: sign in with a 6-digit code sent by email.
- Coordinator view: every pickup by RC number, every donor and driver, and all feedback (1.2-23).
  Coordinators can also start a route before its day, to test the driver steps.
- Home always goes to the main screen with "I'm a donor" and "I'm a driver"; the two sides are
  labeled Donor dashboard and Driver dashboard (1.2-01).
- On a computer, the app shows at phone size, centered (1.2-06).

**Fixed**
- "Something else" text box no longer disappears when clicked, and isn't hidden by the Confirm
  bar (1.2-03, 1.2-29).
- A pinned location is enough; a typed address is optional. On the web the street now fills in
  from the pin (1.2-04, 1.2-05).
- Alerts say what to do next, in English and Spanish, with a "Choose another day" button
  (1.2-02).
- A route date is no longer offered once its route has started (1.2-27).
- Reloading in the middle of a request sends you back to step 1 with a message (1.2-28).
- The 8 PM sign-up cutoff and route days use Lake Chapala time, whatever the device clock says
  (1.2-20).
- Driver profile requires vehicle details and shows driver wording (1.2-30, 1.2-31).
- Taking a route asks first and confirms after; starting a route asks first (1.2-32).
- A driver's own route no longer shows the donor sign-up deadline (1.2-33).
- Sample data respects the 3-bag limit (1.2-34).
- Drivers can choose a photo from files as well as take one, so stops can be completed from a
  computer (1.2-35).

**Wording and design**
- App name next to the logo on every dashboard screen; saved-app name is "Recycle Connect"
  (1.2-07, 1.2-08).
- Car icon instead of a truck for drivers (1.2-09).
- Communities in alphabetical order (1.2-10).
- Leaderboard: numbered medals for 1st–3rd place, and one leaf color per level (1.2-11).
- Tagline: "Keeping the Lake Chapala community clean, one bag at a time." (1.2-12)
- Every time shows AM or PM (1.2-13).
- Levels are listed on the Impact screen and in Help (1.2-14).
- Push and WhatsApp notifications are explained; Tips & challenges is on by default (1.2-15,
  1.2-26).
- Help says "Contact the Recycle Connect program coordinator" (1.2-16).
- The redundant "By requesting, you agree…" line is gone (1.2-17).

## 1.2.1
- All text fits its button or box on small phones, in English and Spanish.
- "Use my current location" is faster.

## 1.2.0 — first test review
- Home button on every inner screen; Donor / Driver switch.
- Email and plate-state fields; new tagline; Code of Conduct reordered.
- Mixed recyclables and Books; Mezcala and Santa Cruz de la Soledad removed.
- Missed-cutoff message; "Needs a driver tonight" alert; no daily route limit.
- No Online/Offline switch: location is shared only while a route is in progress.
- Private yes/no feedback instead of star ratings; per-driver bag limit.

## 1.1.0
- Route days per community, doorstep pickup with photo, reliability record, ratings.

## 1.0.0
- First version: donor requests, driver pickups, map, leaderboard, Spanish and English.
