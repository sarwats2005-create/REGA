'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowLeft, ArrowRight, ArrowUp, CornerUpLeft, CornerUpRight, Flag, Locate, Lock, Map as MapIcon, MapPin, RotateCcw, RotateCw, UserCheck, UserX, Volume2, VolumeX, X } from 'lucide-react';
import { NavMap } from '@/components/map/NavMap';
import { Button } from '@/components/ui/Button';
import { progress, roundMetres, type NavRoute } from '@/lib/driver/nav';
import { useVoice } from '@/lib/driver/voice';
import type { LatLng } from '@/lib/map/cities';
import { baghdadClock } from '@/lib/parent/status';
import { HoldButton } from './HoldButton';

/** Off the route line by more than this (twice in a row): ask for a new route. */
const OFF_ROUTE_M = 60;
const REROUTE_GAP_MS = 20_000;
const ARRIVED_M = 40;

interface Fix extends LatLng {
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

/**
 * In-app turn-by-turn navigation to the next stop (Uber style). The driver never leaves Rêga Bus,
 * so the GPS keeps going to parents. Road route from our server (OpenRouteService); a new route when
 * the bus leaves it; turns spoken in the phone's voice when it has one for the app's language.
 */
export function NavScreen({
  tripId,
  fix,
  stop,
  total,
  doneLabel,
  doneLocked,
  absentLabel,
  onDone,
  onAbsent,
  onClose,
  externalHref,
  externalLabel,
  problem,
}: {
  tripId: string;
  fix: Fix | null;
  stop: NavStop;
  total: number;
  doneLabel: string;
  /** Why "Picked up" / "Dropped off" is locked (the bus is not near the home yet); null = allowed. */
  doneLocked: string | null;
  absentLabel: string;
  onDone: () => void;
  onAbsent: () => void;
  onClose: () => void;
  externalHref: string;
  externalLabel: string;
  /** GPS or internet trouble, shown under the turn banner. */
  problem: string | null;
}) {
  const t = useTranslations('driver.nav');
  const td = useTranslations('driver');
  const locale = useLocale();
  const voice = useVoice(locale);
  const [route, setRoute] = useState<NavRoute | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'rerouting' | 'failed'>('loading');
  const [follow, setFollow] = useState(true);
  const [overview, setOverview] = useState(false);
  const lastAsk = useRef(0);
  const offCount = useRef(0);
  const spoken = useRef(new Set<string>());
  const haveFix = fix !== null;

  async function ask(from: LatLng, why: 'loading' | 'rerouting') {
    lastAsk.current = Date.now();
    setState(why);
    try {
      const response = await fetch(`/api/trips/${tripId}/directions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: { lat: from.lat, lng: from.lng }, to: { lat: stop.lat, lng: stop.lng } }),
      });
      if (!response.ok) throw new Error(String(response.status));
      const fresh = (await response.json()) as NavRoute;
      spoken.current.clear();
      offCount.current = 0;
      setRoute(fresh);
      setState('ok');
    } catch {
      setState('failed');
    }
  }

  // A route for each new stop, as soon as there is a GPS fix.
  const askedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!fix || askedFor.current === stop.id) return;
    askedFor.current = stop.id;
    setRoute(null);
    void ask(fix, 'loading');
    // Only when the stop changes or the first fix arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stop.id, haveFix]);

  const p = useMemo(() => (route && fix ? progress(route, fix) : null), [route, fix]);

  // Off the route twice in a row: new route (at most every 20 s). Failed: try again every 20 s.
  useEffect(() => {
    if (!fix) return;
    const due = Date.now() - lastAsk.current > REROUTE_GAP_MS;
    if (state === 'failed' && due) {
      void ask(fix, 'loading');
      return;
    }
    if (!p) return;
    offCount.current = p.off > OFF_ROUTE_M ? offCount.current + 1 : 0;
    if (offCount.current >= 2 && due) void ask(fix, 'rerouting');
    // Runs on every new GPS fix.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fix]);

  const arrived = p !== null && p.left < ARRIVED_M;
  const next = p?.next ?? null;
  const turnText = (type: number, exit: number | null) =>
    type === 7 && exit ? t('exit', { n: exit }) : t(`step.${Math.min(13, Math.max(0, type))}` as 'step.0');
  const far = p ? roundMetres(p.toNext) : null;
  const farText = far ? (far.unit === 'm' ? t('metres', { m: far.value }) : t('km', { km: far.value })) : '';

  // Speak each turn twice: about 300 m before, and right at it.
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

  const minutes = p ? Math.max(1, Math.round(p.secondsLeft / 60)) : null;
  const left = p ? roundMetres(p.left) : null;
  const arriveAt = p && fix ? baghdadClock(new Date(fix.at + p.secondsLeft * 1000)) : null;
  const kmh = fix?.speed !== null && fix?.speed !== undefined ? Math.round(fix.speed * 3.6) : null;

  const control = 'grid size-12 place-items-center rounded-full border border-line-2 bg-card text-ink shadow-[var(--shadow-card)]';

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-app" role="dialog" aria-modal="true" aria-label={t('title')}>
      <NavMap
        bus={fix ? { lat: fix.lat, lng: fix.lng, heading: fix.heading } : null}
        line={route?.line ?? null}
        stop={stop}
        follow={follow && !overview}
        overview={overview}
        onUserMove={() => setFollow(false)}
      />

      {/* Next turn */}
      <div className="absolute inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] overflow-hidden rounded-[1.5rem] bg-accent text-on-accent" aria-live="polite">
        <div className="flex items-center gap-3 p-3.5">
          <span className="grid size-14 flex-none place-items-center rounded-2xl bg-[color-mix(in_srgb,var(--on-accent)_16%,transparent)]">
            <TurnIcon type={arrived ? 10 : (next?.type ?? 6)} className="size-8" />
          </span>
          <div className="min-w-0">
            {arrived ? (
              <p className="disp text-[1.75rem]">{t('arrived', { number: stop.order })}</p>
            ) : state === 'loading' && !route ? (
              <p className="text-base">{t('loading')}</p>
            ) : state === 'failed' && !route ? (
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
        {state === 'rerouting' ? <p className="px-4 pb-2.5 text-xs text-[color-mix(in_srgb,var(--on-accent)_85%,transparent)]">{t('rerouting')}</p> : null}
      </div>

      {/* Speed and map buttons */}
      {kmh !== null ? (
        <div className="absolute start-3 top-44 grid size-14 place-items-center rounded-full border-[3px] border-ink bg-card text-center leading-none">
          <span className="disp num text-lg">{kmh}</span>
          <span className="text-[0.55rem] text-muted">{t('kmh')}</span>
        </div>
      ) : null}
      <div className="absolute end-3 top-44 flex flex-col gap-2.5">
        <button type="button" className={control} onClick={voice.toggle} aria-pressed={voice.on} aria-label={voice.on ? t('voiceOff') : t('voiceOn')}>
          {voice.on ? <Volume2 aria-hidden className="size-5" /> : <VolumeX aria-hidden className="size-5" />}
        </button>
        <button
          type="button"
          className={control}
          onClick={() => setOverview((o) => !o)}
          aria-pressed={overview}
          aria-label={t('overview')}
        >
          <MapIcon aria-hidden className="size-5" />
        </button>
        {!follow || overview ? (
          <button
            type="button"
            className={control}
            onClick={() => {
              setOverview(false);
              setFollow(true);
            }}
            aria-label={t('follow')}
          >
            <Locate aria-hidden className="size-5" />
          </button>
        ) : null}
      </div>

      {/* Next stop and the two big buttons */}
      <div className="absolute inset-x-0 bottom-0 flex flex-col gap-3 rounded-t-[1.75rem] border-t border-line bg-app px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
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
              {left && arriveAt ? (
                <span className="num text-sm text-muted">
                  {left.unit === 'm' ? t('metres', { m: left.value }) : t('km', { km: left.value })} · {arriveAt}
                </span>
              ) : null}
            </div>
          </div>
          <button type="button" onClick={onClose} className="grid size-12 flex-none place-items-center rounded-full border border-line-2 bg-card" aria-label={t('close')}>
            <X aria-hidden className="size-5" />
          </button>
        </div>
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
        <a href={externalHref} target="_blank" rel="noopener noreferrer" className="text-center text-xs text-muted underline underline-offset-4">
          {t('external', { app: externalLabel })}
        </a>
      </div>
    </div>
  );
}
