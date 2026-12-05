# Rêga Bus: rules for every Claude Code session

Live school-bus tracker sold to many schools (monthly per bus). Parents watch the bus and ETA,
drivers follow stops in order, school admins manage everything, the platform owner adds schools.
The owner (Saro) is a beginner who sells the app: explain in short, plain steps.

## Phase status
- [x] Phase 1: database + RLS, logins (parent OTP, driver phone+PIN, staff email), native PWA shell, 4 languages, seed, privacy test
- [x] Phase 2: owner panel + school admin panels (students + home pins, parents, buses, drivers, routes with drag order)
- [x] Phase 3: driver trip screen + live GPS + offline queue + Navigate button
- [ ] Phase 4: parent consent + live map
- [ ] Phase 5: ETA (OpenRouteService, server only) + Web Push alerts
- [ ] Phase 6: pg_cron clean-up, admin dashboard, polish at 360 px in 4 languages, deploy, admin guide

Build one phase at a time. Stop after each phase and wait for the owner's "go".

## Privacy rules (never break)
- A parent sees ONLY the bus, their own child's home and their own child's status, and the bus ONLY
  while a trip runs on their child's route. Never other homes, names or stops.
- A driver sees homes only for their own routes, only on the trip day (through `driver_*` functions).
- A school never sees another school. Enforced by RLS + school_id triggers, not only by screens.
- Drivers and parents have NO direct table access to students/positions/ETAs/events: they use the
  SECURITY DEFINER functions in `supabase/migrations/*_role_functions.sql`.
- Live bus position is broadcast by the database on PRIVATE channel `trip:<id>`
  (`can_listen_trip`). Clients can never broadcast.
- Bus positions older than 30 days get deleted (Phase 6 cron).
- Run `npm run test:privacy` after any database change. Extend it for every new table or function.

## Tech (fixed)
Next.js 16 App Router + TypeScript strict (no `any`) · Tailwind v4 · Supabase (Postgres + PostGIS,
Auth, Realtime, RLS) · next-intl (ckb default, ar, en, tr; RTL for ckb/ar) · MapLibre + MapTiler
(Phase 2+) · OpenRouteService from the server only · Web Push (VAPID) · Vercel.
Never: Google Maps JS API, native apps, route optimisation, payments, SMS/WhatsApp alerts, chat,
reports/exports, hardware trackers.

## Code rules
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
- Maps: MapLibre only (`src/components/map/*`). `NEXT_PUBLIC_MAPTILER_KEY` is optional; without it OpenFreeMap tiles are used.
- Location links: `location_tokens` keeps only the SHA-256 of the token (7 days, one use). The public page
  `/[locale]/l/[token]` uses `location_link_info` / `location_link_save` and never shows a location.
- Driver trip: every position / stop tap / end trip goes through the phone outbox `src/lib/driver/queue.ts`
  (IndexedDB) and is sent by `flush()`. Taps carry a phone-made id (`driver_mark_stop(p_event_id)`), so retries
  never save twice. Undo = the tap waits 10 s in the outbox before it is sent.
- Supabase is in Tokyo (ap-northeast-1). `db push` uses the IPv4 pooler
  `aws-1-ap-northeast-1.pooler.supabase.com:5432` (user `postgres.<ref>`).
- Owner-made admins get a temporary password (`app_metadata.temp_password`); they change it on Account.
- All text in `src/messages/*.json` (all 4 files, same keys; `npm run lint` checks). No hard-coded words.
- Only logical directions: `ms- me- ps- pe- start- end- text-start`; `npm run lint` fails on left/right.
- Mobile first at 360 px; touch targets ≥ 48 px (driver buttons ≥ 56 px); icon + word, never icon alone.
- Look: Saro design system: raised white cards (`.surface`), one hero card (`.bg-hero`), one primary
  button per screen (`.btn-primary`), icon tiles with colour = meaning. Tokens in `src/app/globals.css`.
- Every screen: loading (skeleton), empty and error states.
- Times stored UTC, shown Asia/Baghdad. Phones stored E.164 (`toE164`), shown LTR inside RTL (`.num`, `<bdi>`).
- Only fake test data ("Test Student 1"). Never real children's names.
- Before saying a phase is done: `npm run check` and `npm run test:privacy` pass.

## Logins
- Parent: phone + SMS code (`signInWithOtp`, `shouldCreateUser: false`). Test numbers in Supabase.
- Driver: phone + 4-digit PIN via `/api/auth/driver-login` → hidden email + HMAC(pepper, phone:PIN)
  password, 5 wrong tries = 15 min lock (`login_attempts`).
- Owner/admin: email + password. Self sign-up is OFF in Supabase; the server creates every account.
