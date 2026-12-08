'use client';

import dynamic from 'next/dynamic';
import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';

import type { Intensity, Season } from './SeasonalEffects';

const SeasonalEffects = dynamic(
  () => import('./SeasonalEffects').then((mod) => mod.SeasonalEffects),
  { ssr: false },
);

export interface SeasonalEffectsInitialConfig {
  enabled?: boolean;
  season?: Season;
  intensity?: Intensity;
}

interface SeasonalEffectsContextType {
  enabled: boolean;
  season: Season;
  intensity: Intensity;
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
  const [enabled, setEnabled] = useState(initialConfig?.enabled ?? false);
  const [season, setSeason] = useState<Season>(initialConfig?.season ?? 'auto');
  const [intensity, setIntensity] = useState<Intensity>(
    initialConfig?.intensity ?? 'normal',
  );
  const [loading, setLoading] = useState(!initialConfig);
  const [mounted, setMounted] = useState(false);
  const [backgroundImage, setBackgroundImage] = useState<string | null>(null);

  // Sync from server-provided initial config or fall back to endpoint when omitted.
  useEffect(() => {
    if (initialConfig) {
      setEnabled(initialConfig.enabled ?? false);
      setSeason(initialConfig.season ?? 'auto');
      setIntensity(initialConfig.intensity ?? 'normal');
      setLoading(false);
      setMounted(true);
      return;
    }

    const fetchConfig = async () => {
      try {
        const response = await fetch('/api/seasonal-effects');
        if (response.ok) {
          const config = await response.json();
          setEnabled(config.enabled ?? false);
          setSeason(config.season ?? 'auto');
          setIntensity(config.intensity ?? 'normal');
        }
      } catch (error) {
        console.warn('Failed to fetch seasonal effects config:', error);
      } finally {
        setLoading(false);
        setMounted(true);
      }
    };

    fetchConfig();
  }, [initialConfig]);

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

  return (
    <SeasonalEffectsContext.Provider
      value={{
        enabled,
        season,
        intensity,
        loading,
        getCurrentSeasonName,
        backgroundImage,
        setBackgroundImage,
      }}
    >
      {children}
      {mounted && enabled && season !== 'off' && (
        <SeasonalEffects
          season={season}
          intensity={intensity}
          enabled={enabled}
          backgroundImageUrl={backgroundImage || undefined}
        />
      )}
    </SeasonalEffectsContext.Provider>
  );
};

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
