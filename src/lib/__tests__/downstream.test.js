/** @jest-environment node */
/* global jest, test, expect, beforeEach, afterEach */
import { searchFromApi } from '@/lib/downstream';
import { getCachedSearchPage, setCachedSearchPage } from '@/lib/search-cache';

jest.mock('@/lib/config', () => ({
  API_CONFIG: { search: { path: '?q=', headers: {} } },
  getConfig: jest
    .fn()
    .mockResolvedValue({ SiteConfig: { SearchDownstreamMaxPage: 1 } }),
}));
jest.mock('@/lib/search-cache', () => ({
  getCachedSearchPage: jest.fn().mockResolvedValue(null),
  setCachedSearchPage: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('@/lib/utils', () => ({ cleanHtmlTags: (s) => s }));

const site = { key: 'test', name: 'Test', api: 'https://example.com' };
const originalFetch = global.fetch;

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
});
afterEach(() => {
  global.fetch = originalFetch;
  jest.useRealTimers();
});

function stalledBody() {
  global.fetch = jest.fn(async (_url, init) => ({
    ok: true,
    json: () =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener(
          'abort',
          () => reject(new DOMException('aborted', 'AbortError')),
          { once: true },
        );
      }),
  }));
}

test('aborts a stalled response body after the upstream deadline', async () => {
  stalledBody();
  const result = searchFromApi(site, 'movie');
  await jest.advanceTimersByTimeAsync(8001);
  await expect(result).resolves.toEqual([]);
  expect(setCachedSearchPage).toHaveBeenCalledWith(
    'test',
    'movie',
    1,
    'timeout',
    [],
    undefined,
    undefined,
  );
  expect(jest.getTimerCount()).toBe(0);
});

test('user cancellation does not poison the upstream timeout cache', async () => {
  stalledBody();
  const controller = new AbortController();
  const result = searchFromApi(site, 'movie', { signal: controller.signal });
  await jest.advanceTimersByTimeAsync(1);
  controller.abort();
  await expect(result).resolves.toEqual([]);
  expect(setCachedSearchPage).not.toHaveBeenCalled();
  expect(jest.getTimerCount()).toBe(0);
});

test('already cancelled searches skip cache and network work', async () => {
  global.fetch = jest.fn();
  const controller = new AbortController();
  controller.abort();
  await expect(
    searchFromApi(site, 'movie', { signal: controller.signal }),
  ).resolves.toEqual([]);
  expect(getCachedSearchPage).not.toHaveBeenCalled();
  expect(global.fetch).not.toHaveBeenCalled();
});

test('recognizes verified 优质 short-drama categories even without a type label', async () => {
  const youzhi = {
    key: 'youzhi',
    name: '优质资源',
    api: 'https://api.yzzy-api.com/inc/apijson.php',
  };
  global.fetch = jest.fn(async () => ({
    ok: true,
    json: async () => ({
      list: [117, '97', 94].map((type_id, i) => ({
        type_id,
        vod_id: i + 1,
        vod_name: 'Sample',
        vod_play_url: '第1集$https://media.example/1.m3u8',
      })),
    }),
  }));
  expect(
    (await searchFromApi(youzhi, 'Sample')).map((x) => x.is_short_drama),
  ).toEqual([true, true, undefined]);
  expect(getCachedSearchPage).toHaveBeenCalledWith(
    'youzhi',
    'Sample',
    1,
    'youzhi-v1',
  );
  expect(
    (await searchFromApi(site, 'Sample')).every(
      (x) => x.is_short_drama === undefined,
    ),
  ).toBe(true);
});
