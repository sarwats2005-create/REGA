'use client';

import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { Armchair, Bus, Route, Trash2 } from 'lucide-react';
import { AnimateIcon, ArrowRight01, PlusSign } from '@/components/icons/animated';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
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
  drivers: string[];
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
      const result = await saveBus({
        id: editing?.id ?? null,
        plate,
        seats: seatCount,
      });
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
      <section className="surface flex flex-col gap-3 p-4" aria-label={t('planLabel')}>
        <div className="flex items-center gap-3">
          <span className="min-w-0 flex-1">
            <span className="block text-sm text-muted">{t('planLabel')}</span>
            <span className="flex items-baseline gap-1.5">
              <span className="disp num text-3xl">{buses.length}</span>
              <span className="text-muted">{t('planOf', { limit })}</span>
            </span>
          </span>
          <Button disabled={full} onClick={() => start(null)} icon={<PlusSign aria-hidden size={20} />} className="flex-none px-4">
            <span className="lg:hidden">{tc('add')}</span>
            <span className="hidden lg:inline">{t('add')}</span>
          </Button>
        </div>
        <span className="progress-line" aria-hidden>
          <span
            style={{
              inlineSize: `${limit > 0 ? Math.min(100, (buses.length / limit) * 100) : 0}%`,
            }}
          />
        </span>
        {full ? <p className="text-sm text-warn">{t('planFull')}</p> : null}
      </section>

      {buses.length === 0 ? (
        <Card>
          <EmptyState icon={<Bus className="size-7" />} tone="orange" title={t('emptyTitle')} body={t('emptyBody')} />
        </Card>
      ) : (
        <ul className="list-card">
          {buses.map((bus) => (
            <li key={bus.id}>
              <AnimateIcon animateOnHover animateOnTap asChild>
                <button
                  type="button"
                  onClick={() => start(bus)}
                  className="list-row list-row-roomy w-full text-start"
                  aria-label={`${t('edit')} ${bus.plate}`}
                >
                  <span className="plate num flex-none" dir="ltr">
                    {bus.plate}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <span className={`block break-words font-medium ${bus.drivers.length ? '' : 'text-warn'}`}>
                      {bus.drivers.length ? (
                        <>
                          <bdi>{bus.drivers[0]}</bdi>
                          {bus.drivers.length > 1 ? <bdi className="num"> +{bus.drivers.length - 1}</bdi> : null}
                        </>
                      ) : (
                        t('noDriver')
                      )}
                    </span>
                    {/* Roomy row (owner 2026-12-12): seats and routes as icon + number; words for screen readers. */}
                    <span className="flex flex-wrap gap-1.5">
                      <span className="count-chip" role="img" aria-label={t('seatsShort', { count: bus.seats })}>
                        <Armchair aria-hidden className="size-4" />
                        <span className="num">{bus.seats}</span>
                      </span>
                      <span
                        className="count-chip"
                        data-tone={bus.routes ? undefined : 'orange'}
                        role="img"
                        aria-label={t('routesShort', { count: bus.routes })}
                      >
                        <Route aria-hidden className="size-4" />
                        <span className="num">{bus.routes}</span>
                      </span>
                    </span>
                  </span>
                  <ArrowRight01 aria-hidden size={20} className="flex-none text-dove rtl:rotate-180" />
                </button>
              </AnimateIcon>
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
