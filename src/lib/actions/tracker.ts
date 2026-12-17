'use server';

import { z } from 'zod';
import { getOwnerContext } from '@/lib/auth/guards';

const imei = z.string().regex(/^\d{15}$/);
const request = z.discriminatedUnion('command', [
  z.object({ command: z.literal('start'), imei }),
  z.object({ command: z.literal('stop') }),
  z.object({ command: z.enum(['pair','remove']), imei, school: z.guid(), bus: z.guid(), limit: z.int().min(5).max(160) }),
]);

export async function changeTracker(raw: unknown) {
  const ctx = await getOwnerContext();
  const result = request.safeParse(raw);
  if (!ctx || !result.success) return 'failed';
  const input = result.data;
  const { error } = 'school' in input
    ? await ctx.supabase.rpc('owner_fleet_pair', {
        p_school: input.school, p_bus: input.bus, p_command: input.command,
        p_imei: input.imei, p_limit: input.limit,
      })
    : await ctx.supabase.rpc('owner_tracker_trial', {
        p_command: input.command, p_imei: input.command === 'start' ? input.imei : undefined,
      });
  if (error?.code === '23505') return 'conflict';
  return error ? 'failed' : 'saved';
}
