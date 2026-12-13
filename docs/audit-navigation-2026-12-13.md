# Driver navigation audit (2026-12-13)

Audit only. No source code, database, environment or deployment was changed.
Method: I read the code and migrations at commit `c712423`. I ran nothing on a phone, a browser or the database.
"VERIFIED" here means **verified by reading the code**, not tested on a device.

## Short answer

The app already has a working first version of in-app navigation: a full-screen nav screen, road
directions from OpenRouteService, turn arrows, reroute when off the route, follow mode and an
offline outbox. It is a good base to build on, not something to throw away.

What it needs before it gets close to the owner's brief:

1. **The pickup rule is only enforced on the phone.** The database accepts "Picked up" from anywhere. This matters most.
2. **The off-route check measures to route points, not to the road line.** On long straight roads this can trigger false reroutes.
3. **The nav screen has no zoom buttons, compass or north-up switch, and voice is ON by default.** The owner wants it off.
4. **Positions are sent every 5 s, and the database drops anything closer than 4 s.** The target is 2–3 s.
5. **No GPS filtering or smoothing:** no jump rejection, and the camera turns with every raw heading.
6. **Rerouting only knows "the next stop".** It has no idea of the rest of the trip, no stop optimisation and no obstruction reporting.
7. **Background GPS is not possible in a web app.** When the screen locks, GPS stops. The app already detects this and warns the driver. A real fix needs a native shell, which is the owner's decision.

## How the driver flow works today

| Step | How | Files | Status |
|---|---|---|---|
| Start trip | `driver_start_trip(route_id)` checks driver, school, active route; one trip per route per day | `20261129000400_role_functions.sql:80`, `DriverRoutes.tsx` | VERIFIED |
| Get the route | Server page calls `driver_trip_stops(trip_id)` (own route, trip day, own school only) | `driver/trip/[tripId]/page.tsx`, `role_functions.sql:117` | VERIFIED |
| Next stop | First stop with no mark, in `stop_order`; the driver can pick another from the list (not recorded) | `DriverTrip.tsx:172-173` | VERIFIED |
| Home location | Comes with `driver_trip_stops`; re-read every 2 min and when the app returns, so a moved home shows up | `DriverTrip.tsx:140-156` | VERIFIED |
| GPS position | `watchPosition` (high accuracy, maximumAge 0) → outbox every ≥5 s, skips points worse than ±100 m → `driver_post_position` | `hooks.ts:24`, `DriverTrip.tsx:119-138`, `queue.ts` | VERIFIED |
| Picked up / Dropped off | Button locked on the phone unless within 150 m (+≤50 m GPS error); 10 s undo; outbox → `driver_mark_stop` | `DriverTrip.tsx:318-328`, `geo.ts:24-32` | PARTIALLY VERIFIED (screen only, see §7) |
| Absent | 3 s hold button, no distance rule | `HoldButton.tsx` | VERIFIED |
| Stop completed | Any mark (picked up / dropped off / absent) counts as done; there is no separate "stop completed" | `DriverTrip.tsx:172` | VERIFIED |
| End trip | Outbox `end` item, sent only after that trip's taps → `driver_end_trip` | `queue.ts:174-177` | VERIFIED |

## Findings by topic

### 1. Navigation architecture: PARTIALLY VERIFIED
- `NavScreen.tsx` opens full screen from "Start navigation" and stays open from stop to stop. It has a turn banner, a "then" line, speed, overview, recenter, ETA, the next stop, Picked up/Absent and a Google Maps/Waze backup link.
- `NavMap.tsx` is a separate map from `DriverMap.tsx`. Each one handles its own camera. Nothing controls the camera centrally.
- Missing: current road name, remaining-stops count, GPS-accuracy and connection pills in nav (shown only as one red problem line), info dropdown, day/night override.

### 2. GPS collection and accuracy: PARTIALLY VERIFIED
- Good: high accuracy, no cached points, heading and speed worked out from movement when the phone gives none (`withMotion`, tested in `geo.test.ts`), stale GPS after 30 s → "GPS lost", weak GPS (>100 m) not sent.
- Missing: coordinate/time sanity checks beyond the database's range check, rejection of impossible jumps, smoothing, a raw/validated/display split, and heading stabilisation at low speed (phone headings are used raw).
- The send rate is 5 s (`POSITION_EVERY_MS`). The database ignores points within ±4 s of the last one (`driver_post_position`). **Reaching 2–3 s needs a migration** and about doubles `bus_positions` rows (30-day clean-up stays).

### 3. Map gestures: PARTIALLY VERIFIED
- `useMap` gives every map all gestures (CLAUDE.md rule). `NavMap` handles drag → stop following, pinch → keep following at the new zoom.
- **`NavMap` does not use `MapControls`.** It has no +/− buttons, no compass, no north reset and no north-up/heading-up switch. It is always heading-up and tilted 55°.

### 4. Current location and follow mode: PARTIALLY VERIFIED
- The Locate button appears only after the driver drags or opens overview. One tap restores follow and heading-up without a new route request (correct).
- It does not check GPS freshness before recentering. The camera eases on every fix with the raw heading, so it can swing when GPS heading is noisy.

### 5. Routing and turns: PARTIALLY VERIFIED
- Server-only ORS (`src/lib/trips/directions.ts`), key never sent to the browser. Uses `driving-car`, `instructions: true`, real ORS turn types (0–13) mapped to arrows and translated words. Turns are not invented.
- Route = current position → **next stop only**. No full remaining-trip route.
- 90 s server cache keyed on ~100 m cells. A reroute from the same cell within 90 s gets the same (old) route back.
- `/api/trips/[id]/directions` checks `driver_owns_running_trip` but accepts any `to` point. That's not a privacy leak (the driver supplies the point), but it can spend ORS quota.

### 6. Off-route detection: FAILED (by code reading)
- `nav.ts:nearest` measures the distance to the **nearest route point (vertex)**, not to the nearest road segment. ORS lines have few points on long straight roads. Halfway between two points 200 m apart, the bus is about 100 m from both, which is over the 60 m limit. Two such fixes → reroute, repeated every 20 s. I have not measured how often this happens on Erbil roads.
- `nearest` searches the whole line, so a route that passes near itself can jump progress forwards or backwards.
- It doesn't consider GPS accuracy, speed, heading or time when deciding someone is off route. It counts 2 fixes and allows a reroute every 20 s.

### 7. Stop arrival and the pickup rule: FAILED (server side)
- The phone locks "Picked up"/"Dropped off" until `nearHome(distance, accuracy)` says yes (150 m, up to 50 m GPS error forgiven).
- **`driver_mark_stop` (`20261130000700_driver_trips.sql`) never checks distance.** Location is optional, and the privacy test itself marks `picked_up` with no location (`scripts/privacy-test.ts:314`, `:1390`). An edited phone, an old cached page or a direct API call can mark any child on the route picked up from anywhere.
- No arrival state: no approaching/arrived/eligible stages, and no single-fix protection. The lock flips on one GPS point.
- The nav banner says "Arrived" at 40 m along the route line (`ARRIVED_M`). That is a separate rule from the 150 m pickup rule.
- Duplicate protection works only per event id. Two different taps can save two `picked_up` rows for one child.

### 8. Offline outbox: VERIFIED (code) / UNVERIFIED (device)
- IndexedDB (`idb-keyval`), phone-made ids, idempotent `driver_mark_stop` (`on conflict (id) do nothing`, tested twice in the privacy test), 10 s undo, retry/refused classification, a "not saved" list, End trip waits for its taps, max 600 positions kept.
- The route itself is **not cached**. It lives in React state, so it is lost on reload or when the app is killed, and offline there is then no route.
- `flush` stops at the first retryable error. One stuck position blocks the taps behind it until it goes through. That is by design and keeps the order.

### 9. Background on a locked screen: VERIFIED limitation
- `public/sw.js` handles install/activate/fetch/push/notificationclick only. A service worker **cannot** get GPS. Browsers pause `watchPosition` when the page is hidden or the screen is locked (Android Chrome and iOS Safari/PWA alike). Wake Lock keeps the screen on while the app is in front.
- The app already detects the gap (`usePausedFor`, 20 s) and tells the driver that parents could not see the bus.
- Not tested on a real phone in this audit.

### 10. Android vs iPhone: UNVERIFIED on devices
- Expected, not tested: Android Chrome supports Wake Lock and gives heading/speed on most phones. iOS Safari 16.4+ supports Wake Lock in the browser. In installed PWAs, Wake Lock support is less certain. iOS often gives no heading in the browser (covered by `withMotion`). Neither keeps GPS running when locked.

### 11. OpenRouteService limits: PARTIALLY VERIFIED
- From ORS's public docs (not checked against this account): **no live traffic and no road closures**. There are alternative routes (`alternative_routes`, short routes only), `avoid_polygons` (usable for a driver-reported blockage), a `driving-hgv` profile (vehicle size and weight, closer to a bus), and an `/optimization` endpoint (VROOM) for stop order. There's no offline routing. The free plan has daily and per-minute limits (about 2,000 directions a day). Exact numbers for this key: UNVERIFIED.

### 12. Extra services: NOT APPLICABLE today
- Live traffic needs a paid provider (Mapbox, HERE, TomTom; not Google Maps JS, which is banned). Not needed to fix items 1–6.

### 13. Database changes likely needed
- `driver_mark_stop`: server distance rule (home vs. the sent location and/or the latest `bus_positions` near `p_at`), and no second `picked_up` for one child on one trip.
- `driver_post_position`: allow ~2 s spacing.
- New: `trip_stop_order` (original + active order, reason, who, when), `trip_reports` (driver-reported blockage, school-scoped, RLS, trigger, privacy test).
- An admin notice when the stop order changes.

### 14. Security and privacy: VERIFIED for what exists
- All driver functions are `security definer`, `search_path = ''`, check the driver, the running trip, today and the school. The driver gets homes only through `driver_trip_stops`. Directions are checked against the trip. The ORS key is server-only. The driver screen doesn't subscribe to Realtime (only parents do). The gap is §7.

## Files that would change (by phase)

- **A (nav base):** `NavScreen.tsx`, `NavMap.tsx`, new `src/lib/driver/camera.ts`, `MapControls.tsx` (north-up switch), `voice.ts` (default off), 4 message files.
- **B (GPS):** `hooks.ts` (`useGps`), new `src/lib/driver/gps.ts` (+ tests), `DriverTrip.tsx` (send rate), migration for `driver_post_position`.
- **C (turns):** `nav.ts` (distance to segment, local search window, hysteresis, + tests), `directions.ts` (route through remaining stops, `driving-hgv`), `NavScreen.tsx`.
- **D (reroute):** `nav.ts`, new `src/lib/driver/reroute.ts` (+ tests), directions route (`avoid_polygons`), new report migration + server action.
- **E (stops):** migration for `driver_mark_stop` + new order table, `DriverTrip.tsx`, `geo.ts`, privacy test, admin "Today" view.
- **F (offline):** route + steps saved in IndexedDB, reload restore.
- **G (UX):** info dropdown, day/night override (saved on the phone), RTL check.
- **H:** privacy test extensions, real-phone test checklist, CLAUDE.md update.

## Recommended order

Do **E's server pickup rule first** (a small migration and a privacy test, closing a real gap), then
**C's off-route fix**, then A → B → D → rest of E → F → G → H. Each phase ends with `npm run check`
and `npm run test:privacy` and waits for the owner's "go".

## Risks and honest limits
- Background GPS on a locked screen cannot be done in a PWA. The options are to keep the app in front with the screen on (today) or add a native shell such as Capacitor. That conflicts with "no native apps" in CLAUDE.md and needs the owner's decision.
- "Like Google Maps" turns and traffic: ORS has no traffic. Turn quality depends on OpenStreetMap data in Erbil.
- Stop optimisation can surprise parents (later pickup times). It should suggest, not apply silently, and tell the admin.
- None of this has been tested on a real phone yet.

## Testing plan
- Unit (`tsx --test`): GPS validation, jump/stale/heading cases, segment distance, maneuver progress with noise, reroute decisions and loop guard, arrival detection, outbox order.
- Privacy test: pickup refused far from the home (and with no location), double pickup refused, blockage report school-scoped, directions refused for other trips.
- Browser (Playwright, emulated GPS): recenter, follow, north-up, offline route kept. Clearly labelled as emulation.
- Real phones (owner): Android Chrome + installed app, iPhone Safari + home-screen app; screen lock, app switch, battery saver, signal loss.

## Size
Large: about 8 phases, 3–4 migrations, roughly 2,000–3,000 lines including tests. The phone-only pickup rule fix is small (one migration and test lines).
