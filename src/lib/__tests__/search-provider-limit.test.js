/** @jest-environment node */
jest.mock('server-only', () => ({}));
jest.mock('@/lib/auth/server', () => ({
  getAuthInfoFromCookie: jest.fn(async () => ({
    username: 'owner',
    role: 'owner',
  })),
}));
jest.mock('@/lib/auth/shared', () => ({
  isOwnerUsername: jest.fn(() => true),
}));
jest.mock('@/lib/config', () => ({
  getAvailableApiSites: jest.fn(),
  getConfig: jest.fn(async () => ({
    SiteConfig: { DisableYellowFilter: true },
  })),
}));
jest.mock('@/lib/downstream', () => ({
  searchFromApi: jest.fn(async (site) => [
    { id: site.key, source: site.key, title: 'test' },
  ]),
}));
const { NextRequest } = require('next/server');
const { getAvailableApiSites } = require('@/lib/config');
const { searchFromApi } = require('@/lib/downstream');
const { GET: search } = require('@/app/api/search/route');
const { GET: stream } = require('@/app/api/search/ws/route');
beforeEach(() => jest.clearAllMocks());

test.each([
  ['JSON', search],
  ['SSE', stream],
])(
  '%s includes newly appended providers beyond the old twentieth slot',
  async (kind, handler) => {
    const sites = Array.from({ length: 27 }, (_, i) => ({
      key: 'old' + i,
      name: 'old' + i,
    }));
    sites.push(
      { key: 'uku', name: 'U酷资源' },
      { key: 'youzhi', name: '优质资源' },
    );
    getAvailableApiSites.mockResolvedValue(sites);
    const response = await handler(
      new NextRequest('http://localhost/api/search?q=test'),
    );
    expect(response.status).toBe(200);
    const body = await response.text();
    expect(searchFromApi).toHaveBeenCalledTimes(29);
    expect(searchFromApi.mock.calls.map((c) => c[0].key)).toContain('uku');
    expect(searchFromApi.mock.calls.map((c) => c[0].key)).toContain('youzhi');
    expect(body).toContain('uku');
    expect(body).toContain('youzhi');
  },
);

test.each([
  ['JSON', search],
  ['SSE', stream],
])('%s retains a bounded 50-provider fan-out', async (kind, handler) => {
  getAvailableApiSites.mockResolvedValue(
    Array.from({ length: 80 }, (_, i) => ({
      key: 'source' + i,
      name: 'source' + i,
    })),
  );
  const response = await handler(
    new NextRequest('http://localhost/api/search?q=test'),
  );
  await response.text();
  expect(searchFromApi).toHaveBeenCalledTimes(50);
  expect(searchFromApi.mock.calls.at(-1)[0].key).toBe('source49');
});

test('short-drama scope queries permitted providers and selects short-drama metadata', async () => {
  getAvailableApiSites.mockResolvedValue([
    { key: 'hongguo', name: '紅果短劇', api: 'builtin:hongguo' },
    { key: 'eightmovie', name: '八影短劇', api: 'builtin:eightmovie' },
    { key: 'uku', name: 'U酷资源' },
    { key: 'youzhi', name: '优质资源' },
    { key: 'generic', name: 'Other' },
  ]);
  searchFromApi.mockImplementation(async (site) => {
    const base = { id: site.key, source: site.key, title: 'Sample' };
    const bySource = {
      uku: { type_name: '短剧' },
      youzhi: { is_short_drama: true },
      generic: { type_name: '动作片' },
    };
    return [{ ...base, ...bySource[site.key] }];
  });
  const response = await search(
    new NextRequest('http://localhost/api/search?q=Sample&scope=short-drama'),
  );
  expect(getAvailableApiSites).toHaveBeenCalledWith('owner');
  expect(searchFromApi).toHaveBeenCalledTimes(5);
  const body = await response.json();
  expect(body.results.map((row) => row.source)).toEqual([
    'hongguo',
    'eightmovie',
    'uku',
    'youzhi',
  ]);

  const general = await search(
    new NextRequest('http://localhost/api/search?q=Sample'),
  );
  expect((await general.json()).results).toHaveLength(5);
});
