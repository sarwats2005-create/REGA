# Rêga Bus design system v3 — "Court"

Owner palette, 2026-12-06 (replaces the v2 orange "Aurora × Whitewash" colours; shapes, type and motion stay the same).
Owner's words: "Changed my mind with the color pallete … Elite Blue primary, Volt Lime vibe and touch colour,
Silver Cloud secondary." Light by default; dark follows the phone.

## Colours (tokens in `src/app/globals.css`)
| Token | Light | Dark | Use |
|---|---|---|---|
| `--accent` | #0250B0 Elite Blue | #1B5FCC | The ONE action per screen (`.btn-primary`), the hero card, links. Text on it: white |
| `--lime` | #D0FF41 Volt Lime | same | "Touch": the bus on the map, current tab, hero ring, Navigate button on the hero, next stop ring. Text on it: navy |
| `--silver` | #C6D0DD Silver Cloud | same | Lines (`--line2`), road in pictures, `.btn-silver` |
| `--blue` | = Elite Blue | #3B7FE6 | Map route line, home pin, "on the way", info |
| `--bg` / `--s1` | #F4F6F9 / #FFFFFF | #07101F / #0E1A2E | Page ground / cards |
| `--ink` / `--mute` / `--dove` | #0B1A33 / #4E5A6B / #7A8699 | #F2F5FA / #A3B0C4 / #6F7E96 | Text levels (navy, not black) |
| `--warn` | amber | amber | Only "late / check this" (`tone="orange"` / `warn`) |
| `--ok`, `--danger` | green / red | lighter | Only "done" and "problem" |

Rules: never lime text on white (contrast 1.2:1); lime is always a background with navy text (14.9:1).
White on Elite Blue = 7.6:1. Green only means done. Tailwind names still work (`text-muted`, `bg-soft`,
`text-on-accent`, `bg-accent`, `bg-lime`, `text-on-lime` …) and switch with dark mode.

## App icon
`public/icons/icon.svg` (white bus front, lime lights and road line, lime ring on an Elite Blue tile). PNGs are made
from it with sharp (`icon-192/512`, `favicon-32`, `apple-touch-icon`; maskable versions keep the bus inside the
safe 80 % circle). `badge-72` stays white-on-transparent (Android draws it in one colour). Bump `VERSION` in
`public/sw.js` when icons or `offline.html` change.

## Error screens
`StatusScreen` (`src/components/shell/StatusScreen.tsx`): a small bus picture (`lost` = pin with "?", `broken` =
red "!"), one title, one sentence, one blue button and an optional outline button. Used by `not-found.tsx` ("404"
+ Go to home) and `RouteError` ("Try again" + Go to home). `public/offline.html` uses the same colours.

## Type
- Big numbers and titles: `disp` (Archivo condensed 900, uppercase; Noto Kufi Arabic in Kurdish/Arabic, not uppercased).
- Small labels: `lab` (11–12 px, tracked uppercase, muted).
- Body: Inter / Noto Sans Arabic **Light (300)**. `font-medium` = 400, `font-semibold` = 500, `font-bold` = 600.

## Shape
Pills for buttons and chips · cards 24 px · hero 30 px · fields 14 px · 1 px hairlines, no card shadows
(only floating things — tab bar, toasts — get a shadow). Touch: 48 px, driver buttons 56 px, icon + word.

## Components (class → meaning)
`.surface` card · `.bg-hero` the one blue card · `.btn-primary` blue (one per screen) · `.btn-secondary` outline ·
`.btn-ok` navy pill (done actions) · `.btn-light` lime button on the blue hero · `.btn-silver` quiet silver pill · `.chip[aria-pressed]` blue when on ·
`.pill[data-tone]` soft tint (`glass` = lime on the hero) · `.icon-tile` grey, tinted only for brand/lime/green/red/orange(amber)/blue · `.progress > span` ·
`.note` dashed hint · `.stagger` children rise in one after another · `.map-bus` lime with navy ring · `.map-home` blue · `.map-stop` ink.

## Motion (Motion + Animate UI, all off with "reduce motion")
- `Button` / `ButtonLink`: spring press (Animate UI `buttons/button`), plays an animated icon on tap.
- `BottomTabBar`: Animate UI `BottomNavigation`, the highlight slides to the current tab, its icon plays.
- `AnimatedNumber`: Animate UI `SlidingNumber` for ETA, counts and stops.
- Animated icons: `src/components/icons/animated` (Animate UI Hugeicons, copied as source). Use `animate`,
  or wrap the tappable thing in `<AnimateIcon animateOnTap asChild>`.
- Heavy effects (React Bits backgrounds) only on the login screen, never on driver or parent live screens.

## Libraries (shadcn registries in `components.json`)
`@react-bits`, `@animate-ui`, `@hugeicons-animated` — add parts with `npx shadcn@latest add @animate-ui/<name>`.
`npx @animate-ui/cli@latest animate all` upgrades installed shadcn/ui components to animated ones; run it after adding any.
Licences: React Bits and Animate UI are MIT + Commons Clause (use inside the app is fine; don't resell the components).

## Maps
- Map-first screens: `.map-box-hero` + `.sheet-card` on top. Full-screen map: `.map-box-full` (close X top-start).
- Navigation screen: dark turn banner on top, 2 big buttons at the bottom (Absent / Done), route line = `--blue`.
- Fixed full-screen layers need entry animations with fill `backwards` (not `both`), or they get trapped in `main`.

## Login (approved by the owner 2026-12-06: "Mix" — bold blue step 1, calm light step 2)
- Step 1 `/login`: the whole top is Elite Blue with the big title (`login.heroTitle`, the word in `<hl>` gets a lime
  block, `.login-mark`) and a lime ring; a light sheet (`.login-sheet`) holds 3 big role cards (icon tile xl + name +
  one-line hint + chevron). No form on this screen.
- Step 2 `/login?as=parent|driver|staff`: light page, Back + language at the top, role icon tile, role name (`lab`),
  "Log in" title, one sentence what to type, only that role's form, privacy note at the bottom.
  Changing language keeps `?as=`. Kurdish/Arabic titles are smaller (`rtl:text-*`), Turkish hero smaller too.
- References used: Dribbble "PadelMix" (bold blue + lime), "Ridy" (role cards), "Rally" (calm light + lime).

## Parent screens (approved by the owner 2026-12-06: mockup option 1 "with the same 3D live map")
- Home `/parent`: "Hello" + name, then ONE blue hero for the child whose trip matters now (running trip first, else the
  soonest next trip): name + route pill (`pill[data-tone=frost]`), lime "Live" pill, big minutes until the bus reaches
  the home (from `parent_child_live`), the 3-step bars (`TripSteps`: bus on the way → picked up → dropped off), and a
  lime button (`btn-light`) to the live map. No trip: "Next trip · today" + the time big. With 2+ children, a list
  under it (initials badge, status pill, next time, chevron). The bars never show other stops (privacy).
- Live `/parent/child/[id]`: map on top, tilted 3D (`TILT` 50° in `ParentMap`, raised buildings from zoom 14), sheet
  under it: lime "Updated … ago" pill, big blue minutes, arrival time, the same 3 bars. No trip: clock tile +
  "Next trip" + the time big in blue.
- "Bus on the way" status is lime (`STATUS_TONE.on_the_way`); amber stays for late / old position only.
- References used: Dribbble "Parent-Child Bus tracking app" (big minutes + progress), "Smart Ride Booking" (map + sheet).

## Driver screens (approved by the owner 2026-12-07: mockup "Yes, build it")
- Home `/driver`: driver + school (small), name; ONE blue hero for the running / next trip: type + bus pill, route name,
  big start time + stop count (+ "starts in" minutes when under 2 h), lime button (Start / Continue trip). Other trips
  under "Other trips today". Backup map app choice is a small card; "keep the app open" note at the bottom.
- Trip `/driver/trip/[id]`: map with a navy "GPS on / Weak GPS / No GPS" pill (top-start). Sheet: "Stop X of N" +
  "N done", one bar per stop (`.stop-bars`: done blue, next lime), the next stop (lime number, name, note, distance;
  still swipeable), blue "Start navigation", Absent / Picked up (never wrap). Then "Up next" (2 stops) and a folded
  "All stops · End trip" (full list, End trip, backup app).
- Navigation: blue turn banner (`bg-accent`), lime stop number in the bottom sheet, same 2 big buttons.
- References used: Dribbble "Fleetly" (driver, 14 stops) and "Haul" (next stop + up next).

## Admin screens (approved by the owner 2026-12-07: mockup v5 "Yes, build it")
- Never emojis as icons: line icons only (animated ones from `src/components/icons/animated`, lucide when none exists:
  bus, steering wheel, school, cap).
- Menus live in the role layout (`RoleNavLayout`, `src/components/shell/RoleNav.tsx`) so they stay on screen between
  pages. Computer (≥ 1024 px): side menu (`SideNav`, icon + word, current = lime). Phone: navy bottom tab bar where
  ONLY the open tab shows its word in a lime pill; the others are 48 px icons (words stay in the page for screen
  readers). A tapped tab slides open at once (Motion width spring; none with "reduce motion").
- Home `/admin` = Today (old `/admin/today` forwards here): date + school, greeting; 4 small `.kpi` cards (icon tile +
  big rolling number + word; "on the road" is the blue one with a lime tile; icons play once when seen); big live map
  (`.map-tools`, "Live map" pill, **Full screen** button → `.map-box-full`, Close / Esc) next to "Routes today"
  (state pills: on the road = lime, finished = green, not started = amber, no GPS = red; blue progress line);
  "Needs attention" (amber lines); count tiles (students, parents, buses, drivers, school days); setup steps until done.
- Maps redraw when their box changes size (ResizeObserver in `useMap`): no half-grey tiles.
