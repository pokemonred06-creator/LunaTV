import { hongguoPlaybackMessage } from './hongguo-playback-errors';

const HONGGUO_PREPARATION_TIMEOUT = 120_000;
class EpisodePreparationFailure extends Error {}

/** A header/preparation check, never a claim of successful browser decoding. */
async function checkEpisode(
  url: string,
  source: string,
  signal?: AbortSignal,
  ordinaryTimeout = 7000,
): Promise<boolean> {
  const official = source === 'hongguo';
  if (
    !url ||
    (official &&
      !/^\/api\/hongguo\/media\/[0-9]{1,32}\/[0-9]{1,32}\.mp4$/.test(url))
  )
    return false;
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) controller.abort();
  else signal?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(
    abort,
    official ? HONGGUO_PREPARATION_TIMEOUT : ordinaryTimeout,
  );
  let response: Response | undefined;
  try {
    response = await fetch(url, {
      cache: 'no-store',
      credentials: 'same-origin',
      signal: controller.signal,
      ...(official ? { headers: { Range: 'bytes=0-0' } } : {}),
    });
    if (!response.ok) {
      if (official) {
        let code: unknown;
        try {
          code = (await response.json()).code;
        } catch {
          /* Fixed fallback below. */
        }
        throw new EpisodePreparationFailure(
          hongguoPlaybackMessage(code) ||
            '紅果播放暫時未能準備完成，請重試或切換集數。',
        );
      }
      return false;
    }
    const type = (response.headers.get('content-type') || '').toLowerCase();
    if (official) return /^video\/mp4(?:;|$)/.test(type);
    if (type.startsWith('video/') || type.startsWith('audio/')) return true;
    const text = await response.text();
    return (
      type.includes('mpegurl') ||
      text.includes('#EXTM3U') ||
      text.includes('#EXTINF')
    );
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
    try {
      await response?.body?.cancel();
    } catch {
      /* A consumed/canceled body needs no second cleanup. */
    }
  }
}

export async function prepareHongguoEpisode(
  url: string,
  signal?: AbortSignal,
): Promise<void> {
  try {
    if (!(await checkEpisode(url, 'hongguo', signal)))
      throw new EpisodePreparationFailure(
        '紅果返回的影片格式異常，請重試或切換集數。',
      );
  } catch (error) {
    if (signal?.aborted) throw new DOMException('已取消播放準備', 'AbortError');
    if (error instanceof EpisodePreparationFailure) throw error;
    throw new Error('紅果播放準備連線失敗或逾時，請重試或切換集數。', {
      cause: error,
    });
  }
}

export async function probeVodEpisode(
  url: string,
  source: string,
  signal?: AbortSignal,
  ordinaryTimeout = 7000,
): Promise<boolean> {
  try {
    if (source === 'hongguo') {
      await prepareHongguoEpisode(url, signal);
      return true;
    }
    return await checkEpisode(url, source, signal, ordinaryTimeout);
  } catch {
    return false;
  }
}
