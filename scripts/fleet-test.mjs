// In-memory PostGIS harness. No network, no project credentials.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const load = createRequire(process.env.FLEET_TEST_MODULES || import.meta.url);
const { PGlite } = load('@electric-sql/pglite');
const { postgis } = load('@electric-sql/pglite-postgis');
const db = new PGlite({extensions:{postgis}});
const read = path => fs.readFileSync(path,'utf8');
try {
 await db.exec(`create schema auth; create schema extensions; create schema realtime; create schema cron;
 create role anon; create role authenticated; create role service_role;
 create table auth.users(id uuid primary key, email text, phone text,created_at timestamptz,aud text,role text);
 create function auth.uid() returns uuid language sql as $$select (current_setting('request.jwt.claims',true)::jsonb->>'sub')::uuid$$;
 create function auth.role() returns text language sql as $$select current_setting('request.jwt.claims',true)::jsonb->>'role'$$;
 create table realtime.messages(extension text);
 create function realtime.topic() returns text language sql as $$select ''::text$$;
 create function realtime.send(jsonb,text,text,boolean) returns void language plpgsql as $$begin end$$;
 create function cron.schedule(text,text,text) returns int language sql as $$select 1$$;
 create function extensions.digest(text,text) returns bytea language sql as $$select null::bytea$$;`);
 for(const file of fs.readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort()){
  console.log(file);
  await db.exec(read('supabase/migrations/'+file).replace(/^create extension .*?(pg_net|pg_cron|pgcrypto).*$/gmi,''));
 }
 await db.exec(read('scripts/sql/smoke-0028.sql').split('select case when afternoon_start')[0].replace(/^\\.*$/gm,''));
 await db.exec(`insert into buses(id,school_id,plate) values ('55555555-0000-4000-a000-000000000001','11111111-0000-4000-a000-000000000001','TEST');
 update schools set school_days=array[0,1,2,3,4,5,6]::smallint[];
 update routes set bus_id='55555555-0000-4000-a000-000000000001',start_time=(now() at time zone 'Asia/Baghdad')::time,afternoon_start=((now() at time zone 'Asia/Baghdad')+interval '6 hours')::time where name='Smoke Route';
 insert into fleet_devices(imei,bus_id,school_id,auto_start,morning_origin,enrolled_at)
 select '123456789012345',id,school_id,true,'POINT(44 36)',now()-interval '1 day' from buses;`);
 const receive=async(seconds,lat,imei='123456789012345')=>db.query("select fleet_receive(jsonb_build_object('at',now()-$1::int*interval '1 second','lat',$2::float8,'lng',44,'imei',$3::text,'ignition',true,'speed',30,'heading',20))",[seconds,lat,imei]);
 const first=async sql=>(await db.query(sql)).rows[0];
 await receive(25,36,'000000000000000');
 assert.equal((await first('select count(*) n from fleet_fixes')).n,0);
 await receive(20,36);
 assert.equal((await first('select count(*) n from trips')).n,0);
 await receive(10,36.002);
 await receive(10,36.002);
 await receive(300,36.003);
 assert.equal((await first('select count(*) n from bus_positions')).n,1);
 assert.equal((await first('select count(*) n from fleet_fixes')).n,3);
 const asUser=async id=>db.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({role:'authenticated',sub:'22222222-0000-4000-a000-00000000000'+id})]);
 await asUser(1);
 assert.equal((await first('select fleet_overview() f')).f[0].fix.lat,36.002);
 for(const id of [2,4,5]){
 await asUser(id);
 assert.deepEqual((await first("select fleet_history('55555555-0000-4000-a000-000000000001',today_baghdad()) h")).h,[]);
 assert.deepEqual((await first('select fleet_overview() f')).f,[]);
 }

 await asUser(2);
 assert.equal((await db.query("select * from driver_today_routes() where route_name='Smoke Route'")).rows.length,2);
 const phone=()=>db.exec("select driver_post_position(id,36,44,1,45,10,now()) from trips where status='running'");
 await phone();
 assert.equal((await first('select count(*) n from bus_positions')).n,1);
 await db.exec("update bus_positions set at=now()-interval '45 seconds'; update fleet_fixes set at=at-interval '45 seconds'; update trips set started_at=now()-interval '1 minute'");
 await phone();
 assert.equal((await first('select source from bus_positions order by at desc limit 1')).source,'phone');
 await db.exec("update bus_positions set at=now()-interval '12 seconds' where source='phone'");
 await receive(7,36.003);
 assert.equal((await first('select source from bus_positions order by at desc limit 1')).source,'phone');
 await receive(3,36.004);
 assert.equal((await first('select source from bus_positions order by at desc limit 1')).source,'tracker');
 await db.exec("update trips set status='finished', ended_at=now() where status='running'");
 await receive(1,36.005);
 assert.equal((await first('select count(*) n from bus_positions')).n,3);
 assert.equal((await first("select has_function_privilege('authenticated','fleet_receive(jsonb)','execute') allowed")).allowed,false);
 assert.equal((await first("select has_table_privilege('authenticated','fleet_fixes','select') allowed")).allowed,false);

 await db.exec("update routes set afternoon_start=(now() at time zone 'Asia/Baghdad')::time where name='Smoke Route'; update schools set school_point='POINT(44 36)'");
 await db.exec("update fleet_fixes set at=at-interval '10 minutes'");
 await receive(20,36);
 await receive(10,36.002);
 assert.equal((await first("select leg from trips where status='running'")).leg,'afternoon');
 await db.exec("update trips set status='finished',ended_at=now() where status='running'");
 for(const seconds of [8,2]) await db.query("select fleet_receive(jsonb_build_object('at',now()-$1::int*interval '1 second','lat',36,'lng',44,'imei','123456789012345','ignition',false,'speed',0,'heading',0))",[seconds]);
 assert.equal((await first("select extract(epoch from at-off_since)::int n from fleet_fixes order by at desc limit 1")).n,6);
 await asUser(1);
 assert.equal((await first("select jsonb_array_length(fleet_history('55555555-0000-4000-a000-000000000001',(now() at time zone 'Asia/Baghdad')::date)) n")).n>0,true);

 await db.exec("insert into auth.users(id) values('22222222-0000-4000-a000-000000000006'); insert into profiles(id,full_name,role) values ('22222222-0000-4000-a000-000000000006','Test Owner','owner')");
 const denied=async sql=>{
   await db.exec('savepoint denied');
   await assert.rejects(db.exec(sql),/not_allowed|already_paired|device_in_test|wrong_bus|wrong_device|duplicate key/);
   await db.exec('rollback to savepoint denied');
 };
 const school="11111111-0000-4000-a000-000000000001";
 const bus="55555555-0000-4000-a000-000000000001";
 const imei="999999999999999";
 const start="select owner_tracker_trial('start','999999999999999')";
 const pair=(cmd,id=imei)=>"select owner_fleet_pair('"+school+"','"+bus+"','"+id+"',55,'"+cmd+"')";
 await denied(start);
 await denied(pair('remove','123456789012345'));
 assert.equal((await first("select has_function_privilege('authenticated','fleet_ingest(jsonb)','execute') allowed")).allowed,false);
 await asUser(6);
 await denied("select owner_tracker_trial('start','123456789012345')");
 await db.exec(start);
 await db.exec(pair('remove','123456789012345'));
 await denied(pair('pair'));
 await db.exec("update tracker_trials set started_at=now()-interval '10 minutes'");
 const ingest=async (seconds,quality='fix')=>(await db.query("select fleet_ingest(jsonb_build_object('imei','999999999999999','at',now()-$1::integer*interval '1 second','quality',$2::text,'lat',36,'lng',44,'speed',5,'heading',90,'battery',3.8,'ignition',false)) result",[seconds,quality])).rows[0].result;
 const total=(await first('select count(*) n from fleet_fixes')).n;
 assert.equal(await ingest(12),'trial');
 assert.equal(await ingest(12),'replayed');
 assert.equal(await ingest(15),'replayed');
 assert.equal(await ingest(5,'no_fix'),'trial');
 const status=(await first("select owner_tracker_trial('read') t")).t;
 assert.equal(status.packets,2);
 assert.equal(status.last_fix.lat,36);
 assert.equal(status.last_report.lat,undefined);
 assert.equal(status.last_report.quality,'no_fix');
 assert.equal(status.imei,undefined);
 assert.equal((await first('select count(*) n from fleet_fixes')).n,total);
 await db.exec("select owner_tracker_trial('stop')");
 assert.equal(await ingest(4),'unpaired');
 await db.exec(pair('pair'));
 assert.equal(await ingest(2),'old');
 assert.equal(await ingest(0),'fleet');
 assert.equal((await first("select battery from fleet_fixes order by at desc limit 1")).battery.toFixed(1),'3.8');
 await db.exec(pair('remove'));
 await db.exec(start);
 await db.exec("update tracker_trials set expires_at=now()-interval '1 second'");
 assert.equal(await ingest(0),'unpaired');
 assert.equal((await first("select owner_tracker_trial('read') t")).t,null);
 if (process.env.FLEET_HTTP==='1') {
   await db.exec("select owner_tracker_trial('start','123456789012345'); update tracker_trials set started_at=now()-interval '1 minute'");
   const {verifyForwarder}=await import('./fleet-http-test.mjs');
   await verifyForwarder(db);
 }
 console.log('Fleet checks passed');
} catch(e){console.error(e.message,e.detail,e.where,e.position,e.query?.slice(Number(e.position)-75,Number(e.position)+80));process.exitCode=1}
finally{await db.close()}
