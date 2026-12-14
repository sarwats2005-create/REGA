'use client';

import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ArrowDownUp, ChevronDown, CircleCheck, ListOrdered, Lock, MapPin, Navigation, School, Square, UserCheck, UserX } from 'lucide-react';
import { DriverMap, type DriverMapStop } from '@/components/map/DriverMap';
import { Button } from '@/components/ui/Button';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Card } from '@/components/ui/Card';
import { Notice } from '@/components/ui/Notice';
import { Pill } from '@/components/ui/Pill';
import { Sheet } from '@/components/ui/Sheet';
import { EmptyState } from '@/components/ui/States';
import { useRouter } from '@/i18n/navigation';
import { distanceKm, insideSchoolZone, navigateUrl, nearHome, nearSchool, SCHOOL_STAY_MS } from '@/lib/driver/geo';
import { useGps, useNavApp, useOnline, useOutbox, usePausedFor, useTicker, useWakeLock } from '@/lib/driver/hooks';
import { cancel, clearFailed, enqueue, pendingFor, releaseWaiting, type DriverEndReason } from '@/lib/driver/queue';
import type { LatLng } from '@/lib/map/cities';
import { getBrowserSupabase } from '@/lib/supabase/client';
import type { RouteType, TripEventType } from '@/types/database';
import { NavAppChoice } from '../../DriverRoutes';
import { DriverReminder } from './DriverReminder';
import { HoldButton } from './HoldButton';
import { NavScreen } from './NavScreen';

export interface TripStop {
  studentId: string;
  name: string;
  note: string;
  order: number;
  lat: number | null;
  lng: number | null;
  last: TripEventType | null;
}

interface Mark {
  type: TripEventType;
  /** Set while the tap can still be undone (not yet sent). */
  eventId: string | null;
  until: number;
}

/** Bus position every 3 s (master prompt §6; the database keeps one per 1.5 s, migration 0024). */
const POSITION_EVERY_MS = 3000;
const UNDO_MS = 10_000;
const GPS_LOST_MS = 30_000;
const TICK_EVERY_MS = 15_000;
/** Read the stop list again this often while the trip runs (new home pins). */
const STOPS_EVERY_MS = 120_000;
const STOPS_MIN_GAP_MS = 30_000;
/** GPS points less precise than this are not sent (they make the bus jump on parents' maps). */
const MAX_ACCURACY_M = 100;
/** Off the screen at least this long: tell the driver that parents could not see the bus. */
const PAUSED_NOTICE_MS = 20_000;

type OrderCheck =
  | { state: 'checking' }
  | { state: 'none' }
  | { state: 'failed' }
  | { state: 'ready'; order: string[]; savedSeconds: number };

/** Read the clock only inside taps (not while drawing the screen). */
const undoDeadline = () => Date.now() + UNDO_MS;

/**
 * The driver's trip screen: live GPS (trusted points, sent every 3 s), the screen kept on, the next stop
 * with Navigate, Picked up / Absent / Dropped off with a 10-second Undo, and End trip.
 * Everything goes through the phone's outbox, so nothing is lost without internet.
 * "Find a quicker stop order" only SUGGESTS: nothing changes until the driver accepts (saved on the trip,
 * the school admin sees it).
 */
export function DriverTrip({
  tripId,
  routeType,
  finished,
  stops,
  fallbackCenter,
  orderSavedSeconds,
  school,
}: {
  tripId: string;
  routeType: RouteType;
  finished: boolean;
  stops: TripStop[];
  fallbackCenter: LatLng;
  /** The driver accepted a new stop order on this trip (seconds it saves); null = the planned order. */
  orderSavedSeconds: number | null;
  /** The school's pin (migration 0025): shown on the maps, used for "Arrived at school". Null while not set. */
  school: LatLng | null;
}) {
  const t = useTranslations('driver');
  const tc = useTranslations('common');
  const supabase = useMemo(() => getBrowserSupabase(), []);
  const router = useRouter();
  const [ended, setEnded] = useState(finished);
  const { fix, problem } = useGps(!ended);
  useWakeLock(!ended);
  const online = useOnline();
  const navApp = useNavApp();
  const now = useTicker(1000);
  const outbox = useOutbox(supabase);
  const { refresh } = outbox;
  const { pausedMs, clear: clearPaused } = usePausedFor(!ended, PAUSED_NOTICE_MS);
  const [saveFailed, setSaveFailed] = useState(false);

  const [marks, setMarks] = useState<Record<string, Mark>>(() =>
    Object.fromEntries(stops.flatMap((s) => (s.last ? [[s.studentId, { type: s.last, eventId: null, until: 0 }]] : []))),
  );
  const [selected, setSelected] = useState<string | null>(null);
  /** Set while the End is being saved, so the automatic finish never queues it twice. */
  const ending = useRef(false);
  const [zoneSince, setZoneSince] = useState<number | null>(null);
  /** In-app turn-by-turn navigation (stays open from stop to stop until closed). */
  const [navOpen, setNavOpen] = useState(false);
  const lastSent = useRef(0);
  const [orderCheck, setOrderCheck] = useState<OrderCheck | null>(null);
  const [orderSaving, setOrderSaving] = useState(false);
  const [restored, setRestored] = useState(false);
  const waiting = outbox.items?.length ?? 0;

  // After a reload (done once, while drawing, as soon as the outbox has been read): taps still on the
  // phone count as done (Undo still works inside its 10 s), and an "End trip" still waiting to be
  // sent keeps the trip ended here, so GPS does not start again.
  if (!restored && outbox.items !== null) {
    setRestored(true);
    const pending = pendingFor(outbox.items, tripId);
    if (pending.ended) setEnded(true);
    if (pending.taps.length > 0) {
      setMarks((current) => {
        const next = { ...current };
        for (const tap of pending.taps) {
          next[tap.studentId] = { type: tap.type, eventId: tap.id, until: tap.sendAfter };
        }
        return next;
      });
    }
  }

  // Bus position: at most one every 3 seconds, through the outbox. Very imprecise points are skipped.
  useEffect(() => {
    if (!fix || ended || fix.at - lastSent.current < POSITION_EVERY_MS) return;
    if (fix.accuracy !== null && fix.accuracy > MAX_ACCURACY_M) return;
    lastSent.current = fix.at;
    void enqueue({
      id: crypto.randomUUID(),
      kind: 'position',
      tripId,
      lat: fix.lat,
      lng: fix.lng,
      speed: fix.speed,
      heading: fix.heading,
      accuracy: fix.accuracy,
      at: new Date(fix.at).toISOString(),
    })
      .then(refresh)
      // A lost position is not worth an alarm: the next one comes in 3 s.
      .catch(() => undefined);
  }, [fix, ended, tripId, refresh]);

  // Read the stops again (a parent may have moved their home pin): when the driver comes back to
  // the app, and every 2 minutes. Only online; taps waiting in the outbox are kept.
  useEffect(() => {
    if (ended) return;
    let last = Date.now();
    const reload = () => {
      if (!navigator.onLine || document.visibilityState !== 'visible' || Date.now() - last < STOPS_MIN_GAP_MS) return;
      last = Date.now();
      router.refresh();
    };
    const id = window.setInterval(reload, STOPS_EVERY_MS);
    document.addEventListener('visibilitychange', reload);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', reload);
    };
  }, [ended, router]);

  // Every 15 s ask the server to update arrival times and send parents their alerts.
  useEffect(() => {
    if (ended) return;
    const tick = () => {
      if (navigator.onLine) void fetch(`/api/trips/${tripId}/tick`, { method: 'POST' }).catch(() => {});
    };
    const first = window.setTimeout(tick, 3000);
    const id = window.setInterval(tick, TICK_EVERY_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [tripId, ended]);

  const remaining = stops.filter((s) => !marks[s.studentId]);
  const current = remaining.find((s) => s.studentId === selected) ?? remaining[0] ?? null;
  const here = fix ? { lat: fix.lat, lng: fix.lng } : null;
  const target = current && current.lat !== null && current.lng !== null ? { lat: current.lat, lng: current.lng } : null;
  const km = here && target ? distanceKm(here, target) : null;
  const undoable = Object.entries(marks)
    .filter(([, m]) => m.eventId && m.until > now)
    .sort((a, b) => b[1].until - a[1].until)[0];

  // Finishing the trip (owner 2026-12-14, migration 0025): only once every child is marked.
  const allDone = stops.length > 0 && remaining.length === 0;
  const schoolM = school && here ? distanceKm(here, school) * 1000 : null;
  /** Morning: "Arrived at school" works near the school (and always when there is no school pin or no GPS at all). */
  const atSchool = schoolM === null || nearSchool(schoolM, fix?.accuracy ?? null);
  // The 1-minute stay inside the 100 m zone is timed while drawing (like the reload restore above).
  const inZone = routeType === 'morning' && allDone && !ended && schoolM !== null && insideSchoolZone(schoolM);
  if (inZone && zoneSince === null) setZoneSince(now);
  if (!inZone && zoneSince !== null) setZoneSince(null);
  const autoLeftMs = inZone && zoneSince !== null ? Math.max(0, SCHOOL_STAY_MS - (now - zoneSince)) : null;
  /** Afternoon: the last drop-off ends the journey (the database finishes the trip itself), once its Undo is over. */
  const journeyDone = routeType === 'afternoon' && allDone && !undoable && !ended;
  const finish = useEffectEvent((reason: DriverEndReason) => {
    void endTrip(reason);
  });
  useEffect(() => {
    if (autoLeftMs === 0) finish('school_auto');
  }, [autoLeftMs]);
  useEffect(() => {
    if (journeyDone) finish('driver');
  }, [journeyDone]);

  const mapStops: DriverMapStop[] = useMemo(
    () =>
      stops.flatMap((s) =>
        s.lat !== null && s.lng !== null
          ? [{ id: s.studentId, order: s.order, lat: s.lat, lng: s.lng, name: s.name, done: Boolean(marks[s.studentId]) }]
          : [],
      ),
    [stops, marks],
  );

  async function mark(stop: TripStop, type: TripEventType) {
    const eventId = crypto.randomUUID();
    const until = undoDeadline();
    setMarks((current) => ({ ...current, [stop.studentId]: { type, eventId, until } }));
    setSelected(null);
    setSaveFailed(false);
    navigator.vibrate?.(40);
    try {
      await enqueue({
        id: eventId,
        kind: 'event',
        tripId,
        studentId: stop.studentId,
        type,
        lat: fix?.lat ?? null,
        lng: fix?.lng ?? null,
        at: new Date().toISOString(),
        sendAfter: until,
      });
      refresh();
    } catch {
      // The phone could not save the tap: show the stop as not done again, and say so.
      setMarks((current) => {
        if (current[stop.studentId]?.eventId !== eventId) return current;
        const next = { ...current };
        delete next[stop.studentId];
        return next;
      });
      setSaveFailed(true);
    }
  }

  async function undo(studentId: string) {
    const m = marks[studentId];
    if (!m?.eventId) return;
    if (await cancel(m.eventId)) {
      setMarks((current) => {
        const next = { ...current };
        delete next[studentId];
        return next;
      });
      setSelected(studentId);
    }
  }

  async function endTrip(reason: DriverEndReason) {
    if (ending.current) return;
    ending.current = true;
    try {
      await releaseWaiting(tripId);
      await enqueue({ id: crypto.randomUUID(), kind: 'end', tripId, reason });
    } catch {
      ending.current = false;
      setSaveFailed(true);
      return;
    }
    setEnded(true);
    navigator.vibrate?.(60);
    refresh();
  }

  /** Ask the server for a quicker order from real road times (only a suggestion). */
  async function checkOrder() {
    setNavOpen(false);
    if (!fix) return;
    setOrderCheck({ state: 'checking' });
    try {
      const response = await fetch(`/api/trips/${tripId}/order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: { lat: fix.lat, lng: fix.lng } }),
      });
      if (!response.ok) throw new Error(String(response.status));
      const data = (await response.json()) as { order: string[] | null; savedSeconds: number };
      setOrderCheck(data.order ? { state: 'ready', order: data.order, savedSeconds: data.savedSeconds } : { state: 'none' });
    } catch {
      setOrderCheck({ state: 'failed' });
    }
  }

  /** The driver accepts the suggested order (or goes back to the planned one with null). */
  async function saveOrder(order: string[] | null, savedSeconds: number | null) {
    setOrderSaving(true);
    const { error } = await supabase.rpc('driver_set_stop_order', { p_trip_id: tripId, p_order: order, p_saved_s: savedSeconds });
    setOrderSaving(false);
    if (error) {
      setOrderCheck({ state: 'failed' });
      return;
    }
    setOrderCheck(null);
    setSelected(null);
    router.refresh();
  }

  async function okFailed() {
    await clearFailed().catch(() => undefined);
    refresh();
  }

  /** "420 m" close by (rounded to 10 m), "1.2 km" further away. */
  const distanceLabel = (m: number) =>
    m < 1000
      ? t('nav.metres', { m: Math.max(10, Math.round(m / 10) * 10) })
      : t('nav.km', { km: m < 10_000 ? (m / 1000).toFixed(1) : String(Math.round(m / 1000)) });

  const doneCount = stops.length - remaining.length;
  const upNext = remaining.filter((s) => s.studentId !== current?.studentId).slice(0, 2);
  /** Morning: the child gets ON at home. Afternoon: OFF at home. */
  const DONE_TYPE: TripEventType = routeType === 'morning' ? 'picked_up' : 'dropped_off';
  const nameOf = (id: string) => stops.find((s) => s.studentId === id)?.name ?? '';
  const failedHere = outbox.failed.filter((f) => f.tripId === tripId);
  const canCheckOrder = online && fix !== null && remaining.filter((s) => s.lat !== null && s.lng !== null).length >= 3;

  const problems = (
    <>
      {outbox.storageError || saveFailed ? <Notice tone="error">{t('saveFailed')}</Notice> : null}
      {failedHere.length > 0 ? (
        <Notice tone="error">
          <p className="font-semibold">{t('failedTitle', { count: failedHere.length })}</p>
          <p>{t('failedTell')}</p>
          <ul className="mt-1 list-disc ps-5">
            {failedHere.map((f) => (
              <li key={f.id}>{t('markedAs', { name: nameOf(f.studentId), status: t(`events.${f.type}`) })}</li>
            ))}
          </ul>
          <Button variant="secondary" size="md" className="mt-3" onClick={() => void okFailed()}>
            {t('failedOk')}
          </Button>
        </Notice>
      ) : null}
    </>
  );

  if (ended) {
    return (
      <>
        {problems}
        <Card>
          <EmptyState
            icon={<CircleCheck className="size-7" />}
            tone="green"
            title={routeType === 'afternoon' && allDone ? t('journeyFinished') : t('endedTitle')}
            body={routeType === 'afternoon' && allDone ? t('journeyFinishedBody') : t('endedBody', { done: doneCount, total: stops.length })}
            action={
              <ButtonLink href="/driver" size="driver" block>
                {t('backToday')}
              </ButtonLink>
            }
          />
        </Card>
        {waiting > 0 ? <Notice tone="warn">{t('endedWaiting', { count: waiting })}</Notice> : null}
      </>
    );
  }

  const gpsLost = problem === 'unavailable' || (fix !== null && now - fix.at > GPS_LOST_MS);

  const gpsWeak = !gpsLost && fix !== null && fix.accuracy !== null && fix.accuracy > MAX_ACCURACY_M;

  // "Picked up" / "Dropped off" only near the home (owner 2026-12-11). No home pin: nothing to check.
  // No GPS at all on this phone (blocked / not possible): not locked, or the trip could not be done;
  // the red GPS notice already tells the driver and parents see no bus.
  const metres = km !== null ? km * 1000 : null;
  const noGpsAtAll = problem === 'denied' || problem === 'unsupported';
  const doneStatus = t(`events.${DONE_TYPE}`);
  const doneLocked =
    !current || !target || noGpsAtAll
      ? null
      : metres === null || gpsLost
        ? t('near.waiting', { status: doneStatus })
        : nearHome(metres, fix?.accuracy ?? null)
          ? null
          : t('near.closer', { status: doneStatus, distance: distanceLabel(metres) });

  return (
    <>
      {problems}
      <DriverReminder tripId={tripId} />
      {pausedMs !== null ? (
        <Notice
          tone="warn"
          action={
            <Button variant="secondary" size="md" onClick={clearPaused}>
              {tc('close')}
            </Button>
          }
        >
          {t('paused', { minutes: Math.max(1, Math.round(pausedMs / 60_000)) })}
        </Notice>
      ) : null}
      {problem === 'denied' ? <Notice tone="error">{t('gpsDenied')}</Notice> : null}
      {problem === 'unsupported' ? <Notice tone="error">{t('gpsUnsupported')}</Notice> : null}
      {gpsLost ? <Notice tone="error">{t('gpsLost')}</Notice> : null}
      {gpsWeak ? <Notice tone="warn">{t('gpsWeak')}</Notice> : null}
      {!fix && !problem ? <Notice tone="warn">{t('gpsWaiting')}</Notice> : null}
      {!online ? <Notice tone="error">{t('offline', { count: waiting })}</Notice> : null}

      <div className="flex flex-col">
        <div className="relative">
          <DriverMap tripId={tripId} bus={fix ? { lat: fix.lat, lng: fix.lng, heading: fix.heading } : null} stops={mapStops} nextId={current?.studentId ?? null} fallbackCenter={fallbackCenter} school={school} />
          <span
            className="pointer-events-none absolute start-3 top-3 z-[1] flex h-10 items-center gap-2 rounded-full bg-[var(--on-lime)] px-3.5 text-sm font-medium text-white"
            role="status"
          >
            <span
              aria-hidden
              className={`size-2 rounded-full ${gpsLost || problem ? 'bg-[var(--danger)]' : gpsWeak || !fix ? 'bg-[var(--warn)]' : 'bg-lime'}`}
            />
            {gpsLost || problem ? t('gpsNo') : gpsWeak || !fix ? t('gpsWeakShort') : t('gpsOn')}
          </span>
        </div>

        <section className="sheet-card" aria-live="polite">
          <div className="flex flex-col gap-2.5" role="group" aria-label={t('stopsDone', { done: doneCount, total: stops.length })}>
            <div className="flex items-center justify-between gap-3">
              <p className="lab">{current ? t('nextStop', { number: current.order, total: stops.length }) : t('stops')}</p>
              <p className="text-sm text-muted">{t('doneCount', { count: doneCount })}</p>
            </div>
            <div className="stop-bars" aria-hidden>
              {stops.map((s) => (
                <i key={s.studentId} data-state={marks[s.studentId] ? 'done' : s.studentId === current?.studentId ? 'now' : 'later'} />
              ))}
            </div>
          </div>

          {current ? (
            <div className="relative pt-3">
              {remaining.length > 2 ? <div aria-hidden className="surface absolute inset-x-6 top-0 bottom-6 opacity-40" /> : null}
              {remaining.length > 1 ? <div aria-hidden className="surface absolute inset-x-3 top-1.5 bottom-3 opacity-70" /> : null}
              <div className="surface relative flex items-start gap-3 border-line-2 p-4">
                <span className="stop-number size-12 text-[1.4rem]" data-tone="lime" aria-hidden>
                  {current.order}
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="text-[1.375rem] leading-snug font-semibold break-words">{current.name}</h2>
                  {current.note ? <p className="mt-0.5 text-sm text-muted">{current.note}</p> : null}
                  <p className="mt-1 text-sm">{target ? (metres !== null ? t('away', { distance: distanceLabel(metres) }) : t('distanceUnknown')) : t('noHomePin')}</p>
                </div>
              </div>
            </div>
          ) : (
            <EmptyState icon={<CircleCheck className="size-7" />} tone="green" title={t('allDone')} body={t('allDoneBody')} />
          )}

          {current && target ? (
            <>
              <Button size="driver" block onClick={() => setNavOpen(true)} icon={<Navigation aria-hidden className="size-5" />}>
                {t('nav.start')}
              </Button>
              <a
                href={navigateUrl(navApp, target)}
                target="_blank"
                rel="noopener noreferrer"
                className="-mt-1 text-center text-xs text-muted underline underline-offset-4"
              >
                {t('nav.external', { app: t(`navApps.${navApp}`) })}
              </a>
            </>
          ) : null}

          {current ? (
            <>
              <div className="grid grid-cols-2 gap-3 [&_.btn]:px-3">
                <HoldButton
                  label={routeType === 'afternoon' ? t('notOnBus') : t('events.absent')}
                  holdHint={t('hold.hint')}
                  holdingLabel={(s) => t('hold.keep', { seconds: s })}
                  tapHint={t('hold.tap')}
                  icon={<UserX aria-hidden className="size-5" />}
                  onConfirm={() => void mark(current, 'absent')}
                />
                <Button
                  variant="ok"
                  size="driver"
                  disabled={doneLocked !== null}
                  onClick={() => void mark(current, DONE_TYPE)}
                  icon={
                    doneLocked !== null ? (
                      <Lock aria-hidden className="size-5" />
                    ) : (
                      <UserCheck aria-hidden className="size-5 text-[var(--ok)]" />
                    )
                  }
                  className="[&>span]:whitespace-nowrap"
                >
                  {t(`events.${DONE_TYPE}`)}
                </Button>
              </div>
              {doneLocked ? (
                <p className="-mt-1 flex items-start gap-2 text-sm text-muted" role="status">
                  <MapPin aria-hidden className="mt-0.5 size-4 flex-none" />
                  {doneLocked}
                </p>
              ) : null}
            </>
          ) : null}
        </section>
      </div>

      {undoable ? (
        <div
          className={`${navOpen ? 'fixed inset-x-3 bottom-60 z-[60]' : 'sticky bottom-[max(1rem,env(safe-area-inset-bottom))] z-20'} flex items-center gap-3 rounded-full bg-ink py-1.5 ps-5 pe-1.5 text-app shadow-[var(--shadow-card)]`}
          role="status"
        >
          <p className="min-w-0 flex-1 truncate text-sm font-medium">
            {t('markedAs', { name: nameOf(undoable[0]), status: t(`events.${undoable[1].type}`) })}
          </p>
          <Button variant="secondary" size="md" onClick={() => void undo(undoable[0])}>
            {t('undoIn', { seconds: Math.max(1, Math.ceil((undoable[1].until - now) / 1000)) })}
          </Button>
        </div>
      ) : null}

      {!current && routeType === 'morning' ? (
        <div className="flex flex-col gap-2">
          <Button
            size="driver"
            block
            disabled={!atSchool}
            onClick={() => void endTrip('school_arrival')}
            icon={atSchool ? <School aria-hidden className="size-5" /> : <Lock aria-hidden className="size-5" />}
          >
            {t('arrivedSchool')}
          </Button>
          <p className="text-center text-sm text-muted" role="status">
            {autoLeftMs !== null
              ? t('autoFinishing', { seconds: Math.ceil(autoLeftMs / 1000) })
              : atSchool
                ? t('arrivedHint')
                : t('farFromSchool')}
          </p>
        </div>
      ) : null}
      {!current && routeType === 'afternoon' && stops.length === 0 ? (
        <Button size="driver" block onClick={() => void endTrip('driver')} icon={<Square aria-hidden className="size-5" />}>
          {t('endTrip')}
        </Button>
      ) : null}

      {upNext.length > 0 ? (
        <section className="surface px-4 py-1" aria-labelledby="up-next">
          <h2 id="up-next" className="lab pt-3 pb-1">
            {t('upNext')}
          </h2>
          <ul>
            {upNext.map((stop) => (
              <li key={stop.studentId} className="flex min-h-14 items-center gap-3 border-t border-line first:border-t-0">
                <span className="stop-number" data-tone="soft" aria-hidden>
                  {stop.order}
                </span>
                <span className="min-w-0 flex-1 truncate font-medium">{stop.name}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <details className="surface group">
        <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 font-medium text-brand [&::-webkit-details-marker]:hidden">
          <ListOrdered aria-hidden className="size-5 flex-none" />
          <span className="min-w-0 flex-1">{current ? t('allStops') : t('stops')}</span>
          <ChevronDown aria-hidden className="size-5 flex-none transition-transform group-open:rotate-180" />
        </summary>
        <div className="flex flex-col gap-3 px-4 pb-4">
          <p className="text-sm text-muted">{t('tapToChoose')}</p>
          <ol className="flex flex-col gap-2">
            {stops.map((stop) => {
              const m = marks[stop.studentId];
              const isNext = current?.studentId === stop.studentId;
              return (
                <li key={stop.studentId}>
                  <button
                    type="button"
                    disabled={Boolean(m)}
                    onClick={() => setSelected(stop.studentId)}
                    className={`list-option ${isNext ? 'outline-2 outline-brand/40' : ''} ${m ? 'opacity-70' : ''}`}
                    aria-current={isNext ? 'true' : undefined}
                  >
                    <span className="stop-number" data-tone={isNext ? 'lime' : m ? undefined : 'soft'} aria-hidden>
                      {stop.order}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-start font-semibold">{stop.name}</span>
                    {m ? (
                      <Pill tone={m.type === 'absent' ? 'orange' : 'green'}>{t(`events.${m.type}`)}</Pill>
                    ) : isNext ? (
                      <Pill tone="lime">{t('next')}</Pill>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ol>
          {orderSavedSeconds !== null ? (
            <Notice
              tone="info"
              action={
                <Button variant="secondary" size="md" disabled={orderSaving} onClick={() => void saveOrder(null, null)}>
                  {t('order.reset')}
                </Button>
              }
            >
              {t('order.changed', { min: Math.max(1, Math.round(orderSavedSeconds / 60)) })}
            </Notice>
          ) : null}
          {canCheckOrder ? (
            <Button variant="secondary" size="driver" block onClick={() => void checkOrder()} icon={<ArrowDownUp aria-hidden className="size-5" />}>
              {t('order.button')}
            </Button>
          ) : null}
          {current ? <p className="text-center text-sm text-muted">{t('markAllFirst', { count: remaining.length })}</p> : null}
          <NavAppChoice />
        </div>
      </details>

      <p className="px-4 text-center text-sm text-muted">{t('keepOpenTrip')}</p>

      {navOpen && current && target ? (
        <NavScreen
          tripId={tripId}
          fix={fix ? { lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy, heading: fix.heading, speed: fix.speed, at: fix.at } : null}
          stop={{ id: current.studentId, name: current.name, order: current.order, lat: target.lat, lng: target.lng }}
          total={stops.length}
          stopsLeft={remaining.length}
          doneLabel={t(`events.${DONE_TYPE}`)}
          doneLocked={doneLocked}
          absentLabel={routeType === 'afternoon' ? t('notOnBus') : t('events.absent')}
          onDone={() => void mark(current, DONE_TYPE)}
          onAbsent={() => void mark(current, 'absent')}
          onClose={() => setNavOpen(false)}
          school={school}
          onCheckOrder={canCheckOrder ? () => void checkOrder() : null}
          externalHref={navigateUrl(navApp, target)}
          externalLabel={t(`navApps.${navApp}`)}
          problem={
            problem === 'denied'
              ? t('gpsDenied')
              : gpsLost
                ? t('gpsLost')
                : !online
                  ? t('offline', { count: waiting })
                  : gpsWeak
                    ? t('gpsWeak')
                    : null
          }
        />
      ) : null}

      <Sheet open={orderCheck !== null} onClose={() => setOrderCheck(null)} title={t('order.title')} closeLabel={tc('close')}>
        {orderCheck?.state === 'checking' ? <p className="text-muted" role="status">{t('order.checking')}</p> : null}
        {orderCheck?.state === 'none' ? <p className="text-muted">{t('order.none')}</p> : null}
        {orderCheck?.state === 'failed' ? <p className="text-[var(--danger)]" role="alert">{t('order.failed')}</p> : null}
        {orderCheck?.state === 'ready' ? (
          <>
            <p className="text-muted">{t('order.body', { min: Math.max(1, Math.round(orderCheck.savedSeconds / 60)) })}</p>
            <ol className="mt-4 flex flex-col gap-2" aria-label={t('order.listLabel')}>
              {orderCheck.order
                .filter((id) => !marks[id])
                .map((id, i) => (
                  <li key={id} className="flex min-h-12 items-center gap-3">
                    <span className="stop-number" data-tone={i === 0 ? 'lime' : 'soft'} aria-hidden>
                      {doneCount + i + 1}
                    </span>
                    <span className="min-w-0 flex-1 truncate font-medium">{nameOf(id)}</span>
                  </li>
                ))}
            </ol>
          </>
        ) : null}
        <div className="mt-5 flex flex-col gap-2">
          {orderCheck?.state === 'ready' ? (
            <Button size="driver" block disabled={orderSaving} onClick={() => void saveOrder(orderCheck.order, orderCheck.savedSeconds)}>
              {t('order.accept')}
            </Button>
          ) : null}
          <Button variant="ghost" block onClick={() => setOrderCheck(null)}>
            {orderCheck?.state === 'ready' ? t('order.keep') : tc('close')}
          </Button>
        </div>
      </Sheet>
    </>
  );
}
