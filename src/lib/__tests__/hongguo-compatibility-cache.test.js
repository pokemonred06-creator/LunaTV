/** @jest-environment node */
/* global jest, test, expect */
import {
  compatibilityRange,
  HongguoCompatibilityCache,
} from '../hongguo-compatibility';
jest.mock('server-only', () => ({}));
const signal = () => new AbortController().signal;
const tick = () => new Promise((resolve) => setImmediate(resolve));
const finish = async (cache) => {
  const old = Date.now;
  Date.now = () => old() + 700000;
  try {
    await cache.sweep();
  } finally {
    Date.now = old;
  }
};
test.each([
  [null, { start: 0, end: 99 }],
  ['bytes=0-', { start: 0, end: 99 }],
  ['bytes=5-12', { start: 5, end: 12 }],
  ['bytes=-5', { start: 95, end: 99 }],
  ['bytes=-200', { start: 0, end: 99 }],
  ['bytes=90-999', { start: 90, end: 99 }],
  ['bytes=100-', null],
  ['bytes=-0', null],
  ['bytes=9-2', null],
  ['bytes=-', null],
  ['bytes=0-1,4-5', null],
  ['bytes=999999999999999999-', null],
])('ranges remain seekable and bounded: %s', (range, expected) => {
  expect(compatibilityRange(range, 100)).toEqual(expected);
});
test('deduplicates an episode and one aborted waiter cannot kill the other', async () => {
  const cache = new HongguoCompatibilityCache();
  let ready;
  let jobSignal;
  const prepare = jest.fn((_, s) => {
    jobSignal = s;
    return new Promise((r) => {
      ready = r;
    });
  });
  const abort = new AbortController();
  const a = cache.acquire('same', prepare, abort.signal);
  const b = cache.acquire('same', prepare, signal());
  const failed = expect(a).rejects.toMatchObject({ status: 499 });
  while (!ready) await tick();
  await tick();
  abort.abort();
  await failed;
  expect(jobSignal.aborted).toBe(false);
  ready(12);
  const result = await b;
  expect(prepare).toHaveBeenCalledTimes(1);
  result.release();
  await finish(cache);
});
test('limits simultaneous jobs including simultaneous admission', async () => {
  const cache = new HongguoCompatibilityCache(1);
  let ready;
  const a = cache.acquire(
    'a',
    () =>
      new Promise((r) => {
        ready = r;
      }),
    signal(),
  );
  while (!ready) await tick();
  await expect(
    cache.acquire('b', async () => 1, signal()),
  ).rejects.toMatchObject({ status: 503 });
  ready(1);
  (await a).release();
  await finish(cache);
});
test('last disconnected waiter aborts work and failed entries are retryable', async () => {
  const cache = new HongguoCompatibilityCache();
  const controller = new AbortController();
  let started = false;
  const pending = cache.acquire(
    'a',
    (_, s) =>
      new Promise((_, reject) => {
        started = true;
        s.addEventListener('abort', () => reject(new Error('cancelled')));
      }),
    controller.signal,
  );
  const failed = expect(pending).rejects.toMatchObject({ status: 499 });
  while (!started) await tick();
  controller.abort();
  await failed;
  await new Promise((r) => setTimeout(r, 20));
  const result = await cache.acquire('a', async () => 5, signal());
  result.release();
  await finish(cache);
});
test('failed conversion sanitizes errors and releases capacity', async () => {
  const cache = new HongguoCompatibilityCache(1);
  await expect(
    cache.acquire(
      'a',
      async () => {
        throw new Error('private path / credential');
      },
      signal(),
    ),
  ).rejects.toMatchObject({
    message: '相容影片準備失敗，請稍後重試',
    status: 502,
  });
  const result = await cache.acquire('a', async () => 5, signal());
  result.release();
  await finish(cache);
});
test('conversion deadline aborts processing', async () => {
  const cache = new HongguoCompatibilityCache(1, 4, 20);
  await expect(
    cache.acquire(
      'a',
      (_, s) =>
        new Promise((_, reject) =>
          s.addEventListener('abort', () => reject(new Error('timeout'))),
        ),
      signal(),
    ),
  ).rejects.toMatchObject({ status: 502 });
});
test('cache eviction cannot delete an active response', async () => {
  const cache = new HongguoCompatibilityCache(2, 1);
  const first = await cache.acquire('a', async () => 5, signal());
  await expect(
    cache.acquire('b', async () => 5, signal()),
  ).rejects.toMatchObject({ status: 503 });
  first.release();
  const second = await cache.acquire('b', async () => 5, signal());
  second.release();
  await finish(cache);
});
