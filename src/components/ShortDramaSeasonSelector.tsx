'use client';

import { useEffect, useMemo, useState } from 'react';

import type { HongguoSeason } from '@/lib/types';

import { useLanguage } from '@/components/LanguageProvider';

export interface ShortDramaSeasonContext {
  id: string;
  title: string;
  season_index?: number;
  is_multi_season?: boolean;
}

interface ShortDramaSeasonSelectorProps {
  // The parent retains the last authenticated official detail while switching
  // sources for the same drama, and clears it when another drama is opened.
  context: ShortDramaSeasonContext | null;
  currentSource: string;
  currentId: string;
  onSelect: (seriesId: string, title: string) => void;
}

interface CatalogState {
  id: string;
  status: 'loading' | 'ready' | 'error';
  items: HongguoSeason[];
}

function readCatalog(value: unknown, seriesId: string): HongguoSeason[] {
  if (!value || typeof value !== 'object') throw new Error('Invalid catalog');
  const data = value as { current_series_id?: unknown; items?: unknown };
  if (data.current_series_id !== seriesId || !Array.isArray(data.items))
    throw new Error('Invalid catalog');
  const items = new Map<string, HongguoSeason>();
  for (const raw of data.items) {
    if (!raw || typeof raw !== 'object') continue;
    const row = raw as Partial<HongguoSeason>;
    if (
      row.source !== 'hongguo' ||
      typeof row.id !== 'string' ||
      !/^\d{1,32}$/.test(row.id) ||
      /^0+$/.test(row.id) ||
      typeof row.title !== 'string' ||
      !row.title.trim()
    )
      continue;
    const seasonIndex =
      Number.isSafeInteger(row.season_index) && (row.season_index || 0) > 0
        ? row.season_index
        : undefined;
    items.set(row.id, {
      id: row.id,
      source: 'hongguo',
      title: row.title,
      poster: typeof row.poster === 'string' ? row.poster : '',
      label:
        typeof row.label === 'string' && row.label.trim()
          ? row.label
          : seasonIndex
            ? `第${seasonIndex}季`
            : row.title,
      subtitle: typeof row.subtitle === 'string' ? row.subtitle : '',
      ...(seasonIndex ? { season_index: seasonIndex } : {}),
      episode_count:
        Number.isSafeInteger(row.episode_count) && (row.episode_count || 0) > 0
          ? row.episode_count || 0
          : 0,
      // A trailer VID, title or episode count must never enable an upcoming or
      // explicitly unavailable season. Only the official playable flag does.
      playable: row.playable === true && row.upcoming !== true,
      upcoming: row.upcoming === true,
      is_current: row.is_current === true,
    });
  }
  return [...items.values()];
}

export default function ShortDramaSeasonSelector({
  context,
  currentSource,
  currentId,
  onSelect,
}: ShortDramaSeasonSelectorProps) {
  const { convert } = useLanguage();
  const [state, setState] = useState<CatalogState | null>(null);
  const [retry, setRetry] = useState(0);
  const seriesId = context?.id || '';

  useEffect(() => {
    if (!seriesId) {
      setState(null);
      return;
    }
    const controller = new AbortController();
    let active = true;
    const deadline = setTimeout(() => {
      if (active) {
        setState({ id: seriesId, status: 'error', items: [] });
        controller.abort();
      }
    }, 30_000);
    setState({ id: seriesId, status: 'loading', items: [] });
    void (async () => {
      try {
        const response = await fetch(
          `/api/hongguo/seasons?series_id=${encodeURIComponent(seriesId)}`,
          { signal: controller.signal, cache: 'no-store' },
        );
        if (!response.ok) throw new Error('Season request failed');
        const items = readCatalog(await response.json(), seriesId);
        if (active && !controller.signal.aborted)
          setState({ id: seriesId, status: 'ready', items });
      } catch {
        if (active && !controller.signal.aborted)
          setState({ id: seriesId, status: 'error', items: [] });
      } finally {
        clearTimeout(deadline);
      }
    })();
    return () => {
      active = false;
      clearTimeout(deadline);
      controller.abort();
    };
  }, [seriesId, retry]);

  const currentState = state?.id === seriesId ? state : null;
  const items = useMemo(() => {
    if (!context || currentState?.status !== 'ready') return [];
    const options = [...currentState.items];
    if (!options.some((item) => item.id === context.id)) {
      const seasonIndex =
        Number.isSafeInteger(context.season_index) &&
        (context.season_index || 0) > 0
          ? context.season_index
          : undefined;
      // The official selector can omit the already authenticated current
      // detail. Preserve that known entry, without inventing a first season.
      options.push({
        id: context.id,
        source: 'hongguo',
        title: context.title,
        poster: '',
        label: seasonIndex ? `第${seasonIndex}季` : '目前這一季',
        subtitle: '',
        ...(seasonIndex ? { season_index: seasonIndex } : {}),
        episode_count: 0,
        playable: true,
        upcoming: false,
        is_current: true,
      });
    }
    return options;
  }, [context, currentState]);

  if (!context) return null;
  if (!currentState || currentState.status === 'loading')
    return (
      <p
        role='status'
        className='mb-3 px-1 text-sm text-gray-500 dark:text-gray-400'
      >
        {convert('正在讀取官方分季…')}
      </p>
    );
  if (currentState.status === 'error')
    return (
      <div
        role='alert'
        className='mb-3 flex flex-wrap items-center gap-3 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-200'
      >
        <p>{convert('未能讀取官方分季，仍可繼續播放目前劇集。')}</p>
        <button
          type='button'
          onClick={() => setRetry((value) => value + 1)}
          className='min-h-11 rounded-lg px-3 font-semibold underline underline-offset-4'
        >
          {convert('重試分季')}
        </button>
      </div>
    );

  const hasSeasons =
    items.length > 1 ||
    context.is_multi_season === true ||
    (context.season_index || 0) > 1 ||
    items.some((item) => item.upcoming);
  const onlyCatalogItem =
    currentState.items.length === 1 ? currentState.items[0] : undefined;
  // The core omits a false is_multi_season field. A successful official
  // selector containing only the current ID establishes one known season;
  // an empty catalog/current-detail fallback does not. Never override explicit
  // multi-season or later-season metadata, and never invent a season number.
  const confirmedSingleSeason =
    onlyCatalogItem?.id === context.id &&
    !onlyCatalogItem.upcoming &&
    context.is_multi_season !== true &&
    (context.season_index === undefined || context.season_index === 1) &&
    (onlyCatalogItem.season_index === undefined ||
      onlyCatalogItem.season_index === 1);
  if (!hasSeasons && !confirmedSingleSeason) return null;

  return (
    <section
      aria-label={convert('官方分季')}
      className='mb-4 rounded-xl border border-gray-200 bg-white/60 px-3 py-3 dark:border-gray-700 dark:bg-gray-900/40'
    >
      <div className='mb-2 flex flex-wrap items-baseline justify-between gap-1 px-1'>
        <h2 className='text-sm font-semibold'>{convert('官方分季')}</h2>
        <p className='text-xs text-gray-500 dark:text-gray-400'>
          {confirmedSingleSeason
            ? convert('共1季')
            : convert('切換分季會使用官方來源，各季集數獨立。')}
        </p>
      </div>
      <div
        role='group'
        aria-label={convert('官方季度')}
        className='flex gap-2 overflow-x-auto overscroll-x-contain pb-1 scrollbar-hide'
      >
        {items.map((item) => {
          const selected = currentSource === 'hongguo' && currentId === item.id;
          const unavailable = item.upcoming || !item.playable;
          const status = item.upcoming
            ? convert('即將推出')
            : !item.playable
              ? convert('暫未提供播放')
              : '';
          return (
            <button
              key={item.id}
              type='button'
              disabled={unavailable}
              aria-pressed={selected}
              aria-label={`${convert(item.label)}${status ? `：${status}` : ''}`}
              title={convert(item.title)}
              onClick={() => {
                if (!selected && !unavailable) onSelect(item.id, item.title);
              }}
              className={`min-h-11 min-w-20 shrink-0 rounded-xl border px-4 py-2 text-left text-sm disabled:cursor-not-allowed disabled:opacity-50 ${selected ? 'border-brand-600 bg-brand-600 text-white' : 'border-gray-200 bg-white text-gray-700 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200'}`}
            >
              <span className='block whitespace-nowrap font-semibold'>
                {convert(item.label)}
              </span>
              {(status || item.subtitle) && (
                <span
                  className={`mt-0.5 block max-w-48 truncate text-xs ${selected ? 'text-white/80' : 'text-gray-500 dark:text-gray-400'}`}
                >
                  {status || convert(item.subtitle)}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
