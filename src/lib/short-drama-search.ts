import { EIGHTMOVIE_API, EIGHTMOVIE_SOURCE_KEY } from './eightmovie-source';
import { HONGGUO_API, HONGGUO_SOURCE_KEY } from './hongguo-source';
import type { SearchResult } from './types';

export const SHORT_DRAMA_SEARCH_SCOPE = 'short-drama';

export function hasYouzhiShortDramaCategories(api: string): boolean {
  return api === 'https://api.yzzy-api.com/inc/apijson.php';
}

// 优质's short-drama subcategories include generic titles like 劇情, and
// its search rows can omit type_name entirely. IDs only apply to this API.
export function isYouzhiShortDramaCategory(id: unknown): boolean {
  if (typeof id !== 'string' && typeof id !== 'number') return false;
  if (!/^\d{2,3}$/.test(String(id))) return false;
  const n = Number(id);
  return n === 83 || (n >= 95 && n <= 118);
}

export function isShortDramaSearchResult(
  site: { key: string; api: string },
  item: SearchResult,
): boolean {
  if (
    (site.key === HONGGUO_SOURCE_KEY && site.api === HONGGUO_API) ||
    (site.key === EIGHTMOVIE_SOURCE_KEY && site.api === EIGHTMOVIE_API)
  )
    return true;
  return (
    item.is_short_drama === true ||
    /短[剧劇]|微[剧劇]|漫[剧劇]/u.test(
      `${item.type_name || ''} ${item.class || ''}`,
    )
  );
}
