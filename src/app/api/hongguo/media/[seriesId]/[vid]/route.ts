import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth/server';
import { getAvailableApiSites } from '@/lib/config';
import { fetchHongguoCore, getHongguoDetail, HongguoError, resolveHongguoMedia, validHongguoId } from '@/lib/hongguo';
import { hongguoPlaybackMessage } from '@/lib/hongguo-playback-errors';
import { HONGGUO_API, HONGGUO_SOURCE_KEY } from '@/lib/hongguo-source';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ seriesId: string; vid: string }> };
const privateHeaders = { 'Cache-Control': 'private, no-store' };

async function media(request: NextRequest, context: Context) {
  const auth = await getAuthInfoFromCookie(request);
  if (!auth?.username) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: privateHeaders });
  const sites = await getAvailableApiSites(auth.username);
  if (!sites.some((site) => site.key === HONGGUO_SOURCE_KEY && site.api === HONGGUO_API))
    return NextResponse.json({ error: 'Forbidden' }, { status: 403, headers: privateHeaders });
  const params = await context.params;
  const vid = params.vid.endsWith('.mp4') ? params.vid.slice(0, -4) : '';
  if (!validHongguoId(params.seriesId) || !validHongguoId(vid))
    return NextResponse.json({ error: '無效的短劇集數' }, { status: 400, headers: privateHeaders });
  const range = request.headers.get('range');
  if (range && !/^bytes=(?:\d+-\d*|-\d+)$/.test(range))
    return NextResponse.json({ error: '無效的 Range' }, { status: 416, headers: privateHeaders });
  try {
    // Do not turn an arbitrary VID into playable content or expose locked episodes.
    const detail = await getHongguoDetail(params.seriesId, { signal: request.signal });
    if (!detail.episodes.includes(`/api/hongguo/media/${params.seriesId}/${vid}.mp4`))
      return NextResponse.json({ error: '找不到可播放的集數' }, { status: 404, headers: privateHeaders });
    // Stale clients must never cause server-side codec conversion.
    if (request.nextUrl.searchParams.has('compat')) {
      if (request.method === 'HEAD')
        return new Response(null, { status: 410, headers: privateHeaders });
      return NextResponse.json(
        { error: '紅果只支援裝置直接播放，請重新載入播放器。', code: 'DIRECT_PLAY_REQUIRED' },
        { status: 410, headers: privateHeaders },
      );
    }
    const path = await resolveHongguoMedia(params.seriesId, vid, request.signal);
    const upstreamHeaders = new Headers();
    if (range) upstreamHeaders.set('Range', range);
    const upstream = await fetchHongguoCore(path, {
      headers: upstreamHeaders,
      method: request.method,
      signal: request.signal,
      timeout: 120_000,
      stream: true,
    });
    const headers = new Headers(privateHeaders);
    headers.set('X-Content-Type-Options', 'nosniff');
    for (const name of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'last-modified', 'etag']) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }
    if (![200, 206, 416].includes(upstream.status)) {
      await upstream.body?.cancel();
      throw new HongguoError('短劇媒體暫時無法讀取');
    }
    if (upstream.status !== 416 && !/^video\/mp4(?:;|$)/i.test(upstream.headers.get('content-type') || '')) {
      await upstream.body?.cancel();
      throw new HongguoError('短劇媒體格式錯誤');
    }
    return new Response(request.method === 'HEAD' ? null : upstream.body, { status: upstream.status, headers });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof HongguoError ? error.message : '短劇播放暫時無法連線，請重試。',
        ...(error instanceof HongguoError && hongguoPlaybackMessage(error.code) ? { code: error.code } : {}) },
      { status: error instanceof HongguoError ? error.status : 502, headers: privateHeaders },
    );
  }
}

export const GET = media;
export const HEAD = media;
