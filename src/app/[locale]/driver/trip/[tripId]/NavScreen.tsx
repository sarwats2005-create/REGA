'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { get, set } from 'idb-keyval';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronDown,
  Compass,
  CornerUpLeft,
  CornerUpRight,
  Construction,
  Flag,
  ListOrdered,
  Lock,
  Map as MapIcon,
  MapPin,
  Navigation2,
  OctagonX,
  RotateCcw,
  RotateCw,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { NavMap } from '@/components/map/NavMap';
import { Button } from '@/components/ui/Button';
import { arrivalStep, NOT_ARRIVED, type ArrivalState } from '@/lib/driver/arrival';
import { gpsQuality } from '@/lib/driver/gps';
import { useTicker } from '@/lib/driver/hooks';
import { pointAhead, prepare, progress, roundMetres, type NavRoute, type PreparedRoute, type Progress } from '@/lib/driver/nav';
import { offRouteStep, ON_ROUTE, rerouteAllowed, type OffRouteState } from '@/lib/driver/reroute';
import { isNight, type CameraMode, type ThemeChoice } from '@/lib/driver/view';
import { useVoice } from '@/lib/driver/voice';
import type { LatLng } from '@/lib/map/cities';
import { baghdadClock } from '@/lib/parent/status';
import { getBrowserSupabase } from '@/lib/supabase/client';
import type { RoadReportKind } from '@/types/database';
import { HoldButton } from './HoldButton';

/** No route (or only the saved one): ask again at most this often. */
const RETRY_MS = 20_000;
/** "Back onto the planned road" aims this far along the old route from the last place the bus was on it. */
const REJOIN_AHEAD_M = 400;
/** A saved route is used offline for at most this long. */
const SAVED_ROUTE_MS = 6 * 3_600_000;
const CAMERA_KEY = 'rega-nav-camera';
const THEME_KEY = 'rega-nav-theme';

interface Fix extends LatLng {
  accuracy: number | null;
  heading: number | null;
  speed: number | null;
  /** When the phone measured it (ms). */
  at: number;
}

export interface NavStop extends LatLng {
  id: string;
  name: string;
  order: number;
}

type RouteState = 'loading' | 'ok' | 'rerouting' | 'failed' | 'saved';
type ServerRoute = NavRoute & { choice?: 'rejoin' | 'direct' | null; avoided?: number };

function readChoice<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return allowed.find((a) => a === v) ?? fallback;
  } catch {
    return fallback;
  }
}
function saveChoice(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private mode: the choice lasts until the screen closes.
  }
}

/** The arrow for an OpenRouteService turn type (physical left/right, the same in Kurdish and Arabic). */
function TurnIcon({ type, className }: { type: number; className?: string }) {
  const Icon =
    type === 0 || type === 2 ? CornerUpLeft
    : type === 1 || type === 3 ? CornerUpRight
    : type === 4 || type === 12 ? ArrowLeft
    : type === 5 || type === 13 ? ArrowRight
    : type === 7 || type === 8 ? RotateCw
    : type === 9 ? RotateCcw
    : type === 10 ? Flag
    : ArrowUp;
  return <Icon aria-hidden className={className} strokeWidth={2.4} />;
}

/** Engine memory between GPS points (not drawn; kept in a ref). */
interface Engine {
  off: OffRouteState;
  arrival: ArrivalState;
  /** When new routes were asked (for the loop limit). */
  asks: number[];
  lastAsk: number;
  /** The last place (metres along the route) where the bus was ON the route. */
  lastOnAlong: number | null;
}

/**
 * In-app turn-by-turn navigation to the next stop (navigation master prompt, owner 2026-12-13).
 * Visual first: voice is off until the driver turns it on. Heading-up or north-up map, day / night
 * colours (by the sun, or chosen). Trusted GPS points only (useGps), the bus marker glides between them.
 * Reroute only after a real deviation (3 points over 6 s while moving), at most 4 new routes in 3 minutes,
 * comparing "back onto the planned road" with "quickest from here" by road time. Arrival is suggested
 * when the bus waits at the home; the driver still taps (and that tap is checked near the home on the
 * phone AND in the database). The last route is kept on the phone for when the internet drops.
 */
export function NavScreen({
  tripId,
  fix,
  stop,
  total,
  stopsLeft,
  doneLabel,
  doneLocked,
  absentLabel,
  onDone,
  onAbsent,
  onClose,
  school,
  onCheckOrder,
  externalHref,
  externalLabel,
  problem,
}: {
  tripId: string;
  fix: Fix | null;
  stop: NavStop;
  total: number;
  stopsLeft: number;
  doneLabel: string;
  /** Why "Picked up" / "Dropped off" is locked (the bus is not near the home yet); null = allowed. */
  doneLocked: string | null;
  absentLabel: string;
  onDone: () => void;
  onAbsent: () => void;
  onClose: () => void;
  school: LatLng | null;
  /** "Find a quicker stop order" (the trip screen shows the suggestion; nothing changes without the driver). */
  onCheckOrder: (() => void) | null;
  externalHref: string;
  externalLabel: string;
  /** GPS or internet trouble, shown under the turn banner. */
  problem: string | null;
}) {
  const t = useTranslations('driver.nav');
  const td = useTranslations('driver');
  const locale = useLocale();
  const voice = useVoice(locale);
  const supabase = useMemo(() => getBrowserSupabase(), []);
  const now = useTicker(5000);

  const [route, setRoute] = useState<ServerRoute | null>(null);
  const prepared = useMemo<PreparedRoute | null>(() => (route ? prepare(route) : null), [route]);
  const [routeState, setRouteState] = useState<RouteState>('loading');
  const [view, setView] = useState<{ p: Progress | null; arrived: boolean }>({ p: null, arrived: false });
  const [follow, setFollow] = useState(true);
  const [overview, setOverview] = useState(false);
  const [mode, setModeState] = useState<CameraMode>(() => readChoice(CAMERA_KEY, ['heading', 'north'] as const, 'heading'));
  const [theme, setThemeState] = useState<ThemeChoice>(() => readChoice(THEME_KEY, ['auto', 'day', 'night'] as const, 'auto'));
  const [infoOpen, setInfoOpen] = useState(false);
  const [blocked, setBlocked] = useState<LatLng[]>([]);
  const [report, setReport] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  const engine = useRef<Engine>({ off: ON_ROUTE, arrival: NOT_ARRIVED, asks: [], lastAsk: 0, lastOnAlong: null });
  const spoken = useRef(new Set<string>());
  const asking = useRef<AbortController | null>(null);
  const savedKey = `rega-nav:${tripId}:${stop.id}`;

  const setMode = useCallback((next: CameraMode) => {
    setModeState(next);
    saveChoice(CAMERA_KEY, next);
  }, []);
  const setTheme = (next: ThemeChoice) => {
    setThemeState(next);
    saveChoice(THEME_KEY, next);
  };

  // The turn banner and the bottom card set where the map buttons may go.
  const rootRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = rootRef.current;
    const top = topRef.current;
    const bottom = bottomRef.current;
    if (!root || !top || !bottom) return;
    const measure = () => {
      root.style.setProperty('--nav-top', `${top.getBoundingClientRect().bottom + 12}px`);
      root.style.setProperty('--nav-bottom', `${bottom.getBoundingClientRect().height + 12}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(top);
    observer.observe(bottom);
    return () => observer.disconnect();
  }, []);

  /** Ask our server for a road route (it checks the trip, the stop, and avoids blocked roads). */
  const ask = useCallback(
    async (from: LatLng, why: 'loading' | 'rerouting', rejoin: LatLng | null) => {
      const e = engine.current;
      e.lastAsk = Date.now();
      if (why === 'rerouting') e.asks = [...e.asks, Date.now()].slice(-8);
      asking.current?.abort();
      const controller = new AbortController();
      asking.current = controller;
      setRouteState(why);
      try {
        const response = await fetch(`/api/trips/${tripId}/directions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ from: { lat: from.lat, lng: from.lng }, stopId: stop.id, ...(rejoin ? { rejoin } : {}) }),
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(String(response.status));
        const fresh = (await response.json()) as ServerRoute;
        spoken.current.clear();
        e.off = ON_ROUTE;
        e.lastOnAlong = null;
        setRoute(fresh);
        setRouteState('ok');
        void set(savedKey, { at: Date.now(), route: fresh }).catch(() => undefined);
      } catch (error) {
        if (controller.signal.aborted && error instanceof DOMException) return;
        // No internet or no route now: use the route saved on this phone for this stop, if there is one.
        const saved = await get<{ at: number; route: ServerRoute }>(savedKey).catch(() => undefined);
        if (saved && Date.now() - saved.at < SAVED_ROUTE_MS) {
          setRoute((current) => current ?? saved.route);
          setRouteState('saved');
        } else {
          setRouteState((current) => (current === 'rerouting' ? 'ok' : 'failed'));
        }
      }
    },
    [tripId, stop.id, savedKey],
  );

  // A fresh route for each new stop, as soon as there is a GPS point.
  const askedFor = useRef<string | null>(null);
  const haveFix = fix !== null;
  useEffect(() => {
    if (!fix || askedFor.current === stop.id) return;
    askedFor.current = stop.id;
    engine.current = { off: ON_ROUTE, arrival: NOT_ARRIVED, asks: engine.current.asks, lastAsk: 0, lastOnAlong: null };
    setRoute(null);
    setView({ p: null, arrived: false });
    void ask(fix, 'loading', null);
    // Only when the stop changes or the first fix arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stop.id, haveFix]);

  // Blocked roads reported on this route (drawn on the map; the server already routes around them).
  // Read again after the driver reports one (`blockedRound`).
  const [blockedRound, setBlockedRound] = useState(0);
  useEffect(() => {
    let alive = true;
    void supabase.rpc('driver_road_reports', { p_trip_id: tripId }).then(({ data }) => {
      if (alive) setBlocked((data ?? []).map((r) => ({ lat: r.lat, lng: r.lng })));
    });
    return () => {
      alive = false;
    };
  }, [supabase, tripId, blockedRound]);

  // Every trusted GPS point: progress, arrival, and (only after a real deviation) a new route.
  useEffect(() => {
    if (!fix) return;
    const e = engine.current;
    const due = Date.now() - e.lastAsk > RETRY_MS;
    if ((routeState === 'failed' || routeState === 'saved') && due && navigator.onLine) {
      void ask(fix, 'loading', null);
    }
    if (!prepared) return;
    const p = progress(prepared, fix, view.p);
    e.arrival = arrivalStep(e.arrival, { at: fix, accuracy: fix.accuracy, speed: fix.speed, time: fix.at }, stop);
    if (p.off < 30) e.lastOnAlong = p.along;
    if (!e.arrival.arrived && routeState !== 'rerouting' && routeState !== 'loading') {
      const step = offRouteStep(e.off, { off: p.off, accuracy: fix.accuracy, speed: fix.speed, at: fix.at });
      e.off = step.state;
      if (step.off && navigator.onLine && rerouteAllowed(e.asks, Date.now()).ok) {
        const rejoin = e.lastOnAlong !== null ? pointAhead(prepared, e.lastOnAlong, REJOIN_AHEAD_M) : null;
        void ask(fix, 'rerouting', rejoin);
      }
    }
    setView({ p, arrived: e.arrival.arrived });
    // Runs on every new GPS point (and when a new route arrives).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fix, prepared]);

  const { p, arrived } = view;
  const next = p?.next ?? null;
  const turnText = (type: number, exit: number | null) =>
    type === 7 && exit ? t('exit', { n: exit }) : t(`step.${Math.min(13, Math.max(0, type))}` as 'step.0');
  const distText = (m: number) => {
    const r = roundMetres(m);
    return r.unit === 'm' ? t('metres', { m: r.value }) : t('km', { km: r.value });
  };
  const farText = p ? distText(p.toNext) : '';

  // Voice (only when the driver turned it on): each turn about 300 m before and right at it; arrival once.
  useEffect(() => {
    if (!p) return;
    if (arrived) {
      if (!spoken.current.has('arrive')) {
        spoken.current.add('arrive');
        voice.speak(t('arrived', { number: stop.order }));
      }
      return;
    }
    if (!next) return;
    const band = p.toNext <= 60 ? 'now' : p.toNext <= 350 ? 'soon' : null;
    const key = `${next.start}:${band}`;
    if (!band || spoken.current.has(key)) return;
    spoken.current.add(key);
    const words = turnText(next.type, next.exit) + (next.name ? ` · ${next.name}` : '');
    voice.speak(band === 'now' ? words : t('inDistance', { distance: farText, turn: words }));
    // Speak when the distance band changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p, arrived]);

  async function sendReport(kind: RoadReportKind) {
    if (!fix) return;
    setReport('sending');
    const { error } = await supabase.rpc('driver_report_road', { p_trip_id: tripId, p_lat: fix.lat, p_lng: fix.lng, p_kind: kind });
    if (error) {
      setReport('failed');
      return;
    }
    setReport('sent');
    navigator.vibrate?.(40);
    setBlockedRound((n) => n + 1);
    // The server now routes around it: ask for a new route (counts towards the loop limit).
    if (rerouteAllowed(engine.current.asks, Date.now()).ok) void ask(fix, 'rerouting', null);
  }

  const minutes = p ? Math.max(1, Math.round(p.secondsLeft / 60)) : null;
  const arriveAt = p && fix ? baghdadClock(new Date(fix.at + p.secondsLeft * 1000)) : null;
  const kmh = fix?.speed !== null && fix?.speed !== undefined ? Math.round(fix.speed * 3.6) : null;
  const quality = gpsQuality(fix, now);
  const night = isNight(theme, new Date(now), fix ?? stop);
  const qualityDot = quality === 'good' ? 'bg-[var(--ok)]' : quality === 'fair' ? 'bg-[var(--warn)]' : 'bg-[var(--danger)]';
  const qualityWord = t(`gpsQuality.${quality}`);
  const routeWord =
    routeState === 'saved' ? t('routeSaved') : route?.choice === 'rejoin' ? t('routeRejoin') : route ? t('routeDirect') : '—';

  const control = 'grid size-12 place-items-center rounded-full border border-line-2 bg-card text-ink shadow-[var(--shadow-card)]';
  const segment = (on: boolean) =>
    `min-h-12 flex-1 rounded-full px-3 text-sm font-medium ${on ? 'bg-ink text-app' : 'border border-line-2 bg-card text-ink'}`;

  return (
    <div ref={rootRef} className="fixed inset-0 z-50 overflow-hidden bg-app" role="dialog" aria-modal="true" aria-label={t('title')}>
      <NavMap
        school={school}
        bus={fix ? { lat: fix.lat, lng: fix.lng, heading: fix.heading, speed: fix.speed } : null}
        line={route?.line ?? null}
        stop={stop}
        follow={follow && !overview}
        overview={overview}
        mode={mode}
        dark={night}
        blocked={blocked}
        onUserMove={() => setFollow(false)}
        onFollow={() => {
          setOverview(false);
          setFollow(true);
        }}
        onModeChange={setMode}
      />

      {/* Next turn */}
      <div ref={topRef} className="absolute inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] overflow-hidden rounded-[1.5rem] bg-accent text-on-accent" aria-live="polite">
        <div className="flex items-center gap-3 p-3.5">
          <span className="grid size-14 flex-none place-items-center rounded-2xl bg-[color-mix(in_srgb,var(--on-accent)_16%,transparent)]">
            <TurnIcon type={arrived ? 10 : (next?.type ?? 6)} className="size-8" />
          </span>
          <div className="min-w-0">
            {arrived ? (
              <p className="disp text-[1.75rem]">{t('arrived', { number: stop.order })}</p>
            ) : routeState === 'loading' && !route ? (
              <p className="text-base">{t('loading')}</p>
            ) : routeState === 'failed' && !route ? (
              <p className="text-sm">{t('noRoute', { app: externalLabel })}</p>
            ) : next ? (
              <>
                <p className="disp num text-[2rem]">{farText}</p>
                <p className="truncate text-sm">
                  {turnText(next.type, next.exit)}
                  {next.name ? (
                    <>
                      {' · '}
                      <bdi>{next.name}</bdi>
                    </>
                  ) : null}
                </p>
              </>
            ) : (
              <p className="text-base">{t('step.6')}</p>
            )}
          </div>
        </div>
        {p?.then && !arrived ? (
          <div className="flex items-center gap-2 border-t border-[color-mix(in_srgb,var(--on-accent)_22%,transparent)] px-4 py-2 text-xs text-[color-mix(in_srgb,var(--on-accent)_85%,transparent)]">
            {t('then')} <TurnIcon type={p.then.type} className="size-4" /> {turnText(p.then.type, p.then.exit)}
          </div>
        ) : null}
        {problem ? <p className="bg-[var(--danger)] px-4 py-2 text-xs font-medium text-[var(--on-danger)]" role="alert">{problem}</p> : null}
        {routeState === 'rerouting' ? <p className="px-4 pb-2.5 text-xs text-[color-mix(in_srgb,var(--on-accent)_85%,transparent)]">{t('rerouting')}</p> : null}
        {routeState === 'saved' ? <p className="px-4 pb-2.5 text-xs text-[color-mix(in_srgb,var(--on-accent)_85%,transparent)]">{t('offlineRoute')}</p> : null}
      </div>

      {/* Speed, GPS, and the two view buttons (the map's own buttons are on the other side) */}
      <div className="absolute start-3 top-[var(--nav-top,11rem)] flex flex-col items-start gap-2.5">
        {kmh !== null ? (
          <div className="grid size-14 place-items-center rounded-full border-[3px] border-ink bg-card text-center leading-none">
            <span className="disp num text-lg">{kmh}</span>
            <span className="text-[0.55rem] text-muted">{t('kmh')}</span>
          </div>
        ) : null}
        <span className="flex h-8 items-center gap-1.5 rounded-full border border-line-2 bg-card px-2.5 text-xs font-medium" role="status">
          <span aria-hidden className={`size-2 rounded-full ${qualityDot}`} />
          {t('gpsShort')}
          {fix?.accuracy != null && quality !== 'lost' ? <span className="num">{t('accuracy', { m: Math.round(fix.accuracy) })}</span> : qualityWord}
        </span>
        <button
          type="button"
          className={control}
          onClick={() => setMode(mode === 'heading' ? 'north' : 'heading')}
          aria-label={mode === 'heading' ? t('northUp') : t('headingUp')}
          title={mode === 'heading' ? t('northUp') : t('headingUp')}
        >
          {mode === 'heading' ? <Compass aria-hidden className="size-5" /> : <Navigation2 aria-hidden className="size-5" />}
        </button>
        <button type="button" className={control} onClick={() => setOverview((o) => !o)} aria-pressed={overview} aria-label={t('overview')} title={t('overview')}>
          <MapIcon aria-hidden className="size-5" />
        </button>
      </div>

      {/* Next stop, trip info, and the two big buttons */}
      <div
        ref={bottomRef}
        className="absolute inset-x-0 bottom-0 flex max-h-[70dvh] flex-col gap-3 overflow-y-auto rounded-t-[1.75rem] border-t border-line bg-app px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]"
      >
        <div className="flex items-center gap-3">
          <span className="stop-number size-12 text-[1.4rem]" data-tone="lime" aria-hidden>
            {stop.order}
          </span>
          <div className="min-w-0 flex-1">
            <p className="lab truncate">
              {t('toStop', { number: stop.order, total })} · {stop.name}
            </p>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="disp text-[2.25rem]">{minutes !== null ? t('min', { min: minutes }) : '—'}</span>
              {p && arriveAt ? (
                <span className="num text-sm text-muted">
                  {distText(p.left)} · {arriveAt}
                </span>
              ) : null}
            </div>
          </div>
          <button type="button" onClick={onClose} className="grid size-12 flex-none place-items-center rounded-full border border-line-2 bg-card" aria-label={t('close')}>
            <X aria-hidden className="size-5" />
          </button>
        </div>

        {arrived ? (
          <p className="flex items-start gap-2 rounded-2xl bg-lime px-3 py-2.5 text-sm font-medium text-[var(--on-lime)]" role="status">
            <Flag aria-hidden className="mt-0.5 size-4 flex-none" />
            {t('arrivedHint', { number: stop.order, status: doneLabel })}
          </p>
        ) : null}

        <div className="grid grid-cols-2 gap-3 [&_.btn]:px-3">
          <HoldButton
            label={absentLabel}
            holdHint={td('hold.hint')}
            holdingLabel={(s) => td('hold.keep', { seconds: s })}
            tapHint={td('hold.tap')}
            icon={<UserX aria-hidden className="size-5" />}
            onConfirm={onAbsent}
          />
          <Button
            variant="ok"
            size="driver"
            disabled={doneLocked !== null}
            onClick={onDone}
            icon={doneLocked !== null ? <Lock aria-hidden className="size-5" /> : <UserCheck aria-hidden className="size-5 text-[var(--ok)]" />}
            className="[&>span]:whitespace-nowrap"
          >
            {doneLabel}
          </Button>
        </div>
        {doneLocked ? (
          <p className="-mt-1 flex items-start gap-2 text-sm text-muted" role="status">
            <MapPin aria-hidden className="mt-0.5 size-4 flex-none" />
            {doneLocked}
          </p>
        ) : null}

        {/* Trip info (dropdown) */}
        <button
          type="button"
          onClick={() => setInfoOpen((o) => !o)}
          aria-expanded={infoOpen}
          aria-controls="nav-info"
          className="flex min-h-12 items-center gap-2 rounded-full border border-line-2 bg-card px-4 font-medium"
        >
          <span className="min-w-0 flex-1 text-start">{t('info')}</span>
          <ChevronDown aria-hidden className={`size-5 flex-none transition-transform motion-reduce:transition-none ${infoOpen ? 'rotate-180' : ''}`} />
        </button>
        {infoOpen ? (
          <div id="nav-info" className="flex flex-col gap-4">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted">{t('speed')}</dt>
              <dd className="num">{kmh !== null ? `${kmh} ${t('kmh')}` : '—'}</dd>
              <dt className="text-muted">{t('gpsShort')}</dt>
              <dd>
                {qualityWord}
                {fix?.accuracy != null ? (
                  <>
                    {' · '}
                    <span className="num">{t('accuracy', { m: Math.round(fix.accuracy) })}</span>
                  </>
                ) : null}
              </dd>
              <dt className="text-muted">{t('road')}</dt>
              <dd className="truncate">{p?.road ? <bdi>{p.road}</bdi> : t('roadUnknown')}</dd>
              <dt className="text-muted">{t('toThisStop')}</dt>
              <dd className="num">{p && minutes !== null && arriveAt ? `${distText(p.left)} · ${t('min', { min: minutes })} · ${arriveAt}` : '—'}</dd>
              <dt className="text-muted">{t('stopsLeft')}</dt>
              <dd className="num">{t('stopsLeftValue', { left: stopsLeft, total })}</dd>
              <dt className="text-muted">{t('routeLabel')}</dt>
              <dd>{routeWord}</dd>
              {blocked.length > 0 ? (
                <>
                  <dt className="text-muted">{t('blockedAvoided')}</dt>
                  <dd className="num">{blocked.length}</dd>
                </>
              ) : null}
            </dl>

            <fieldset className="flex flex-col gap-2">
              <legend className="lab mb-1">{t('camera')}</legend>
              <div className="flex gap-2">
                <button type="button" className={segment(mode === 'heading')} aria-pressed={mode === 'heading'} onClick={() => setMode('heading')}>
                  {t('headingUp')}
                </button>
                <button type="button" className={segment(mode === 'north')} aria-pressed={mode === 'north'} onClick={() => setMode('north')}>
                  {t('northUp')}
                </button>
              </div>
            </fieldset>
            <fieldset className="flex flex-col gap-2">
              <legend className="lab mb-1">{t('colours')}</legend>
              <div className="flex gap-2">
                {(['auto', 'day', 'night'] as const).map((choice) => (
                  <button key={choice} type="button" className={segment(theme === choice)} aria-pressed={theme === choice} onClick={() => setTheme(choice)}>
                    {t(`theme.${choice}`)}
                  </button>
                ))}
              </div>
            </fieldset>
            <fieldset className="flex flex-col gap-2">
              <legend className="lab mb-1">{t('voice')}</legend>
              <div className="flex gap-2">
                <button type="button" className={segment(!voice.on)} aria-pressed={!voice.on} onClick={() => voice.on && voice.toggle()}>
                  {t('voiceOffShort')}
                </button>
                <button type="button" className={segment(voice.on)} aria-pressed={voice.on} onClick={() => !voice.on && voice.toggle()}>
                  {t('voiceOnShort')}
                </button>
              </div>
              {voice.on && !voice.available ? <p className="text-xs text-muted">{t('voiceMissing')}</p> : null}
            </fieldset>

            <div className="flex flex-col gap-2">
              <p className="lab">{t('report')}</p>
              <div className="grid grid-cols-2 gap-2">
                <Button variant="secondary" size="md" disabled={!fix || report === 'sending'} onClick={() => void sendReport('blocked')} icon={<OctagonX aria-hidden className="size-4" />}>
                  {t('reportBlocked')}
                </Button>
                <Button variant="secondary" size="md" disabled={!fix || report === 'sending'} onClick={() => void sendReport('works')} icon={<Construction aria-hidden className="size-4" />}>
                  {t('reportWorks')}
                </Button>
              </div>
              {report === 'sent' ? <p className="text-xs text-muted" role="status">{t('reportSent')}</p> : null}
              {report === 'failed' ? <p className="text-xs text-[var(--danger)]" role="alert">{t('reportFailed')}</p> : null}
            </div>

            {onCheckOrder ? (
              <Button variant="secondary" size="md" block onClick={onCheckOrder} icon={<ListOrdered aria-hidden className="size-4" />}>
                {td('order.button')}
              </Button>
            ) : null}
            <a href={externalHref} target="_blank" rel="noopener noreferrer" className="text-center text-xs text-muted underline underline-offset-4">
              {t('external', { app: externalLabel })}
            </a>
          </div>
        ) : null}
      </div>
    </div>
  );
}
