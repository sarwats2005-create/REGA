# Move the database from Tokyo to Frankfurt

Why: the app's users are in Iraq. Tokyo is far away, so each screen waits about 1.5 s. Frankfurt
(Supabase **Central EU**, Vercel **fra1**) is much closer.

A Supabase project cannot change its region, so the steps below:

1. make a new project in Frankfurt,
2. build the same tables there,
3. copy all data from Tokyo, including every login with its password,
4. point the app at the new project.

**Done 2026-12-09.** Old project `vqyumvpclrexoqodgxcc` (Tokyo) → new `ludubtdcfltkfzfavmcl` (Frankfurt). Row counts matched, privacy test passed.
**Time:** about 1 hour, on your laptop.
**When:** pick a time with no bus trips (evening or weekend). Anything saved in the old project after step 5
is not copied.
**Safe:** nothing in the old Tokyo project is changed or deleted. If something goes wrong, switch Vercel back
(step 11) and the app works like before.

Commands are for **PowerShell** on Windows, run in your `school bus map` folder. Use your own values where
you see `CAPITALS`.

---

## 1. Make the new project (5 min)

1. <https://supabase.com/dashboard> → **New project**.
2. Name `rega-bus-eu`. Region **Central EU (Frankfurt)**. Use the same plan as the Tokyo project.
3. Database password: **letters and numbers only** (no `@ : / ? # %`, they break the commands below).
   Write it down.
4. Click **Create** and wait until the project is green.

## 2. Install the database tools (10 min, once)

1. Download PostgreSQL **17** for Windows: <https://www.postgresql.org/download/windows/> (the EDB installer).
2. In the installer, tick **only "Command Line Tools"**. Untick the server, pgAdmin and Stack Builder.
3. Add the tools folder to Windows PATH: Start → type "environment variables" → **Path** → **New** →
   `C:\Program Files\PostgreSQL\17\bin`. Then close PowerShell and open a new one.
4. Check:
   ```
   pg_dump --version
   ```
   It must say 17.

## 3. Get the two addresses (5 min)

For **each** project (old Tokyo and new Frankfurt): Supabase → **Connect** (top bar) → **Session pooler** →
copy the address (Frankfurt used `aws-0-eu-central-1`, Tokyo `aws-1-ap-northeast-1`). It looks like
`postgresql://postgres.PROJECTREF:[YOUR-PASSWORD]@aws-1-....pooler.supabase.com:5432/postgres`.
Put the real password in place of `[YOUR-PASSWORD]` (no brackets).

Save them for this PowerShell window only (they are never saved in a file):

```
$OLD = "postgresql://postgres.OLDREF:" + [uri]::EscapeDataString('OLDPASSWORD') + "@aws-1-ap-northeast-1.pooler.supabase.com:5432/postgres"
$NEW = "postgresql://postgres.NEWREF:NEWPASSWORD@aws-0-eu-central-1.pooler.supabase.com:5432/postgres"
```

## 4. Build the tables in Frankfurt (5 min)

This runs all 18 files in `supabase/migrations/`, so 0017 (import) and 0018 (invite date) are included.
You do **not** need to run those in the SQL Editor any more.

```
npx supabase db push --db-url $NEW
```

Answer `Y`. It must end without an error.

## 5. Copy the data from Tokyo (2 min)

This copies the app data (`public`) and the logins (`auth`). It does not copy the tables, which step 4
already built.

```
pg_dump $OLD --data-only --schema=public --schema=auth --exclude-table=auth.schema_migrations --no-owner --no-privileges -f rega-data.sql
```

## 6. Put the data into Frankfurt (2 min)

```
psql $NEW -v ON_ERROR_STOP=1 --single-transaction -c "SET session_replication_role = replica" -f rega-data.sql
```

If there is an error, nothing is saved. Send me the error text. **Do not send the file**: it holds real data.

## 7. Check the numbers match (2 min)

Run this in the **SQL Editor** of **both** projects. The numbers must be the same.

```sql
select (select count(*) from auth.users) as logins,
       (select count(*) from public.schools) as schools,
       (select count(*) from public.students) as students,
       (select count(*) from public.routes) as routes,
       (select jobname from cron.job limit 1) as cleanup_job;
```

`cleanup_job` must say `rega-bus-cleanup` in Frankfurt.

Then delete the file `rega-data.sql` from your laptop. It holds real data.

## 8. Copy the settings by hand (10 min)

Open the old and the new project side by side.

| Where in Supabase                    | What to do in the NEW project                                                                                                  |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| Authentication → Sign In / Providers | **Allow new users to sign up: OFF**. Email ON. Phone ON with the same SMS provider and the same **test phone numbers + codes** |
| Authentication → URL Configuration   | Site URL `https://rega-bus.vercel.app`. Redirect URLs: none needed (the app sends no email links; logins use codes and PINs)                                                                 |
| Authentication → Emails / SMTP       | Copy anything you changed there                                                                                                |
| Realtime → Settings                  | Realtime **enabled**, "Allow public access" **OFF**                                                                            |

## 9. Point Vercel at Frankfurt (5 min)

Vercel → project → **Settings → Environment Variables**. Change only these three (Production **and** Preview).
Take the values from the NEW project → **Project Settings → API Keys** (and **Data API** for the URL):

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`

**Keep** `DRIVER_PIN_PEPPER` and the VAPID keys exactly as they are. If they change, driver PINs and phone
alerts stop working.

Make the same three changes in `.env.local` on your laptop, and set `SUPABASE_DB_PASSWORD` to the new password.

## 10. Move the app server to Frankfurt and go live (5 min)

Merge the pull request "Move server to Frankfurt" (Claude prepared it, or ask Claude to merge it).
It changes `vercel.json` from Tokyo (`hnd1`) to Frankfurt (`fra1`), and Vercel deploys it.

✅ Check:

- <https://rega-bus.vercel.app/api/health> shows `"ok":true` and `"region":"fra1"`.
- Log in as admin: you see your school and students.
- A driver logs in with their **old PIN**: it works.
- A parent logs in with an SMS code: it works.

Everyone has to log in **once** again. Normal: the new project has new keys.

## 11. If something is wrong

Put the three old Tokyo values back in Vercel and **Redeploy**. Then tell Claude: it will set
`vercel.json` back to `hnd1`.

## 12. After one week without problems

- Tokyo project → **Settings → General → Pause project**. Don't delete it yet; delete it after a month.
- Tell Claude the new keys are in the cloud environment settings. Claude then runs the privacy test
  against Frankfurt.
