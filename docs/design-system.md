# Rêga Bus design system v2 — "Aurora × Whitewash"

Approved by the owner on 2026-12-06 (preview canvas: "Rêga Bus — New Design System Preview").
Aurora's shapes and type, painted with the Rêga palette. Light by default; dark follows the phone.

## Colours (tokens in `src/app/globals.css`)
| Token | Light | Dark | Use |
|---|---|---|---|
| `--accent` | #F85014 Tangarine | #FF5A1F | The ONE action per screen, the hero card, the bus on the map |
| `--blue` | #4891D1 Daylight | #5FA2DE | Map, home pin, route line, "on the way", info |
| `--bg` | #F9F9F9 White-wash | #0B0B0B | Page ground |
| `--s1` | #FFFFFF | #141414 | Cards |
| `--ink` / `--mute` / `--dove` | #141414 / #5F5F5A / #8C8C87 | #F5F5F3 / #9B9B96 / #6F6F6B | Text levels |
| `--ok`, `--danger` | green / red | lighter | Only "done" and "problem" |

Rules: text on orange or blue is near-black (`--on-accent`), never white. Green only means done. Orange text uses `--accent-text` (readable).
Tailwind names still work (`text-muted`, `bg-soft`, `text-on-accent`, `bg-accent` …) and switch with dark mode.

## Type
- Big numbers and titles: `disp` (Archivo condensed 900, uppercase; Noto Kufi Arabic in Kurdish/Arabic, not uppercased).
- Small labels: `lab` (11–12 px, tracked uppercase, muted).
- Body: Inter / Noto Sans Arabic **Light (300)**. `font-medium` = 400, `font-semibold` = 500, `font-bold` = 600.

## Shape
Pills for buttons and chips · cards 24 px · hero 30 px · fields 14 px · 1 px hairlines, no card shadows
(only floating things — tab bar, toasts — get a shadow). Touch: 48 px, driver buttons 56 px, icon + word.

## Components (class → meaning)
`.surface` card · `.bg-hero` the one orange card · `.btn-primary` orange (one per screen) · `.btn-secondary` outline ·
`.btn-ok` ink pill (done actions) · `.btn-light` ink button on the orange hero · `.chip[aria-pressed]` ink when on ·
`.pill[data-tone]` soft tint · `.icon-tile` grey, tinted only for green/red/orange/blue · `.progress > span` ·
`.note` dashed hint · `.stagger` children rise in one after another · `.map-bus` orange · `.map-home` blue · `.map-stop` ink.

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
