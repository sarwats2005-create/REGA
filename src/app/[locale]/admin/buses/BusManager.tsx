'use client';

import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { Bus, ChevronRight, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card, IconTile } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { Notice } from '@/components/ui/Notice';
import { Sheet } from '@/components/ui/Sheet';
import { EmptyState } from '@/components/ui/States';
import { useRouter } from '@/i18n/navigation';
import { deleteBus, saveBus } from '@/lib/actions/buses';
import type { ActionFail } from '@/lib/actions/result';
import { fieldError, useErrorText } from '@/lib/actions/use-error-text';

export interface BusRow {
  id: string;
  plate: string;
  seats: number;
  routes: number;
}

/** Buses: list, add, change, delete. The school's plan sets how many buses it may have. */
export function BusManager({ buses, limit }: { buses: BusRow[]; limit: number }) {
  const t = useTranslations('buses');
  const tc = useTranslations('common');
  const errorText = useErrorText();
  const router = useRouter();

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<BusRow | null>(null);
  const [plate, setPlate] = useState('');
  const [seats, setSeats] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [problem, setProblem] = useState<ActionFail | null>(null);

  const full = buses.length >= limit;

  function start(bus: BusRow | null) {
    setEditing(bus);
    setPlate(bus?.plate ?? '');
    setSeats(bus ? String(bus.seats) : '');
    setProblem(null);
    setConfirmDelete(false);
    setOpen(true);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const seatCount = seats.trim() === '' ? 0 : Number.parseInt(seats, 10);
    if (!Number.isFinite(seatCount)) {
      setProblem({ ok: false, error: 'seatsInvalid', field: 'seats' });
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const result = await saveBus({ id: editing?.id ?? null, plate, seats: seatCount });
      if (!result.ok) {
        setProblem(result);
        return;
      }
      setOpen(false);
      router.refresh();
    } catch {
      setProblem({ ok: false, error: 'generic' });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!editing) return;
    setBusy(true);
    try {
      const result = await deleteBus(editing.id);
      if (!result.ok) {
        setProblem(result);
        return;
      }
      setOpen(false);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Notice tone={full ? 'warn' : 'info'}>
        {t('planUsage', { count: buses.length, limit })}
        {full ? ` ${t('planFull')}` : ''}
      </Notice>
      <Button size="lg" block disabled={full} onClick={() => start(null)} icon={<Plus aria-hidden className="size-5" />}>
        {t('add')}
      </Button>

      {buses.length === 0 ? (
        <Card>
          <EmptyState icon={<Bus className="size-7" />} tone="orange" title={t('emptyTitle')} body={t('emptyBody')} />
        </Card>
      ) : (
        <ul className="flex flex-col gap-3">
          {buses.map((bus) => (
            <li key={bus.id}>
              <button type="button" onClick={() => start(bus)} className="surface surface-tap flex min-h-16 w-full items-center gap-3 p-3 text-start">
                <IconTile tone="orange">
                  <Bus className="size-5" />
                </IconTile>
                <span className="min-w-0 flex-1">
                  <span className="num block truncate font-semibold" dir="ltr">
                    {bus.plate}
                  </span>
                  <span className="block truncate text-sm text-muted">
                    {t('seatsShort', { count: bus.seats })} · {t('routesShort', { count: bus.routes })}
                  </span>
                </span>
                <ChevronRight aria-hidden className="size-5 flex-none text-muted rtl:rotate-180" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <Sheet open={open} onClose={() => setOpen(false)} title={editing ? t('edit') : t('add')} closeLabel={tc('close')}>
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <Field
            label={t('plate')}
            hint={t('plateHint')}
            ltr
            autoComplete="off"
            autoCapitalize="characters"
            value={plate}
            maxLength={20}
            error={fieldError(problem, 'plate', errorText)}
            onChange={(e) => setPlate(e.target.value)}
          />
          <Field
            label={t('seats')}
            type="number"
            inputMode="numeric"
            min={0}
            max={120}
            ltr
            value={seats}
            error={fieldError(problem, 'seats', errorText)}
            onChange={(e) => setSeats(e.target.value)}
          />
          {problem && !problem.field ? <Notice tone="error">{errorText(problem)}</Notice> : null}
          <Button type="submit" size="lg" block loading={busy && !confirmDelete}>
            {busy && !confirmDelete ? tc('saving') : tc('save')}
          </Button>
          {editing ? (
            confirmDelete ? (
              <div className="inset flex flex-col gap-3">
                <p className="font-semibold">{t('deleteConfirm', { plate: editing.plate })}</p>
                <Button variant="danger" block loading={busy} onClick={() => void remove()} icon={<Trash2 aria-hidden className="size-5" />}>
                  {t('deleteYes')}
                </Button>
                <Button variant="ghost" block onClick={() => setConfirmDelete(false)}>
                  {tc('cancel')}
                </Button>
              </div>
            ) : (
              <Button variant="ghost" block onClick={() => setConfirmDelete(true)} icon={<Trash2 aria-hidden className="size-5" />}>
                {t('delete')}
              </Button>
            )
          ) : null}
        </form>
      </Sheet>
    </>
  );
}
