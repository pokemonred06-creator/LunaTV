/** @jest-environment node */
/* global jest, describe, test, expect, beforeEach, afterEach */
import { NextRequest } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth/server';
import { isOwnerUsername } from '@/lib/auth/shared';
import { getAvailableApiSites, getConfig } from '@/lib/config';
import {
  mapHongguoDrama,
  searchHongguo,
  searchHongguoPages,
} from '@/lib/hongguo';
import {
  aggregateSearchResults,
  computeAggregatedGroupStats,
  getDisplayEpisodeCount,
  isSeriesSearchResult,
} from '@/lib/search-aggregation';
import { isBlocked, shouldFilterItem } from '@/lib/yellow-filter';

import { GET as searchGet } from '@/app/api/search/route';
import { GET as suggestionsGet } from '@/app/api/search/suggestions/route';

jest.mock('server-only', () => ({}));
jest.mock('@/lib/auth/server', () => ({ getAuthInfoFromCookie: jest.fn() }));
jest.mock('@/lib/auth/shared', () => ({ isOwnerUsername: jest.fn() }));
jest.mock('@/lib/config', () => ({
  API_CONFIG: {
    search: {
      path: '?ac=videolist&wd=',
      pagePath: '?ac=videolist&wd={query}&pg={page}',
      headers: {},
    },
    detail: { path: '?ac=videolist&ids=', headers: {} },
  },
  getAvailableApiSites: jest.fn(),
  getConfig: jest.fn(),
}));
jest.mock('@/lib/search-cache', () => ({
  getCachedSearchPage: jest.fn().mockResolvedValue(null),
  setCachedSearchPage: jest.fn().mockResolvedValue(undefined),
  getCachedDetail: jest.fn().mockResolvedValue(null),
  setCachedDetail: jest.fn().mockResolvedValue(undefined),
}));

const originalFetch = global.fetch;
const originalHongguoUrl = process.env.HONGGUO_CORE_URL;

const jsonRes = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const corePageRes = (items, extra = {}) =>
  jsonRes({
    ok: true,
    data: { items, ...extra },
  });

const rawDrama = (id, title, overrides = {}) => ({
  series_id: id,
  title,
  cover_fallback: `https://cdn.example/${id}.jpg`,
  intro: '測試簡介',
  episode_count: 100,
  vid: `${id}0`,
  ...overrides,
});

describe('Hongguo full search coverage, filtering, autocomplete, and aggregation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.HONGGUO_CORE_URL = 'http://127.0.0.1:18797';
    getAuthInfoFromCookie.mockResolvedValue({ username: 'viewer' });
    isOwnerUsername.mockReturnValue(false);
    getAvailableApiSites.mockResolvedValue([
      { key: 'hongguo', name: '紅果短劇', api: 'builtin:hongguo' },
    ]);
    getConfig.mockResolvedValue({
      SiteConfig: { DisableYellowFilter: false, SearchDownstreamMaxPage: 1 },
      UserConfig: { Users: [{ username: 'viewer', banned: false }] },
    });
    global.fetch = jest.fn();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    if (originalHongguoUrl === undefined) delete process.env.HONGGUO_CORE_URL;
    else process.env.HONGGUO_CORE_URL = originalHongguoUrl;
  });

  test('mapHongguoDrama preserves episode_count and marks is_short_drama', () => {
    const mapped = mapHongguoDrama(
      rawDrama('7707551399155862552', '重生归来', { episode_count: 129 }),
    );
    expect(mapped).toMatchObject({
      id: '7707551399155862552',
      title: '重生归来',
      source: 'hongguo',
      is_short_drama: true,
      episode_count: 129,
      episodes: [
        '/api/hongguo/media/7707551399155862552/77075513991558625520.mp4',
      ],
    });
  });

  test('searchHongguoPages & searchHongguo paginate multiple pages, deduplicate, emit onPageMeta, and tolerate page-2 failures', async () => {
    global.fetch
      .mockResolvedValueOnce(
        corePageRes(
          [
            rawDrama('7700000000000000001', '第一頁劇'),
            rawDrama('7700000000000000002', '重複劇'),
          ],
          { has_more: true, next_offset: 6, session_id: 's1' },
        ),
      )
      .mockResolvedValueOnce(
        corePageRes(
          [
            rawDrama('7700000000000000002', '重複劇'),
            rawDrama('7700000000000000003', '第二頁劇'),
          ],
          { has_more: true, next_offset: 26, session_id: 's1' },
        ),
      )
      .mockResolvedValueOnce(
        corePageRes([rawDrama('7700000000000000004', '第三頁劇')], {
          has_more: false,
          next_offset: 26,
        }),
      );

    const metas = [];
    const results = await searchHongguo('重生', {
      maxPages: 5,
      onPageMeta: (meta) => metas.push(meta),
    });

    expect(results.map((r) => r.id)).toEqual([
      '7700000000000000001',
      '7700000000000000002',
      '7700000000000000003',
      '7700000000000000004',
    ]);
    expect(metas).toEqual([{ hasMore: false, nextCursor: undefined }]);

    // Partial results survive page 2 failure
    global.fetch.mockReset();
    global.fetch
      .mockResolvedValueOnce(
        corePageRes([rawDrama('7700000000000000010', '保底劇')], {
          has_more: true,
          next_offset: 6,
          session_id: 's2',
        }),
      )
      .mockRejectedValueOnce(new Error('transient upstream failure'));

    const partial = await searchHongguoPages('重生', { maxPages: 3 });
    expect(partial.results.map((r) => r.id)).toEqual(['7700000000000000010']);
    expect(partial.hasMore).toBe(true);
    expect(typeof partial.nextCursor).toBe('string');
  });

  test('/api/search?scope=short-drama returns nextCursor on page 1, paginates with cursor, validates bad cursors, and checks ACL', async () => {
    global.fetch
      .mockResolvedValueOnce(
        corePageRes([rawDrama('7700000000000000101', '第一輪結果')], {
          has_more: true,
          next_offset: 6,
          search_id: 'srch1',
        }),
      )
      .mockResolvedValueOnce(
        corePageRes([rawDrama('7700000000000000102', '第五頁結果')], {
          has_more: true,
          next_offset: 120,
          search_id: 'srch1',
        }),
      )
      .mockResolvedValueOnce(
        corePageRes([rawDrama('7700000000000000103', '第六頁結果')], {
          has_more: false,
          next_offset: 120,
        }),
      );

    // Force single fetch in searchHongguo? Note default maxPages is 5, mock returns has_more=true then has_more=true then has_more=false -> mock runs out at page 3?
    // Provide has_more=false on call 2? Wait: if call 1 & 2 both return has_more:true and call 3 fails, searchHongguoPages keeps call 2's cursor!
    global.fetch.mockReset();
    global.fetch
      .mockResolvedValueOnce(
        corePageRes([rawDrama('7700000000000000101', '第1頁結果')], {
          has_more: true,
          next_offset: 6,
          search_id: 'srch1',
        }),
      )
      .mockResolvedValueOnce(
        corePageRes([rawDrama('7700000000000000102', '第2頁結果')], {
          has_more: true,
          next_offset: 26,
          search_id: 'srch1',
        }),
      )
      .mockResolvedValueOnce(jsonRes({ ok: false }, 502))
      .mockResolvedValueOnce(
        corePageRes([rawDrama('7700000000000000103', '第3頁結果')], {
          has_more: false,
          next_offset: 26,
        }),
      );

    const page1Res = await searchGet(
      new NextRequest(
        'http://site.invalid/api/search?q=重生&scope=short-drama',
      ),
    );
    expect(page1Res.status).toBe(200);
    const page1Json = await page1Res.json();
    expect(page1Json.results).toHaveLength(2);
    expect(page1Json.hasMore).toBe(true);
    expect(typeof page1Json.nextCursor).toBe('string');

    const page2Res = await searchGet(
      new NextRequest(
        `http://site.invalid/api/search?q=重生&scope=short-drama&cursor=${encodeURIComponent(page1Json.nextCursor)}`,
      ),
    );
    expect(page2Res.status).toBe(200);
    const page2Json = await page2Res.json();
    expect(page2Json.results.map((r) => r.id)).toEqual(['7700000000000000103']);
    expect(page2Json.hasMore).toBe(false);

    // Rejects invalid cursor
    const badCursorRes = await searchGet(
      new NextRequest(
        'http://site.invalid/api/search?q=重生&scope=short-drama&cursor=invalid%20cursor',
      ),
    );
    expect(badCursorRes.status).toBe(400);

    // Enforces ACL when Hongguo is removed from user sites
    getAvailableApiSites.mockResolvedValueOnce([
      { key: 'cms', name: 'CMS', api: 'https://cms.invalid' },
    ]);
    const deniedRes = await searchGet(
      new NextRequest(
        `http://site.invalid/api/search?q=重生&scope=short-drama&cursor=${encodeURIComponent(page1Json.nextCursor)}`,
      ),
    );
    expect(deniedRes.status).toBe(200);
    expect(await deniedRes.json()).toEqual({ results: [], hasMore: false });
  });

  test('yellow-filter allows mainstream Hongguo drama titles while blocking explicit terms and adult CMS categories', () => {
    const safeTitles = [
      '老板天天发福利，全公司求我别发了',
      '激活新手福利：天眼通满级',
      '炼气三级',
      '极品少妇',
      '成人礼',
      '制服',
    ];
    for (const title of safeTitles) {
      expect(isBlocked(title)).toBe(false);
      expect(
        shouldFilterItem({
          title,
          type_name: '短劇',
          class: '短劇',
        }),
      ).toBe(false);
    }

    for (const explicit of ['色情', '无码', '麻豆', 'porn']) {
      expect(isBlocked(explicit)).toBe(true);
      expect(shouldFilterItem({ title: explicit, type_name: '短劇' })).toBe(
        true,
      );
    }

    for (const adultCat of ['福利片', '伦理片', '三级片', '成人视频']) {
      expect(shouldFilterItem({ title: '正常片名', type_name: adultCat })).toBe(
        true,
      );
      expect(shouldFilterItem({ title: '正常片名', class: adultCat })).toBe(
        true,
      );
    }
  });

  test('/api/search/suggestions merges & deduplicates Hongguo short-drama titles with Bilibili suggestions and uses private cache', async () => {
    global.fetch.mockImplementation(async (input) => {
      const url = String(input);
      if (url.startsWith('https://s.search.bilibili.com/main/suggest')) {
        return jsonRes({
          code: 0,
          result: {
            tag: [{ value: '重生归来' }, { value: '重生之都市修仙' }],
          },
        });
      }
      if (url.startsWith('http://127.0.0.1:18797/api/v1/lists/search')) {
        return corePageRes([
          rawDrama('7700000000000000201', '重生归来'),
          rawDrama('7700000000000000202', '重生归来，我收回侯府一切荣华'),
        ]);
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    const res = await suggestionsGet(
      new NextRequest('http://site.invalid/api/search/suggestions?q=重生'),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('private, max-age=60');
    const data = await res.json();
    const texts = data.suggestions.map((s) => s.text);
    expect(texts).toContain('重生归来');
    expect(texts).toContain('重生归来，我收回侯府一切荣华');
    expect(texts).toContain('重生之都市修仙');
    expect(new Set(texts).size).toBe(texts.length);

    // Succeeds even if Bilibili suggest fails
    global.fetch.mockImplementation(async (input) => {
      const url = String(input);
      if (url.startsWith('https://s.search.bilibili.com/main/suggest')) {
        throw new Error('network error');
      }
      return corePageRes([rawDrama('7700000000000000203', '南万镇迷局')]);
    });
    const fallbackRes = await suggestionsGet(
      new NextRequest('http://site.invalid/api/search/suggestions?q=南万'),
    );
    expect(fallbackRes.status).toBe(200);
    const fallbackData = await fallbackRes.json();
    expect(fallbackData.suggestions.map((s) => s.text)).toEqual(['南万镇迷局']);

    // Respects yellow-filter query block
    const blockedRes = await suggestionsGet(
      new NextRequest('http://site.invalid/api/search/suggestions?q=色情'),
    );
    expect(blockedRes.status).toBe(200);
    expect(await blockedRes.json()).toEqual({ suggestions: [] });
  });

  test('search-aggregation marks Hongguo rows as tv with episode_count, merges single-year CMS copies, and isolates conflicting years', () => {
    const hgOnly = {
      id: '7707551399155862552',
      title: '重生归来',
      poster: 'cover',
      episodes: ['/api/hongguo/media/7707551399155862552/1.mp4'],
      episodes_titles: ['第1集'],
      episode_count: 129,
      is_short_drama: true,
      source: 'hongguo',
      source_name: '紅果短劇',
      year: '',
    };
    const cmsCopy = {
      id: 'cms1',
      title: '重生归来',
      poster: 'cover2',
      episodes: Array.from(
        { length: 129 },
        (_, i) => `https://cms.invalid/${i}.m3u8`,
      ),
      episodes_titles: [],
      source: 'cms',
      source_name: 'CMS站',
      year: '2025',
    };

    expect(getDisplayEpisodeCount(hgOnly)).toBe(129);
    expect(isSeriesSearchResult(hgOnly)).toBe(true);

    const groups = aggregateSearchResults([hgOnly, cmsCopy]);
    expect(groups).toHaveLength(1);
    const mergedStats = computeAggregatedGroupStats(groups[0][1]);
    expect(mergedStats).toMatchObject({
      episodes: 129,
      year: '2025',
      type: 'tv',
      source_names: ['紅果短劇', 'CMS站'],
    });
    expect(mergedStats.source).toBeUndefined();

    // Standalone Hongguo group passes direct source + id
    const soloGroup = aggregateSearchResults([hgOnly]);
    expect(computeAggregatedGroupStats(soloGroup[0][1])).toMatchObject({
      episodes: 129,
      year: 'unknown',
      type: 'tv',
      source: 'hongguo',
      id: '7707551399155862552',
    });

    // Conflicting known years keep unknown-year Hongguo copy separate
    const remakeGroups = aggregateSearchResults([
      hgOnly,
      { ...cmsCopy, year: '2024' },
      { ...cmsCopy, id: 'cms2', year: '2025' },
    ]);
    expect(remakeGroups).toHaveLength(3);
  });
});
