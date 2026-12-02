export interface VideoMetadataElement {
  readonly src: string;
  readonly currentSrc: string;
  readonly readyState: number;
  readonly videoWidth: number;
  readonly videoHeight: number;
}

export interface VideoMetadataOwner {
  /** Call only after the current source attachment has established ownership. */
  arm(attachedMediaUrl: string, logicalSourceUrl: string): boolean;
  canRead(): boolean;
  /** Terminal: a canceled source must never rearm from a late callback. */
  invalidate(): void;
}

function resolveUrl(value: string, baseUrl: string): URL | null {
  if (!value || !value.trim()) return null;
  try {
    const url = new URL(value, baseUrl);
    url.hash = '';
    return url;
  } catch {
    return null;
  }
}

/** Only the application's fixed, same-origin proxy routes represent wrappers. */
function sourceIdentity(value: string, baseUrl: string): string | null {
  const url = resolveUrl(value, baseUrl);
  if (!url || !['http:', 'https:'].includes(url.protocol)) return null;
  const base = resolveUrl(baseUrl, baseUrl);
  if (
    base &&
    url.origin === base.origin &&
    /^\/api\/proxy\/(?:m3u8|mp4|flv|ts)$/.test(url.pathname)
  ) {
    const target = resolveUrl(url.searchParams.get('url') || '', baseUrl);
    if (target && ['http:', 'https:'].includes(target.protocol)) {
      return target.href;
    }
  }
  return url.href;
}

/**
 * Own metadata by the actual attachment, not just a reused DOM node or epoch.
 * Create before attaching a source. If Video.js replaces the tech after attach,
 * pass the previous SOURCE's attached URL explicitly, rather than recapturing
 * the new tech's current blob. An explicit empty string means no prior media.
 *
 * A blob is accepted only through arm(blob, selectedLogicalSource), never by
 * observing an arbitrary load/metadata event. The caller must also validate its
 * source generation and tech identity before arming or consuming this owner.
 */
export function createVideoMetadataOwner(
  video: VideoMetadataElement,
  expectedSourceUrl: string,
  baseUrl = typeof window === 'undefined'
    ? 'http://localhost/'
    : window.location.href,
  previousAttachedUrl?: string,
): VideoMetadataOwner {
  const expected = sourceIdentity(expectedSourceUrl, baseUrl);
  const previous = new Set(
    (previousAttachedUrl === undefined
      ? [video.src, video.currentSrc]
      : [previousAttachedUrl]
    )
      .map((value) => resolveUrl(value, baseUrl)?.href)
      .filter((value): value is string => !!value),
  );
  let attached: string | null = null;
  let invalidated = false;

  return {
    arm(attachedMediaUrl, logicalSourceUrl) {
      attached = null;
      if (
        invalidated ||
        !expected ||
        sourceIdentity(logicalSourceUrl, baseUrl) !== expected
      ) {
        return false;
      }
      const media = resolveUrl(attachedMediaUrl, baseUrl);
      if (!media) return false;
      if (media.protocol === 'blob:') {
        if (previous.has(media.href)) return false;
      } else if (sourceIdentity(attachedMediaUrl, baseUrl) !== expected) {
        return false;
      }
      attached = media.href;
      return true;
    },
    canRead() {
      return (
        !invalidated &&
        attached !== null &&
        Number.isFinite(video.readyState) &&
        video.readyState >= 1 &&
        Number.isFinite(video.videoWidth) &&
        Number.isFinite(video.videoHeight) &&
        video.videoWidth > 0 &&
        video.videoHeight > 0 &&
        resolveUrl(video.src, baseUrl)?.href === attached &&
        resolveUrl(video.currentSrc, baseUrl)?.href === attached
      );
    },
    invalidate() {
      invalidated = true;
      attached = null;
    },
  };
}
