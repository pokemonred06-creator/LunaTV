import { SearchResult } from '@/lib/types';

/** Official search entries are previews, not authoritative episode lists. */
export async function hydratePlayerSource(
  candidate: SearchResult,
  signal?: AbortSignal,
): Promise<SearchResult> {
  if (candidate.source !== 'hongguo') return candidate;
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) controller.abort();
  else signal?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(abort, 20_000);
  try {
    if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
    const params = new URLSearchParams({ source: candidate.source, id: candidate.id });
    const response = await fetch(`/api/detail?${params}`, {
      signal: controller.signal,
      cache: 'no-store',
    });
    if (!response.ok) throw new Error('無法取得官方完整集數，請重試。');
    const detail: SearchResult = await response.json();
    if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
    if (
      detail.source !== candidate.source || detail.id !== candidate.id ||
      !Array.isArray(detail.episodes) || !detail.episodes.length ||
      detail.episodes.some((episode) => typeof episode !== 'string' || !episode)
    ) throw new Error('官方集數資料不完整，請重試。');
    return detail;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

/** Keep fetched details when a later background search returns preview entries. */
export function mergePlayerSourceDetails(
  results: SearchResult[],
  details: Iterable<SearchResult>,
): SearchResult[] {
  const known = new Map(Array.from(details, (item) => [`${item.source}:${item.id}`, item]));
  const merged = results.map((item) => {
    const key = `${item.source}:${item.id}`;
    const detail = known.get(key);
    known.delete(key);
    return detail || item;
  });
  return [...merged, ...known.values()];
}
