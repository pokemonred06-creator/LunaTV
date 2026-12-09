/* eslint-disable @typescript-eslint/no-explicit-any */
import { API_CONFIG, ApiSite, getConfig } from '@/lib/config';
import { getCachedSearchPage, setCachedSearchPage } from '@/lib/search-cache';
import { SearchResult } from '@/lib/types';
import { cleanHtmlTags } from '@/lib/utils';

import { EIGHTMOVIE_API, EIGHTMOVIE_SOURCE_KEY } from './eightmovie-source';
import {
  HONGGUO_API,
  HONGGUO_SOURCE_KEY,
  hongguoEnabled,
} from './hongguo-source';
import {
  hasYouzhiShortDramaCategories,
  isYouzhiShortDramaCategory,
} from './short-drama-search';

interface ApiSearchItem {
  vod_id: string;
  vod_name: string;
  vod_pic: string;
  vod_remarks?: string;
  vod_play_url?: string;
  vod_class?: string;
  vod_year?: string;
  vod_content?: string;
  vod_douban_id?: number;
  type_name?: string;
  type_id?: string | number;
}

function isPlayableM3u8(url: string): boolean {
  const u = url.trim().toLowerCase();
  if (!u) return false;
  return (
    /\.m3u8(?:$|[?#])/i.test(u) ||
    /\.mpd(?:$|[?#])/i.test(u) ||
    /\.flv(?:$|[?#])/i.test(u) ||
    /\.mp4(?:$|[?#])/i.test(u) ||
    /\.ts(?:$|[?#])/i.test(u) ||
    /\/(m3u8|flv|vod|live)\//i.test(u)
  );
}

/**
 * 通用的带缓存搜索函数
 */
async function searchWithCache(
  apiSite: ApiSite,
  query: string,
  page: number,
  url: string,
  timeoutMs = 8000,
  signal?: AbortSignal,
): Promise<{ results: SearchResult[]; pageCount?: number }> {
  if (signal?.aborted) return { results: [] };
  // 1. Check Cache
  const youzhi = hasYouzhiShortDramaCategories(apiSite.api);
  const categorySchema = youzhi ? 'youzhi-v1' : undefined;
  const cached = await getCachedSearchPage(
    apiSite.key,
    query,
    page,
    categorySchema,
  );
  if (signal?.aborted) return { results: [] };
  if (cached) {
    if (cached.status === 'ok') {
      return { results: cached.data, pageCount: cached.pageCount };
    } else {
      return { results: [] };
    }
  }

  // 2. Setup Controllers
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  // [FIX] Clean event listener handling
  const onAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      controller.abort();
    } else {
      signal.addEventListener('abort', onAbort, { once: true });
    }
  }

  try {
    const response = await fetch(url, {
      headers: API_CONFIG.search.headers,
      signal: controller.signal,
    });

    if (!response.ok) {
      if (response.status === 403) {
        await setCachedSearchPage(
          apiSite.key,
          query,
          page,
          'forbidden',
          [],
          undefined,
          categorySchema,
        );
      }
      return { results: [] };
    }

    const data = await response.json();
    if (
      !data ||
      !data.list ||
      !Array.isArray(data.list) ||
      data.list.length === 0
    ) {
      return { results: [] };
    }

    // Process Data
    const allResults = data.list.map((item: ApiSearchItem) => {
      let episodes: string[] = [];
      let titles: string[] = [];

      if (item.vod_play_url) {
        const vod_play_url_array = item.vod_play_url.split('$$$');
        vod_play_url_array.forEach((url: string) => {
          const matchEpisodes: string[] = [];
          const matchTitles: string[] = [];
          const title_url_array = url.split('#');
          title_url_array.forEach((title_url: string) => {
            const episode_title_url = title_url.split('$');
            if (
              episode_title_url.length === 2 &&
              isPlayableM3u8(episode_title_url[1])
            ) {
              matchTitles.push(episode_title_url[0]);
              matchEpisodes.push(episode_title_url[1]);
            }
          });
          if (matchEpisodes.length > episodes.length) {
            episodes = matchEpisodes;
            titles = matchTitles;
          }
        });
      }

      return {
        id: item.vod_id.toString(),
        title: item.vod_name.trim().replace(/\s+/g, ' '),
        poster: item.vod_pic,
        episodes,
        episodes_titles: titles,
        source: apiSite.key,
        source_name: apiSite.name,
        class: item.vod_class,
        year: item.vod_year
          ? item.vod_year.match(/\d{4}/)?.[0] || ''
          : 'unknown',
        desc: cleanHtmlTags(item.vod_content || ''),
        type_name: item.type_name,
        ...(youzhi && isYouzhiShortDramaCategory(item.type_id)
          ? { is_short_drama: true }
          : {}),
        douban_id: item.vod_douban_id,
      };
    });

    const results = allResults.filter(
      (result: SearchResult) => result.episodes.length > 0,
    );

    const pageCount = page === 1 ? data.pagecount || 1 : undefined;
    await setCachedSearchPage(
      apiSite.key,
      query,
      page,
      'ok',
      results,
      pageCount,
      categorySchema,
    );
    return { results, pageCount };
  } catch (error: any) {
    clearTimeout(timeoutId);

    // [FIX] Critical: Distinguish User Abort vs. System Timeout
    const isUserAbort = signal?.aborted;
    const isSystemError =
      error?.name === 'AbortError' ||
      error?.code === 20 ||
      error?.message?.includes('aborted');

    // Only cache 'timeout' if it was the SYSTEM timeout (8s), NOT user cancellation
    if (isSystemError && !isUserAbort) {
      await setCachedSearchPage(
        apiSite.key,
        query,
        page,
        'timeout',
        [],
        undefined,
        categorySchema,
      );
    }

    return { results: [] };
  } finally {
    clearTimeout(timeoutId);
    // [FIX] Remove listener to prevent memory leaks
    if (signal) {
      signal.removeEventListener('abort', onAbort);
    }
  }
}

export interface SearchOptions {
  signal?: AbortSignal;
  onHongguoPageMeta?: (meta: { hasMore: boolean; nextCursor?: string }) => void;
}

export async function searchFromApi(
  apiSite: ApiSite,
  query: string,
  options?: SearchOptions,
): Promise<SearchResult[]> {
  if (apiSite.key === EIGHTMOVIE_SOURCE_KEY && apiSite.api === EIGHTMOVIE_API) {
    const { searchEightMovie } = await import('./eightmovie');
    return searchEightMovie(query, options);
  }
  if (
    apiSite.key === HONGGUO_SOURCE_KEY &&
    apiSite.api === HONGGUO_API &&
    hongguoEnabled()
  ) {
    const { searchHongguo } = await import('./hongguo');
    return options?.onHongguoPageMeta
      ? searchHongguo(query, {
          signal: options.signal,
          onPageMeta: options.onHongguoPageMeta,
        })
      : searchHongguo(query, options);
  }
  try {
    const apiBaseUrl = apiSite.api;
    const apiUrl =
      apiBaseUrl + API_CONFIG.search.path + encodeURIComponent(query);

    const firstPageResult = await searchWithCache(
      apiSite,
      query,
      1,
      apiUrl,
      8000,
      options?.signal,
    );
    // Aggregation must not mutate the first-page array held by the cache.
    const results = [...firstPageResult.results];
    const pageCountFromFirst = firstPageResult.pageCount;

    const config = await getConfig();
    const MAX_SEARCH_PAGES: number = config.SiteConfig.SearchDownstreamMaxPage;

    const pageCount = pageCountFromFirst || 1;
    const pagesToFetch = Math.min(pageCount - 1, MAX_SEARCH_PAGES - 1);

    if (pagesToFetch > 0) {
      const additionalPagePromises = [];

      for (let page = 2; page <= pagesToFetch + 1; page++) {
        const pageUrl =
          apiBaseUrl +
          API_CONFIG.search.pagePath
            .replace('{query}', encodeURIComponent(query))
            .replace('{page}', page.toString());

        const pagePromise = (async () => {
          const pageResult = await searchWithCache(
            apiSite,
            query,
            page,
            pageUrl,
            8000,
            options?.signal,
          );
          return pageResult.results;
        })();

        additionalPagePromises.push(pagePromise);
      }

      const additionalResults = await Promise.all(additionalPagePromises);

      additionalResults.forEach((pageResults) => {
        if (pageResults.length > 0) {
          results.push(...pageResults);
        }
      });
    }

    return results;
  } catch (error) {
    return [];
  }
}

// 匹配 m3u8 链接的正则
const M3U8_PATTERN = /(https?:\/\/[^"'\s]+?\.m3u8)/g;

import { getCachedDetail, setCachedDetail } from '@/lib/search-cache';

export async function getDetailFromApi(
  apiSite: ApiSite,
  id: string,
): Promise<SearchResult> {
  if (apiSite.key === EIGHTMOVIE_SOURCE_KEY && apiSite.api === EIGHTMOVIE_API) {
    const { getEightMovieDetail } = await import('./eightmovie');
    return getEightMovieDetail(id);
  }
  if (
    apiSite.key === HONGGUO_SOURCE_KEY &&
    apiSite.api === HONGGUO_API &&
    hongguoEnabled()
  ) {
    const { getHongguoDetail } = await import('./hongguo');
    return getHongguoDetail(id);
  }
  const buildDetailCandidateUrls = (
    apiBase: string,
    vodId: string,
  ): string[] => {
    const trimmed = apiBase.replace(/[?&]+$/, '');
    if (trimmed.includes('?')) {
      return [`${trimmed}&ac=videolist&ids=${encodeURIComponent(vodId)}`];
    }
    const encoded = encodeURIComponent(vodId);
    return [
      `${trimmed}?ac=videolist&ids=${encoded}`,
      `${trimmed}?ac=detail&ids=${encoded}`,
      `${trimmed}?ac=detail&vod_id=${encoded}`,
    ];
  };

  const fetchWithTimeout = async (url: string) => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch(url, {
        headers: API_CONFIG.detail.headers,
        signal: controller.signal,
      });
      if (!res.ok) {
        await res.body?.cancel();
        return { ok: false, status: res.status, data: null };
      }
      // Keep the deadline active until the body has been consumed.
      const data = await res.json();
      return { ok: true, status: res.status, data };
    } finally {
      clearTimeout(timeoutId);
    }
  };

  // Check Cache First
  const cached = await getCachedDetail(apiSite.key, id);
  if (
    cached &&
    cached.status === 'ok' &&
    cached.data.length > 0 &&
    (!hasYouzhiShortDramaCategories(apiSite.api) ||
      apiSite.detail ||
      cached.data[0].is_short_drama !== undefined)
  ) {
    return cached.data[0];
  }

  if (apiSite.detail) {
    // Note: handleSpecialSourceDetail could be cached inside itself, but we cache the result here too
    const res = await handleSpecialSourceDetail(id, apiSite);
    await setCachedDetail(apiSite.key, id, 'ok', [res]);
    return res;
  }

  const detailCandidates = buildDetailCandidateUrls(apiSite.api, id);

  // Route through Go proxy when available; fall back to direct fetch
  const goProxyUrl = process.env.GO_PROXY_URL;
  const proxyUrlFor = (upstream: string) =>
    goProxyUrl
      ? `${goProxyUrl}/api/detail-proxy?upstream=${encodeURIComponent(upstream)}`
      : '';

  let response: Awaited<ReturnType<typeof fetchWithTimeout>> | null = null;

  for (const candidate of detailCandidates) {
    const proxyUrl = proxyUrlFor(candidate);
    response = null;

    if (proxyUrl) {
      try {
        response = await fetchWithTimeout(proxyUrl);
      } catch (err) {
        console.warn(
          '[Detail] Proxy fetch failed, falling back to direct:',
          (err as Error)?.message,
        );
        response = null;
      }
    }

    if (!response || !response.ok) {
      try {
        response = await fetchWithTimeout(candidate);
      } catch {
        response = null;
      }
    }

    if (!response || !response.ok) {
      continue;
    }

    const data = response.data;
    if (
      !data ||
      !data.list ||
      !Array.isArray(data.list) ||
      data.list.length === 0
    ) {
      continue;
    }

    const videoDetail = data.list[0];
    let episodes: string[] = [];
    let titles: string[] = [];

    if (videoDetail.vod_play_url) {
      const vod_play_url_array = videoDetail.vod_play_url.split('$$$');
      vod_play_url_array.forEach((url: string) => {
        const matchEpisodes: string[] = [];
        const matchTitles: string[] = [];
        const title_url_array = url.split('#');
        title_url_array.forEach((title_url: string) => {
          const episode_title_url = title_url.split('$');
          if (
            episode_title_url.length === 2 &&
            isPlayableM3u8(episode_title_url[1])
          ) {
            matchTitles.push(episode_title_url[0]);
            matchEpisodes.push(episode_title_url[1]);
          }
        });
        if (matchEpisodes.length > episodes.length) {
          episodes = matchEpisodes;
          titles = matchTitles;
        }
      });
    }

    if (episodes.length === 0 && videoDetail.vod_content) {
      const matches = videoDetail.vod_content.match(M3U8_PATTERN) || [];
      episodes = matches.map((link: string) => link.replace(/^\$/, ''));
    }

    const result = {
      id: id.toString(),
      title: videoDetail.vod_name,
      poster: videoDetail.vod_pic,
      episodes,
      episodes_titles: titles,
      source: apiSite.key,
      source_name: apiSite.name,
      class: videoDetail.vod_class,
      year: videoDetail.vod_year
        ? videoDetail.vod_year.match(/\d{4}/)?.[0] || ''
        : 'unknown',
      desc: cleanHtmlTags(videoDetail.vod_content),
      type_name: videoDetail.type_name,
      ...(hasYouzhiShortDramaCategories(apiSite.api)
        ? {
            is_short_drama: isYouzhiShortDramaCategory(videoDetail.type_id),
          }
        : {}),
      douban_id: videoDetail.vod_douban_id,
    };

    await setCachedDetail(apiSite.key, id, 'ok', [result]);
    return result;
  }

  if (response && !response.ok) {
    throw new Error(`详情请求失败: ${response.status}`);
  }
  throw new Error('获取到的详情内容无效');
}

async function handleSpecialSourceDetail(
  id: string,
  apiSite: ApiSite,
): Promise<SearchResult> {
  const detailUrl = `${apiSite.detail}/index.php/vod/detail/id/${id}.html`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);

  let html: string;
  try {
    const response = await fetch(detailUrl, {
      headers: API_CONFIG.detail.headers,
      signal: controller.signal,
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`详情页请求失败: ${response.status}`);
    }
    html = await response.text();
  } finally {
    clearTimeout(timeoutId);
  }
  let matches: string[] = [];

  if (apiSite.key === 'ffzy') {
    const ffzyPattern =
      /\$(https?:\/\/[^"'\s]+?\/\d{8}\/\d+_[a-f0-9]+\/index\.m3u8)/g;
    matches = html.match(ffzyPattern) || [];
  }

  if (matches.length === 0) {
    const generalPattern = /\$(https?:\/\/[^"'\s]+?\.m3u8)/g;
    matches = html.match(generalPattern) || [];
  }

  matches = Array.from(new Set(matches)).map((link: string) => {
    link = link.substring(1);
    const parenIndex = link.indexOf('(');
    return parenIndex > 0 ? link.substring(0, parenIndex) : link;
  });

  const episodes_titles = Array.from({ length: matches.length }, (_, i) =>
    (i + 1).toString(),
  );

  const titleMatch = html.match(/<h1[^>]*>([^<]+)<\/h1>/);
  const titleText = titleMatch ? titleMatch[1].trim() : '';

  const descMatch = html.match(
    /<div[^>]*class=["']sketch["'][^>]*>([\s\S]*?)<\/div>/,
  );
  const descText = descMatch ? cleanHtmlTags(descMatch[1]) : '';

  const coverMatch = html.match(/(https?:\/\/[^"'\s]+?\.jpg)/g);
  const coverUrl = coverMatch ? coverMatch[0].trim() : '';

  const yearMatch = html.match(/>(\d{4})</);
  const yearText = yearMatch ? yearMatch[1] : 'unknown';

  return {
    id,
    title: titleText,
    poster: coverUrl,
    episodes: matches,
    episodes_titles,
    source: apiSite.key,
    source_name: apiSite.name,
    class: '',
    year: yearText,
    desc: descText,
    type_name: '',
    douban_id: 0,
  };
}
