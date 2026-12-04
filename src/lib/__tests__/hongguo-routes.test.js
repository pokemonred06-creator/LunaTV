/** @jest-environment node */
/* global jest, test, expect, beforeEach */
import { NextRequest } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth/server';
import { isOwnerUsername } from '@/lib/auth/shared';
import { getAvailableApiSites, getConfig } from '@/lib/config';
import { browseHongguo, fetchHongguoCore, getHongguoDetail, HongguoError, resolveHongguoMedia } from '@/lib/hongguo';
import { isBlocked, shouldFilterItem } from '@/lib/yellow-filter';

import { GET as media, HEAD as head } from '@/app/api/hongguo/media/[seriesId]/[vid]/route';
import { GET as list } from '@/app/api/hongguo/route';

jest.mock('server-only', () => ({}));
jest.mock('@/lib/auth/server', () => ({ getAuthInfoFromCookie: jest.fn() }));
jest.mock('@/lib/auth/shared', () => ({ isOwnerUsername: jest.fn() }));
jest.mock('@/lib/config', () => ({ getAvailableApiSites: jest.fn(), getConfig: jest.fn() }));
jest.mock('@/lib/yellow-filter', () => ({ converter: (q) => q, isBlocked: jest.fn(), shouldFilterItem: jest.fn() }));
jest.mock('@/lib/hongguo', () => {
  const actual = jest.requireActual('@/lib/hongguo');
  return {
    ...actual,
    browseHongguo: jest.fn(),
    getHongguoDetail: jest.fn(),
    resolveHongguoMedia: jest.fn(),
    fetchHongguoCore: jest.fn(),
  };
});

const series = '1234567890123456789';
const vid = '2234567890123456789';
const mediaUrl = `/api/hongguo/media/${series}/${vid}.mp4`;
const context = () => ({ params: Promise.resolve({ seriesId: series, vid: `${vid}.mp4` }) });
const request = (url = '/api/hongguo', options) => new NextRequest(`http://site.invalid${url}`, options);

beforeEach(() => {
  jest.clearAllMocks();
  getAuthInfoFromCookie.mockResolvedValue({ username: 'viewer' });
  getAvailableApiSites.mockResolvedValue([{ key: 'hongguo', api: 'builtin:hongguo' }]);
  getConfig.mockResolvedValue({ SiteConfig: { DisableYellowFilter: false }, UserConfig: { Users: [{ username: 'viewer' }] } });
  isOwnerUsername.mockReturnValue(false);
  isBlocked.mockReturnValue(false);
  shouldFilterItem.mockReturnValue(false);
  browseHongguo.mockResolvedValue({ results: [{ id: series, source: 'hongguo' }], hasMore: false });
  getHongguoDetail.mockResolvedValue({ episodes: [mediaUrl] });
  resolveHongguoMedia.mockResolvedValue('/minireel-proxy/media/0123456789abcdef01234567.mp4');
  fetchHongguoCore.mockResolvedValue(new Response('mp4-fixture', { headers: { 'Content-Type': 'video/mp4' } }));
});

test.each([list, media, head])('rejects unauthenticated requests before provider or backend work', async (handler) => {
  getAuthInfoFromCookie.mockResolvedValue(null);
  const response = await handler(request(mediaUrl), context());
  expect(response.status).toBe(401);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(getAvailableApiSites).not.toHaveBeenCalled();
  expect(browseHongguo).not.toHaveBeenCalled();
  expect(resolveHongguoMedia).not.toHaveBeenCalled();
});

test.each([list, media])('respects denied source permissions even for authenticated users', async (handler) => {
  getAvailableApiSites.mockResolvedValue([{ key: 'cms', api: 'https://cms.invalid' }]);
  const response = await handler(request(mediaUrl), context());
  expect(response.status).toBe(403);
  expect(browseHongguo).not.toHaveBeenCalled();
  expect(resolveHongguoMedia).not.toHaveBeenCalled();
});

test('list forwards trimmed query, opaque cursor and cancellation without cookies', async () => {
  const req = request('/api/hongguo?q=%20%E7%9F%AD%E5%8A%87%20&cursor=opaque', { headers: { Cookie: 'auth=private' } });
  const response = await list(req);
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(browseHongguo).toHaveBeenCalledWith({ query: '短劇', cursor: 'opaque', signal: req.signal });
});

test('rejects oversized search before contacting the backend', async () => {
  const response = await list(request(`/api/hongguo?q=${'x'.repeat(201)}`));
  expect(response.status).toBe(400);
  expect(browseHongguo).not.toHaveBeenCalled();
});

test('applies existing query and result filtering to restricted viewers', async () => {
  isBlocked.mockReturnValueOnce(true);
  expect(await (await list(request('/api/hongguo?q=blocked'))).json()).toEqual({ results: [], hasMore: false, blocked: true });
  expect(browseHongguo).not.toHaveBeenCalled();
  shouldFilterItem.mockReturnValueOnce(true);
  expect(await (await list(request())).json()).toEqual({ results: [], hasMore: false });
});

test('returns actionable backend status but hides unexpected internal error details', async () => {
  browseHongguo.mockRejectedValueOnce(new HongguoError('Fixture unavailable', 503));
  expect((await list(request())).status).toBe(503);
  browseHongguo.mockRejectedValueOnce(new Error('private address or token'));
  const response = await list(request());
  expect(response.status).toBe(502);
  expect(JSON.stringify(await response.json())).not.toContain('private address or token');
});

test('media returns only allowlisted preparation codes for the selected-episode retry UI', async () => {
  resolveHongguoMedia.mockRejectedValueOnce(new HongguoError('紅果尚未返回播放資料，請稍後重試或切換集數。',502,'VIDEO_MODEL_EMPTY'));
  const result = await media(request(mediaUrl),context());
  expect(result.status).toBe(502);
  expect(await result.json()).toEqual({error:'紅果尚未返回播放資料，請稍後重試或切換集數。',code:'VIDEO_MODEL_EMPTY'});
});

test.each([
  { seriesId: '../secret', vid: `${vid}.mp4` },
  { seriesId: series, vid: 'bad.mp4' },
  { seriesId: series, vid },
])('rejects invalid media identifiers before detail/resolution', async (params) => {
  const response = await media(request(mediaUrl), { params: Promise.resolve(params) });
  expect(response.status).toBe(400);
  expect(getHongguoDetail).not.toHaveBeenCalled();
  expect(resolveHongguoMedia).not.toHaveBeenCalled();
});

test('does not resolve a VID absent from the unlocked detail episode list', async () => {
  getHongguoDetail.mockResolvedValue({ episodes: [] });
  const response = await media(request(mediaUrl), context());
  expect(response.status).toBe(404);
  expect(resolveHongguoMedia).not.toHaveBeenCalled();
  expect(fetchHongguoCore).not.toHaveBeenCalled();
});

test.each(['items=1-2', 'bytes=0-1,4-8', 'bytes=abc-', 'bytes=-'])('rejects unsupported Range: %s', async (range) => {
  const response = await media(request(mediaUrl, { headers: { Range: range } }), context());
  expect(response.status).toBe(416);
  expect(getHongguoDetail).not.toHaveBeenCalled();
});

test('streams partial MP4 responses with Range/status headers and no account cookies', async () => {
  fetchHongguoCore.mockResolvedValue(new Response('abc', {
    status: 206,
    headers: { 'Content-Type': 'video/mp4', 'Content-Range': 'bytes 0-2/99', 'Content-Length': '3', 'Accept-Ranges': 'bytes', 'Set-Cookie': 'private=secret' },
  }));
  const req = request(mediaUrl, { headers: { Range: 'bytes=0-2', Cookie: 'auth=private', Authorization: 'private' } });
  const response = await media(req, context());
  expect(response.status).toBe(206);
  expect(response.headers.get('content-range')).toBe('bytes 0-2/99');
  expect(response.headers.get('accept-ranges')).toBe('bytes');
  expect(response.headers.get('set-cookie')).toBeNull();
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  expect(await response.text()).toBe('abc');
  const options = fetchHongguoCore.mock.calls[0][1];
  expect(Object.fromEntries(options.headers)).toEqual({ range: 'bytes=0-2' });
  expect(options.signal).toBe(req.signal);
  expect(options.stream).toBe(true);
});

test('HEAD returns only media headers and uses HEAD upstream', async () => {
  fetchHongguoCore.mockResolvedValue(new Response(null, { headers: { 'Content-Length': '99', 'Content-Type': 'video/mp4' } }));
  const response = await head(request(mediaUrl, { method: 'HEAD' }), context());
  expect(response.status).toBe(200);
  expect(await response.text()).toBe('');
  expect(response.headers.get('content-length')).toBe('99');
  expect(fetchHongguoCore.mock.calls[0][1].method).toBe('HEAD');
});

test('preserves upstream 416 content-range without converting it to a success', async () => {
  fetchHongguoCore.mockResolvedValue(new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */99' } }));
  const response = await media(request(mediaUrl, { headers: { Range: 'bytes=100-' } }), context());
  expect(response.status).toBe(416);
  expect(response.headers.get('content-range')).toBe('bytes */99');
});

test('does not pass a backend redirect or backend error response through to the browser', async () => {
  fetchHongguoCore.mockResolvedValue(new Response(null, { status: 302, headers: { Location: 'https://external.invalid', 'Set-Cookie': 'private=secret' } }));
  const response = await media(request(mediaUrl), context());
  expect(response.status).toBe(502);
  expect(response.headers.get('location')).toBeNull();
  expect(response.headers.get('set-cookie')).toBeNull();
});

test('does not serve unexpected HTML from the media bridge', async () => {
  fetchHongguoCore.mockResolvedValue(new Response('<html>not mp4</html>', { headers: { 'Content-Type': 'text/html' } }));
  const response = await media(request(mediaUrl), context());
  expect(response.status).toBe(502);
  expect(await response.text()).not.toContain('<html>');
});


test('retired compatibility still respects authentication, ACL and exact membership', async () => {
  const req = request(mediaUrl + '?compat=h264');
  getAuthInfoFromCookie.mockResolvedValueOnce(null);
  expect((await media(req, context())).status).toBe(401);
  getAvailableApiSites.mockResolvedValueOnce([]);
  expect((await media(req, context())).status).toBe(403);
  getHongguoDetail.mockResolvedValueOnce({ episodes: [] });
  expect((await media(req, context())).status).toBe(404);
  expect(resolveHongguoMedia).not.toHaveBeenCalled();
});

test('legacy server conversion is gone for GET and HEAD', async () => {
  const legacy = mediaUrl + '?compat=h264';
  const response = await media(request(legacy), context());
  expect(response.status).toBe(410);
  expect(await response.json()).toMatchObject({ code: 'DIRECT_PLAY_REQUIRED' });
  expect((await head(request(legacy, { method: 'HEAD' }), context())).status).toBe(410);
  expect(resolveHongguoMedia).not.toHaveBeenCalled();
  expect(fetchHongguoCore).not.toHaveBeenCalled();
});

test.each(['avc1', 'hvc1', 'av01'])('streams %s sample bytes without changing them', async (fourcc) => {
  const input = new TextEncoder().encode('fixture-' + fourcc);
  fetchHongguoCore.mockResolvedValueOnce(new Response(input, {
    status: 206, headers: { 'Content-Type': 'video/mp4',
      'Content-Range': `bytes 0-${input.length - 1}/800`, 'Content-Length': String(input.length) },
  }));
  const req = request(mediaUrl + '?t=2', { headers: { range: `bytes=0-${input.length - 1}` } });
  const response = await media(req, context());
  expect(response.status).toBe(206);
  expect(response.headers.get('x-lunatv-video-codec')).toBeNull();
  expect(new Uint8Array(await response.arrayBuffer())).toEqual(input);
});
