/** Public poster identity only. No browser globals, credentials or fetches. */
export function isEightMoviePosterUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      !url.port &&
      !url.username &&
      !url.password &&
      ['www.8movie.com', '8movie.com'].includes(url.hostname) &&
      /^\/p\/[1-9]\d{0,9}-[a-zA-Z0-9_-]+\.(?:jpg|jpeg|png|webp)$/i.test(
        url.pathname,
      )
    );
  } catch {
    return false;
  }
}

export function eightMoviePosterProxyUrl(value: string): string {
  if (!isEightMoviePosterUrl(value)) return '';
  // Version the bridge URL, not stored records: old HTTP200 hotlink logos had
  // been cached for a day and must not be reused after the referrer repair.
  return `/api/image-proxy?url=${encodeURIComponent(new URL(value).href)}&source=eightmovie&v=2`;
}

export function normalizeEightMoviePoster(value: string): string | undefined {
  if (isEightMoviePosterUrl(value)) return eightMoviePosterProxyUrl(value);
  if (!value.startsWith('/api/image-proxy?')) return undefined;
  try {
    const target = new URL(
      value,
      'https://image-bridge.invalid',
    ).searchParams.get('url');
    return target && isEightMoviePosterUrl(target)
      ? eightMoviePosterProxyUrl(target)
      : undefined;
  } catch {
    return undefined;
  }
}

export function isEightMovieHotlinkImage(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      ['www.8movie.com', '8movie.com'].includes(url.hostname) &&
      url.pathname.toLowerCase() === '/images/hotlink.jpg'
    );
  } catch {
    return false;
  }
}
