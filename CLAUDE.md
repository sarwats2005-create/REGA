# Rêga Bus: rules for every Claude Code session

Live school-bus tracker sold to many schools (monthly per bus). Parents watch the bus and ETA,
drivers follow stops in order, school admins manage everything, the platform owner adds schools.
The owner (Saro) is a beginner who sells the app: explain in short, plain steps.

## Phase status
- [x] Phase 1: database + RLS, logins (parent OTP, driver phone+PIN, staff email), native PWA shell, 4 languages, seed, privacy test
- [x] Phase 2: owner panel + school admin panels (students + home pins, parents, buses, drivers, routes with drag order)
- [x] Phase 3: driver trip screen + live GPS + offline queue + Navigate button
- [x] Phase 4: parent consent + live map (Realtime ON since 2026-11-30; browser-tested on the live site 2026-12-05)
- [x] Phase 5: ETA (OpenRouteService, server only) + Web Push alerts (browser-tested on the live site 2026-12-05)
- [x] Phase 6: pg_cron clean-up (migration 0010), admin "Today" dashboard (migration 0011, `admin_today` / `admin_route_today`),
  polish at 360 px in 4 languages (admin home = Today since 2026-12-07; menus in `RoleNavLayout`), deployed to https://rega-bus.vercel.app, admin guide in `docs/admin-guide.md`
- [x] Accounts plan (2026-12-07…09): parent-first students (0014), lists show the family, home sync proof, CSV import (0017),
  invites without PIN + invite date (0018). Code done and tested; 0017 + 0018 are applied (with the Frankfurt move).
- Region move DONE 2026-12-09: database copied Tokyo (`vqyumvpclrexoqodgxcc`) → Frankfurt (`ludubtdcfltkfzfavmcl`), all 18
  migrations applied there, row counts matched, privacy test passed on Frankfurt. Tokyo is kept as a fallback: owner pauses it
  after one quiet week (~2026-12-16) and deletes it after a month (~2027-01-09). Remind the owner.
- Home rule (owner 2026-12-13): migration 0022 applied to Frankfurt 2026-12-13, privacy test 289/289 there. Phase 2 screens:
  join link home step, /parent/home (Account → Change home location, PIN again; parents without a home are sent there),
  look-only home map on the student page, /admin/service-area (circle), import without home columns.
- Two trips a day (owner 2026-12-16, `docs/plan-2026-12-16-two-trip-routes.md`): Phase 1 (database) DONE, migrations 0028 +
  0029 applied to Frankfurt 2026-12-16; checked with `scripts/sql/smoke-0028.sql` (fake school, ONE transaction, rolled
  back) 25/25. Phase 2 (screens) built 2026-12-19, not deployed: route form = morning + afternoon start, afternoon
  bus/driver ("same as morning" = null), per-child rides in the stop menu, Afternoon order card (reversed or own order,
  `saveRouteLegs`); admin Today = Morning/Afternoon pills + "Completed for today" (`legsToday` / `routeDayState`,
  `route_day_status`); driver "Done for today"; owner "X of Y routes completed". The driver list per leg comes from
  the owner's migration 0030 (`driver_today_routes`). 0030 (fleet) + 0031 (FMC920 trials) applied to Frankfurt
  2026-12-19 (dry run in a rolled-back transaction first; a test driver now sees 4 rows = 2 routes x 2 trips). The
  20 s `rega-bus-trips-tick` job stays idle until Vault secret `rega_base_url` is set (not set yet).
- Still open (owner): phone test of parent alerts, native-speaker check of ckb/ar/tr texts, real SMS provider for parent codes.
- Audit 2026-12-05: `docs/audit-2026-12-05.md` (roadmap T-01…T-16). Fix phase 1 done (test-project support +
  safety lock, privacy test passing again, README, `.env.example`). Fix phase 2 done (driver reliability: outbox
  retries + "not saved" list, paused banner, Navigate warning, offline End trip on home, weak-GPS skip). Fix phase 3 done
  (migration 0012: live channel = ping only, atomic driver PIN lock `driver_login_try`; owner decision T-08: parents
  see the bus the whole trip, stated in the privacy notice). Fix phase 4 done (alert retry after short push problems;
  ETA approximate + no 5-min alert when the bus position is > 60 s old). Fix phase 5 code done (`vercel.json` region
  hnd1, `/api/health` for uptime monitors); owner dashboard steps in `docs/production-setup.md`. Fix phase 6 done (migration 0013 `schools.school_days`
  + `admin_set_school_days`, /admin/school-days, "No school today" on Today; temp-password users forced to Account;
  48 px targets; privacy details card; docs: driver-guide, owner-runbook, privacy-notice, school-agreement templates).
  All audit code tasks done. Remaining = owner steps in `docs/production-setup.md`.

Build one phase at a time. Stop after each phase and wait for the owner's "go".

## Privacy rules (never break)
- A parent sees ONLY the bus, their own child's home and their own child's status, and the bus ONLY
  while a trip runs on their child's route. Never other homes, names or stops.
- A driver sees homes only for their own routes, only on the trip day (through `driver_*` functions).
- A school never sees another school. Enforced by RLS + school_id triggers, not only by screens.
- Drivers and parents have NO direct table access to students/positions/ETAs/events: they use the
  SECURITY DEFINER functions in `supabase/migrations/*_role_functions.sql`.
- The database broadcasts only a "new position" ping (a time, NO coordinates) on PRIVATE channel `trip:<id>`
  (`can_listen_trip`); the parent phone then reads the bus via `parent_child_live`. Clients can never broadcast.
- Bus positions older than 30 days get deleted (Phase 6 cron).
- Run `npm run test:privacy` after any database change. Extend it for every new table or function.
- Test School A is ALSO the owner's real school (its seeded route was renamed and given a real driver, 2026-12-09).
  The privacy test therefore makes its own route "Test Privacy Route" (test driver, test bus, Test Students 1–4) and
  deletes it at the end; never change the seeded route or other real data. Do not run `npm run seed` / `demo` on it.
- Seed / demo / privacy test write fake data: they use `.env.test.local` (test project) when it exists, and
  `scripts/lib/guard.ts` stops them on any database with a school other than Test School A / B.

## Tech (fixed)
Next.js 16 App Router + TypeScript strict (no `any`) · Tailwind v4 · Supabase (Postgres + PostGIS,
Auth, Realtime, RLS) · next-intl (ckb default, ar, en, tr; RTL for ckb/ar) · MapLibre + MapTiler
(Phase 2+) · OpenRouteService from the server only · Web Push (VAPID) · Vercel.
Never: Google Maps JS API, native apps, route optimisation, payments, SMS/WhatsApp alerts, chat,
reports/exports, hardware trackers. (One owner exception, 2026-12-13: the driver may ASK for a quicker stop order;
it is only a suggestion until the driver accepts it, and the accepted order is shown to the admin. Never automatic.)

## Code rules
- MapLibre CSS is unlayered: overrides of `.maplibregl-*` must sit OUTSIDE `@layer` in globals.css, or they lose.
- `.env.local` is not in git or file history. `VAPID_PRIVATE_KEY` lives only in Vercel (Sensitive) and the owner's old laptop.
- Next 16: `src/proxy.ts` (not middleware), `params` is a Promise; use `localeFromParams()`.
- Check access in every page (`requireRole` / `requireAccount` in `src/lib/auth/roles.ts`), not only layouts.
- Secrets only in server code: `src/lib/env.server.ts`, `src/lib/supabase/admin.ts` (`server-only`).
- Every new table: `school_id`, RLS on, policies per role, a school_id trigger, update `src/types/database.ts`,
  extend the privacy test.
- Admin/owner screens: read with the logged-in Supabase client (RLS applies); students with lat/lng come from the
  `students_admin` view. Every save is a server action in `src/lib/actions/*` (zod check + `getAdminContext` /
  `getOwnerContext`, returns `ActionResult` with an `errors.*` key). Logins are created ONLY in `src/lib/accounts.ts`
  (service key), after that guard.
- OpenRouteService moved: use `https://api.heigit.org/openrouteservice/v2/...` (header `Authorization: ORS_API_KEY`).
  The old `api.openrouteservice.org` returns 410 since 2026-11-24. Server only.
- Maps: MapLibre only (`src/components/map/*`). MapTiler (owner 2026-12-09, `src/lib/map/style.ts`): Streets Light, Streets
  Dark when the phone is dark, Satellite (`hybrid`) button on the home pin. `NEXT_PUBLIC_MAPTILER_KEY` is public on purpose
  (Vercel type "config"), locked to rega-bus.vercel.app + localhost in MapTiler; without it OpenFreeMap tiles are used.
  Pass Vercel values through Node stdin, never a PowerShell pipe (PowerShell added a BOM on 2026-12-09 and broke the site).
- Home pins (owner rule 2026-12-13, migration 0022): ONLY the parent sets the home, with their phone: right after the PIN on
  the join link, later only Account → Settings → Change home location + PIN again (`setMyHome`, `src/lib/actions/home.ts`,
  same 5-tries lock). `parent_set_home` saves ONE pin for all the parent's active children and refuses a place outside the
  school's circle (`schools.service_center` + `service_radius_m`, default 15 km around Erbil centre, admins change it only via
  `admin_set_service_area` / `setServiceArea`). Trigger `students_home_lock` refuses any home write by an app login; the
  service key (seed/test scripts) may. Admins only VIEW homes; CSV home columns are ignored. Old location links are retired
  (functions dropped, `location_tokens` kept only for clean-up).
- Driver trip: every position / stop tap / end trip goes through the phone outbox `src/lib/driver/queue.ts`
  (IndexedDB) and is sent by `flush()`. Taps carry a phone-made id (`driver_mark_stop(p_event_id)`), so retries
  never save twice. Undo = the tap waits 10 s in the outbox before it is sent.
  The trip screen reads the stops again (`router.refresh()`) when the driver comes back to the app and every 2 min
  (online only), so a home pin a parent moves mid-trip shows up; the privacy test proves who sees a moved home (Phase C).
- Parent: consent first (`/parent/consent`, `parent_give_consent()`; `consent_at` is not writable by clients). Without
  consent `parent_child_live` errors and `can_listen_trip` is false. The bus is hidden from a parent once their own child
  is `dropped_off`/`absent` on that trip. Live screen = private channel `trip:<id>` + `parent_child_live` every 10 s.
- Home pin (owner 2026-12-14): the small map in `HomePinForm` only SHOWS the pin (`HomeView`); a parent can place or move it
  ONLY on the full-screen `PinPicker` (portal over the page). It starts the location at once and the pin follows the phone
  LIVE (location runs the whole time the full map is open, up to 5 min, blue dot + meter, restarted when the app comes back to the front; `fuse` in src/lib/map/fuse.ts combines the last 20 s of readings, ignores ones > 2x worse than the best, weights 1/error², and follows at once when the phone really moves; a drag or map tap places it by hand and stops only the FOLLOWING, never the location; "Use my location" snaps the pin back at once). Two confirmations before
  `setMyHome`: "Confirm this place" on the full map, then "Yes, this is my home" on the form's last step (join link + Change
  home location). Meter green ≤ 25 / orange ≤ 65 / red (phones indoors report 20–65 m; the old 20/50 m showed "weak" almost
  always); > 500 m = "turn on Precise location"; a weak reading (> 65 m) not moved by hand asks "Move the pin onto your house first".
- Driver GPS badge (2026-12-14, `gps.ts` / `useGps`): good ≤ 25 m, fair ≤ 65 m. A point's age is judged against the phone/GPS
  clock difference (`pointAge`), and a standing phone is asked for a fresh reading after 8 s quiet (`STILL_ASK_MS`): both
  made the badge say "Weak"/"Lost" while the GPS was fine.
- Driver taps (owner 2026-12-11): "Picked up" / "Dropped off" is locked until the bus is within 150 m of the home
  (`nearHome` in `src/lib/driver/geo.ts`, up to 50 m GPS error forgiven; no home pin or no GPS at all on the phone = not
  locked). "Absent" needs a 3-second hold (`HoldButton`); there is no swipe card any more.
  The database checks it too (migration 0023, `driver_mark_stop`): refused (`not_near_home`, P0001) when the place sent
  with the tap, or else the bus position nearest the tap time (±2 min), is > 200 m (150 + 50) from the home; no place at
  all only passes while the trip has no bus position. Keep `NEAR_HOME_M` and the 200 m in the SQL in step.
  Applied to Frankfurt 2026-12-13 (psql, one transaction, recorded in schema_migrations); privacy test 293/293.
- Maps (owner 2026-12-12, "like Google Maps"): EVERY map has all gestures (drag, pinch, two-finger turn 360° + tilt, double tap)
  and `MapControls` (compass when turned, zoom +/−, street/satellite, `locate` = my location (`useMyLocation`, blue dot,
  never sent anywhere) or "Find the bus" on the driver map; `bus` = show the bus on parent maps) + a metric scale.
  Our own map sources/layers MUST start with `rega-` (`carryOwnLayers` keeps them across a change of look) and effects that
  add them re-run on `styleKey`. Road lines: driver → next stop via `/api/trips/[tripId]/directions` (once a minute after 300 m),
  admin route via `routeRoadLine` (student ids only, RLS). A tap on a stop shows its name (popup).
  `useGps` works out heading/speed from movement when the phone gives none (`withMotion`).
- In-app navigation (driver, navigation master prompt built 2026-12-13, `docs/navigation.md`): "Start navigation" opens
  `NavScreen` (full screen, `NavMap` + `MapControls`). Road route + turn steps from `POST /api/trips/[tripId]/directions`
  (driver's own login reads `driver_trip_stops`: ONLY a stop of the running trip, by `stopId`; avoids blocked roads;
  with `rejoin` it prices "back onto the planned road" vs "quickest from here" by road time). Pure logic, unit-tested in
  `src/lib/driver/navigation.test.ts`: `gps.ts` (trusted points: no stale / impossible / jump points, 3 agreeing jumps
  accepted, steady heading; raw → validated → drawn-only glide), `nav.ts` (distance to the road SEGMENTS, search near the
  last place, turns never go back), `reroute.ts` (off route = 3 points over 6 s while moving, beyond 35 m + GPS error;
  max 4 new routes in 3 min), `arrival.ts` (45 m + error, slow, 4 s: only SUGGESTS; the tap stays the driver's and is
  still checked near the home on the phone and in the DB), `order.ts` (quicker stop order from the ORS time matrix),
  `view.ts` (heading-up / north-up, zoom by speed, day / night from the sun). Voice is OFF until the driver turns it on.
  The last route per stop is kept in IndexedDB (`rega-nav:<trip>:<stop>`, 6 h) for when the internet drops. Positions
  every 3 s (`driver_post_position` keeps one per 1.5 s). Migration 0024 (applied to Frankfurt 2026-12-13, privacy
  test 316/316): `trips.stop_order` (+ `_at`, `_saved_s`) set ONLY by `driver_set_stop_order` (all the route's children,
  each once), followed by `driver_trip_stops`, `trip_tick_state` and `admin_route_today`, and shown on the admin Today page;
  `road_reports` (RLS: school admins / owner read; written only by `driver_report_road`; drivers read their OWN route's
  last 3 h through `driver_road_reports`; deleted after 30 days by `cleanup_old_data`). Google Maps link stays as a backup.
  A web app cannot track GPS with the screen off or the app in the background (platform limit): Wake Lock + the paused
  notice stay; background tracking would need a native wrapper, which the owner has not approved.
- School pin + trip end (owner 2026-12-14, migration 0025, applied to Frankfurt 2026-12-14): `schools.school_point`, set ONLY by
  `admin_set_school_point` (own school, refused outside the service circle `outside_area`; the circle can't move away from it,
  `school_outside_area`), read by everyone of that school with `school_place()`. A trip ends only when every child is done
  (morning: picked up/absent, afternoon: dropped off/absent; `trip_open_stops`, service_role only): `driver_end_trip(p_reason
  driver|school_arrival|school_auto)` refuses `stops_open` (P0001), is quiet on an already ended trip; the last afternoon
  drop-off finishes the trip itself (`end_reason` last_drop); `admin_end_trip` closes a stuck trip of the admin's own school.
  The live DB now has a real school, so `scripts/lib/guard.ts` stops the privacy test there: it needs a test project in
  `.env.test.local` (owner 2026-12-14: no test database for now). 0025 + 0026 were checked on live read-only only; the new
  privacy checks (school pin, trip end, driver reminders) are written but have NOT run.
  Screens: /admin/school-place (map, `setSchoolPlace`), a "School location not set" warning on admin home + routes,
  "End trip" on the admin Today route page (`endTripAsAdmin`). The school pin (`useSchoolMarker`, `.map-school`) is on
  every parent, driver, route and admin map. Driver: End trip only when every child is marked; morning = "Arrived at
  school" (within 100 m + up to 50 m GPS error, `nearSchool`) and an automatic finish after 60 s inside 100 m
  (`insideSchoolZone`, `SCHOOL_STAY_MS`, reason school_auto); afternoon = "Journey finished" after the last drop-off
  (Undo window first), the Absent hold reads "Did not come on the bus". The outbox end item carries `reason`.
- Driver reminder (owner 2026-12-14, migration 0026, applied to Frankfurt with `supabase db push`): `DriverReminder` asks
  once for notifications; leaving the app during a trip shows a notification that stays until tapped (closed on return /
  trip end). Server push every 5 min while the phone sent no position for 5 min: pg_cron `rega-bus-driver-reminders` →
  pg_net POST `/api/cron/driver-reminders` with `Authorization: Bearer` = Vault secret `rega_cron_secret` = Vercel
  `CRON_SECRET` (Sensitive; also in the main `.env.local`). `trip_driver_reminders` (service_role only) claims due trips
  (`trips.driver_reminded_at`); drivers save phones with `driver_push_subscribe` (parents' alerts never reach them).
- Parent road line: `GET /api/parent/route?student=` reads `parent_child_live` with the parent's own login and returns
  ONLY the line bus → own home (no stops, no other homes); empty once picked up / dropped off / absent. Asked at most
  once a minute and only after the bus moved 300 m. Full-screen map = `.map-box-full`.
- ETA + alerts: the driver phone POSTs `/api/trips/[tripId]/tick` every 15 s (route checks `driver_owns_running_trip`).
  `src/lib/trips/tick.ts` (service key): alerts each sent ONCE via `push_log` (`src/lib/push/send.ts`, parent's
  profile language, 404/410 phones deleted; timeout/429/5xx → the `push_log` row is released so the next tick retries); ETAs at most every 30 s (`trip_claim_eta`) from ORS directions
  (per-leg `segments`, needs instructions on) + 60 s per stop; fallback straight line 25 km/h = `approximate`;
  bus position older than 60 s → `approximate` and no `five_min` alert.
  `trip_tick_state` / `trip_claim_eta` / `trip_alert_recipients` / `cleanup_old_data` are service_role only.
  Parents turn alerts on with `push_subscribe` (server action `src/lib/actions/push.ts`). VAPID keys are in
  `.env.local` and Vercel. Real push can't be tested in Playwright (no push service): test on a phone.
- Clean-up: pg_cron job `rega-bus-cleanup` every 5 min runs `cleanup_old_data()` (positions > 30 days, trips running
  > 2 h after their start end with `end_reason` auto_2h (owner 2026-12-16), old ETAs / lockouts / location links).
- Two trips a day (owner 2026-12-16, migrations 0028 + 0029): EVERY route has a morning trip (homes → school) and an
  afternoon trip (school → homes). `trips.leg` (morning|afternoon), one trip per route + leg + day; `routes.start_time` =
  morning start, `afternoon_start`; `pm_bus_id` / `pm_driver_id` = afternoon bus / driver (null = same). "The trip's driver"
  is ALWAYS `leg_driver_id(t.leg, …)` (functions, RLS, channel). `route_stops.rides` both|morning|afternoon: a child who
  does not ride a leg is not on that trip (driver list, marks, alerts, the parent's bus, the channel). Afternoon order =
  `route_stops.pm_order` (`admin_set_afternoon_order`) else the morning order reversed (`leg_stop_order`); stop lists
  return stop_order 1, 2, 3 …. A morning absent child stays on the afternoon list (owner). `route_day_status(p_date)`:
  "Completed for today" = every leg that has children is finished, for ANY reason (driver, last drop-off, admin,
  auto_2h); owner all, admin own school, either-leg driver today only, parents none. `routes.type` is now only the default
  leg for an app that sends none (`driver_start_trip(p_route_id, p_leg default null)`); old one-row-per-route lists
  (`driver_today_routes`, `admin_today`, `admin_route_today`, `parent_children`) keep their columns until Phase 2.
  `admin_set_route_stops` keeps `rides` / `pm_order`. The unmerged bus-backup Part 1 (branch
  `claude/funny-brahmagupta-15272e`, migration 0027) touches the same functions: rebuild it on top of 0028/0029.
- Supabase Realtime must be ENABLED for the project (only "public access" off). If the privacy test says
  "Parent A can join the private live bus channel" FAIL, check Supabase → Realtime settings first.
- Vercel functions run in Frankfurt (`fra1`, `vercel.json`), next to the database (moved from Tokyo 2026-12, `docs/region-move.md`). `/api/health` = 200 when app + Supabase Auth answer (no data).
- Supabase is in Frankfurt (Central EU, eu-central-1). `db push` uses the IPv4 Session pooler from the dashboard's
  Connect button (`aws-0-eu-central-1.pooler.supabase.com:5432`, user `postgres.<ref>`; password percent-encoded).
  `psql`/`pg_dump` 17 live in `%USERPROFILE%\pgtools\pgsql\bin` (not on PATH).
- Owner-made admins get a temporary password (`app_metadata.temp_password`); `requireRole` sends them to Account
  until they change it.
- School days: `schools.school_days` (0 = Sunday … 6 = Saturday, default Sun–Thu); admins change them only via
  `admin_set_school_days`. `routeState(..., schoolDay)` gives `dayOff` instead of late.
- School hours (owner 2026-12-07, migration 0016): `schools.school_start` / `school_end` (Iraq time), changed only via
  `admin_set_school_hours`. Hints only: new routes get a start time (`defaultRouteStart`: morning = 45 min before start,
  afternoon = end) and a route that does not fit shows a warning (`routeFit`, `src/lib/school-hours.ts`). Read with
  `loadSchoolHours` (falls back to 08:00–13:30 until 0016 is applied). Times are picked with `TimePicker`, never typed.
- All text in `src/messages/*.json` (all 4 files, same keys; `npm run lint` checks). No hard-coded words.
- Only logical directions: `ms- me- ps- pe- start- end- text-start`; `npm run lint` fails on left/right.
- Mobile first at 360 px; touch targets ≥ 48 px (driver buttons ≥ 56 px); icon + word, never icon alone (one exception, owner
  2026-12-07: the phone bottom tab bar shows the word only on the open tab, the words stay for screen readers; owner 2026-12-12: round map buttons in `MapControls` are icons with spoken names, like every map app). No emojis as icons.
- Look: design system v3 "Court" (`docs/design-system.md`, owner palette 2026-12-06): Elite Blue #0250B0 = primary
  (one `.bg-hero` + one `.btn-primary` per screen, white text), Volt Lime #D0FF41 = "touch" colour (bus marker, current
  tab, small sparks; only as a background with navy text, never lime text on white), Silver Cloud #C6D0DD = secondary
  (lines, soft grounds). Amber = late/check, green = done, red = problem. Light default + dark via the phone, hairline
  cards (no shadows), pills, `disp` for big numbers, body text Light 300. Tokens in `src/app/globals.css`.
  Error screens use `StatusScreen` (`src/components/shell/StatusScreen.tsx`).
- Motion: Motion + Animate UI (`@animate-ui/react`) for presses, tab bar, sliding numbers, animated icons
  (`src/components/icons/animated`). Everything must respect "reduce motion". No heavy backgrounds on driver/parent screens.
- Avatars (owner 2026-12-07): drawn only, NEVER photos (no uploads; never a photo of a child). Style Notionists (DiceBear, CC0),
  files `public/avatars/<key>.svg` made by `npm run avatars`; keys p01–p12 parent, d01–d12 driver, s01–s12 staff, k01–k12 student
  (`src/lib/avatars.ts`, default from the id = SQL `avatar_default`). People pick their own on Account; admins pick a student's.
  Parents see only their bus driver's avatar key, only while the bus is shown (`parent_bus_driver_avatar`). Migrations 0014,
  0015 and 0016 are applied by the owner at the end of the redesign; until then avatars read with `loadAvatars` fall back to defaults.
- Every screen: loading (skeleton), empty and error states.
- Times stored UTC, shown Asia/Baghdad. Phones stored E.164 (`toE164`), shown LTR inside RTL (`.num`, `<bdi>`).
- Only fake test data ("Test Student 1"). Never real children's names.
- Import from a file (Phase D): `src/lib/import/*` (pure parser/checker/report, unit-tested), `src/lib/actions/import.ts`,
  `/admin/students/import`. The server re-reads the file (never trusts the page), makes parent logins with
  `ensureParentAccount`, then `admin_import_chunk` (security invoker, 50 rows) adds students. Same file = same batch (SHA-256).
  Problem-rows download = the admin's own failed rows only (owner OK), cells made formula-safe (`toCsvSafe`).
- Invites (Phase E): `InviteBox` (`src/components/admin/InviteBox.tsx`, links in `src/lib/invite.ts`). WhatsApp `wa.me` / Viber
  `viber://chat?number=` + copy. A driver PIN or a password is NEVER in an invite text or a URL (`ShareBox secret`); the PIN
  is shown once with "Copy PIN". `admin_mark_invited` records "invite opened" (never "delivered").
- Before saying a phase is done: `npm run check` and `npm run test:privacy` pass.

## Logins
- Parent (plan 2026-12-09, migration 0019, built 2026-12-12): NO SMS. The admin makes a one-time login link in the parent's
  Invite box (`createParentLoginLink`, `login_links` keeps only the SHA-256, 7 days, one use, a new link kills the old one).
  Page `/[locale]/join/[token]`: "Hello {name}" (no child names) → the phone the school saved (5 wrong phones kill the link)
  → a 4-digit PIN typed twice. The PIN becomes the password HMAC(pepper, "parent:"+phone+":"+PIN), set ONLY in
  `setParentPinFromLink` (accounts.ts). Link functions `server_login_link_*` are service_role only. After that: phone + PIN
  via `/api/auth/parent-login` (same 5-tries lock as drivers, `driver_login_try`). A phone change clears `pin_set_at` (new link
  needed). Admins see joined (`pin_set_at`) · link opened (marked from the phone's browser, so WhatsApp previews do not count)
  · last login. Parents get "Are you sure?" before Log out. The privacy test still logs Parent A in with the Supabase test numbers.
- Driver: phone + 4-digit PIN via `/api/auth/driver-login` → hidden email + HMAC(pepper, phone:PIN)
  password, 5 wrong tries = 15 min lock (`login_attempts`, counted atomically by `driver_login_try` BEFORE the PIN check).
- Owner/admin: email + password. Self sign-up is OFF in Supabase; the server creates every account.
