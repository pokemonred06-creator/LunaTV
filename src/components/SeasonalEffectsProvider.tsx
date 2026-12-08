'use client';

import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

import {
  type FestivalDefinition,
  type FestivalMode,
  type FestivalScope,
  isFestivalId,
  resolveActiveFestival,
  type UiDecorationLevel,
} from '@/lib/festivals';

import type { Intensity, Season } from './SeasonalEffects';

const SeasonalEffects = dynamic(
  () => import('./SeasonalEffects').then((mod) => mod.SeasonalEffects),
  { ssr: false },
);

const USER_FESTIVAL_OPT_OUT_KEY = 'luna_festival_decor_disabled';
const USER_FESTIVAL_PREVIEW_KEY = 'luna_festival_preview';

export interface SeasonalEffectsInitialConfig {
  enabled?: boolean;
  season?: Season;
  intensity?: Intensity;
  festivalsEnabled?: boolean;
  festivalMode?: FestivalMode;
  festivalScope?: FestivalScope;
  uiDecorationLevel?: UiDecorationLevel;
}

interface SeasonalEffectsContextType {
  enabled: boolean;
  season: Season;
  intensity: Intensity;
  festivalsEnabled: boolean;
  festivalMode: FestivalMode;
  festivalScope: FestivalScope;
  decorationLevel: UiDecorationLevel;
  activeFestival: FestivalDefinition | null;
  userFestivalOptOut: boolean;
  setUserFestivalOptOut: (disabled: boolean) => void;
  isPlayerRoute: boolean;
  mounted: boolean;
  loading: boolean;
  getCurrentSeasonName: () => string;
  backgroundImage: string | null;
  setBackgroundImage: (url: string | null) => void;
}

const SeasonalEffectsContext = createContext<
  SeasonalEffectsContextType | undefined
>(undefined);

const seasonNames: Record<Season, string> = {
  spring: '春季 🌸',
  summer: '夏季 ⛈️',
  autumn: '秋季 🍁',
  winter: '冬季 ❄️',
  auto: '自动',
  off: '关闭',
};

export const SeasonalEffectsProvider: React.FC<{
  children: ReactNode;
  initialConfig?: SeasonalEffectsInitialConfig;
}> = ({ children, initialConfig }) => {
  const pathname = usePathname();
  const [enabled, setEnabled] = useState(initialConfig?.enabled ?? false);
  const [season, setSeason] = useState<Season>(initialConfig?.season ?? 'auto');
  const [intensity, setIntensity] = useState<Intensity>(
    initialConfig?.intensity ?? 'normal',
  );
  const [festivalsEnabled, setFestivalsEnabled] = useState<boolean>(
    initialConfig?.festivalsEnabled ?? true,
  );
  const [festivalMode, setFestivalMode] = useState<FestivalMode>(
    initialConfig?.festivalMode ?? 'auto',
  );
  const [festivalScope, setFestivalScope] = useState<FestivalScope>(
    initialConfig?.festivalScope ?? 'all',
  );
  const [decorationLevel, setDecorationLevel] = useState<UiDecorationLevel>(
    initialConfig?.uiDecorationLevel ?? 'standard',
  );
  const [userFestivalOptOut, setUserFestivalOptOutState] = useState(false);
  const [previewOverride, setPreviewOverride] = useState<string | null>(null);
  const [loading, setLoading] = useState(!initialConfig);
  const [mounted, setMounted] = useState(false);
  const [backgroundImage, setBackgroundImage] = useState<string | null>(null);

  const isPlayerRoute =
    pathname === '/play' ||
    Boolean(pathname?.startsWith('/play/')) ||
    pathname === '/live' ||
    Boolean(pathname?.startsWith('/live/'));

  // Sync URL ?festival= override & viewer local preference after hydration
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const savedOptOut =
        localStorage.getItem(USER_FESTIVAL_OPT_OUT_KEY) === 'true';
      setUserFestivalOptOutState(savedOptOut);
    } catch {
      // Ignore storage failures
    }

    const syncQuery = () => {
      const params = new URLSearchParams(window.location.search);
      const val = params.get('festival');
      if (val === 'auto' || val === 'clear') {
        try {
          sessionStorage.removeItem(USER_FESTIVAL_PREVIEW_KEY);
        } catch {
          // Ignore storage failures
        }
        setPreviewOverride(null);
      } else if (val === 'off') {
        try {
          sessionStorage.removeItem(USER_FESTIVAL_PREVIEW_KEY);
        } catch {
          // Ignore storage failures
        }
        setPreviewOverride('off');
      } else if (val && isFestivalId(val)) {
        try {
          sessionStorage.setItem(USER_FESTIVAL_PREVIEW_KEY, val);
        } catch {
          // Ignore storage failures
        }
        setPreviewOverride(val);
      } else {
        let saved: string | null = null;
        try {
          saved = sessionStorage.getItem(USER_FESTIVAL_PREVIEW_KEY);
        } catch {
          // Ignore storage failures
        }
        setPreviewOverride(saved && isFestivalId(saved) ? saved : null);
      }
    };

    syncQuery();
    window.addEventListener('popstate', syncQuery);
    return () => window.removeEventListener('popstate', syncQuery);
  }, [pathname]);

  const fetchConfig = useCallback(async () => {
    try {
      const response = await fetch('/api/seasonal-effects', {
        cache: 'no-store',
      });
      if (response.ok) {
        const config = await response.json();
        setEnabled(config.enabled ?? false);
        setSeason(config.season ?? 'auto');
        setIntensity(config.intensity ?? 'normal');
        setFestivalsEnabled(config.festivalsEnabled ?? true);
        setFestivalMode(config.festivalMode ?? 'auto');
        setFestivalScope(config.festivalScope ?? 'all');
        setDecorationLevel(config.uiDecorationLevel ?? 'standard');
      }
    } catch (error) {
      console.warn('Failed to fetch seasonal effects config:', error);
    } finally {
      setLoading(false);
      setMounted(true);
    }
  }, []);

  // Sync from server-provided initial config or fall back to endpoint when omitted.
  useEffect(() => {
    if (initialConfig) {
      setEnabled(initialConfig.enabled ?? false);
      setSeason(initialConfig.season ?? 'auto');
      setIntensity(initialConfig.intensity ?? 'normal');
      setFestivalsEnabled(initialConfig.festivalsEnabled ?? true);
      setFestivalMode(initialConfig.festivalMode ?? 'auto');
      setFestivalScope(initialConfig.festivalScope ?? 'all');
      setDecorationLevel(initialConfig.uiDecorationLevel ?? 'standard');
      setLoading(false);
      setMounted(true);
    } else {
      fetchConfig();
    }

    if (typeof window === 'undefined') return;
    const handleConfigUpdate = () => {
      void fetchConfig();
    };
    window.addEventListener('seasonal-effects-updated', handleConfigUpdate);
    return () =>
      window.removeEventListener(
        'seasonal-effects-updated',
        handleConfigUpdate,
      );
  }, [initialConfig, fetchConfig]);

  const setUserFestivalOptOut = useCallback((disabled: boolean) => {
    setUserFestivalOptOutState(disabled);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(
          USER_FESTIVAL_OPT_OUT_KEY,
          disabled ? 'true' : 'false',
        );
      } catch {
        // Ignore storage failures
      }
    }
  }, []);

  const activeFestival = useMemo(() => {
    if (!mounted) return null;
    if (userFestivalOptOut && !previewOverride) {
      return null;
    }
    return resolveActiveFestival({
      enabled,
      festivalsEnabled,
      mode: festivalMode,
      scope: festivalScope,
      previewOverride,
    });
  }, [
    mounted,
    userFestivalOptOut,
    previewOverride,
    enabled,
    festivalsEnabled,
    festivalMode,
    festivalScope,
  ]);

  // Synchronize CSS custom-property theme and decoration-level attributes on <html>
  useEffect(() => {
    if (typeof document === 'undefined' || !mounted) return;
    const root = document.documentElement;
    if (activeFestival) {
      root.dataset.festival = activeFestival.id;
      root.dataset.decorationLevel = decorationLevel;
    } else {
      delete root.dataset.festival;
      delete root.dataset.decorationLevel;
    }
    delete root.dataset.festivalSuppressed;
  }, [activeFestival, decorationLevel, mounted]);

  const getCurrentSeasonName = useCallback(() => {
    if (season === 'auto') {
      const month = new Date().getMonth() + 1;
      if (month >= 3 && month <= 5) return seasonNames.spring;
      if (month >= 6 && month <= 8) return seasonNames.summer;
      if (month >= 9 && month <= 11) return seasonNames.autumn;
      return seasonNames.winter;
    }
    return seasonNames[season];
  }, [season]);

  const shouldMountEffectsCanvas =
    mounted && ((enabled && season !== 'off') || activeFestival !== null);

  return (
    <SeasonalEffectsContext.Provider
      value={{
        enabled,
        season,
        intensity,
        festivalsEnabled,
        festivalMode,
        festivalScope,
        decorationLevel,
        activeFestival,
        userFestivalOptOut,
        setUserFestivalOptOut,
        isPlayerRoute,
        mounted,
        loading,
        getCurrentSeasonName,
        backgroundImage,
        setBackgroundImage,
      }}
    >
      {children}
      {shouldMountEffectsCanvas && (
        <SeasonalEffects
          season={enabled ? season : 'off'}
          intensity={intensity}
          enabled={true}
          activeFestival={activeFestival}
          decorationLevel={decorationLevel}
          isPlayerRoute={isPlayerRoute}
          backgroundImageUrl={backgroundImage || undefined}
        />
      )}
    </SeasonalEffectsContext.Provider>
  );
};

export const useOptionalSeasonalEffects = () =>
  useContext(SeasonalEffectsContext);

export const useSeasonalEffects = () => {
  const context = useContext(SeasonalEffectsContext);
  if (context === undefined) {
    throw new Error(
      'useSeasonalEffects must be used within a SeasonalEffectsProvider',
    );
  }
  return context;
};

// Export season options for admin settings UI
export const seasonOptions: { value: Season; label: string }[] = [
  { value: 'auto', label: '自动（根据月份）' },
  { value: 'spring', label: '春季 - 樱花蝴蝶 🌸🦋' },
  { value: 'summer', label: '夏季 - 暴雨闪电 ⛈️💧' },
  { value: 'autumn', label: '秋季 - 红枫落叶 🍁🍂' },
  { value: 'winter', label: '冬季 - 雪花飘落 ❄️' },
  { value: 'off', label: '关闭效果' },
];

export const intensityOptions: { value: Intensity; label: string }[] = [
  { value: 'light', label: '轻柔' },
  { value: 'normal', label: '正常' },
  { value: 'heavy', label: '浓密' },
];
