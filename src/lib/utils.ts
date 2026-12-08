/* eslint-disable @typescript-eslint/no-explicit-any */
import * as he from 'he';

import { normalizeEightMoviePoster } from '@/lib/eightmovie-image';
import { getVodProxyUrl } from '@/lib/vod-playback';

function getDoubanImageProxyConfig(): {
  proxyType:
    | 'direct'
    | 'server'
    | 'img3'
    | 'cmliussss-cdn-tencent'
    | 'cmliussss-cdn-ali'
    | 'custom';
  proxyUrl: string;
} {
  // Client components also render on the server, where browser settings are absent.
  if (typeof window === 'undefined') {
    return { proxyType: 'cmliussss-cdn-tencent', proxyUrl: '' };
  }

  const doubanImageProxyType =
    localStorage.getItem('doubanImageProxyType') ||
    (window as any).RUNTIME_CONFIG?.DOUBAN_IMAGE_PROXY_TYPE ||
    'cmliussss-cdn-tencent';
  const doubanImageProxy =
    localStorage.getItem('doubanImageProxyUrl') ||
    (window as any).RUNTIME_CONFIG?.DOUBAN_IMAGE_PROXY ||
    '';
  return {
    proxyType: doubanImageProxyType,
    proxyUrl: doubanImageProxy,
  };
}

/**
 * 处理图片 URL，如果设置了图片代理则使用代理
 *
 * Priority order:
 * 1. bgm.tv → HTTPS upgrade (avoids mixed content without a proxy hop)
 * 2. Known CORS-blocked domains → server proxy
 * 3. HTTP image on an HTTPS page (non-doubanio) → server proxy
 * 4. doubanio.com → route through the user-configured CDN proxy
 * 5. Everything else that is already HTTPS → return as-is
 */
export function processImageUrl(originalUrl: string): string {
  if (!originalUrl) return originalUrl;
  const eightMoviePoster = normalizeEightMoviePoster(originalUrl);
  if (eightMoviePoster) return eightMoviePoster;

  // Domains known to block CORS - always proxy these
  const corsBlockedDomains = ['dytt-img.com', 'tyyswimg.com', 'vip.lz-cdn'];

  // 1. 处理特定域名的 HTTPS 升级
  if (originalUrl.includes('lain.bgm.tv')) {
    return originalUrl.replace('http://', 'https://');
  }

  // 2. Proxy images from domains that block CORS (regardless of HTTP/HTTPS)
  const needsCorsProxy = corsBlockedDomains.some((domain) =>
    originalUrl.includes(domain),
  );
  if (needsCorsProxy) {
    return `/api/image-proxy?url=${encodeURIComponent(originalUrl)}`;
  }

  // 3. 如果当前是 HTTPS 环境，但图片是 HTTP，则自动使用代理以避免混合内容错误
  const isHttps =
    typeof window !== 'undefined' && window.location.protocol === 'https:';
  const isHttpRequest = originalUrl.startsWith('http://');

  if (isHttps && isHttpRequest) {
    // doubanio HTTP is handled below via the configured CDN proxy
    if (!originalUrl.includes('doubanio.com')) {
      return `/api/image-proxy?url=${encodeURIComponent(originalUrl)}`;
    }
  }

  // 4. 处理豆瓣图片代理 (doubanio.com)
  if (!originalUrl.includes('doubanio.com')) {
    return originalUrl;
  }

  const { proxyType, proxyUrl } = getDoubanImageProxyConfig();
  switch (proxyType) {
    case 'server':
      return `/api/image-proxy?url=${encodeURIComponent(originalUrl)}`;
    case 'img3':
      return originalUrl.replace(/img\d+\.doubanio\.com/g, 'img3.doubanio.com');
    case 'cmliussss-cdn-tencent':
      return originalUrl.replace(
        /img\d+\.doubanio\.com/g,
        'img.doubanio.cmliussss.net',
      );
    case 'cmliussss-cdn-ali':
      return originalUrl.replace(
        /img\d+\.doubanio\.com/g,
        'img.doubanio.cmliussss.com',
      );
    case 'custom':
      return `${proxyUrl}${encodeURIComponent(originalUrl)}`;
    case 'direct':
    default:
      return originalUrl;
  }
}

/**
 * 从M3U8文本中解析视频分辨率
 * 查找 #EXT-X-STREAM-INF 中的 RESOLUTION=WxH 标签
 */
function parseQualityFromM3U8(content: string): string {
  // 查找所有 RESOLUTION= 标签，选择最高分辨率
  const resMatches = Array.from(content.matchAll(/RESOLUTION=(\d+)x(\d+)/g));
  let maxWidth = 0;

  for (const match of resMatches) {
    const width = parseInt(match[1]);
    if (width > maxWidth) {
      maxWidth = width;
    }
  }

  if (maxWidth === 0) {
    return '未知';
  }

  // 根据视频宽度判断视频质量等级
  return maxWidth >= 3840
    ? '4K'
    : maxWidth >= 2560
      ? '2K'
      : maxWidth >= 1920
        ? '1080p'
        : maxWidth >= 1280
          ? '720p'
          : maxWidth >= 854
            ? '480p'
            : 'SD';
}

/**
 * 使用HLS.js获取视频分辨率（慢速但准确）
 * 通过实际加载视频片段获取真实分辨率
 */
async function getVideoResolutionWithHls(
  m3u8Url: string,
  sourceId: string,
  signal?: AbortSignal,
): Promise<{
  quality: string;
  loadSpeed: string;
  pingTime: number;
}> {
  return new Promise((resolve, reject) => {
    (async () => {
      if (signal?.aborted) {
        reject(new DOMException('Aborted', 'AbortError'));
        return;
      }

      // Always use same-origin proxy for speed tests to avoid browser CORS blocks.
      const testUrl = getVodProxyUrl(m3u8Url, sourceId);

      const video = document.createElement('video');
      video.muted = true;
      video.preload = 'metadata';
      const pingStart = performance.now();
      let pingTime = 0;

      let HlsModule;
      try {
        HlsModule = await import('hls.js');
      } catch (e) {
        video.remove();
        reject(new Error('Failed to load hls.js'));
        return;
      }
      if (signal?.aborted) {
        video.remove();
        reject(new DOMException('Aborted', 'AbortError'));
        return;
      }
      const Hls = HlsModule.default;
      const hls = new Hls();
      let settled = false;

      const onAbort = () => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new DOMException('Aborted', 'AbortError'));
      };

      const cleanup = () => {
        clearTimeout(timeout);
        signal?.removeEventListener('abort', onAbort);
        hls.destroy();
        video.remove();
      };

      // 设置超时处理
      const timeout = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error('Timeout loading video metadata'));
      }, 5000);

      signal?.addEventListener('abort', onAbort, { once: true });

      video.onerror = () => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error('Failed to load video metadata'));
      };

      let actualLoadSpeed = '未知';
      let hasSpeedCalculated = false;
      let hasMetadataLoaded = false;
      let fragmentStartTime = 0;

      const checkAndResolve = () => {
        if (
          !settled &&
          hasMetadataLoaded &&
          (hasSpeedCalculated || actualLoadSpeed !== '未知')
        ) {
          settled = true;
          const width = video.videoWidth;
          cleanup();
          if (width && width > 0) {
            const quality =
              width >= 3840
                ? '4K'
                : width >= 2560
                  ? '2K'
                  : width >= 1920
                    ? '1080p'
                    : width >= 1280
                      ? '720p'
                      : width >= 854
                        ? '480p'
                        : 'SD';

            resolve({
              quality,
              loadSpeed: actualLoadSpeed,
              pingTime: Math.round(pingTime),
            });
          } else {
            resolve({
              quality: '未知',
              loadSpeed: actualLoadSpeed,
              pingTime: Math.round(pingTime),
            });
          }
        }
      };

      hls.on(Hls.Events.FRAG_LOADING, () => {
        if (pingTime <= 0) {
          pingTime = performance.now() - pingStart;
        }
        fragmentStartTime = performance.now();
      });

      hls.on(Hls.Events.FRAG_LOADED, (event: any, data: any) => {
        if (
          fragmentStartTime > 0 &&
          data &&
          data.payload &&
          !hasSpeedCalculated
        ) {
          const loadTime = performance.now() - fragmentStartTime;
          const size = data.payload.byteLength || 0;

          if (loadTime > 0 && size > 0) {
            const speedKBps = size / 1024 / (loadTime / 1000);

            if (speedKBps >= 1024) {
              actualLoadSpeed = `${(speedKBps / 1024).toFixed(1)} MB/s`;
            } else {
              actualLoadSpeed = `${speedKBps.toFixed(1)} KB/s`;
            }
            hasSpeedCalculated = true;
            checkAndResolve();
          }
        }
      });

      hls.loadSource(testUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.ERROR, (event: any, data: any) => {
        if (data.fatal && !settled) {
          settled = true;
          if (process.env.NODE_ENV !== 'production') {
            console.warn(
              '[SpeedTest] HLS fatal error:',
              data.type,
              data.details,
            );
          }
          cleanup();
          reject(new Error(`HLS speed test failed: ${data.type}`));
        }
      });

      video.onloadedmetadata = () => {
        hasMetadataLoaded = true;
        checkAndResolve();
      };
    })();
  });
}

interface ProbeCacheEntry {
  ok: boolean;
  timestamp: number;
  fastResult?: { quality: string; loadSpeed: string; pingTime: number };
}

const probeCache = new Map<string, ProbeCacheEntry>();
const PROBE_CACHE_TTL = 10 * 60 * 1000; // 10 minutes
const PROBE_CACHE_MAX_SIZE = 200;

function setProbeCache(key: string, value: ProbeCacheEntry) {
  if (probeCache.size >= PROBE_CACHE_MAX_SIZE) {
    const firstKey = probeCache.keys().next().value;
    if (firstKey !== undefined) {
      probeCache.delete(firstKey);
    }
  }
  probeCache.set(key, value);
}

/**
 * Stage 1 Hard Filter: Fast lightweight probe to ensure the stream URL is actually reachable and returns valid content.
 */
export async function probeStreamStatus(
  url: string,
  sourceId: string,
  options?: { signal?: AbortSignal },
): Promise<boolean> {
  if (!url) return false;

  const cacheKey = `${sourceId}|${url}`;
  const now = Date.now();
  const cached = probeCache.get(cacheKey);
  if (cached && now - cached.timestamp < PROBE_CACHE_TTL) {
    return cached.ok;
  }

  try {
    const probeUrl = getVodProxyUrl(url, sourceId);
    const startTime = Date.now();

    // We do a GET with a small Range request to avoid downloading the whole manifest if it's huge,
    // but still get the HTTP status code and headers.
    const res = await fetch(probeUrl, {
      method: 'GET',
      headers: { Range: 'bytes=0-512' },
      cache: 'no-store',
      signal: options?.signal,
    });
    const pingTime = Math.max(1, Math.round(Date.now() - startTime));

    if (!res.ok) {
      setProbeCache(cacheKey, { ok: false, timestamp: now });
      return false;
    }

    const contentType = res.headers.get('content-type') || '';
    let isOk = true;
    let fastResult:
      { quality: string; loadSpeed: string; pingTime: number } | undefined;

    // For M3U8, we can strictly verify the starting #EXTM3U tag
    if (
      contentType.includes('mpegurl') ||
      contentType.includes('apple.mpegurl') ||
      url.includes('.m3u8')
    ) {
      const text = await res.text();
      // Even with Range request, the first few bytes should contain EXTM3U
      if (!text.includes('#EXTM3U')) {
        isOk = false;
      } else {
        const quality = parseQualityFromM3U8(text);
        if (quality !== '未知') {
          const elapsedMs = Math.max(Date.now() - startTime, 1);
          const speedKBps = text.length / 1024 / (elapsedMs / 1000);
          const loadSpeed =
            speedKBps >= 1024
              ? `${(speedKBps / 1024).toFixed(1)} MB/s`
              : `${speedKBps.toFixed(1)} KB/s`;
          fastResult = { quality, loadSpeed, pingTime };
        }
      }
    }

    setProbeCache(cacheKey, { ok: isOk, timestamp: now, fastResult });
    return isOk;
  } catch (error: any) {
    if (error.name !== 'AbortError') {
      setProbeCache(cacheKey, { ok: false, timestamp: now });
    }
    return false;
  }
}

/** Measure a bounded sample, not an HLS manifest or an inferred resolution. */
async function probeHongguoMp4(
  url: string,
  signal?: AbortSignal,
): Promise<{ quality: string; loadSpeed: string; pingTime: number }> {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  if (signal?.aborted) controller.abort();
  const timeout = setTimeout(() => controller.abort(), 6000);
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  try {
    const start = performance.now();
    const response = await fetch(url, {
      method: 'GET',
      headers: { Range: 'bytes=0-65535' },
      credentials: 'same-origin',
      cache: 'no-store',
      signal: controller.signal,
    });
    const headersAt = performance.now();
    reader = response.body?.getReader();
    if (
      !response.ok ||
      !/^video\/mp4(?:;|$)/i.test(response.headers.get('content-type') || '') ||
      !reader
    ) {
      throw new Error(
        'Stream probe failed - source unreachable or invalid MP4',
      );
    }
    let size = 0;
    while (size < 65536) {
      if (controller.signal.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      const { done, value } = await reader.read();
      if (done) break;
      size += Math.min(value.byteLength, 65536 - size);
    }
    if (controller.signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    if (!size) throw new Error('Stream probe failed - empty MP4 sample');
    const elapsed = Math.max(performance.now() - headersAt, 1);
    const speedKBps = size / 1024 / (elapsed / 1000);
    return {
      quality: 'MP4',
      loadSpeed:
        speedKBps >= 1024
          ? `${(speedKBps / 1024).toFixed(1)} MB/s`
          : `${speedKBps.toFixed(1)} KB/s`,
      pingTime: Math.round(headersAt - start),
    };
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', onAbort);
    await reader?.cancel().catch(() => {});
  }
}

/**
 * 从m3u8地址获取视频质量等级和网络信息
 * 使用混合策略：先尝试快速M3U8文本解析，如果没有分辨率标签则回退到HLS.js方法
 * @param m3u8Url m3u8播放列表的URL
 * @param options Optional configuration including AbortSignal
 * @returns Promise<{quality: string, loadSpeed: string, pingTime: number}> 视频质量等级和网络信息
 */
export async function getVideoResolutionFromM3u8(
  m3u8Url: string,
  options?: { signal?: AbortSignal; sourceId?: string },
): Promise<{
  quality: string; // 如720p、1080p等
  loadSpeed: string; // 自动转换为KB/s或MB/s
  pingTime: number; // 网络延迟（毫秒）
}> {
  // Check if aborted before starting
  if (options?.signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  // Only the canonical authenticated built-in bridge is an MP4 sample probe.
  // Other source URLs retain their existing HLS measurement behavior.
  if (/^\/api\/hongguo\/media\/\d+\/\d+\.mp4$/.test(m3u8Url)) {
    return probeHongguoMp4(m3u8Url, options?.signal);
  }

  const sourceId = options?.sourceId || '';
  // 先进行轻量级连通性探测 (Stage 1)
  const isPlayable = await probeStreamStatus(m3u8Url, sourceId, options);
  if (!isPlayable) {
    throw new Error('Stream probe failed - source unreachable or 403');
  }

  const cached = probeCache.get(`${sourceId}|${m3u8Url}`);
  if (cached?.fastResult) {
    return cached.fastResult;
  }

  // 回退使用 HLS 方法解析无 RESOLUTION 标签的播放列表
  return await getVideoResolutionWithHls(m3u8Url, sourceId, options?.signal);
}

export function cleanHtmlTags(text: string): string {
  if (!text) return '';

  const cleanedText = text
    .replace(/<[^>]+>/g, '\n') // 将 HTML 标签替换为换行
    .replace(/\n+/g, '\n') // 将多个连续换行合并为一个
    .replace(/[ \t]+/g, ' ') // 将多个连续空格和制表符合并为一个空格，但保留换行符
    .replace(/^\n+|\n+$/g, '') // 去掉首尾换行
    .trim(); // 去掉首尾空格

  // 使用 he 库解码 HTML 实体
  return he.decode(cleanedText);
}

/**
 * 检查是否强制开启移动端布局
 * 1. 域名以 m. 开头
 * 2. URL 参数包含 mobile=1
 */
export function isForcedMobile(): boolean {
  if (typeof window === 'undefined') return false;
  const searchParams = new URLSearchParams(window.location.search);
  const cookieMatch = document.cookie.match(/mobile=1/);
  const storageMatch = localStorage.getItem('mobile') === '1';

  return searchParams.get('mobile') === '1' || !!cookieMatch || storageMatch;
}
