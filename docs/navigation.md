# Driver navigation: what was built (2026-12-13)

Built from the navigation master prompt after the audit in `docs/audit-navigation-2026-12-13.md`.
Owner instruction: "implement the whole master prompt accurately without asking".

## Phase by phase

| Phase | What the driver gets | Where |
|---|---|---|
| E (first) | "Picked up" / "Dropped off" is refused by the **database** more than 200 m from the home, not only by the button | migration 0023, `driver_mark_stop` |
| A | Navigation map with zoom + / −, compass (tap = north up), street / satellite, "find the bus"; **heading-up or north-up**; whole-route view; voice **off** until turned on | `NavMap.tsx`, `NavScreen.tsx`, `view.ts`, `voice.ts` |
| B | Only trusted GPS points: stale, impossible and jumping points dropped (3 agreeing jumps accepted); steady direction; **position every 3 s**; GPS quality chip (good / fair / weak / lost, ± metres); the bus marker glides between points (drawing only) | `gps.ts`, `hooks.ts` (`useGps`), `DriverTrip.tsx`, migration 0024 |
| C | Distance to the road **line** (not its corner points), search near the last place, turns never jump back: no more false "off route" on long straight roads | `nav.ts` |
| D | Reroute only after a real deviation (3 points over 6 s while moving, beyond 35 m + GPS error), at most 4 new routes in 3 minutes; the server compares "back onto the planned road" with "quickest from here" by **road time**; **report a blocked road / road works** (later routes on this route avoid it for 3 h; the school sees it) | `reroute.ts`, `api/trips/[tripId]/directions`, migration 0024 (`road_reports`) |
| E | **Arrival** suggested when the bus waits at the home (45 m + GPS error, slow, 4 s): "At stop N", the tap stays the driver's; **quicker stop order** from real road times, only a suggestion, saved on the trip only when the driver accepts, followed by ETAs and alerts, shown to the admin | `arrival.ts`, `order.ts`, `api/trips/[tripId]/order`, `driver_set_stop_order` |
| F | The last route for each stop is kept on the phone (6 h) and shown when the internet drops | `NavScreen.tsx` (IndexedDB `rega-nav:<trip>:<stop>`) |
| G | **Trip info** dropdown: speed, GPS, road name, distance / minutes / arrival time, stops left, which route, blocked roads; map colours **auto (by the sun) / day / night**; spoken turns on / off; report road; stop order | `NavScreen.tsx`, `view.ts` |
| H | Unit tests for all the maths (`navigation.test.ts`), privacy test 316/316 on Frankfurt, `npm run check` | see below |

The directions server now routes **only to a stop of the driver's own running trip** (audit finding: it used to accept any place).

## Honest limits

- **Screen off / app in the background:** a web app cannot get GPS then (iPhone and Android stop it). The screen is kept on
  (Wake Lock) and the driver is told how long parents could not see the bus. Real background tracking needs a native
  wrapper (for example Capacitor), which the project rules do not allow today. Owner decision needed if wanted.
- **Live traffic:** OpenRouteService has no live traffic. Routes use normal road speeds; reported blocked roads are avoided.
  Live traffic would need a paid map service.
- **Spoken turns in Kurdish:** most phones have no Kurdish voice; the turns stay on the screen.
- **Stop order:** the project rules say "never route optimisation". The owner's master prompt asks for it, so it is built as a
  suggestion the driver must accept, recorded on the trip and shown to the admin. Never automatic.

## Phone test (owner, on a real phone, on a real road)

1. Start a trip, tap **Start navigation**: the road shows, the turn arrow and minutes are right.
2. Turn the map with two fingers, tap the compass: it goes north up. Tap the button under the speed: heading up again.
3. Drive past a turn on purpose: within ~10 s "Finding a new route…", then a new road.
4. Drive a long straight road: it must **not** say "Finding a new route".
5. Stop at a test home: "At stop N" appears; "Picked up" unlocks only near the home.
6. Trip info → map colours Night / Day / Auto; spoken turns On (only if the phone has a voice for the language).
7. Airplane mode for a minute: the route stays ("No internet: showing the route saved…"), taps wait in the outbox.
8. Trip info → Road blocked: a red sign on the map; the school admin sees it.
9. Stops list → **Find a quicker stop order** with 3+ stops left: accept it, the admin's Today page says the order changed.
