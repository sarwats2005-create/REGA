'use client';

import { BusFront, ChevronDown, History as HistoryIcon, Search, Navigation2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { AdminLiveMap } from '@/components/map/AdminLiveMap';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { getBrowserSupabase } from '@/lib/supabase/client';
import { fleetState, type Bus, type Fix } from '@/lib/fleet';

const date = (ms: number) => new Date(ms + 10800000).toISOString().slice(0,10);
const clock = (at: string) => new Date(Date.parse(at)+10800000).toISOString().slice(11,19);
function duration(seconds: number) {
  const s = Math.max(0,Math.floor(seconds));
  return [Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(n=>String(n).padStart(2,'0')).join(':');
}

export function Fleet() {
  const t = useTranslations('fleet');
  const [filter,setFilter] = useState<'all' | ReturnType<typeof fleetState>>('all');
  const [query,setQuery] = useState('');
  const [rows,setRows] = useState<Bus[]>([]);
  const [now,setNow] = useState(0);
  const [error,setError] = useState(false);
  const [loaded,setLoaded] = useState(false);
  const [focused,focusBus] = useState<string|null>(null);
  const [selected,select] = useState<Bus|null>(null);
  const [day,setDay] = useState('');
  useEffect(()=>{
    let active=true;
    let timer: ReturnType<typeof setTimeout>;
    async function poll(){
      const result=await getBrowserSupabase().rpc('fleet_overview').abortSignal(AbortSignal.timeout(12000));
      if (!active) return;
      setNow(Date.now());
      setLoaded(true);
      setError(!!result.error);
      setRows((result.data ?? []) as unknown as Bus[]);
      timer=setTimeout(poll,5000);
    }
    void poll();
    const tick=setInterval(()=>setNow(Date.now()),1000);
    return ()=>{active=false; clearTimeout(timer); clearInterval(tick)};
  },[]);
  const age=(at:string)=> (now-Date.parse(at))/1000;
  const buses=rows.map(b=>{
    const state=fleetState(b.fix,now);
    const phone=b.source==='phone' && b.last && age(b.last)<=30 && b.phoneLat!=null && b.phoneLng!=null;
    const point=phone ? {lat:b.phoneLat!,lng:b.phoneLng!,heading:undefined} : b.fix;
    return {b,state,phone,point};
  });
  if(error) return <Card role="alert">{t('error')} · {t('loading')}</Card>;
  if(!loaded) return <div className="skeleton h-64 rounded-3xl" role="status"><span className="sr-only">{t('loading')}</span></div>;
  if(selected && rows.some(({id})=>id===selected.id)) return <>
    <Button onClick={()=>select(null)}>{t('live')}</Button>
    <Card><label>{selected.plate} · {t('replay')}
      <input className="block min-h-12" type="date" value={day} max={date(now)} min={date(now-30*86400000)} onChange={e=>setDay(e.target.value)}/>
    </label></Card>
    {day && <History key={day} bus={selected} day={day}/>}
  </>;
  const visible=buses.filter(({b,state})=>
    (filter==='all'||filter===state) && b.plate.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())
  );
  const target=visible.find(x=>x.b.id===focused && x.point);
  return <>
    <div className="fleet-filters" role="group" aria-label={t('title')}>
      {(['all','moving','idle','parked','offline','unknown'] as const).map(s=>{
        const count=s==='all'?buses.length:buses.filter(x=>x.state===s).length;
        if(s==='unknown'&&!count&&filter!==s) return null;
        return <button key={s} type="button" aria-pressed={filter===s} onClick={()=>{focusBus(null);setFilter(filter===s?'all':s)}}>
          {s==='all'?t('title'):t(s)} <b>{count}</b>
        </button>
      })}
    </div>
    <AdminLiveMap fallbackCenter={{lat:36.19,lng:44.01}} status={visible.some(x=>x.point)?t('live'):t('empty')} buses={(target?[target]:visible).flatMap(({b,point,state,phone})=>
      point?[{id:b.id,label:b.plate,lat:point.lat,lng:point.lng,heading:point.heading,stale:!phone&&state==='offline'}]:[])}/>
    {target && <Button variant="secondary" onClick={()=>focusBus(null)}>{t('live')} · {visible.length}</Button>}
    <label className="fleet-search">
      <Search size={20} aria-hidden />
      <input type="search" value={query} placeholder={t('search')} aria-label={t('search')} onChange={e=>{focusBus(null);setQuery(e.target.value)}}/>
    </label>
    {!visible.length && <p className="py-4 text-center text-muted">{t('none')}</p>}
    <div className="grid gap-3">
      {visible.map(({b,state,phone,point})=>{
        const f=b.fix;
        const fresh=f && state!=='offline';
        const since=f?.off_since ?? f?.state_since;
        const notices=[
          b.trip && b.last && age(b.last)>180 && t('silent'),
          fresh && f.speed>b.limit && t('fast')+' · '+b.limit+' km/h',
          state==='moving' && !b.trip && t('outside'),
        ].filter(Boolean);
        return <details key={b.id} className="fleet-row surface">
          <summary>
            <span className="fleet-bus" data-state={state}><BusFront size={22} aria-hidden /></span>
            <span className="min-w-0">
              <strong className="block break-words text-lg"><bdi>{b.plate}</bdi></strong>
              <span className="text-sm text-muted">{b.device?t(state):t('unassigned')}{phone && ' · '+t('phone')}</span>
            </span>
            <span className="text-end">
              {fresh && state==='moving' ? <bdi className="font-bold">{Math.round(f.speed)} km/h</bdi>
                : f && <bdi>{duration(age(fresh && since?since:f.at))}</bdi>}
              {fresh && state==='moving' &&
                <span className="flex items-center justify-end gap-1 text-sm text-muted">
                  <Navigation2 size={14} aria-hidden style={{transform:'rotate('+f.heading+'deg)'}}/>{Math.round(f.heading)}°
                </span>}
              {state==='offline' && f && <small className="block text-muted">{t('last')}</small>}
            </span>
            <ChevronDown className="fleet-toggle" aria-hidden size={18}/>
            {notices.length>0 && <span className="col-span-full text-sm font-semibold text-warn">{notices.join(' · ')}</span>}
          </summary>
          <div className="px-4 pb-4">
            {point && <Button block variant="secondary" className="mb-3" icon={<Navigation2 size={18} aria-hidden/>}
              onClick={()=>{focusBus(b.id);window.scrollTo(0,0)}}>{t('locate')}<span className="sr-only"> <bdi>{b.plate}</bdi></span></Button>}
            {f && <dl className="fleet-data">
              <div><dt>{t('ignition')}</dt><dd>{fresh&&f.ignition!=null?t(f.ignition?'on':'off'):t('unknown')}</dd></div>
              <div><dt>{t('last')}</dt><dd><bdi>{date(Date.parse(f.at))} · {clock(f.at)}</bdi></dd></div>
              <div><dt>{t('today')}</dt><dd><bdi>{duration(b.seconds??0)} · {(b.km??0).toFixed(1)} km</bdi></dd></div>
              <div><dt>{t('voltage')}</dt><dd>{f.voltage??'—'} V</dd></div>
              <div><dt>HDOP</dt><dd>{f.hdop??'\u2014'}</dd></div>
              <div><dt>{t('signal')}</dt><dd>{f.signal??'—'}</dd></div>
              <div><dt>{t('satellites')}</dt><dd>{f.satellites??'—'}</dd></div>
            </dl>}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <small>{b.device?t('tracker')+' •••• '+b.device:'—'}</small>
              <Button variant="secondary" icon={<HistoryIcon size={18} aria-hidden/>} onClick={()=>{
                setDay(date(now));select(b);window.scrollTo(0,0);
              }}>{t('history')}</Button>
            </div>
          </div>
        </details>;
      })}
    </div>
  </>;
}

function History({bus,day}:{bus:Bus;day:string}){
  const t=useTranslations('fleet');
  const [points,setPoints]=useState<Fix[]|null>(null);
  const [index,setIndex]=useState(0);
  const [play,setPlay]=useState(false);
  const [error,setError]=useState(false);
  useEffect(()=>{
    let active=true;
    void getBrowserSupabase().rpc('fleet_history',{p_bus:bus.id,p_day:day}).then(result=>{
      if(active){setError(!!result.error);setPoints((result.data??[]) as unknown as Fix[])}
    });
    return ()=>{active=false};
  },[day,bus.id]);
  useEffect(()=>{
    if(!play || !points) return;
    const timer=setInterval(()=>setIndex(i=>(i+1)%points.length),350);
    return ()=>clearInterval(timer);
  },[play,points]);
  const f=points?.[index];
  if(!points || !f) return <Card>{t(error?'error':points?'empty':'loading')}</Card>;
  return <>
    <AdminLiveMap fallbackCenter={f} status={t('history')} buses={[{...f,id:f.at,label:bus.plate,stale:false}]}/>
    <Card className="grid gap-3">
      <bdi>{clock(f.at)} · {Math.round(f.speed)} km/h · {Math.round(f.heading)}°</bdi>
      <input aria-label={t('history')} type="range" min={0} max={points.length-1} value={index} onChange={e=>setIndex(Number(e.target.value))}/>
      <Button onClick={()=>setPlay(!play)}>{t(play?'pause':'play')}</Button>
    </Card>
  </>;
}
