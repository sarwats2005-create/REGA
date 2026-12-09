# Rêga Bus: production setup checklist (fix phase 5)

Things to do in your Supabase and Vercel accounts before the first paying school.
Do them in this order. Each step says how to check it worked.
(Menu names in Supabase and Vercel change sometimes. If a button has moved, search their help pages
for the words in **bold**.)

---

## 1. Make a separate test project (do this FIRST)

The live site and the tests use the same Supabase project today. Before you remove the test doors
(step 3), the tests need their own project, or they stop working.

1. In Supabase: **New project**, name `rega-bus-test`, region **Central EU (Frankfurt)**, Free plan is fine.
2. On your laptop, in the REGA folder, make a file `.env.test.local` with that project's keys
   (same names as in `.env.example`).
3. Push the database to it: link to the test project and run `npm run db:push` (README, "Test project").
4. Run `npm run seed`, then `npm run test:privacy`.

✅ Check: the first line says "Using the test project from .env.test.local" and the end says
"ALL PRIVACY CHECKS PASSED".

---

## 2. Paid plans (needed to sell)

| What | Why | Check |
|---|---|---|
| **Vercel Pro** (about $20/month) | Your account is on **Hobby**, which is for personal, non-commercial use. Selling to schools needs Pro. | Vercel → Settings → Billing shows Pro. |
| **Supabase Pro** (about $25/month) | Daily backups, and the project never pauses. Free projects pause when unused. | Supabase → Organization → Billing shows Pro. |

Then do **one test restore** so you know backups work:
Supabase → **Database → Backups** → pick yesterday's backup → restore it **into a new project**
(not over the live one). Open the new project's Table Editor and see that `schools` has rows. Then
delete that copy.

Maps: Vercel has no MapTiler key, so the app uses the free OpenFreeMap maps. Nothing to pay.
If you ever add a MapTiler key, check that your MapTiler plan allows commercial use.

---

## 3. Real SMS codes for parents (T-11)

Parents log in with a code by SMS. Today only the test numbers work.

1. Make an account with an SMS company that Supabase supports and that can send to Iraq
   (Supabase → **Authentication → Sign In / Providers → Phone** lists them, for example Twilio or Vonage).
   Send one test SMS from their website to your own Iraqi number first.
2. Put the company's keys into that Supabase **Phone** settings and save.
3. Supabase → **Authentication → Rate Limits**: set "SMS per hour" high enough for your parents'
   logins (most parents log in once and stay logged in), but not unlimited, so nobody can run up your bill.
4. Only after step 1 of this list works: in the **live** project remove the **test phone numbers**
   (Phone settings → test OTP list) and delete the test accounts (Test School A / B, their admins,
   the test driver and test parents).

✅ Check: on https://rega-bus.vercel.app a parent number you added in the admin screen gets a real SMS code.
✅ Check: the test number `+9647500000001` no longer logs in on the live site.

---

## 4. Server next to the database (T-13, done in code)

The file `vercel.json` puts the app's server in **Frankfurt (fra1)**, next to the database (moved from
Tokyo, see `docs/region-move.md`). Server and database must always be in the same place, or every screen
waits for the trip between them several times.

✅ Check (after the pull request is merged): open https://rega-bus.vercel.app/api/health.
It must show `"ok":true` and `"region":"fra1"`.

---

## 5. Hear about problems before schools do (T-14)

**a. Uptime alert (free, 5 minutes):** make a free account at an uptime-monitor service (for example
UptimeRobot or Better Stack). Add a monitor:
- address: `https://rega-bus.vercel.app/api/health`
- every 5 minutes, alert by email when it is not 200.

This page answers 200 only when the app AND the database answer. It shows no private data.

**b. Weekly check (2 minutes, every Monday):** Supabase → **SQL Editor**, paste and run:

```sql
-- Did the clean-up job run, and did it succeed? (should run every 15 minutes)
select status, start_time, return_message
from cron.job_run_details
where jobid = (select jobid from cron.job where jobname = 'rega-bus-cleanup')
order by start_time desc
limit 5;
```

✅ All 5 rows say `succeeded`, and the newest is less than 15 minutes old. If not, send the result to Claude.

**c. Vercel errors:** Vercel → your project → **Logs**, filter **Error**, once a week. On Vercel Pro you can
also turn on email alerts for errors (**Observability / Alerts**).

---

## 6. Tidy up secrets (optional)

The Claude cloud environment "rega bus" holds copies of your live keys (service key, database password,
VAPID private key, PIN pepper). That is how Claude can test, but it is one more place they live.
When you stop working with Claude on the live project, remove them in the environment settings, and
give Claude the test project keys instead.

The Supabase access token saved there earlier does not work (it is not an `sbp_…` token): delete it.

---

## 7. Test copies (previews)

Vercel makes a test copy of every pull request, but those copies are behind a Vercel login and do not
have the app's settings (they are saved for **Production** only). So use the live site for phone
tests while it only has test schools. Once real schools are on it, do phone tests on a copy pointed at
the test project (ask Claude to set this up).
