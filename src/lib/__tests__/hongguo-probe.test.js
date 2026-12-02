/** @jest-environment node */
/* global jest, test, expect, beforeEach, afterEach */
import Hls from 'hls.js';

import { getVideoResolutionFromM3u8 } from '@/lib/utils';

jest.mock('hls.js', () => ({
  __esModule: true,
  default: Object.assign(jest.fn(), {
    Events: {
      FRAG_LOADING: 'loading',
      FRAG_LOADED: 'loaded',
      ERROR: 'error',
    },
  }),
}));

const url = '/api/hongguo/media/1234567890123456789/9876543210987654321.mp4';
const originalFetch = global.fetch;
const originalDocument = global.document;
const originalPerformance = Object.getOwnPropertyDescriptor(
  global,
  'performance',
);
let now;

beforeEach(() => {
  jest.clearAllMocks();
  now = jest
    .fn()
    .mockReturnValueOnce(100)
    .mockReturnValueOnce(120)
    .mockReturnValue(220);
  Object.defineProperty(global, 'performance', {
    configurable: true,
    value: { now },
  });
});

afterEach(() => {
  global.fetch = originalFetch;
  if (originalDocument === undefined) delete global.document;
  else global.document = originalDocument;
  if (originalPerformance)
    Object.defineProperty(global, 'performance', originalPerformance);
});

function sampleResponse(size = 1024, status = 206, contentType = 'video/mp4') {
  let sent = false;
  const cancel = jest.fn();
  const body = new ReadableStream({
    pull(controller) {
      if (!sent && size) {
        controller.enqueue(new Uint8Array(size));
        sent = true;
      } else controller.close();
    },
    cancel,
  });
  return {
    response: new Response(body, {
      status,
      headers: { 'Content-Type': contentType },
    }),
    cancel,
  };
}

test('canonical MP4 bridge is measured directly without parsing it as HLS', async () => {
  const { response } = sampleResponse();
  global.fetch = jest.fn().mockResolvedValue(response);
  await expect(
    getVideoResolutionFromM3u8(url, { sourceId: 'hongguo' }),
  ).resolves.toEqual({
    quality: 'MP4',
    loadSpeed: '10.0 KB/s',
    pingTime: 20,
  });
  expect(global.fetch).toHaveBeenCalledTimes(1);
  expect(global.fetch).toHaveBeenCalledWith(
    url,
    expect.objectContaining({
      method: 'GET',
      headers: { Range: 'bytes=0-65535' },
      cache: 'no-store',
      credentials: 'same-origin',
      signal: expect.any(AbortSignal),
    }),
  );
  expect(Hls).not.toHaveBeenCalled();
});

test('sample reader is capped and canceled when the server ignores Range', async () => {
  let reads = 0;
  const cancel = jest.fn();
  const body = new ReadableStream({
    pull(controller) {
      reads++;
      controller.enqueue(new Uint8Array(65536));
    },
    cancel,
  });
  global.fetch = jest.fn().mockResolvedValue(
    new Response(body, {
      status: 200,
      headers: { 'Content-Type': 'video/mp4; charset=binary' },
    }),
  );
  await expect(getVideoResolutionFromM3u8(url)).resolves.toEqual({
    quality: 'MP4',
    loadSpeed: '640.0 KB/s',
    pingTime: 20,
  });
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(reads).toBeLessThanOrEqual(2); // One sample plus the stream's bounded prefetch.
  expect(Hls).not.toHaveBeenCalled();
});

test.each([
  [401, 'video/mp4'],
  [403, 'video/mp4'],
  [200, 'application/json'],
  [200, 'text/html'],
])(
  'invalid/auth-denied MP4 probe fails honestly: %s %s',
  async (status, type) => {
    const { response, cancel } = sampleResponse(65536, status, type);
    global.fetch = jest.fn().mockResolvedValue(response);
    await expect(getVideoResolutionFromM3u8(url)).rejects.toThrow(
      'Stream probe failed',
    );
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(Hls).not.toHaveBeenCalled();
  },
);

test('empty MP4 sample does not invent speed or successful playback', async () => {
  global.fetch = jest.fn().mockResolvedValue(sampleResponse(0).response);
  await expect(getVideoResolutionFromM3u8(url)).rejects.toThrow(
    'empty MP4 sample',
  );
});

test('already aborted caller skips all network and HLS work', async () => {
  const controller = new AbortController();
  controller.abort();
  global.fetch = jest.fn();
  await expect(
    getVideoResolutionFromM3u8(url, { signal: controller.signal }),
  ).rejects.toMatchObject({ name: 'AbortError' });
  expect(global.fetch).not.toHaveBeenCalled();
  expect(Hls).not.toHaveBeenCalled();
});

test('caller abort during the authenticated request propagates AbortError', async () => {
  const controller = new AbortController();
  global.fetch = jest.fn(
    (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () =>
          reject(new DOMException('Aborted', 'AbortError')),
        );
      }),
  );
  const result = getVideoResolutionFromM3u8(url, { signal: controller.signal });
  controller.abort();
  await expect(result).rejects.toMatchObject({ name: 'AbortError' });
  expect(Hls).not.toHaveBeenCalled();
});

test('caller abort during response-body sampling also propagates', async () => {
  const controller = new AbortController();
  global.fetch = jest.fn(async (_url, init) => {
    const body = new ReadableStream({
      start(stream) {
        init.signal.addEventListener('abort', () =>
          stream.error(new DOMException('Aborted', 'AbortError')),
        );
      },
    });
    return new Response(body, {
      status: 206,
      headers: { 'Content-Type': 'video/mp4' },
    });
  });
  const result = getVideoResolutionFromM3u8(url, { signal: controller.signal });
  await Promise.resolve();
  controller.abort();
  await expect(result).rejects.toMatchObject({ name: 'AbortError' });
  expect(Hls).not.toHaveBeenCalled();
});

test('a stalled sample is bounded by the probe deadline', async () => {
  jest.useFakeTimers({ doNotFake: ['performance'] });
  try {
    global.fetch = jest.fn(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError')),
          );
        }),
    );
    const result = getVideoResolutionFromM3u8(url);
    const assertion = expect(result).rejects.toMatchObject({
      name: 'AbortError',
    });
    await jest.advanceTimersByTimeAsync(6001);
    await assertion;
    expect(jest.getTimerCount()).toBe(0);
    expect(Hls).not.toHaveBeenCalled();
  } finally {
    jest.useRealTimers();
  }
});

test.each([
  'https://public.example/api/hongguo/media/123/456.mp4',
  '/api/hongguo/media/123/456.mp4?token=value',
  '/api/hongguo/media/123/not-a-vid.mp4',
  '/other/episode.mp4',
  '/other/episode.m3u8',
])(
  'noncanonical URLs retain the existing generic HLS path: %s',
  async (otherUrl) => {
    global.fetch = jest
      .fn()
      .mockResolvedValue(new Response('denied', { status: 403 }));
    await expect(
      getVideoResolutionFromM3u8(otherUrl, { sourceId: 'other' }),
    ).rejects.toThrow('Stream probe failed - source unreachable or 403');
    expect(global.fetch).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        headers: { Range: 'bytes=0-512' },
      }),
    );
    expect(Hls).not.toHaveBeenCalled();
  },
);

test('a reachable ordinary HLS source still uses the existing HLS measurement', async () => {
  const remove = jest.fn();
  global.document = {
    createElement: jest.fn(() => ({ remove, videoWidth: 1920 })),
  };
  Hls.mockImplementation(() => {
    const handlers = {};
    return {
      on: jest.fn((event, callback) => {
        handlers[event] = callback;
      }),
      loadSource: jest.fn(),
      attachMedia: jest.fn((video) => {
        queueMicrotask(() => {
          video.onloadedmetadata();
          handlers.loading();
          handlers.loaded('loaded', { payload: new Uint8Array(1024) });
        });
      }),
      destroy: jest.fn(),
    };
  });
  now
    .mockReset()
    .mockReturnValueOnce(10)
    .mockReturnValueOnce(20)
    .mockReturnValueOnce(30)
    .mockReturnValue(130);
  global.fetch = jest.fn().mockResolvedValue(
    new Response('#EXTM3U\n#EXTINF:1,\nsegment.ts', {
      status: 200,
      headers: { 'Content-Type': 'application/vnd.apple.mpegurl' },
    }),
  );
  await expect(
    getVideoResolutionFromM3u8('/ordinary/index.m3u8', {
      sourceId: 'ordinary',
    }),
  ).resolves.toMatchObject({ quality: '1080p' });
  expect(Hls).toHaveBeenCalledTimes(1);
  expect(remove).toHaveBeenCalled();
});
