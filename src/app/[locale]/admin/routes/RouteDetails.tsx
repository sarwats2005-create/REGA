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

/**
 * A route's details (owner 2026-12-16): every route does a morning trip (homes → school) and an
 * afternoon trip (school → homes). The afternoon bus / driver are '' = the same as the morning.
 */
export interface RouteDetailsValues {
  name: string;
  startTime: string;
  afternoonStart: string;
  busId: string;
  driverId: string;
  pmBusId: string;
  pmDriverId: string;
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

type Picker = 'bus' | 'driver' | 'pmBus' | 'pmDriver';

/**
 * The route's name and its two start times, then the bus and driver for the morning and for the
 * afternoon, as rows you tap to pick from a list (plate / avatar). Controlled: the parent keeps the values.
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
  errors: { name?: string | null; startTime?: string | null; afternoonStart?: string | null };
  buses: BusOption[];
  drivers: DriverOption[];
  /** The school hours, for the hint under the times. */
  hours?: SchoolHours;
}) {
  const t = useTranslations('routes');
  const tc = useTranslations('common');
  const [open, setOpen] = useState<Picker | null>(null);
  const set = (patch: Partial<RouteDetailsValues>) => onChange({ ...values, ...patch });
  const pick = (patch: Partial<RouteDetailsValues>) => {
    set(patch);
    setOpen(null);
  };

  const busById = (id: string) => buses.find((b) => b.id === id);
  const driverById = (id: string) => drivers.find((d) => d.id === id);
  const bus = busById(values.busId);
  const driver = driverById(values.driverId);
  const pmBus = busById(values.pmBusId);
  const pmDriver = driverById(values.pmDriverId);

  const busRow = (which: 'bus' | 'pmBus', chosen: BusOption | undefined, afternoon: boolean) => (
    <button type="button" className="choose-row" onClick={() => setOpen(which)} aria-haspopup="dialog">
      {chosen ? (
        <span className="plate num">{chosen.plate}</span>
      ) : (
        <span className="avatar sm choose-empty" aria-hidden>
          <Bus className="size-5" />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{chosen ? t('bus') : afternoon ? t('sameBus') : t('chooseBus')}</span>
        {!chosen ? (
          <span className="block truncate text-sm text-muted">
            {afternoon ? (bus ? bus.plate : t('noBus')) : buses.length === 0 ? t('noBusesYet') : t('chooseLater')}
          </span>
        ) : null}
      </span>
      <ArrowRight01 aria-hidden size={20} className="flex-none text-dove rtl:rotate-180" />
    </button>
  );

  const driverRow = (which: 'driver' | 'pmDriver', chosen: DriverOption | undefined, afternoon: boolean) => (
    <button type="button" className="choose-row" onClick={() => setOpen(which)} aria-haspopup="dialog">
      {chosen ? (
        <Avatar kind="driver" id={chosen.id} avatar={chosen.avatar} size="sm" />
      ) : (
        <span className="avatar sm choose-empty" aria-hidden>
          <UserRound className="size-5" />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{chosen ? chosen.fullName : afternoon ? t('sameDriver') : t('chooseDriver')}</span>
        <span className="block truncate text-sm text-muted">
          {chosen
            ? t('driver')
            : afternoon
              ? (driver?.fullName ?? t('noDriver'))
              : drivers.length === 0
                ? t('noDriversYet')
                : t('chooseLater')}
        </span>
      </span>
      <ArrowRight01 aria-hidden size={20} className="flex-none text-dove rtl:rotate-180" />
    </button>
  );

  const morningHint = hours ? `${t('morningStartHint')} ${t('schoolHoursLine', { hours: hoursText(hours) })}` : t('morningStartHint');

  return (
    <>
      <SectionCard icon={<PencilEdit02 size={18} />} title={t('details')}>
        <Field
          label={t('name')}
          hint={t('nameHint')}
          value={values.name}
          error={errors.name}
          onChange={(e) => set({ name: e.target.value })}
          autoComplete="off"
        />
        <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2">
          <TimePicker
            label={t('morningStart')}
            hint={morningHint}
            value={values.startTime}
            error={errors.startTime}
            onChange={(startTime) => set({ startTime })}
          />
          <TimePicker
            label={t('afternoonStart')}
            hint={t('afternoonStartHint')}
            value={values.afternoonStart}
            error={errors.afternoonStart}
            onChange={(afternoonStart) => set({ afternoonStart })}
          />
        </div>
      </SectionCard>

      <SectionCard icon={<Bus aria-hidden className="size-[18px]" />} title={t('morningBusAndDriver')}>
        {busRow('bus', bus, false)}
        {driverRow('driver', driver, false)}
      </SectionCard>

      <SectionCard icon={<Bus aria-hidden className="size-[18px]" />} title={t('afternoonBusAndDriver')} hint={t('afternoonBusHint')}>
        {busRow('pmBus', pmBus, true)}
        {driverRow('pmDriver', pmDriver, true)}
      </SectionCard>

      {(['bus', 'pmBus'] as const).map((which) => {
        const field = which === 'bus' ? 'busId' : 'pmBusId';
        return (
          <Sheet key={which} open={open === which} onClose={() => setOpen(null)} title={t('chooseBus')} closeLabel={tc('close')}>
            <ul className="rows-in-card">
              {buses.map((b) => (
                <li key={b.id}>
                  <PickOption selected={values[field] === b.id} onPick={() => pick({ [field]: b.id })}>
                    <span className="plate num">{b.plate}</span>
                  </PickOption>
                </li>
              ))}
              <li>
                <PickOption selected={values[field] === ''} onPick={() => pick({ [field]: '' })}>
                  <span className="text-muted">{which === 'bus' ? t('chooseLater') : t('sameBus')}</span>
                </PickOption>
              </li>
            </ul>
            {buses.length === 0 ? <p className="py-3 text-center text-muted">{t('noBusesYet')}</p> : null}
          </Sheet>
        );
      })}

      {(['driver', 'pmDriver'] as const).map((which) => {
        const field = which === 'driver' ? 'driverId' : 'pmDriverId';
        return (
          <Sheet key={which} open={open === which} onClose={() => setOpen(null)} title={t('chooseDriver')} closeLabel={tc('close')}>
            <ul className="rows-in-card">
              {drivers.map((d) => (
                <li key={d.id}>
                  <PickOption selected={values[field] === d.id} onPick={() => pick({ [field]: d.id })}>
                    <Avatar kind="driver" id={d.id} avatar={d.avatar} size="sm" />
                    <span className="min-w-0 truncate font-medium">{d.fullName}</span>
                  </PickOption>
                </li>
              ))}
              <li>
                <PickOption selected={values[field] === ''} onPick={() => pick({ [field]: '' })}>
                  <span className="text-muted">{which === 'driver' ? t('chooseLater') : t('sameDriver')}</span>
                </PickOption>
              </li>
            </ul>
            {drivers.length === 0 ? <p className="py-3 text-center text-muted">{t('noDriversYet')}</p> : null}
          </Sheet>
        );
      })}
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

/** Orange warnings when a trip does not fit the school hours (hints only; saving still works). */
export function RouteFitNotice({ startTime, afternoonStart, hours }: { startTime: string; afternoonStart: string; hours: SchoolHours }) {
  const t = useTranslations('routes');
  const morning = routeFit('morning', startTime, hours);
  const afternoon = routeFit('afternoon', afternoonStart, hours);
  if (!morning && !afternoon) return null;
  return (
    <>
      {morning ? <Notice tone="warn">{t('lateWarning', { time: startTime, start: hours.start })}</Notice> : null}
      {afternoon ? <Notice tone="warn">{t('earlyWarning', { time: afternoonStart, end: hours.end })}</Notice> : null}
    </>
  );
}
