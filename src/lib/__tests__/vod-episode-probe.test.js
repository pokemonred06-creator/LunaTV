/** @jest-environment node */
/* global jest, test, expect, beforeEach, afterEach */
import {
  prepareHongguoEpisode,
  probeVodEpisode,
} from '@/lib/vod-episode-probe';
const url = '/api/hongguo/media/123/456.mp4',
  originalFetch = global.fetch;
const mp4 = () =>
  new Response('x', { status: 206, headers: { 'Content-Type': 'video/mp4' } });
beforeEach(() => {
  global.fetch = jest.fn();
});
afterEach(() => {
  global.fetch = originalFetch;
  jest.useRealTimers();
});
test('official preparation asks for one byte and is not aborted at the old 6/7 second limits', async () => {
  jest.useFakeTimers();
  let done;
  global.fetch.mockImplementation(
    (_url, { signal }) =>
      new Promise((resolve, reject) => {
        done = resolve;
        signal.addEventListener('abort', () =>
          reject(new DOMException('aborted', 'AbortError')),
        );
      }),
  );
  const pending = prepareHongguoEpisode(url);
  await jest.advanceTimersByTimeAsync(8000);
  expect(global.fetch.mock.calls[0][1].signal.aborted).toBe(false);
  expect(global.fetch.mock.calls[0][1].headers).toEqual({ Range: 'bytes=0-0' });
  done(mp4());
  await pending;
  expect(jest.getTimerCount()).toBe(0);
});
test('a temporary provider failure is retried on the next explicit call rather than negatively cached', async () => {
  global.fetch
    .mockResolvedValueOnce(
      new Response(
        JSON.stringify({ code: 'VIDEO_MODEL_EMPTY', error: 'secret' }),
        { status: 502 },
      ),
    )
    .mockResolvedValueOnce(mp4());
  await expect(prepareHongguoEpisode(url)).rejects.toThrow(
    '紅果尚未返回播放資料',
  );
  await expect(prepareHongguoEpisode(url)).resolves.toBeUndefined();
  expect(global.fetch).toHaveBeenCalledTimes(2);
});
test('cancellation on episode/source change aborts preparation and does not expose a provider error', async () => {
  const controller = new AbortController();
  global.fetch.mockImplementation(
    (_url, { signal }) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () =>
          reject(new Error('secret request URL')),
        );
      }),
  );
  const pending = prepareHongguoEpisode(url, controller.signal);
  controller.abort();
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
});
test('official preparation has a finite 120 second deadline and clears its timer', async () => {
  jest.useFakeTimers();
  global.fetch.mockImplementation(
    (_url, { signal }) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () =>
          reject(new DOMException('aborted', 'AbortError')),
        );
      }),
  );
  const checked = expect(prepareHongguoEpisode(url)).rejects.toThrow('逾時');
  await jest.advanceTimersByTimeAsync(120000);
  await checked;
  expect(jest.getTimerCount()).toBe(0);
});
test('unknown remote messages and failed fetch URLs never appear in public errors', async () => {
  global.fetch.mockResolvedValueOnce(
    new Response(
      JSON.stringify({ error: 'https://private/token', code: 'untrusted' }),
      { status: 502 },
    ),
  );
  await expect(prepareHongguoEpisode(url)).rejects.toThrow(
    '紅果播放暫時未能準備完成',
  );
  global.fetch.mockRejectedValueOnce(new Error('https://private/token'));
  await expect(prepareHongguoEpisode(url)).rejects.toThrow(
    '紅果播放準備連線失敗或逾時',
  );
});
test('arbitrary URLs cannot be used as official episode probes', async () => {
  await expect(
    prepareHongguoEpisode('https://elsewhere.invalid/movie.mp4'),
  ).rejects.toThrow('格式');
  expect(global.fetch).not.toHaveBeenCalled();
});
test('ordinary providers retain bounded manifest probing without official Range headers', async () => {
  global.fetch.mockResolvedValue(
    new Response('#EXTM3U\n#EXTINF:1\na.ts', {
      headers: { 'Content-Type': 'application/vnd.apple.mpegurl' },
    }),
  );
  await expect(probeVodEpisode('/api/proxy/m3u8?fixture', 'cms')).resolves.toBe(
    true,
  );
  expect(global.fetch.mock.calls[0][1].headers).toBeUndefined();
});
