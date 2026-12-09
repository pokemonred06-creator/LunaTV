/* eslint-disable @typescript-eslint/no-explicit-any */

import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth/server';
import { isOwnerUsername } from '@/lib/auth/shared';
import { getAvailableApiSites, getConfig } from '@/lib/config';
import { searchFromApi } from '@/lib/downstream';
import { browseHongguo, HongguoError } from '@/lib/hongguo';
import {
  HONGGUO_API,
  HONGGUO_SOURCE_KEY,
  hongguoEnabled,
} from '@/lib/hongguo-source';
import {
  isShortDramaSearchResult,
  SHORT_DRAMA_SEARCH_SCOPE,
} from '@/lib/short-drama-search';
import {
  converter as OPENCC_CONVERTER,
  isBlocked,
  shouldFilterItem,
} from '@/lib/yellow-filter';

export const runtime = 'nodejs';

// --- HELPERS & CONSTANTS ---

const NO_CACHE_HEADERS = {
  'Cache-Control': 'private, no-cache, no-store, must-revalidate',
  Pragma: 'no-cache',
  Expires: '0',
};

// --- HANDLER ---

export async function GET(request: NextRequest) {
  // 1. AUTHENTICATION
  const authInfo = await getAuthInfoFromCookie(request);
  if (!authInfo || !authInfo.username) {
    return NextResponse.json(
      { error: 'Unauthorized' },
      { status: 401, headers: NO_CACHE_HEADERS },
    );
  }

  // 2. INPUT VALIDATION
  const { searchParams } = new URL(request.url);
  const rawQuery = searchParams.get('q');
  const shortDramaOnly = searchParams.get('scope') === SHORT_DRAMA_SEARCH_SCOPE;
  const cursor = searchParams.get('cursor')?.trim() || undefined;

  // Trim first to prevent whitespace padding attacks
  const query = typeof rawQuery === 'string' ? rawQuery.trim() : '';

  // Early return for empty queries or abusive lengths
  if (!query || query.length > 200) {
    return NextResponse.json({ results: [] }, { headers: NO_CACHE_HEADERS });
  }

  // 3. CONFIGURATION LOADING
  const config = await getConfig();

  // 4. DETERMINE FILTER RULES
  // Default to enabled unless explicitly disabled in config
  let applyFilter = !config.SiteConfig?.DisableYellowFilter;

  const isOwner = isOwnerUsername(authInfo.username);

  if (applyFilter) {
    if (isOwner) {
      applyFilter = false;
    } else {
      // Safe access to UserConfig
      const users = config.UserConfig?.Users ?? [];
      const user = users.find((u) => u.username === authInfo.username);
      if (user?.disableYellowFilter) {
        applyFilter = false;
      }
    }
  }

  // 5. PRE-FLIGHT FILTER (Security check on Query)
  const convertedQuery = OPENCC_CONVERTER(query);

  if (applyFilter) {
    const isRestricted = isBlocked(convertedQuery);

    if (isRestricted) {
      if (process.env.NODE_ENV !== 'production') {
        console.log('[Filter] Blocked restricted query.');
      }
      return NextResponse.json(
        { results: [], blocked: true },
        { headers: NO_CACHE_HEADERS },
      );
    }
  }

  // 6. FETCH & CAP DOWNSTREAM SITES
  const rawApiSites = await getAvailableApiSites(authInfo.username);
  // Bound fan-out without silently omitting the configured short-drama providers.
  const apiSites = rawApiSites.slice(0, 50);

  if (shortDramaOnly && cursor) {
    const canSearchHongguo =
      hongguoEnabled() &&
      apiSites.some(
        (site) => site.key === HONGGUO_SOURCE_KEY && site.api === HONGGUO_API,
      );
    if (!canSearchHongguo) {
      return NextResponse.json(
        { results: [], hasMore: false },
        { headers: NO_CACHE_HEADERS },
      );
    }
    try {
      const page = await browseHongguo({
        query: convertedQuery,
        cursor,
        signal: request.signal,
      });
      const results = applyFilter
        ? page.results.filter((item) => !shouldFilterItem(item))
        : page.results;
      return NextResponse.json(
        {
          results,
          hasMore: page.hasMore,
          ...(page.nextCursor ? { nextCursor: page.nextCursor } : {}),
        },
        { headers: NO_CACHE_HEADERS },
      );
    } catch (error) {
      if (error instanceof HongguoError) {
        return NextResponse.json(
          { error: error.message },
          { status: error.status, headers: NO_CACHE_HEADERS },
        );
      }
      return NextResponse.json(
        { error: 'Search failed' },
        { status: 502, headers: NO_CACHE_HEADERS },
      );
    }
  }

  let hongguoPageMeta: { hasMore: boolean; nextCursor?: string } | undefined;

  // 7. CONCURRENT SEARCH EXECUTION
  const searchPromises = apiSites.map(async (site) => {
    const controller = new AbortController();
    const onAbort = () => controller.abort();
    request.signal.addEventListener('abort', onAbort, { once: true });
    if (request.signal.aborted) controller.abort();
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      const isHongguoPagedQuery =
        shortDramaOnly &&
        site.key === HONGGUO_SOURCE_KEY &&
        site.api === HONGGUO_API;
      const results = await Promise.race([
        searchFromApi(site, convertedQuery, {
          signal: controller.signal,
          ...(isHongguoPagedQuery
            ? {
                onHongguoPageMeta: (meta) => {
                  hongguoPageMeta = meta;
                },
              }
            : {}),
        }),
        new Promise<never>((_, reject) => {
          timeout = setTimeout(() => {
            controller.abort();
            reject(new Error(`${site.name} timeout`));
          }, 20000);
        }),
      ]);
      return shortDramaOnly
        ? results.filter((item) => isShortDramaSearchResult(site, item))
        : results;
    } catch (err) {
      console.warn(`Search failed for ${site.name}:`, err);
      return [];
    } finally {
      clearTimeout(timeout);
      request.signal.removeEventListener('abort', onAbort);
    }
  });

  try {
    const results = await Promise.allSettled(searchPromises);
    const successResults = results
      .filter((result) => result.status === 'fulfilled')
      .map((result) => (result as PromiseFulfilledResult<any>).value);

    let flattenedResults = successResults.flat();

    // 8. POST-FLIGHT FILTER (Cleanup on Results)
    if (applyFilter) {
      flattenedResults = flattenedResults.filter(
        (item: any) => !shouldFilterItem(item),
      );
    }

    return NextResponse.json(
      {
        results: flattenedResults,
        ...(hongguoPageMeta
          ? {
              hasMore: hongguoPageMeta.hasMore,
              ...(hongguoPageMeta.nextCursor
                ? { nextCursor: hongguoPageMeta.nextCursor }
                : {}),
            }
          : {}),
      },
      { headers: NO_CACHE_HEADERS },
    );
  } catch (error) {
    console.error('Search Aggregation Error:', error);
    return NextResponse.json(
      { error: 'Search failed' },
      { status: 500, headers: NO_CACHE_HEADERS },
    );
  }
}
