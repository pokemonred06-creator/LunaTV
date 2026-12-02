'use client';

import { Search } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  FormEvent,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';

import { SHORT_DRAMA_SEARCH_SCOPE } from '@/lib/short-drama-search';
import { SearchResult } from '@/lib/types';

import { useLanguage } from '@/components/LanguageProvider';
import MobileShortDramaFilters from '@/components/MobileShortDramaFilters';
import PageLayout from '@/components/PageLayout';
import VideoCard from '@/components/VideoCard';

const filterKeys = [
  'genre',
  'category_dim_theme',
  'category_dim_role',
  'category_dim_epoch',
  'sort',
  'gender',
  'online_time',
  'creation_status',
] as const;
type FilterKey = (typeof filterKeys)[number];
interface DramaFilter {
  type: FilterKey;
  label: string;
  options: { id: string; label: string }[];
}
const filterLabels: Record<FilterKey, string> = {
  genre: '類型',
  category_dim_theme: '主題',
  category_dim_role: '設定',
  category_dim_epoch: '背景',
  sort: '排序',
  gender: '受眾',
  online_time: '時間',
  creation_status: '狀態',
};

function readFilters(value: unknown): DramaFilter[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((row) => {
    if (!row || !filterKeys.includes(row.type) || !Array.isArray(row.options))
      return [];
    const options = new Map<string, { id: string; label: string }>();
    for (const option of row.options) {
      if (
        typeof option?.id === 'string' &&
        option.id &&
        typeof option.label === 'string' &&
        option.label
      )
        options.set(option.id, { id: option.id, label: option.label });
    }
    return options.size
      ? [
          {
            type: row.type as FilterKey,
            label:
              typeof row.label === 'string'
                ? row.label
                : filterLabels[row.type as FilterKey],
            options: [...options.values()],
          },
        ]
      : [];
  });
}

function subscribeMobile(onChange: () => void) {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function')
    return () => {};
  const media = window.matchMedia('(max-width: 767px)');
  if (typeof media.addEventListener === 'function') {
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }
  media.addListener(onChange);
  return () => media.removeListener(onChange);
}

function mobileSnapshot() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(max-width: 767px)').matches
  );
}
const serverMobileSnapshot = () => false;

interface DramaPage {
  results: SearchResult[];
  hasMore: boolean;
  nextCursor?: string;
  filters?: DramaFilter[];
}

function ShortDramaContent() {
  const router = useRouter();
  const { convert } = useLanguage();
  const searchParams = useSearchParams();
  const query = (searchParams.get('q') || '').trim();
  // Preserve invalid/duplicate collection values so the API can reject bad links.
  const collectionValues = searchParams.getAll('collection');
  const hasCollection = collectionValues.length > 0;
  const isTinghuadao =
    collectionValues.length === 1 && collectionValues[0] === 'tinghuadao';
  const isEightMovie =
    collectionValues.length === 1 && collectionValues[0] === 'eightmovie';
  const collectionParams = new URLSearchParams();
  for (const value of collectionValues)
    collectionParams.append('collection', value);
  const collectionQuery = collectionParams.toString();
  const isMobile = useSyncExternalStore(
    subscribeMobile,
    mobileSnapshot,
    serverMobileSnapshot,
  );
  const filterQuery = useMemo(() => {
    if (query || hasCollection) return '';
    const params = new URLSearchParams();
    for (const key of filterKeys) {
      // An explicit genre= means all genres; an omitted genre means short_play.
      if (searchParams.has(key)) params.set(key, searchParams.get(key) || '');
    }
    return params.toString();
  }, [query, hasCollection, searchParams]);
  const browseParams = new URLSearchParams(filterQuery);
  const [draft, setDraft] = useState(query);
  const [items, setItems] = useState<SearchResult[]>([]);
  const [filters, setFilters] = useState<DramaFilter[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filterResetRequired, setFilterResetRequired] = useState(false);
  const [nextCursor, setNextCursor] = useState<string>();
  const [failedCursor, setFailedCursor] = useState<string>();
  const [hasMore, setHasMore] = useState(false);
  const [autoPaused, setAutoPaused] = useState(false);
  const activeRequest = useRef<AbortController | null>(null);
  const requestId = useRef(0);
  const filterGenre = useRef('short_play');
  const loadingRef = useRef(false);
  const itemsRef = useRef<SearchResult[]>([]);
  const pageContextRef = useRef<string | undefined>(undefined);
  const nextCursorRef = useRef<string | undefined>(undefined);
  const autoPausedRef = useRef(false);
  const loadMoreSentinel = useRef<HTMLDivElement | null>(null);
  const pageContext = `${collectionQuery}\0${query}\0${filterQuery}`;

  const load = useCallback(
    async (cursor?: string) => {
      // An observer can fire repeatedly before React commits loading=true.
      // Reject queued old cursors and never abort an in-flight next page.
      if (
        cursor &&
        (loadingRef.current ||
          pageContextRef.current !== pageContext ||
          cursor !== nextCursorRef.current)
      )
        return;
      loadingRef.current = true;
      activeRequest.current?.abort();
      const controller = new AbortController();
      activeRequest.current = controller;
      const id = ++requestId.current;
      setLoading(true);
      setError('');
      setFilterResetRequired(false);
      setFailedCursor(undefined);
      autoPausedRef.current = false;
      setAutoPaused(false);
      if (!cursor) {
        itemsRef.current = [];
        pageContextRef.current = undefined;
        nextCursorRef.current = undefined;
        setItems([]);
        setHasMore(false);
        setNextCursor(undefined);
        const genre =
          new URLSearchParams(filterQuery).get('genre') ?? 'short_play';
        if (genre !== filterGenre.current) {
          setFilters((previous) =>
            previous.filter((row) => row.type === 'genre'),
          );
          filterGenre.current = genre;
        }
      }

      const params = new URLSearchParams(filterQuery);
      for (const [key, value] of new URLSearchParams(collectionQuery))
        params.append(key, value);
      if (query) params.set('q', query);
      if (cursor) params.set('cursor', cursor);
      try {
        if (isEightMovie) params.delete('collection');
        const allSourcesSearch = Boolean(query && !hasCollection);
        if (allSourcesSearch) params.set('scope', SHORT_DRAMA_SEARCH_SCOPE);
        const endpoint = allSourcesSearch
          ? '/api/search'
          : isEightMovie
            ? '/api/eightmovie'
            : '/api/hongguo';
        const response = await fetch(`${endpoint}?${params}`, {
          signal: controller.signal,
          credentials: 'same-origin',
          cache: 'no-store',
        });
        const data = await response.json();
        if (controller.signal.aborted || id !== requestId.current) return;
        if (!response.ok) {
          if (data.code === 'FILTER_CONTEXT_CHANGED') {
            setFilters(readFilters(data.filters));
            setFilterResetRequired(true);
          }
          throw new Error(
            data.error ||
              (response.status === 503
                ? '短劇來源尚未連接，請稍後再試。'
                : '無法載入短劇，請稍後再試。'),
          );
        }
        if (!Array.isArray(data.results)) {
          throw new Error('短劇來源傳回了無效資料，請重試。');
        }
        if (controller.signal.aborted || id !== requestId.current) return;
        const page = data as DramaPage;
        if (!hasCollection && !query && Array.isArray(page.filters)) {
          setFilters(readFilters(page.filters));
        } else if (!cursor) {
          setFilters([]);
        }
        const previous = cursor ? itemsRef.current : [];
        const unique = new Map<string, SearchResult>();
        for (const item of [...previous, ...page.results]) {
          // IDs are strings: converting Hongguo's 19-digit IDs to Number loses precision.
          if (typeof item.id !== 'string' || !item.id) continue;
          const key = `${item.source}\0${item.id}`;
          if (!unique.has(key)) unique.set(key, item);
        }
        const merged = [...unique.values()];
        itemsRef.current = merged;
        pageContextRef.current = pageContext;
        setItems(merged);
        const next =
          typeof page.nextCursor === 'string' && page.nextCursor !== cursor
            ? page.nextCursor
            : undefined;
        setNextCursor(next);
        nextCursorRef.current = next;
        setHasMore(Boolean(page.hasMore && next));
        // A visible sentinel must not drain upstream through empty/duplicate pages.
        // Keep the manual fallback available so the viewer can try the next page.
        autoPausedRef.current = merged.length === previous.length;
        setAutoPaused(autoPausedRef.current);
      } catch (reason) {
        if (controller.signal.aborted || id !== requestId.current) return;
        autoPausedRef.current = true;
        setAutoPaused(true);
        setFailedCursor(cursor);
        setError(
          reason instanceof Error ? reason.message : '無法載入短劇，請重試。',
        );
      } finally {
        if (!controller.signal.aborted && id === requestId.current) {
          loadingRef.current = false;
          setLoading(false);
        }
      }
    },
    [
      query,
      collectionQuery,
      hasCollection,
      isEightMovie,
      filterQuery,
      pageContext,
    ],
  );

  useEffect(() => {
    setDraft(query);
    void load();
    return () => activeRequest.current?.abort();
  }, [query, load]);

  useEffect(() => {
    if (
      loading ||
      error ||
      autoPaused ||
      !hasMore ||
      !nextCursor ||
      !loadMoreSentinel.current ||
      typeof IntersectionObserver !== 'function'
    )
      return;
    let active = true;
    const observer = new IntersectionObserver(
      (entries) => {
        if (
          active &&
          !autoPausedRef.current &&
          entries.some((entry) => entry.isIntersecting)
        ) {
          void load(nextCursor);
        }
      },
      { rootMargin: '300px', threshold: 0 },
    );
    observer.observe(loadMoreSentinel.current);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [loading, error, autoPaused, hasMore, nextCursor, load]);

  const search = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = draft.trim();
    if (value === query) {
      void load();
      return;
    }
    const params = new URLSearchParams(collectionQuery);
    if (value) params.set('q', value);
    const suffix = params.toString();
    router.push(suffix ? `/short-drama?${suffix}` : '/short-drama');
  };

  const selectCollection = (next: '' | 'tinghuadao' | 'eightmovie') => {
    if (
      next
        ? collectionValues.length === 1 && collectionValues[0] === next
        : !hasCollection
    )
      return;
    const params = new URLSearchParams();
    if (next) params.set('collection', next);
    if (query) params.set('q', query);
    // Upstream genre/theme controls do not apply to a curated ID collection.
    const suffix = params.toString();
    router.push(suffix ? `/short-drama?${suffix}` : '/short-drama');
  };

  const browseHref = collectionQuery
    ? `/short-drama?${collectionQuery}`
    : '/short-drama';

  const selectFilter = (key: FilterKey, value: string) => {
    const params = new URLSearchParams(filterQuery);
    if (key === 'genre') {
      if (value === 'short_play') params.delete(key);
      else params.set(key, value);
      // Each genre has its own official selector panel and opaque tag IDs.
      for (const dependent of [
        'category_dim_theme',
        'category_dim_role',
        'category_dim_epoch',
        'creation_status',
      ])
        params.delete(dependent);
    } else if (value === '' || (key === 'sort' && value === 'hot_score')) {
      params.delete(key);
    } else {
      params.set(key, value);
    }
    const ordered = new URLSearchParams();
    for (const name of filterKeys)
      if (params.has(name)) ordered.set(name, params.get(name) || '');
    const suffix = ordered.toString();
    router.push(suffix ? `/short-drama?${suffix}` : '/short-drama');
  };

  const genreFilter = filters.find((row) => row.type === 'genre');
  const selectedGenre = browseParams.has('genre')
    ? browseParams.get('genre')
    : 'short_play';

  const applyFilters = (queryString: string) => {
    const source = new URLSearchParams(queryString);
    const ordered = new URLSearchParams();
    for (const key of filterKeys)
      if (source.has(key)) ordered.set(key, source.get(key) || '');
    const suffix = ordered.toString();
    router.push(suffix ? `/short-drama?${suffix}` : '/short-drama');
  };

  return (
    <PageLayout activePath='/short-drama'>
      <section className='px-4 py-6 pb-24 sm:px-10 sm:py-8'>
        <header className='mb-6 space-y-2 md:pr-44'>
          <h1 className='text-2xl font-bold text-gray-800 dark:text-gray-200 sm:text-3xl'>
            短劇
          </h1>
          <p className='text-sm text-gray-600 dark:text-gray-400'>
            瀏覽短劇片單，或跨來源搜尋想看的劇名。
          </p>
        </header>

        <div
          role='group'
          aria-label={convert('短劇片單')}
          className='mb-4 flex gap-2 overflow-x-auto overscroll-x-contain pb-1 scrollbar-hide'
        >
          {[
            { id: '' as const, label: '全部短劇' },
            { id: 'tinghuadao' as const, label: '聽花島精選' },
            { id: 'eightmovie' as const, label: '八影短劇' },
          ].map((scope) => (
            <button
              key={scope.id}
              type='button'
              aria-pressed={
                scope.id
                  ? collectionValues.length === 1 &&
                    collectionValues[0] === scope.id
                  : !hasCollection
              }
              onClick={() => selectCollection(scope.id)}
              className={`min-h-11 shrink-0 rounded-full border px-4 text-sm font-semibold ${(scope.id ? collectionValues.length === 1 && collectionValues[0] === scope.id : !hasCollection) ? 'border-brand-600 bg-brand-600 text-white' : 'border-gray-200 bg-white text-gray-700 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200'}`}
            >
              {convert(scope.label)}
            </button>
          ))}
        </div>

        {isEightMovie && (
          <p className='mb-4 text-sm text-gray-600 dark:text-gray-400'>
            {convert('八影短劇最新更新，使用獨立來源播放；搜尋僅限八影片庫。')}
          </p>
        )}
        {isTinghuadao && (
          <p className='mb-4 rounded-xl bg-brand-50 px-4 py-3 text-sm text-brand-900 dark:bg-brand-950/40 dark:text-brand-200'>
            {convert(
              '聽花島精選作品，使用紅果來源播放。片單為已核實精選，並非完整官方目錄。',
            )}
          </p>
        )}

        <form onSubmit={search} role='search' className='mb-6 flex gap-2'>
          <label htmlFor='short-drama-query' className='sr-only'>
            {isTinghuadao ? convert('搜尋聽花島精選作品') : '搜尋短劇'}
          </label>
          <input
            id='short-drama-query'
            type='search'
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={200}
            placeholder={
              isTinghuadao ? convert('搜尋聽花島精選作品') : '搜尋短劇名稱'
            }
            className='min-w-0 flex-1 rounded-xl border border-gray-200 bg-white/80 px-4 py-3 text-base outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 md:text-sm dark:border-gray-700 dark:bg-gray-800/60'
          />
          <button
            type='submit'
            className='flex shrink-0 items-center gap-2 rounded-xl bg-brand-600 px-4 py-3 text-sm font-semibold text-white hover:bg-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500'
          >
            <Search className='h-4 w-4' aria-hidden='true' />
            搜尋
          </button>
        </form>

        {!hasCollection &&
          !query &&
          filters.length > 0 &&
          (isMobile ? (
            <MobileShortDramaFilters
              filters={filters}
              filterQuery={filterQuery}
              loading={loading}
              convert={convert}
              onSelect={selectFilter}
              onApply={applyFilters}
            />
          ) : (
            <section
              aria-label='短劇分類'
              className='mb-6 rounded-2xl border border-gray-200 bg-white/60 p-4 dark:border-gray-700 dark:bg-gray-800/40'
            >
              <div className='mb-3 flex items-center justify-between gap-3'>
                <h2 className='text-sm font-semibold'>短劇分類</h2>
                <button
                  type='button'
                  disabled={loading || !filterQuery}
                  onClick={() => router.push('/short-drama')}
                  className='text-xs text-brand-600 hover:underline disabled:opacity-40 dark:text-brand-400'
                >
                  重設分類
                </button>
              </div>
              {genreFilter && (
                <div
                  role='group'
                  aria-label='類型'
                  className='mb-4 flex flex-wrap items-center gap-2'
                >
                  <span className='mr-1 text-xs font-medium text-gray-500 dark:text-gray-400'>
                    類型
                  </span>
                  {[{ id: '', label: '全部' }, ...genreFilter.options].map(
                    (option) => (
                      <button
                        key={option.id}
                        type='button'
                        aria-pressed={selectedGenre === option.id}
                        disabled={loading}
                        onClick={() => selectFilter('genre', option.id)}
                        className={`rounded-full px-3 py-1.5 text-sm disabled:opacity-50 ${
                          selectedGenre === option.id
                            ? 'bg-brand-600 font-semibold text-white'
                            : 'bg-gray-100 text-gray-700 hover:bg-brand-100 dark:bg-gray-700 dark:text-gray-200'
                        }`}
                      >
                        {convert(option.label)}
                      </button>
                    ),
                  )}
                </div>
              )}
              <div className='grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4'>
                {filters
                  .filter((row) => row.type !== 'genre')
                  .map((row) => (
                    <label
                      key={row.type}
                      htmlFor={`short-drama-${row.type}`}
                      className='flex min-w-0 flex-col gap-1 text-xs font-medium text-gray-600 dark:text-gray-300'
                    >
                      {filterLabels[row.type]}
                      <select
                        id={`short-drama-${row.type}`}
                        disabled={loading}
                        value={
                          browseParams.get(row.type) ??
                          (row.type === 'sort' ? 'hot_score' : '')
                        }
                        onChange={(event) =>
                          selectFilter(row.type, event.target.value)
                        }
                        className='w-full min-w-0 rounded-lg border border-gray-200 bg-white px-2 py-2 text-sm text-gray-800 outline-none focus:border-brand-500 disabled:opacity-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100'
                      >
                        {row.type !== 'sort' && <option value=''>全部</option>}
                        {row.options.map((option) => (
                          <option key={option.id} value={option.id}>
                            {convert(option.label)}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
              </div>
            </section>
          ))}

        {query && !hasCollection && (
          <p className='mb-4 text-xs text-gray-500 dark:text-gray-400'>
            關鍵字搜尋涵蓋可用來源，不套用分類篩選。返回瀏覽即可選擇子分類。
          </p>
        )}

        <div className='mb-4 flex items-center justify-between gap-3'>
          <h2 className='text-base font-semibold'>
            {query
              ? `${isTinghuadao ? `${convert('聽花島精選')}：` : ''}「${query}」的搜尋結果`
              : isTinghuadao
                ? convert('聽花島精選')
                : isEightMovie
                  ? convert('八影短劇')
                  : '探索短劇'}
          </h2>
          {query && (
            <button
              type='button'
              onClick={() => router.push(browseHref)}
              className='text-sm text-brand-600 hover:underline dark:text-brand-400'
            >
              返回瀏覽
            </button>
          )}
        </div>

        <div aria-live='polite' aria-atomic='true' className='mb-4 text-sm'>
          {loading ? (
            <p role='status' className='text-gray-500 dark:text-gray-400'>
              正在載入短劇…
            </p>
          ) : !error && items.length === 0 ? (
            <p className='rounded-xl bg-gray-100 p-5 text-gray-600 dark:bg-gray-800/60 dark:text-gray-400'>
              {query
                ? '沒有找到相符的短劇，請試試其他劇名。'
                : filterQuery
                  ? '沒有符合目前篩選條件的短劇，請調整或清除篩選。'
                  : '目前沒有可顯示的短劇。'}
            </p>
          ) : null}
        </div>

        {error && (
          <div
            role='alert'
            className='mb-6 rounded-xl border border-amber-300/60 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/30 dark:text-amber-200'
          >
            <p>{error}</p>
            {filterResetRequired && (
              <button
                type='button'
                onClick={() => router.push('/short-drama')}
                className='mr-4 mt-2 font-semibold underline underline-offset-4'
              >
                清除失效篩選
              </button>
            )}
            <button
              type='button'
              onClick={() => void load(failedCursor)}
              className='mt-2 font-semibold underline underline-offset-4'
            >
              重試
            </button>
          </div>
        )}

        <div
          aria-label='短劇列表'
          aria-busy={loading}
          className='grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6'
        >
          {items.map((item) => (
            <VideoCard
              key={`${item.source}:${item.id}`}
              id={item.id}
              source={item.source}
              source_name={item.source_name}
              title={item.title}
              poster={item.poster}
              episodes={item.episode_count ?? item.episodes.length}
              year={item.year}
              desc={item.desc}
              from='search'
            />
          ))}
        </div>

        {hasMore && !error && (
          <div className='mt-8 flex flex-col items-center gap-3'>
            <div
              ref={loadMoreSentinel}
              data-testid='short-drama-load-more-sentinel'
              aria-hidden='true'
              className='h-px w-full'
            />
            {autoPaused && !loading && (
              <p className='text-xs text-gray-500 dark:text-gray-400'>
                這一頁未有新增短劇，可點擊下方按鈕再試。
              </p>
            )}
            <button
              type='button'
              disabled={loading}
              onClick={() => void load(nextCursor)}
              className='rounded-xl border border-gray-200 bg-white/70 px-6 py-3 text-sm font-semibold hover:border-brand-500 disabled:cursor-wait disabled:opacity-50 dark:border-gray-700 dark:bg-gray-800/60'
            >
              {loading ? '正在載入…' : '載入更多'}
            </button>
          </div>
        )}
      </section>
    </PageLayout>
  );
}

export default function ShortDramaPage() {
  return (
    <Suspense>
      <ShortDramaContent />
    </Suspense>
  );
}
