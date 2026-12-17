// Runs one job per trip, a few at a time, and stops STARTING new ones once the time budget is used up
// (migration 0030, the 20-second server tick). Jobs already running are awaited. Pure: no database here,
// so it is unit-tested (pool.test.ts).

export interface PoolResult {
  /** Jobs that ran (whether they worked or failed). */
  ran: number;
  /** Jobs that threw; one failure never stops the others. */
  failed: number;
  /** Jobs not started because the budget ran out (they run on the next tick). */
  skipped: number;
}

export async function runPool<T>(
  items: T[],
  job: (item: T) => Promise<unknown>,
  { concurrency, budgetMs, now = Date.now }: { concurrency: number; budgetMs: number; now?: () => number },
): Promise<PoolResult> {
  const start = now();
  let next = 0;
  let ran = 0;
  let failed = 0;

  async function worker(): Promise<void> {
    while (next < items.length && now() - start < budgetMs) {
      const item = items[next] as T;
      next += 1;
      ran += 1;
      try {
        await job(item);
      } catch {
        failed += 1;
      }
    }
  }

  await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, items.length)) }, worker));
  return { ran, failed, skipped: items.length - next };
}
