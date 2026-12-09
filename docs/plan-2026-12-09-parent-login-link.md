# Plan 2026-12-09: free parent login (WhatsApp link + PIN), parent-first adding, accurate home pin

Status: owner said "go" 2026-12-09. **Phase A built** (2026-12-09), **Phase B built** (2026-12-09); C, D wait for the next "go".

Why: SMS codes to Iraq cost about $0.50 each (Twilio price page, 2026-12-09) and there is no SMS
provider yet. This plan removes SMS completely. Cost: $0.

## What the owner asked (2026-12-09)

1. Parents log in the first time with a one-time link the school sends on WhatsApp. The link only asks
   for the phone number. The app already knows the parent's name and children (the admin typed them).
2. After a logout, parents can log back in.
3. "Use my location" must be very accurate.
4. Everything stays in sync between parents and school admins.
5. No student without a parent. A parent with several children sees them all in one account. Bulk
   import and adding by hand both work this way: adding a student first asks "which parent?"; if the
   parent is not there yet, the admin creates the parent right there, then the student under them.

## What already exists (checked in the code 2026-12-09)

- Database rule (migration 0014): a student cannot exist without a parent link, and the last parent
  link of a student cannot be removed. Enforced by the database, not only by screens.
- One parent → many children: `parent_children` returns all own children; the parent home shows the
  child whose bus runs first, and a list of all children under it.
- Bulk import (0017): rows with the same parent phone become one parent with several children
  (`multiChildParents`); an existing parent of the same school is reused, a parent of another school never.
- Invites (0018): WhatsApp / Viber share box, "invite opened" date.
- One-use link system for the home location (`location_tokens`: only the SHA-256 is stored, 7 days, one use).
- Driver login with phone + 4-digit PIN (HMAC with the pepper, 5 wrong tries = 15 min lock).
- Gap: the "Add student" screen only lets the admin pick a parent that already exists.

## Phase A: add a student, parent first (admin) — DONE 2026-12-09

Built: `ParentStep.tsx` (search by name or phone with `src/lib/parent-search.ts`, unit-tested; a typed phone that is
already a parent here offers "Use this parent"), step 1 parent / step 2 child on `/admin/students/new`, and
`undoParentAccount` in `src/lib/accounts.ts`: if adding the child fails, a parent made in the same save is deleted
again (an existing parent that was turned back on gets its old values). No database change.


- "Add student" starts with **Step 1: parent**. Search by name or phone. Not found → "New parent"
  (name + phone) right on the same screen. Step 2: the child's details. Saved in ONE step: the parent
  login and the student are made together, or nothing is saved.
- A phone that is already a parent of this school is reused (the child is added under that parent);
  a phone of another school is refused (same rule as the import).
- Parent page in admin: shows all their children, and "Add another child" (already there via `?parent=`).

## Phase B: parent login without SMS — DONE 2026-12-09

Built: migration 0019 (`login_links`, `server_login_link_info/_opened/_check/_release`, `admin_parent_logins`,
daily clean-up of old unused links), `src/lib/actions/login-link.ts`, page `/[locale]/j/[token]`,
`/api/auth/parent-login` (phone + PIN, same lock as drivers under the key `parent:<phone>`),
`src/lib/auth/parent-credentials.ts` (hidden email `p<digits>@parents.rega-bus.example.com`, password =
HMAC(pepper, `parent:phone:PIN`)), `setParentPin` in `src/lib/accounts.ts`, InviteBox "Make login link",
"Not logged in yet" in the parents list, Log out asks first for parents, privacy test section
"Parent login link + PIN". Changes from the plan: the WhatsApp text has no phone number (the parent types it);
"link opened" is counted by the page's script, so a WhatsApp preview does not count; using a link also stops
the parent's other open links; a changed phone gets a random password (old PIN dead until a new link).


First time:
1. Admin opens a parent → **Invite** → the app makes a one-time login link (7 days, one use). The
   WhatsApp text has the link and no PIN or password.
2. The parent taps the link: "Hello {parent name}. Type your phone number." (No child name is shown before
   the phone is right.)
3. The phone must be the number the admin saved for this parent. 5 wrong tries kill the link.
4. Right number → the parent picks a 4-digit PIN (typed twice) → logged in → consent screen (as now).

Coming back after a logout or on a new phone: **phone + PIN** on the login page (the same safe way as
drivers: 5 wrong tries = 15 min lock).

Forgot the PIN: the school sends a new link. When the parent uses it, the old PIN stops working.

Staying logged in: the app keeps the parent logged in until they press Log out or clear the phone's
data. "Log out" asks "Are you sure? You need your PIN to come back."

Technical notes:
- New table `login_links` (migration 0019): `school_id`, `parent_id`, SHA-256 of the token, `expires_at`,
  `used_at`, `tries`. RLS on, school_id trigger, admins of the school only; the public page reads it only
  through SECURITY DEFINER functions (like `location_link_info` / `location_link_save`).
- The PIN becomes the parent's Supabase password as HMAC(pepper, phone:PIN), the same as drivers, set
  ONLY in `src/lib/accounts.ts` with the service key. The PIN is never stored, never in a URL or a message.
- The parent's phone login stays (phone + password), so no account or data moves; SMS code login is
  removed from the screens. The privacy test keeps using the Supabase test numbers.
- Admin parent list shows: invited · link opened · joined (PIN set) · last login day.

## Phase C: very accurate home pin

For both the link page and the parent's own "home" screen:
- "Use my location" listens to the GPS for up to 30 seconds and keeps the best reading. It stops
  early when the reading is within 20 m.
- A live meter: "Accuracy: 12 m" (green ≤ 20 m, amber 21–50 m, red > 50 m) and a circle on the map.
- Tip on screen: "Stand outside, near your door, phone in your hand."
- The map zooms in close (street level). The parent can drag the pin onto their exact door.
- Saving with a weak reading (> 50 m) asks "Move the pin onto your house first" unless the parent moved it.

## Phase D: sync between parents and admins (proof)

All screens read the same database rows, so there is one truth:
- Admin changes a parent's name → the parent sees it on the next screen load. Admin changes a parent's
  phone → the parent logs in with the new phone after a new link (the PIN is tied to the phone).
- Parent sets or moves the home pin → admin's student list shows the new pin with "set by parent" and the
  time; the driver sees it on the next stop refresh (already built, every 2 min).
- Admin adds a second child to a parent → it appears in the parent's app on the next load.
- New privacy test checks for every rule above, plus: a link works once, expires, dies after 5 wrong
  phones, never shows another family, and a parent PIN can't open another parent's account.

## Owner steps

- None in Supabase (no SMS provider needed). Keep Authentication → Phone ON (phone + PIN uses it).
- After the build: send yourself an invite on WhatsApp and try it on your phone.

## Done means

`npm run check` and `npm run test:privacy` pass; tested at 360 px in all 4 languages; a real phone test
of the link, the PIN login after logout, and the home pin outside a house.
