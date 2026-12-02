import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth/server';
import { getAvailableApiSites } from '@/lib/config';
import { getHongguoSeasons, HongguoError, validHongguoId } from '@/lib/hongguo';
import { HONGGUO_API, HONGGUO_SOURCE_KEY } from '@/lib/hongguo-source';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };

export async function GET(request: NextRequest) {
  const auth = await getAuthInfoFromCookie(request);
  if (!auth?.username)
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers });
  const sites = await getAvailableApiSites(auth.username);
  if (!sites.some((site) => site.key === HONGGUO_SOURCE_KEY && site.api === HONGGUO_API))
    return NextResponse.json({ error: '短劇服務未啟用或此帳號沒有存取權限。' }, { status: 403, headers });
  const params = request.nextUrl.searchParams;
  const id = params.get('series_id');
  if (!validHongguoId(id) || [...params.keys()].some((key) => key !== 'series_id') ||
      params.getAll('series_id').length !== 1)
    return NextResponse.json({ error: '無效的短劇編號' }, { status: 400, headers });
  try {
    return NextResponse.json(await getHongguoSeasons(id, { signal: request.signal }), { headers });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof HongguoError ? error.message : '短劇分季暫時無法載入，請重試。' },
      { status: error instanceof HongguoError ? error.status : 502, headers },
    );
  }
}
