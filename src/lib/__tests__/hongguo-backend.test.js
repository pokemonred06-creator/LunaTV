/** @jest-environment node */
/* global jest, test, expect, beforeEach, afterEach */
import {
  browseHongguo,
  fetchHongguoCore,
  getHongguoDetail,
  mapHongguoDrama,
  resolveHongguoMedia,
  searchHongguo,
} from '@/lib/hongguo';

jest.mock('server-only', () => ({}));

const series = '1234567890123456789';
const firstVid = '2234567890123456789';
const secondVid = '3234567890123456789';
const mediaPath = '/minireel-proxy/media/0123456789abcdef01234567.mp4';
const originalFetch = global.fetch;
const originalOrigin = process.env.HONGGUO_CORE_URL;
const drama = {
  series_id: series,
  title: '  短劇測試  ',
  cover: 'https://cdn.example/poster.heic',
  cover_fallback: 'https://cdn.example/poster.jpg',
  intro: 'A fixture, not a production account.',
  episodes: [
    { index: 2, video_id: secondVid, title: 'Second', locked: false },
    { index: 1, video_id: firstVid, locked: false },
    { index: 3, video_id: '4234567890123456789', locked: true },
  ],
};
const jsonResponse = (data) => new Response(JSON.stringify({ ok: true, data }), {
  headers: { 'Content-Type': 'application/json' },
});
const cursor = (data) => Buffer.from(JSON.stringify(data)).toString('base64url');

beforeEach(() => {
  process.env.HONGGUO_CORE_URL = 'http://127.0.0.1:18797';
  global.fetch = jest.fn();
});
afterEach(() => {
  global.fetch = originalFetch;
  if (originalOrigin === undefined) delete process.env.HONGGUO_CORE_URL;
  else process.env.HONGGUO_CORE_URL = originalOrigin;
});

test('maps precise string IDs, sorted unlocked episodes and a JPEG cover without resolving media', () => {
  expect(mapHongguoDrama(drama)).toEqual(expect.objectContaining({
    id: series,
    title: '短劇測試',
    poster: 'https://cdn.example/poster.jpg',
    source: 'hongguo',
    episodes: [
      `/api/hongguo/media/${series}/${firstVid}.mp4`,
      `/api/hongguo/media/${series}/${secondVid}.mp4`,
    ],
    episodes_titles: ['第1集', 'Second'],
  }));
  expect(global.fetch).not.toHaveBeenCalled();
});

test('deduplicates episodes, strips executable covers, and never falls back around explicit locked episodes', () => {
  const mapped = mapHongguoDrama({
    ...drama,
    cover: 'javascript:alert(1)',
    cover_fallback: 'data:text/html,unsafe',
    episodes: [drama.episodes[1], drama.episodes[1]],
  });
  expect(mapped.episodes).toHaveLength(1);
  expect(mapped.poster).toBe('');
  expect(mapHongguoDrama({
    ...drama,
    episodes: [{ index: 1, video_id: firstVid, locked: true }],
    vid_list: [firstVid],
  }).episodes).toEqual([]);
});

test.each([undefined, null, Number(series), '0', '../1', '1e19'])('rejects invalid or numeric IDs: %s', (id) => {
  expect(mapHongguoDrama({ ...drama, series_id: id })).toBeUndefined();
});

test('maps first-video list fallback as lazy URLs when episode metadata is absent', () => {
  expect(mapHongguoDrama({ ...drama, episodes: undefined, vid_list: [firstVid, firstVid, secondVid] }).episodes).toEqual([
    `/api/hongguo/media/${series}/${firstVid}.mp4`,
    `/api/hongguo/media/${series}/${secondVid}.mp4`,
  ]);
});

test('search preserves backend paging provenance and opaque cursor values', async () => {
  global.fetch.mockResolvedValueOnce(jsonResponse({
    items: [drama], has_more: true, next_offset: 20,
    session_id: 'session', search_id: 'search', passback: 'opaque/+?&', source: 'app',
  })).mockResolvedValueOnce(jsonResponse({ items: [], has_more: false, next_offset: 20 }));
  const page = await browseHongguo({ query: ' 短劇 ' });
  expect(page.hasMore).toBe(true);
  expect(page.results[0].id).toBe(series);
  await browseHongguo({ query: '短劇', cursor: page.nextCursor });
  const request = new URL(global.fetch.mock.calls[1][0]);
  expect(request.origin).toBe('http://127.0.0.1:18797');
  expect(request.pathname).toBe('/api/v1/lists/search');
  expect(Object.fromEntries(request.searchParams)).toEqual({
    offset: '20', q: '短劇', session_id: 'session', search_id: 'search', passback: 'opaque/+?&', source: 'app',
  });
});

test('browse uses category and stops pagination when the backend cursor stalls', async () => {
  global.fetch.mockResolvedValue(jsonResponse({ items: [drama], has_more: true, next_offset: 20 }));
  const page = await browseHongguo({ cursor: cursor({ q: '', offset: 20 }) });
  expect(new URL(global.fetch.mock.calls[0][0]).pathname).toBe('/api/v1/category');
  expect(page.hasMore).toBe(false);
  expect(page.nextCursor).toBeUndefined();
});

test.each([
  'not valid + cursor',
  cursor({ q: 'different', offset: 0 }),
  cursor({ q: '短劇', offset: -1 }),
  cursor({ q: '短劇', offset: 100001 }),
  cursor({ q: '短劇', offset: '20' }),
  cursor({ q: '短劇', offset: 20, source: 'http://external.invalid' }),
  cursor({ q: '短劇', offset: 20, passback: {} }),
])('rejects malformed, cross-query or unsafe paging cursors without fetching', async (value) => {
  await expect(browseHongguo({ query: '短劇', cursor: value })).rejects.toMatchObject({ status: 400 });
  expect(global.fetch).not.toHaveBeenCalled();
});

test('empty global search returns no results without fetching and long query is rejected', async () => {
  await expect(searchHongguo('  ')).resolves.toEqual([]);
  await expect(browseHongguo({ query: 'x'.repeat(201) })).rejects.toMatchObject({ status: 400 });
  expect(global.fetch).not.toHaveBeenCalled();
});

test('fetches details using the exact string ID and rejects mismatched upstream identity', async () => {
  global.fetch.mockResolvedValueOnce(jsonResponse(drama)).mockResolvedValueOnce(jsonResponse({ ...drama, series_id: secondVid }));
  await expect(getHongguoDetail(series)).resolves.toEqual(expect.objectContaining({ id: series }));
  expect(new URL(global.fetch.mock.calls[0][0]).searchParams.get('series_id')).toBe(series);
  await expect(getHongguoDetail(series)).rejects.toThrow('短劇詳情格式錯誤');
});

test('uses a fixed loopback endpoint, no cookies, no redirects and caller cancellation', async () => {
  global.fetch.mockResolvedValue(new Response('ok'));
  const controller = new AbortController();
  await fetchHongguoCore('/api/v1/category?offset=0', { signal: controller.signal });
  const [url, options] = global.fetch.mock.calls[0];
  expect(String(url)).toBe('http://127.0.0.1:18797/api/v1/category?offset=0');
  expect(options).toEqual(expect.objectContaining({ redirect: 'error', cache: 'no-store', method: 'GET' }));
  expect(options.headers).toBeUndefined();
  controller.abort();
  expect(options.signal.aborted).toBe(true);
});

test('stream startup deadline is cleared after headers but client abort remains active', async () => {
  jest.useFakeTimers();
  try {
    global.fetch.mockResolvedValue(new Response('mp4-fixture'));
    const controller = new AbortController();
    await fetchHongguoCore(mediaPath, { stream: true, timeout: 20, signal: controller.signal });
    const signal = global.fetch.mock.calls[0][1].signal;
    expect(jest.getTimerCount()).toBe(0);
    await jest.advanceTimersByTimeAsync(120_000);
    expect(signal.aborted).toBe(false);
    controller.abort();
    expect(signal.aborted).toBe(true);
  } finally {
    jest.useRealTimers();
  }
});

test('stream startup remains bounded while waiting for headers', async () => {
  jest.useFakeTimers();
  try {
    global.fetch.mockImplementation((_url, { signal }) => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(new Error('startup aborted')), { once: true });
    }));
    const started = fetchHongguoCore(mediaPath, { stream: true, timeout: 20 });
    const assertion = expect(started).rejects.toThrow('startup aborted');
    await jest.advanceTimersByTimeAsync(21);
    await assertion;
    expect(jest.getTimerCount()).toBe(0);
  } finally {
    jest.useRealTimers();
  }
});

test.each(['https://external.invalid/video.mp4', '//external.invalid/file', '/api/v1/account', '/api/v1/category/../account', '/minireel-proxy/media/../../secret'])('rejects an unapproved internal or external path: %s', async (path) => {
  await expect(fetchHongguoCore(path)).rejects.toMatchObject({ status: 400 });
  expect(global.fetch).not.toHaveBeenCalled();
});

test('disabled backend fails closed without a network request', async () => {
  delete process.env.HONGGUO_CORE_URL;
  await expect(browseHongguo()).rejects.toMatchObject({ status: 503 });
  expect(global.fetch).not.toHaveBeenCalled();
});

test.each([
  [series, firstVid],
  [series, secondVid],
  ['4234567890123456789', '5234567890123456789'],
])('requests BEST for each series/episode and resolves only token-shaped media paths: %s/%s', async (seriesId, vid) => {
  global.fetch.mockResolvedValueOnce(jsonResponse({ path: mediaPath }));
  await expect(resolveHongguoMedia(seriesId, vid)).resolves.toBe(mediaPath);
  const url = new URL(global.fetch.mock.calls[0][0]);
  expect(Object.fromEntries(url.searchParams)).toEqual({ series_id: seriesId, vid, codec_mode: 'standard', mode: 'range', quality: 'AUTO' });
});

test.each(['https://external.invalid/file.mp4', '//external.invalid/file.mp4', '/minireel-proxy/media/../../private', mediaPath + '?token=secret'])('rejects resolver path injection: %s', async (path) => {
  global.fetch.mockResolvedValue(jsonResponse({ path }));
  await expect(resolveHongguoMedia(series, firstVid)).rejects.toThrow('無效的短劇媒體路徑');
});

test.each([
  new Response('HTML error', { status: 200 }),
  new Response('{}', { status: 200 }),
  new Response('upstream unavailable', { status: 503 }),
])('does not mistake invalid upstream content for a successful list', async (response) => {
  global.fetch.mockResolvedValue(response);
  await expect(browseHongguo()).rejects.toMatchObject({ status: 502 });
});
