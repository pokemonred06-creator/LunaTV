/** @jest-environment node */
/* global jest, test, expect, beforeEach, afterEach */
import { getAvailableApiSites, setCachedConfig } from '@/lib/config';
import { getDetailFromApi, searchFromApi } from '@/lib/downstream';
import { getHongguoDetail, searchHongguo } from '@/lib/hongguo';
import {
  HONGGUO_API,
  HONGGUO_SOURCE_KEY,
  hongguoEnabled,
} from '@/lib/hongguo-source';

jest.mock('server-only', () => ({}));
jest.mock('@/lib/db', () => ({ db: {} }));
jest.mock('@/lib/utils', () => ({ cleanHtmlTags: (value) => value }));
jest.mock('@/lib/search-cache', () => ({
  getCachedSearchPage: jest.fn().mockResolvedValue(null),
  setCachedSearchPage: jest.fn().mockResolvedValue(undefined),
  getCachedDetail: jest.fn().mockResolvedValue(null),
  setCachedDetail: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('@/lib/hongguo-source', () => ({
  HONGGUO_SOURCE_KEY: 'hongguo',
  HONGGUO_API: 'builtin:hongguo',
  hongguoEnabled: jest.fn(),
}));
jest.mock('@/lib/hongguo', () => ({
  searchHongguo: jest.fn(),
  getHongguoDetail: jest.fn(),
}));

const ordinary = { key: 'cms', name: 'CMS', api: 'https://cms.example/vod' };
const builtin = {
  key: HONGGUO_SOURCE_KEY,
  name: 'Hongguo',
  api: HONGGUO_API,
};
const originalFetch = global.fetch;
const originalGoProxy = process.env.GO_PROXY_URL;
const originalHongguoCore = process.env.HONGGUO_CORE_URL;
let config;

beforeEach(async () => {
  jest.clearAllMocks();
  hongguoEnabled.mockReturnValue(false);
  delete process.env.GO_PROXY_URL;
  config = {
    SourceConfig: [ordinary],
    SiteConfig: { SearchDownstreamMaxPage: 1 },
    UserConfig: {
      Users: [
        { username: 'viewer', banned: false },
        { username: 'blocked', banned: true },
      ],
      Tags: [{ name: 'short-drama', enabledApis: [HONGGUO_SOURCE_KEY] }],
    },
  };
  await setCachedConfig(config);
});

afterEach(() => {
  global.fetch = originalFetch;
  if (originalGoProxy === undefined) delete process.env.GO_PROXY_URL;
  else process.env.GO_PROXY_URL = originalGoProxy;
  if (originalHongguoCore === undefined) delete process.env.HONGGUO_CORE_URL;
  else process.env.HONGGUO_CORE_URL = originalHongguoCore;
});

test.each([
  undefined,
  '',
  'not a URL',
  'https://127.0.0.1:8797',
  'http://localhost:8797',
  'http://192.168.1.1:8797',
  'http://backend.example:8797',
  'http://127.0.0.1:8797/api',
  'http://user:password@127.0.0.1:8797',
  'http://127.0.0.1:8797/?url=external',
  'http://127.0.0.1:8797/#fragment',
])(
  'integration defaults off without a valid explicit loopback origin: %s',
  (origin) => {
    const actual = jest.requireActual('@/lib/hongguo-source');
    if (origin === undefined) delete process.env.HONGGUO_CORE_URL;
    else process.env.HONGGUO_CORE_URL = origin;
    expect(actual.hongguoEnabled()).toBe(false);
  },
);

test.each(['http://127.0.0.1:8797', 'http://[::1]:8797/'])(
  'accepts explicitly configured HTTP loopback origins: %s',
  (origin) => {
    const actual = jest.requireActual('@/lib/hongguo-source');
    process.env.HONGGUO_CORE_URL = origin;
    expect(actual.hongguoEnabled()).toBe(true);
  },
);

test('disabled integration leaves ordinary source behavior unchanged', async () => {
  expect(await getAvailableApiSites('viewer')).toEqual([ordinary]);
  config.SourceConfig.push(builtin);
  expect(await getAvailableApiSites('viewer')).toEqual([ordinary]);
});

test('enabled integration injects one canonical source without mutating config', async () => {
  hongguoEnabled.mockReturnValue(true);
  expect(await getAvailableApiSites('viewer')).toEqual([
    expect.objectContaining({ key: HONGGUO_SOURCE_KEY, api: HONGGUO_API }),
    ordinary,
  ]);
  expect(config.SourceConfig).toEqual([ordinary]);
});

test.each(['blocked', 'missing'])(
  'built-in provider remains unavailable to %s users',
  async (username) => {
    hongguoEnabled.mockReturnValue(true);
    expect(await getAvailableApiSites(username)).toEqual([]);
  },
);

test('explicit source allowlists apply to the built-in provider', async () => {
  hongguoEnabled.mockReturnValue(true);
  config.UserConfig.Users[0].enabledApis = ['cms'];
  expect(await getAvailableApiSites('viewer')).toEqual([ordinary]);
  config.UserConfig.Users[0].enabledApis = [HONGGUO_SOURCE_KEY];
  expect(await getAvailableApiSites('viewer')).toEqual([
    expect.objectContaining({ key: HONGGUO_SOURCE_KEY }),
  ]);
});

test('tag-based source restrictions and revoked tags remain fail closed', async () => {
  hongguoEnabled.mockReturnValue(true);
  config.UserConfig.Users[0].tags = ['short-drama'];
  expect(await getAvailableApiSites('viewer')).toEqual([
    expect.objectContaining({ key: HONGGUO_SOURCE_KEY }),
  ]);
  config.UserConfig.Users[0].tags = ['revoked'];
  expect(await getAvailableApiSites('viewer')).toEqual([]);
});

test('stored disabled duplicate suppresses the built-in provider', async () => {
  hongguoEnabled.mockReturnValue(true);
  config.SourceConfig.push({ ...builtin, disabled: true });
  expect(await getAvailableApiSites('viewer')).toEqual([ordinary]);
});

test('enabled duplicate is canonicalized once, with a reserved source key', async () => {
  hongguoEnabled.mockReturnValue(true);
  config.SourceConfig.push({
    ...builtin,
    api: 'https://not-the-backend.example/vod',
  });
  const sources = await getAvailableApiSites('viewer');
  expect(sources.filter((site) => site.key === HONGGUO_SOURCE_KEY)).toEqual([
    expect.objectContaining({ api: HONGGUO_API }),
  ]);
});

test('ordinary provider with the same key is preserved when integration is disabled', async () => {
  const custom = { ...builtin, api: 'https://cms.example/hongguo' };
  config.SourceConfig.push(custom);
  expect(await getAvailableApiSites('viewer')).toEqual([ordinary, custom]);
});

test('native search forwards query and cancellation without resolving media', async () => {
  hongguoEnabled.mockReturnValue(true);
  const result = [{ id: '1234567890123456789', source: HONGGUO_SOURCE_KEY }];
  searchHongguo.mockResolvedValue(result);
  const options = { signal: new AbortController().signal };
  await expect(searchFromApi(builtin, '短劇', options)).resolves.toBe(result);
  expect(searchHongguo).toHaveBeenCalledWith('短劇', options);
  expect(getHongguoDetail).not.toHaveBeenCalled();
});

test('native details preserve long IDs as strings', async () => {
  hongguoEnabled.mockReturnValue(true);
  const id = '1234567890123456789';
  const result = { id, source: HONGGUO_SOURCE_KEY };
  getHongguoDetail.mockResolvedValue(result);
  await expect(getDetailFromApi(builtin, id)).resolves.toBe(result);
  expect(getHongguoDetail).toHaveBeenCalledWith(id);
});

const cmsPayload = {
  pagecount: 1,
  list: [
    {
      vod_id: '1234567890123456789',
      vod_name: 'Ordinary series',
      vod_pic: 'https://cms.example/poster.jpg',
      vod_play_url: 'Episode 1$https://media.example/episode.mp4',
      vod_content: 'Description',
    },
  ],
};

test.each([
  ordinary,
  { ...builtin, api: 'https://cms.example/hongguo' },
  { ...builtin, key: 'not-hongguo' },
])(
  'ordinary or partially matching source uses the existing CMS route: %j',
  async (site) => {
    hongguoEnabled.mockReturnValue(true);
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => cmsPayload,
    });
    const results = await searchFromApi(site, 'Ordinary');
    expect(results).toEqual([
      expect.objectContaining({
        id: '1234567890123456789',
        source: site.key,
        episodes: ['https://media.example/episode.mp4'],
      }),
    ]);
    const details = await getDetailFromApi(site, '1234567890123456789');
    expect(details.id).toBe('1234567890123456789');
    expect(details.episodes).toEqual(['https://media.example/episode.mp4']);
    expect(searchHongguo).not.toHaveBeenCalled();
    expect(getHongguoDetail).not.toHaveBeenCalled();
  },
);

test('a disabled backend cannot be invoked through a stored built-in marker', async () => {
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => cmsPayload,
  });
  await searchFromApi(builtin, 'Ordinary');
  await getDetailFromApi(builtin, '1234567890123456789');
  expect(searchHongguo).not.toHaveBeenCalled();
  expect(getHongguoDetail).not.toHaveBeenCalled();
});

test('stored EightMovie source obeys enabled state, allowlists and tags without affecting Hongguo', async () => {
  const eight = {
    key: 'eightmovie',
    name: '八影短劇',
    api: 'builtin:eightmovie',
  };
  config.SourceConfig.push(eight);
  expect(await getAvailableApiSites('viewer')).toEqual([ordinary, eight]);
  config.UserConfig.Users[0].enabledApis = ['cms'];
  expect(await getAvailableApiSites('viewer')).toEqual([ordinary]);
  config.UserConfig.Users[0].enabledApis = ['eightmovie'];
  expect(await getAvailableApiSites('viewer')).toEqual([eight]);
  eight.disabled = true;
  expect(await getAvailableApiSites('viewer')).toEqual([]);
});
