/* eslint-disable @typescript-eslint/no-explicit-any */
'use client';

import Hls from 'hls.js';
type HlsType = any;

declare global {
  interface Window {
    Hls: any;
    flvjs: any;
    mpegts: any;
  }
}
import type { CSSProperties, MutableRefObject } from 'react';
import { useCallback, useEffect, useLayoutEffect,useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import videojs from 'video.js';
import Player from 'video.js/dist/types/player';

import { EPISODE_HANDOFF_GRACE_MS, playToFirstEpisodeFrame } from '@/lib/episode-handoff';
import { createEpisodeSlide, EpisodePreview, EpisodeSlide } from '@/lib/episode-slide';
import { needsLiveCodecCompatibility } from '@/lib/live-codec';
import { remoteLog } from '@/lib/logger';
import {
  getFullscreenRotation,
  getPlayerPosition,
  getPlayerSeekDelta,
  getVideoOrientation,
  getVisiblePlayerViewport,
  PortraitFitMode,
} from '@/lib/player-fullscreen';
import { installPlayerSubtitle } from '@/lib/player-subtitles';
import { createVideoMetadataOwner, VideoMetadataOwner } from '@/lib/player-video-metadata';
import { readPlayerViewport, subscribePlayerViewport } from '@/lib/player-viewport';
import { useMobileUi } from '@/lib/use-mobile-ui';

import { useLanguage } from '@/components/LanguageProvider';

// --- Types ---
interface VideoJsPlayerProps {
  url: string;
  subtitleUrl?: string;
  type?: string;
  poster?: string;
  autoPlay?: boolean;
  onReady?: (player: Player) => void;
  onTimeUpdate?: (currentTime: number, duration: number) => void;
  onEnded?: () => void;
  onError?: (error: unknown) => void;
  onPlay?: () => void;
  onPause?: () => void;
  onLoadedMetadata?: () => void;
  onVideoDimensionsChange?: (width: number, height: number, sourceUrl: string) => void;
  onNextEpisode?: () => void;
  onSwipeEpisode?: (step: -1 | 1) => void;
  getSwipePreview?: (step: -1 | 1) => EpisodePreview | null;
  hasNextEpisode?: boolean;
  skipIntroTime?: number;
  skipOutroTime?: number;
  enableSkip?: boolean;
  customHlsLoaderFactory?: any;
  className?: string;
  debug?: boolean;
  seriesId?: string;
  isLive?: boolean;
  shortDrama?: boolean;
  nextEpisodeUrl?: string;
  getNextEpisodePreparation?: () => Promise<void> | undefined;
  onPreloadedAdvance?: (url: string) => boolean;
  videoJsOptions?: any;
  reloadTrigger?: number;
}

interface VideoJsPlayerInstance extends Player {
  // Relaxed type to avoid conflicts with base Player interface
  tech(safety?: boolean): any;
}

interface StandbyEpisode {
  url: string;
  finalUrl: string;
  player: VideoJsPlayerInstance;
  controller: AbortController;
  hls?: Hls;
}

function playerVideo(player: VideoJsPlayerInstance): HTMLVideoElement | null {
  const tech = player.tech?.(true)?.el?.();
  return tech instanceof HTMLVideoElement ? tech : player.el()?.querySelector('video') ?? null;
}

function withReloadTrigger(url: string, trigger: number) {
  return url && trigger > 0 ? `${url}${url.includes('?') ? '&' : '?'}t=${trigger}` : url;
}

function isHlsSource(url: string, type = '') {
  return type.toLowerCase().includes('mpegurl') || url.includes('/api/proxy/m3u8') ||
    /\.m3u8(?:\?|$)/i.test(url);
}

const playbackSpeeds = [0.5, 0.75, 1, 1.25, 1.5, 2];
const episodePreloadLeadSeconds = 60;

interface PlaybackTelemetryPayload {
  event:
    | 'session_start'
    | 'startup_complete'
    | 'rebuffer_start'
    | 'rebuffer_recover'
    | 'fatal_error'
    | 'session_end';
  sessionId: string;
  seriesId: string;
  isLive: boolean;
  url: string;
  startupMs?: number;
  stalls?: number;
  recoveries?: number;
  fatalErrors?: number;
  bufferAheadSec?: number;
  errorCode?: number;
  errorMessage?: string;
}

// --- Icons ---
const Icons = {
  Portrait: () => (
    <svg viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='1.8' style={{ width: '24px', height: '24px' }}>
      <rect x='8' y='2' width='10' height='18' rx='2' />
      <path d='M12 17h2M4 8v5a7 7 0 0 0 7 7M2 10l2-3 3 2' strokeLinecap='round' strokeLinejoin='round' />
    </svg>
  ),
  Play: () => (
    <svg
      viewBox='0 0 24 24'
      fill='currentColor'
      style={{ width: '32px', height: '32px' }}
    >
      <path d='M8 5v14l11-7z' />
    </svg>
  ),
  Pause: () => (
    <svg
      viewBox='0 0 24 24'
      fill='currentColor'
      style={{ width: '32px', height: '32px' }}
    >
      <path d='M6 19h4V5H6v14zm8-14v14h4V5h-4z' />
    </svg>
  ),
  Next: () => (
    <svg
      viewBox='0 0 24 24'
      fill='currentColor'
      style={{ width: '32px', height: '32px' }}
    >
      <path d='M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z' />
    </svg>
  ),
  Settings: () => (
    <svg
      viewBox='0 0 24 24'
      fill='currentColor'
      style={{ width: '24px', height: '24px' }}
    >
      <path d='M19.14 12.94c.04-.31.06-.63.06-.94 0-.31-.02-.63-.06-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z' />
    </svg>
  ),
  Maximize: () => (
    <svg
      viewBox='0 0 24 24'
      fill='currentColor'
      style={{ width: '24px', height: '24px' }}
    >
      <path d='M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z' />
    </svg>
  ),
  Minimize: () => (
    <svg
      viewBox='0 0 24 24'
      fill='currentColor'
      style={{ width: '24px', height: '24px' }}
    >
      <path d='M5 16h3v3h2v-5H5v2zm3-8H5v2h5V5H8v3zm6 11h2v-3h3v-2h-5v5zm2-11V5h-2v5h5V8h-3z' />
    </svg>
  ),
  Pip: () => (
    <svg
      viewBox='0 0 24 24'
      fill='currentColor'
      style={{ width: '24px', height: '24px' }}
    >
      <path d='M19 11h-8v6h8v-6zm4 8V4.98C23 3.88 22.1 3 21 3H3c-1.1 0-2 .88-2 1.98V19c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2zm-2 .02H3V4.97h18v14.05z' />
    </svg>
  ),
  Airplay: () => (
    <svg
      viewBox='0 0 24 24'
      fill='currentColor'
      style={{ width: '24px', height: '24px' }}
    >
      <path d='M6 22h12l-6-6-6 6zM21 3H3c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h4v-2H3V5h18v12h-4v2h4c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2z' />
    </svg>
  ),
  PageFullscreen: () => (
    <svg
      viewBox='0 0 24 24'
      fill='none'
      stroke='currentColor'
      strokeWidth='1.8'
      style={{ width: '24px', height: '24px' }}
      aria-hidden='true'
    >
      <rect x='2' y='3' width='20' height='18' rx='2' />
      <path d='M2 7h20M7 14v-3h3m7 3v3h-3' />
    </svg>
  ),
  Rotate: () => (
    <svg
      viewBox='0 0 24 24'
      fill='currentColor'
      style={{ width: '24px', height: '24px' }}
    >
      <path d='M7.11 8.53L5.7 7.11C4.8 8.27 4.24 9.61 4.07 11h2.02c.14-.87.49-1.72 1.02-2.47zM6.09 13H4.07c.17 1.39.72 2.73 1.62 3.89l1.41-1.42c-.52-.75-.87-1.59-1.01-2.47zm1.01 5.32c1.16.9 2.51 1.44 3.9 1.61V17.9c-.87-.15-1.71-.49-2.46-1.03L7.1 18.32zM13 4.07V1L8.45 5.55 13 10V6.09c2.84.48 5 2.94 5 5.91s-2.16 5.43-5 5.91v2.02c3.95-.49 7-3.85 7-7.93s-3.05-7.44-7-7.93z' />
    </svg>
  ),
  Info: () => (
    <svg
      viewBox='0 0 24 24'
      fill='currentColor'
      style={{ width: '24px', height: '24px' }}
    >
      <path d='M11 17h2v-6h-2v6zm1-15C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zM11 9h2V7h-2v2z' />
    </svg>
  ),
  Forward10: () => (
    <svg
      viewBox='0 0 24 24'
      fill='currentColor'
      style={{ width: '48px', height: '48px' }}
    >
      <path
        d='M12 2c5.52 0 10 4.48 10 10s-4.48 10-10 10-10-4.48-10-10S6.48 2 12 2zm0 18c4.41 0 8-3.59 8-8s-3.59-8-8-8-8 3.59-8 8 3.59 8 8 8zm1-5h-2v-2h2v2zm0-4h-2V7h2v4z'
        fill='none'
      />
      <path d='M10 8v8l6-4-6-4z' />
    </svg>
  ),
  Replay10: () => (
    <svg
      viewBox='0 0 24 24'
      fill='currentColor'
      style={{ width: '48px', height: '48px' }}
    >
      <path
        d='M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8-3.59 8 8 3.59 8 8 8zm-1-5h2v-2h-2v2zm0-4h2V7h-2v4z'
        fill='none'
      />
      <path d='M14 8v8l-6-4 6-4z' />
    </svg>
  ),
};

// --- Hooks ---

const useUnifiedSeek = (
  playerRef: MutableRefObject<VideoJsPlayerInstance | null>,
  setCurrentTime: (t: number) => void,
  setIsPaused: (p: boolean) => void,
  setSeekingTime: (t: number | null) => void,
) => {
  const seekRef = useRef({
    active: false,
    wasPlaying: false,
    showOverlay: false,
  });
  const rafRef = useRef<number | null>(null);
  const lastPreviewRef = useRef<number>(0);

  const begin = useCallback(
    (opts?: { showOverlay?: boolean }) => {
      if (seekRef.current.active) return;
      const player = playerRef.current;
      seekRef.current.active = true;
      seekRef.current.showOverlay = !!opts?.showOverlay;
      seekRef.current.wasPlaying = player ? !player.paused() : false;
      lastPreviewRef.current = player?.currentTime?.() ?? 0;
      if (seekRef.current.wasPlaying) {
        player?.pause();
        setIsPaused(true);
      }
    },
    [playerRef, setIsPaused],
  );

  const preview = useCallback(
    (time: number) => {
      lastPreviewRef.current = Number.isFinite(time) ? time : 0;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(() => {
        const p = playerRef.current;
        const d = p?.duration?.() ?? 0;
        const hasFiniteDuration = Number.isFinite(d) && d > 0;
        const safe = hasFiniteDuration
          ? Math.max(0, Math.min(d, lastPreviewRef.current))
          : Math.max(0, lastPreviewRef.current);

        setCurrentTime(safe);
        if (seekRef.current.showOverlay) setSeekingTime(safe);
        if (p && Number.isFinite(safe)) p.currentTime(safe);
      });
    },
    [playerRef, setCurrentTime, setSeekingTime],
  );

  const end = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    const player = playerRef.current;
    if (!seekRef.current.active) return;
    if (seekRef.current.showOverlay) setSeekingTime(null);

    if (player && Number.isFinite(lastPreviewRef.current))
      player.currentTime(lastPreviewRef.current);
    if (seekRef.current.wasPlaying) {
      player?.play()?.catch(() => player.trigger('useractive'));
      setIsPaused(false);
    }
    seekRef.current.active = false;
    seekRef.current.showOverlay = false;
  }, [playerRef, setIsPaused, setSeekingTime]);

  const cancel = useCallback(
    (opts?: { resume?: boolean }) => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (seekRef.current.showOverlay) setSeekingTime(null);
      if (
        opts?.resume &&
        seekRef.current.active &&
        seekRef.current.wasPlaying
      ) {
        playerRef.current?.play()?.catch(() => {});
        setIsPaused(false);
      }
      seekRef.current.active = false;
      seekRef.current.showOverlay = false;
    },
    [playerRef, setIsPaused, setSeekingTime],
  );

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);
  const isActive = useCallback(() => seekRef.current.active, []);

  return { begin, preview, end, cancel, isActive };
};

interface PlayerStatsSnapshot {
  resolution: string;
  viewport: string;
  connSpeed: string;
  currentBitrate: string;
  bufferHealth: string;
  bufferedRange: string;
  droppedFrames: string;
  playbackRate: string;
  streamMode: string;
  liveLatency: string;
  readyState: string;
  networkState: string;
  mimeType: string;
  techName: string;
  currentUrl: string;
}

const EMPTY_PLAYER_STATS: PlayerStatsSnapshot = {
  resolution: 'N/A',
  viewport: 'N/A',
  connSpeed: 'N/A',
  currentBitrate: 'N/A',
  bufferHealth: 'N/A',
  bufferedRange: 'N/A',
  droppedFrames: '0',
  playbackRate: '1.00x',
  streamMode: 'VOD',
  liveLatency: 'N/A',
  readyState: 'HAVE_NOTHING',
  networkState: 'IDLE',
  mimeType: 'N/A',
  techName: 'N/A',
  currentUrl: '',
};

const statsOverlayBaseStyle: CSSProperties = {
  position: 'absolute',
  background: 'rgba(0,0,0,0.8)',
  padding: 12,
  fontSize: 12,
  color: '#d1d5db',
  fontFamily: 'monospace',
  pointerEvents: 'auto',
  borderRadius: 8,
  backdropFilter: 'blur(6px)',
  border: '1px solid rgba(255,255,255,0.1)',
  zIndex: 50,
  userSelect: 'text',
  WebkitUserSelect: 'text',
  boxShadow: '0 12px 28px rgba(0,0,0,0.28)',
};

const statsHeaderStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 12,
};

const statsTitleStyle: CSSProperties = {
  fontSize: 11,
  letterSpacing: '0.12em',
  textTransform: 'uppercase',
  color: '#93c5fd',
};

const statsPanelButtonStyle: CSSProperties = {
  background: 'rgba(255,255,255,0.08)',
  color: '#e5e7eb',
  border: '1px solid rgba(255,255,255,0.12)',
  borderRadius: 999,
  padding: '2px 10px',
  fontSize: 11,
  cursor: 'pointer',
};

const statsGridStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'auto minmax(0, 1fr)',
  gap: '6px 12px',
  marginTop: 12,
  alignItems: 'baseline',
};

const statsLabelStyle: CSSProperties = {
  color: '#93c5fd',
  fontSize: 11,
  letterSpacing: '0.08em',
  textTransform: 'uppercase',
};

const statsValueStyle: CSSProperties = {
  minWidth: 0,
  color: '#f3f4f6',
  wordBreak: 'break-word',
};

const statsUrlStyle: CSSProperties = {
  marginTop: 12,
  paddingTop: 10,
  borderTop: '1px solid rgba(255,255,255,0.08)',
  whiteSpace: 'normal',
  wordBreak: 'break-all',
  lineHeight: 1.45,
};

const formatDimension = (width: number, height: number) => {
  if (!Number.isFinite(width) || !Number.isFinite(height)) return 'N/A';
  if (width <= 0 || height <= 0) return 'N/A';
  return `${Math.round(width)}x${Math.round(height)}`;
};

const formatBandwidth = (value: number) => {
  if (!Number.isFinite(value) || value <= 0) return 'N/A';
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(0)} Kbps`;
  return `${(value / 1024 / 1024).toFixed(2)} Mbps`;
};

const readBrowserDownlinkBps = () => {
  if (typeof navigator === 'undefined') return 0;
  const conn = (navigator as any).connection;
  const downlinkMbps = Number(conn?.downlink || 0);
  if (!Number.isFinite(downlinkMbps) || downlinkMbps <= 0) return 0;
  return downlinkMbps * 1024 * 1024;
};

const formatSeconds = (value: number) => {
  if (!Number.isFinite(value)) return 'N/A';
  return `${Math.max(0, value).toFixed(2)}s`;
};

const formatClock = (value: number) => {
  if (!Number.isFinite(value)) return 'N/A';
  const totalSeconds = Math.max(0, Math.floor(value));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(
      seconds,
    ).padStart(2, '0')}`;
  }

  return `${minutes}:${String(seconds).padStart(2, '0')}`;
};

const getReadyStateLabel = (value: number) => {
  switch (value) {
    case 0:
      return 'HAVE_NOTHING';
    case 1:
      return 'HAVE_METADATA';
    case 2:
      return 'HAVE_CURRENT_DATA';
    case 3:
      return 'HAVE_FUTURE_DATA';
    case 4:
      return 'HAVE_ENOUGH_DATA';
    default:
      return 'UNKNOWN';
  }
};

const getNetworkStateLabel = (value: number) => {
  switch (value) {
    case 0:
      return 'EMPTY';
    case 1:
      return 'IDLE';
    case 2:
      return 'LOADING';
    case 3:
      return 'NO_SOURCE';
    default:
      return 'UNKNOWN';
  }
};

const getDroppedFrames = (video: HTMLVideoElement) => {
  const playbackQuality = video.getVideoPlaybackQuality?.();
  if (Number.isFinite(playbackQuality?.droppedVideoFrames)) {
    return playbackQuality.droppedVideoFrames;
  }

  const webkitDroppedFrames = (video as any).webkitDroppedFrameCount;
  return Number.isFinite(webkitDroppedFrames) ? webkitDroppedFrames : 0;
};

const getBufferedMetrics = (video: HTMLVideoElement) => {
  const ranges = video.buffered;
  if (!ranges || ranges.length === 0) {
    return { bufferAhead: '0.00s', bufferedRange: 'N/A' };
  }

  const current = video.currentTime;
  let closestFutureRange: { start: number; end: number } | null = null;

  for (let i = 0; i < ranges.length; i += 1) {
    const start = ranges.start(i);
    const end = ranges.end(i);

    if (current >= start && current <= end) {
      return {
        bufferAhead: formatSeconds(end - current),
        bufferedRange: `${formatClock(start)}-${formatClock(end)}`,
      };
    }

    if (start > current && !closestFutureRange) {
      closestFutureRange = { start, end };
    }
  }

  if (closestFutureRange) {
    return {
      bufferAhead: '0.00s',
      bufferedRange: `${formatClock(closestFutureRange.start)}-${formatClock(
        closestFutureRange.end,
      )}`,
    };
  }

  const lastIndex = ranges.length - 1;
  const lastStart = ranges.start(lastIndex);
  const lastEnd = ranges.end(lastIndex);
  return {
    bufferAhead: formatSeconds(lastEnd - current),
    bufferedRange: `${formatClock(lastStart)}-${formatClock(lastEnd)}`,
  };
};

const getMimeType = (
  player: VideoJsPlayerInstance | null,
  tech: any,
  video: HTMLVideoElement | null,
  fallbackUrl?: string,
) => {
  const source = player?.currentSource?.() as
    { type?: string; src?: string } | undefined;
  const src =
    source?.src || video?.currentSrc || video?.src || fallbackUrl || '';
  const guessedType =
    src.includes('.m3u8') || src.includes('/api/proxy/m3u8')
      ? 'application/vnd.apple.mpegurl'
      : src.includes('.flv') || src.includes('/api/proxy/flv')
        ? 'video/x-flv'
        : src.includes('.mp4')
          ? 'video/mp4'
          : '';
  return (
    source?.type ||
    tech?.currentType_ ||
    video?.getAttribute('type') ||
    guessedType ||
    'N/A'
  );
};

const getTechName = (player: VideoJsPlayerInstance | null, tech: any) => {
  const rawName =
    tech?.name_ ||
    tech?.constructor?.name ||
    (player as any)?.techName_ ||
    ((window as any).__msePlayer ? 'MSEDirect' : null) ||
    'N/A';
  return String(rawName).replace(/Tech$/, '');
};

const arePlayerStatsEqual = (
  prev: PlayerStatsSnapshot,
  next: PlayerStatsSnapshot,
) =>
  prev.resolution === next.resolution &&
  prev.viewport === next.viewport &&
  prev.connSpeed === next.connSpeed &&
  prev.currentBitrate === next.currentBitrate &&
  prev.bufferHealth === next.bufferHealth &&
  prev.bufferedRange === next.bufferedRange &&
  prev.droppedFrames === next.droppedFrames &&
  prev.playbackRate === next.playbackRate &&
  prev.streamMode === next.streamMode &&
  prev.liveLatency === next.liveLatency &&
  prev.readyState === next.readyState &&
  prev.networkState === next.networkState &&
  prev.mimeType === next.mimeType &&
  prev.techName === next.techName &&
  prev.currentUrl === next.currentUrl;

const useStats = (
  playerRef: MutableRefObject<VideoJsPlayerInstance | null>,
  isLiveMode: boolean,
  enabled: boolean,
  sourceUrl: string,
) => {
  const resolveVideoElement = useCallback((player: VideoJsPlayerInstance) => {
    const techEl = player.tech?.(true)?.el?.();
    if (techEl instanceof HTMLVideoElement) return techEl;
    if (techEl && typeof (techEl as Element).querySelector === 'function') {
      const nestedVideo = (techEl as Element).querySelector('video');
      if (nestedVideo instanceof HTMLVideoElement) return nestedVideo;
    }
    const playerVideo = player.el?.()?.querySelector?.('video');
    if (playerVideo instanceof HTMLVideoElement) return playerVideo;
    return null;
  }, []);

  const resolveFallbackVideoElement = useCallback(() => {
    if (typeof document === 'undefined') return null;
    const fromPlayerContainer = document.querySelector(
      '.player-container video',
    );
    if (fromPlayerContainer instanceof HTMLVideoElement)
      return fromPlayerContainer;
    const anyVideo = document.querySelector('video');
    if (anyVideo instanceof HTMLVideoElement) return anyVideo;
    return null;
  }, []);

  const normalizeStreamUrl = useCallback((rawUrl: string) => {
    let value = (rawUrl || '').trim();
    if (!value) return '';

    const baseUrl =
      typeof window !== 'undefined' ? window.location.origin : undefined;
    for (let depth = 0; depth < 2; depth += 1) {
      try {
        const u = new URL(value, baseUrl);
        if (!u.pathname.startsWith('/api/proxy/')) return u.toString();
        const nested = u.searchParams.get('url');
        if (!nested) return value;
        value = nested.trim();
      } catch {
        return value;
      }
    }

    return value;
  }, []);

  const [stats, setStats] = useState<PlayerStatsSnapshot>(EMPTY_PLAYER_STATS);

  useEffect(() => {
    if (!enabled) return;

    const sampleStats = () => {
      const p = playerRef.current;
      const tech = p?.tech?.(true) as any;
      const v =
        (p ? resolveVideoElement(p) : null) || resolveFallbackVideoElement();
      if (!v) return;

      let bw = 0;
      let playingBitrate = 0;
      if (tech && tech.vhs) {
        if (tech.vhs.bandwidth) bw = tech.vhs.bandwidth;
        const media = tech.vhs.playlists?.media?.();
        if (media?.attributes?.BANDWIDTH)
          playingBitrate = media.attributes.BANDWIDTH;
        else if (media?.attributes?.['AVERAGE-BANDWIDTH'])
          playingBitrate = media.attributes['AVERAGE-BANDWIDTH'];
      } else if ((p as any)?.hls) {
        const hls = (p as any).hls;
        if (Number.isFinite(hls?.bandwidth)) bw = hls.bandwidth;
        const currentLevel = Number.isFinite(hls?.currentLevel)
          ? hls.currentLevel
          : Number.isFinite(hls?.nextLevel)
            ? hls.nextLevel
            : -1;
        const level =
          currentLevel >= 0 && Array.isArray(hls?.levels)
            ? hls.levels[currentLevel]
            : null;
        if (Number.isFinite(level?.bitrate)) playingBitrate = level.bitrate;
      }

      // Direct FLV/MPEGTS runtime: derive bandwidth/bitrate from player stats when available.
      const msePlayer = (window as any).__msePlayer;
      const statsInfo = msePlayer?.statisticsInfo || msePlayer?.statistics_info;
      if (bw <= 0 && Number.isFinite(statsInfo?.speed)) {
        // flv.js speed is bytes/sec; convert to bits/sec.
        bw = Number(statsInfo.speed) * 8;
      }
      if (
        playingBitrate <= 0 &&
        Number.isFinite(statsInfo?.currentSegmentBitrate)
      ) {
        playingBitrate = Number(statsInfo.currentSegmentBitrate);
      }
      if (playingBitrate <= 0 && Number.isFinite(statsInfo?.bitrate)) {
        playingBitrate = Number(statsInfo.bitrate);
      }
      if (bw <= 0) bw = readBrowserDownlinkBps();
      // Fallback: if stream runtime doesn't expose media bitrate, reuse measured throughput.
      if (playingBitrate <= 0 && bw > 0) playingBitrate = bw;

      const currentTime = Number.isFinite(v.currentTime) ? v.currentTime : 0;
      const seekable = v.seekable;
      const hasSeekableWindow = seekable && seekable.length > 0;
      const seekableEnd = hasSeekableWindow
        ? seekable.end(seekable.length - 1)
        : NaN;
      const { bufferAhead, bufferedRange } = getBufferedMetrics(v);
      const currentUrl =
        p?.currentSrc?.() ||
        v.currentSrc ||
        v.src ||
        (p as any)?.cache_?.src ||
        sourceUrl ||
        '';
      const nextStats: PlayerStatsSnapshot = {
        resolution: formatDimension(v.videoWidth, v.videoHeight),
        viewport: formatDimension(v.clientWidth, v.clientHeight),
        connSpeed: formatBandwidth(bw),
        currentBitrate: formatBandwidth(playingBitrate),
        bufferHealth: bufferAhead,
        bufferedRange,
        droppedFrames: String(getDroppedFrames(v)),
        playbackRate: `${(p?.playbackRate?.() ?? v.playbackRate ?? 1).toFixed(2)}x`,
        streamMode: isLiveMode ? 'LIVE' : 'VOD',
        liveLatency:
          isLiveMode && Number.isFinite(seekableEnd)
            ? formatSeconds(seekableEnd - currentTime)
            : 'N/A',
        readyState: getReadyStateLabel(v.readyState),
        networkState: getNetworkStateLabel(v.networkState),
        mimeType: getMimeType(p, tech, v, sourceUrl),
        techName: getTechName(p, tech),
        currentUrl: normalizeStreamUrl(currentUrl),
      };

      setStats((prev) => {
        if (arePlayerStatsEqual(prev, nextStats)) return prev;
        return nextStats;
      });
    };

    sampleStats();
    const interval = window.setInterval(sampleStats, 1000);
    return () => window.clearInterval(interval);
  }, [
    enabled,
    isLiveMode,
    normalizeStreamUrl,
    playerRef,
    resolveFallbackVideoElement,
    resolveVideoElement,
    sourceUrl,
  ]);

  return stats;
};

const usePlayerGestures = (
  containerEl: HTMLDivElement | null,
  playerRef: MutableRefObject<VideoJsPlayerInstance | null>,
  duration: number,
  unifiedSeekRef: MutableRefObject<ReturnType<typeof useUnifiedSeek>>,
  swipeEpisode: VideoJsPlayerProps['onSwipeEpisode'],
  motion: MutableRefObject<EpisodeSlide | null>,
  isRotatedRef: MutableRefObject<boolean>,
  layoutKey: string,
) => {
  const swipeRef = useRef(swipeEpisode);
  const swipeEnabled = !!swipeEpisode;
  useEffect(() => { swipeRef.current = swipeEpisode; }, [swipeEpisode]);
  // Persist across episode URL/layout changes: a compatibility click can arrive
  // after React has rebound the pointer listeners for the new episode.
  const blockSurfaceClick = useRef(false);
  const durationRef = useRef(duration);
  useEffect(() => {
    durationRef.current = duration;
  }, [duration]);

  const gestureRef = useRef({
    startX: 0,
    startY: 0,
    startVideoTime: 0,
    episodeDrag: false,
    multiTouch: false,
    isSeeking: false,
    active: false,
    pointerId: null as number | null,
    captured: false,
  });

  useEffect(() => {
    const container = containerEl;
    if (!container) return;
    const gesture = gestureRef.current;
    const slide = motion.current;

    const safeCapture = (pid: number) => {
      if (gestureRef.current.captured) return;
      try {
        container.setPointerCapture(pid);
        gestureRef.current.captured = true;
      } catch {
        /* empty */
      }
    };
    const safeRelease = (pid: number) => {
      if (!gestureRef.current.captured) return;
      try {
        container.releasePointerCapture(pid);
      } catch {
        /* empty */
      }
      gestureRef.current.captured = false;
    };

    const handleStart = (e: PointerEvent) => {
      if (!e.isPrimary) {
        if (e.pointerType === 'touch' && gesture.active) gesture.multiTouch = true;
        return;
      }
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (motion.current?.busy()) { blockSurfaceClick.current = true; return; }
      blockSurfaceClick.current = false;
      // Z-index ensures we only catch background taps
      const g = gestureRef.current;
      g.pointerId = e.pointerId;
      g.episodeDrag = false;
      g.multiTouch = false;
      g.startX = e.clientX;
      g.startY = e.clientY;
      g.active = true;
      g.isSeeking = false;
      g.captured = false;
      g.startVideoTime = playerRef.current?.currentTime() || 0;
    };

    const handleMove = (e: PointerEvent) => {
      const g = gestureRef.current;
      if (!g.active || (g.pointerId != null && e.pointerId !== g.pointerId))
        return;

      const dx = e.clientX - g.startX;
      const dy = e.clientY - g.startY;
      const isRotated = isRotatedRef.current;

      if (g.episodeDrag) {
        if (!g.multiTouch) motion.current?.move(isRotated ? -dx : dy);
        return;
      }
      if (!g.isSeeking && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) {
        const shouldSeek = isRotated
          ? Math.abs(dy) > Math.abs(dx)
          : Math.abs(dx) > Math.abs(dy);
        if (shouldSeek) {
          g.isSeeking = true;
          safeCapture(e.pointerId);
          if (e.cancelable) e.preventDefault();
          unifiedSeekRef.current.begin({ showOverlay: true });
          g.startVideoTime =
            playerRef.current?.currentTime() || g.startVideoTime;
        } else if (swipeEnabled && e.pointerType === 'touch') {
          g.episodeDrag = true;
          if (!g.multiTouch) motion.current?.move(isRotated ? -dx : dy);
          blockSurfaceClick.current = true;
          safeCapture(e.pointerId);
        } else {
          g.active = false;
          g.pointerId = null;
          g.captured = false;
        }
      }

      if (g.isSeeking) {
        if (e.cancelable) e.preventDefault();

        let activeDuration = durationRef.current;
        if (!Number.isFinite(activeDuration) || activeDuration <= 0) {
          const pDur = playerRef.current?.duration?.() ?? 0;
          if (Number.isFinite(pDur) && pDur > 0) activeDuration = pDur;
          else {
            const v = playerRef.current?.tech?.(true)?.el?.();
            const nDur = v instanceof HTMLVideoElement ? v.duration : 0;
            if (Number.isFinite(nDur) && nDur > 0) activeDuration = nDur;
            else return;
          }
        }

        const delta = getPlayerSeekDelta(
          dx,
          dy,
          container.getBoundingClientRect(),
          isRotated,
        );
        const raw = g.startVideoTime + delta * activeDuration * 0.8;
        const clamped = Math.max(0, Math.min(activeDuration, raw));
        unifiedSeekRef.current.preview(clamped);
      }
    };

    const handleEnd = (e: PointerEvent) => {
      const g = gestureRef.current;
      if (!g.active || e.pointerId !== g.pointerId) return;
      const rotated = isRotatedRef.current;
      const dx = e.clientX - g.startX;
      const dy = e.clientY - g.startY;
      // Axes follow the displayed video, including its CSS quarter-turn.
      const vertical = rotated ? -dx : dy;
      const horizontal = rotated ? dy : dx;
      const changeEpisode = g.episodeDrag && !g.multiTouch && e.type === 'pointerup'
        && Math.abs(vertical) >= 64 && Math.abs(vertical) >= 1.5 * Math.abs(horizontal);
      g.active = false;
      if (g.captured) safeRelease(e.pointerId);

      if (g.isSeeking) {
        if (e.cancelable) e.preventDefault();
        e.stopPropagation();
        unifiedSeekRef.current.end();
      }

      const wasEpisodeDrag = g.episodeDrag;
      g.episodeDrag = false;
      g.isSeeking = false;
      g.pointerId = null;
      g.captured = false;
      if (wasEpisodeDrag) {
        if (e.cancelable) e.preventDefault();
        const step = changeEpisode ? (vertical < 0 ? 1 : -1) : null;
        const select = (dir: -1 | 1) => swipeRef.current?.(dir);
        if (motion.current) {
          if (step) motion.current.move(vertical);
          motion.current.finish(step, select);
        } else if (step) select(step);
      }
    };

    const handleLost = (e: Event) => {
      if (e instanceof PointerEvent) handleEnd(e);
      else {
        if (gestureRef.current.isSeeking) unifiedSeekRef.current.end();
        gestureRef.current.active = false;
        gestureRef.current.isSeeking = false;
        gestureRef.current.pointerId = null;
        gestureRef.current.captured = false;
      }
    };

    const opts = { passive: false };
    const guardClick = (event: MouseEvent) => {
      if (!blockSurfaceClick.current) return;
      blockSurfaceClick.current = false;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    container.addEventListener('click', guardClick, true);
    container.addEventListener('pointerdown', handleStart, opts);
    container.addEventListener('pointermove', handleMove, opts);
    container.addEventListener('pointerup', handleEnd, opts);
    container.addEventListener('pointercancel', handleEnd, opts);
    container.addEventListener('lostpointercapture', handleLost);

    return () => {
      slide?.cancelGesture();
      if (gesture.captured && gesture.pointerId !== null)
        safeRelease(gesture.pointerId);
      gesture.active = false;
      gesture.isSeeking = false;
      gesture.pointerId = null;
      container.removeEventListener('click', guardClick, true);
      container.removeEventListener('pointerdown', handleStart);
      container.removeEventListener('pointermove', handleMove);
      container.removeEventListener('pointerup', handleEnd);
      container.removeEventListener('pointercancel', handleEnd);
      container.removeEventListener('lostpointercapture', handleLost);
    };
  }, [containerEl, playerRef, unifiedSeekRef, isRotatedRef, layoutKey, swipeEnabled, motion]);
};

const createPlaybackSessionId = () =>
  `pb_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

const usePlaybackTelemetry = (
  seriesId: string | undefined,
  url: string,
  isLive: boolean,
) => {
  const sessionIdRef = useRef('');
  const startAtMsRef = useRef(0);
  const startupLoggedRef = useRef(false);
  const inRebufferRef = useRef(false);
  const countersRef = useRef({ stalls: 0, recoveries: 0, fatalErrors: 0 });

  const send = useCallback(
    (payload: PlaybackTelemetryPayload, level: 'info' | 'warn' | 'error') => {
      remoteLog(level, '[playback-telemetry]', {
        kind: 'playback',
        ...payload,
      });
    },
    [],
  );

  useEffect(() => {
    const sessionId = createPlaybackSessionId();
    sessionIdRef.current = sessionId;
    startAtMsRef.current = Date.now();
    startupLoggedRef.current = false;
    inRebufferRef.current = false;
    countersRef.current = { stalls: 0, recoveries: 0, fatalErrors: 0 };

    send(
      {
        event: 'session_start',
        sessionId,
        seriesId: seriesId || 'global',
        isLive,
        url,
      },
      'info',
    );
  }, [isLive, send, seriesId, url]);

  useEffect(
    () => () => {
      const c = countersRef.current;
      send(
        {
          event: 'session_end',
          sessionId: sessionIdRef.current,
          seriesId: seriesId || 'global',
          isLive,
          url,
          stalls: c.stalls,
          recoveries: c.recoveries,
          fatalErrors: c.fatalErrors,
        },
        'info',
      );
    },
    [isLive, send, seriesId, url],
  );

  const onPlaying = useCallback(
    (bufferAheadSec?: number) => {
      if (!startupLoggedRef.current) {
        startupLoggedRef.current = true;
        send(
          {
            event: 'startup_complete',
            sessionId: sessionIdRef.current,
            seriesId: seriesId || 'global',
            isLive,
            url,
            startupMs: Date.now() - startAtMsRef.current,
            bufferAheadSec,
          },
          'info',
        );
      }
      if (inRebufferRef.current) {
        inRebufferRef.current = false;
        countersRef.current.recoveries += 1;
        send(
          {
            event: 'rebuffer_recover',
            sessionId: sessionIdRef.current,
            seriesId: seriesId || 'global',
            isLive,
            url,
            stalls: countersRef.current.stalls,
            recoveries: countersRef.current.recoveries,
            bufferAheadSec,
          },
          'info',
        );
      }
    },
    [isLive, send, seriesId, url],
  );

  const onWaiting = useCallback(
    (bufferAheadSec?: number) => {
      if (inRebufferRef.current) return;
      inRebufferRef.current = true;
      countersRef.current.stalls += 1;
      send(
        {
          event: 'rebuffer_start',
          sessionId: sessionIdRef.current,
          seriesId: seriesId || 'global',
          isLive,
          url,
          stalls: countersRef.current.stalls,
          bufferAheadSec,
        },
        'warn',
      );
    },
    [isLive, send, seriesId, url],
  );

  const onError = useCallback(
    (errorCode?: number, errorMessage?: string) => {
      countersRef.current.fatalErrors += 1;
      send(
        {
          event: 'fatal_error',
          sessionId: sessionIdRef.current,
          seriesId: seriesId || 'global',
          isLive,
          url,
          fatalErrors: countersRef.current.fatalErrors,
          errorCode,
          errorMessage: errorMessage?.slice(0, 400),
        },
        'error',
      );
    },
    [isLive, send, seriesId, url],
  );

  return { onPlaying, onWaiting, onError };
};

const useCasShader = (
  playerReady: boolean,
  casEnabled: boolean,
  getTechVideoEl: () => HTMLVideoElement | null,
  isPiPActive: boolean,
  debug: boolean = false,
  techEpoch: number,
  disableCas: () => void,
) => {
  const ownerRef = useRef<string>('');
  const techRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const failuresRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const resourcesRef = useRef<{
    p: WebGLProgram | null;
    vS: WebGLShader | null;
    fS: WebGLShader | null;
    b: WebGLBuffer | null;
    tx: WebGLTexture | null;
    gl: WebGLRenderingContext | null;
  }>({ p: null, vS: null, fS: null, b: null, tx: null, gl: null });

  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (!ownerRef.current) {
      ownerRef.current = `cas_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    }
    const cleanup = () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      const res = resourcesRef.current;
      if (res.gl) {
        const gl = res.gl;
        if (res.p) {
          if (res.vS) gl.detachShader(res.p, res.vS);
          if (res.fS) gl.detachShader(res.p, res.fS);
          gl.deleteProgram(res.p);
        }
        if (res.vS) gl.deleteShader(res.vS);
        if (res.fS) gl.deleteShader(res.fS);
        if (res.b) gl.deleteBuffer(res.b);
        if (res.tx) gl.deleteTexture(res.tx);
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        resourcesRef.current = {
          p: null,
          vS: null,
          fS: null,
          b: null,
          tx: null,
          gl: null,
        };
      }

      if (canvasRef.current) {
        canvasRef.current.remove();
        canvasRef.current = null;
      }
      if (
        techRef.current &&
        techRef.current.dataset.casOwner === ownerRef.current
      ) {
        techRef.current.style.opacity = '1';
        techRef.current.removeAttribute('data-cas-active');
        delete techRef.current.dataset.casOwner;
        techRef.current = null;
      }
    };

    try {
      if (
        !playerReady ||
        !casEnabled ||
        isPiPActive ||
        failuresRef.current > 3
      ) {
        cleanup();
        return;
      }

      const tech = getTechVideoEl();
      if (!tech || !tech.parentElement) return;
      if (tech.dataset.casActive && tech.dataset.casOwner !== ownerRef.current)
        return;

      const staleCanvases = document.querySelectorAll(
        'canvas[data-cas-canvas]',
      );
      staleCanvases.forEach((node) => {
        if (node === canvasRef.current) return;
        node.remove();
      });

      const canvas = document.createElement('canvas');
      canvas.dataset.casCanvas = '1';
      canvas.dataset.casOwner = ownerRef.current;
      Object.assign(canvas.style, {
        position: 'absolute',
        top: 0,
        left: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        zIndex: 2,
        objectFit: 'contain',
        transition: 'none',
      });
      tech.parentElement.insertBefore(canvas, tech.nextSibling);
      canvasRef.current = canvas;
      techRef.current = tech;

      const gl = canvas.getContext('webgl', {
        alpha: false,
        preserveDrawingBuffer: false,
        antialias: false,
      });
      if (!gl) {
        cleanup();
        return;
      }
      resourcesRef.current.gl = gl;

      const vs = `attribute vec2 p;varying vec2 v;void main(){gl_Position=vec4(p,0,1);v=p*0.5+0.5;v.y=1.0-v.y;}`;
      const fs = `precision mediump float;varying vec2 v;uniform sampler2D i;uniform vec2 r;uniform float s;void main(){vec2 t=1.0/r;vec3 e=texture2D(i,v).rgb;vec3 a=texture2D(i,v+vec2(0,-t.y)).rgb;vec3 c=texture2D(i,v+vec2(-t.x,0)).rgb;vec3 g=texture2D(i,v+vec2(t.x,0)).rgb;vec3 i_val=texture2D(i,v+vec2(0,t.y)).rgb;float w=-1.0/mix(8.0,5.0,clamp(s,0.0,1.0));vec3 rs=(a+c+g+i_val)*w+e;float d=1.0+4.0*w;vec3 f=rs/d;vec3 mn=min(min(min(a,c),g),i_val);vec3 mx=max(max(max(a,c),g),i_val);f=clamp(f,min(mn,e),max(mx,e));float l=dot(f,vec3(0.2126,0.7152,0.0722));gl_FragColor=vec4((mix(vec3(l),f,1.15)-0.5)*1.05+0.5,1.0);}`;

      const createS = (t: number, src: string) => {
        const s = gl.createShader(t);
        if (!s) return null;
        gl.shaderSource(s, src);
        gl.compileShader(s);
        return s;
      };
      const p = gl.createProgram();
      resourcesRef.current.p = p;
      const vS = createS(gl.VERTEX_SHADER, vs);
      resourcesRef.current.vS = vS;
      const fS = createS(gl.FRAGMENT_SHADER, fs);
      resourcesRef.current.fS = fS;
      if (!p || !vS || !fS) {
        cleanup();
        return;
      }
      gl.attachShader(p, vS);
      gl.attachShader(p, fS);
      gl.linkProgram(p);
      gl.useProgram(p);

      const b = gl.createBuffer();
      resourcesRef.current.b = b;
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
        gl.STATIC_DRAW,
      );
      const pos = gl.getAttribLocation(p, 'p');
      gl.enableVertexAttribArray(pos);
      gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);

      const tx = gl.createTexture();
      resourcesRef.current.tx = tx;
      gl.bindTexture(gl.TEXTURE_2D, tx);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

      const uR = gl.getUniformLocation(p, 'r');
      const uS = gl.getUniformLocation(p, 's');

      tech.setAttribute('data-cas-active', 'true');
      tech.dataset.casOwner = ownerRef.current;
      let lastRenderedTime = -1;
      let first = true;
      let inLoop = false;
      const loop = () => {
        inLoop = false;
        if (!tech.isConnected || !canvas.isConnected) {
          cleanup();
          return;
        }

        // Schedule next frame
        const scheduleNext = () => {
          if (inLoop) return;
          inLoop = true;
          if ('requestVideoFrameCallback' in tech) {
            (tech as any).requestVideoFrameCallback(loop);
          } else {
            rafRef.current = requestAnimationFrame(loop);
          }
        };

        // Skip frame if video has no data yet
        if (
          tech.readyState < 2 ||
          tech.videoWidth === 0 ||
          tech.videoHeight === 0
        ) {
          scheduleNext();
          return;
        }

        if (
          canvas.width !== tech.videoWidth ||
          canvas.height !== tech.videoHeight
        ) {
          canvas.width = tech.videoWidth;
          canvas.height = tech.videoHeight;
          gl.viewport(0, 0, canvas.width, canvas.height);
        }

        try {
          const currentTime = tech.currentTime;
          const frameChanged = !tech.paused || currentTime !== lastRenderedTime;

          if (frameChanged) {
            gl.texImage2D(
              gl.TEXTURE_2D,
              0,
              gl.RGBA,
              gl.RGBA,
              gl.UNSIGNED_BYTE,
              tech,
            );
            lastRenderedTime = currentTime;
            if (first) {
              tech.style.opacity = '0';
              first = false;
            }
          }
          if (uR) gl.uniform2f(uR, canvas.width, canvas.height);
          if (uS) gl.uniform1f(uS, 0.6);
          gl.drawArrays(gl.TRIANGLES, 0, 6);
          scheduleNext();
        } catch {
          failuresRef.current++;
          cleanup();
          if (failuresRef.current > 3) disableCas();
        }
      };

      if ('requestVideoFrameCallback' in tech) {
        (tech as any).requestVideoFrameCallback(loop);
      } else {
        loop();
      }
    } catch (e) {
      console.warn('[CAS] Shader initialization failed:', e);
      cleanup();
      disableCas();
    }
    return cleanup;
  }, [
    playerReady,
    casEnabled,
    isPiPActive,
    techEpoch,
    getTechVideoEl,
    disableCas,
  ]);
};

// --- Main Component ---
export default function VideoJsPlayer({
  url,
  subtitleUrl,
  type,
  poster,
  autoPlay = true,
  onReady,
  onTimeUpdate,
  onEnded,
  onError,
  onPlay,
  onPause,
  onLoadedMetadata,
  onVideoDimensionsChange,
  onNextEpisode,
  onSwipeEpisode,
  getSwipePreview,
  hasNextEpisode = false,
  skipIntroTime = 0,
  skipOutroTime = 0,
  enableSkip = false,
  customHlsLoaderFactory,
  className = '',
  debug = false,
  seriesId = 'global',
  isLive = false,
  shortDrama = false,
  nextEpisodeUrl = '',
  getNextEpisodePreparation,
  onPreloadedAdvance,
  videoJsOptions,
  reloadTrigger = 0,
}: VideoJsPlayerProps) {
  const { convert } = useLanguage();
  const mobileUi = useMobileUi();
  const inferLiveFromSource = useCallback(() => {
    if (isLive) return true;
    const u = (url || '').toLowerCase();
    const t = (type || '').toLowerCase();
    if (u.includes('/api/proxy/flv') || u.includes('/api/proxy/ts'))
      return true;
    if (/\.flv(\?|$)/.test(u)) return true;
    if (t === 'video/x-flv' || t === 'video/mp2t' || t === 'flv' || t === 'ts')
      return true;
    return false;
  }, [isLive, type, url]);

  // --- Refs & State ---
  const containerRef = useRef<HTMLDivElement>(null);
  const inlineMountRef = useRef<HTMLDivElement>(null);
  // A stable portal target keeps the actual video and decoder alive while the
  // host moves out of Safari's clipping/query-container ancestors.
  const [portalHost] = useState(() => {
    if (typeof document === 'undefined') return null;
    const host = document.createElement('div');
    host.setAttribute('data-player-portal-host', 'true');
    host.style.width = '100%';
    host.style.height = '100%';
    return host;
  });
  const pendingPortraitFitRef = useRef<PortraitFitMode | null>(null);
  const sourceMetadataRef = useRef<{
    epoch: number; logicalUrl: string; previousUrl: string;
    video: HTMLVideoElement | null; owner: VideoMetadataOwner | null;
  } | null>(null);
  const videoWrapperRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<VideoJsPlayerInstance | null>(null);
  const createPlayerRef = useRef<((standby?: boolean) => VideoJsPlayerInstance) | null>(null);
  const standbyRef = useRef<StandbyEpisode | null>(null);
  const episodeHandoffRef = useRef<AbortController | null>(null);
  const standbyArrivalRef = useRef<((standby: StandbyEpisode) => void) | null>(null);
  const promotedSourceRef = useRef<{ url: string; uiKey: string; pending: boolean } | null>(null);
  const hlsRef = useRef<Hls | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [playedSource, setPlayedSource] = useState('');
  const [continuousSource, setContinuousSource] = useState<{ url: string; uiKey: string } | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [seekingTime, setSeekingTime] = useState<number | null>(null);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [isPageFullscreen, setIsPageFullscreen] = useState(false);
  const [decodedDimensions, setDecodedDimensions] = useState({ width: 0, height: 0 });
  const videoOrientation = getVideoOrientation(decodedDimensions.width, decodedDimensions.height);
  const [portraitFit, setPortraitFit] = useState<PortraitFitMode>('auto');
  const [viewport, setViewport] = useState(() =>
    getVisiblePlayerViewport(
      typeof window === 'undefined' ? 0 : window.innerWidth,
      typeof window === 'undefined' ? 0 : window.innerHeight,
      typeof window === 'undefined' ? undefined : window.visualViewport || undefined,
    ),
  );
  const [layoutEpoch, setLayoutEpoch] = useState(0);
  const isRotatedFullscreen =
    isPageFullscreen &&
    getFullscreenRotation(
      decodedDimensions.width,
      decodedDimensions.height,
      viewport.width,
      viewport.height,
      portraitFit,
      mobileUi,
    );
  const [casEnabled, setCasEnabled] = useState(() => {
    if (typeof window === 'undefined') return true;
    try {
      return localStorage.getItem('lunatv_cas_enabled') !== 'false';
    } catch {
      return true;
    }
  });
  const [playbackRate, setPlaybackRate] = useState(1);
  const [pipSupported, setPipSupported] = useState(false);
  const [hasAirPlay, setHasAirPlay] = useState(false);
  const [isPiPActive, setIsPiPActive] = useState(false);
  const [playerReady, setPlayerReady] = useState(false);
  const [playbackIsLive, setPlaybackIsLive] = useState(inferLiveFromSource());
  const [techEpoch, setTechEpoch] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [doubleTapFeedback, setDoubleTapFeedback] = useState<{
    side: 'left' | 'right';
    id: number;
    text: string;
  } | null>(null);

  const [gestureEl, setGestureEl] = useState<HTMLDivElement | null>(null);
  const setGestureNode = useCallback(
    (node: HTMLDivElement | null) => setGestureEl(node),
    [],
  );

  const pendingAutoplayRef = useRef(false);
  const isSwitchingRef = useRef(false);
  const switchGuardRef = useRef<number | null>(null);
  const autoplayEpochRef = useRef(0);
  const hasSourceRef = useRef(false);
  const playbackIntentRef = useRef(0);
  const autoplayRetryRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nativeAutoplayRef = useRef<{
    video: HTMLVideoElement | null;
    handler: (() => void) | null;
  }>({ video: null, handler: null });
  const sourceSwitchEpochRef = useRef(0);
  const codecFallbackEpochRef = useRef(-1);
  const playbackIsLiveRef = useRef(playbackIsLive);

  const configRef = useRef({
    enableSkip,
    skipIntroTime,
    skipOutroTime,
    autoPlay,
  });
  const callbacksRef = useRef({
    onReady,
    onTimeUpdate,
    onEnded,
    getNextEpisodePreparation,
    onPreloadedAdvance,
    onError,
    onPlay,
    onPause,
    onLoadedMetadata,
  onVideoDimensionsChange,
  });
  const mountedRef = useRef(true);
  const controlsVisibleRef = useRef(controlsVisible);
  const playbackRateRef = useRef(playbackRate);
  const casEnabledRef = useRef(casEnabled);
  const isRotatedRef = useRef(isRotatedFullscreen);
  const progressDragCleanupRef = useRef<(() => void) | null>(null);
  const layoutSourceRef = useRef(url);

  // Double Click / Tap Logic
  const lastTapRef = useRef({ time: 0, x: 0, y: 0 });
  const singleTapTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const uiInteractTimeoutRef = useRef<any>(null);
  const autoHideEligible = isPlaying && !settingsOpen && !autoplayBlocked && seekingTime === null;
  const autoHideEligibleRef = useRef(autoHideEligible);
  useLayoutEffect(() => {
    autoHideEligibleRef.current = autoHideEligible;
  }, [autoHideEligible]);

  useEffect(() => {
    if (debug) {
      if (typeof window !== 'undefined') {
        (window as any).debugLogs = (window as any).debugLogs || [];
        (window as any).debugLogs.push(
          `[${new Date().toISOString()}] VideoJsPlayer MOUNTED`,
        );
      }
    }
    return () => {
      if (debug && typeof window !== 'undefined') {
        (window as any).debugLogs = (window as any).debugLogs || [];
        (window as any).debugLogs.push(
          `[${new Date().toISOString()}] VideoJsPlayer UNMOUNTED`,
        );
      }
      if (singleTapTimeoutRef.current)
        clearTimeout(singleTapTimeoutRef.current);
      if (uiInteractTimeoutRef.current)
        clearTimeout(uiInteractTimeoutRef.current);
      if (autoplayRetryRef.current) clearTimeout(autoplayRetryRef.current);
      if (switchGuardRef.current) clearTimeout(switchGuardRef.current);
    };
  }, [debug]);

  // Stats
  const [showStats, setShowStats] = useState(false);
  const stats = useStats(playerRef, playbackIsLive, showStats, url);
  const playbackTelemetry = usePlaybackTelemetry(seriesId, url, playbackIsLive);
  const playbackTelemetryRef = useRef(playbackTelemetry);
  useEffect(() => {
    playbackTelemetryRef.current = playbackTelemetry;
  }, [playbackTelemetry]);
  const [isMobileViewport, setIsMobileViewport] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const mediaQuery = window.matchMedia('(max-width: 768px)');
    const updateViewport = () => {
      setIsMobileViewport(mediaQuery.matches);
    };

    updateViewport();
    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', updateViewport);
      return () => mediaQuery.removeEventListener('change', updateViewport);
    }

    mediaQuery.addListener(updateViewport);
    return () => mediaQuery.removeListener(updateViewport);
  }, []);

  const statsOverlayStyle = useMemo<CSSProperties>(
    () => ({
      ...statsOverlayBaseStyle,
      top: isMobileViewport ? 'auto' : 64,
      bottom: isMobileViewport ? 92 : 'auto',
      left: isMobileViewport ? 12 : 16,
      right: isMobileViewport ? 12 : 'auto',
      maxWidth: isMobileViewport ? 'calc(100% - 24px)' : 520,
      width: isMobileViewport ? 'auto' : 'min(560px, calc(100% - 32px))',
      maxHeight: isMobileViewport ? '40vh' : undefined,
      overflowY: isMobileViewport ? 'auto' : 'visible',
    }),
    [isMobileViewport],
  );

  const statsRows = useMemo(
    () =>
      [
        { label: 'RES', value: stats.resolution },
        { label: 'VIEW', value: stats.viewport },
        { label: 'NET', value: stats.connSpeed },
        { label: 'BIT', value: stats.currentBitrate },
        { label: 'BUF', value: stats.bufferHealth },
        { label: 'RANGE', value: stats.bufferedRange },
        { label: 'DROP', value: stats.droppedFrames },
        { label: 'RATE', value: stats.playbackRate },
        { label: 'MODE', value: stats.streamMode },
        { label: 'LAT', value: stats.liveLatency },
        { label: 'READY', value: stats.readyState },
        { label: 'NETST', value: stats.networkState },
        { label: 'TECH', value: stats.techName },
        { label: 'TYPE', value: stats.mimeType },
      ] as const,
    [stats],
  );

  // --- Helpers ---
  const getTechVideoEl = useCallback((): HTMLVideoElement | null => {
    const p = playerRef.current;
    return p ? playerVideo(p) : null;
  }, []);

  const applyPlaybackRate = useCallback((player: VideoJsPlayerInstance | null = playerRef.current) => {
    if (!player || player.isDisposed()) return;
    const rate = playbackRateRef.current;
    const video = playerVideo(player);
    if (video && video.defaultPlaybackRate !== rate) video.defaultPlaybackRate = rate;
    if (player.playbackRate() !== rate) player.playbackRate(rate);
  }, []);

  useEffect(() => {
    let savedRate = 1;
    try {
      const saved = Number(localStorage.getItem(`lunatv_speed_${seriesId}`));
      if (playbackSpeeds.includes(saved)) savedRate = saved;
    } catch {
      // Playback speed can still be changed during this session.
    }
    playbackRateRef.current = savedRate;
    setPlaybackRate(savedRate);
    applyPlaybackRate();
  }, [applyPlaybackRate, seriesId]);

  useEffect(() => {
    const player = playerRef.current;
    if (!playerReady || !player || player.isDisposed() || !subtitleUrl) return;
    return installPlayerSubtitle(player, subtitleUrl);
  }, [playerReady, techEpoch, url, subtitleUrl]);
  const reportPlaybackError = useCallback((error: unknown) => {
    callbacksRef.current.onError?.(error);
  }, []);

  const detectLiveRuntime = useCallback(
    (
      p: VideoJsPlayerInstance | null,
      v?: HTMLVideoElement | null,
      currentDuration?: number,
    ) => {
      if (inferLiveFromSource()) return true;
      const player = p || playerRef.current;
      const video = v || (player?.tech?.(true)?.el?.() as HTMLVideoElement);
      if (!player || !video) return false;

      const liveTracker = (player as any).liveTracker;
      const d = Number.isFinite(currentDuration || NaN)
        ? (currentDuration as number)
        : player.duration?.() || video.duration;

      const hasSeekableWindow = video.seekable && video.seekable.length > 0;
      const seekableStart = hasSeekableWindow ? video.seekable.start(0) : NaN;
      const seekableEnd = hasSeekableWindow
        ? video.seekable.end(video.seekable.length - 1)
        : NaN;
      const seekableWindow = seekableEnd - seekableStart;

      if (liveTracker?.isLive?.()) {
        const looksLikeVodWindow =
          Number.isFinite(d) &&
          d > 0 &&
          Number.isFinite(seekableWindow) &&
          seekableWindow > 0 &&
          d - seekableWindow <= 30;
        if (!looksLikeVodWindow) return true;
      }

      if (!Number.isFinite(d) || d === Infinity) return true;
      if (d <= 0) return false;

      if (hasSeekableWindow) {
        if (
          Number.isFinite(seekableStart) &&
          Number.isFinite(seekableEnd) &&
          seekableWindow > 0 &&
          seekableWindow <= 180 &&
          d - seekableWindow > 30
        )
          return true;
      }
      return false;
    },
    [inferLiveFromSource, playerRef],
  );

  const formatTime = (s: number) => {
    if (!Number.isFinite(s)) return '0:00';
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = Math.floor(s % 60);
    return h > 0
      ? `${h}:${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`
      : `${m}:${sec.toString().padStart(2, '0')}`;
  };

  // FIX: Bypass iOS Silent Mode (Web Audio Unlock)
  const audioUnlockedRef = useRef(false);
  const unlockAudio = useCallback(() => {
    if (audioUnlockedRef.current) return;

    // Create connection to wake up audio engine
    const AudioContext =
      window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContext) return;

    try {
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      // Zero gain (silent)
      gain.gain.value = 0;

      osc.connect(gain);
      gain.connect(ctx.destination);

      if (osc.start) osc.start(0);
      osc.stop(0.001); // Stop immediately

      // Audio engine unlocked

      audioUnlockedRef.current = true;
    } catch (e) {
      console.warn('[Audio] Failed to unlock:', e);
    }
  }, []);

  const clearNativeAutoplayListeners = useCallback(() => {
    const prev = nativeAutoplayRef.current;
    if (prev.video && prev.handler) {
      prev.video.removeEventListener('loadedmetadata', prev.handler);
      prev.video.removeEventListener('canplay', prev.handler);
    }
    nativeAutoplayRef.current = { video: null, handler: null };
  }, []);

  const clearAutoplayRetry = useCallback(() => {
    if (autoplayRetryRef.current) clearTimeout(autoplayRetryRef.current);
    autoplayRetryRef.current = null;
  }, []);

  const tryPlayNow = useCallback(async () => {
    if (!mountedRef.current || !hasSourceRef.current || !playerRef.current)
      return;
    const p = playerRef.current;
    const epoch = autoplayEpochRef.current;
    const intent = playbackIntentRef.current;
    const ownsAttempt = () => mountedRef.current && hasSourceRef.current && playerRef.current === p &&
      autoplayEpochRef.current === epoch && playbackIntentRef.current === intent &&
      !(p as any).isDisposed?.();
    clearAutoplayRetry();

    // If already playing or switching, don't force it yet
    if ((p as any).isDisposed?.() || !p.paused()) {
      setAutoplayBlocked(false);
      return;
    }

    try {
      await p.play();
      if (ownsAttempt()) setAutoplayBlocked(false);
      // Autoplay success
    } catch (e) {
      if (!ownsAttempt()) return;
      if (debug) console.warn('[Player] Autoplay BLOCKED or failed:', e);

      // Retry once after a short delay (sometimes helpful for race conditions)
      autoplayRetryRef.current = setTimeout(async () => {
        autoplayRetryRef.current = null;
        if (
          !ownsAttempt() ||
          !p.paused()
        )
          return;
        try {
          await p.play();
          if (ownsAttempt()) setAutoplayBlocked(false);
        } catch {
          // If still failing, it's likely a real browser restriction
          if (ownsAttempt()) setAutoplayBlocked(true);
        }
      }, 1000);
    }
  }, [debug, clearAutoplayRetry]);

  useEffect(() => {
    setPlaybackIsLive(inferLiveFromSource());
  }, [inferLiveFromSource, url, type]);

  const armAutoplay = useCallback(
    (videoEl?: HTMLVideoElement | null) => {
      if (!configRef.current.autoPlay && !pendingAutoplayRef.current) return;

      const myEpoch = autoplayEpochRef.current;
      const myIntent = playbackIntentRef.current;
      tryPlayNow();

      const v =
        videoEl ||
        getTechVideoEl() ||
        (playerRef.current?.tech?.(true)?.el?.() instanceof HTMLVideoElement
          ? (playerRef.current.tech(true).el() as HTMLVideoElement)
          : null);

      if (!v) return;
      clearNativeAutoplayListeners();

      const handler = () => {
        if (!mountedRef.current) return;
        if (autoplayEpochRef.current !== myEpoch) return;
        if (playbackIntentRef.current !== myIntent) return;
        if (configRef.current.autoPlay || pendingAutoplayRef.current)
          tryPlayNow();
      };

      nativeAutoplayRef.current = { video: v, handler };
      v.addEventListener('loadedmetadata', handler, { once: true });
      v.addEventListener('canplay', handler, { once: true });
    },
    [getTechVideoEl, clearNativeAutoplayListeners, tryPlayNow],
  );

  const unifiedSeek = useUnifiedSeek(
    playerRef,
    setCurrentTime,
    (p) => setIsPlaying(!p),
    setSeekingTime,
  );
  const unifiedSeekRef = useRef(unifiedSeek);

  useEffect(() => {
    unifiedSeekRef.current = unifiedSeek;
  }, [unifiedSeek]);
  useEffect(() => {
    playbackIsLiveRef.current = playbackIsLive;
  }, [playbackIsLive]);

  useEffect(() => {
    controlsVisibleRef.current = controlsVisible;
  }, [controlsVisible]);
  useEffect(() => {
    isRotatedRef.current = isRotatedFullscreen;
  }, [isRotatedFullscreen]);
  useLayoutEffect(() => {
    callbacksRef.current = {
      onReady,
      onTimeUpdate,
      onEnded,
      getNextEpisodePreparation,
      onPreloadedAdvance,
      onError,
      onPlay,
      onPause,
      onLoadedMetadata,
  onVideoDimensionsChange,
    };
  }, [
    onReady,
    onTimeUpdate,
    onEnded,
    getNextEpisodePreparation,
    onPreloadedAdvance,
    onError,
    onPlay,
    onPause,
    onLoadedMetadata,
  onVideoDimensionsChange,
  ]);
  useEffect(() => {
    configRef.current = { enableSkip, skipIntroTime, skipOutroTime, autoPlay };
  }, [enableSkip, skipIntroTime, skipOutroTime, autoPlay]);

  const pictureRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const motionRef = useRef<EpisodeSlide | null>(null);
  const previewRef = useRef(getSwipePreview);
  useLayoutEffect(() => { previewRef.current = getSwipePreview; }, [getSwipePreview]);
  const animateSwipe = shortDrama && isPageFullscreen && !isLive && !settingsOpen && !!getSwipePreview;
  useLayoutEffect(() => {
    if (!animateSwipe || !gestureEl || !pictureRef.current || !cardRef.current) return;
    const motion = createEpisodeSlide(pictureRef.current, cardRef.current,
      (step) => previewRef.current?.(step) ?? null);
    motionRef.current = motion;
    return () => { motion.reset(); motionRef.current = null; };
  }, [animateSwipe, gestureEl]);

  usePlayerGestures(
    gestureEl,
    playerRef,
    duration,
    unifiedSeekRef,
    shortDrama && isPageFullscreen && !isLive && !settingsOpen ? onSwipeEpisode : undefined,
    motionRef,
    isRotatedRef,
    `${url}\0${reloadTrigger}\0${isPageFullscreen}\0${isRotatedFullscreen}\0${layoutEpoch}\0${techEpoch}`,
  );
  const disableCas = useCallback(() => {
    setCasEnabled(false);
    try {
      localStorage.setItem('lunatv_cas_enabled', 'false');
    } catch {
      /* empty */
    }
  }, []);

  useCasShader(
    playerReady,
    casEnabled,
    getTechVideoEl,
    isPiPActive,
    debug,
    techEpoch,
    disableCas,
  );

  const initHlsRef = useRef<
    ((videoEl: HTMLVideoElement, sourceUrl: string) => void) | null
  >(null);

  const finalUrl = withReloadTrigger(url, reloadTrigger);
  const sourceUiKey = continuousSource?.url === finalUrl ? continuousSource.uiKey : finalUrl;
  const inEpisodePreloadWindow = Number.isFinite(duration) && duration > 0 &&
    duration - currentTime <= episodePreloadLeadSeconds * playbackRate;

  // A source/layout transition invalidates every pointer baseline and pending
  // double tap, but must not reset the user's playback rate or shortcut values.
  useEffect(() => {
    progressDragCleanupRef.current?.();
    unifiedSeekRef.current.cancel({
      resume: layoutSourceRef.current === finalUrl,
    });
    layoutSourceRef.current = finalUrl;
    if (singleTapTimeoutRef.current) clearTimeout(singleTapTimeoutRef.current);
    singleTapTimeoutRef.current = null;
    lastTapRef.current = { time: 0, x: 0, y: 0 };
    setDoubleTapFeedback(null);
    return () => {
      progressDragCleanupRef.current?.();
    };
  }, [finalUrl, isPageFullscreen, isRotatedFullscreen, layoutEpoch, techEpoch]);

  useEffect(() => {
    const resize = () => {
      setViewport(readPlayerViewport(window));
      setLayoutEpoch((epoch) => epoch + 1);
    };
    resize();
    return subscribePlayerViewport(window,resize);
  }, []);

  // Manual rotation belongs to this source/page session, never the next drama.
  useEffect(() => {
    setPortraitFit(isPageFullscreen ? pendingPortraitFitRef.current || 'auto' : 'auto');
    pendingPortraitFitRef.current = null;
  }, [sourceUiKey, isPageFullscreen]);

  useLayoutEffect(() => {
    if (!portalHost) return;
    const destination = isPageFullscreen ? document.body : inlineMountRef.current;
    if (destination && portalHost.parentElement !== destination) {
      const media = getTechVideoEl();
      const wasPlaying = !!media && !media.paused;
      const moveBefore = (destination as HTMLElement & {
        moveBefore?: (node: Node, child: Node | null) => void;
      }).moveBefore;
      if (moveBefore && portalHost.isConnected) moveBefore.call(destination, portalHost, null);
      else destination.appendChild(portalHost);
      // Older WebKit pauses a media element when appendChild reparents it.
      // Resume the same decoder; never replace/reload its source or position.
      if (wasPlaying && media?.paused) media.play()?.catch(() => setAutoplayBlocked(true));
    }
  }, [isPageFullscreen, portalHost, getTechVideoEl]);

  useLayoutEffect(() => () => { portalHost?.remove(); }, [portalHost]);

  useEffect(() => {
    if (!isPageFullscreen) return;
    const savedScroll = { x: window.scrollX, y: window.scrollY };
    const bodyProperties = ['position', 'top', 'left', 'width'].map((property) => ({
      property, value: document.body.style.getPropertyValue(property),
      priority: document.body.style.getPropertyPriority(property),
    }));
    // Safari ignores overflow-only locking. Preserve the exact scroll offset
    // and all existing body styles, including their priorities, on exit.
    document.body.style.setProperty('position', 'fixed', 'important');
    document.body.style.setProperty('top', `${-savedScroll.y}px`, 'important');
    document.body.style.setProperty('left', `${-savedScroll.x}px`, 'important');
    document.body.style.setProperty('width', '100%', 'important');
    const elements = [document.body, document.documentElement];
    const previous = elements.map((element) => ({
      element,
      value: element.style.getPropertyValue('overflow'),
      priority: element.style.getPropertyPriority('overflow'),
      axes: ['overflow-x', 'overflow-y'].map((property) => ({
        property,
        value: element.style.getPropertyValue(property),
        priority: element.style.getPropertyPriority(property),
      })),
    }));
    for (const element of elements)
      element.style.setProperty('overflow', 'hidden', 'important');
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsPageFullscreen(false);
    };
    document.addEventListener('keydown', escape);
    return () => {
      for (const { element, value, priority, axes } of previous) {
        element.style.removeProperty('overflow');
        element.style.removeProperty('overflow-x');
        element.style.removeProperty('overflow-y');
        if (value) element.style.setProperty('overflow', value, priority);
        for (const axis of axes) {
          if (axis.value) element.style.setProperty(axis.property, axis.value, axis.priority);
        }
      }
      for (const { property, value, priority } of bodyProperties) {
        document.body.style.removeProperty(property);
        if (value) document.body.style.setProperty(property, value, priority);
      }
      // No scroll call is needed for the overwhelmingly common top-of-page case.
      if (savedScroll.x || savedScroll.y) window.scrollTo(savedScroll.x, savedScroll.y);
      document.removeEventListener('keydown', escape);
    };
  }, [isPageFullscreen]);

  useEffect(() => {
    playerRef.current?.trigger('resize');
  }, [isPageFullscreen, isRotatedFullscreen, layoutEpoch]);

  const initHls = useCallback(
    (videoEl: HTMLVideoElement, sourceUrl: string) => {
      if (!mountedRef.current) return;
      if (!sourceUrl) return;
      let proxyUrl = sourceUrl;
      if (!sourceUrl.includes('/api/proxy/')) {
        proxyUrl = `/api/proxy/m3u8?url=${encodeURIComponent(sourceUrl)}&allowCORS=false&moontv-source=${encodeURIComponent(seriesId || 'global')}`;
      } else if (
        getTechVideoEl()?.canPlayType('application/vnd.apple.mpegurl')
      ) {
        videoEl.src = proxyUrl;
        try {
          videoEl.load();
        } catch {
          /* empty */
        }
        armAutoplay(videoEl);
        return;
      }

      if (Hls.isSupported()) {
        if (hlsRef.current) hlsRef.current.destroy();
        const HlsClass = Hls as any;
        const hls = new HlsClass({
          enableWorker: true,
          lowLatencyMode: playbackIsLiveRef.current,
          loader: customHlsLoaderFactory
            ? customHlsLoaderFactory(HlsClass)
            : HlsClass.DefaultConfig?.loader,
          xhrSetup: (xhr: any) => {
            xhr.withCredentials = false;
          },
        });
        hlsRef.current = hls;
        hls.loadSource(proxyUrl);
        hls.attachMedia(videoEl);
        // Ensure no native controls interfere
        videoEl.controls = false;
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          if (configRef.current.autoPlay) tryPlayNow();
        });

        // FIX: HLS Error Handling & Sound Recovery
        hls.on('hlsError', (_event: any, data: any) => {
          if (data.fatal) {
            const errorPayload = {
              code: 2,
              type: data.type,
              details: data.details,
              fatal: data.fatal,
              responseCode: data?.response?.code,
              responseText: data?.response?.text,
            };
            reportPlaybackError(errorPayload);
            switch (data.type) {
              case 'networkError':
                console.warn(
                  '[HLS] Fatal network error encountered, trying to recover',
                );
                hls.startLoad();
                break;
              case 'mediaError': {
                console.warn(
                  '[HLS] Fatal media error encountered, trying to recover',
                );
                hls.recoverMediaError();
                // Force volume update to wake up audio engine
                const p = playerRef.current;
                if (p) {
                  const vol = p.volume();
                  p.volume(0);
                  setTimeout(() => p.volume(vol), 50);
                }
                break;
              }
              default:
                // Cannot recover, reloading source
                console.error(
                  '[HLS] Unrecoverable error, destroying HLS instance',
                );
                hls.destroy();
                // Trigger re-init via effect dependency
                initHlsRef.current?.(videoEl, proxyUrl);
                break;
            }
          }
        });
      }
    },
    [
      seriesId,
      customHlsLoaderFactory,
      armAutoplay,
      getTechVideoEl,
      tryPlayNow,
      reportPlaybackError,
    ],
  );

  useEffect(() => {
    initHlsRef.current = initHls;
  }, [initHls]);

  const disposeStandby = useCallback((standby: StandbyEpisode) => {
    if (standbyRef.current !== standby) return;
    standbyRef.current = null;
    standby.controller.abort();
    standby.hls?.destroy();
    standby.player.dispose();
  }, []);

  const advanceFromEnd = useCallback(async (outgoing: VideoJsPlayerInstance) => {
    if (episodeHandoffRef.current) return;
    let standby = standbyRef.current;
    const preparation = standby ? undefined : callbacksRef.current.getNextEpisodePreparation?.();
    const outgoingVideo = playerVideo(outgoing) as (HTMLVideoElement & {
      webkitCurrentPlaybackTargetIsWireless?: boolean;
      webkitPresentationMode?: string;
    }) | null;
    const externalPresentation = outgoingVideo && (
      outgoingVideo.remote?.state === 'connected' ||
      outgoingVideo.webkitCurrentPlaybackTargetIsWireless ||
      document.pictureInPictureElement === outgoingVideo ||
      (outgoingVideo.webkitPresentationMode && outgoingVideo.webkitPresentationMode !== 'inline')
    );
    if (
      (!standby && !preparation) || !configRef.current.autoPlay ||
      !callbacksRef.current.onPreloadedAdvance || externalPresentation
    ) {
      setIsPlaying(false);
      callbacksRef.current.onEnded?.();
      return;
    }

    const controller = new AbortController();
    episodeHandoffRef.current = controller;
    const sourceEpoch = sourceSwitchEpochRef.current;
    const playbackIntent = playbackIntentRef.current;
    const ownsHandoff = () => !controller.signal.aborted && mountedRef.current &&
      playerRef.current === outgoing && sourceSwitchEpochRef.current === sourceEpoch &&
      playbackIntentRef.current === playbackIntent && outgoing.ended();
    const deadline = performance.now() + EPISODE_HANDOFF_GRACE_MS;
    let incoming: HTMLVideoElement | null = null;
    let ready = false;

    try {
      if (!standby && preparation) {
        // The metadata probe and media transfer share one grace period.
        standby = await new Promise<StandbyEpisode | null>((resolve) => {
          const finish = (episode: StandbyEpisode | null) => {
            if (standbyArrivalRef.current !== finish) return;
            standbyArrivalRef.current = null;
            window.clearTimeout(timer);
            controller.signal.removeEventListener('abort', cancel);
            resolve(episode);
          };
          const cancel = () => finish(null);
          const timer = window.setTimeout(cancel, deadline - performance.now());
          standbyArrivalRef.current = finish;
          controller.signal.addEventListener('abort', cancel, { once: true });
          void preparation.catch(cancel);
        });
      }
      if (standby && standbyRef.current === standby && ownsHandoff()) {
        const stagedPlayer = standby.player;
        incoming = playerVideo(stagedPlayer);
        if (incoming && !incoming.error) {
          const volume = outgoing.volume();
          if (volume !== undefined) stagedPlayer.volume(volume);
          stagedPlayer.muted(!!outgoing.muted());
          applyPlaybackRate(stagedPlayer);
          ready = await playToFirstEpisodeFrame(
            incoming, () => stagedPlayer.play(), standby.controller.signal,
            deadline - performance.now(),
          );
        }
      }
    } finally {
      if (episodeHandoffRef.current === controller) episodeHandoffRef.current = null;
    }
    if (!ownsHandoff()) {
      if (standby && incoming) disposeStandby(standby);
      return;
    }
    if (!standby || !incoming || !ready || !Number.isFinite(incoming.duration) ||
      standbyRef.current !== standby) {
      if (standby) disposeStandby(standby);
      setIsPlaying(false);
      callbacksRef.current.onEnded?.();
      return;
    }
    // The page saves progress against the outgoing player before we give it
    // the incoming one. It may also reject a handoff after a manual selection.
    if (!callbacksRef.current.onPreloadedAdvance?.(standby.url)) {
      disposeStandby(standby);
      setIsPlaying(false);
      return;
    }

    const previous = sourceMetadataRef.current;
    const uiKey = promotedSourceRef.current?.uiKey ?? previous?.logicalUrl ?? standby.finalUrl;
    previous?.owner?.invalidate();
    const epoch = ++sourceSwitchEpochRef.current;
    sourceMetadataRef.current = {
      epoch, logicalUrl: standby.finalUrl, previousUrl: '', video: incoming,
      owner: createVideoMetadataOwner(incoming, standby.finalUrl, window.location.href, ''),
    };
    promotedSourceRef.current = { url: standby.finalUrl, uiKey, pending: true };
    setContinuousSource({ url: standby.finalUrl, uiKey });
    standbyRef.current = null;
    playerRef.current = standby.player;
    standby.player.el().removeAttribute('data-episode-standby');
    standby.player.el().removeAttribute('aria-hidden');
    hlsRef.current?.destroy();
    hlsRef.current = standby.hls ?? null;
    outgoing.dispose();

    isSwitchingRef.current = false;
    setAutoplayBlocked(false);
    setIsPlaying(true);
    setPlayedSource(standby.finalUrl);
    setCurrentTime(incoming.currentTime);
    setDuration(incoming.duration);
    setDecodedDimensions({ width: incoming.videoWidth, height: incoming.videoHeight });
    setTechEpoch((value) => value + 1);
    callbacksRef.current.onReady?.(standby.player);
    callbacksRef.current.onVideoDimensionsChange?.(incoming.videoWidth, incoming.videoHeight, standby.url);
  }, [applyPlaybackRate, disposeStandby]);

  useEffect(() => {
    if (
      !shortDrama || isLive || playbackIsLive || !autoPlay || !nextEpisodeUrl ||
      !inEpisodePreloadWindow || !finalUrl || playedSource !== finalUrl || !createPlayerRef.current ||
      /\/api\/proxy\/(?:ts|flv)(?:\?|$)|\.(?:ts|flv)(?:\?|$)/i.test(nextEpisodeUrl)
    ) return;

    const player = createPlayerRef.current(true);
    const standby: StandbyEpisode = {
      url: nextEpisodeUrl,
      finalUrl: withReloadTrigger(nextEpisodeUrl, reloadTrigger),
      player,
      controller: new AbortController(),
    };
    standbyRef.current = standby;
    const video = playerVideo(player);
    if (!video) {
      disposeStandby(standby);
      return;
    }
    if (casEnabledRef.current) video.crossOrigin = 'anonymous';
    // Only the active player publishes errors. A failed speculative load can
    // simply be attempted through the regular path when the episode is selected.
    player.on('error', () => disposeStandby(standby));
    if (enableSkip && skipIntroTime > 0) {
      player.one('loadedmetadata', () => {
        const duration = video.duration;
        if (Number.isFinite(duration) && skipIntroTime < duration)
          player.currentTime(skipIntroTime);
      });
    }
    const hls = isHlsSource(standby.finalUrl);
    if (hls && customHlsLoaderFactory) {
      const source = standby.finalUrl.includes('/api/proxy/') ? standby.finalUrl
        : `/api/proxy/m3u8?url=${encodeURIComponent(standby.finalUrl)}&allowCORS=false&moontv-source=${encodeURIComponent(seriesId || 'global')}`;
      if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = source;
      } else if (Hls.isSupported()) {
        const engine = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
          maxBufferLength: 12,
          loader: customHlsLoaderFactory(Hls),
        });
        standby.hls = engine;
        engine.on(Hls.Events.ERROR, (_event, data) => {
          if (!data.fatal) return;
          if (playerRef.current === player) reportPlaybackError({
            code: 2, message: data.details, responseCode: data.response?.code,
          });
          else disposeStandby(standby);
        });
        engine.loadSource(source);
        engine.attachMedia(video);
      } else {
        disposeStandby(standby);
      }
    } else {
      const source = hls && /^https?:\/\//i.test(standby.finalUrl) &&
        !standby.finalUrl.includes('/api/proxy/')
        ? `/api/proxy/m3u8?url=${encodeURIComponent(standby.finalUrl)}&moontv-source=${encodeURIComponent(seriesId || 'global')}`
        : standby.finalUrl;
      player.src({ src: source, type: hls ? 'application/x-mpegURL' : 'video/mp4' });
    }
    if (standbyRef.current === standby) standbyArrivalRef.current?.(standby);
    return () => disposeStandby(standby);
  }, [
    shortDrama, isLive, playbackIsLive, autoPlay, nextEpisodeUrl, finalUrl,
    inEpisodePreloadWindow, playedSource, reloadTrigger, enableSkip, skipIntroTime, customHlsLoaderFactory,
    seriesId, reportPlaybackError, disposeStandby, techEpoch,
  ]);

  useEffect(() => {
    if (!playerReady || !playerRef.current) return;
    if (promotedSourceRef.current?.url === finalUrl && promotedSourceRef.current.pending) {
      promotedSourceRef.current.pending = false;
      return;
    }
    episodeHandoffRef.current?.abort();
    promotedSourceRef.current = null;
    setContinuousSource(null);
    const switchEpoch = ++sourceSwitchEpochRef.current;
    const ownsEpoch = () => sourceSwitchEpochRef.current === switchEpoch;
    hasSourceRef.current = false;
    setPlayedSource('');
    const previousVideo = getTechVideoEl();
    const previousUrl = previousVideo?.currentSrc || previousVideo?.src || '';
    sourceMetadataRef.current?.owner?.invalidate();
    sourceMetadataRef.current = {
      epoch: switchEpoch, logicalUrl: finalUrl, previousUrl, video: previousVideo,
      owner: previousVideo ? createVideoMetadataOwner(previousVideo, finalUrl, window.location.href, previousUrl) : null,
    };
    // A same-URL source/type reattachment is still a new media epoch. Never
    // commit a pointer baseline or delayed tap belonging to its predecessor.
    progressDragCleanupRef.current?.();
    unifiedSeekRef.current.cancel();
    if (singleTapTimeoutRef.current) clearTimeout(singleTapTimeoutRef.current);
    singleTapTimeoutRef.current = null;
    lastTapRef.current = { time: 0, x: 0, y: 0 };
    let switchCancelled = false;
    const isStaleSwitch = () =>
      switchCancelled ||
      !ownsEpoch() ||
      !mountedRef.current;

    // FIX: Reset state for new source (since we reuse component)
    if (mountedRef.current) {
      setDecodedDimensions({ width: 0, height: 0 });
      callbacksRef.current.onVideoDimensionsChange?.(0, 0, url);
      setPortraitFit('auto');
      setCurrentTime(0);
      setDuration(0);
      setSeekingTime(null);
      setIsPlaying(false);
    }

    // Force CAS lifecycle to restart on every source switch. This prevents
    // stale shader overlays from masking a newly attached video track.
    setTechEpoch((prev) => prev + 1);

    isSwitchingRef.current = true;
    autoplayEpochRef.current += 1;
    clearAutoplayRetry();
    if (switchGuardRef.current) clearTimeout(switchGuardRef.current);
    switchGuardRef.current = window.setTimeout(() => {
      if (mountedRef.current) isSwitchingRef.current = false;
    }, 3000);

    clearNativeAutoplayListeners();

    // Clean up any previous direct MSE player
    if (playerRef.current && (playerRef.current as any).__mseCleanup) {
      (playerRef.current as any).__mseCleanup();
      (playerRef.current as any).__mseCleanup = null;
    }

    // An empty URL means the next episode has no media attached yet.
    // Passing it to Video.js leaves the previous source available to play.
    if (!finalUrl) {
      getTechVideoEl()?.pause();
      hlsRef.current?.destroy();
      hlsRef.current = null;
      setAutoplayBlocked(false);
      return;
    }
    hasSourceRef.current = true;

    const mime = (type || '').toLowerCase();
    const isHls = isHlsSource(finalUrl, mime);
    const nativeMedia =
      mime.startsWith('audio/') || /video\/(mp4|webm|ogg)/.test(mime);
    const isTs =
      !isHls &&
      !nativeMedia &&
      (mime === 'video/mp2t' ||
        mime === 'ts' ||
        finalUrl.includes('/api/proxy/ts'));
    const isFlv =
      !isHls &&
      !nativeMedia &&
      (mime === 'video/x-flv' ||
        mime === 'flv' ||
        finalUrl.includes('/api/proxy/flv') ||
        /\.flv(?:\?|$)/i.test(finalUrl));
    // Otherwise, rely on Video.js (VHS or Native) to handle it via player.src()
    if (isHls && customHlsLoaderFactory) {
      // FIX: Force stop previous playback synchronously
      try {
        const v = getTechVideoEl();
        if (v) {
          v.pause();
          // v.removeAttribute('src'); // REMOVED: Causes FS exit
          // v.load(); // REMOVED: Causes FS exit
        }
      } catch {
        /* ignore */
      }

      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      (async () => {
        let v = getTechVideoEl();
        for (let i = 0; i < 10 && !v; i++) {
          await new Promise((r) => setTimeout(r, 50));
          if (isStaleSwitch()) return;
          v = getTechVideoEl();
        }
        if (isStaleSwitch()) return;
        if (v) initHls(v, finalUrl);
      })();
    } else {
      // Standard Video.js handling (HLS, FLV, MP4)
      // FIX: Force stop previous playback synchronously
      try {
        const v = getTechVideoEl();
        if (v) {
          v.pause();
          // v.removeAttribute('src'); // REMOVED: Causes FS exit
          // v.load(); // REMOVED: Causes FS exit
        }
      } catch {
        /* ignore */
      }

      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }

      // FLV/TS: Use MSE libraries directly (bypass Video.js native src handling)
      // This enables reconnection when the CDN closes the connection after
      // short-lived signed tokens expire.
      if (isFlv || isTs) {
        const streamLabel = isTs ? 'TS' : 'FLV';
        let src = finalUrl;
        if (
          /^https?:\/\//i.test(finalUrl) &&
          !finalUrl.includes('/api/proxy/')
        ) {
          const enc = encodeURIComponent(finalUrl);
          const srcParam = encodeURIComponent(seriesId || 'global');
          src = isTs
            ? `/api/proxy/ts?url=${enc}&moontv-source=${srcParam}`
            : `/api/proxy/flv?url=${enc}&moontv-source=${srcParam}`;
        }

        // Clear previous error overlay
        (playerRef.current as any).error(null);

        // Attach MSE library directly to the underlying <video> element
        (async () => {
          let v = getTechVideoEl();
          for (let i = 0; i < 10 && !v; i++) {
            await new Promise((r) => setTimeout(r, 50));
            if (isStaleSwitch()) return;
            v = getTechVideoEl();
          }
          if (!v || isStaleSwitch()) return;

          // Destroy any previous direct MSE player
          if ((window as any).__msePlayer) {
            try {
              (window as any).__msePlayer.pause();
              (window as any).__msePlayer.unload();
              (window as any).__msePlayer.detachMediaElement();
              (window as any).__msePlayer.destroy();
            } catch {
              /* ignore */
            }
            (window as any).__msePlayer = null;
          }

          const mseLib = window.mpegts || (isFlv ? window.flvjs : undefined);
          if (!mseLib || !mseLib.isSupported?.()) {
            reportPlaybackError({
              code: 4,
              message: 'This browser requires HLS compatibility playback',
            });
            return;
          }

          // Tell Video.js to clear previous error state; we attach media via MSE directly.
          if (playerRef.current) {
            try {
              (playerRef.current as any).error(null);
            } catch {
              /* ignore */
            }
          }

          let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
          let playRetryTimer: ReturnType<typeof setTimeout> | null = null;
          let stallWatchTimer: ReturnType<typeof setInterval> | null = null;
          let continuityProbeTimer: ReturnType<typeof setTimeout> | null = null;
          let endedHandler: (() => void) | null = null;
          let reconnectCount = 0;
          const MAX_RECONNECTS = 50;
          const RECONNECT_MIN_INTERVAL_MS = 8000;
          const TARGET_LIVE_BUFFER_SECONDS = 20;
          const MIN_CONTINUITY_RELOAD_MS = 2000;
          let lastReconnectAt = 0;
          let lastContinuityReloadAt = 0;
          let stopReconnect = false;
          let creatingPlayer = false;
          let loadingCompleted = false;
          let consecutiveRetryable403 = 0;

          const clearTimers = () => {
            if (reconnectTimer) {
              clearTimeout(reconnectTimer);
              reconnectTimer = null;
            }
            if (playRetryTimer) {
              clearTimeout(playRetryTimer);
              playRetryTimer = null;
            }
            if (stallWatchTimer) {
              clearInterval(stallWatchTimer);
              stallWatchTimer = null;
            }
            if (continuityProbeTimer) {
              clearTimeout(continuityProbeTimer);
              continuityProbeTimer = null;
            }
          };

          const destroyPlayer = (fp: any) => {
            clearTimers();
            try {
              fp.pause();
              fp.unload();
              fp.detachMediaElement();
              fp.destroy();
            } catch {
              /* ignore */
            }
            if ((window as any).__msePlayer === fp) {
              (window as any).__msePlayer = null;
            }
            if (endedHandler && v) {
              try {
                v.removeEventListener('ended', endedHandler);
              } catch {
                /* ignore */
              }
              endedHandler = null;
            }
          };

          const scheduleReconnect = (delayMs: number, force = false) => {
            if (!mountedRef.current || stopReconnect) return;
            if (reconnectCount > MAX_RECONNECTS) {
              console.error(`[${streamLabel}] Max reconnects reached`);
              reportPlaybackError({
                code: 2,
                message:
                  'This source stopped responding. Retry or choose another channel.',
              });
              stopReconnect = true;
              return;
            }
            if (
              !force &&
              Date.now() - lastReconnectAt < RECONNECT_MIN_INTERVAL_MS
            ) {
              return;
            }
            if (reconnectTimer) return;
            reconnectTimer = setTimeout(() => {
              reconnectTimer = null;
              if (mountedRef.current && !stopReconnect) {
                lastReconnectAt = Date.now();
                createPlayer();
              }
            }, delayMs);
          };

          const getBufferAhead = (videoEl: HTMLVideoElement | null) => {
            if (!videoEl || videoEl.buffered.length === 0) return 0;
            const end = videoEl.buffered.end(videoEl.buffered.length - 1);
            return Math.max(0, end - videoEl.currentTime);
          };

          const createPlayer = () => {
            if (!mountedRef.current || stopReconnect || creatingPlayer) return;
            creatingPlayer = true;
            try {
              console.log(`[${streamLabel}] Creating player for:`, src);
              const fp = mseLib.createPlayer(
                {
                  type: isTs ? 'mpegts' : 'flv',
                  url: src,
                  isLive: true,
                  hasAudio: true,
                  hasVideo: true,
                  cors: true,
                  withCredentials: false,
                },
                {
                  // Some environments/chunking setups break flv.js worker bundle
                  // resolution and throw "Class extends value undefined".
                  // Keep transmuxing on main thread for reliability.
                  enableWorker: false,
                  enableStashBuffer: true,
                  // Larger stash helps absorb jitter and build a deeper live buffer.
                  stashInitialSize: 1024 * 1024,
                  lazyLoad: false,
                  // Keep more buffered media in MSE; avoid aggressively trimming to tiny windows.
                  autoCleanupSourceBuffer: false,
                  autoCleanupMaxBackwardDuration: 90,
                  autoCleanupMinBackwardDuration: 45,
                  liveBufferLatencyChasing: false,
                  // Upstream live FLV commonly ignores HTTP Range and always returns 200 stream.
                  // 'param' avoids range-based reconnect/seek behavior that can stall on some CDNs.
                  seekType: 'param',
                },
              );

              fp.attachMediaElement(v!);
              fp.load();
              loadingCompleted = false;

              endedHandler = () => {
                if (
                  stopReconnect ||
                  !mountedRef.current ||
                  (window as any).__msePlayer !== fp
                ) {
                  return;
                }
                // Live FLV gateways often close each pull after a few seconds.
                // If media reaches ended, immediately reopen to continue.
                reconnectCount++;
                console.warn(
                  `[${streamLabel}] Media ended, reopening live stream`,
                );
                destroyPlayer(fp);
                scheduleReconnect(200, true);
              };
              v?.addEventListener('ended', endedHandler);

              // FIX: Aggressive auto-play bypass: mute before play
              v.muted = true;

              // Ensure play is called after load
              setTimeout(() => {
                if (mountedRef.current && (window as any).__msePlayer === fp) {
                  console.log(`[${streamLabel}] Attempting play()...`);
                  fp.play()
                    .then(() => {
                      if (v) v.muted = false;
                    })
                    .catch((e: any) => {
                      if (
                        stopReconnect ||
                        !mountedRef.current ||
                        (window as any).__msePlayer !== fp
                      ) {
                        return;
                      }
                      if (e?.name === 'AbortError') {
                        console.debug(
                          `[${streamLabel}] play() interrupted during transition`,
                        );
                      } else {
                        console.warn(
                          `[${streamLabel}] Play failed, retrying in 500ms:`,
                          e,
                        );
                      }
                      // Second attempt if first one was caught in a race
                      playRetryTimer = setTimeout(() => {
                        playRetryTimer = null;
                        if (
                          !stopReconnect &&
                          mountedRef.current &&
                          (window as any).__msePlayer === fp
                        ) {
                          fp.play()
                            .then(() => {
                              if (v) v.muted = false;
                            })
                            .catch((e2: any) =>
                              e2?.name === 'AbortError'
                                ? console.debug(
                                    `[${streamLabel}] Final play interrupted during transition`,
                                  )
                                : console.error(
                                    `[${streamLabel}] Final play failure:`,
                                    e2,
                                  ),
                            );
                        }
                      }, 500);
                    });
                }
              }, 100);
              (window as any).__msePlayer = fp;
              let lastVideoTime = v?.currentTime ?? 0;
              let stagnantTicks = 0;
              let starvationTicks = 0;
              // Some upstreams (notably unstable FLV gateways) can stop sending
              // frames without triggering an explicit flv.js error event.
              // Detect stalled playback and force a reconnect.
              stallWatchTimer = setInterval(() => {
                if (
                  stopReconnect ||
                  !mountedRef.current ||
                  (window as any).__msePlayer !== fp
                ) {
                  return;
                }
                const current = v?.currentTime ?? 0;
                const isPaused = v?.paused ?? true;
                const hasFutureData = (v?.readyState ?? 0) >= 2;
                const bufferAhead = getBufferAhead(v ?? null);
                if (!isPaused) {
                  // FLV live streams may carry non-zero PTS. If currentTime sits
                  // at 0 while data starts later, jump to buffered start.
                  if ((v?.buffered.length ?? 0) > 0) {
                    const start = v!.buffered.start(0);
                    if (current + 0.05 < start) {
                      try {
                        v!.currentTime = start + 0.1;
                      } catch {
                        /* ignore */
                      }
                    }
                  }

                  if (hasFutureData) {
                    starvationTicks = 0;
                    if (Math.abs(current - lastVideoTime) < 0.01) {
                      stagnantTicks++;
                    } else {
                      stagnantTicks = 0;
                      lastVideoTime = current;
                    }
                    if (
                      (loadingCompleted && stagnantTicks >= 6) ||
                      stagnantTicks >= 20
                    ) {
                      console.warn(
                        `[${streamLabel}] Playback stalled, forcing reconnect`,
                      );
                      reconnectCount++;
                      destroyPlayer(fp);
                      scheduleReconnect(300);
                    }
                  } else {
                    stagnantTicks = 0;
                    starvationTicks++;
                    if (
                      (loadingCompleted && starvationTicks >= 6) ||
                      starvationTicks >= 20
                    ) {
                      console.warn(
                        `[${streamLabel}] Buffer starvation detected, reconnecting`,
                      );
                      reconnectCount++;
                      destroyPlayer(fp);
                      scheduleReconnect(300);
                    }
                  }
                }
              }, 500);

              // Some gateways close and reopen frequently; only reconnect when
              // playback time actually stops after LOADING_COMPLETE.
              fp.on(mseLib.Events.LOADING_COMPLETE, () => {
                console.warn(
                  `[${streamLabel}] Loading complete, probing continuity...`,
                );
                if (!mountedRef.current || stopReconnect) return;
                loadingCompleted = true;
                if (continuityProbeTimer) {
                  clearTimeout(continuityProbeTimer);
                }
                continuityProbeTimer = setTimeout(() => {
                  continuityProbeTimer = null;
                  if (
                    stopReconnect ||
                    !mountedRef.current ||
                    (window as any).__msePlayer !== fp
                  ) {
                    return;
                  }
                  const bufferAhead = getBufferAhead(v ?? null);
                  const shouldExtend =
                    bufferAhead < TARGET_LIVE_BUFFER_SECONDS &&
                    Date.now() - lastContinuityReloadAt >
                      MIN_CONTINUITY_RELOAD_MS;
                  if (shouldExtend) {
                    lastContinuityReloadAt = Date.now();
                    reconnectCount++;
                    console.warn(
                      `[${streamLabel}] Soft reload to extend live buffer`,
                    );
                    destroyPlayer(fp);
                    scheduleReconnect(250, true);
                  }
                }, 1200);
              });

              fp.on(
                mseLib.Events.ERROR,
                (errType: string, errDetail: string, errInfo?: any) => {
                  console.error(
                    `[${streamLabel}] Error:`,
                    errType,
                    errDetail,
                    errInfo,
                  );
                  if (errType !== mseLib.ErrorTypes.NETWORK_ERROR) {
                    reportPlaybackError({
                      code: 3,
                      type: errType,
                      details: errDetail,
                    });
                  }
                  const statusCode =
                    typeof errInfo?.code === 'number' ? errInfo.code : null;
                  const retryable403 =
                    statusCode === 403 &&
                    /jdshipin\.com|douzhicloud\.site|zxyxndc\.top/i.test(src);
                  if (retryable403) {
                    consecutiveRetryable403 += 1;
                  } else if (statusCode !== 403) {
                    consecutiveRetryable403 = 0;
                  }
                  if (consecutiveRetryable403 >= 8) {
                    stopReconnect = true;
                    console.warn(
                      `[${streamLabel}] Repeated upstream 403, stop reconnecting`,
                    );
                    destroyPlayer(fp);
                    return;
                  }
                  const terminalHttpError =
                    errDetail === 'HttpStatusCodeInvalid' &&
                    (statusCode === 401 ||
                      (statusCode === 403 && !retryable403) ||
                      statusCode === 404);
                  if (terminalHttpError) {
                    reportPlaybackError({
                      code: 2,
                      message: `Source unavailable (HTTP ${statusCode}). Try another source for this channel.`,
                    });
                    stopReconnect = true;
                    console.warn(
                      `[${streamLabel}] Terminal upstream status ${statusCode}, stop reconnecting`,
                    );
                    destroyPlayer(fp);
                    return;
                  }

                  if (!mountedRef.current || stopReconnect) return;
                  // On network errors, try reconnecting.
                  if (
                    errType === mseLib.ErrorTypes.NETWORK_ERROR ||
                    (errDetail === 'HttpStatusCodeInvalid' && retryable403)
                  ) {
                    reconnectCount++;
                    destroyPlayer(fp);
                    scheduleReconnect(retryable403 ? 6000 : 500);
                  }
                },
              );
            } finally {
              creatingPlayer = false;
            }
          };

          createPlayer();

          // Store cleanup for this effect
          const origCleanup = () => {
            stopReconnect = true;
            clearTimers();
            if ((window as any).__msePlayer) {
              try {
                (window as any).__msePlayer.pause();
                (window as any).__msePlayer.unload();
                (window as any).__msePlayer.detachMediaElement();
                (window as any).__msePlayer.destroy();
              } catch {
                /* ignore */
              }
              (window as any).__msePlayer = null;
            }
            try {
              if (v) {
                v.pause();
                v.removeAttribute('src');
                v.src = '';
                v.load();
              }
            } catch {
              /* ignore */
            }
          };
          // Save a reference for cleanup when url/type changes
          (playerRef.current as any).__mseCleanup = origCleanup;
        })();

        // Arm autoplay
        armAutoplay();
      } else {
        let src = finalUrl;
        // Ensure FLV/Proxy params are injected if needed
        if (/^https?:\/\//i.test(finalUrl)) {
          const enc = encodeURIComponent(finalUrl);
          const srcParam = encodeURIComponent(seriesId || 'global');
          // Only modify if not already proxied
          if (!finalUrl.includes('/api/proxy/')) {
            if (isHls) {
              // Determine if we need to force proxy usage or if URL is direct
              // For consistnecy with LivePageClient, we often use the passed proxied URL directly.
              // But if raw URL passed, proxy it:
              src = `/api/proxy/m3u8?url=${enc}&moontv-source=${srcParam}`;
            }
          }
        }

        const determinedType = isHls
          ? 'application/x-mpegURL'
          : type || 'video/mp4';

        // FIX: Clear any previous error overlay before setting new source
        (playerRef.current as any).error(null);

        playerRef.current.src({
          src,
          type: determinedType,
        });

        // Arm autoplay for standard handling
        armAutoplay();
      }
    }

    return () => {
      switchCancelled = true;
      if (ownsEpoch()) {
        hasSourceRef.current = false;
        clearAutoplayRetry();
        sourceMetadataRef.current?.owner?.invalidate();
      }
    };
  }, [
    finalUrl,
    type,
    playerReady,
    initHls,
    getTechVideoEl,
    armAutoplay,
    clearNativeAutoplayListeners,
    clearAutoplayRetry,
    seriesId,
    customHlsLoaderFactory,
    reportPlaybackError,
    url,
  ]);

  // Bind the actual current video, including direct MSE/native paths. Do not
  // read cached dimensions immediately after a source switch: they may belong
  // to the previous episode while a new source is still being attached.
  useEffect(() => {
    if (!playerReady) return;
    const video = getTechVideoEl();
    if (!video) return;
    const epoch = sourceSwitchEpochRef.current;
    const current = () =>
      mountedRef.current &&
      epoch === sourceSwitchEpochRef.current &&
      getTechVideoEl() === video &&
      sourceMetadataRef.current?.epoch === epoch;
    const update = () => {
      if (!current()) return;
      const attachment = sourceMetadataRef.current!;
      if (attachment.video !== video || !attachment.owner) {
        attachment.video = video;
        attachment.owner = createVideoMetadataOwner(video, attachment.logicalUrl, window.location.href, attachment.previousUrl);
      }
      // Native/proxy URLs must match this logical source. MSE blobs must be a
      // new attachment, never the reused previous source's still-decoded frame.
      if (!attachment.owner.arm(video.src || video.currentSrc, attachment.logicalUrl) || !attachment.owner.canRead()) return;
      if (video.readyState >= 2) motionRef.current?.ready(url);
      setDecodedDimensions({ width: video.videoWidth, height: video.videoHeight });
      callbacksRef.current.onVideoDimensionsChange?.(video.videoWidth, video.videoHeight, url);
    };
    const clear = () => {
      if (current()) {
        setDecodedDimensions({ width: 0, height: 0 });
        callbacksRef.current.onVideoDimensionsChange?.(0, 0, url);
      }
    };
    const nativeFullscreen = () => setIsPageFullscreen(false);
    video.addEventListener('loadedmetadata', update);
    video.addEventListener('loadeddata', update);
    video.addEventListener('resize', update);
    video.addEventListener('emptied', clear);
    video.addEventListener('loadstart', clear);
    video.addEventListener('webkitbeginfullscreen', nativeFullscreen);
    return () => {
      video.removeEventListener('loadedmetadata', update);
      video.removeEventListener('loadeddata', update);
      video.removeEventListener('resize', update);
      video.removeEventListener('emptied', clear);
      video.removeEventListener('loadstart', clear);
      video.removeEventListener('webkitbeginfullscreen', nativeFullscreen);
    };
  }, [playerReady, techEpoch, finalUrl, getTechVideoEl, url]);

  useEffect(() => {
    const wrapper = videoWrapperRef.current;
    if (!wrapper) return;
    wrapper.innerHTML = '';

    const handleFullscreenChange = () => {
      if (
        document.fullscreenElement ||
        (document as any).webkitFullscreenElement
      ) {
        setIsPageFullscreen(false);
      }
      setIsFullscreen(
        !!document.fullscreenElement ||
          !!(document as any).webkitFullscreenElement,
      );
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);

    let isCanceled = false;
    const createPlayer = (standby = false) => {
      const tag = document.createElement('video-js');
      Object.assign(tag.style, {
        width: '100%',
        height: '100%',
        position: 'absolute',
      });
      wrapper.appendChild(tag);
      const player = videojs(tag, {
        controls: false,
        autoplay: autoPlay,
        preload: 'auto',
        fluid: false,
        fill: true,
        poster,
        playsinline: true,
        userActions: { click: false, doubleClick: false },
        html5: {
          vhs: { overrideNative: true, xhr: { withCredentials: false } },
          hls: { overrideNative: true },
        },
        flvjs: {
          mediaDataSource: {
            isLive: playbackIsLive,
            cors: true,
            withCredentials: false,
          },
        },
        ...videoJsOptions,
        ...(standby ? { autoplay: false, muted: true } : {}),
      }) as unknown as VideoJsPlayerInstance;
      if (standby) {
        player.el().setAttribute('data-episode-standby', '');
        player.el().setAttribute('aria-hidden', 'true');
      } else playerRef.current = player;

      const isActive = () => mountedRef.current && playerRef.current === player;
      const clearSwitching = () => {
        if (!isActive()) return;
        isSwitchingRef.current = false;
        if (switchGuardRef.current) {
          clearTimeout(switchGuardRef.current);
          switchGuardRef.current = null;
        }
      };
      player.on('loadedmetadata', clearSwitching);
      player.on('canplay', clearSwitching);
      player.on('error', () => {
        if (!isActive()) return;
        clearSwitching();
        const err = player!.error();
        const hasDirectMsePlayer = !!(window as any).__msePlayer;
        if (hasDirectMsePlayer && Number(err?.code || 0) === 4) {
          const v = getTechVideoEl();
          const hasRenderableVideo =
            !!v && v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0;
          try {
            (player as any).error(null);
          } catch {
            /* ignore */
          }
          if (hasRenderableVideo) return;
        }
        reportPlaybackError({
          code: Number(err?.code || 0) || 0,
          message: err?.message || 'Player error',
          raw: err,
        });
        playbackTelemetryRef.current.onError(
          Number(err?.code || 0) || 0,
          err?.message || 'Player error',
        );
      });

      player.on('play', () => { if (isActive()) applyPlaybackRate(player); });
      player.on('playing', () => {
        if (isActive()) {
          const v = getTechVideoEl();
          setPlayedSource(sourceMetadataRef.current?.logicalUrl ?? '');
          const bufferAhead = v
            ? Number.parseFloat(getBufferedMetrics(v).bufferAhead)
            : undefined;
          playbackTelemetryRef.current.onPlaying(
            Number.isFinite(bufferAhead) ? bufferAhead : undefined,
          );
          setIsPlaying(true);
          if (pendingAutoplayRef.current) pendingAutoplayRef.current = false;
          clearSwitching();
          callbacksRef.current.onPlay?.();

          // FIX: Audio Context Resumption
          const AudioContext =
            window.AudioContext || (window as any).webkitAudioContext;
          if (AudioContext) {
            const ctx = new AudioContext();
            if (ctx.state === 'suspended') ctx.resume();
          }
        }
      });
      player.on('pause', () => {
        if (isActive()) {
          if ((standbyRef.current || callbacksRef.current.getNextEpisodePreparation?.()) &&
            player.ended()) return;
          setIsPlaying(false);
          if (!isSwitchingRef.current) pendingAutoplayRef.current = false;
          callbacksRef.current.onPause?.();
        }
      });
      player.on('waiting', () => {
        if (!isActive()) return;
        const v = getTechVideoEl();
        const bufferAhead = v
          ? Number.parseFloat(getBufferedMetrics(v).bufferAhead)
          : undefined;
        playbackTelemetryRef.current.onWaiting(
          Number.isFinite(bufferAhead) ? bufferAhead : undefined,
        );
      });
      // FIX: Update duration immediately on loadedmetadata/durationchange
      player.on('loadedmetadata', () => {
        if (!isActive()) return;
        applyPlaybackRate(player);
        // Orientation is read only by the current source-owned native listener.
        const d = player!.duration() || 0;
        if (Number.isFinite(d) && d > 0) setDuration(d);
        setPlaybackIsLive(
          detectLiveRuntime(
            player!,
            player!.tech?.(true)?.el?.() as HTMLVideoElement,
            d,
          ),
        );
        callbacksRef.current.onLoadedMetadata?.();
      });
      player.on('durationchange', () => {
        if (!isActive()) return;
        const d = player!.duration() || 0;
        if (Number.isFinite(d) && d > 0) setDuration(d);
        setPlaybackIsLive(
          detectLiveRuntime(
            player!,
            player!.tech?.(true)?.el?.() as HTMLVideoElement,
            d,
          ),
        );
      });
      player.on('timeupdate', () => {
        if (!isActive()) return;
        const t = player!.currentTime() || 0;
        let d = player!.duration() || 0;
        const native = player!.tech?.(true)?.el?.() as
          HTMLVideoElement | undefined;
        if (
          playbackIsLiveRef.current &&
          native &&
          !native.paused &&
          native.readyState >= 2 &&
          t > 0 &&
          codecFallbackEpochRef.current !== sourceSwitchEpochRef.current &&
          typeof MediaSource !== 'undefined' &&
          needsLiveCodecCompatibility(
            (player!.tech(true) as any).vhs?.playlists?.media?.()?.attributes,
            native.videoWidth,
            (mime) => MediaSource.isTypeSupported(mime),
          )
        ) {
          codecFallbackEpochRef.current = sourceSwitchEpochRef.current;
          reportPlaybackError({
            code: 4,
            message:
              'This browser requires compatibility playback for the video codec',
          });
        }
        if (!Number.isFinite(d) || d <= 0) {
          if (native && Number.isFinite(native.duration) && native.duration > 0)
            d = native.duration;
        }
        if (Number.isFinite(d) && d > 0)
          setDuration((prev) => (prev !== d ? d : prev));
        setPlaybackIsLive(detectLiveRuntime(player!, native, d));

        const isSeeking =
          isScrubbing || seekingTime !== null || unifiedSeek.isActive();
        if (!isSeeking) setCurrentTime(t);

        const { enableSkip, skipIntroTime, skipOutroTime } = configRef.current;
        if (enableSkip && skipIntroTime > 0 && t < skipIntroTime)
          player!.currentTime(skipIntroTime);
        callbacksRef.current.onTimeUpdate?.(t, d);
      });
      player.on('ended', () => {
        if (!isActive() || !hasSourceRef.current) return;
        if (!playbackIsLiveRef.current) {
          // A load listener or retry for this source must not restart it at EOF.
          autoplayEpochRef.current += 1;
          clearAutoplayRetry();
          clearNativeAutoplayListeners();
          void advanceFromEnd(player);
          return;
        }
        callbacksRef.current.onEnded?.();
      });
      player.on('enterpictureinpicture', () => { if (isActive()) setIsPiPActive(true); });
      player.on('leavepictureinpicture', () => { if (isActive()) setIsPiPActive(false); });
      player.ready(() => {
        if (isActive()) {
          setPlayerReady(true);
          callbacksRef.current.onReady?.(player!);
          const v = player!.tech?.(true)?.el?.() as
            HTMLVideoElement | undefined;
          if (v) {
            setPipSupported(
              (document.pictureInPictureEnabled &&
                !!(v as any).requestPictureInPicture) ||
                !!(v as any).webkitSetPresentationMode,
            );
            setHasAirPlay(
              !!(window as any).WebKitPlaybackTargetAvailabilityEvent,
            );
            if (casEnabledRef.current) v.crossOrigin = 'anonymous';
          }
        }
      });
      return player;
    };

    (async () => {
      try {
        const flvjs = (await import('flv.js')).default;
        const mpegts = (await import('mpegts.js')).default;
        if (typeof window !== 'undefined') {
          window.flvjs = flvjs;
          window.mpegts = mpegts;
        }
        // @ts-expect-error - videojs-flvjs has no types
        await import('videojs-flvjs');
      } catch (e) {
        console.warn('Failed to load MSE dependencies', e);
      }
      if (isCanceled) return;
      createPlayerRef.current = createPlayer;
      createPlayer();
    })();

    return () => {
      isCanceled = true;
      clearNativeAutoplayListeners();
      clearAutoplayRetry();
      createPlayerRef.current = null;
      episodeHandoffRef.current?.abort();
      if (standbyRef.current) disposeStandby(standbyRef.current);
      const player = playerRef.current;
      playerRef.current = null;
      if (player) {
        try {
          if (!player.paused()) player.pause();
          player.muted(true); // Ensure audio is cut
          player.src(''); // Clear source to release decoder
          player.load(); // Force unload
        } catch {
          /* ignore */
        }
        player.dispose();
      }
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener(
        'webkitfullscreenchange',
        handleFullscreenChange,
      );
    };
  }, [playerRef, reportPlaybackError]); // eslint-disable-line react-hooks/exhaustive-deps

  // FIX: Stall Detection & Recovery
  useEffect(() => {
    if (!playerReady || !playerRef.current) return;

    let lastTime = 0;
    let stallCount = 0;

    const interval = setInterval(() => {
      if (!mountedRef.current || !playerRef.current) return;
      const p = playerRef.current;

      // Only check if supposed to be playing
      if ((p as any).isDisposed?.() || p.paused() || p.scrubbing()) {
        stallCount = 0;
        return;
      }

      const current = p.currentTime() ?? 0;
      const delta = Math.abs(current - lastTime);

      // If moved less than 0.1s in 2s (and not at end)
      if (delta < 0.1 && (p.remainingTime() ?? 0) > 2) {
        stallCount++;
        // If stalled for 6 seconds (3 intervals)
        if (stallCount >= 3) {
          console.warn('[Player] Stall detected, nudging forward...');
          p.currentTime(current + 1); // Skip 1 second
          stallCount = 0; // Reset
        }
      } else {
        stallCount = 0;
      }
      lastTime = current;
    }, 2000);

    return () => clearInterval(interval);
  }, [playerReady]);

  const startBlockedPlayback = () => {
    const player = playerRef.current;
    if (!hasSourceRef.current || !autoplayBlocked || !player || player.isDisposed()) return;
    clearAutoplayRetry();
    const intent = ++playbackIntentRef.current;
    unlockAudio();
    pendingAutoplayRef.current = true;
    const epoch = autoplayEpochRef.current;
    const ownsAttempt = () => mountedRef.current &&
      autoplayEpochRef.current === epoch && playbackIntentRef.current === intent &&
      playerRef.current === player;
    // Call play synchronously within the trusted tap; never schedule a retry
    // that could undo a subsequent manual pause or act on another source.
    try {
      Promise.resolve(player.play()).then(() => {
        if (ownsAttempt()) setAutoplayBlocked(false);
      }).catch(() => {
        if (ownsAttempt()) {
          pendingAutoplayRef.current = false;
          setAutoplayBlocked(true);
        }
      });
    } catch {
      if (ownsAttempt()) {
        pendingAutoplayRef.current = false;
        setAutoplayBlocked(true);
      }
    }
  };

  const togglePlay = () => {
    if (!hasSourceRef.current) return;
    if (episodeHandoffRef.current) {
      episodeHandoffRef.current.abort();
      if (standbyRef.current) disposeStandby(standbyRef.current);
    }
    if (playerRef.current?.paused()) {
      if (autoplayBlocked) startBlockedPlayback();
      else {
        ++playbackIntentRef.current;
        clearAutoplayRetry();
        playerRef.current.play()?.catch(() => {
          /* empty */
        });
      }
    } else {
      ++playbackIntentRef.current;
      clearAutoplayRetry();
      playerRef.current?.pause();
    }
  };

  // FIX: Fullscreen Logic (Native Mobile Support)
  // FIX: Fullscreen Logic (Robust Native Support)
  const toggleFullscreen = async () => {
    // Mobile portrait keeps the custom controls/seek axes in both fullscreen actions.
    if (mobileUi) {
      await togglePageFullscreen();
      return;
    }
    const container = containerRef.current;
    const video = getTechVideoEl();
    // Native fullscreen owns its geometry; never compound it with page rotation.
    setIsPageFullscreen(false);

    // 1. Container Fullscreen (Priority for UI visibility)
    if (
      document.fullscreenEnabled ||
      (document as any).webkitFullscreenEnabled
    ) {
      if (!container) return;
      try {
        if (
          document.fullscreenElement ||
          (document as any).webkitFullscreenElement
        ) {
          if (document.exitFullscreen) await document.exitFullscreen();
          else if ((document as any).webkitExitFullscreen)
            await (document as any).webkitExitFullscreen();
        } else {
          if (container.requestFullscreen) await container.requestFullscreen();
          else if ((container as any).webkitRequestFullscreen)
            await (container as any).webkitRequestFullscreen();
        }
      } catch (e) {
        console.warn('Fullscreen toggle failed:', e);
      }
      return;
    }

    // 2. iOS Fallback
    if (video && (video as any).webkitEnterFullscreen) {
      if ((video as any).webkitDisplayingFullscreen)
        (video as any).webkitExitFullscreen?.();
      else (video as any).webkitEnterFullscreen();
    }
  };

  const togglePageFullscreen = async () => {
    // Safari requires playback to start inside the trusted control gesture.
    // Do not resume a deliberate pause when only changing the viewing mode.
    if (!isPageFullscreen) startBlockedPlayback();
    if (
      document.fullscreenElement ||
      (document as any).webkitFullscreenElement
    ) {
      try {
        if (document.exitFullscreen) await document.exitFullscreen();
        else await (document as any).webkitExitFullscreen?.();
      } catch {
        return;
      }
    }
    if (mountedRef.current) setIsPageFullscreen((active) => !active);
  };

  const rotatePortraitVideo = async () => {
    if (!isPageFullscreen) {
      pendingPortraitFitRef.current = 'rotated';
      await togglePageFullscreen();
    } else {
      startBlockedPlayback();
      setPortraitFit(isRotatedFullscreen ? 'upright' : 'rotated');
    }
  };

  const clearControlsHide = useCallback(() => {
    if (uiInteractTimeoutRef.current)
      clearTimeout(uiInteractTimeoutRef.current);
    uiInteractTimeoutRef.current = null;
  }, []);

  const handleInteraction = useCallback(() => {
    clearControlsHide();
    if (!autoHideEligibleRef.current) return;
    uiInteractTimeoutRef.current = window.setTimeout(() => {
      uiInteractTimeoutRef.current = null;
      if (mountedRef.current && autoHideEligibleRef.current)
        setControlsVisible(false);
    }, 3000);
  }, [clearControlsHide]);

  // Playback, menu and scrub transitions own the deadline, not the render
  // captured by the pointerdown that preceded a Play/Pause/Settings click.
  useEffect(() => {
    setControlsVisible(true);
    handleInteraction();
    return clearControlsHide;
  }, [autoHideEligible, autoplayBlocked, settingsOpen, sourceUiKey, type, handleInteraction, clearControlsHide]);

  const displayTime = seekingTime ?? currentTime;
  const progressPercent = playbackIsLive
    ? 100
    : duration > 0
      ? (displayTime / duration) * 100
      : 0;

  useEffect(() => {
    const id = 'lunatv-player-css-v13';
    if (!document.getElementById(id)) {
      const style = document.createElement('style');
      style.id = id;
      style.textContent = CSS;
      document.head.appendChild(style);
    }
  }, []);

  const fullscreenStyle = isPageFullscreen ? {
    '--player-fullscreen-width': `${isRotatedFullscreen ? viewport.height : viewport.width}px`,
    '--player-fullscreen-height': `${isRotatedFullscreen ? viewport.width : viewport.height}px`,
    '--player-fullscreen-left': `${viewport.left + (isRotatedFullscreen ? viewport.width / 2 : 0)}px`,
    '--player-fullscreen-top': `${viewport.top + (isRotatedFullscreen ? viewport.height / 2 : 0)}px`,
    '--player-fullscreen-transform': isRotatedFullscreen ? 'translate(-50%, -50%) rotate(90deg)' : 'none',
  } as CSSProperties : undefined;

  return (
    <div ref={inlineMountRef} className='player-inline-mount' style={{ width: '100%', height: '100%' }}>
    {portalHost && createPortal(<div
      className={`player-container ${className} group${isPageFullscreen ? ' videojs-page-fullscreen' : ''}${isRotatedFullscreen ? ' videojs-rotated-fullscreen' : ''}`}
      ref={containerRef}
      style={fullscreenStyle}
      data-fullscreen-rotation={isRotatedFullscreen ? '90' : '0'}
      data-mobile-ui={mobileUi}
      data-video-orientation={videoOrientation}
      data-page-fullscreen={isPageFullscreen}
      data-portrait-fit={portraitFit}
      onPointerMove={handleInteraction}
      onPointerDown={handleInteraction}
    >
      <div ref={pictureRef} className='episode-picture'>
      <div ref={videoWrapperRef} className='video-wrapper' />
      {autoplayBlocked && poster && (
        <div
          className='absolute inset-0 pointer-events-none bg-black/80 bg-contain bg-center bg-no-repeat'
          style={{ zIndex: 2, backgroundImage: `url(${poster})` }}
          aria-hidden='true'
        />
      )}

      </div>
      <div ref={cardRef} className='episode-slide-card' aria-hidden='true' hidden>
        {/* The transient preview reuses the poster URL already loaded by the player. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {animateSwipe && poster && <img src={poster} alt='' draggable={false} />}
        <canvas hidden />
        <span />
      </div>
      <div
        ref={setGestureNode}
        className='tap-layer'
        onClick={(e) => {
          unlockAudio();
          // NOTE: We do NOT stopPropagation here unless we handle double-tap
          // to verify it doesn't break other things. But generally it should be fine.

          const now = Date.now();
          const rect = e.currentTarget.getBoundingClientRect();
          const position = getPlayerPosition(
            e.clientX,
            e.clientY,
            rect,
            isRotatedFullscreen,
          );
          const x =
            position.x * (isRotatedFullscreen ? rect.height : rect.width);
          const y =
            position.y * (isRotatedFullscreen ? rect.width : rect.height);

          // Determine zone:
          // Left 35% -> Rewind
          // Right 35% -> Forward
          // Middle 30% -> Toggle Controls
          let isLeft = false;
          let isRight = false;

          // Logical left/right follow the displayed controls after a quarter-turn.
          if (position.x < 0.35) isLeft = true;
          else if (position.x > 0.65) isRight = true;

          const timeDiff = now - lastTapRef.current.time;
          const xDiff = Math.abs(x - lastTapRef.current.x);
          const yDiff = Math.abs(y - lastTapRef.current.y);

          // Double tap threshold: 300ms and reasonable distance
          if (timeDiff < 300 && xDiff < 50 && yDiff < 50) {
            // DOUBLE TAP DETECTED
            if (singleTapTimeoutRef.current) {
              clearTimeout(singleTapTimeoutRef.current);
              singleTapTimeoutRef.current = null;
            }

            if (isLeft) {
              // Rewind 10s
              const newTime = Math.max(0, currentTime - 10);
              setCurrentTime(newTime);
              playerRef.current?.currentTime(newTime);
              setDoubleTapFeedback({
                side: 'left',
                id: now,
                text: '-10s',
              });
            } else if (isRight) {
              // Forward 10s
              const newTime = Math.min(duration, currentTime + 10);
              setCurrentTime(newTime);
              playerRef.current?.currentTime(newTime);
              setDoubleTapFeedback({
                side: 'right',
                id: now,
                text: '+10s',
              });
            } else {
              // Center double tap - maybe just toggle controls immediately or ignore?
              // Let's just toggle controls strictly if it was pending, but we cleared it.
              // If we want double tapping center to toggle controls faster, we can call toggle.
              // But usually center double tap is Play/Pause (IG/TikTok style) or Zoom.
              // Providing no specific action for center double tap means it effectively cancels the single tap toggle.
              // Let's force toggle for center to be responsive.
              const newState = !controlsVisible;
              setControlsVisible(newState);
              if (newState) handleInteraction();
            }

            // Reset last tap so 3rd tap doesn't trigger another double tap immediately relative to 2nd
            // (Unless we want triple tap support, but standard is pairs)
            lastTapRef.current = { time: 0, x: 0, y: 0 };
          } else {
            // SINGLE TAP
            lastTapRef.current = { time: now, x, y };

            // Debounce toggle to wait for potential second tap
            if (singleTapTimeoutRef.current)
              clearTimeout(singleTapTimeoutRef.current);

            singleTapTimeoutRef.current = setTimeout(() => {
              if (settingsOpen) {
                setSettingsOpen(false);
                return;
              }
              const newState = !controlsVisible;
              setControlsVisible(newState);
              if (newState) handleInteraction();
              else if (uiInteractTimeoutRef.current)
                clearTimeout(uiInteractTimeoutRef.current);
              singleTapTimeoutRef.current = null;
            }, 250);
          }
        }}
      />

      {/* Double Tap Feedback Overlay */}
      {doubleTapFeedback && (
        <div
          key={doubleTapFeedback.id}
          className={`double-tap-feedback ${doubleTapFeedback.side}`}
          onAnimationEnd={() => setDoubleTapFeedback(null)}
        >
          <div className='feedback-icon'>
            {doubleTapFeedback.side === 'left' ? (
              <Icons.Replay10 />
            ) : (
              <Icons.Forward10 />
            )}
          </div>
          <div className='feedback-text'>{doubleTapFeedback.text}</div>
        </div>
      )}

      {seekingTime !== null && (
        <div className='seek-overlay-container'>
          <div className='seek-info-pill'>
            <span className='seek-time-large'>{formatTime(seekingTime)}</span>
            <span className='text-white/60 text-sm font-medium'>
              / {playbackIsLive ? 'LIVE' : formatTime(duration)}
            </span>
          </div>
        </div>
      )}

      {showStats && (
        <div style={statsOverlayStyle}>
          <div style={statsHeaderStyle}>
            <span style={statsTitleStyle}>Stats for Nerds</span>
            <button
              type='button'
              style={statsPanelButtonStyle}
              onClick={() => setShowStats(false)}
              aria-label='Hide stats overlay'
            >
              Hide
            </button>
          </div>

          <div style={statsGridStyle}>
            {statsRows.flatMap((row) => [
              <div key={`${row.label}-label`} style={statsLabelStyle}>
                {row.label}
              </div>,
              <div key={`${row.label}-value`} style={statsValueStyle}>
                {row.value}
              </div>,
            ])}
          </div>

          <div style={statsUrlStyle}>
            <span style={statsLabelStyle}>URL </span>
            <span style={statsValueStyle}>{stats.currentUrl || 'N/A'}</span>
          </div>
        </div>
      )}

      <div className={`player-controls ${controlsVisible ? 'visible' : ''}`} aria-hidden={!controlsVisible} inert={!controlsVisible}>
        <div className='player-header'>
            {shortDrama && (isPageFullscreen || mobileUi) && videoOrientation === 'portrait' && (
              <button
                className='control-button'
                onClick={rotatePortraitVideo}
                title='Portrait video'
                data-portrait-control='short-drama'
                aria-label='Portrait video'
                aria-pressed={isRotatedFullscreen}
              >
                {Icons.Portrait()}
              </button>
            )}
          <div className='header-left'></div>
          <button
            className='control-button'
            onClick={() => setSettingsOpen(!settingsOpen)}
            aria-label='Player settings'
            aria-expanded={settingsOpen}
          >
            {Icons.Settings()}
          </button>
        </div>

        <div className='absolute inset-0 flex items-center justify-center pointer-events-none'>
          {autoplayBlocked && (
            <button
              type='button'
              aria-label='Start playback'
              data-autoplay-prompt='center-only'
              className='w-20 h-20 bg-white/20 rounded-full flex items-center justify-center backdrop-blur-md hover:scale-110 transition-transform border border-white/30 shadow-2xl pointer-events-auto cursor-pointer'
              onClick={startBlockedPlayback}
            >
              <span className='scale-[2] text-white ml-2'>{Icons.Play()}</span>
            </button>
          )}
          {!isPlaying && controlsVisible && !autoplayBlocked && (
            <div
              className='w-16 h-16 bg-black/40 rounded-full flex items-center justify-center backdrop-blur-sm pointer-events-auto cursor-pointer hover:scale-110 transition-transform'
              onClick={togglePlay}
            >
              <div className='scale-150 text-white'>{Icons.Play()}</div>
            </div>
          )}
        </div>

        <div className='player-bottom'>
          <div
            className='progress-bar'
            onPointerDown={(e) => {
              if (playbackIsLive || e.isPrimary === false) return;
              const pointerId = e.pointerId;
              const progressBar = e.currentTarget;
              const rect = progressBar.getBoundingClientRect();

              progressDragCleanupRef.current?.();
              // +90CW maps logical progress0 to screen top and progress1 to bottom.
              const p = getPlayerPosition(
                e.clientX,
                e.clientY,
                rect,
                isRotatedRef.current,
              ).x;

              unifiedSeek.begin({ showOverlay: true });
              unifiedSeek.preview(p * duration);
              e.stopPropagation();

              const onMove = (mv: PointerEvent) => {
                if (mv.pointerId !== pointerId) return;
                const pm = getPlayerPosition(
                  mv.clientX,
                  mv.clientY,
                  progressBar.getBoundingClientRect(),
                  isRotatedRef.current,
                ).x;
                unifiedSeek.preview(pm * duration);
              };
              const cleanup = () => {
                document.removeEventListener('pointermove', onMove);
                document.removeEventListener('pointerup', onUp);
                document.removeEventListener('pointercancel', onUp);
                progressDragCleanupRef.current = null;
              };
              const onUp = (event: PointerEvent) => {
                if (event.pointerId !== pointerId) return;
                unifiedSeek.end();
                cleanup();
              };
              progressDragCleanupRef.current = cleanup;
              document.addEventListener('pointermove', onMove);
              document.addEventListener('pointerup', onUp);
              document.addEventListener('pointercancel', onUp);
            }}
          >
            <div className='progress-track'>
              <div
                className='progress-fill'
                style={{ width: `${progressPercent}%` }}
              />
            </div>
            <div
              className='progress-thumb'
              style={{ left: `${progressPercent}%` }}
            />
          </div>

          <div className='controls-row'>
            <div className='controls-primary'>
              <button
                className='control-button'
                onClick={togglePlay}
                aria-label={isPlaying ? 'Pause' : 'Play'}
              >
                {isPlaying ? Icons.Pause() : Icons.Play()}
              </button>
              {hasNextEpisode && (
                <button
                  className='control-button'
                  aria-label='Next episode'
                  onClick={() => {
                    pendingAutoplayRef.current = true;
                    onNextEpisode?.();
                  }}
                >
                  {Icons.Next()}
                </button>
              )}
              <div className='time-text'>
                {playbackIsLive
                  ? `LIVE ${formatTime(seekingTime ?? currentTime)}`
                  : `${formatTime(seekingTime ?? currentTime)} / ${formatTime(duration)}`}
              </div>
            </div>

            <div className='controls-actions'>
              <button
                className='control-button'
                onClick={togglePageFullscreen}
                title='Page Fullscreen'
                aria-label='Page Fullscreen'
                aria-pressed={isPageFullscreen}
              >
                {Icons.PageFullscreen()}
              </button>
              {!shortDrama && (isPageFullscreen || mobileUi) && videoOrientation === 'portrait' && (
                <button
                  className='control-button'
                  onClick={rotatePortraitVideo}
                  title='Portrait video: rotate 90°'
                  aria-label='Rotate video 90°'
                  aria-pressed={isRotatedFullscreen}
                >
                  {Icons.Rotate()}
                </button>
              )}
              {pipSupported && (
                <button
                  className='control-button'
                  aria-label='Picture in Picture'
                  onClick={() => {
                    const v = getTechVideoEl();
                    if (document.pictureInPictureElement)
                      document.exitPictureInPicture();
                    else if (v?.requestPictureInPicture)
                      v.requestPictureInPicture();
                    else if ((v as any).webkitSetPresentationMode)
                      (v as any).webkitSetPresentationMode(
                        'picture-in-picture',
                      );
                  }}
                >
                  {Icons.Pip()}
                </button>
              )}

              {hasAirPlay && (
                <button
                  className='control-button'
                  aria-label='AirPlay'
                  onClick={() =>
                    (
                      getTechVideoEl() as any
                    )?.webkitShowPlaybackTargetPicker?.()
                  }
                >
                  {Icons.Airplay()}
                </button>
              )}

              <button
                className='control-button'
                onClick={toggleFullscreen}
                aria-label={mobileUi ? 'Fullscreen' : 'Native Fullscreen'}
                title={mobileUi ? 'Fullscreen (mobile fit)' : 'Native Fullscreen'}
              >
                {isFullscreen ? Icons.Minimize() : Icons.Maximize()}
              </button>
            </div>
          </div>
        </div>

        {settingsOpen && (
          <div
            className='settings-overlay'
            onClick={() => setSettingsOpen(false)}
          >
            <div
              className='settings-popup'
              onClick={(e) => e.stopPropagation()}
            >
              <div className='settings-header'>
                <span className='settings-title'>Settings</span>
              </div>
              <div className='settings-content'>
                {isPageFullscreen && mobileUi && videoOrientation === 'portrait' && (
                  <div className='setting-item'>
                    <span>Portrait orientation</span>
                    <select
                      className='setting-select'
                      aria-label='Portrait orientation'
                      value={portraitFit}
                      onChange={(event) =>
                        setPortraitFit(event.target.value as PortraitFitMode)
                      }
                    >
                      <option value='auto'>Auto fit</option>
                      <option value='upright'>Upright</option>
                      <option value='rotated'>Rotate 90°</option>
                    </select>
                  </div>
                )}
                <div className='setting-item'>
                  <span>Speed</span>
                  <select
                    className='setting-select'
                    aria-label='Playback speed'
                    value={playbackRate}
                    onChange={(e) => {
                      const rate = Number(e.target.value);
                      playbackRateRef.current = rate;
                      setPlaybackRate(rate);
                      applyPlaybackRate();
                      try {
                        localStorage.setItem(`lunatv_speed_${seriesId}`, String(rate));
                      } catch {
                        // The current player's speed still applies.
                      }
                    }}
                  >
                    {playbackSpeeds.map((r) => (
                      <option key={r} value={r}>
                        {r}x
                      </option>
                    ))}
                  </select>
                </div>
                <div
                  className='setting-item'
                  onClick={() => {
                    const n = !casEnabled;
                    setCasEnabled(n);
                    casEnabledRef.current = n;
                    setTechEpoch((prev) => prev + 1);
                    localStorage.setItem('lunatv_cas_enabled', String(n));
                    const v = getTechVideoEl();
                    if (v) v.crossOrigin = n ? 'anonymous' : null;
                  }}
                >
                  <span>Enhance HD</span>
                  <div
                    className={`toggle-switch ${casEnabled ? 'active' : ''}`}
                  >
                    <div className='toggle-knob' />
                  </div>
                </div>
                <div
                  className='setting-item'
                  onClick={() => setShowStats(!showStats)}
                >
                  <span>Stats for Nerds</span>
                  <div className={`toggle-switch ${showStats ? 'active' : ''}`}>
                    <div className='toggle-knob' />
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>, portalHost)}
    </div>
  );
}

const CSS = `
.player-container { --player-safe-top: env(safe-area-inset-top, 0px); --player-safe-right: env(safe-area-inset-right, 0px); --player-safe-bottom: env(safe-area-inset-bottom, 0px); --player-safe-left: env(safe-area-inset-left, 0px); position: relative; width: 100%; height: 100%; background: #000; overflow: hidden; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; user-select: none; }
.episode-picture, .episode-slide-card { position: absolute; inset: 0; z-index: 1; }
.episode-slide-card { z-index: 2; pointer-events: none; overflow: hidden; background: #101216; color: white; }
.episode-slide-card img, .episode-slide-card canvas { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; }
.episode-slide-card canvas { background: #000; }
.episode-slide-card span { position: absolute; left: 50%; bottom: 14%; transform: translateX(-50%); background: rgba(0,0,0,.65); padding: .3em .85em; border-radius: 1em; }
.episode-slide-card[hidden], .episode-slide-card canvas[hidden] { display: none; }
.video-wrapper { position: absolute; inset: 0; z-index: 1; }
.video-wrapper [data-episode-standby] { opacity: 0; pointer-events: none; }
.video-wrapper .vjs-loading-spinner, .video-wrapper .vjs-big-play-button, .video-wrapper .vjs-error-display, .video-wrapper .vjs-modal-dialog, .video-wrapper .vjs-poster, .video-wrapper .vjs-text-track-display, .video-wrapper .vjs-hidden, .video-wrapper .vjs-control-bar, .video-wrapper .vjs-dock-text, .video-wrapper .vjs-dock-shelf { display: none !important; pointer-events: none !important; }
.video-wrapper .vjs-tech { position: absolute; top: 0; left: 0; width: 100%; height: 100%; object-fit: contain; }
.video-wrapper .vjs-tech { position: absolute; top: 0; left: 0; width: 100%; height: 100%; object-fit: contain; }
.tap-layer { position: absolute; inset: 0; z-index: 5; pointer-events: auto; background: transparent; touch-action: pan-y; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; cursor: pointer; }
.player-controls { position: absolute; inset: 0; display: flex; flex-direction: column; justify-content: space-between; opacity: 0; transition: opacity 0.3s ease; pointer-events: none; z-index: 10; }
.player-controls.visible { opacity: 1; }
.player-controls.visible .player-header, .player-controls.visible .player-bottom, .player-controls.visible .settings-popup, .player-controls.visible .settings-overlay, .player-controls.visible .absolute.inset-0.flex > div { pointer-events: auto; }
.player-header { padding: calc(12px + var(--player-safe-top)) calc(12px + var(--player-safe-right)) 12px calc(12px + var(--player-safe-left)); background: linear-gradient(to bottom, rgba(0,0,0,0.8) 0%, transparent 100%); display: flex; justify-content: flex-end; align-items: center; }
.player-bottom { padding: 0 calc(12px + var(--player-safe-right)) calc(12px + var(--player-safe-bottom)) calc(12px + var(--player-safe-left)); background: linear-gradient(to top, rgba(0,0,0,0.9) 0%, transparent 100%); display: flex; flex-direction: column; gap: 12px; }
.control-button { flex: 0 0 44px; width: 44px; min-width: 44px; height: 44px; min-height: 44px; padding: 0; display: flex; align-items: center; justify-content: center; color: rgba(255,255,255,0.9); background: transparent; border: none; cursor: pointer; border-radius: 50%; transition: background 0.2s, color 0.2s; }
.control-button:focus-visible { outline: 2px solid #60a5fa; outline-offset: -2px; }
.control-button:hover { background: rgba(255,255,255,0.1); color: #fff; }
.control-button[aria-pressed='true'] { color: #93c5fd; background: rgba(59,130,246,0.15); }
.player-container.videojs-page-fullscreen .tap-layer { touch-action: none; }
.player-container:fullscreen .tap-layer { touch-action: none; }
.player-container:-webkit-full-screen .tap-layer { touch-action: none; }
.progress-bar { height: 24px; display: flex; align-items: center; cursor: pointer; position: relative; touch-action: none; width: 100%; group; }
.progress-track { width: 100%; height: 4px; background: rgba(255, 255, 255, 0.3); border-radius: 2px; position: relative; overflow: hidden; transition: height 0.2s; }
.progress-bar:hover .progress-track { height: 6px; }
.progress-fill { height: 100%; background: #3b82f6; border-radius: 2px; }
.progress-thumb { position: absolute; top: 50%; width: 12px; height: 12px; background: white; border-radius: 50%; transform: translate(-50%, -50%) scale(0); box-shadow: 0 2px 4px rgba(0,0,0,0.5); pointer-events: none; transition: transform 0.2s; }
.progress-bar:hover .progress-thumb { transform: translate(-50%, -50%) scale(1); }
.time-text { flex: 0 0 auto; white-space: nowrap; color: rgba(255, 255, 255, 0.8); font-size: 13px; font-weight: 500; font-variant-numeric: tabular-nums; letter-spacing: 0.5px; }
.controls-row { display: flex; flex-wrap: wrap; gap: 8px; justify-content: space-between; align-items: center; }
.controls-primary, .controls-actions { display: flex; flex-wrap: wrap; align-items: center; min-width: 0; max-width: 100%; gap: 4px; }
.controls-primary { gap: 8px; }
.controls-actions { margin-left: auto; }
.seek-overlay-container { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); z-index: 30; pointer-events: none; animation: fadeIn 0.2s; }
.seek-info-pill { background: rgba(0, 0, 0, 0.8); backdrop-filter: blur(8px); padding: 12px 24px; border-radius: 99px; display: flex; align-items: center; gap: 8px; border: 1px solid rgba(255,255,255,0.1); }
.seek-time-large { color: #fff; font-size: 20px; font-weight: 700; }
.settings-overlay { position: absolute; inset: 0; background: transparent; z-index: 50; animation: fadeIn 0.2s; }
.settings-popup { position: absolute; right: calc(12px + var(--player-safe-right)); bottom: calc(80px + var(--player-safe-bottom)); width: 300px; max-width: calc(100% - 24px - var(--player-safe-left) - var(--player-safe-right)); max-height: calc(100% - 92px - var(--player-safe-top) - var(--player-safe-bottom)); overflow: auto; background: rgba(28, 28, 28, 0.95); backdrop-filter: blur(20px); border-radius: 12px; border: 1px solid rgba(255,255,255,0.1); box-shadow: 0 4px 24px rgba(0,0,0,0.5); animation: slideUp 0.2s; }
.settings-header { padding: 14px 16px; border-bottom: 1px solid rgba(255,255,255,0.1); font-weight: 600; font-size: 14px; color: #fff; }
.setting-item { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: space-between; padding: 12px 16px; color: rgba(255,255,255,0.9); font-size: 14px; cursor: pointer; }
.setting-item:hover { background: rgba(255,255,255,0.05); }
.setting-select { background: rgba(0,0,0,0.3); border: 1px solid rgba(255,255,255,0.2); color: white; padding: 4px 8px; border-radius: 6px; font-size: 12px; outline: none; }
.toggle-switch { width: 40px; height: 22px; background: rgba(255,255,255,0.2); border-radius: 11px; position: relative; transition: 0.2s; }
.toggle-switch.active { background: #3b82f6; }
.toggle-knob { width: 18px; height: 18px; background: white; border-radius: 50%; position: absolute; top: 2px; left: 2px; transition: 0.2s; }
.toggle-switch.active .toggle-knob { transform: translateX(18px); }
@keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
@keyframes slideUp { from { transform: translateY(10px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
.videojs-page-fullscreen { position: fixed !important; inset: auto !important; width: var(--player-fullscreen-width, 100vw) !important; height: var(--player-fullscreen-height, 100vh) !important; top: var(--player-fullscreen-top, 0px) !important; left: var(--player-fullscreen-left, 0px) !important; max-width: none !important; max-height: none !important; aspect-ratio: auto !important; transform: var(--player-fullscreen-transform, none) !important; transform-origin: center center !important; border-radius: 0 !important; transition: none !important; overflow: hidden !important; z-index: 99999 !important; background: #000 !important; }
.videojs-page-fullscreen.videojs-rotated-fullscreen { --player-safe-top: env(safe-area-inset-right, 0px); --player-safe-right: env(safe-area-inset-bottom, 0px); --player-safe-bottom: env(safe-area-inset-left, 0px); --player-safe-left: env(safe-area-inset-top, 0px); }

.double-tap-feedback { position: absolute; top: 0; bottom: 0; width: 35%; display: flex; flex-direction: column; align-items: center; justify-content: center; z-index: 20; color: rgba(255, 255, 255, 0.9); pointer-events: none; background: rgba(255, 255, 255, 0.1); animation: fadeOut 0.6s ease-out forwards; backdrop-filter: blur(2px); }
.double-tap-feedback.left { left: 0; border-top-right-radius: 50% 10%; border-bottom-right-radius: 50% 10%; background: radial-gradient(circle at left, rgba(255,255,255,0.2) 0%, transparent 70%); }
.double-tap-feedback.right { right: 0; border-top-left-radius: 50% 10%; border-bottom-left-radius: 50% 10%; background: radial-gradient(circle at right, rgba(255,255,255,0.2) 0%, transparent 70%); }
.feedback-icon { width: 48px; height: 48px; margin-bottom: 8px; animation: scalePulse 0.4s ease-out; }
.feedback-text { font-size: 14px; font-weight: 700; opacity: 0.9; }
@keyframes fadeOut { 0% { opacity: 1; } 100% { opacity: 0; } }
@keyframes scalePulse { 0% { transform: scale(0.5); opacity: 0; } 50% { transform: scale(1.2); opacity: 1; } 100% { transform: scale(1); opacity: 1; } }
`;
