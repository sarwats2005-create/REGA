'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Notice } from '@/components/ui/Notice';
import { changeTracker } from '@/lib/actions/tracker';
import { useRouter } from '@/i18n/navigation';

export type DeviceRow = {id:string; plate:string; suffix:string|null; enabled:boolean|null; limit:number|null};

export function PairDevices({school,devices}:{school:string;devices:DeviceRow[]|null}) {
  const t=useTranslations('tracker');
  const f=useTranslations('fleet');
  const router=useRouter();
  const [busy,start]=useTransition();
  const [result,setResult]=useState<'failed'|'conflict'|'saved'|null>(null);
  return <Card>
    <h2 className="text-lg font-bold">{t('devices')}</h2>
    {result && <Notice tone={result==='saved'?'success':'error'}>{t(result)}</Notice>}
    {!devices ? <p>{t('readError')}</p> : devices.length===0 ? <p>{t('addBus')}</p> :
      devices.map(d=><details key={d.id+(d.suffix??'')} className="border-b border-line">
        <summary className="cursor-pointer py-4"><bdi className="font-semibold">{d.plate}</bdi> · {d.suffix?
          <><bdi>•••• {d.suffix}</bdi> · {d.enabled?f('on'):f('off')}</>:f('unassigned')}</summary>
        <form className="grid gap-3 pb-4" onSubmit={event=>{
          event.preventDefault();
          const form=event.currentTarget;
          const data=new FormData(form);
          start(async()=>{
            const status=await changeTracker({
              school,bus:d.id,command:d.suffix?'remove':'pair',imei:data.get('imei'),limit:Number(data.get('limit')??60)
            }).catch(()=>'failed' as const);
            setResult(status);
            if(status==='saved') {form.reset();router.refresh();}
          });
        }}>
          <Field name="imei" required label="IMEI" inputMode="numeric" autoComplete="off" ltr pattern="[0-9]{15}" maxLength={15} hint={d.suffix?t('confirm'):t('hint')}/>
          {!d.suffix && <Field name="limit" label={t('limit')} type="number" min={5} max={160} required defaultValue={60} ltr />}
          <Button type="submit" loading={busy} variant={d.suffix?'danger':'primary'}>{t(d.suffix?'remove':'pair')}</Button>
        </form>
      </details>)}
  </Card>;
}
