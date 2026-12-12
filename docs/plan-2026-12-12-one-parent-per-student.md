# Plan: one parent per student, no duplicate students (2026-12-12)

Owner decisions (2026-12-12):
- A student belongs to exactly ONE parent account. A parent can have many students.
  Mum and dad who both want to watch share that one login.
- NAME RULE (owner 2026-12-12, all names: students, parents, drivers, staff/admins): only UPPERCASE English
  letters A–Z and single spaces. No digits, dots, hyphens, apostrophes or other alphabets. Lowercase is turned
  into UPPERCASE while typing; extra spaces are removed. The database refuses any other name (check constraint),
  so no screen, import or script can get around it.
- Duplicate = same full name + same grade + same gender + same parent name (exact match, the name rule already
  makes every name one form). The school blocks it, from the same parent or a different one. Nothing can override it.
- Gender (Boy / Girl) is a new required field, old students included.
- Changing a student's parent needs the admin to type their own password again.
- Old data: a student with 2+ parents keeps the OLDEST link. Old duplicate students: keep the oldest record,
  delete the newer one (its home pin, stop and trip history go with it).

## Phase A: database (migration 0020)
0. Names: old names are changed automatically (UPPERCASE, hyphens/dots → space, spaces squeezed).
   A name that still breaks the rule after that (written in Kurdish/Arabic letters, or has digits) cannot be
   turned into English safely by a machine: it is listed in the dry run and gets a "Fix name" badge until an
   admin retypes it. Built as a trigger that checks a name only when the NAME is saved (not a CHECK
   constraint, which would also block a parent's login time, consent or home pin on those rows).
   Status 2026-12-12: migration `20261212002000_one_parent_names.sql`, server code, types, privacy test and
   `scripts/preview-0020.ts` written; NOT applied yet. Preview on the live database: 5 of 6 students have
   2+ parents (7 links will go), 0 duplicates, all 6 student names + 5 parent + 1 driver names need "Fix name".
   Fake test data moves to letter-only names (TEST STUDENT ONE … FOUR) in seed, demo and the privacy test.
1. `students.gender` (`boy` / `girl`, null only for old rows until an admin fills it in).
2. Clean-up, in this order, inside the migration:
   - parent_links: per student keep the row with the oldest `created_at`, delete the rest.
   - duplicates among OLD students: gender is unknown there, so match on name + grade + parent name.
     Keep the oldest student, delete the newer ones.
   - Before the real run, the same clean-up runs once in a transaction that is rolled back and prints
     how many rows it would change, so the owner sees the numbers first.
3. `parent_links`: unique on `student_id` (one parent per student, enforced by the database).
4. Duplicate guard in the database (a trigger, not only the screen): name + grade + gender + parent name, normalised.
5. `admin_create_student(..., p_gender, p_parent_id uuid)`: one parent, no list. Error `student_duplicate` returns the existing id.
6. `admin_change_student_parent(p_student, p_parent)`: same school only, replaces the link.
7. `admin_import_chunk`: same duplicate rule, gender column required.
8. Update `src/types/database.ts`. Privacy test: a second parent link fails, a duplicate fails, another school's parent fails.

## Phase B: screens
0. Parent form: the child list shows only children with no parent yet or already this parent's
   (a child of another parent can't be ticked; the database refuses it anyway: `childHasParent`).
1. Add-student form: parent dropdown (existing) or new parent, Boy / Girl pill choice (required).
   A duplicate shows "This child already exists" + "Open student" button.
2. Student page: "Add a parent" → "Change parent". Opens a sheet: pick the parent + the admin's own password.
   The server checks the password (`signInWithPassword` on a throw-away client, no session kept) before saving.
3. Edit student: gender required; the student list shows a "Gender missing" badge on old students.
4. CSV import: new `gender` column (boy/girl and the ckb/ar/tr words), duplicate rows go in the problem list.
5. One shared `NameField` (auto-UPPERCASE, A–Z + space only, LTR inside RTL screens) used by every form that
   saves a name: student, parent, driver, admin, owner, Account page, CSV import (bad rows → problem list).
6. All new words in the 4 language files.

## Done when
`npm run check` and `npm run test:privacy` pass. Tested in the browser at 360 px: add, duplicate blocked,
change parent with the wrong and the right password, import with a duplicate row.
