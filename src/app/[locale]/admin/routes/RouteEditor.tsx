'use client';

import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
} from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ArrowDown, ArrowUp, GripVertical, House, ListOrdered, School, Trash2 } from 'lucide-react';
import { Avatar } from '@/components/admin/Avatar';
import { SaveBar } from '@/components/admin/SaveBar';
import { SectionCard } from '@/components/admin/SectionCard';
import { PlusSign } from '@/components/icons/animated';
import { RouteMap, type MapStop } from '@/components/map/RouteMap';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Notice } from '@/components/ui/Notice';
import { Pill } from '@/components/ui/Pill';
import { Sheet } from '@/components/ui/Sheet';
import { EmptyState } from '@/components/ui/States';
import { useRouter } from '@/i18n/navigation';
import type { ActionFail } from '@/lib/actions/result';
import { saveRoute, saveRouteLegs, saveRouteStops } from '@/lib/actions/routes';
import { fieldError, useErrorText } from '@/lib/actions/use-error-text';
import { gradeText } from '@/lib/grades';
import type { LatLng } from '@/lib/map/cities';
import type { SchoolHours } from '@/lib/school-hours';
import type { StopRides } from '@/types/database';
import { RouteDetailsFields, RouteFitNotice, type BusOption, type DriverOption, type RouteDetailsValues } from './RouteDetails';

export interface StopStudent {
  id: string;
  fullName: string;
  grade: string;
  addressNote: string;
  lat: number | null;
  lng: number | null;
  avatar: string | null;
  /** A turned-off student still on the route rides no trip. */
  active: boolean;
}

const FORM_ID = 'route-form';
const RIDES: StopRides[] = ['both', 'morning', 'afternoon'];

/**
 * The afternoon order the driver will get: the admin's own order (kept for children still riding,
 * new riders at the end), or the morning order reversed.
 */
export function afternoonOrder(morningIds: string[], riders: Set<string>, custom: string[] | null): string[] {
  const reversed = [...morningIds].reverse().filter((id) => riders.has(id));
  if (!custom) return reversed;
  const kept = custom.filter((id) => riders.has(id));
  return [...kept, ...reversed.filter((id) => !kept.includes(id))];
}

/**
 * One route on one screen: a top card (time, bus, driver), the map, the stops as a line from the school
 * (drag the dots, or tap a name for Move up / Move down / Remove) and the details.
 * One save bar saves the stops and the details together. Phone: one column. Computer: stops on the
 * start side, map + details on the end side.
 */
export function RouteEditor({
  routeId,
  initialDetails,
  initialIds,
  initialRides,
  initialPmOrder,
  students,
  buses,
  drivers,
  fallbackCenter,
  hours,
  footer,
  school,
}: {
  routeId: string;
  initialDetails: RouteDetailsValues;
  initialIds: string[];
  /** Which trips each child rides (missing = both). */
  initialRides: Record<string, StopRides>;
  /** The admin's own afternoon order, or null = the morning order reversed. */
  initialPmOrder: string[] | null;
  students: StopStudent[];
  buses: BusOption[];
  drivers: DriverOption[];
  fallbackCenter: LatLng;
  hours: SchoolHours;
  /** Turn off / on, under the details. */
  footer: ReactNode;
  /** The school's pin (shown on the map), null while not set. */
  school: LatLng | null;
}) {
  const t = useTranslations('routes');
  const tc = useTranslations('common');
  const tr = useTranslations();
  const errorText = useErrorText();
  const router = useRouter();
  const byId = useMemo(() => new Map(students.map((s) => [s.id, s])), [students]);

  const [savedDetails, setSavedDetails] = useState(initialDetails);
  const [details, setDetails] = useState(initialDetails);
  const [savedIds, setSavedIds] = useState(initialIds);
  const [ids, setIds] = useState(initialIds);
  const [savedRides, setSavedRides] = useState(initialRides);
  const [rides, setRides] = useState(initialRides);
  const [savedPm, setSavedPm] = useState(initialPmOrder);
  const [pmCustom, setPmCustom] = useState(initialPmOrder);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState('');
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ActionFail | null>(null);
  const [saved, setSaved] = useState(false);

  const stopsDirty = ids.length !== savedIds.length || ids.some((id, i) => id !== savedIds[i]);
  const detailsDirty = (Object.keys(details) as (keyof RouteDetailsValues)[]).some((key) => details[key] !== savedDetails[key]);
  const ridesOf = (id: string): StopRides => rides[id] ?? 'both';
  const riders = useMemo(
    () => new Set(ids.filter((id) => byId.get(id)?.active !== false && (rides[id] ?? 'both') !== 'morning')),
    [ids, rides, byId],
  );
  const pmIds = afternoonOrder(ids, riders, pmCustom);
  const legsDirty =
    ids.some((id) => (rides[id] ?? 'both') !== (savedRides[id] ?? 'both')) ||
    (pmCustom === null) !== (savedPm === null) ||
    (pmCustom !== null && savedPm !== null && pmIds.join() !== afternoonOrder(savedIds, riders, savedPm).join());
  const dirty = stopsDirty || detailsDirty || legsDirty;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const nameOf = (id: string | number) => byId.get(String(id))?.fullName ?? '';
  const positionOf = (id: string | number) => ids.indexOf(String(id)) + 1;

  function touched() {
    setSaved(false);
    setProblem(null);
  }
  function changeIds(next: string[]) {
    setIds(next);
    touched();
  }
  function changeDetails(next: RouteDetailsValues) {
    setDetails(next);
    touched();
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    if (from >= 0 && to >= 0) changeIds(arrayMove(ids, from, to));
  }

  function move(id: string, delta: number) {
    const from = ids.indexOf(id);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= ids.length) return;
    changeIds(arrayMove(ids, from, to));
  }

  function addPicked() {
    changeIds([...ids, ...students.filter((s) => picked.has(s.id) && !ids.includes(s.id)).map((s) => s.id)]);
    setPicked(new Set());
    setQuery('');
    setPickerOpen(false);
  }

  function changeRides(id: string, next: StopRides) {
    setRides((current) => ({ ...current, [id]: next }));
    touched();
  }
  function changePm(next: string[] | null) {
    setPmCustom(next);
    touched();
  }
  function onPmDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const from = pmIds.indexOf(String(active.id));
    const to = pmIds.indexOf(String(over.id));
    if (from >= 0 && to >= 0) changePm(arrayMove(pmIds, from, to));
  }

  function undo() {
    setDetails(savedDetails);
    setIds(savedIds);
    setRides(savedRides);
    setPmCustom(savedPm);
    touched();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!dirty) return;
    setBusy(true);
    setProblem(null);
    try {
      if (detailsDirty) {
        const result = await saveRoute({
          id: routeId,
          name: details.name,
          startTime: details.startTime,
          afternoonStart: details.afternoonStart,
          busId: details.busId || null,
          driverId: details.driverId || null,
          pmBusId: details.pmBusId || null,
          pmDriverId: details.pmDriverId || null,
        });
        if (!result.ok) {
          setProblem(result);
          return;
        }
        setSavedDetails(details);
      }
      if (stopsDirty) {
        const result = await saveRouteStops({ routeId, studentIds: ids });
        if (!result.ok) {
          setProblem(result);
          return;
        }
        setSavedIds(ids);
      }
      if (stopsDirty || legsDirty) {
        const order = pmCustom ? pmIds : null;
        const result = await saveRouteLegs({
          routeId,
          rides: ids.map((id) => ({ studentId: id, rides: ridesOf(id) })),
          afternoonOrder: order,
        });
        if (!result.ok) {
          setProblem(result);
          return;
        }
        setSavedRides(Object.fromEntries(ids.map((id) => [id, ridesOf(id)])));
        setSavedPm(order);
        setPmCustom(order);
      }
      setSaved(true);
      router.refresh();
    } catch {
      setProblem({ ok: false, error: 'generic' });
    } finally {
      setBusy(false);
    }
  }

  const announcements: Announcements = {
    onDragStart: ({ active }) => t('dragStart', { name: nameOf(active.id) }),
    onDragOver: ({ active, over }) => (over ? t('dragOver', { name: nameOf(active.id), position: positionOf(over.id) }) : undefined),
    onDragEnd: ({ active, over }) => (over ? t('dragEnd', { name: nameOf(active.id), position: positionOf(over.id) }) : undefined),
    onDragCancel: ({ active }) => t('dragCancel', { name: nameOf(active.id) }),
  };

  const mapStops: MapStop[] = useMemo(
    () =>
      ids.flatMap((id, index) => {
        const s = byId.get(id);
        return s && s.lat !== null && s.lng !== null ? [{ id, order: index + 1, lat: s.lat, lng: s.lng, name: s.fullName }] : [];
      }),
    [ids, byId],
  );

  const q = query.trim().toLowerCase();
  const available = students.filter((s) => !ids.includes(s.id) && (!q || `${s.fullName} ${gradeText(tr, s.grade)}`.toLowerCase().includes(q)));
  const missingHomes = ids.filter((id) => byId.get(id)?.lat == null).length;
  const menuStudent = menuFor ? byId.get(menuFor) : undefined;
  const menuIndex = menuFor ? ids.indexOf(menuFor) : -1;
  const bus = buses.find((b) => b.id === details.busId);
  const driver = drivers.find((d) => d.id === details.driverId);
  const general = problem && !problem.field ? errorText(problem) : null;

  return (
    <>
      <form id={FORM_ID} onSubmit={submit} noValidate className="route-layout">
        <div className="route-col">
          {/* Top card: the start time big, then the name, bus plate and stops; the driver's avatar at the end. */}
          <div className="route-top flex flex-col gap-3">
            <section className="surface flex items-center gap-4 p-4 md:p-5">
              <div className="flex flex-col gap-2">
                <div className="route-time">
                  <span className="disp num">{details.startTime || '--:--'}</span>
                  <span>{t('types.morning')}</span>
                </div>
                <div className="route-time">
                  <span className="disp num">{details.afternoonStart || '--:--'}</span>
                  <span>{t('types.afternoon')}</span>
                </div>
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="line-clamp-2 text-xl leading-tight font-semibold break-words">{details.name || t('title')}</h2>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {bus ? <span className="plate num">{bus.plate}</span> : <Pill tone="orange">{t('noBus')}</Pill>}
                  <Pill tone={ids.length === 0 ? 'orange' : undefined}>{t('stopsCount', { count: ids.length })}</Pill>
                </div>
              </div>
              {driver ? <Avatar kind="driver" id={driver.id} avatar={driver.avatar} size="lg" /> : <Pill tone="orange">{t('noDriver')}</Pill>}
            </section>
            <RouteFitNotice startTime={details.startTime} afternoonStart={details.afternoonStart} hours={hours} />
          </div>

          <div className="route-stops">
            <SectionCard
              icon={<ListOrdered aria-hidden className="size-[18px]" />}
              title={t('stopsTitle')}
              hint={t('stopsHint', { count: ids.length })}
              action={<span className="num text-muted">{ids.length}</span>}
            >
              {ids.length === 0 ? (
                <EmptyState icon={<ListOrdered className="size-7" />} title={t('noStopsTitle')} body={t('noStopsBody')} />
              ) : (
                <ol className="stop-line">
                  <li className="stop-line-row">
                    <span className="stop-number" data-tone="lime" aria-hidden>
                      <School className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1 py-1">
                      <span className="block truncate font-medium">{t('school')}</span>
                      <span className="block truncate text-sm text-muted">{t('leaves', { time: details.startTime })}</span>
                    </span>
                  </li>
                  <DndContext
                    id="route-stops"
                    sensors={sensors}
                    collisionDetection={closestCenter}
                    onDragEnd={onDragEnd}
                    accessibility={{ announcements, screenReaderInstructions: { draggable: t('dragHelp') } }}
                  >
                    <SortableContext items={ids} strategy={verticalListSortingStrategy}>
                      {ids.map((id, index) => (
                        <SortableStop
                          key={id}
                          id={id}
                          index={index}
                          student={byId.get(id)}
                          ridesLabel={ridesOf(id) === 'both' ? null : t(`rides.${ridesOf(id)}`)}
                          dragLabel={t('dragLabel', { name: nameOf(id) })}
                          noHomeLabel={t('noHome')}
                          onOpen={() => setMenuFor(id)}
                        />
                      ))}
                    </SortableContext>
                  </DndContext>
                </ol>
              )}
              {missingHomes > 0 ? <Notice tone="warn">{t('missingHomes', { count: missingHomes })}</Notice> : null}
              <button type="button" className="add-row" onClick={() => setPickerOpen(true)}>
                <PlusSign aria-hidden size={20} />
                {t('addStudents')}
              </button>
            </SectionCard>
            {ids.length > 0 ? (
              <SectionCard
                icon={<House aria-hidden className="size-[18px]" />}
                title={t('pmOrderTitle')}
                hint={pmCustom ? t('pmOrderCustomHint') : t('pmOrderReverseHint')}
                action={<span className="num text-muted">{pmIds.length}</span>}
              >
                {pmIds.length === 0 ? (
                  <p className="py-2 text-muted">{t('pmOrderNobody')}</p>
                ) : (
                  <ol className="stop-line">
                    <li className="stop-line-row">
                      <span className="stop-number" data-tone="lime" aria-hidden>
                        <School className="size-4" />
                      </span>
                      <span className="min-w-0 flex-1 py-1">
                        <span className="block truncate font-medium">{t('school')}</span>
                        <span className="block truncate text-sm text-muted">{t('leaves', { time: details.afternoonStart })}</span>
                      </span>
                    </li>
                    {pmCustom ? (
                      <DndContext
                        id="route-pm-stops"
                        sensors={sensors}
                        collisionDetection={closestCenter}
                        onDragEnd={onPmDragEnd}
                        accessibility={{ screenReaderInstructions: { draggable: t('dragHelp') } }}
                      >
                        <SortableContext items={pmIds} strategy={verticalListSortingStrategy}>
                          {pmIds.map((id, index) => (
                            <SortableStop
                              key={id}
                              id={id}
                              index={index}
                              student={byId.get(id)}
                              ridesLabel={null}
                              dragLabel={t('dragLabel', { name: nameOf(id) })}
                              noHomeLabel={t('noHome')}
                              onOpen={() => setMenuFor(id)}
                            />
                          ))}
                        </SortableContext>
                      </DndContext>
                    ) : (
                      pmIds.map((id, index) => (
                        <li key={id} className="stop-line-row">
                          <span className="stop-number" aria-hidden>
                            {index + 1}
                          </span>
                          <Avatar kind="student" id={id} avatar={byId.get(id)?.avatar} size="sm" />
                          <span className="min-h-12 min-w-0 flex-1 py-3 font-medium">
                            <span className="block truncate">{nameOf(id)}</span>
                          </span>
                        </li>
                      ))
                    )}
                  </ol>
                )}
                {pmIds.length > 1 ? (
                  <Button variant="secondary" block onClick={() => changePm(pmCustom ? null : pmIds)}>
                    {pmCustom ? t('pmOrderUseReverse') : t('pmOrderMakeOwn')}
                  </Button>
                ) : null}
              </SectionCard>
            ) : null}
          </div>
        </div>

        <div className="route-col">
          <div className="route-map">
            <RouteMap stops={mapStops} fallbackCenter={fallbackCenter} school={school} />
          </div>
          <div className="route-details flex flex-col gap-4">
            <RouteDetailsFields
              values={details}
              onChange={changeDetails}
              errors={{
                name: fieldError(problem, 'name', errorText),
                startTime: fieldError(problem, 'startTime', errorText),
                afternoonStart: fieldError(problem, 'afternoonStart', errorText),
              }}
              buses={buses}
              drivers={drivers}
              hours={hours}
            />
            {general ? <Notice tone="error">{general}</Notice> : null}
            {footer}
          </div>
        </div>
      </form>

      <SaveBar formId={FORM_ID} dirty={dirty} busy={busy} saved={saved} onUndo={undo} />

      <Sheet open={menuFor !== null} onClose={() => setMenuFor(null)} title={menuStudent?.fullName ?? ''} closeLabel={tc('close')}>
        {menuFor ? (
          <div className="flex flex-col gap-2">
            <p className="mb-2 text-muted">{t('stopNumber', { number: menuIndex + 1 })}</p>
            <p className="font-semibold" id="rides-label">
              {t('ridesTitle')}
            </p>
            <div className="segmented mb-2" role="group" aria-labelledby="rides-label">
              {RIDES.map((value) => (
                <button key={value} type="button" aria-pressed={ridesOf(menuFor) === value} onClick={() => changeRides(menuFor, value)}>
                  {t(`rides.${value}`)}
                </button>
              ))}
            </div>
            <Button
              variant="secondary"
              block
              disabled={menuIndex <= 0}
              onClick={() => move(menuFor, -1)}
              icon={<ArrowUp aria-hidden className="size-5" />}
            >
              {t('moveUp')}
            </Button>
            <Button
              variant="secondary"
              block
              disabled={menuIndex >= ids.length - 1}
              onClick={() => move(menuFor, 1)}
              icon={<ArrowDown aria-hidden className="size-5" />}
            >
              {t('moveDown')}
            </Button>
            <Button
              variant="ghost"
              block
              onClick={() => {
                changeIds(ids.filter((id) => id !== menuFor));
                setMenuFor(null);
              }}
              icon={<Trash2 aria-hidden className="size-5" />}
            >
              {t('removeStop')}
            </Button>
          </div>
        ) : null}
      </Sheet>

      <Sheet open={pickerOpen} onClose={() => setPickerOpen(false)} title={t('addStudents')} closeLabel={tc('close')}>
        <div className="flex flex-col gap-3">
          <Field label={tc('search')} type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
          {available.length === 0 ? <p className="py-4 text-center text-muted">{t('nobodyToAdd')}</p> : null}
          <ul className="rows-in-card">
            {available.map((student) => (
              <li key={student.id}>
                <label className="pick-row">
                  <Avatar kind="student" id={student.id} avatar={student.avatar} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{student.fullName}</span>
                    <span className={`block truncate text-sm ${student.lat === null ? 'text-warn' : 'text-muted'}`}>
                      {student.lat === null ? t('noHome') : gradeText(tr, student.grade)}
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    className="tick"
                    checked={picked.has(student.id)}
                    onChange={() =>
                      setPicked((current) => {
                        const next = new Set(current);
                        if (next.has(student.id)) next.delete(student.id);
                        else next.add(student.id);
                        return next;
                      })
                    }
                  />
                </label>
              </li>
            ))}
          </ul>
          <Button size="lg" block disabled={picked.size === 0} onClick={addPicked} icon={<PlusSign aria-hidden size={20} />}>
            {t('addPicked', { count: picked.size })}
          </Button>
        </div>
      </Sheet>
    </>
  );
}

function SortableStop({
  id,
  index,
  student,
  ridesLabel,
  dragLabel,
  noHomeLabel,
  onOpen,
}: {
  id: string;
  index: number;
  student: StopStudent | undefined;
  /** "Morning only" / "Afternoon only", null = both trips. */
  ridesLabel: string | null;
  dragLabel: string;
  noHomeLabel: string;
  onOpen: () => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  const noHome = !student || student.lat === null;
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, zIndex: isDragging ? 10 : undefined, position: 'relative' }}
      className={`stop-line-row ${isDragging ? 'is-dragging' : ''}`}
    >
      <span className="stop-number" aria-hidden>
        {index + 1}
      </span>
      <Avatar kind="student" id={id} avatar={student?.avatar} size="sm" />
      <button type="button" onClick={onOpen} className="min-h-12 min-w-0 flex-1 py-1 text-start">
        <span className="flex items-center gap-1.5">
          <span className="min-w-0 truncate font-medium">{student?.fullName ?? ''}</span>
          {ridesLabel ? <Pill tone="orange">{ridesLabel}</Pill> : null}
        </span>
        {noHome ? (
          <span className="block truncate text-sm text-warn">{noHomeLabel}</span>
        ) : student?.addressNote ? (
          <span className="block truncate text-sm text-muted">{student.addressNote}</span>
        ) : null}
      </button>
      <button type="button" ref={setActivatorNodeRef} className="drag-handle" aria-label={dragLabel} {...attributes} {...listeners}>
        <GripVertical aria-hidden className="size-6" />
      </button>
    </li>
  );
}
