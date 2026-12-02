/* global test, expect, jest */
import { act, renderHook } from '@testing-library/react';

import { useHongguoCompatibility } from '../use-hongguo-compatibility';
const source = '/api/hongguo/media/123/456.mp4';
function fixture() {
  const v = document.createElement('video');
  v.src = source;
  for (const [key, value] of Object.entries({
    readyState: 4,
    paused: false,
    seeking: false,
    videoWidth: 0,
    videoHeight: 0,
    duration: 120,
  }))
    Object.defineProperty(v, key, { configurable: true, value });
  v.currentTime = 3;
  v.playbackRate = 1.5;
  v.play = jest.fn().mockResolvedValue();
  v.pause = jest.fn();
  return v;
}
test('the real native event recovers once, then restores position and rate', () => {
  const video = fixture(),
    getVideo = () => video;
  const { result } = renderHook(() =>
    useHongguoCompatibility(source, true, getVideo, true, 1),
  );
  expect(result.current.playbackUrl).toBe(source);
  act(() => video.dispatchEvent(new Event('timeupdate')));
  expect(result.current.playbackUrl).toBe(source + '?compat=h264');
  expect(result.current.preparing).toBe(true);
  expect(result.current.recoverError({ code: 4 })).toBe(false);
  video.src = source + '?compat=h264';
  video.currentTime = 0;
  video.playbackRate = 1;
  act(() => video.dispatchEvent(new Event('loadedmetadata')));
  expect(video.currentTime).toBe(3);
  expect(video.playbackRate).toBe(1.5);
  expect(video.play).toHaveBeenCalledTimes(1);
  expect(result.current.preparing).toBe(false);
});
test('network errors and other providers never enter the transcoder', () => {
  const video = fixture(),
    getVideo = () => video;
  const { result, rerender } = renderHook(
    ({ url }) => useHongguoCompatibility(url, true, getVideo, true, 1),
    { initialProps: { url: source } },
  );
  expect(result.current.recoverError({ code: 2 })).toBe(false);
  rerender({ url: 'https://provider.invalid/episode.mp4' });
  act(() => video.dispatchEvent(new Event('timeupdate')));
  expect(result.current.available).toBe(false);
  expect(result.current.activate()).toBe(false);
});
test('an episode switch rejects stale audio-only events from the previous source', () => {
  const video = fixture(),
    getVideo = () => video;
  const { result, rerender } = renderHook(
    ({ url }) => useHongguoCompatibility(url, true, getVideo, true, 1),
    { initialProps: { url: source } },
  );
  act(() => result.current.activate());
  const next = '/api/hongguo/media/123/789.mp4';
  rerender({ url: next });
  act(() => video.dispatchEvent(new Event('timeupdate')));
  expect(result.current.playbackUrl).toBe(next);
  expect(result.current.compatible).toBe(false);
  video.currentTime = 0;
  act(() => video.dispatchEvent(new Event('loadedmetadata')));
  expect(video.currentTime).toBe(0);
});
test('a healthy picture never requests conversion', () => {
  const video = fixture(),
    getVideo = () => video;
  Object.defineProperty(video, 'videoWidth', { value: 1080 });
  Object.defineProperty(video, 'videoHeight', { value: 1920 });
  const { result } = renderHook(() =>
    useHongguoCompatibility(source, true, getVideo, true, 1),
  );
  act(() => video.dispatchEvent(new Event('timeupdate')));
  expect(result.current.compatible).toBe(false);
});
