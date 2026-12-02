/** @jest-environment node */
jest.mock('@/lib/auth/server', () => ({ getAuthInfoFromCookie: jest.fn() }));
jest.mock('@/lib/auth/shared', () => ({
  isOwnerUsername: jest.fn(() => true),
}));
jest.mock('@/lib/config', () => ({
  getAvailableApiSites: jest.fn(),
  getConfig: jest.fn(),
}));
jest.mock('@/lib/eightmovie', () => ({
  browseEightMovie: jest.fn(),
  fetchEightMovieMedia: jest.fn(),
  validEightMovieId: (s) => /^[1-9]\d{0,9}$/.test(s),
  EightMovieError: class extends Error {
    constructor(message, status = 502) {
      super(message);
      this.status = status;
    }
  },
}));
jest.mock('@/lib/yellow-filter', () => ({
  isBlocked: jest.fn(() => false),
  shouldFilterItem: jest.fn(() => false),
}));
const { NextRequest } = require('next/server');
const { getAuthInfoFromCookie } = require('@/lib/auth/server');
const { getAvailableApiSites, getConfig } = require('@/lib/config');
const provider = require('@/lib/eightmovie');
const browse = require('@/app/api/eightmovie/route');
const media = require('@/app/api/eightmovie/media/[seriesId]/[episode]/route');
const req = (path, init) => new NextRequest('http://localhost' + path, init);
const ctx = (episode = '1.mp4') => ({
  params: Promise.resolve({ seriesId: '21119', episode }),
});
beforeEach(() => {
  jest.clearAllMocks();
  getAuthInfoFromCookie.mockResolvedValue({ username: 'owner' });
  getAvailableApiSites.mockResolvedValue([
    { key: 'eightmovie', api: 'builtin:eightmovie' },
  ]);
  getConfig.mockResolvedValue({ UserConfig: { Users: [] }, SiteConfig: {} });
  provider.browseEightMovie.mockResolvedValue({ results: [], hasMore: false });
});
test('browse and media require login before upstream requests', async () => {
  getAuthInfoFromCookie.mockResolvedValue(null);
  expect((await browse.GET(req('/api/eightmovie'))).status).toBe(401);
  expect(
    (await media.GET(req('/api/eightmovie/media/21119/1.mp4'), ctx())).status,
  ).toBe(401);
  expect(provider.browseEightMovie).not.toHaveBeenCalled();
  expect(provider.fetchEightMovieMedia).not.toHaveBeenCalled();
});
test('disabled and unauthorized sources fail closed on both routes', async () => {
  getAvailableApiSites.mockResolvedValue([
    { key: 'hongguo', api: 'builtin:hongguo' },
  ]);
  expect((await browse.GET(req('/api/eightmovie'))).status).toBe(403);
  expect(
    (await media.GET(req('/api/eightmovie/media/21119/1.mp4'), ctx())).status,
  ).toBe(403);
  expect(provider.fetchEightMovieMedia).not.toHaveBeenCalled();
});
test.each(['?q=a&q=b', '?url=https://evil.test', '?cursor=x&cursor=y'])(
  'rejects duplicate or arbitrary input: %s',
  async (query) => {
    expect((await browse.GET(req('/api/eightmovie' + query))).status).toBe(400);
    expect(provider.browseEightMovie).not.toHaveBeenCalled();
  },
);
test('browse is private and not CDN cacheable', async () => {
  const r = await browse.GET(req('/api/eightmovie'));
  expect(r.status).toBe(200);
  expect(r.headers.get('cache-control')).toBe('private, no-store');
});
test('rejects malformed episode and multipart ranges before provider access', async () => {
  expect(
    (await media.GET(req('/api/eightmovie/media/21119/a'), ctx('a'))).status,
  ).toBe(400);
  expect(
    (
      await media.GET(
        req('/api/eightmovie/media/21119/1.mp4', {
          headers: { range: 'bytes=0-2,4-6' },
        }),
        ctx(),
      )
    ).status,
  ).toBe(416);
  expect(provider.fetchEightMovieMedia).not.toHaveBeenCalled();
});
test('streams byte ranges and HEAD without forwarding cookies', async () => {
  provider.fetchEightMovieMedia.mockResolvedValueOnce(
    new Response('abcd', {
      status: 206,
      headers: {
        'content-type': 'video/mp4',
        'content-range': 'bytes 0-3/100',
        'content-length': '4',
        'set-cookie': 'upstream=secret',
      },
    }),
  );
  const r = await media.GET(
    req('/api/eightmovie/media/21119/1.mp4', {
      headers: { range: 'bytes=0-3', cookie: 'session=secret' },
    }),
    ctx(),
  );
  expect(r.status).toBe(206);
  expect(r.headers.get('content-range')).toBe('bytes 0-3/100');
  expect(r.headers.has('set-cookie')).toBe(false);
  expect(await r.text()).toBe('abcd');
  provider.fetchEightMovieMedia.mockResolvedValueOnce(
    new Response(null, {
      headers: { 'content-type': 'video/mp4', 'content-length': '100' },
    }),
  );
  const h = await media.HEAD(
    req('/api/eightmovie/media/21119/1.mp4', { method: 'HEAD' }),
    ctx(),
  );
  expect(h.status).toBe(200);
  expect(h.body).toBeNull();
});
test('HTML upstream errors are never served as video', async () => {
  provider.fetchEightMovieMedia.mockResolvedValueOnce(
    new Response('<html>blocked</html>', {
      headers: { 'content-type': 'text/html' },
    }),
  );
  expect(
    (await media.GET(req('/api/eightmovie/media/21119/1.mp4'), ctx())).status,
  ).toBe(502);
});
