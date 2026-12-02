import { decode } from 'he';
import { createHash } from 'node:crypto';
import 'server-only';

import { guardedFetch } from '@/lib/guarded-fetch';
import type { SearchResult } from '@/lib/types';

import { eightMoviePosterProxyUrl } from './eightmovie-image';
import { EIGHTMOVIE_NAME, EIGHTMOVIE_SOURCE_KEY } from './eightmovie-source';

const ORIGIN = 'https://www.8movie.com';
// The public manifest now rotates among numbered hosts in these two CDN
// families. Keep the family bounded; DNS pinning and series paths remain required.
const MEDIA_HOST = /^img[1-9][0-9]?\.(?:dramasimida\.com|shortspro\.org)$/;
const MAX_HTML = 2_000_000;
const cache = new Map<string, { expires: number; value: Manifest }>();
type Episode = {
  episode: string;
  title: string;
  src: string;
  subtitle?: string;
};
type Manifest = { detail: SearchResult; episodes: Episode[] };
export class EightMovieError extends Error {
  constructor(
    message = '八影短劇來源暫時無法讀取，請重試。',
    public status = 502,
  ) {
    super(message);
  }
}
export function validEightMovieId(value: string): boolean {
  return /^[1-9]\d{0,9}$/.test(value);
}
function text(value: string): string {
  return decode(value.replace(/<[^>]*>/g, '')).trim();
}
function attrs(tag: string): Record<string, string> {
  return Object.fromEntries(
    [...tag.matchAll(/([\w-]+)\s*=\s*(["'])(.*?)\2/gs)].map((m) => [
      m[1].toLowerCase(),
      decode(m[3]),
    ]),
  );
}
function poster(value: string, id: string): string {
  try {
    const u = new URL(value, ORIGIN);
    return u.origin === ORIGIN &&
      !u.username &&
      !u.password &&
      new RegExp(`^/p/${id}-[a-zA-Z0-9_-]+\\.(?:jpg|jpeg|png|webp)$`).test(
        u.pathname,
      )
      ? eightMoviePosterProxyUrl(u.href)
      : '';
  } catch {
    return '';
  }
}
function base(id: string, title: string, image: string): SearchResult {
  return {
    id,
    title,
    poster: image,
    episodes: [],
    episodes_titles: [],
    source: EIGHTMOVIE_SOURCE_KEY,
    source_name: EIGHTMOVIE_NAME,
    year: '',
    type_name: '短劇',
    class: '短劇',
  };
}
export function parseEightMovieListing(html: string): {
  results: (SearchResult & { episode_count: number })[];
  totalPages?: number;
} {
  const results = new Map<string, SearchResult & { episode_count: number }>();
  // Site-owned card anchors are parsed as data; scripts and arbitrary links are never evaluated.
  for (const m of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const a = attrs(m[1]);
    const id = a.href?.match(/^\/movies\/([1-9]\d{0,9})\/?$/)?.[1];
    if (!id || !a.title || results.has(id)) continue;
    const imageTag = m[2].match(/<img\b[^>]*>/i)?.[0];
    if (!imageTag) continue;
    const image = poster(attrs(imageTag).src || '', id);
    if (!image) continue;
    const count = Number(
      text(m[2].match(/<eps>(.*?)<\/eps>/is)?.[1] || '').match(/^\d+/)?.[0] ||
        0,
    );
    results.set(id, {
      ...base(id, text(a.title), image),
      episode_count: count,
    });
  }
  const pager = [...html.matchAll(/<div\b[^>]*>/gi)]
    .map((m) => attrs(m[0]))
    .find((a) => a.class?.split(/\s+/).includes('loadmore'));
  const total = Number(pager?.total);
  return {
    results: [...results.values()],
    ...(Number.isInteger(total) && total > 0 && total <= 1000
      ? { totalPages: total }
      : {}),
  };
}
export function validEightMovieMedia(value: string, id: string): boolean {
  try {
    const u = new URL(value);
    return (
      u.protocol === 'https:' &&
      !u.port &&
      MEDIA_HOST.test(u.hostname) &&
      !u.username &&
      !u.password &&
      !u.search &&
      !u.hash &&
      new RegExp(`^/m[345]/${id}/[a-zA-Z0-9_-]+\\.mp4$`).test(u.pathname)
    );
  } catch {
    return false;
  }
}
export function parseEightMovieManifest(html: string, id: string): Manifest {
  if (!validEightMovieId(id)) throw new EightMovieError('無效的短劇編號', 400);
  const meta = new Map(
    [...html.matchAll(/<meta\b[^>]*>/gi)].map((m) => {
      const a = attrs(m[0]);
      return [a.name, a.content];
    }),
  );
  const script = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
    .map((m) => m[1])
    .find((s) => /window\.NdPlayMvData\s*=/.test(s));
  const dataId = script?.match(/\bid:\s*"([1-9]\d{0,9})"/)?.[1];
  const array = script?.match(/\bepisodes:\s*(\[[\s\S]*\])\s*\}\s*;/)?.[1];
  if (meta.get('id') !== id || dataId !== id || !array)
    throw new EightMovieError('八影短劇未提供可播放的公開集數。');
  let raw: unknown;
  try {
    raw = JSON.parse(array);
  } catch {
    throw new EightMovieError('八影短劇集數資料格式錯誤。');
  }
  if (!Array.isArray(raw) || !raw.length || raw.length > 3000)
    throw new EightMovieError();
  const episodes: Episode[] = [];
  const seen = new Set<string>();
  for (const e of raw) {
    if (
      !e ||
      typeof e.episode !== 'string' ||
      !validEightMovieId(e.episode) ||
      typeof e.src !== 'string' ||
      e.type !== 'video/mp4' ||
      !validEightMovieMedia(e.src, id) ||
      seen.has(e.episode)
    )
      throw new EightMovieError('八影短劇影片來源不符合安全規則。');
    seen.add(e.episode);
    episodes.push({
      episode: e.episode,
      title: typeof e.title === 'string' ? text(e.title) : e.episode,
      src: e.src,
    });
  }
  const subtitleJSON = script?.match(
    /\bsubtitles:\s*(\{[\s\S]*\})\s*,\s*episodes:/,
  )?.[1];
  if (subtitleJSON) {
    try {
      const subtitles = JSON.parse(subtitleJSON);
      for (const e of episodes) {
        const expected = e.src.replace(/\.mp4$/, '.vtt');
        if (
          Array.isArray(subtitles[e.episode]) &&
          subtitles[e.episode].some(
            (t: { src?: string }) => t?.src === expected,
          )
        )
          e.subtitle = expected;
      }
    } catch {
      /* Malformed optional captions do not invalidate public video. */
    }
  }
  const title = meta.get('name');
  if (!title) throw new EightMovieError();
  const detail = base(id, text(title), poster(meta.get('pic') || '', id));
  detail.episodes = episodes.map(
    (e) => `/api/eightmovie/media/${id}/${e.episode}.mp4`,
  );
  detail.episode_subtitles = episodes.map((e) =>
    e.subtitle ? `/api/eightmovie/media/${id}/${e.episode}.vtt` : '',
  );
  detail.episodes_titles = episodes.map((e) => `第${e.title}集`);
  detail.year = meta.get('date')?.match(/^\d{4}/)?.[0] || '';
  return { detail, episodes };
}
async function html(path: string, signal?: AbortSignal): Promise<string> {
  const response = await guardedFetch(
    ORIGIN + path,
    {
      redirect: 'error',
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(20_000)])
        : AbortSignal.timeout(20_000),
      headers: { 'User-Agent': 'Mozilla/5.0', Referer: ORIGIN + '/' },
    },
    'remote',
  );
  if (
    !response.ok ||
    Number(response.headers.get('content-length') || 0) > MAX_HTML
  ) {
    await response.body?.cancel();
    throw new EightMovieError();
  }
  const reader = response.body?.getReader();
  if (!reader) throw new EightMovieError();
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_HTML) throw new EightMovieError('八影短劇資料過大。');
      parts.push(value);
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(parts).toString('utf8');
}
export async function browseEightMovie({
  query = '',
  cursor,
  signal,
}: {
  query?: string;
  cursor?: string;
  signal?: AbortSignal;
}) {
  query = query.trim();
  if (query.length > 200) throw new EightMovieError('搜尋字詞過長', 400);
  const context = createHash('sha256').update(query).digest('hex').slice(0, 16);
  let page = 1;
  let total: number | undefined;
  if (cursor) {
    try {
      if (cursor.length > 256) throw new Error();
      const c = JSON.parse(Buffer.from(cursor, 'base64url').toString());
      if (
        c.q !== context ||
        !Number.isInteger(c.p) ||
        c.p < 2 ||
        !Number.isInteger(c.t) ||
        c.t > 1000 ||
        c.p > c.t
      )
        throw new Error();
      page = c.p;
      total = c.t;
    } catch {
      throw new EightMovieError('無效的八影分頁，請重新整理。', 400);
    }
  }
  const path = query
    ? `/search/?${new URLSearchParams({ key: query, page: String(page) })}`
    : page === 1
      ? '/movies/update/'
      : `/movies/update/${page}.html`;
  const parsed = parseEightMovieListing(await html(path, signal));
  total = parsed.totalPages ?? total ?? 1;
  const hasMore = parsed.results.length > 0 && page < total;
  return {
    results: parsed.results,
    hasMore,
    ...(hasMore
      ? {
          nextCursor: Buffer.from(
            JSON.stringify({ q: context, p: page + 1, t: total }),
          ).toString('base64url'),
        }
      : {}),
  };
}
async function getManifest(
  id: string,
  signal?: AbortSignal,
): Promise<Manifest> {
  if (!validEightMovieId(id)) throw new EightMovieError('無效的短劇編號', 400);
  const cached = cache.get(id);
  if (cached && cached.expires > Date.now()) return cached.value;
  const value = parseEightMovieManifest(
    await html(`/play/${id}/1/`, signal),
    id,
  );
  cache.delete(id);
  cache.set(id, { value, expires: Date.now() + 300_000 });
  while (cache.size > 128) cache.delete(cache.keys().next().value!);
  return value;
}
export async function getEightMovieDetail(
  id: string,
  options?: { signal?: AbortSignal },
): Promise<SearchResult> {
  return structuredClone((await getManifest(id, options?.signal)).detail);
}
export async function searchEightMovie(
  query: string,
  options?: { signal?: AbortSignal },
): Promise<SearchResult[]> {
  return (await browseEightMovie({ query, signal: options?.signal })).results;
}
export async function fetchEightMovieMedia(
  id: string,
  episode: string,
  method: string,
  range: string | null,
  signal?: AbortSignal,
): Promise<Response> {
  const manifest = await getManifest(id, signal);
  const selected = manifest.episodes.find((e) => e.episode === episode);
  if (!selected) throw new EightMovieError('找不到此短劇集數', 404);
  return guardedFetch(selected.src, {
    method,
    redirect: 'error',
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(120_000)])
      : AbortSignal.timeout(120_000),
    headers: {
      Referer: ORIGIN + '/',
      'User-Agent': 'Mozilla/5.0',
      ...(range ? { Range: range } : {}),
    },
  });
}

export async function fetchEightMovieSubtitle(
  id: string,
  episode: string,
  signal?: AbortSignal,
): Promise<Response> {
  const manifest = await getManifest(id, signal);
  const subtitle = manifest.episodes.find(
    (e) => e.episode === episode,
  )?.subtitle;
  if (!subtitle) throw new EightMovieError('此集沒有公開字幕', 404);
  const upstream = await guardedFetch(subtitle, {
    redirect: 'error',
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(20_000)])
      : AbortSignal.timeout(20_000),
    headers: { Referer: ORIGIN + '/' },
  });
  if (
    !upstream.ok ||
    Number(upstream.headers.get('content-length') || 0) > 1_000_000
  ) {
    await upstream.body?.cancel();
    throw new EightMovieError();
  }
  const reader = upstream.body?.getReader();
  if (!reader) throw new EightMovieError();
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 1_000_000) throw new EightMovieError();
      parts.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  const body = Buffer.concat(parts).toString('utf8');
  if (!/^\uFEFF?WEBVTT(?:\s|$)/.test(body))
    throw new EightMovieError('字幕格式錯誤');
  return new Response(body, {
    headers: { 'content-type': 'text/vtt; charset=utf-8' },
  });
}
