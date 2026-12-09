/* eslint-disable @typescript-eslint/no-explicit-any */

import { NextRequest, NextResponse } from 'next/server';

import { AdminConfig } from '@/lib/admin.types';
import { getAuthInfoFromCookie } from '@/lib/auth/server';
import { isOwnerUsername } from '@/lib/auth/shared';
import { getAvailableApiSites, getConfig } from '@/lib/config';
import { searchFromApi } from '@/lib/downstream';
import { browseHongguo } from '@/lib/hongguo';
import {
  HONGGUO_API,
  HONGGUO_SOURCE_KEY,
  hongguoEnabled,
} from '@/lib/hongguo-source';
import {
  converter as OPENCC_CONVERTER,
  isBlocked,
  shouldFilterItem,
} from '@/lib/yellow-filter';

export const runtime = 'nodejs';

interface SuggestionEntry {
  text: string;
  type: 'exact' | 'related' | 'suggestion';
  score: number;
}

const SUGGESTION_TIMEOUT_MS = 2500;
const TYPE_PRIORITY: Record<SuggestionEntry['type'], number> = {
  exact: 3,
  related: 2,
  suggestion: 1,
};

function createBoundedSignal(
  timeoutMs: number,
  parentSignal?: AbortSignal,
): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  return parentSignal
    ? AbortSignal.any([timeoutSignal, parentSignal])
    : timeoutSignal;
}

function normalizeSuggestionKey(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\s\-:：·•・、,.!?'"“”‘’()（）【】{}<>《》]/g, '');
}

export async function GET(request: NextRequest) {
  try {
    const authInfo = await getAuthInfoFromCookie(request);
    if (!authInfo || !authInfo.username) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const config = await getConfig();
    const { searchParams } = new URL(request.url);
    const rawQuery = searchParams.get('q')?.trim();

    if (!rawQuery) {
      return NextResponse.json(
        { suggestions: [] },
        { headers: { 'Cache-Control': 'private, max-age=60' } },
      );
    }

    // Convert Traditional to Simplified Chinese for best search results
    const query = OPENCC_CONVERTER(rawQuery);

    let applyFilter = !config.SiteConfig?.DisableYellowFilter;
    const isOwner = isOwnerUsername(authInfo.username);

    if (applyFilter) {
      if (isOwner) {
        applyFilter = false;
      } else {
        const users = config.UserConfig?.Users ?? [];
        const user = users.find((u) => u.username === authInfo.username);
        if (user?.disableYellowFilter) applyFilter = false;
      }
    }

    if (applyFilter && isBlocked(query)) {
      return NextResponse.json(
        { suggestions: [] },
        { headers: { 'Cache-Control': 'private, max-age=60' } },
      );
    }

    const suggestions = await generateSuggestions(
      config,
      query,
      authInfo.username,
      applyFilter,
      request.signal,
    );

    return NextResponse.json(
      { suggestions },
      {
        headers: {
          'Cache-Control': 'private, max-age=60',
        },
      },
    );
  } catch (error) {
    console.error('获取搜索建议失败', error);
    return NextResponse.json({ error: '获取搜索建议失败' }, { status: 500 });
  }
}

async function fetchBilibiliSuggestions(
  query: string,
  applyFilter: boolean,
  parentSignal?: AbortSignal,
): Promise<SuggestionEntry[]> {
  try {
    const response = await fetch(
      `https://s.search.bilibili.com/main/suggest?term=${encodeURIComponent(query)}`,
      {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        },
        signal: createBoundedSignal(SUGGESTION_TIMEOUT_MS, parentSignal),
        next: { revalidate: 60 },
      },
    );
    if (!response.ok) return [];
    const data = await response.json();
    if (data.code !== 0 || !data.result || !Array.isArray(data.result.tag)) {
      return [];
    }

    return data.result.tag
      .map((item: any, index: number): SuggestionEntry | null => {
        const text = typeof item?.value === 'string' ? item.value.trim() : '';
        if (!text || (applyFilter && isBlocked(text))) return null;
        return {
          text,
          type: index === 0 ? 'exact' : 'suggestion',
          score: 10 - index * 0.4,
        };
      })
      .filter((entry: SuggestionEntry | null): entry is SuggestionEntry =>
        Boolean(entry),
      );
  } catch (error) {
    if ((error as Error)?.name !== 'AbortError') {
      console.error('Bilibili suggest API error:', error);
    }
    return [];
  }
}

async function fetchHongguoSuggestions(
  query: string,
  applyFilter: boolean,
  parentSignal?: AbortSignal,
): Promise<SuggestionEntry[]> {
  try {
    const page = await browseHongguo({
      query,
      signal: createBoundedSignal(SUGGESTION_TIMEOUT_MS, parentSignal),
    });
    const queryLower = query.toLowerCase();

    return page.results
      .filter((item) => !applyFilter || !shouldFilterItem(item))
      .map((item, idx): SuggestionEntry | null => {
        const title = item.title?.trim();
        if (!title) return null;
        const titleLower = title.toLowerCase();
        let type: SuggestionEntry['type'] = 'suggestion';
        let score = 8.4 - idx * 0.2;
        if (titleLower === queryLower) {
          type = 'exact';
          score = 12;
        } else if (titleLower.startsWith(queryLower)) {
          type = 'related';
          score = 10.6 - idx * 0.1;
        } else if (titleLower.includes(queryLower)) {
          type = 'related';
          score = 9.5 - idx * 0.1;
        }
        return { text: title, type, score };
      })
      .filter((entry): entry is SuggestionEntry => Boolean(entry));
  } catch {
    return [];
  }
}

async function generateSuggestions(
  config: AdminConfig,
  query: string,
  username: string,
  applyFilter: boolean,
  signal?: AbortSignal,
): Promise<SuggestionEntry[]> {
  const apiSites = await getAvailableApiSites(username);
  const canSuggestHongguo =
    hongguoEnabled() &&
    apiSites.some(
      (site) => site.key === HONGGUO_SOURCE_KEY && site.api === HONGGUO_API,
    );

  const [bilibiliSettled, hongguoSettled] = await Promise.allSettled([
    fetchBilibiliSuggestions(query, applyFilter, signal),
    canSuggestHongguo
      ? fetchHongguoSuggestions(query, applyFilter, signal)
      : Promise.resolve([] as SuggestionEntry[]),
  ]);

  const bilibiliItems =
    bilibiliSettled.status === 'fulfilled' ? bilibiliSettled.value : [];
  const hongguoItems =
    hongguoSettled.status === 'fulfilled' ? hongguoSettled.value : [];

  const mergedPool = [
    ...hongguoItems.slice(0, 5),
    ...bilibiliItems.slice(0, 6),
  ];
  if (mergedPool.length > 0) {
    const deduped = new Map<string, SuggestionEntry>();
    for (const entry of mergedPool) {
      const key =
        normalizeSuggestionKey(entry.text) || entry.text.toLowerCase();
      const existing = deduped.get(key);
      if (!existing || entry.score > existing.score) {
        deduped.set(key, entry);
      }
    }
    return [...deduped.values()]
      .sort((a, b) => {
        if (a.score !== b.score) return b.score - a.score;
        return TYPE_PRIORITY[b.type] - TYPE_PRIORITY[a.type];
      })
      .slice(0, 10);
  }

  // Fallback to first permitted site if both upstream suggesters returned nothing
  const queryLower = query.toLowerCase();
  let realKeywords: string[] = [];

  if (apiSites.length > 0) {
    const firstSite = apiSites[0];
    const results = await searchFromApi(firstSite, query, {
      signal: createBoundedSignal(SUGGESTION_TIMEOUT_MS, signal),
    });

    realKeywords = Array.from(
      new Set(
        results
          .filter((r: any) => !applyFilter || !shouldFilterItem(r))
          .map((r: any) => r.title)
          .filter(Boolean)
          .flatMap((title: string) => title.split(/[ -:：·、-]/))
          .filter(
            (w: string) => w.length > 1 && w.toLowerCase().includes(queryLower),
          ),
      ),
    ).slice(0, 8);
  }

  return realKeywords
    .map((word): SuggestionEntry => {
      const wordLower = word.toLowerCase();
      const queryWords = queryLower.split(/[ -:：·、-]/);

      let score = 1.0;
      if (wordLower === queryLower) {
        score = 2.0;
      } else if (
        wordLower.startsWith(queryLower) ||
        wordLower.endsWith(queryLower)
      ) {
        score = 1.8;
      } else if (queryWords.some((qw) => wordLower.includes(qw))) {
        score = 1.5;
      }

      const type: SuggestionEntry['type'] =
        score >= 2.0 ? 'exact' : score >= 1.5 ? 'related' : 'suggestion';

      return { text: word, type, score };
    })
    .sort((a, b) => {
      if (a.score !== b.score) return b.score - a.score;
      return TYPE_PRIORITY[b.type] - TYPE_PRIORITY[a.type];
    });
}
