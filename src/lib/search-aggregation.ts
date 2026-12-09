import type { SearchResult } from './types';

export interface AggregatedGroupStats {
  episodes: number;
  source_names: string[];
  douban_id?: number;
  year: string;
  type: 'movie' | 'tv';
  source?: string;
  id?: string;
}

export function getDisplayEpisodeCount(item: SearchResult): number {
  const episodeLen = Array.isArray(item.episodes) ? item.episodes.length : 0;
  const reportedCount =
    typeof item.episode_count === 'number' &&
    Number.isSafeInteger(item.episode_count) &&
    item.episode_count > 0
      ? item.episode_count
      : 0;
  return Math.max(episodeLen, reportedCount);
}

export function isSeriesSearchResult(item: SearchResult): boolean {
  return (
    getDisplayEpisodeCount(item) > 1 ||
    item.source === 'hongguo' ||
    item.source === 'eightmovie' ||
    item.is_short_drama === true
  );
}

function normalizeSearchYear(year?: string): string {
  const trimmed = (year || '').trim();
  return trimmed && trimmed !== 'unknown' ? trimmed : '';
}

export function aggregateSearchResults(
  items: SearchResult[],
): [string, SearchResult[]][] {
  const knownYearsByBaseKey = new Map<string, Set<string>>();

  for (const item of items) {
    const title = (item.title || '').trim().toLowerCase();
    const type = isSeriesSearchResult(item) ? 'tv' : 'movie';
    const year = normalizeSearchYear(item.year);
    if (!year) continue;
    const baseKey = `${title}\0${type}`;
    const set = knownYearsByBaseKey.get(baseKey) ?? new Set<string>();
    set.add(year);
    knownYearsByBaseKey.set(baseKey, set);
  }

  const map = new Map<string, SearchResult[]>();
  const keyOrder: string[] = [];

  for (const item of items) {
    const title = (item.title || '').trim().toLowerCase();
    const type = isSeriesSearchResult(item) ? 'tv' : 'movie';
    const baseKey = `${title}\0${type}`;
    const explicitYear = normalizeSearchYear(item.year);
    const knownYears = knownYearsByBaseKey.get(baseKey);
    const effectiveYear =
      explicitYear || (knownYears?.size === 1 ? [...knownYears][0] : 'unknown');

    const key = `${title}-${effectiveYear}-${type}`;
    const arr = map.get(key);
    if (arr) {
      arr.push(item);
    } else {
      keyOrder.push(key);
      map.set(key, [item]);
    }
  }

  return keyOrder.map((key) => [key, map.get(key)!]);
}

export function computeAggregatedGroupStats(
  group: SearchResult[],
): AggregatedGroupStats {
  const multiCountFreq = new Map<number, number>();
  let maxCount = 0;

  for (const g of group) {
    const count = getDisplayEpisodeCount(g);
    if (count > maxCount) maxCount = count;
    if (count > 1) {
      multiCountFreq.set(count, (multiCountFreq.get(count) || 0) + 1);
    }
  }

  let episodes = maxCount;
  if (multiCountFreq.size > 0) {
    let bestFreq = 0;
    let bestCount = 0;
    multiCountFreq.forEach((freq, count) => {
      if (freq > bestFreq || (freq === bestFreq && count > bestCount)) {
        bestFreq = freq;
        bestCount = count;
      }
    });
    episodes = bestCount;
  }

  const source_names = Array.from(
    new Set(group.map((g) => g.source_name).filter(Boolean)),
  );

  const doubanCountMap = new Map<number, number>();
  for (const g of group) {
    if (g.douban_id && g.douban_id > 0) {
      doubanCountMap.set(
        g.douban_id,
        (doubanCountMap.get(g.douban_id) || 0) + 1,
      );
    }
  }
  let maxDoubanFreq = 0;
  let douban_id: number | undefined;
  doubanCountMap.forEach((freq, id) => {
    if (freq > maxDoubanFreq) {
      maxDoubanFreq = freq;
      douban_id = id;
    }
  });

  const knownYear = group.map((g) => normalizeSearchYear(g.year)).find(Boolean);
  const year = knownYear || 'unknown';
  const type: 'movie' | 'tv' =
    group.some(isSeriesSearchResult) || episodes > 1 ? 'tv' : 'movie';

  const singleHongguo =
    group.length === 1 && group[0].source === 'hongguo' && group[0].id
      ? { source: group[0].source, id: group[0].id }
      : {};

  return {
    episodes,
    source_names,
    douban_id,
    year,
    type,
    ...singleHongguo,
  };
}
