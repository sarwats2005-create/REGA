import { z } from 'zod';

const instant = z.string()
  .transform(value => value.replace(/([+-]\d\d)(\d\d)$/, '$1:$2'))
  .pipe(z.iso.datetime({ offset: true }));

const position = z.object({
  device: z.object({ uniqueId: z.string().regex(/^\d{15}$/), id: z.number() }),
  position: z.object({
    deviceId: z.number(), valid: z.boolean(), outdated: z.boolean().optional(),
    fixTime: instant, deviceTime: instant.optional(),
    latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180),
    speed: z.number().min(0).max(130), course: z.number().min(0).max(360),
    attributes: z.object({
      ignition: z.boolean().nullish(), power: z.number().nullish(),
      battery: z.number().nullish(), motion: z.boolean().nullish(), hdop: z.number().nullish(),
      rssi: z.number().nullish(), sat: z.int().nullish(), outdated: z.boolean().optional(),
    }),
  }),
});

export function decodeReport(input: unknown) {
  const parsed = position.safeParse(input);
  if (!parsed.success) return null;
  const { device, position: f } = parsed.data;
  if (device.id !== f.deviceId) return null;
  const valid = f.valid && !f.outdated && !f.attributes.outdated && !!(f.latitude || f.longitude) && f.attributes.sat !== 0;
  return {
    imei: device.uniqueId, at: valid ? f.fixTime : f.deviceTime ?? f.fixTime,
    quality: valid ? 'fix' : 'no_fix',
    lat: valid ? f.latitude : null, lng: valid ? f.longitude : null,
    battery: f.attributes.battery ?? null, motion: f.attributes.motion ?? null, hdop: f.attributes.hdop ?? null,
    speed: f.speed * 1.852, heading: f.course, ignition: f.attributes.ignition ?? null,
    voltage: f.attributes.power ?? null, signal: f.attributes.rssi ?? null, satellites: f.attributes.sat ?? null,
  };
}

export function decodeFix(input: unknown) {
  const f = decodeReport(input);
  if (!f || f.lat === null || f.lng === null) return null;
  return { ...f, lat: f.lat, lng: f.lng };
}

export type Fix = Pick<NonNullable<ReturnType<typeof decodeFix>>, 'at'|'lat'|'lng'|'heading'|'speed'|'ignition'>;
export type Bus = {
  id: string; plate: string; device: string | null; limit: number; trip: string | null;
  fix: (Fix & { state_since: string; off_since: string | null; voltage: number | null; battery: number | null; hdop: number | null; motion: boolean | null; signal: number | null; satellites: number | null }) | null;
  last: string | null; source: string | null; phoneLat: number | null; phoneLng: number | null;
  km: number | null; seconds: number | null;
};

export function fleetState(f: Fix | null, now: number): 'offline'|'moving'|'parked'|'idle'|'unknown' {
  if (!f || now - Date.parse(f.at) > (f.ignition === false && f.speed < 3 ? 960000 : f.speed >= 3 ? 30000 : 90000)) return 'offline';
  if (f.speed >= 3) return 'moving';
  return f.ignition === false ? 'parked' : f.ignition ? 'idle' : 'unknown';
}
