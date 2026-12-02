'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

// Never turn third-party media URLs into an authenticated local relay.
export function hongguoCompatibilityUrl(raw: string): string | null {
  if (
    !/^\/api\/hongguo\/media\/[0-9]{1,32}\/[0-9]{1,32}\.mp4(?:\?[^#]*)?$/.test(
      raw,
    )
  )
    return null;
  const url = new URL(raw, 'http://localhost');
  url.searchParams.set('compat', 'h264');
  return url.pathname + url.search;
}

export function isAudioOnlyVideo(
  video: Pick<
    HTMLVideoElement,
    | 'currentTime'
    | 'readyState'
    | 'paused'
    | 'seeking'
    | 'videoWidth'
    | 'videoHeight'
  >,
): boolean {
  return (
    !video.paused &&
    !video.seeking &&
    video.readyState >= 2 &&
    video.currentTime >= 2 &&
    (video.videoWidth === 0 || video.videoHeight === 0)
  );
}

function ownsVideo(
  video: HTMLVideoElement,
  source: string,
  compatible?: boolean,
): boolean {
  try {
    const actual = new URL(video.currentSrc || video.src, window.location.href);
    const expected = new URL(source, window.location.href);
    return (
      actual.origin === expected.origin &&
      actual.pathname === expected.pathname &&
      (compatible === undefined ||
        (actual.searchParams.get('compat') === 'h264') === compatible)
    );
  } catch {
    return false;
  }
}

export function useHongguoCompatibility(
  url: string,
  enabled: boolean,
  getVideo: () => HTMLVideoElement | null,
  ready: boolean,
  techEpoch: number,
) {
  const [selection, setSelection] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const current = useRef({ url, enabled, selection });
  useLayoutEffect(() => {
    current.current = { url, enabled, selection };
  }, [url, enabled, selection]);
  const resume = useRef<{
    source: string;
    time: number;
    playing: boolean;
    rate: number;
  } | null>(null);
  const attempted = useRef<string | null>(null);
  const compatible = enabled && selection === url;
  const available = enabled && hongguoCompatibilityUrl(url) !== null;
  const activate = useCallback(() => {
    const state = current.current;
    if (
      !state.enabled ||
      !hongguoCompatibilityUrl(state.url) ||
      state.selection === state.url ||
      attempted.current === state.url
    )
      return false;
    attempted.current = state.url;
    const candidate = getVideo();
    const video =
      candidate && ownsVideo(candidate, state.url) ? candidate : null;
    resume.current = {
      source: state.url,
      time: video && Number.isFinite(video.currentTime) ? video.currentTime : 0,
      playing: !!video && !video.paused,
      rate: video?.playbackRate || 1,
    };
    setPreparing(true);
    setSelection(state.url);
    return true;
  }, [getVideo]);
  const recoverError = useCallback(
    (error: unknown) => {
      const code = Number((error as { code?: number })?.code);
      // Network, authentication and upstream preparation errors are not codec failures.
      const video = getVideo();
      return (
        !!video &&
        ownsVideo(video, current.current.url, false) &&
        (code === 3 || code === 4) &&
        activate()
      );
    },
    [activate, getVideo],
  );
  useEffect(() => {
    attempted.current = null;
    if (resume.current?.source !== url) resume.current = null;
    setSelection(null);
    setPreparing(false);
  }, [url]);
  useEffect(() => {
    if (!ready || !available) return;
    const video = getVideo();
    if (!video) return;
    const source = url;
    const inspect = () => {
      if (
        current.current.url !== source ||
        getVideo() !== video ||
        !ownsVideo(video, source, false)
      )
        return;
      if (!compatible && isAudioOnlyVideo(video)) activate();
    };
    const restore = () => {
      const saved = resume.current;
      if (
        !compatible ||
        !saved ||
        saved.source !== source ||
        current.current.url !== source ||
        !ownsVideo(video, source, true)
      )
        return;
      resume.current = null;
      setPreparing(false);
      video.playbackRate = saved.rate;
      if (saved.time > 0 && Number.isFinite(video.duration))
        video.currentTime = Math.min(
          saved.time,
          Math.max(0, video.duration - 0.1),
        );
      if (saved.playing)
        void video.play().catch(() => {
          /* The existing player exposes the play button. */
        });
      else video.pause();
    };
    video.addEventListener('timeupdate', inspect);
    video.addEventListener('loadedmetadata', restore);
    return () => {
      video.removeEventListener('timeupdate', inspect);
      video.removeEventListener('loadedmetadata', restore);
    };
  }, [url, ready, available, compatible, getVideo, activate, techEpoch]);
  return {
    available,
    compatible,
    preparing: compatible && preparing,
    activate,
    recoverError,
    playbackUrl: compatible ? hongguoCompatibilityUrl(url)! : url,
  };
}
