# Accounts, Parent-first Students, CSV Import and Invitations: Audit + Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every student has a parent account. Parent and driver logins are created only by school admins. One parent number = one account with many children. Schools can bulk-import parents and students from CSV. Admins can invite people via WhatsApp or Viber without leaking driver PINs.

**Architecture:** Extend what exists. Logins stay in `src/lib/accounts.ts` (service key). Student + parent link are written in ONE database transaction through a new security-invoker RPC, and a deferred constraint trigger refuses a student without a parent. CSV is parsed and planned by pure functions (tested with Node's built-in test runner via `tsx --test`, so no new library). It runs in resumable chunks recorded in `import_batches` / `import_rows`. Invites are links built by a pure function (`wa.me`, `viber://`), and no message is ever sent by the server.

**Tech stack:** The existing stack only: Next 16, Supabase (RLS, plpgsql), zod, next-intl, libphonenumber-js. Tests use `node:test` through `tsx --test` (tsx 4.23 is already installed).

**Spec:** the owner's "MASTER PROMPT: Account Provisioning, Student Registration, CSV Import Engine, Home Location Synchronization & WhatsApp/Viber Invitations" (2026-12-07), plus `CLAUDE.md`.

**Owner decisions (2026-12-07):**
1. Students without a parent today: **block until fixed**. Migration 0014 first checks that every student has a parent and refuses to apply (`students_without_parent: N`) if not. The owner adds the missing parent in the app first. The test school is fixed by the seed.
2. Driver PIN: **never in the invite message**. It is shown once on screen with "Copy PIN"; the admin tells the driver by phone call or in person.
3. CSV: download of **failed rows only** is allowed. No other reports. No automatic WhatsApp sending.
4. Build method: **subagent-driven**, one phase at a time, owner "go" before each phase.

**Status:** AUDIT ONLY. No project file has been changed for this feature. Implementation starts only after the owner says "go" for Phase A.

---

## Part 1: Audit

### 1. What already exists

| Area | Where | What it does today |
|---|---|---|
| Account creation | `src/lib/accounts.ts` | Uses the service key only. `ensureParentAccount` (find-or-create by E.164 phone in this school), `createDriverAccount` (hidden email + HMAC(pepper, phone:PIN) password), `setDriverLogin`, `setParentPhone`, `createSchoolAdminAccount` (owner only, temporary password). |
| Who may call it | `src/lib/actions/{parents,students,drivers}.ts` | Each action starts with `getAdminContext()` and then zod (`src/lib/validation.ts`). Parents and drivers have no sign-up: Supabase self sign-up is OFF, and the parent OTP uses `shouldCreateUser: false`. |
| Phone numbers | `src/lib/phone.ts` | `toE164` (Arabic/Persian digits, default IQ), `formatPhone`. DB check `phone ~ '^\+[1-9][0-9]{6,14}$'`. |
| Duplicate protection | `profiles_phone_role_key` unique `(phone, role)` | A phone is at most one parent and one driver in the whole platform, so different formatting cannot create two parents. **A parent number already used by another school is refused** (`phoneTaken`). |
| Students | `public.students` (+ `home geography`, `home_set_at`, `home_set_by`), view `students_admin` | One home point per student. This is already the "one authoritative location". |
| Parent ↔ child | `public.parent_links (parent_id, student_id)` + trigger `tg_parent_links_school` | Many children per parent already work. The trigger refuses a parent and child from different schools. |
| Driver home access | `driver_trip_stops(p_trip_id)` (`20261129000400_role_functions.sql:117`) | Reads `students.home` live, only for routes where `r.driver_id = auth.uid()`, and only when `t.trip_date = today_baghdad()`. |
| Parent sets home | `/[locale]/l/[token]` → `location_link_info` / `location_link_save` | One-time hashed link valid for 7 days. It writes `home`, `home_set_at = now()`, `home_set_by='parent'`. |
| Parent privacy | `parent_children`, `parent_child_live`, `parent_give_consent`, `can_listen_trip` | Consent comes first, and the parent sees only their own children. |
| School isolation | RLS in `20261129000300_rls.sql`; `tg_school_id_immutable`, `tg_route_stops_school`, `tg_routes_check`; `tg_profiles_guard` | Admins cannot change role, school or phone through the API. |
| Invitations | `src/components/ui/ShareBox.tsx`, `drivers.shareMessage` | On a phone, "Send" opens the share sheet. On a computer it opens `wa.me/<digits>?text=`. The driver PIN is shown once and kept in React state only, never in the page URL. |
| Tests | `scripts/privacy-test.ts` (98 checks, test project + `scripts/lib/guard.ts`) | Privacy and role checks against a real database. **There is no unit-test runner.** |

### 2. What is missing

1. **Parent-first is not enforced.** In `saveStudent`, the parent is optional (`StudentInput.parentPhone?`). If the link insert fails, the error is only logged (`console.error('saveStudent: could not link parent')`), so a student is left without a parent. The database allows parentless students: the live database has **1 parentless student in your real school** and 2 in the test school.
2. The student insert and the parent link are two separate requests, so they are not atomic.
3. Unlinking a parent in `saveParent` (replace mode) can leave a child with no parent.
4. There is no CSV import (no parser, no batch tables, no screens).
5. There is no Viber button, and no "copy phone" or "copy message" next to the WhatsApp button.
6. Invite status is not recorded anywhere.
7. **The driver PIN goes into a URL:** the computer fallback of `ShareBox` builds `wa.me/...?text=` with the PIN inside. That is exactly the failure the spec names.
8. The lists do not show parent name or phone for students, or bus/route for drivers.

### 3. Database impact

| Change | Kind | Phase |
|---|---|---|
| `admin_create_student(p_full_name, p_grade, p_address_note, p_lat, p_lng, p_parent_ids uuid[])`: security **invoker** (RLS applies), `set search_path = ''`, inserts the student and its links in one transaction, and checks the lat/lng range | function | A |
| `students_need_parent`: deferred constraint trigger AFTER INSERT on `students` (needs at least 1 `parent_links` row at commit) | trigger | A |
| `parent_links_keep_one`: deferred constraint trigger AFTER DELETE on `parent_links` (refuses removing the last link of an existing student; a cascade from deleting the student is allowed) | trigger | A |
| Pre-check: the migration stops with `students_without_parent: N` while any student has no parent (owner decision 1) | migration guard | A |
| `profiles.invited_at timestamptz` + `admin_mark_invited(p_profile_id)` (same school, driver/parent only) | column + function | E |
| `import_batches(id, school_id, file_hash, created_by, status, totals jsonb, created_at)` unique `(school_id, file_hash)` | table | D |
| `import_rows(batch_id, row_no, school_id, parent_phone, payload jsonb, status, parent_id, student_id, error, primary key(batch_id,row_no))` | table | D |
| Both tables: RLS admin-only, school_id trigger, immutable school_id, `cleanup_old_data()` deletes rows older than 30 days (they hold names and phones) | RLS + cron | D |
| `admin_import_chunk(p_batch_id, p_rows jsonb)`: security invoker; per row inserts student + link + optional route stop, skips duplicates, writes the row status; one transaction per chunk | function | D |
| `src/types/database.ts`, `scripts/privacy-test.ts` extended for every item above | types/tests | each |

No change to driver login, OTP, Realtime, `driver_*` or `parent_*` functions.

### 4. Security risks found

| Risk | Today | Fix |
|---|---|---|
| Driver PIN in a `wa.me` URL (computer fallback) | real | Phase E: the invite text never contains the PIN. The PIN is shown once on screen with its own Copy button. |
| Orphan student after a failed link | real | Phase A: one RPC transaction plus a deferred trigger |
| CSV formula injection in the error report | future | Phase D: any cell starting with `= + - @ TAB CR` gets a leading `'` |
| Cross-school import by changing ids | future | The import RPC is security invoker (RLS) and the batch school comes from `getAdminContext`, never from the client |
| Re-upload or double click creating duplicates | future | Unique `(school_id, file_hash)`; row status kept per row; duplicate-student check (same parent + same normalised name) |
| Leaking that a number belongs to another school | small | Keep the same `phoneTaken` message and never name the other school |
| Import rows keeping phones forever | future | 30-day clean-up |
| Mass invites to random numbers | none | Invite links are built only for profiles that RLS shows the admin; nothing is sent by the server |

### 5. CSV design

- The file is UTF-8 (BOM allowed, invalid bytes refused with `TextDecoder('utf-8', {fatal:true})`), comma separated, at most **1 MB and 2,000 rows**.
- Header names are fixed English and do not depend on the language:
  `parent_phone*, parent_name*, student_name*, grade, home_lat, home_lng, address_note, route_name`. Unknown columns are refused.
- The home location is **optional**, as it is today: rows without one appear under "No home pin" and can get a location link later. If only one of lat/lng is filled, or a value is outside ±90/±180, the row is an error.
- Grouping key = `toE164(parent_phone)`. The same number with names that differ after trimming and lowercasing gives **"Needs review"** for every row of that number; nothing is merged.
- Existing parent = same E.164 number in this school (reused). A number that is a parent at another school gives the row error `phoneTaken`.
- Duplicate student = same parent number + same name (case and space insensitive), either inside the file or already in the database. That row is **skipped**, not an error.
- `route_name` must match an active route of this school exactly. The student is added at the end of that route's stops.
- Flow: Upload → Preview (counts + problem rows) → Confirm → run in chunks of 50 (progress bar; closing the page is safe because "Continue" picks up rows still `pending`) → Results. The page never says "done" while any row is `failed` or `review`.

### 6. Invitations: what is verified

- **WhatsApp click-to-chat (official FAQ):** `https://wa.me/<digits>?text=<urlencoded>`. Digits only, with no `+`, zeros or dashes. It opens the chat with the text in the message box, and **the admin must press Send**. We record only "invite opened", never "delivered". `encodeURIComponent` handles Kurdish, Arabic, Turkish and emoji-free text correctly (UTF-8 percent-encoding).
- **Viber:** the only officially documented scheme is `viber://forward?text=` (Share button). It has text but **no recipient**. `viber://chat?number=%2B964…&draft=…` (recipient + draft) appears only in community answers. Plan: the Viber button opens `viber://chat?number=` and also **copies the message**, with the hint "Paste the message in Viber". We add `draft=` only after a real-phone test proves it works. It needs the Viber app installed; there is no web fallback.
- **WhatsApp Business API:** not built. `CLAUDE.md` says "Never: SMS/WhatsApp alerts", and it would need a provider account, approved templates and recipient opt-in. If you ever want it, it goes into `src/lib/messaging/` with the token only in `env.server.ts`, a `message_log` table that stores provider status (`sent / delivered / failed`), and an explicit "Send to N people" confirm.

### 7–9. Plan, risks, complexity

| Phase | What | Complexity |
|---|---|---|
| A: Account provisioning + parent-first | migration 0014, `admin_create_student`, triggers, `saveStudent` requires a parent, unit-test runner | **Medium** |
| B: Parent ↔ children UI | lists: students show parent name/phone and route; parents show child count and status; drivers show bus and route; "No parent" filter; "Add another child" on the parent page | **Low–Medium** (reuses the list design you are approving) |
| C: Home location sync | already one source of truth; only tests + "home changed" date shown to admin/driver | **Low** |
| D: CSV import | parser, planner, 2 tables, chunked RPC, 3 screens, template download | **High** |
| E: Invitations | `InviteBox` (WhatsApp, Viber, copy message, copy phone), PIN out of URLs, `invited_at` | **Medium** |
| F: Final check | privacy test, 360 px × 4 languages, admin guide, regression | **Medium** |

**Risks and dependencies**
- The deferred trigger also blocks *any* code path that inserts a student alone. `scripts/seed.ts` and `scripts/demo.ts` must create the link in the same transaction, or the seed breaks. This is covered in Task A2.
- Deleting a parent's auth user cascades to `parent_links`. If they are a child's only parent, the trigger refuses the delete. That is wanted, but the owner's runbook needs a line about it.
- Creating ~1,000 parent logins means ~1,000 `auth.admin.createUser` calls. Chunks of 50 with a pause keep this under Supabase Auth rate limits; this is not yet measured.
- Driver phones keep stops for the running trip. A home changed mid-trip shows on the next stops reload (the trip screen already reloads on focus). This is to be verified in Phase C.
- `CLAUDE.md` bans "reports/exports". The CSV *error report* (only the admin's own failed rows) needs your OK.

---

## Global Constraints

- Never: Google Maps JS API, native apps, route optimisation, payments, SMS/WhatsApp **alerts**, chat, reports/exports (the error report needs owner OK), hardware trackers.
- Every text in `src/messages/{ckb,ar,en,tr}.json`, same keys; `npm run lint` checks.
- Logical directions only; targets ≥ 48 px; one `.btn-primary` and at most one `.bg-hero` per screen; loading/empty/error state on each screen.
- `requireRole(locale, 'admin')` in every new page; every save is a server action with zod + `getAdminContext()` returning `ActionResult` with an `errors.*` key.
- Every new table: `school_id`, RLS on, school_id trigger, types in `src/types/database.ts`, privacy test extended.
- Driver PIN never in a URL, log, DB column, `import_rows`, or invite text.
- Fake data only in tests ("Test Student 1", `+96475000000xx`).
- Before saying a phase is done: `npm run check` and `npm run test:privacy` pass, plus `npm run test:unit` (new).

## Review Focus

1. **The same parent written two ways in one CSV** (`0750 000 0001` and `+964 750 000 0001`) must group as ONE parent. (Test in D1.)
2. **An Excel CSV**: semicolon separator, a BOM, CRLF line ends, quoted names with commas. Expect clear errors or correct parsing, never a crash. (Test in D1.)
3. **Removing the last parent from a child** in the parent edit form must show a clear message and must not save a parentless child. (Test in A3.)
4. **Running an import twice** (double click, refresh, re-upload of the same file) creates no second parent or student. (Test in D3.)
5. **A Kurdish/Arabic invite** keeps every letter after the WhatsApp link is opened, and the driver invite contains no PIN. (Test in E1.)

---

## Part 2: Tasks

### Task A1: Unit-test runner

**Files:** Modify `package.json` (add `"test:unit": "tsx --test src/**/*.test.ts"`; add `test:unit` to `check`). Create `src/lib/phone.test.ts`.

- [ ] Write `src/lib/phone.test.ts` with `node:test` + `node:assert/strict`:
  `toE164('0750 000 0001') === '+9647500000001'`, `toE164('+964 750 000 0001') === '+9647500000001'`, `toE164('٠٧٥٠٠٠٠٠٠٠١') === '+9647500000001'`, `toE164('123') === null`.
- [ ] Run `npm run test:unit`. Expect 4 passing.
- [ ] Commit `test: add unit test runner (node:test via tsx)`.

### Task A2: Migration 0014: parent-first in the database

**Files:** Create `supabase/migrations/20261207001400_parent_first.sql`. Modify `src/types/database.ts` (Functions: `admin_create_student`), `scripts/seed.ts`, `scripts/demo.ts`, `scripts/privacy-test.ts`.

**Interfaces:** Produces `admin_create_student(p_full_name text, p_grade text, p_address_note text, p_lat double precision, p_lng double precision, p_parent_ids uuid[]) returns uuid`. Errors: `student_needs_parent` (errcode 23514), `not_allowed` (42501), `home_invalid` (22023).

- [ ] Add privacy-test checks (they fail first):
  - an admin `insert` into `students` alone → error containing `student_needs_parent`;
  - `admin_create_student` with Parent A (School A) → returns an id, and one `parent_links` row exists;
  - `admin_create_student` with School B's parent id as Admin A → error;
  - deleting the only `parent_links` row of that student → error `student_needs_parent`;
  - deleting the student itself → succeeds (cascade allowed);
  - Driver A and Parent A calling `admin_create_student` → error.
- [ ] Run `npm run test:privacy` and expect those checks to FAIL.
- [ ] Write the migration. It starts with a `do $$` block that raises `students_without_parent: <count>` if any student has no `parent_links` row. Then add the function (security invoker, `set search_path = ''`, lat in [-90,90] and lng in [-180,180] or both null, `array_length(p_parent_ids,1) between 1 and 4`), and the two `constraint trigger … deferrable initially deferred` described in §3. `revoke all … from public; grant execute … to authenticated`.
- [ ] Update seed/demo to create students through `admin_create_student` (or insert the link in the same transaction).
- [ ] `npx supabase db push` to the **test project** only (`.env.test.local`), then run `npm run test:privacy` and expect all checks to pass.
- [ ] Commit `feat(db): a student needs a parent (migration 0014)`.

### Task A3: Server actions use it

**Files:** Modify `src/lib/validation.ts` (`StudentInput`: new students need `parentId` OR `parentPhone`), `src/lib/actions/students.ts` (`saveStudent` new-student path → `ensureParentAccount` then `rpc('admin_create_student')`; delete the `console.error` path), `src/lib/actions/parents.ts` (map `student_needs_parent` → `fail('childNeedsParent','children')`), `src/lib/actions/result.ts` (+ `childNeedsParent`, `parentRequired`), `src/lib/actions/result.ts` `dbError` mapping, all 4 message files (`errors.childNeedsParent`, `errors.parentRequired`), `src/app/[locale]/admin/students/StudentForm.tsx` (the parent section is required on "Add", with a "Choose an existing parent" picker + "New parent" phone/name).

- [ ] Unit test `src/lib/validation.test.ts`: a new student without a parent fails with `parentRequired`; an edit without a parent passes.
- [ ] Implement; `npm run test:unit` passes.
- [ ] Playwright check at 360 px: add a student without a parent → error under the parent field; with phone `0750 000 0001` → saved, and the parent page lists the child.
- [ ] `npm run check` passes; commit `feat: students are added with a parent`.

**Stop. Report Phase A to the owner and wait for "go".**

### Task B1: Lists show the family

**Files:** `src/app/[locale]/admin/students/{page,StudentList}.tsx` (parent name and phone from `parent_links`+`profiles`, route name from `route_stops`+`routes`, filter "No parent"), `parents/{page,ParentList}.tsx` (child count, off pill, invite status), `drivers/page.tsx` (bus plate and route from `routes`), `src/components/admin/{RowLink,Avatar,SearchPill,AddLink,CallButton}.tsx` (from the list mockup), `src/app/[locale]/admin/parents/[id]/page.tsx` ("Add another child" → `/admin/students/new?parent=<id>`).

- [ ] Unit test `src/components/admin/Avatar.test.ts`: `initials('Test Student 1') === 'T1'`, `initials('  ') === '?'`, `initials('ئاری') === 'ئ'`.
- [ ] Implement, then check 360/1280 × ckb/ar/en/tr: no sideways scroll, targets ≥ 48 px.
- [ ] `npm run check`; commit. **Stop for "go".**

### Task C1: Home location: prove the sync

**Files:** `scripts/privacy-test.ts`; `src/app/[locale]/admin/students/[id]/page.tsx` (show "Home changed on {date} by parent/school").

- [ ] Privacy checks: after `location_link_save`, `students_admin` (Admin A) shows the new lat/lng; `driver_trip_stops` (Driver A, today's trip on that route) shows the new point; Driver B gets 0 rows for that trip; Driver A gets 0 rows for a trip dated yesterday; Parent B's `parent_children` does not include the student; Admin B sees 0 rows.
- [ ] Run and pass; commit. **Stop for "go".**

### Task D1: CSV parser and planner (pure)

**Files:** Create `src/lib/import/csv.ts`, `src/lib/import/plan.ts`, `src/lib/import/report.ts` + `.test.ts` for each.

**Interfaces:**
- `parseCsv(text: string): { ok: true; header: string[]; rows: string[][] } | { ok: false; error: 'csvEmpty' | 'csvTooBig' | 'csvBadQuote' | 'csvBadHeader' | 'csvSemicolon' }`
- `planImport(rows: ImportRow[], existing: { parentsByPhone: Map<string, { id: string; name: string }>; studentKeys: Set<string>; routes: Map<string, string> }): ImportPlan`
- `type RowStatus = 'new' | 'reuse' | 'skipDuplicate' | 'review' | 'error'`
- `ImportPlan = { rows: PlannedRow[]; totals: { rows; parentsNew; parentsReused; students; multiChildParents; duplicates; review; errors } }`
- `toCsvSafe(cell: string): string`

- [ ] Tests: the 5-row example in the spec → 2 parents, 5 students, `multiChildParents === 2`; mixed phone formats → 1 parent; the same phone with "Ahmed Hassan"/"Ali Karim" → both rows `review`; bad phone → `error: 'phoneInvalid'`; lat `95` → `error: 'homeInvalid'`; only lat filled → `homeInvalid`; a row repeated twice → the second is `skipDuplicate`; an existing student key → `skipDuplicate`; BOM + CRLF + `"Hassan, Ahmed"` parse correctly; a `;` header gives `csvSemicolon`; `toCsvSafe('=1+1') === "'=1+1"`.
- [ ] Implement; `npm run test:unit` passes; commit.

### Task D2: Migration 0015: import tables + chunk RPC

**Files:** `supabase/migrations/20261208001500_import.sql`, `src/types/database.ts`, `scripts/privacy-test.ts`, `supabase/migrations/…cleanup` (extend `cleanup_old_data` in the same new migration).

**Interfaces:** `admin_import_chunk(p_batch_id uuid, p_rows jsonb) returns table(row_no int, status text, student_id uuid, error text)`; each `p_rows` item is `{row_no, parent_id, full_name, grade, address_note, lat, lng, route_id}`.

- [ ] Privacy checks first: Admin B cannot read or write School A's batches or rows; Parent and Driver get 0 rows / an error; running the same chunk twice returns `skipDuplicate` for every row the second time, with the student count unchanged.
- [ ] Implement, push to the test project, and pass; commit.

### Task D3: Import actions + screens

**Files:** `src/lib/actions/import.ts` (`startImport(fileText)`, `runImportChunk(batchId)`, `importResult(batchId)`), `src/app/[locale]/admin/students/import/{page.tsx,ImportFlow.tsx}`, `public/rega-import-template.csv` (header + 2 fake rows), messages ×4, `docs/admin-guide.md`.

- [ ] `startImport` re-parses on the server (never trusts the client's plan), hashes the text (SHA-256) and returns the existing batch on the same hash.
- [ ] `runImportChunk` takes the next 50 `pending` rows → `ensureParentAccount` per new phone → `admin_import_chunk` → marks rows; a row whose parent failed becomes `failed` with its error.
- [ ] Playwright (test project): upload the spec example → Preview totals 2/5/2 → Confirm → Results "5 students, 2 parents" → upload the same file → "Already imported" with the same result; a reload mid-run + Continue finishes without duplicates.
- [ ] `npm run check` + `npm run test:privacy`; commit. **Stop for "go".**

### Task E1: Invite links (pure) + InviteBox

**Files:** Create `src/lib/invite.ts` + `src/lib/invite.test.ts`, `src/components/admin/InviteBox.tsx`; modify `src/components/ui/ShareBox.tsx` users (driver created/PIN screens), `src/app/[locale]/admin/{parents,drivers}/[id]/page.tsx`, messages ×4 (`invite.parentMessage`, `invite.driverMessage` WITHOUT `{pin}`, `invite.viberHint`, `invite.copyPhone`, `invite.copyMessage`, `invite.opened`).

**Interfaces:** `whatsappLink(e164: string, text: string): string`, `viberLink(e164: string): string`, `inviteText(kind: 'parent' | 'driver', …): string` (message comes from next-intl, the function only checks).

- [ ] Tests: `whatsappLink('+9647500000001','سڵاو Ahmed') === 'https://wa.me/9647500000001?text=%D8%B3%DA%B5%D8%A7%D9%88%20Ahmed'`; `decodeURIComponent` round-trips the ckb/ar/tr/en texts; `viberLink('+9647500000001') === 'viber://chat?number=%2B9647500000001'`; no message in `src/messages/*.json` under `invite.driverMessage` contains `{pin}`.
- [ ] The PIN is shown once on the "driver created / new PIN" screen with its own "Copy PIN" button and the hint "Tell the driver the PIN by phone call or in person".
- [ ] Commit.

### Task E2: "Invite opened" date

**Files:** migration `20261209001600_invited_at.sql` (`profiles.invited_at`, `admin_mark_invited(p_profile_id uuid)`), types, privacy test (Admin B cannot mark School A's parent; a parent cannot call it), `InviteBox` calls a server action on WhatsApp/Viber tap.

- [ ] Checks first → implement → pass → commit. **Stop for "go".**

### Task F1: Final verification

- [ ] `npm run check`, `npm run test:unit`, `npm run test:privacy` all pass (paste the output).
- [ ] 360 px and 1280 px screenshots × 4 languages of: Add student, Parent page with 3 children, Import preview, Import result, Invite box.
- [ ] `docs/admin-guide.md`: "Add a family", "Import from a file", "Send an invite"; `docs/owner-runbook.md`: deleting a parent who is a child's only parent is refused.
- [ ] Update `CLAUDE.md` phase status; push to the PR; report.
