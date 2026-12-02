import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth/server';
import { isOwnerUsername } from '@/lib/auth/shared';
import { getAvailableApiSites, getConfig } from '@/lib/config';
import { browseEightMovie, EightMovieError } from '@/lib/eightmovie';
import { EIGHTMOVIE_API, EIGHTMOVIE_SOURCE_KEY } from '@/lib/eightmovie-source';
import { isBlocked, shouldFilterItem } from '@/lib/yellow-filter';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };
export async function GET(request: NextRequest) {
  const auth = await getAuthInfoFromCookie(request);
  if (!auth?.username)
    return NextResponse.json(
      { error: 'Unauthorized' },
      { status: 401, headers },
    );
  const sites = await getAvailableApiSites(auth.username);
  if (
    !sites.some(
      (s) => s.key === EIGHTMOVIE_SOURCE_KEY && s.api === EIGHTMOVIE_API,
    )
  )
    return NextResponse.json(
      { error: '此帳號沒有八影來源的存取權限。' },
      { status: 403, headers },
    );
  const params = request.nextUrl.searchParams;
  if (
    [...params].some(
      ([k]) => !['q', 'cursor'].includes(k) || params.getAll(k).length !== 1,
    )
  )
    return NextResponse.json(
      { error: '無效的八影查詢' },
      { status: 400, headers },
    );
  const query = params.get('q')?.trim() || '';
  if (query.length > 200)
    return NextResponse.json(
      { error: '搜尋字詞過長' },
      { status: 400, headers },
    );
  const config = await getConfig();
  const user = config.UserConfig.Users.find(
    (u) => u.username === auth.username,
  );
  const filter =
    !config.SiteConfig.DisableYellowFilter &&
    !isOwnerUsername(auth.username) &&
    !user?.disableYellowFilter;
  if (filter && isBlocked(query))
    return NextResponse.json(
      { results: [], hasMore: false, blocked: true },
      { headers },
    );
  try {
    const page = await browseEightMovie({
      query,
      cursor: params.get('cursor') || undefined,
      signal: request.signal,
    });
    if (filter)
      page.results = page.results.filter((item) => !shouldFilterItem(item));
    return NextResponse.json(page, { headers });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof EightMovieError
            ? error.message
            : '八影短劇暫時無法連線，請重試。',
      },
      {
        status: error instanceof EightMovieError ? error.status : 502,
        headers,
      },
    );
  }
}
