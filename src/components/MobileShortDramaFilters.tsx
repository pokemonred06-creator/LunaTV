'use client';

import { ChevronDown, ChevronRight, SlidersHorizontal, X } from 'lucide-react';
import {
  MouseEvent,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';

export type MobileFilterKey =
  | 'genre'
  | 'category_dim_theme'
  | 'category_dim_role'
  | 'category_dim_epoch'
  | 'sort'
  | 'gender'
  | 'online_time'
  | 'creation_status';
export interface MobileDramaFilter {
  type: MobileFilterKey;
  label: string;
  options: { id: string; label: string }[];
}

interface MobileShortDramaFiltersProps {
  filters: MobileDramaFilter[];
  filterQuery: string;
  loading: boolean;
  convert: (text: string) => string;
  onSelect: (key: MobileFilterKey, value: string) => void;
  onApply: (queryString: string) => void;
}

const keys: MobileFilterKey[] = [
  'genre',
  'category_dim_theme',
  'category_dim_role',
  'category_dim_epoch',
  'sort',
  'gender',
  'online_time',
  'creation_status',
];
const labels: Record<MobileFilterKey, string> = {
  genre: '類型',
  category_dim_theme: '主題',
  category_dim_role: '設定',
  category_dim_epoch: '背景',
  sort: '排序',
  gender: '受眾',
  online_time: '時間',
  creation_status: '狀態',
};

function canonicalQuery(raw: string): string {
  const source = new URLSearchParams(raw);
  const ordered = new URLSearchParams();
  for (const key of keys) {
    if (!source.has(key)) continue;
    const value = source.get(key) || '';
    if (key === 'genre') {
      if (value !== 'short_play') ordered.set(key, value);
    } else if (value && !(key === 'sort' && value === 'hot_score'))
      ordered.set(key, value);
  }
  return ordered.toString();
}

function changeQuery(raw: string, key: MobileFilterKey, value: string): string {
  const params = new URLSearchParams(raw);
  if (!value || (key === 'sort' && value === 'hot_score')) params.delete(key);
  else params.set(key, value);
  return canonicalQuery(params.toString());
}

function activeValue(params: URLSearchParams, key: MobileFilterKey): string {
  return (
    params.get(key) ??
    (key === 'genre' ? 'short_play' : key === 'sort' ? 'hot_score' : '')
  );
}

export default function MobileShortDramaFilters({
  filters,
  filterQuery,
  loading,
  convert,
  onSelect,
  onApply,
}: MobileShortDramaFiltersProps) {
  const [session, setSession] = useState<{
    context: string;
    draft: string;
  } | null>(null);
  const [expanded, setExpanded] = useState<MobileFilterKey | null>(null);
  const [searches, setSearches] = useState<
    Partial<Record<MobileFilterKey, string>>
  >({});
  const opener = useRef<HTMLButtonElement | null>(null);
  const closeButton = useRef<HTMLButtonElement | null>(null);
  const dialog = useRef<HTMLDivElement | null>(null);
  const restoreOnClose = useRef(false);
  const id = useId();
  const params = new URLSearchParams(filterQuery);
  const advanced = filters.filter((row) => row.type !== 'genre');
  const genre = filters.find((row) => row.type === 'genre');
  const theme = filters.find((row) => row.type === 'category_dim_theme');
  const active = advanced.flatMap((row) => {
    const value = activeValue(params, row.type);
    if (!value || (row.type === 'sort' && value === 'hot_score')) return [];
    return [
      {
        key: row.type,
        label: convert(
          row.options.find((option) => option.id === value)?.label || '已失效，請重選',
        ),
      },
    ];
  });
  const quickThemes = theme?.options.slice(0, 5) || [];
  const selectedTheme = theme?.options.find(
    (option) => option.id === activeValue(params, 'category_dim_theme'),
  );
  if (
    selectedTheme &&
    !quickThemes.some((option) => option.id === selectedTheme.id)
  )
    quickThemes.push(selectedTheme);
  const isOpen = session !== null && session.context === filterQuery;

  const close = useCallback((restore = true) => {
    restoreOnClose.current = restore;
    setSession(null);
  }, []);

  const open = (
    event: MouseEvent<HTMLButtonElement>,
    section?: MobileFilterKey,
  ) => {
    opener.current = event.currentTarget;
    restoreOnClose.current = false;
    setSearches({});
    setExpanded(section || advanced[0]?.type || null);
    setSession({ context: filterQuery, draft: canonicalQuery(filterQuery) });
  };

  useEffect(() => {
    // Discard drafts on back/forward or external URL changes, not option refresh.
    setSession((previous) =>
      previous && previous.context !== filterQuery ? null : previous,
    );
  }, [filterQuery]);

  useEffect(() => {
    if (!isOpen) return;
    const body = document.body;
    const html = document.documentElement;
    const saved = {
      position: body.style.position,
      top: body.style.top,
      left: body.style.left,
      right: body.style.right,
      width: body.style.width,
      overflow: body.style.overflow,
      paddingRight: body.style.paddingRight,
      htmlOverflow: html.style.overflow,
    };
    const x = window.scrollX,
      y = window.scrollY;
    const gap = html.clientWidth
      ? Math.max(0, window.innerWidth - html.clientWidth)
      : 0;
    body.style.position = 'fixed';
    body.style.top = `-${y}px`;
    body.style.left = `-${x}px`;
    body.style.right = '0';
    body.style.width = '100%';
    body.style.overflow = 'hidden';
    if (gap)
      body.style.paddingRight = `${(parseFloat(getComputedStyle(body).paddingRight) || 0) + gap}px`;
    html.style.overflow = 'hidden';
    closeButton.current?.focus();
    const focusable = () =>
      Array.from(
        dialog.current?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), select:not([disabled]), a[href], [tabindex="0"]',
        ) || [],
      ).filter((element) => element.tabIndex >= 0);
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        close();
      } else if (event.key === 'Tab') {
        const stops = focusable();
        const first = stops[0],
          last = stops[stops.length - 1];
        const outside = !dialog.current?.contains(document.activeElement);
        if (!first) {
          event.preventDefault();
          dialog.current?.focus();
        } else if (
          event.shiftKey &&
          (document.activeElement === first || outside)
        ) {
          event.preventDefault();
          last.focus();
        } else if (
          !event.shiftKey &&
          (document.activeElement === last || outside)
        ) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    const focusin = (event: FocusEvent) => {
      if (dialog.current && !dialog.current.contains(event.target as Node))
        closeButton.current?.focus();
    };
    document.addEventListener('keydown', keydown, true);
    document.addEventListener('focusin', focusin);
    return () => {
      document.removeEventListener('keydown', keydown, true);
      document.removeEventListener('focusin', focusin);
      body.style.position = saved.position;
      body.style.top = saved.top;
      body.style.left = saved.left;
      body.style.right = saved.right;
      body.style.width = saved.width;
      body.style.overflow = saved.overflow;
      body.style.paddingRight = saved.paddingRight;
      html.style.overflow = saved.htmlOverflow;
      // Changed-URL Apply and external navigation own their new focus/scroll.
      if (restoreOnClose.current) {
        if (window.scrollX !== x || window.scrollY !== y) window.scrollTo(x, y);
        if (opener.current?.isConnected) opener.current.focus();
      }
      restoreOnClose.current = false;
    };
  }, [isOpen, close]);

  const setDraft = (key: MobileFilterKey, value: string) =>
    setSession((previous) =>
      previous
        ? { ...previous, draft: changeQuery(previous.draft, key, value) }
        : previous,
    );
  const resetDraft = () => {
    const keep = new URLSearchParams();
    if (params.has('genre')) keep.set('genre', params.get('genre') || '');
    setSearches({});
    setSession((previous) =>
      previous
        ? { ...previous, draft: canonicalQuery(keep.toString()) }
        : previous,
    );
  };
  const apply = () => {
    if (!session) return;
    const next = canonicalQuery(session.draft);
    if (next === canonicalQuery(filterQuery)) {
      close();
      return;
    }
    close(false);
    onApply(next);
  };

  return (
    <section aria-label='短劇分類' className='mb-5 space-y-3'>
      {genre && (
        <div
          role='group'
          aria-label='類型'
          className='flex gap-2 overflow-x-auto overscroll-x-contain pb-1 scrollbar-hide'
        >
          {[{ id: '', label: '全部' }, ...genre.options].map((option) => (
            <button
              key={option.id}
              type='button'
              disabled={loading}
              aria-pressed={activeValue(params, 'genre') === option.id}
              onClick={() => onSelect('genre', option.id)}
              className={`min-h-11 shrink-0 rounded-full border px-4 text-sm font-semibold disabled:opacity-50 ${activeValue(params, 'genre') === option.id ? 'border-brand-600 bg-brand-600 text-white' : 'border-gray-200 bg-white text-gray-700 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200'}`}
            >
              {convert(option.label)}
            </button>
          ))}
        </div>
      )}
      <div className='flex items-center gap-2'>
        {theme && (
          <div
            role='group'
            aria-label='熱門主題'
            className='flex min-w-0 flex-1 gap-2 overflow-x-auto overscroll-x-contain pb-1 scrollbar-hide'
          >
            {[{ id: '', label: '全部主題' }, ...quickThemes].map((option) => (
              <button
                key={option.id}
                type='button'
                disabled={loading}
                aria-pressed={
                  activeValue(params, 'category_dim_theme') === option.id
                }
                onClick={() => onSelect('category_dim_theme', option.id)}
                className={`min-h-11 shrink-0 rounded-full px-3 text-sm disabled:opacity-50 ${activeValue(params, 'category_dim_theme') === option.id ? 'bg-brand-100 font-semibold text-brand-800 dark:bg-brand-900/50 dark:text-brand-200' : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300'}`}
              >
                {convert(option.label)}
              </button>
            ))}
          </div>
        )}
        {theme && (
          <button
            type='button'
            aria-label='更多主題'
            disabled={loading}
            onClick={(event) => open(event, 'category_dim_theme')}
            className='flex min-h-11 shrink-0 items-center gap-1 rounded-xl px-2 text-sm font-medium text-brand-700 disabled:opacity-50 dark:text-brand-300'
          >
            更多
            <ChevronRight className='h-4 w-4' aria-hidden='true' />
          </button>
        )}
        <button
          type='button'
          aria-label='開啟篩選'
          aria-describedby={`${id}-active-count`}
          disabled={loading || !advanced.length}
          onClick={(event) => open(event)}
          className='flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-brand-300 bg-white px-3 text-sm font-semibold text-brand-700 shadow-sm disabled:opacity-50 dark:border-brand-700 dark:bg-gray-900 dark:text-brand-300'
        >
          <SlidersHorizontal className='h-4 w-4' aria-hidden='true' />
          篩選
          {active.length > 0 && (
            <span
              aria-hidden='true'
              className='rounded-full bg-brand-600 px-1.5 text-xs leading-5 text-white'
            >
              {active.length}
            </span>
          )}
        </button>
        <span id={`${id}-active-count`} className='sr-only'>
          {active.length ? `已選 ${active.length} 項篩選` : '尚未選擇其他篩選'}
        </span>
      </div>
      {active.length > 0 && (
        <div
          role='group'
          aria-label='已選篩選'
          className='flex gap-2 overflow-x-auto overscroll-x-contain pb-1 scrollbar-hide'
        >
          {active.map((item) => (
            <button
              key={item.key}
              type='button'
              disabled={loading}
              aria-label={`移除${labels[item.key]}：${item.label}`}
              onClick={() =>
                onSelect(item.key, item.key === 'sort' ? 'hot_score' : '')
              }
              className='inline-flex min-h-11 max-w-[75vw] shrink-0 items-center gap-1 rounded-xl bg-brand-50 px-3 text-xs font-medium text-brand-800 disabled:opacity-50 dark:bg-brand-950/50 dark:text-brand-200'
            >
              <span className='truncate'>
                {labels[item.key]}：{item.label}
              </span>
              <X className='h-3.5 w-3.5 shrink-0' aria-hidden='true' />
            </button>
          ))}
        </div>
      )}

      {isOpen &&
        createPortal(
          <div className='fixed inset-0 z-1200 flex items-end justify-center'>
            <button
              type='button'
              tabIndex={-1}
              aria-label='關閉篩選背景'
              onClick={() => close()}
              className='absolute inset-0 touch-none bg-black/45 backdrop-blur-sm'
            />
            <div
              ref={dialog}
              role='dialog'
              aria-modal='true'
              aria-labelledby={`${id}-title`}
              aria-describedby={`${id}-description`}
              tabIndex={-1}
              className='relative flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl outline-none dark:bg-gray-900'
            >
              <header className='flex shrink-0 items-center justify-between gap-3 border-b border-gray-100 px-4 py-3 dark:border-gray-800'>
                <div>
                  <h2 id={`${id}-title`} className='text-lg font-bold'>
                    篩選短劇
                  </h2>
                  <p
                    id={`${id}-description`}
                    className='mt-0.5 text-xs text-gray-500 dark:text-gray-400'
                  >
                    選好後按套用，才會更新短劇列表。
                  </p>
                </div>
                <div className='flex items-center gap-1'>
                  <button
                    type='button'
                    onClick={resetDraft}
                    className='min-h-11 rounded-lg px-3 text-sm font-medium text-brand-700 dark:text-brand-300'
                  >
                    重設
                  </button>
                  <button
                    ref={closeButton}
                    type='button'
                    aria-label='關閉篩選'
                    onClick={() => close()}
                    className='flex min-h-11 min-w-11 items-center justify-center rounded-xl hover:bg-gray-100 dark:hover:bg-gray-800'
                  >
                    <X className='h-5 w-5' aria-hidden='true' />
                  </button>
                </div>
              </header>
              <div className='min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4'>
                {advanced.map((row) => {
                  const draftParams = new URLSearchParams(session.draft);
                  const value = activeValue(draftParams, row.type);
                  const chosen = row.options.find(
                    (option) => option.id === value,
                  );
                  const search = searches[row.type] || '';
                  const options = row.options.filter((option) =>
                    convert(option.label)
                      .toLocaleLowerCase()
                      .includes(convert(search.trim()).toLocaleLowerCase()),
                  );
                  return (
                    <section
                      key={row.type}
                      className='border-b border-gray-100 py-2 last:border-0 dark:border-gray-800'
                    >
                      <button
                        type='button'
                        aria-expanded={expanded === row.type}
                        aria-controls={`${id}-${row.type}`}
                        onClick={() =>
                          setExpanded((previous) =>
                            previous === row.type ? null : row.type,
                          )
                        }
                        className='flex min-h-12 w-full items-center justify-between gap-3 text-left'
                      >
                        <span className='text-sm font-semibold'>
                          {labels[row.type]}
                        </span>
                        <span className='ml-auto truncate text-xs text-gray-500 dark:text-gray-400'>
                          {chosen
                            ? convert(chosen.label)
                            : value
                              ? '已選分類'
                              : '全部'}
                        </span>
                        <ChevronDown
                          className={`h-4 w-4 shrink-0 text-gray-400 ${expanded === row.type ? 'rotate-180' : ''}`}
                          aria-hidden='true'
                        />
                      </button>
                      {expanded === row.type && (
                        <div id={`${id}-${row.type}`} className='pb-2'>
                          {row.options.length > 12 && (
                            <input
                              type='search'
                              aria-label={`搜尋${labels[row.type]}選項`}
                              value={search}
                              onChange={(event) =>
                                setSearches((previous) => ({
                                  ...previous,
                                  [row.type]: event.target.value,
                                }))
                              }
                              placeholder={`搜尋${labels[row.type]}選項`}
                              className='mb-3 min-h-11 w-full rounded-xl border border-gray-200 bg-gray-50 px-3 text-base outline-none focus:border-brand-500 dark:border-gray-700 dark:bg-gray-800'
                            />
                          )}
                          <div
                            role='group'
                            aria-label={`${labels[row.type]}選項`}
                            className='grid grid-cols-2 gap-2'
                          >
                            {row.type !== 'sort' && (
                              <button
                                type='button'
                                aria-pressed={value === ''}
                                onClick={() => setDraft(row.type, '')}
                                className={`min-h-11 rounded-xl border px-3 py-2 text-sm ${value === '' ? 'border-brand-500 bg-brand-50 font-semibold text-brand-800 dark:bg-brand-950 dark:text-brand-200' : 'border-gray-200 dark:border-gray-700'}`}
                              >
                                全部
                              </button>
                            )}
                            {options.map((option) => (
                              <button
                                key={option.id}
                                type='button'
                                aria-pressed={value === option.id}
                                onClick={() => setDraft(row.type, option.id)}
                                className={`min-h-11 rounded-xl border px-3 py-2 text-sm ${value === option.id ? 'border-brand-500 bg-brand-50 font-semibold text-brand-800 dark:bg-brand-950 dark:text-brand-200' : 'border-gray-200 dark:border-gray-700'}`}
                              >
                                {convert(option.label)}
                              </button>
                            ))}
                          </div>
                          {options.length === 0 && (
                            <p
                              role='status'
                              className='mt-3 text-sm text-gray-500'
                            >
                              沒有相符選項，已選條件不會改變。
                            </p>
                          )}
                        </div>
                      )}
                    </section>
                  );
                })}
              </div>
              <footer className='flex shrink-0 gap-3 border-t border-gray-100 bg-white px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] dark:border-gray-800 dark:bg-gray-900'>
                <button
                  type='button'
                  onClick={() => close()}
                  className='min-h-11 flex-1 rounded-xl border border-gray-200 text-sm font-semibold dark:border-gray-700'
                >
                  取消
                </button>
                <button
                  type='button'
                  onClick={apply}
                  className='min-h-11 flex-[2] rounded-xl bg-brand-600 text-sm font-semibold text-white'
                >
                  套用篩選
                </button>
              </footer>
            </div>
          </div>,
          document.body,
        )}
    </section>
  );
}
