'use client';

import { useMemo, useState } from 'react';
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
import { ArrowDown, ArrowUp, GripVertical, ListOrdered, ListPlus, Trash2, Undo2 } from 'lucide-react';
import { RouteMap, type MapStop } from '@/components/map/RouteMap';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { Notice } from '@/components/ui/Notice';
import { Pill } from '@/components/ui/Pill';
import { Sheet } from '@/components/ui/Sheet';
import { EmptyState } from '@/components/ui/States';
import { useRouter } from '@/i18n/navigation';
import type { ActionFail } from '@/lib/actions/result';
import { saveRouteStops } from '@/lib/actions/routes';
import { useErrorText } from '@/lib/actions/use-error-text';
import type { LatLng } from '@/lib/map/cities';

export interface StopStudent {
  id: string;
  fullName: string;
  grade: string;
  addressNote: string;
  lat: number | null;
  lng: number | null;
}

/**
 * The route's stops in order. Drag the handle to change the order (works with touch,
 * mouse and keyboard), or tap a stop for "Move up / Move down / Remove". Nothing is
 * saved until "Save stops" is pressed.
 */
export function StopsEditor({
  routeId,
  initialIds,
  students,
  fallbackCenter,
}: {
  routeId: string;
  initialIds: string[];
  students: StopStudent[];
  fallbackCenter: LatLng;
}) {
  const t = useTranslations('routes');
  const tc = useTranslations('common');
  const errorText = useErrorText();
  const router = useRouter();
  const byId = useMemo(() => new Map(students.map((s) => [s.id, s])), [students]);

  const [savedIds, setSavedIds] = useState(initialIds);
  const [ids, setIds] = useState(initialIds);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState('');
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ActionFail | null>(null);
  const [justSaved, setJustSaved] = useState(false);

  const dirty = ids.length !== savedIds.length || ids.some((id, i) => id !== savedIds[i]);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const nameOf = (id: string | number) => byId.get(String(id))?.fullName ?? '';
  const positionOf = (id: string | number) => ids.indexOf(String(id)) + 1;

  function change(next: string[]) {
    setIds(next);
    setJustSaved(false);
    setProblem(null);
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    if (from >= 0 && to >= 0) change(arrayMove(ids, from, to));
  }

  function move(id: string, delta: number) {
    const from = ids.indexOf(id);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= ids.length) return;
    change(arrayMove(ids, from, to));
  }

  function addPicked() {
    change([...ids, ...students.filter((s) => picked.has(s.id) && !ids.includes(s.id)).map((s) => s.id)]);
    setPicked(new Set());
    setQuery('');
    setPickerOpen(false);
  }

  async function save() {
    setBusy(true);
    setProblem(null);
    try {
      const result = await saveRouteStops({ routeId, studentIds: ids });
      if (!result.ok) {
        setProblem(result);
        return;
      }
      setSavedIds(ids);
      setJustSaved(true);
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
  const available = students.filter((s) => !ids.includes(s.id) && (!q || `${s.fullName} ${s.grade}`.toLowerCase().includes(q)));
  const missingHomes = ids.filter((id) => byId.get(id)?.lat == null).length;
  const menuStudent = menuFor ? byId.get(menuFor) : undefined;
  const menuIndex = menuFor ? ids.indexOf(menuFor) : -1;

  return (
    <>
      <Card>
        <CardHeader icon={<ListOrdered className="size-5" />} title={t('stopsTitle')} hint={t('stopsHint', { count: ids.length })} />
        <div className="mt-4 flex flex-col gap-3">
          {ids.length === 0 ? (
            <EmptyState icon={<ListOrdered className="size-7" />} title={t('noStopsTitle')} body={t('noStopsBody')} />
          ) : (
            <DndContext
              id="route-stops"
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={onDragEnd}
              accessibility={{ announcements, screenReaderInstructions: { draggable: t('dragHelp') } }}
            >
              <SortableContext items={ids} strategy={verticalListSortingStrategy}>
                <ol className="flex flex-col gap-2">
                  {ids.map((id, index) => (
                    <SortableStop
                      key={id}
                      id={id}
                      index={index}
                      student={byId.get(id)}
                      dragLabel={t('dragLabel', { name: nameOf(id) })}
                      noHomeLabel={t('noHome')}
                      onOpen={() => setMenuFor(id)}
                    />
                  ))}
                </ol>
              </SortableContext>
            </DndContext>
          )}
          {missingHomes > 0 ? <Notice tone="warn">{t('missingHomes', { count: missingHomes })}</Notice> : null}
          <Button variant="secondary" block onClick={() => setPickerOpen(true)} icon={<ListPlus aria-hidden className="size-5" />}>
            {t('addStudents')}
          </Button>
        </div>
      </Card>

      {dirty || problem || justSaved ? (
        <div className="save-bar surface flex flex-col gap-2 p-3">
          {problem ? <Notice tone="error">{errorText(problem)}</Notice> : null}
          {justSaved && !dirty ? <Notice tone="success">{t('stopsSaved')}</Notice> : null}
          {dirty ? (
            <>
              <Button size="lg" block loading={busy} onClick={() => void save()}>
                {busy ? tc('saving') : t('saveStops')}
              </Button>
              <Button variant="ghost" size="sm" block onClick={() => change(savedIds)} icon={<Undo2 aria-hidden className="size-5" />}>
                {t('undo')}
              </Button>
            </>
          ) : null}
        </div>
      ) : null}

      <RouteMap stops={mapStops} fallbackCenter={fallbackCenter} />

      <Sheet open={menuFor !== null} onClose={() => setMenuFor(null)} title={menuStudent?.fullName ?? ''} closeLabel={tc('close')}>
        {menuFor ? (
          <div className="flex flex-col gap-2">
            <p className="mb-2 text-muted">{t('stopNumber', { number: menuIndex + 1 })}</p>
            <Button variant="secondary" block disabled={menuIndex <= 0} onClick={() => move(menuFor, -1)} icon={<ArrowUp aria-hidden className="size-5" />}>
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
                change(ids.filter((id) => id !== menuFor));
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
          <ul className="flex flex-col gap-2">
            {available.map((student) => (
              <li key={student.id}>
                <label className="check-row">
                  <input
                    type="checkbox"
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
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{student.fullName}</span>
                    {student.lat === null ? <span className="block text-sm text-warn">{t('noHome')}</span> : null}
                  </span>
                  {student.grade ? <span className="text-sm text-muted">{student.grade}</span> : null}
                </label>
              </li>
            ))}
          </ul>
          <Button size="lg" block disabled={picked.size === 0} onClick={addPicked} icon={<ListPlus aria-hidden className="size-5" />}>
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
  dragLabel,
  noHomeLabel,
  onOpen,
}: {
  id: string;
  index: number;
  student: StopStudent | undefined;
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
      className={`flex items-center gap-2 rounded-2xl bg-soft p-1.5 ${isDragging ? 'shadow-[var(--shadow-card-hover)] ring-2 ring-brand/40' : ''}`}
    >
      <button type="button" ref={setActivatorNodeRef} className="drag-handle" aria-label={dragLabel} {...attributes} {...listeners}>
        <GripVertical aria-hidden className="size-6" />
      </button>
      <span className="stop-number" aria-hidden>
        {index + 1}
      </span>
      <button type="button" onClick={onOpen} className="min-h-11 min-w-0 flex-1 py-1 text-start">
        <span className="block truncate font-semibold">{student?.fullName ?? ''}</span>
        {student?.addressNote ? <span className="block truncate text-sm text-muted">{student.addressNote}</span> : null}
      </button>
      {noHome ? <Pill tone="orange">{noHomeLabel}</Pill> : null}
    </li>
  );
}
