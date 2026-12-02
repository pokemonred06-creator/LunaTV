import { createHash } from 'node:crypto';
import 'server-only';

import { getHongguoDetail, HongguoError, validHongguoId } from '@/lib/hongguo';
import rawCatalog from '@/lib/tinghuadao-catalog.json';
import type { SearchResult } from '@/lib/types';
import { converter } from '@/lib/yellow-filter';

export const TINGHUADAO_COLLECTION = 'tinghuadao';
const PAGE_SIZE = 8;
const CONCURRENCY = 3;
const PAGE_TIMEOUT_MS = 25_000;
const CACHE_TTL_MS = 10 * 60_000;
const MAX_ENTRIES = 128;

interface CatalogEntry {
  id: string;
  title: string;
  creditUrls: string[];
  verifiedAt: string;
}
interface Catalog {
  version: 1;
  collection: typeof TINGHUADAO_COLLECTION;
  label: string;
  updatedAt: string;
  complete: false;
  entries: CatalogEntry[];
}
interface CollectionCursor {
  v: 1;
  c: typeof TINGHUADAO_COLLECTION;
  r: string;
  q: string;
  o: number;
}
export interface TinghuadaoPage {
  results: SearchResult[];
  hasMore: boolean;
  nextCursor?: string;
  collection: {
    id: typeof TINGHUADAO_COLLECTION;
    label: string;
    verifiedCount: number;
    updatedAt: string;
    complete: false;
  };
}

// Successful public metadata only. No media bytes, viewer credentials, or shared
// in-flight promises: cancelling one viewer cannot abort another viewer's load.
const metadataCache = new Map<string, { expires: number; value: SearchResult }>();

export function validShortDramaCollection(value: unknown): value is typeof TINGHUADAO_COLLECTION {
  return value === TINGHUADAO_COLLECTION;
}

function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Exact normalized title identity; never fuzzy, prefix, or studio-name matching. */
function normalizedTitle(value: string): string {
  return converter(value.normalize('NFKC')).toLowerCase().replace(/[\s\p{P}\p{Z}]/gu, '');
}

function canonicalQuery(value: string): string {
  return converter(value.normalize('NFKC')).trim().replace(/\s+/gu, ' ').toLowerCase();
}

function validCredit(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 2048) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password &&
      (!url.port || url.port === '443') && !!url.hostname &&
      url.hostname !== 'localhost' && !url.hostname.endsWith('.local') &&
      !/^[\d.]+$/.test(url.hostname) && !url.hostname.includes(':');
  } catch { return false; }
}

function loadCatalog(): { catalog: Catalog; revision: string } {
  const input = rawCatalog as unknown;
  const unavailable = () => new HongguoError('聽花島精選目錄暫時無法使用，請稍後再試。', 503);
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw unavailable();
  const raw = input as Record<string, unknown>;
  if (raw.version !== 1 || raw.collection !== TINGHUADAO_COLLECTION ||
      typeof raw.label !== 'string' || !raw.label.trim() || raw.label.length > 80 ||
      !validDate(raw.updatedAt) || raw.complete !== false ||
      !Array.isArray(raw.entries) || raw.entries.length > MAX_ENTRIES) throw unavailable();
  const seen = new Set<string>();
  const entries: CatalogEntry[] = [];
  for (const value of raw.entries) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw unavailable();
    const row = value as Record<string, unknown>;
    if (!validHongguoId(row.id) || seen.has(row.id) ||
        typeof row.title !== 'string' || !row.title.trim() || row.title.length > 500 ||
        !normalizedTitle(row.title) || !validDate(row.verifiedAt) || row.verifiedAt > raw.updatedAt ||
        !Array.isArray(row.creditUrls) || !row.creditUrls.length || row.creditUrls.length > 8 ||
        !row.creditUrls.every(validCredit)) throw unavailable();
    seen.add(row.id);
    entries.push({ id: row.id, title: row.title.trim(), creditUrls: [...row.creditUrls], verifiedAt: row.verifiedAt });
  }
  const catalog: Catalog = {
    version: 1, collection: TINGHUADAO_COLLECTION, label: raw.label.trim(),
    updatedAt: raw.updatedAt, complete: false, entries,
  };
  const revision = createHash('sha256').update(JSON.stringify(catalog)).digest('hex');
  return { catalog, revision };
}

function parseOffset(cursor: string | undefined, query: string, revision: string, count: number): number {
  if (!cursor) return 0;
  const invalid = () => new HongguoError('聽花島精選分頁已失效，請重新載入。', 400);
  if (typeof cursor !== 'string' || cursor.length > 2048 || !/^[A-Za-z0-9_-]+$/.test(cursor)) throw invalid();
  let value: unknown;
  try { value = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')); } catch { throw invalid(); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid();
  const page = value as Record<string, unknown>;
  if (Object.keys(page).sort().join(',') !== 'c,o,q,r,v' || page.v !== 1 ||
      page.c !== TINGHUADAO_COLLECTION || page.r !== revision || page.q !== query ||
      typeof page.o !== 'number' || !Number.isSafeInteger(page.o) || page.o < 0 || page.o > count) throw invalid();
  return page.o;
}

function cloneDetail(detail: SearchResult): SearchResult {
  return { ...detail, episodes: [...detail.episodes], episodes_titles: [...detail.episodes_titles] };
}

function abortError(): DOMException { return new DOMException('Aborted', 'AbortError'); }

function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(abortError());
  return new Promise<T>((resolve, reject) => {
    const aborted = () => { cleanup(); reject(abortError()); };
    const cleanup = () => signal.removeEventListener('abort', aborted);
    signal.addEventListener('abort', aborted, { once: true });
    promise.then((value) => {
      cleanup();
      if (signal.aborted) reject(abortError()); else resolve(value);
    }, (error) => { cleanup(); reject(error); });
  });
}

async function loadDetail(entry: CatalogEntry, revision: string, signal: AbortSignal): Promise<SearchResult> {
  if (signal.aborted) throw abortError();
  const key = `${revision}:${entry.id}`;
  const cached = metadataCache.get(key);
  if (cached && cached.expires > Date.now()) return cloneDetail(cached.value);
  if (cached) metadataCache.delete(key);
  const detail = await abortable(getHongguoDetail(entry.id, { signal }), signal);
  if (signal.aborted) throw abortError();
  const media = new RegExp(`^/api/hongguo/media/${entry.id}/([0-9]{1,32})\\.mp4$`);
  if (!detail || detail.id !== entry.id || detail.source !== 'hongguo' ||
      typeof detail.title !== 'string' || normalizedTitle(detail.title) !== normalizedTitle(entry.title) ||
      !Array.isArray(detail.episodes) || !detail.episodes.length ||
      !Array.isArray(detail.episodes_titles) ||
      detail.episodes.some((episode) => {
        if (typeof episode !== 'string') return true;
        const match = media.exec(episode);
        return !match || !validHongguoId(match[1]);
      })) throw new HongguoError('聽花島精選作品資料與已核實目錄不符，請重試。', 502);
  const safe = cloneDetail(detail);
  metadataCache.set(key, { expires: Date.now() + CACHE_TTL_MS, value: safe });
  while (metadataCache.size > MAX_ENTRIES) metadataCache.delete(metadataCache.keys().next().value!);
  return cloneDetail(safe);
}

export async function browseTinghuadaoCollection(options: {
  query?: string;
  cursor?: string;
  signal?: AbortSignal;
} = {}): Promise<TinghuadaoPage> {
  if (options.query !== undefined && (typeof options.query !== 'string' || options.query.length > 200))
    throw new HongguoError('無效的聽花島精選搜尋字詞。', 400);
  const query = canonicalQuery(options.query ?? '');
  if (query.length > 200)
    throw new HongguoError('聽花島精選搜尋字詞過長。', 400);
  const { catalog, revision } = loadCatalog();
  const needle = normalizedTitle(query);
  const entries = query ? (needle ? catalog.entries.filter((entry) => normalizedTitle(entry.title).includes(needle)) : []) : catalog.entries;
  const offset = parseOffset(options.cursor, query, revision, entries.length);
  if (!catalog.entries.length) throw new HongguoError('聽花島精選尚未有已核實作品，請稍後再試。', 503);
  if (options.signal?.aborted) throw abortError();
  const selected = entries.slice(offset, offset + PAGE_SIZE);
  const controller = new AbortController();
  const cancel = () => controller.abort();
  options.signal?.addEventListener('abort', cancel, { once: true });
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, PAGE_TIMEOUT_MS);
  try {
    const results: SearchResult[] = new Array(selected.length);
    let nextIndex = 0;
    const worker = async () => {
      while (nextIndex < selected.length) {
        if (controller.signal.aborted) throw abortError();
        const index = nextIndex++;
        results[index] = await loadDetail(selected[index], revision, controller.signal);
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, selected.length) }, worker));
    if (controller.signal.aborted) throw abortError();
    const next = offset + selected.length;
    const hasMore = next < entries.length;
    const data: CollectionCursor = { v: 1, c: TINGHUADAO_COLLECTION, r: revision, q: query, o: next };
    return {
      results, hasMore,
      ...(hasMore ? { nextCursor: Buffer.from(JSON.stringify(data)).toString('base64url') } : {}),
      collection: { id: TINGHUADAO_COLLECTION, label: catalog.label, verifiedCount: catalog.entries.length, updatedAt: catalog.updatedAt, complete: false },
    };
  } catch (error) {
    controller.abort();
    if (options.signal?.aborted) throw abortError();
    if (timedOut) throw new HongguoError('聽花島精選載入逾時，請重試。', 502);
    if (error instanceof HongguoError && error.status === 502) throw error;
    throw new HongguoError('聽花島精選暫時無法載入，請重試。', 502);
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', cancel);
  }
}
