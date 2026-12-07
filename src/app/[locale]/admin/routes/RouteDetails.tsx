'use client';

import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Bus, Check, UserRound } from 'lucide-react';
import { Avatar } from '@/components/admin/Avatar';
import { SectionCard } from '@/components/admin/SectionCard';
import { ArrowRight01, PencilEdit02 } from '@/components/icons/animated';
import { Field } from '@/components/ui/Field';
import { Notice } from '@/components/ui/Notice';
import { Sheet } from '@/components/ui/Sheet';
import { TimePicker } from '@/components/ui/TimePicker';
import { hoursText, routeFit, type SchoolHours } from '@/lib/school-hours';
import type { RouteType } from '@/types/database';

export interface RouteDetailsValues {
  name: string;
  type: RouteType;
  startTime: string;
  busId: string;
  driverId: string;
}

export interface BusOption {
  id: string;
  plate: string;
}

export interface DriverOption {
  id: string;
  fullName: string;
  avatar: string | null;
}

/**
 * The route's name, morning/afternoon (two big buttons) and start time, then the bus and the driver
 * as rows you tap to pick from a list (plate / avatar). Controlled: the parent keeps the values.
 */
export function RouteDetailsFields({
  values,
  onChange,
  errors,
  buses,
  drivers,
  hours,
}: {
  values: RouteDetailsValues;
  onChange: (next: RouteDetailsValues) => void;
  errors: { name?: string | null; startTime?: string | null };
  buses: BusOption[];
  drivers: DriverOption[];
  /** The school hours, for the hint under the start time. */
  hours?: SchoolHours;
}) {
  const t = useTranslations('routes');
  const tc = useTranslations('common');
  const [open, setOpen] = useState<'bus' | 'driver' | null>(null);
  const set = (patch: Partial<RouteDetailsValues>) => onChange({ ...values, ...patch });
  const pick = (patch: Partial<RouteDetailsValues>) => {
    set(patch);
    setOpen(null);
  };

  const bus = buses.find((b) => b.id === values.busId);
  const driver = drivers.find((d) => d.id === values.driverId);

  return (
    <>
      <SectionCard icon={<PencilEdit02 size={18} />} title={t('details')}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_11rem]">
          <Field
            label={t('name')}
            hint={t('nameHint')}
            value={values.name}
            error={errors.name}
            onChange={(e) => set({ name: e.target.value })}
            autoComplete="off"
          />
          <TimePicker
            label={t('startTime')}
            hint={hours ? `${t('startTimeHint')} ${t('schoolHoursLine', { hours: hoursText(hours) })}` : t('startTimeHint')}
            value={values.startTime}
            error={errors.startTime}
            onChange={(startTime) => set({ startTime })}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <p className="font-semibold" id="route-type-label">
            {t('type')}
          </p>
          <div className="segmented" role="group" aria-labelledby="route-type-label">
            {(['morning', 'afternoon'] as const).map((type) => (
              <button key={type} type="button" aria-pressed={values.type === type} onClick={() => set({ type })}>
                {t(`types.${type}`)}
              </button>
            ))}
          </div>
        </div>
      </SectionCard>

      <SectionCard icon={<Bus aria-hidden className="size-[18px]" />} title={t('busAndDriver')}>
        <button type="button" className="choose-row" onClick={() => setOpen('bus')} aria-haspopup="dialog">
          {bus ? (
            <span className="plate num">{bus.plate}</span>
          ) : (
            <span className="avatar sm choose-empty" aria-hidden>
              <Bus className="size-5" />
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">{bus ? t('bus') : t('chooseBus')}</span>
            {!bus ? <span className="block truncate text-sm text-muted">{buses.length === 0 ? t('noBusesYet') : t('chooseLater')}</span> : null}
          </span>
          <ArrowRight01 aria-hidden size={20} className="flex-none text-dove rtl:rotate-180" />
        </button>
        <button type="button" className="choose-row" onClick={() => setOpen('driver')} aria-haspopup="dialog">
          {driver ? (
            <Avatar kind="driver" id={driver.id} avatar={driver.avatar} size="sm" />
          ) : (
            <span className="avatar sm choose-empty" aria-hidden>
              <UserRound className="size-5" />
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">{driver ? driver.fullName : t('chooseDriver')}</span>
            <span className="block truncate text-sm text-muted">
              {driver ? t('driver') : drivers.length === 0 ? t('noDriversYet') : t('chooseLater')}
            </span>
          </span>
          <ArrowRight01 aria-hidden size={20} className="flex-none text-dove rtl:rotate-180" />
        </button>
      </SectionCard>

      <Sheet open={open === 'bus'} onClose={() => setOpen(null)} title={t('chooseBus')} closeLabel={tc('close')}>
        <ul className="rows-in-card">
          {buses.map((b) => (
            <li key={b.id}>
              <PickOption selected={values.busId === b.id} onPick={() => pick({ busId: b.id })}>
                <span className="plate num">{b.plate}</span>
              </PickOption>
            </li>
          ))}
          <li>
            <PickOption selected={values.busId === ''} onPick={() => pick({ busId: '' })}>
              <span className="text-muted">{t('chooseLater')}</span>
            </PickOption>
          </li>
        </ul>
        {buses.length === 0 ? <p className="py-3 text-center text-muted">{t('noBusesYet')}</p> : null}
      </Sheet>

      <Sheet open={open === 'driver'} onClose={() => setOpen(null)} title={t('chooseDriver')} closeLabel={tc('close')}>
        <ul className="rows-in-card">
          {drivers.map((d) => (
            <li key={d.id}>
              <PickOption selected={values.driverId === d.id} onPick={() => pick({ driverId: d.id })}>
                <Avatar kind="driver" id={d.id} avatar={d.avatar} size="sm" />
                <span className="min-w-0 truncate font-medium">{d.fullName}</span>
              </PickOption>
            </li>
          ))}
          <li>
            <PickOption selected={values.driverId === ''} onPick={() => pick({ driverId: '' })}>
              <span className="text-muted">{t('chooseLater')}</span>
            </PickOption>
          </li>
        </ul>
        {drivers.length === 0 ? <p className="py-3 text-center text-muted">{t('noDriversYet')}</p> : null}
      </Sheet>
    </>
  );
}

/** One choice in a pick list: the whole row is the button; the chosen one has a blue tick at the end. */
function PickOption({ selected, onPick, children }: { selected: boolean; onPick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="pick-row w-full text-start" aria-pressed={selected} onClick={onPick}>
      <span className="flex min-w-0 flex-1 items-center gap-3">{children}</span>
      <span className={`pick-tick ${selected ? 'on' : ''}`} aria-hidden>
        {selected ? <Check className="size-4" /> : null}
      </span>
    </button>
  );
}

/** Orange warning when the route does not fit the school hours (a hint only; saving still works). */
export function RouteFitNotice({ type, startTime, hours }: { type: RouteDetailsValues['type']; startTime: string; hours: SchoolHours }) {
  const t = useTranslations('routes');
  const fit = routeFit(type, startTime, hours);
  if (!fit) return null;
  return (
    <Notice tone="warn">
      {fit === 'late' ? t('lateWarning', { time: startTime, start: hours.start }) : t('earlyWarning', { time: startTime, end: hours.end })}
    </Notice>
  );
}
