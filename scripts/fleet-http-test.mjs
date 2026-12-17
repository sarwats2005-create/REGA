// node --conditions=react-server --import tsx scripts/fleet-http-test.mjs
// Exercise the production handler with a disposable local PostgREST receiver.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';

export async function verifyForwarder(db) {
const received = [];
const mock = createServer(async (req,res)=>{
  let body='';
  for await(const chunk of req) body+=chunk;
  const {p}=JSON.parse(body);
  received.push({path:req.url,body:{p}});
  const code=db?(await db.query('select fleet_ingest($1::jsonb) result',[JSON.stringify(p)])).rows[0].result:'trial';
  res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify(code));
});
mock.listen(0,'127.0.0.1');
await once(mock,'listening');
try {
  const secret=randomBytes(32).toString('hex');
  process.env.TRACCAR_FORWARD_SECRET=secret;
  process.env.SUPABASE_SERVICE_ROLE_KEY='local-test-only';
  process.env.NEXT_PUBLIC_SUPABASE_URL='http://127.0.0.1:'+mock.address().port;
  const { POST }=await import('../src/app/api/tracking/positions/route.ts');
  const send=(body,token=secret)=>POST(new Request('http://localhost/api/tracking/positions',{
    method:'POST',headers:{authorization:'Bearer '+token},body:JSON.stringify(body)
  }));
  const body={device:{id:1,uniqueId:'123456789012345'},position:{
    deviceId:1,valid:true,latitude:36,longitude:44,course:120,speed:10,
    fixTime:new Date(Date.now()-1000).toISOString(),attributes:{ignition:true,power:13.5,battery:3.95,motion:true,sat:8,rssi:4,hdop:1.2},
  }};
  assert.equal((await send(body,'bad')).status,401);
  assert.equal((await send({device:body.device})).status,422);
  assert.equal(received.length,0);
  assert.equal((await send({padding:'x'.repeat(65537)})).status,413);
  const result=await send(body);
  assert.equal(result.status,204);
  assert.equal(result.headers.get('X-Rega-Result'),'trial');
  assert.equal(received.length,1);
  assert.equal(received[0].path,'/rest/v1/rpc/fleet_ingest');
  assert.equal(received[0].body.p.speed,18.52);
  assert.equal(received[0].body.p.imei,body.device.uniqueId);
  if(db) {
    const state=async()=>(await db.query("select owner_tracker_trial('read') t")).rows[0].t;
    const trial=await state();
    assert.equal(trial.last_fix.speed,18.52);
    assert.equal(trial.last_report.battery,3.95);
    assert.equal(trial.last_report.signal,4);
    assert.equal(trial.last_report.motion,true);
    assert.equal((await send(body)).headers.get('X-Rega-Result'),'replayed');
    const withoutFix={...body,position:{...body.position,deviceTime:new Date().toISOString(),outdated:true}};
    assert.equal((await send(withoutFix)).headers.get('X-Rega-Result'),'trial');
    assert.equal((await state()).last_report.quality,'no_fix');
    assert.equal((await state()).last_report.lat,undefined);
    assert.equal((await state()).last_fix.at,trial.last_fix.at);
  }
  console.log('Fleet HTTP checks passed');
} finally {
  mock.close();
}

}
if (import.meta.main) await verifyForwarder();
