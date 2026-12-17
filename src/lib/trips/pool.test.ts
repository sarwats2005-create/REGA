import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runPool } from './pool';

test('runs every job when there is time', async () => {
  const seen: number[] = [];
  const result = await runPool([1, 2, 3, 4, 5, 6], async (n) => void seen.push(n), { concurrency: 5, budgetMs: 15_000 });
  assert.deepEqual(result, { ran: 6, failed: 0, skipped: 0 });
  assert.deepEqual([...seen].sort(), [1, 2, 3, 4, 5, 6]);
});

test('never runs more than `concurrency` jobs at once', async () => {
  let active = 0;
  let most = 0;
  await runPool(
    Array.from({ length: 12 }, (_, i) => i),
    async () => {
      active += 1;
      most = Math.max(most, active);
      await new Promise((r) => setTimeout(r, 5));
      active -= 1;
    },
    { concurrency: 5, budgetMs: 15_000 },
  );
  assert.equal(most, 5);
});

test('stops starting jobs once the budget is used, keeps the rest for the next tick', async () => {
  let clock = 0;
  const result = await runPool(
    Array.from({ length: 26 }, (_, i) => i),
    async () => {
      clock += 1_000; // every job "takes" 1 s
    },
    { concurrency: 1, budgetMs: 15_000, now: () => clock },
  );
  assert.equal(result.ran, 15);
  assert.equal(result.skipped, 11);
});

test('one failing job does not stop the others', async () => {
  const result = await runPool(
    [1, 2, 3],
    async (n) => {
      if (n === 2) throw new Error('ORS down');
    },
    { concurrency: 2, budgetMs: 15_000 },
  );
  assert.deepEqual(result, { ran: 3, failed: 1, skipped: 0 });
});

test('no trips: nothing runs', async () => {
  assert.deepEqual(await runPool([], async () => undefined, { concurrency: 5, budgetMs: 15_000 }), { ran: 0, failed: 0, skipped: 0 });
});
