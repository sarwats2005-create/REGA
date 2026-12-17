import { timingSafeEqual } from 'node:crypto';
import { decodeReport } from '@/lib/fleet';
import { createAdminSupabase } from '@/lib/supabase/admin';

export async function POST(request: Request) {
  const secret = process.env.TRACCAR_FORWARD_SECRET;
  if (!secret || secret.length < 32) return new Response(null, { status: 503 });
  const expected = Buffer.from('Bearer ' + secret);
  const actual = Buffer.from(request.headers.get('authorization') ?? '');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return new Response(null, { status: 401 });
  if (Number(request.headers.get('content-length')) > 65536) return new Response(null, { status: 413 });
  const reader = request.body?.getReader();
  if (!reader) return new Response(null, { status: 422 });
  const bytes: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const {done, value} = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 65536) {
      await reader.cancel();
      return new Response(null, { status: 413 });
    }
    bytes.push(value);
  }
  let payload: unknown;
  try { payload = JSON.parse(Buffer.concat(bytes).toString('utf8')); }
  catch { return new Response(null, { status: 422 }); }
  const fix = decodeReport(payload);
  if (!fix) return new Response(null, { status: 422 });
  const { data, error } = await createAdminSupabase().rpc('fleet_ingest', { p: fix });
  if (error) return new Response(null, {status: 503});
  return new Response(null, {status: 204, headers: {'X-Rega-Result': data ?? 'ignored'}});
}
