'use client';

import { useEffect, useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { RadioTower } from 'lucide-react';
import { AdminLiveMap } from '@/components/map/AdminLiveMap';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { Notice } from '@/components/ui/Notice';
import { changeTracker } from '@/lib/actions/tracker';
import { getBrowserSupabase } from '@/lib/supabase/client';
import { fleetState, type Fix, type decodeReport } from '@/lib/fleet';

type Report = Omit<NonNullable<ReturnType<typeof decodeReport>>, 'imei'|'lat'|'lng'>;
type Trial = {
  suffix: string; expires_at: string; received_at: string|null; packets: number;
  last_report: Report|null; last_fix: Fix|null; off_since: string|null;
};

function elapsed(now:number, at:string) {
  const s = Math.max(0, Math.floor((now-Date.parse(at))/1000));
  return [Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(n=>String(n).padStart(2,'0')).join(':');
}

export function TrackerTest({configured}:{configured:boolean}) {
  const t = useTranslations('tracker');
  const f = useTranslations('fleet');
  const [trial,setTrial] = useState<Trial|null>();
  const [now,setNow] = useState(0);
  const [problem,setProblem] = useState<'failed'|'conflict'|null>(null);
  const [readError,setReadError] = useState(false);
  const [pending,start] = useTransition();
  const [revision,reload] = useState(0);
  useEffect(()=>{
    let active=true;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      const result = await getBrowserSupabase().rpc('owner_tracker_trial',{p_command:'read'}).abortSignal(AbortSignal.timeout(12000));
      if (!active) return;
      setNow(Date.now());
      setReadError(!!result.error);
      if (!result.error) setTrial(result.data as unknown as Trial|null);
      timer=setTimeout(poll,5000);
    }
    void poll();
    const tick=setInterval(()=>setNow(Date.now()),1000);
    return ()=>{active=false;clearTimeout(timer);clearInterval(tick)};
  },[revision]);
  function change(imei?:string) {
    start(async()=>{
      const result = await changeTracker(imei ? {command:'start',imei} : {command:'stop'}).catch(()=>'failed' as const);
      setProblem(result==='saved'?null:result);
      if (result==='saved') { setTrial(undefined);reload(n=>n+1); }
    });
  }
  const fix=trial?.last_fix;
  const report=trial?.last_report;
  const state=fleetState(fix??null,now);
  const live=report?.quality==='fix' && state!=='offline';
  const status=!report?t('waiting'):report.quality==='no_fix'?t('noFix'):f(state);
  return <>
    <Notice tone={configured?'info':'warn'}>{configured?t('private'):t('secret')}</Notice>
    {problem && <Notice tone="error">{t(problem)}</Notice>}
    {readError ? <Notice tone="error">{t('readError')}</Notice> :
      trial===undefined ? <Card>{f('loading')}</Card> :
      !trial ? <Card>
        <form className="grid gap-4" onSubmit={event=>{
          event.preventDefault();
          change(String(new FormData(event.currentTarget).get('imei')));
        }}>
          <Field label="FMC920 · IMEI" name="imei" ltr required inputMode="numeric" pattern="[0-9]{15}" maxLength={15} autoComplete="off" hint={t('hint')}/>
          <Button type="submit" block icon={<RadioTower aria-hidden size={20}/>} disabled={!configured} loading={pending}>{t('start')}</Button>
        </form>
      </Card> :
      <>
        <Card>
          <div className="flex flex-wrap justify-between gap-2">
            <strong dir="ltr">FMC920 · •••• {trial.suffix}</strong>
            <span className="pill" data-tone={live?'green':'orange'}>{status}</span>
          </div>
          <p className="mt-3 text-sm text-muted">{t('remaining')} <bdi>{elapsed(Date.parse(trial.expires_at),new Date(now).toISOString())}</bdi></p>
        </Card>
        {fix && <AdminLiveMap fallbackCenter={fix} status={live?f('live'):f('last')} buses={[{...fix,id:trial.suffix,label:'FMC920',stale:!live}]}/>}
        <Card>
          <h2 className="font-semibold">{t('diagnostics')}</h2>
          <dl className="fleet-data mt-3">
            <div><dt>{t('packets')}</dt><dd>{trial.packets}</dd></div>
            <div><dt>{t('received')}</dt><dd dir="ltr">{trial.received_at?elapsed(now,trial.received_at):'—'}</dd></div>
            <div><dt>{f('last')}</dt><dd dir="ltr">{fix?elapsed(now,fix.at):'—'}</dd></div>
            {report && <>
              <div><dt>{t('speed')}</dt><dd dir="ltr">{live && fix ? Math.round(fix.speed)+' km/h · '+Math.round(fix.heading)+'°':'—'}</dd></div>
              <div><dt>{f('ignition')}</dt><dd>{report.ignition==null?f('unknown'):f(report.ignition?'on':'off')}</dd></div>
              {trial.off_since && live && <div><dt>{f('off')}</dt><dd dir="ltr">{elapsed(now,trial.off_since)}</dd></div>}
              <div><dt>{f('voltage')}</dt><dd dir="ltr">{report.voltage??'—'} V</dd></div>
              <div><dt>{t('backup')}</dt><dd dir="ltr">{report.battery??'—'} V</dd></div>
              <div><dt>{f('signal')}</dt><dd>{report.signal??'—'}</dd></div>
              <div><dt>{f('satellites')}</dt><dd>{report.satellites??'—'}</dd></div>
              <div><dt>HDOP</dt><dd>{report.hdop??'—'}</dd></div>
            </>}
          </dl>
          <Button variant="secondary" block loading={pending} onClick={()=>change()}>{t('stop')}</Button>
        </Card>
      </>}
  </>;
}
