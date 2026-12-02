/* global jest, test, expect */
import {
  hongguoCompatibilityUrl,
  isAudioOnlyVideo,
} from '../use-hongguo-compatibility';
test('only fixed local Hongguo media can request conversion', () => {
  expect(hongguoCompatibilityUrl('/api/hongguo/media/123/456.mp4')).toBe(
    '/api/hongguo/media/123/456.mp4?compat=h264',
  );
  expect(hongguoCompatibilityUrl('/api/hongguo/media/123/456.mp4?t=2')).toBe(
    '/api/hongguo/media/123/456.mp4?t=2&compat=h264',
  );
  for (const url of [
    'https://evil.test/a.mp4',
    '//evil.test/a.mp4',
    '/api/proxy/m3u8?url=x',
    '/api/hongguo/media/../456.mp4',
  ])
    expect(hongguoCompatibilityUrl(url)).toBeNull();
});
test('audio-only playback is detected without treating startup or buffering as a codec failure', () => {
  const v = {
    currentTime: 3,
    readyState: 4,
    paused: false,
    seeking: false,
    videoWidth: 0,
    videoHeight: 0,
  };
  expect(isAudioOnlyVideo(v)).toBe(true);
  for (const change of [
    { currentTime: 0 },
    { readyState: 1 },
    { paused: true },
    { seeking: true },
    { videoWidth: 1080, videoHeight: 1920 },
  ])
    expect(isAudioOnlyVideo({ ...v, ...change })).toBe(false);
});
