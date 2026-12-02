/** @jest-environment node */
/* global jest, test, expect, beforeEach, afterEach */
import { NextRequest } from 'next/server';

import { browseHongguo, getHongguoDetail, mapHongguoDrama } from '@/lib/hongguo';

import { GET as media } from '@/app/api/hongguo/media/[seriesId]/[vid]/route';

jest.mock('server-only', () => ({}));
jest.mock('@/lib/auth/server', () => ({
  getAuthInfoFromCookie: jest.fn(async () => ({ username: 'viewer' })),
}));
jest.mock('@/lib/config', () => ({
  getAvailableApiSites: jest.fn(async () => [{ key: 'hongguo', api: 'builtin:hongguo' }]),
}));

const series = '1234567890123456789';
const videos = ['2234567890123456789', '3234567890123456789', '4234567890123456789', '5234567890123456789', '6234567890123456789'];
const originalFetch = global.fetch;
const originalOrigin = process.env.HONGGUO_CORE_URL;
const drama = () => ({
  series_id: series,
  title: 'Aggregate access count fixture',
  episode_count: 5,
  accessible_episode_cnt: 3,
  vid_list: videos,
  episodes: videos.map((video_id, i) => ({
    index: i + 1,
    video_id,
    locked: i >= 3,
    locked_inferred: i >= 3,
  })),
});
const jsonResponse = (data) => new Response(JSON.stringify({ ok: true, data }), {
  headers: { 'Content-Type': 'application/json' },
});
const mediaUrl = (vid) => `/api/hongguo/media/${series}/${vid}.mp4`;
const request = (vid) => new NextRequest(`http://site.invalid${mediaUrl(vid)}`);
const context = (vid) => ({ params: Promise.resolve({ seriesId: series, vid: `${vid}.mp4` }) });

beforeEach(() => {
  process.env.HONGGUO_CORE_URL = 'http://127.0.0.1:18797';
  global.fetch = jest.fn();
});
afterEach(() => {
  global.fetch = originalFetch;
  if (originalOrigin === undefined) delete process.env.HONGGUO_CORE_URL;
  else process.env.HONGGUO_CORE_URL = originalOrigin;
});

test('five complete episodes survive an aggregate accessible count of three when locks are inferred', () => {
  const mapped = mapHongguoDrama(drama());
  expect(mapped.episodes).toEqual(videos.map(mediaUrl));
  expect(mapped.episodes_titles).toEqual(['第1集', '第2集', '第3集', '第4集', '第5集']);
  expect(global.fetch).not.toHaveBeenCalled();
});

test('browse preserves the complete inferred-lock episode list without resolving any media', async () => {
  global.fetch.mockResolvedValueOnce(jsonResponse({ items: [drama()], has_more: false }));
  const page = await browseHongguo();
  expect(page.results[0].episodes).toEqual(videos.map(mediaUrl));
  expect(global.fetch).toHaveBeenCalledTimes(1);
  expect(new URL(global.fetch.mock.calls[0][0]).pathname).toBe('/api/v1/category');
});

test('detail retains complete known episode membership instead of treating an inferred count as authorization', async () => {
  global.fetch.mockResolvedValueOnce(jsonResponse(drama()));
  expect((await getHongguoDetail(series)).episodes).toEqual(videos.map(mediaUrl));
  expect(global.fetch).toHaveBeenCalledTimes(1);
});

test('a fourth inferred episode reaches normal play/info, but an upstream authorization denial still fails', async () => {
  global.fetch.mockResolvedValueOnce(jsonResponse(drama())).mockResolvedValueOnce(
    new Response(JSON.stringify({ ok: false, error: 'login required' }), { status: 403 }),
  );
  const response = await media(request(videos[3]), context(videos[3]));
  expect(response.status).toBe(502);
  expect(global.fetch).toHaveBeenCalledTimes(2);
  const url = new URL(global.fetch.mock.calls[1][0]);
  expect(url.pathname).toBe('/api/v1/play/info');
  expect(Object.fromEntries(url.searchParams)).toEqual({
    series_id: series, vid: videos[3], codec_mode: 'standard', mode: 'range', quality: 'AUTO',
  });
  expect(global.fetch.mock.calls.every(([, options]) => options.headers === undefined)).toBe(true);
  expect(response.headers.get('set-cookie')).toBeNull();
});

test('viewer quality parameters cannot replace the highest-compatible request or its fixed core path', async () => {
  global.fetch.mockResolvedValueOnce(jsonResponse(drama())).mockResolvedValueOnce(
    jsonResponse({ path: '/minireel-proxy/media/0123456789abcdef01234567.mp4' }),
  ).mockResolvedValueOnce(new Response('mp4-fixture', { headers: { 'Content-Type': 'video/mp4' } }));
  const response = await media(new NextRequest(`http://site.invalid${mediaUrl(videos[3])}?quality=480P&codec_mode=software&mode=full&path=https://external.invalid/video.mp4`), context(videos[3]));
  expect(response.status).toBe(200);
  expect(await response.text()).toBe('mp4-fixture');
  expect(global.fetch).toHaveBeenCalledTimes(3);
  const url = new URL(global.fetch.mock.calls[1][0]);
  expect(url.origin).toBe('http://127.0.0.1:18797');
  expect(url.pathname).toBe('/api/v1/play/info');
  expect(Object.fromEntries(url.searchParams)).toEqual({
    series_id: series, vid: videos[3], codec_mode: 'standard', mode: 'range', quality: 'AUTO',
  });
  expect(new URL(global.fetch.mock.calls[2][0]).pathname).toBe('/minireel-proxy/media/0123456789abcdef01234567.mp4');
});

test.each([undefined, false, 'true'])('an explicit fourth-episode lock remains excluded when inferred is %s', async (inferred) => {
  const detail = drama();
  detail.episodes[3].locked_inferred = inferred;
  expect(mapHongguoDrama(detail).episodes).not.toContain(mediaUrl(videos[3]));
  global.fetch.mockResolvedValueOnce(jsonResponse(detail));
  const response = await media(request(videos[3]), context(videos[3]));
  expect(response.status).toBe(404);
  expect(global.fetch).toHaveBeenCalledTimes(1);
});

test('allowing inferred entries never grants a VID absent from the authoritative series detail', async () => {
  const unknown = '7234567890123456789';
  global.fetch.mockResolvedValueOnce(jsonResponse(drama()));
  const response = await media(request(unknown), context(unknown));
  expect(response.status).toBe(404);
  expect(global.fetch).toHaveBeenCalledTimes(1);
});

test('an upstream media denial is not converted to successful playback for an inferred episode', async () => {
  global.fetch.mockResolvedValueOnce(jsonResponse(drama())).mockResolvedValueOnce(
    jsonResponse({ path: '/minireel-proxy/media/0123456789abcdef01234567.mp4' }),
  ).mockResolvedValueOnce(new Response('access denied', { status: 403 }));
  const response = await media(request(videos[3]), context(videos[3]));
  expect(response.status).toBe(502);
  expect(global.fetch).toHaveBeenCalledTimes(3);
  expect(await response.text()).not.toContain('access denied');
});
