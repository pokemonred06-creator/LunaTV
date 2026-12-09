import 'server-only';

import { hongguoPlaybackMessage } from './hongguo-playback-errors';
import { HONGGUO_SOURCE_KEY, hongguoCoreOrigin } from './hongguo-source';
import type {
  HongguoSeason,
  HongguoSeasonCatalog,
  SearchResult,
} from './types';

interface Drama {
  series_id: string;
  title: string;
  cover?: string;
  cover_fallback?: string;
  intro?: string;
  episode_count?: number;
  vid?: string;
  vid_list?: string[];
  tags?: string[];
  season_index?: number;
  is_multi_season?: boolean;
  episodes?: {
    index: number;
    video_id: string;
    title?: string;
    locked: boolean;
    locked_inferred?: boolean;
  }[];
}

interface CoreList {
  items: Drama[];
  has_more?: boolean;
  next_offset?: number;
  session_id?: string;
  search_id?: string;
  passback?: string;
  source?: string;
  filters?: unknown;
  filter_context?: string;
}

export interface HongguoPage {
  results: SearchResult[];
  hasMore: boolean;
  nextCursor?: string;
  filters?: HongguoFilterRow[];
}

export type HongguoFilters = Record<string, string>;
export interface HongguoFilterRow {
  type: string;
  label: string;
  options: { id: string; label: string }[];
}

const filterLabels: Record<string, string> = {
  genre: '類型',
  category_dim_theme: '主題',
  category_dim_role: '設定',
  category_dim_epoch: '背景',
  sort: '排序',
  gender: '受眾',
  creation_status: '狀態',
  online_time: '時間',
};

export function validHongguoFilter(kind: string, value: string): boolean {
  if (!Object.hasOwn(filterLabels, kind) || typeof value !== 'string')
    return false;
  if (value === '') return true;
  if (
    ['category_dim_theme', 'category_dim_role', 'category_dim_epoch'].includes(
      kind,
    )
  )
    return /^cate_[0-9]{1,8}$/.test(value);
  const values: Record<string, string[]> = {
    genre: ['short_play', 'comic_series', 'ai_series'],
    sort: ['hot_score', 'online_time', 'hot_collect'],
    gender: ['0', '1'],
    creation_status: ['creation_status_0', 'creation_status_1'],
    online_time: ['days_7', 'days_14', 'days_30', 'days_90'],
  };
  return values[kind]?.includes(value) ?? false;
}

export function normalizeHongguoFilters(
  input?: HongguoFilters,
): HongguoFilters {
  if (
    input !== undefined &&
    (!input || typeof input !== 'object' || Array.isArray(input))
  )
    throw new HongguoError('無效的分類篩選', 400);
  for (const [kind, value] of Object.entries(input ?? {})) {
    if (!validHongguoFilter(kind, value))
      throw new HongguoError('無效的分類篩選', 400);
  }
  const output: HongguoFilters = {};
  for (const kind of Object.keys(filterLabels)) {
    const value = input?.[kind];
    if (
      value === undefined ||
      (kind === 'genre' && value === 'short_play') ||
      (kind === 'sort' && value === 'hot_score')
    )
      continue;
    // Omitting genre means 真人劇, but an explicit empty genre means all types.
    if (value === '' && kind !== 'genre' && kind !== 'sort') continue;
    output[kind] = value;
  }
  return output;
}

function normalizeFilterRows(raw: unknown): HongguoFilterRow[] {
  if (!Array.isArray(raw)) return [];
  const seenRows = new Set<string>();
  const rows: HongguoFilterRow[] = [];
  for (const row of raw) {
    if (
      !row ||
      typeof row !== 'object' ||
      typeof row.type !== 'string' ||
      !Object.hasOwn(filterLabels, row.type) ||
      seenRows.has(row.type) ||
      !Array.isArray(row.options)
    )
      continue;
    const seen = new Set<string>();
    const options: { id: string; label: string }[] = [];
    for (const option of row.options.slice(0, 256)) {
      if (
        !option ||
        typeof option.id !== 'string' ||
        !validHongguoFilter(row.type, option.id) ||
        !option.id ||
        typeof option.label !== 'string' ||
        !option.label.trim() ||
        option.label.length > 80 ||
        seen.has(option.id)
      )
        continue;
      seen.add(option.id);
      options.push({ id: option.id, label: option.label.trim() });
    }
    if (options.length) {
      rows.push({ type: row.type, label: filterLabels[row.type], options });
      seenRows.add(row.type);
    }
  }
  return rows;
}

export class HongguoError extends Error {
  constructor(
    message: string,
    public readonly status = 502,
    public readonly code?: string,
    public readonly filters?: HongguoFilterRow[],
  ) {
    super(message);
  }
}

export const validHongguoId = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[0-9]{1,32}$/.test(value) &&
  !/^0+$/.test(value);

function backendOrigin(): string {
  const origin = hongguoCoreOrigin();
  if (!origin)
    throw new HongguoError('短劇服務尚未啟用，請設定本機紅果服務。', 503);
  return origin;
}

/** Fixed, server-configured loopback only; never forward browser cookies or URLs. */
export async function fetchHongguoCore(
  path: string,
  options: {
    signal?: AbortSignal;
    headers?: HeadersInit;
    method?: string;
    timeout?: number;
    stream?: boolean;
  } = {},
): Promise<Response> {
  if (
    !/^\/api\/v1\/(category|lists\/search|series\/(detail|seasons)|play\/info)(\?|$)/.test(
      path,
    ) &&
    !/^\/minireel-proxy\/media\/[a-f0-9]{24}\.mp4$/.test(path)
  ) {
    throw new HongguoError('無效的短劇服務路徑', 400);
  }
  const deadline = options.stream ? new AbortController() : undefined;
  const timer = deadline
    ? setTimeout(() => deadline.abort(), options.timeout ?? 20_000)
    : undefined;
  const signal = AbortSignal.any([
    deadline?.signal ?? AbortSignal.timeout(options.timeout ?? 20_000),
    ...(options.signal ? [options.signal] : []),
  ]);
  try {
    return await fetch(new URL(path, backendOrigin()), {
      method: options.method ?? 'GET',
      headers: options.headers,
      signal,
      redirect: 'error',
      cache: 'no-store',
    });
  } finally {
    // Stream bodies have no fixed lifetime: only startup has a deadline.
    // Client disconnect still cancels the body through the combined signal.
    if (timer) clearTimeout(timer);
  }
}

async function coreJSON<T>(
  path: string,
  signal?: AbortSignal,
  timeout?: number,
): Promise<T> {
  const response = await fetchHongguoCore(path, { signal, timeout });
  if (!response.ok) {
    let code: string | undefined;
    if (path.startsWith('/api/v1/play/info?')) {
      try {
        const text = await response.text();
        const body = text.length <= 32_000 ? JSON.parse(text) : null;
        const diagnostic = body?.preparation;
        const candidate =
          diagnostic?.http_status === 403
            ? 'UPSTREAM_ACCESS_DENIED'
            : diagnostic?.code;
        if (hongguoPlaybackMessage(candidate)) code = candidate;
      } catch {
        /* Unknown/invalid diagnostics remain generic. */
      }
    } else await response.body?.cancel();
    throw new HongguoError(
      hongguoPlaybackMessage(code) || '紅果服務暫時無法處理請求，請稍後重試。',
      502,
      code,
    );
  }
  // Keep the body inside the same bounded/cancellable fetch lifetime.
  const text = await response.text();
  if (text.length > 4 * 1024 * 1024) throw new HongguoError('短劇回應過大');
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw new HongguoError('短劇服務回應格式錯誤');
  }
  if (body?.ok !== true || !body.data || typeof body.data !== 'object')
    throw new HongguoError('短劇服務回應格式錯誤');
  return body.data as T;
}

function publicImage(value?: string): string {
  if (typeof value !== 'string') return '';
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) &&
      !url.username &&
      !url.password
      ? url.href
      : '';
  } catch {
    return '';
  }
}

export function mapHongguoDrama(drama: Drama): SearchResult | undefined {
  if (!validHongguoId(drama?.series_id) || typeof drama.title !== 'string')
    return undefined;
  const available = (Array.isArray(drama.episodes) ? drama.episodes : [])
    // Match the original client: aggregate website counts are only inferred
    // locks. Keep known episodes and let upstream play/info authorize them.
    .filter(
      (episode) =>
        validHongguoId(episode?.video_id) &&
        (!episode.locked || episode.locked_inferred === true),
    )
    .sort((a, b) => a.index - b.index);
  const seen = new Set<string>();
  let episodes = available.map((episode) => ({
    vid: episode.video_id,
    title: episode.title || `第${episode.index}集`,
  }));
  if (!episodes.length && !drama.episodes?.length) {
    const vids = Array.isArray(drama.vid_list) ? drama.vid_list : [drama.vid];
    episodes = vids
      .filter(validHongguoId)
      .map((vid, i) => ({ vid, title: `第${i + 1}集` }));
  }
  episodes = episodes.filter(({ vid }) => !seen.has(vid) && !!seen.add(vid));
  return {
    id: drama.series_id,
    title: drama.title.trim(),
    poster: publicImage(drama.cover_fallback) || publicImage(drama.cover),
    desc: typeof drama.intro === 'string' ? drama.intro : '',
    episodes: episodes.map(
      ({ vid }) => `/api/hongguo/media/${drama.series_id}/${vid}.mp4`,
    ),
    episodes_titles: episodes.map(({ title }) => title),
    source: HONGGUO_SOURCE_KEY,
    source_name: '紅果短劇',
    year: '',
    class: '短劇',
    type_name: '短劇',
    is_short_drama: true,
    ...(typeof drama.episode_count === 'number' &&
    Number.isSafeInteger(drama.episode_count) &&
    drama.episode_count > 0
      ? { episode_count: drama.episode_count }
      : {}),
    ...(validSeasonIndex(drama.season_index)
      ? { season_index: drama.season_index }
      : {}),
    ...(typeof drama.is_multi_season === 'boolean'
      ? { is_multi_season: drama.is_multi_season }
      : {}),
  };
}

function validSeasonIndex(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

/** Only the official same-series selector can establish season membership. */
export async function getHongguoSeasons(
  id: string,
  options: { signal?: AbortSignal } = {},
): Promise<HongguoSeasonCatalog> {
  if (!validHongguoId(id)) throw new HongguoError('無效的短劇編號', 400);
  const data = await coreJSON<{ items?: unknown }>(
    `/api/v1/series/seasons?${new URLSearchParams({ series_id: id })}`,
    options.signal,
  );
  if (!Array.isArray(data.items) || data.items.length > 256)
    throw new HongguoError('短劇分季回應格式錯誤');
  const seen = new Map<string, HongguoSeason>();
  for (const raw of data.items) {
    if (!raw || typeof raw !== 'object') continue;
    const row = raw as Record<string, unknown>;
    if (
      !validHongguoId(row.series_id) ||
      typeof row.title !== 'string' ||
      !row.title.trim() ||
      row.title.length > 500
    )
      continue;
    const seasonIndex = validSeasonIndex(row.season_index)
      ? row.season_index
      : undefined;
    const duplicate = seen.get(row.series_id);
    if (duplicate) {
      if (duplicate.season_index !== seasonIndex)
        throw new HongguoError('官方分季資料存在衝突');
      continue;
    }
    const episodeCount =
      typeof row.episode_count === 'number' &&
      Number.isSafeInteger(row.episode_count) &&
      row.episode_count > 0
        ? row.episode_count
        : 0;
    const upcoming = row.upcoming === true;
    const item: HongguoSeason = {
      id: row.series_id,
      source: HONGGUO_SOURCE_KEY,
      title: row.title.trim(),
      poster:
        publicImage(
          typeof row.cover_fallback === 'string'
            ? row.cover_fallback
            : undefined,
        ) || publicImage(typeof row.cover === 'string' ? row.cover : undefined),
      label:
        typeof row.label === 'string' && row.label.trim()
          ? row.label.trim().slice(0, 100)
          : seasonIndex
            ? `第${seasonIndex}季`
            : '',
      subtitle:
        typeof row.subtitle === 'string'
          ? row.subtitle.trim().slice(0, 500)
          : '',
      ...(seasonIndex ? { season_index: seasonIndex } : {}),
      episode_count: episodeCount,
      // Upcoming rows may carry a trailer VID; never turn that into playback.
      playable:
        row.playable === true &&
        !upcoming &&
        episodeCount > 0 &&
        validHongguoId(row.vid),
      upcoming,
      is_current: row.series_id === id,
    };
    seen.set(item.id, item);
  }
  return { current_series_id: id, items: [...seen.values()] };
}

interface Cursor {
  q: string;
  offset: number;
  session_id?: string;
  search_id?: string;
  passback?: string;
  source?: string;
  f?: HongguoFilters;
  shown?: string[];
  context?: string;
}

function decodeCursor(
  cursor: string | undefined,
  query: string,
  filters: HongguoFilters,
): Cursor {
  if (!cursor) return { q: query, offset: 0 };
  if (cursor.length > 20_000 || !/^[A-Za-z0-9_-]+$/.test(cursor))
    throw new HongguoError('無效的分頁位置', 400);
  let parsed;
  try {
    parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
  } catch {
    throw new HongguoError('無效的分頁位置', 400);
  }
  if (
    !parsed ||
    parsed.q !== query ||
    !Number.isInteger(parsed.offset) ||
    parsed.offset < 0 ||
    parsed.offset > 100_000
  )
    throw new HongguoError('無效的分頁位置', 400);
  for (const key of ['session_id', 'search_id', 'passback', 'source']) {
    if (
      parsed[key] !== undefined &&
      (typeof parsed[key] !== 'string' || parsed[key].length > 12_000)
    )
      throw new HongguoError('無效的分頁位置', 400);
  }
  if (parsed.source && !['app', 'web'].includes(parsed.source))
    throw new HongguoError('無效的搜尋來源', 400);
  if (
    JSON.stringify(normalizeHongguoFilters(parsed.f)) !==
    JSON.stringify(filters)
  )
    throw new HongguoError('分類已改變，請重新載入第一頁', 400);
  if (
    parsed.shown !== undefined &&
    (!Array.isArray(parsed.shown) ||
      parsed.shown.length > 200 ||
      !parsed.shown.every(validHongguoId))
  )
    throw new HongguoError('無效的分頁位置', 400);
  if (
    parsed.context !== undefined &&
    (typeof parsed.context !== 'string' ||
      !/^[a-f0-9]{24}$/.test(parsed.context))
  )
    throw new HongguoError('無效的分類分頁位置', 400);
  return parsed as Cursor;
}

export async function browseHongguo(
  options: {
    query?: string;
    cursor?: string;
    signal?: AbortSignal;
    filters?: HongguoFilters;
  } = {},
): Promise<HongguoPage> {
  const query = options.query?.trim() || '';
  if (query.length > 200) throw new HongguoError('搜尋字詞過長', 400);
  const filters = normalizeHongguoFilters(options.filters);
  if (query && Object.keys(options.filters ?? {}).length)
    throw new HongguoError('關鍵字搜尋不支援分類篩選；請返回分類瀏覽。', 400);
  const cursor = decodeCursor(options.cursor, query, filters);
  const params = new URLSearchParams({ offset: String(cursor.offset) });
  for (const key of [
    'session_id',
    'search_id',
    'passback',
    'source',
  ] as const) {
    if (cursor[key]) params.set(key, cursor[key]);
  }
  if (query) params.set('q', query);
  else {
    const path =
      filters.genre === 'comic_series'
        ? '/category/comic-drama'
        : filters.genre === 'ai_series'
          ? '/category/ai-drama'
          : '/category/real-drama';
    params.set('path', path);
    if (!cursor.offset) params.set('selectors', '1');
    for (const [key, value] of Object.entries(filters)) params.set(key, value);
    if (cursor.shown?.length) params.set('shown', cursor.shown.join(','));
  }
  const data = await coreJSON<CoreList>(
    `/api/v1/${query ? 'lists/search' : 'category'}?${params}`,
    options.signal,
  );
  if (!Array.isArray(data.items)) throw new HongguoError('短劇列表格式錯誤');
  const rows =
    !query && Array.isArray(data.filters)
      ? normalizeFilterRows(data.filters)
      : undefined;
  if (
    !query &&
    ((cursor.context && cursor.context !== data.filter_context) ||
      (rows &&
        ['category_dim_theme', 'category_dim_role', 'category_dim_epoch'].some(
          (kind) =>
            filters[kind] &&
            !rows
              .find((row) => row.type === kind)
              ?.options.some((option) => option.id === filters[kind]),
        )))
  ) {
    throw new HongguoError(
      '分類選項已更新，請清除失效篩選後重新選擇。',
      409,
      'FILTER_CONTEXT_CHANGED',
      rows,
    );
  }
  const results = data.items
    .map(mapHongguoDrama)
    .filter((item): item is SearchResult => !!item);
  const hasMore =
    data.has_more === true &&
    Number.isInteger(data.next_offset) &&
    (data.next_offset ?? 0) > cursor.offset &&
    data.next_offset! <= 100_000;
  let nextCursor: string | undefined;
  if (hasMore) {
    const next: Cursor = { q: query, offset: data.next_offset!, f: filters };
    if (
      !query &&
      typeof data.filter_context === 'string' &&
      /^[a-f0-9]{24}$/.test(data.filter_context)
    )
      next.context = data.filter_context;
    for (const key of [
      'session_id',
      'search_id',
      'passback',
      'source',
    ] as const) {
      if (typeof data[key] === 'string') next[key] = data[key];
    }
    if (!query)
      next.shown = [
        ...new Set([
          ...(cursor.shown ?? []),
          ...results.map((item) => item.id),
        ]),
      ].slice(-200);
    nextCursor = Buffer.from(JSON.stringify(next)).toString('base64url');
  }
  return {
    results,
    hasMore,
    nextCursor,
    ...(rows ? { filters: rows } : {}),
  };
}

export async function searchHongguoPages(
  query: string,
  options: {
    signal?: AbortSignal;
    maxPages?: number;
    cursor?: string;
    budgetMs?: number;
  } = {},
): Promise<HongguoPage> {
  const trimmed = query.trim();
  if (!trimmed) return { results: [], hasMore: false };

  const maxPages = Math.max(1, Math.min(10, Math.floor(options.maxPages ?? 5)));
  const budgetMs = options.budgetMs ?? 12_000;
  const startedAt = Date.now();

  const results: SearchResult[] = [];
  const seenIds = new Set<string>();
  let cursor = options.cursor;
  let hasMore = false;
  let nextCursor: string | undefined;

  for (let pageIndex = 0; pageIndex < maxPages; pageIndex++) {
    let page: HongguoPage;
    try {
      page = await browseHongguo({
        query: trimmed,
        cursor,
        signal: options.signal,
      });
    } catch (error) {
      if (pageIndex === 0 || options.signal?.aborted) throw error;
      break;
    }

    for (const item of page.results) {
      if (!seenIds.has(item.id)) {
        seenIds.add(item.id);
        results.push(item);
      }
    }

    hasMore = page.hasMore;
    nextCursor = page.nextCursor;
    cursor = page.nextCursor;

    if (
      !hasMore ||
      !cursor ||
      options.signal?.aborted ||
      Date.now() - startedAt >= budgetMs
    ) {
      break;
    }
  }

  return {
    results,
    hasMore,
    ...(nextCursor ? { nextCursor } : {}),
  };
}

export async function searchHongguo(
  query: string,
  options: {
    signal?: AbortSignal;
    maxPages?: number;
    onPageMeta?: (meta: { hasMore: boolean; nextCursor?: string }) => void;
  } = {},
): Promise<SearchResult[]> {
  if (!query.trim()) return [];
  const page = await searchHongguoPages(query, {
    signal: options.signal,
    maxPages: options.maxPages ?? 5,
  });
  options.onPageMeta?.({
    hasMore: page.hasMore,
    nextCursor: page.nextCursor,
  });
  return page.results;
}

export async function getHongguoDetail(
  id: string,
  options: { signal?: AbortSignal } = {},
): Promise<SearchResult> {
  if (!validHongguoId(id)) throw new HongguoError('無效的短劇編號', 400);
  const data = await coreJSON<Drama>(
    `/api/v1/series/detail?${new URLSearchParams({ series_id: id })}`,
    options.signal,
  );
  const result = mapHongguoDrama(data);
  if (!result || result.id !== id) throw new HongguoError('短劇詳情格式錯誤');
  return result;
}

export async function resolveHongguoMedia(
  seriesId: string,
  vid: string,
  signal?: AbortSignal,
): Promise<string> {
  if (!validHongguoId(seriesId) || !validHongguoId(vid))
    throw new HongguoError('無效的短劇集數', 400);
  const params = new URLSearchParams({
    series_id: seriesId,
    vid,
    quality: 'AUTO',
    codec_mode: 'standard',
    mode: 'range',
  });
  const data = await coreJSON<{ path: string }>(
    `/api/v1/play/info?${params}`,
    signal,
    100_000,
  );
  if (
    typeof data.path !== 'string' ||
    !/^\/minireel-proxy\/media\/[a-f0-9]{24}\.mp4$/.test(data.path)
  )
    throw new HongguoError('無效的短劇媒體路徑');
  return data.path;
}
