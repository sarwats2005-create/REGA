# Rêga Bus: owner runbook

What you (the owner) do, and what to do when something goes wrong.
First-time setup is in `docs/production-setup.md`. School admins have `docs/admin-guide.md`.
Drivers have `docs/driver-guide.md`.

---

## Add a new school

1. Log in at https://rega-bus.vercel.app as owner (email + password).
2. **Schools → New school**: name, city, number of buses they pay for (bus limit), language.
3. Add the school's admin (name + email). The app shows a **temporary password** once. Send it
   to the admin privately (not in a group chat).
4. The admin logs in, **must choose their own password**, then follows the setup steps on their home screen
   (buses, drivers, students and home pins, parents, routes) and sets their **School days**.
5. Give the school: `docs/admin-guide.md`, `docs/driver-guide.md` for their drivers, the signed school
   agreement (`docs/school-agreement.md`) and the privacy notice (`docs/privacy-notice.md`).

## Monthly billing (outside the app)

The app does not take payments. Each month, count the school's **bus limit** × your price per bus and
invoice the school yourself. If a school stops paying: Owner → the school → **turn off**. Its staff,
drivers and parents can no longer use the app, but nothing is deleted.

## A school leaves for good

1. Turn the school off.
2. Ask them in writing whether they want their data deleted. If yes, and after any agreed notice period,
   ask Claude to delete that school (all its children, parents, routes and history are removed).

---

## Weekly (5 minutes, Monday)

- [ ] Uptime monitor: no "down" emails, or you know why.
- [ ] Supabase SQL check of the clean-up job (query in `docs/production-setup.md` §5b): 5 × `succeeded`.
- [ ] Vercel → Logs → filter **Error**: nothing new and repeated.
- [ ] Supabase → Reports / Usage: database size and SMS count are within your plan.

## Before changing anything in the app

Ask Claude to: build one phase, then run `npm run check` and `npm run test:privacy` on the **test** project.
Database changes: you run `npm run db:push` on your laptop (Claude cannot reach the database directly).

---

## Every student needs a parent (since 2026-12-07)

A student must always have at least one parent. The database enforces it.

- **Deleting a parent's login** in the Supabase dashboard is refused while they are a child's only parent
  ("Database error deleting user"). First give the child another parent, or turn the student off / delete the student. Then delete the login.
- **Applying migration 0014** (`supabase/migrations/20261207001400_parent_first.sql`):
  1. Open **SQL Editor** in Supabase and run this check. It must show `0`:
     `select count(*) from public.students s where not exists (select 1 from public.parent_links pl where pl.student_id = s.id);`
  2. If it is not 0, give those students a parent (or delete them) first.
  3. Paste the whole file `20261207001400_parent_first.sql` and click **Run**.
  4. On a computer with the repo, run `npx supabase migration repair --status applied 20261207001400`
     so a later `db push` does not run it again.
- **Do not run `npm run test:privacy` before 0014 is applied.** The test would leave a student with no parent, and 0014 would refuse to run.

---

## Import, invites: database steps to do once (after Phase F, owner decision 2026-12-08)

Two database updates wait for you. Until they are applied, **Import from a file** says "not ready yet",
the **Invite** card cannot remember when it was opened, and the privacy test skips those checks.
For each file, in this order:
1. Supabase → **SQL Editor** → **New query**.
2. Paste the whole file, then add the line below at the end, and click **Run**.
   - `supabase/migrations/20261208001700_import.sql`, then
     `insert into supabase_migrations.schema_migrations (version, name) values ('20261208001700', 'import') on conflict do nothing;`
   - `supabase/migrations/20261209001800_invited_at.sql`, then
     `insert into supabase_migrations.schema_migrations (version, name) values ('20261209001800', 'invited_at') on conflict do nothing;`
3. Tell Claude: it checks both and runs the privacy test.

Import records (names, phone numbers) are deleted by the clean-up job after 30 days.

## When something goes wrong

| Problem | First check | Fix |
|---|---|---|
| Nobody can open the app | Uptime email; open `/api/health` | `"ok":false` → Supabase status page / your Supabase plan (paused? over limit?). Page does not load at all → Vercel status / your Vercel plan. |
| A parent cannot log in | Admin → the parent → Invite: "PIN chosen"? Was it 5 wrong PINs? | Wait 15 min, or the school admin taps **Make a new login link** and sends it on WhatsApp. |
| A driver is locked out | It was 5 wrong PINs | Wait 15 min, or the school admin opens **Drivers**, edits the driver and types a new PIN. |
| Parents don't see the bus | School admin → **Today**: is the route **On the road**? "No GPS"? | Driver must keep the app open and the screen on; allow location (driver guide). |
| Parents get no alerts | Did the parent tap **Turn on alerts** ("Phone alerts" card in the parent app)? On iPhone the app must be added to the Home Screen first. | **Turn off alerts**, then **Turn on alerts** again on that phone. |
| Arrival times say "approximate" | Normal when GPS is weak or the route service does not answer | If always: check the `ORS_API_KEY` in Vercel and your OpenRouteService quota. |
| A route shows "Not started" (red) on a day off | School admin → **School days** | Untick that weekday. |
| An admin forgot their password | Owner → the school → that admin → **New password** (a temporary password) | Send it privately; they must change it at login. |

## Keys and secrets (never share these, never paste them in a chat)

| Secret | Lives in |
|---|---|
| Supabase service key, database password | Supabase dashboard, Vercel (Production), your `.env.local` |
| `DRIVER_PIN_PEPPER` | Vercel, your `.env.local`. **If it is lost or changed, every driver PIN stops working.** Keep a copy in a password manager. |
| `VAPID_PRIVATE_KEY` | Vercel (Sensitive), your laptop. If changed, every parent must turn alerts on again. |
| `ORS_API_KEY` | Vercel, `.env.local` |

If a secret leaks: make a new one in that service, put it in Vercel → Settings → Environment Variables,
redeploy, and update your `.env.local`.
