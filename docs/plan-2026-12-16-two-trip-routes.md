# Plan: every route does two trips a day (owner 2026-12-16)

Status: Phase 1 (database) DONE 2026-12-16: migrations 0028 + 0029 applied to Frankfurt, smoke test 25/25
(`scripts/sql/smoke-0028.sql`). The privacy test cannot run on live (real school, guard) until a test project exists.
Phase 2 (screens) waits for the owner's "go".

## The owner's rule

A route has two missions every school day:

1. **Morning trip**: pick the children up at home and bring them to school.
2. **Afternoon trip** (the most important one for parents): leave school with the children and drop them
   home one by one. This is when parents watch the bus.

A route is **"Completed for today"** only when BOTH trips are finished.

## Decisions (owner answers, 2026-12-16)

| Question | Answer |
|---|---|
| Children | One list per route. The admin can mark a child "morning only" or "afternoon only". |
| Bus and driver | May differ: the admin can pick another bus and/or driver for the afternoon trip (empty = same as morning). |
| Absent in the morning | The child stays on the afternoon list; the driver marks them again. |
| Afternoon order | Reverse of the morning order by default. The admin may drag another afternoon order; the driver may still ASK for a quicker order (never automatic). |
| Where "Completed" shows | Admin Today page, driver home screen, owner panel. |
| A trip closed by the admin or by the clock | Counts as finished. Both trips finished, for any reason = completed. |
| NEW rule | Every trip ends by itself **2 hours after it started** (phone died, driver forgot). Replaces the 4-hour clean-up. |
| Old routes | Every existing route (morning or afternoon) becomes a two-trip route. The owner deletes duplicates himself. |

## Phases

### Phase 1: database (one migration, privacy test extended)
- `routes`: `type` no longer decides the trip; add `afternoon_start` (morning start = `start_time`), optional
  `pm_bus_id` / `pm_driver_id` (null = same as morning).
- `route_stops`: `rides` = both / morning / afternoon; optional afternoon position (null = reverse of morning).
- `trips`: `leg` = morning / afternoon; at most one trip per route, per leg, per day.
- Finish rules (0025) read the trip's `leg` instead of the route type: morning = picked up or absent,
  afternoon = dropped off or absent; the afternoon trip still finishes itself at the last drop-off.
- Driver functions follow the leg: the afternoon driver sees homes only for the afternoon trip, only that day.
- `cleanup_old_data`: trips running more than 2 h after `started_at` are finished (`end_reason = 'auto_2h'`).
  The job runs every 15 min, so a trip ends between 2 h and 2 h 15 min.
- `route_day_status`: per route and day = morning done?, afternoon done?, completed?, day off?
- Old routes: each becomes a two-trip route (old afternoon routes keep their time as `afternoon_start`).

### Phase 2: screens (4 languages, 360 px)
- Admin route form: morning time + afternoon time, afternoon bus/driver, "morning only / afternoon only"
  per child, afternoon order (reverse shown, drag to change).
- Admin Today: each route card shows Morning ✓ / Afternoon ✓, then "Completed for today".
- Driver home: today's two trips (start morning / start afternoon), then "Done for today".
- Owner panel: per school, routes completed today.
- Parent alerts and ETA use the trip's leg (afternoon = "arriving home").

## Open points to check while building
- The bus-tracking backup plan (Part 1, branch `claude/funny-brahmagupta-15272e`, migration 0027, not applied)
  also touches trip ending and `cleanup_old_data`. This plan's migration is numbered after it (0028) and must
  be merged with it carefully.
