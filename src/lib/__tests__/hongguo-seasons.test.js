/** @jest-environment node */
/* global jest, test, expect, beforeEach, afterEach */
import { getHongguoSeasons, mapHongguoDrama } from '@/lib/hongguo';

jest.mock('server-only', () => ({}));

const id = '7690163276214176792';
const upcomingId = '7691518344146455576';
const originalFetch = global.fetch;
const originalOrigin = process.env.HONGGUO_CORE_URL;
const jsonResponse = (data) => new Response(JSON.stringify({ ok: true, data }));
const season = (extra = {}) => ({
  series_id: id,
  title: '萬妖圖錄傳第十三季',
  cover: 'https://covers.example/current.jpg',
  vid: '7690223053078268953',
  episode_count: 209,
  season_index: 13,
  is_multi_season: true,
  label: '第13季',
  subtitle: '435萬熱度',
  playable: true,
  ...extra,
});

beforeEach(() => {
  process.env.HONGGUO_CORE_URL = 'http://127.0.0.1:18797';
  global.fetch = jest.fn();
});
afterEach(() => {
  global.fetch = originalFetch;
  if (originalOrigin === undefined) delete process.env.HONGGUO_CORE_URL;
  else process.env.HONGGUO_CORE_URL = originalOrigin;
});

test('retains official season metadata without guessing from a title', () => {
  expect(mapHongguoDrama(season())).toMatchObject({ season_index: 13, is_multi_season: true });
  const unconfirmed = mapHongguoDrama({ series_id: id, title: '某劇第九季' });
  expect(unconfirmed).not.toHaveProperty('season_index');
  expect(unconfirmed).not.toHaveProperty('is_multi_season');
});

test.each([0, -1, 1.5, '2', NaN])('does not turn invalid season metadata %s into a season number', (value) => {
  expect(mapHongguoDrama(season({ season_index: value }))).not.toHaveProperty('season_index');
});

test('returns an official catalog with exact string IDs and disabled upcoming entries', async () => {
  global.fetch.mockResolvedValueOnce(jsonResponse({ items: [
    season(),
    season({ series_id: upcomingId, title: '萬妖圖錄傳第十四季', season_index: 14, label: '第14季', upcoming: true, playable: true, vid: '7691520694017854526' }),
    season({ series_id: '123', title: '暫不可用季', season_index: 15, label: '第15季', playable: false }),
  ] }));
  const controller = new AbortController();
  const result = await getHongguoSeasons(id, { signal: controller.signal });
  expect(result).toEqual({ current_series_id: id, items: [
    { id, source: 'hongguo', title: '萬妖圖錄傳第十三季', poster: 'https://covers.example/current.jpg', label: '第13季', subtitle: '435萬熱度', season_index: 13, episode_count: 209, playable: true, upcoming: false, is_current: true },
    { id: upcomingId, source: 'hongguo', title: '萬妖圖錄傳第十四季', poster: 'https://covers.example/current.jpg', label: '第14季', subtitle: '435萬熱度', season_index: 14, episode_count: 209, playable: false, upcoming: true, is_current: false },
    { id: '123', source: 'hongguo', title: '暫不可用季', poster: 'https://covers.example/current.jpg', label: '第15季', subtitle: '435萬熱度', season_index: 15, episode_count: 209, playable: false, upcoming: false, is_current: false },
  ] });
  expect(global.fetch).toHaveBeenCalledTimes(1);
  const [url, options] = global.fetch.mock.calls[0];
  expect(String(url)).toBe(`http://127.0.0.1:18797/api/v1/series/seasons?series_id=${id}`);
  expect(options).toMatchObject({ cache: 'no-store', redirect: 'error' });
  expect(options.headers).toBeUndefined();
  controller.abort();
  expect(options.signal.aborted).toBe(true);
});

test('does not fabricate current membership or treat an absent current row as season one', async () => {
  global.fetch.mockResolvedValueOnce(jsonResponse({ items: [season({ series_id: upcomingId, season_index: 2, label: '' })] }));
  const result = await getHongguoSeasons(id);
  expect(result.current_series_id).toBe(id);
  expect(result.items).toHaveLength(1);
  expect(result.items[0]).toMatchObject({ id: upcomingId, label: '第2季', is_current: false });
});

test('official catalog membership is not inferred from similar or numbered titles', async () => {
  global.fetch.mockResolvedValueOnce(jsonResponse({ items: [season({ title: '官方關聯特別篇', season_index: undefined, label: '' })] }));
  expect((await getHongguoSeasons(id)).items[0]).toMatchObject({ title: '官方關聯特別篇', label: '' });
  expect((await Promise.resolve(global.fetch.mock.calls))).toHaveLength(1);
});

test.each(['', '0', '../secret', 'https://external.invalid', '123&url=external'])('rejects invalid requested ID %s before backend access', async (value) => {
  await expect(getHongguoSeasons(value)).rejects.toMatchObject({ status: 400 });
  expect(global.fetch).not.toHaveBeenCalled();
});

test.each([{}, { items: {} }, { items: null }, { items: Array.from({ length: 257 }, () => season()) }])('rejects malformed or unbounded catalog responses', async (data) => {
  global.fetch.mockResolvedValueOnce(jsonResponse(data));
  await expect(getHongguoSeasons(id)).rejects.toMatchObject({ status: 502 });
});

test('empty official catalog remains empty and does not trigger any title search', async () => {
  global.fetch.mockResolvedValueOnce(jsonResponse({ items: [] }));
  expect(await getHongguoSeasons(id)).toEqual({ current_series_id: id, items: [] });
  expect(global.fetch).toHaveBeenCalledTimes(1);
});

test('invalid rows are omitted and duplicate conflicting season numbers fail closed', async () => {
  global.fetch.mockResolvedValueOnce(jsonResponse({ items: [
    season({ series_id: '../bad' }), season({ series_id: 123 }), season({ title: '' }), season(), season(),
  ] }));
  expect((await getHongguoSeasons(id)).items).toHaveLength(1);
  global.fetch.mockResolvedValueOnce(jsonResponse({ items: [season(), season({ season_index: 14 })] }));
  await expect(getHongguoSeasons(id)).rejects.toMatchObject({ status: 502 });
});

test('missing playable flag, unavailable VID, or zero episodes cannot enable playback', async () => {
  global.fetch.mockResolvedValueOnce(jsonResponse({ items: [
    season({ playable: undefined }),
    season({ series_id: '123', vid: '' }),
    season({ series_id: '456', episode_count: 0 }),
  ] }));
  expect((await getHongguoSeasons(id)).items.every((item) => item.playable === false)).toBe(true);
});

test('poster metadata cannot expose credentialed or script URLs', async () => {
  global.fetch.mockResolvedValueOnce(jsonResponse({ items: [
    season({ cover: 'javascript:alert(1)' }),
    season({ series_id: '123', cover: 'https://private:secret@example.test/file' }),
  ] }));
  expect((await getHongguoSeasons(id)).items.map((item) => item.poster)).toEqual(['', '']);
});

test('upstream failure is never treated as a successful empty catalog', async () => {
  global.fetch.mockResolvedValueOnce(new Response('private details', { status: 403 }));
  await expect(getHongguoSeasons(id)).rejects.toMatchObject({ status: 502 });
});
