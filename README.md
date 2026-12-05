# Rêga Bus

Live school-bus tracking, sold to schools. Parents watch the bus come to their home, drivers follow
the stops in order, and each school manages everything from one panel. It is a phone web app that
installs like a normal app (PWA). Kurdish (Sorani), Arabic, English and Turkish are built in.

**Status: Phase 1 of 6.** Built so far: database, security, logins, app shell and languages.

---

## First-time setup (about 30 minutes)

You need: a computer with **Node.js 22 or newer**, a free **Supabase** account, and this folder.

### 1. Install the app's packages
Open a terminal in this folder and run:
```
npm install
```

### 2. Create the Supabase project
1. Go to <https://supabase.com/dashboard> and click **New project**.
2. Name: `rega-bus`. Pick a strong database password and **save it** (you need it in step 6).
3. Region: **Central EU (Frankfurt)**, the closest to Iraq.
4. Click **Create new project** and wait about 2 minutes.

### 3. Put the keys in `.env.local`
1. In this folder, copy `.env.example` and rename the copy to `.env.local`.
2. In Supabase open **Project Settings → API Keys** (and **Data API** for the URL).
3. Fill in:
   - `NEXT_PUBLIC_SUPABASE_URL` = the project URL (`https://xxxx.supabase.co`)
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = the **anon** / **publishable** key
   - `SUPABASE_SERVICE_ROLE_KEY` = the **service_role** / **secret** key (never share this one)
4. Make the driver PIN key. Run this and paste the result into `DRIVER_PIN_PEPPER`:
   ```
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
5. Change `SEED_PASSWORD` to any password with at least 10 characters (used for the test logins).

### 4. Turn off open sign-ups
Only the school adds people, so nobody should be able to create their own account.
**Authentication → Sign In / Providers → User Signups** → turn **off** "Allow new users to sign up".

### 5. Turn on phone login with test numbers (free, no SMS cost)
1. **Authentication → Sign In / Providers → Phone** → turn it **on**.
2. If it asks for an SMS provider, choose **Twilio** and type any text in the boxes for now
   (test numbers never send a real SMS). A real SMS provider is set up before going live.
3. In **Test Phone Numbers and OTPs**, add exactly:
   ```
   9647500000001=123456,9647500000002=123456
   ```
4. Click **Save**.

### 6. Create the database tables
```
npx supabase login
npx supabase link --project-ref YOUR-PROJECT-REF
npx supabase db push
```
- `YOUR-PROJECT-REF` is the part of your URL before `.supabase.co`.
- It asks for the database password from step 2.

**If `db push` fails:** open **SQL Editor** in Supabase and run each file from `supabase/migrations/`
in order (0100, 0200, 0300, 0400, 0500). Paste the file, click **Run**, then do the next one.

### 7. Make the live bus private
**Project Settings → Realtime → Settings** → turn **off** "Allow public access".
(Only signed-in people with permission may then listen to a bus.)

### 8. Add the fake test data and run the privacy test
```
npm run seed
npm run test:privacy
```
Every line of the privacy test must say **PASS**.

### 9. Start the app
```
npm run dev
```
Open <http://localhost:3000>.

---

## Test logins (fake people)

| Who | Login tab | Login | Secret |
| --- | --- | --- | --- |
| Platform owner | School staff | owner@example.com | your `SEED_PASSWORD` |
| Admin, Test School A | School staff | admin.a@example.com | your `SEED_PASSWORD` |
| Admin, Test School B | School staff | admin.b@example.com | your `SEED_PASSWORD` |
| Driver | Driver | 0750 000 0010 | PIN `1234` |
| Parent A | Parent | 0750 000 0001 | code `123456` |
| Parent B | Parent | 0750 000 0002 | code `123456` |

---

## Test on your phone

GPS, keeping the screen on, installing and alerts only work on a secure (https) address, so put the
app on Vercel (free):

1. Put this folder on GitHub (a **private** repository). `.env.local` is never uploaded.
2. At <https://vercel.com/new>, import the repository.
3. Before you click **Deploy**, open **Environment Variables** and add every line from your `.env.local`.
   Change `NEXT_PUBLIC_SITE_URL` to your Vercel address.
4. Click **Deploy**. Open the address on your phone.
5. **Android (Chrome):** Account → **Install app**. **iPhone (Safari):** Share → **Add to Home Screen**.

---

## Everyday commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the app on your computer |
| `npm run check` | Type check, lint, right-to-left check, language check, production build |
| `npm run test:privacy` | Prove parents and schools cannot see each other's data |
| `npm run seed` | Reset the fake test data |
| `npm run icons` | Remake the app icons from `scripts/make-icons.ts` |
| `npm run db:push` | Send new database changes to Supabase |

## Where things are

```
src/app/[locale]/        screens (login, owner, admin, driver, parent, account, privacy)
src/app/api/             server-only routes (driver PIN login, later ETA and push)
src/components/          buttons, cards, sheets, app shell (top bar, tab bar)
src/lib/                 Supabase helpers, auth, phone numbers, PWA install
src/messages/            all text: ckb.json, ar.json, en.json, tr.json
supabase/migrations/     tables, security rules (RLS), parent and driver functions
scripts/                 seed, privacy test, icons, checks
public/                  service worker, offline page, icons
```

## Before the first real school

- [ ] Connect a real SMS provider for parent codes (Authentication → Phone) and remove the test numbers
- [ ] Delete the fake test data
- [ ] A native speaker checks the Kurdish, Arabic and Turkish texts
- [ ] Raise Supabase's sign-in rate limit if many drivers log in at the same time (Authentication → Rate Limits)
