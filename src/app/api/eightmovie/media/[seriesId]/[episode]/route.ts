import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth/server';
import { getAvailableApiSites } from '@/lib/config';
import {
  EightMovieError,
  fetchEightMovieMedia,
  fetchEightMovieSubtitle,
  validEightMovieId,
} from '@/lib/eightmovie';
import { EIGHTMOVIE_API, EIGHTMOVIE_SOURCE_KEY } from '@/lib/eightmovie-source';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const privateHeaders = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
};
type Context = { params: Promise<{ seriesId: string; episode: string }> };
async function media(request: NextRequest, context: Context) {
  const auth = await getAuthInfoFromCookie(request);
  if (!auth?.username)
    return NextResponse.json(
      { error: 'Unauthorized' },
      { status: 401, headers: privateHeaders },
    );
  const sites = await getAvailableApiSites(auth.username);
  if (
    !sites.some(
      (s) => s.key === EIGHTMOVIE_SOURCE_KEY && s.api === EIGHTMOVIE_API,
    )
  )
    return NextResponse.json(
      { error: 'Forbidden' },
      { status: 403, headers: privateHeaders },
    );
  const params = await context.params;
  const episode = params.episode.match(/^([1-9]\d{0,9})\.(?:mp4|vtt)$/)?.[1];
  if (!validEightMovieId(params.seriesId) || !episode)
    return NextResponse.json(
      { error: '無效的集數' },
      { status: 400, headers: privateHeaders },
    );
  const subtitle = params.episode.endsWith('.vtt');
  const range = request.headers.get('range');
  if (range && !/^bytes=(?:\d+-\d*|-\d+)$/.test(range))
    return NextResponse.json(
      { error: '無效的 Range' },
      { status: 416, headers: privateHeaders },
    );
  try {
    const upstream = subtitle
      ? await fetchEightMovieSubtitle(params.seriesId, episode, request.signal)
      : await fetchEightMovieMedia(
          params.seriesId,
          episode,
          request.method,
          range,
          request.signal,
        );
    if (
      ![200, 206, 416].includes(upstream.status) ||
      (upstream.status !== 416 &&
        !(subtitle ? /^text\/vtt(?:;|$)/i : /^video\/mp4(?:;|$)/i).test(
          upstream.headers.get('content-type') || '',
        ))
    ) {
      await upstream.body?.cancel();
      throw new EightMovieError('八影影片暫時無法播放。');
    }
    const headers = new Headers(privateHeaders);
    for (const key of [
      'content-type',
      'content-length',
      'content-range',
      'accept-ranges',
      'last-modified',
      'etag',
    ]) {
      const v = upstream.headers.get(key);
      if (v) headers.set(key, v);
    }
    return new Response(request.method === 'HEAD' ? null : upstream.body, {
      status: upstream.status,
      headers,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof EightMovieError
            ? error.message
            : '八影影片暫時無法讀取，請重試。',
      },
      {
        status: error instanceof EightMovieError ? error.status : 502,
        headers: privateHeaders,
      },
    );
  }
}
export const GET = media;
export const HEAD = media;
