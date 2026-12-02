/** @jest-environment node */
/* global jest, test, expect, beforeEach, afterEach */
let mockCatalog;
let browse;
let detail;
let HongguoError;
jest.mock('server-only', () => ({}));
jest.mock('@/lib/tinghuadao-catalog.json', () => mockCatalog);
jest.mock('@/lib/hongguo', () => ({ ...jest.requireActual('@/lib/hongguo'), getHongguoDetail: jest.fn() }));
const id = (index) => String(7700000000000000000n + BigInt(index));
const entry = (index, title = `已核實作品${index}`) => ({ id: id(index), title, creditUrls: [`https://www.example.com/official-credit/${index}`], verifiedAt: '2026-11-02' });
const catalog = (count = 10) => ({ version: 1, collection: 'tinghuadao', label: '聽花島精選', updatedAt: '2026-11-02', complete: false, entries: Array.from({ length: count }, (_, i) => entry(i + 1)) });
const mapped = (seriesId, title = mockCatalog.entries.find((item) => item.id === seriesId)?.title) => ({ id: seriesId, title, source: 'hongguo', source_name: '紅果短劇', poster: '', year: '', episodes: [`/api/hongguo/media/${seriesId}/7499999999999999999.mp4`], episodes_titles: ['第1集'], season_index: 5, is_multi_season: true });
const decode = (value) => JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const tick = () => new Promise((resolve) => setImmediate(resolve));
beforeEach(async () => {
  jest.resetModules();
  mockCatalog = catalog();
  const provider = await import('@/lib/hongguo');
  detail = provider.getHongguoDetail;
  HongguoError = provider.HongguoError;
  detail.mockImplementation(async (seriesId) => mapped(seriesId));
  browse = (await import('@/lib/tinghuadao')).browseTinghuadaoCollection;
});
afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });

test('only verified IDs are hydrated, retain actual Hongguo source/episodes/seasons, and paginate 8 + 2', async () => {
  const first = await browse();
  expect(first.results.map((item) => item.id)).toEqual(mockCatalog.entries.slice(0, 8).map((item) => item.id));
  expect(first.results.every((item) => item.source === 'hongguo' && item.source_name === '紅果短劇')).toBe(true);
  expect(first.results[0]).toMatchObject({ season_index: 5, is_multi_season: true });
  expect(first.collection).toEqual({ id: 'tinghuadao', label: '聽花島精選', verifiedCount: 10, updatedAt: '2026-11-02', complete: false });
  expect(first.hasMore).toBe(true);
  expect(decode(first.nextCursor)).toMatchObject({ v: 1, c: 'tinghuadao', q: '', o: 8 });
  expect(decode(first.nextCursor).r).toMatch(/^[a-f0-9]{64}$/);
  for (const [seriesId, options] of detail.mock.calls) {
    expect(mockCatalog.entries.some((item) => item.id === seriesId)).toBe(true);
    expect(options.signal).toBeInstanceOf(AbortSignal);
  }
  const second = await browse({ cursor: first.nextCursor });
  expect(second.results.map((item) => item.id)).toEqual(mockCatalog.entries.slice(8).map((item) => item.id));
  expect(second.hasMore).toBe(false);
  expect(second.nextCursor).toBeUndefined();
  expect(detail).toHaveBeenCalledTimes(10);
});

test('live detail concurrency never exceeds three and card order stays manifest order', async () => {
  const waiting = [];
  let active = 0, maximum = 0;
  detail.mockImplementation((seriesId) => new Promise((resolve) => {
    active++; maximum = Math.max(maximum, active);
    waiting.push(() => { active--; resolve(mapped(seriesId)); });
  }));
  const pending = browse();
  await tick();
  expect(detail).toHaveBeenCalledTimes(3);
  for (let batch = 0; batch < 4; batch++) { for (const resolve of waiting.splice(0).reverse()) resolve(); await tick(); }
  const result = await pending;
  expect(maximum).toBe(3);
  expect(result.results.map((item) => item.id)).toEqual(mockCatalog.entries.slice(0, 8).map((item) => item.id));
});

test('successful metadata cache is cloned, expires after ten minutes, and does not cache failures', async () => {
  Object.assign(mockCatalog, catalog(1));
  let now = 10_000;
  jest.spyOn(Date, 'now').mockImplementation(() => now);
  const first = await browse();
  first.results[0].title = 'mutated'; first.results[0].episodes.length = 0;
  expect((await browse()).results[0]).toEqual(mapped(id(1)));
  expect(detail).toHaveBeenCalledTimes(1);
  now += 600_001;
  detail.mockRejectedValueOnce(new Error('fixture unavailable'));
  await expect(browse()).rejects.toMatchObject({ status: 502 });
  expect((await browse()).results[0].title).toBe(mockCatalog.entries[0].title);
  expect(detail).toHaveBeenCalledTimes(3);
});

test('metadata cache is bounded across catalog revisions', async () => {
  Object.assign(mockCatalog, catalog(1));
  const originalLabel = mockCatalog.label;
  await browse();
  for (let i = 0; i < 129; i++) { mockCatalog.label = `聽花島精選${i}`; await browse(); }
  const count = detail.mock.calls.length;
  mockCatalog.label = originalLabel;
  await browse();
  expect(detail).toHaveBeenCalledTimes(count + 1);
});

test('collection search converts Traditional/Simplified and matches verified titles locally only', async () => {
  mockCatalog.entries[0].title = '歡迎回家，十八歲';
  const result = await browse({ query: '欢迎回家 十八岁' });
  expect(result.results.map((item) => item.id)).toEqual([id(1)]);
  expect(detail).toHaveBeenCalledTimes(1);
  expect((await browse({ query: '不存在的作品' })).results).toEqual([]);
  expect((await browse({ query: '???' })).results).toEqual([]);
  expect(detail).toHaveBeenCalledTimes(1);
});

test('normalized query expansion cannot exceed the cursor/search length budget', async () => {
  await expect(browse({ query: '㍿'.repeat(51) })).rejects.toMatchObject({ status: 400 });
  expect(detail).not.toHaveBeenCalled();
});

test('title identity tolerates normalized punctuation but never prefix/season guesses', async () => {
  Object.assign(mockCatalog, catalog(1)); mockCatalog.entries[0].title = '《歡迎回家，十八歲》';
  detail.mockResolvedValueOnce(mapped(id(1), '欢迎回家十八岁第二部'));
  await expect(browse()).rejects.toMatchObject({ status: 502 });
  detail.mockResolvedValueOnce(mapped(id(1), '欢迎回家十八岁'));
  expect((await browse()).results[0].id).toBe(id(1));
  expect(detail).toHaveBeenCalledTimes(2);
});

test.each([
  { id: '7700000000000000099' }, { source: 'other-provider' },
  { episodes: ['https://media.example/anything.mp4'] }, { episodes: [] },
  { episodes: [`/api/hongguo/media/${id(1)}/0000.mp4`] },
])('wrong identity/source or unavailable/arbitrary media is rejected: %j', async (extra) => {
  Object.assign(mockCatalog, catalog(1)); detail.mockResolvedValueOnce({ ...mapped(id(1)), ...extra });
  await expect(browse()).rejects.toMatchObject({ status: 502 });
});

test('a partial page failure fails the whole page, preserves successful metadata, and retries missing entries', async () => {
  Object.assign(mockCatalog, catalog(3));
  let failed = false;
  detail.mockImplementation(async (seriesId) => {
    if (seriesId === id(2) && !failed) { failed = true; throw new Error('private upstream failure'); }
    return mapped(seriesId);
  });
  await expect(browse()).rejects.toMatchObject({ status: 502 });
  const result = await browse();
  expect(result.results).toHaveLength(3);
  expect(detail.mock.calls.filter(([seriesId]) => seriesId === id(2))).toHaveLength(2);
});

test('backend unavailability is a retryable page failure, not an empty successful collection', async () => {
  Object.assign(mockCatalog, catalog(1)); detail.mockRejectedValueOnce(new HongguoError('fixture unavailable', 503));
  await expect(browse()).rejects.toMatchObject({ status: 502 });
});

test('cursor is bound to collection, converted query and exact catalog revision', async () => {
  const first = await browse();
  await expect(browse({ query: '作品', cursor: first.nextCursor })).rejects.toMatchObject({ status: 400 });
  const wrong = { ...decode(first.nextCursor), c: 'other' };
  await expect(browse({ cursor: encode(wrong) })).rejects.toMatchObject({ status: 400 });
  mockCatalog.label = '聽花島新版精選';
  await expect(browse({ cursor: first.nextCursor })).rejects.toMatchObject({ status: 400 });
});

test.each([-1, 0.5, 9999, Number.MAX_SAFE_INTEGER])('cursor rejects unsafe offset %s', async (offset) => {
  const first = await browse();
  await expect(browse({ cursor: encode({ ...decode(first.nextCursor), o: offset }) })).rejects.toMatchObject({ status: 400 });
});

test.each(['not-a-cursor', '!bad!', 'x'.repeat(2049), encode({ q: '', offset: 8 }), encode([])])('cursor rejects malformed/foreign payload %s', async (cursor) => {
  await expect(browse({ cursor })).rejects.toMatchObject({ status: 400 });
  expect(detail).not.toHaveBeenCalled();
});

test('caller cancellation does not cancel another viewer or share in-flight request promises', async () => {
  Object.assign(mockCatalog, catalog(1));
  const calls = [];
  detail.mockImplementation((seriesId, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
    calls.push({ signal, resolve: () => resolve(mapped(seriesId)) });
  }));
  const firstController = new AbortController();
  const first = browse({ signal: firstController.signal });
  const firstRejected = expect(first).rejects.toMatchObject({ name: 'AbortError' });
  const second = browse();
  expect(calls).toHaveLength(2);
  firstController.abort();
  await firstRejected;
  expect(calls[1].signal.aborted).toBe(false);
  calls[1].resolve();
  expect((await second).results).toHaveLength(1);
});

test('already cancelled requests do not contact the provider', async () => {
  const controller = new AbortController(); controller.abort();
  await expect(browse({ signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
  expect(detail).not.toHaveBeenCalled();
});

test('the 25-second page deadline settles even a provider that ignores abort', async () => {
  jest.useFakeTimers(); Object.assign(mockCatalog, catalog(1));
  detail.mockImplementation(() => new Promise(() => {}));
  const pending = browse(); const rejected = expect(pending).rejects.toMatchObject({ status: 502 });
  const signal = detail.mock.calls[0][1].signal;
  await jest.advanceTimersByTimeAsync(25_001); await rejected;
  expect(signal.aborted).toBe(true);
});

test.each([
  { entries: [] }, { entries: Array.from({ length: 129 }, (_, i) => entry(i + 1)) },
  { entries: [entry(1), entry(1)] }, { complete: true }, { updatedAt: '2026-02-31' },
  { entries: [{ ...entry(1), id: '../bad' }] }, { entries: [{ ...entry(1), creditUrls: ['http://example.com/credit'] }] },
  { entries: [{ ...entry(1), title: '' }] }, { entries: [{ ...entry(1), verifiedAt: '2026-11-03' }] },
])('invalid/unavailable verified catalog fails closed without provider work', async (extra) => {
  Object.assign(mockCatalog, extra);
  await expect(browse()).rejects.toMatchObject({ status: 503 });
  expect(detail).not.toHaveBeenCalled();
});
