import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeFix, decodeReport, fleetState } from './fleet';

const device = {id:1, uniqueId:'123456789012345'};
const position = {deviceId:1, fixTime:'2026-12-17T07:00:00.000+00:00', valid:true,
  latitude:36, longitude:44, speed:10, course:230, attributes:{ ignition:false, power:12.3 }};
test('Traccar uses knots and fix time. Reject mismatched, invalid and stale fixes',()=>{
  const f = decodeFix({device,position});
  assert.equal(f?.speed,18.52);
  assert.equal(decodeFix({device,position:{...position,fixTime:'2026-12-17T07:00:00.000+0000'}})?.at,position.fixTime);
  assert.equal(f?.voltage,12.3);
  for(const patch of [{valid:false},{deviceId:2},{latitude:-100},{attributes:{outdated:true}},{fixTime:'yesterday'}])
    assert.equal(decodeFix({device,position:{...position,...patch}}),null);
});
test('Loss of signal never implies parked',()=>{
  const f=decodeFix({device,position});
  assert.ok(f);
  const now=Date.parse(f.at);
  assert.equal(fleetState(f,now),'moving');
  assert.equal(fleetState(f,now+31000),'offline');
  assert.equal(fleetState({...f,speed:0},now+600000),'parked');
  assert.equal(fleetState({...f,speed:0},now+970000),'offline');
  assert.equal(fleetState({...f,speed:0,ignition:true},now),'idle');
});

test('A no-fix report keeps live device telemetry without reusing old vehicle coordinates',()=>{
  const deviceTime='2026-12-17T07:00:20Z';
  for (const patch of [{valid:false},{outdated:true},{attributes:{sat:0}}]) {
    const report=decodeReport({device,position:{...position,deviceTime,...patch}});
    assert.equal(report?.quality,'no_fix');
    assert.equal(report?.at,deviceTime);
    assert.equal(report?.lat,null);
    assert.equal(report?.lng,null);
  }
});
