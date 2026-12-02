import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth/server';
import { isOwnerUsername } from '@/lib/auth/shared';
import { getAvailableApiSites, getConfig } from '@/lib/config';
import { browseHongguo, HongguoError, validHongguoFilter } from '@/lib/hongguo';
import { HONGGUO_API, HONGGUO_SOURCE_KEY } from '@/lib/hongguo-source';
import { browseTinghuadaoCollection, validShortDramaCollection } from '@/lib/tinghuadao';
import { converter, isBlocked, shouldFilterItem } from '@/lib/yellow-filter';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };

export async function GET(request: NextRequest) {
  const auth = await getAuthInfoFromCookie(request);
  if (!auth?.username) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers });
  const sites = await getAvailableApiSites(auth.username);
  if (!sites.some((site) => site.key === HONGGUO_SOURCE_KEY && site.api === HONGGUO_API))
    return NextResponse.json({ error: '短劇服務未啟用或此帳號沒有存取權限。' }, { status: 403, headers });
  const params = request.nextUrl.searchParams;
  const collection = params.get('collection');
  if (params.has('collection') && (params.getAll('collection').length !== 1 || !validShortDramaCollection(collection)))
    return NextResponse.json({ error: '無效的短劇精選目錄' }, { status: 400, headers });
  if (collection && (params.getAll('q').length > 1 || params.getAll('cursor').length > 1))
    return NextResponse.json({ error: '無效的精選搜尋或分頁參數' }, { status: 400, headers });
  const categoryFilters: Record<string, string> = {};
  for (const [key, value] of params) {
    if (key === 'q' || key === 'cursor' || key === 'collection') continue;
    if (collection || !validHongguoFilter(key, value) || params.getAll(key).length !== 1)
      return NextResponse.json({ error: '無效的分類篩選' }, { status: 400, headers });
    categoryFilters[key] = value;
  }
  const rawQuery = params.get('q')?.trim() ?? '';
  if (rawQuery.length > 200) return NextResponse.json({ error: '搜尋字詞過長' }, { status: 400, headers });
  const query = converter(rawQuery);
  const config = await getConfig();
  const user = config.UserConfig.Users.find((item) => item.username === auth.username);
  const filter = !config.SiteConfig.DisableYellowFilter && !isOwnerUsername(auth.username) && !user?.disableYellowFilter;
  if (filter && isBlocked(query)) return NextResponse.json({ results: [], hasMore: false, blocked: true }, { headers });
  try {
    const page = collection ? await browseTinghuadaoCollection({
      query, cursor: params.get('cursor') || undefined, signal: request.signal,
    }) : await browseHongguo({
      query, cursor: params.get('cursor') || undefined, signal: request.signal,
      ...(Object.keys(categoryFilters).length ? { filters: categoryFilters } : {}),
    });
    if (filter) page.results = page.results.filter((item) => !shouldFilterItem(item));
    return NextResponse.json(page, { headers });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof HongguoError ? error.message : '短劇服務暫時無法連線，請重試。',
        ...(error instanceof HongguoError && error.code === 'FILTER_CONTEXT_CHANGED'
          ? { code: error.code, filters: error.filters || [] } : {}) },
      { status: error instanceof HongguoError ? error.status : 502, headers },
    );
  }
}
