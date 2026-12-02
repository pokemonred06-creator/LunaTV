/* global test, expect */
import {
  getFullscreenRotation,
  getMobilePortraitFrameStyle,
  getVisiblePlayerViewport,
} from '@/lib/player-fullscreen';

test.each([
  [1882, 1080, 390, 844, true],
  [1920, 1080, 390, 844, true],
  [1920, 1080, 844, 390, false],
  [1080, 1920, 390, 844, false],
  [1080, 1920, 844, 390, true],
  [1080, 1080, 390, 844, false],
  [1080, 1920, 600, 600, false],
  [1920, 1080, 600, 600, false],
  [1, 2, 600.25, 600, true],
  [2, 1, 600, 600.25, true],
])('mobile fullscreen compares actual contain fits %s × %s in %s × %s => %s', (w, h, vw, vh, expected) => {
  expect(getFullscreenRotation(w, h, vw, vh, 'auto', true)).toBe(expected);
  expect(getFullscreenRotation(w, h, vw, vh, 'auto', false)).toBe(false);
  expect(getFullscreenRotation(w, h, vw, vh)).toBe(false);
});

test.each([
  [0, 0, 390, 844],
  [0, 1920, 390, 844],
  [1080, -1, 390, 844],
  [NaN, 1920, 390, 844],
  [1920, Infinity, 390, 844],
  [1920, 1080, 0, 844],
  [1920, 1080, 390, -1],
  [1920, 1080, Infinity, 844],
  [1920, 1080, 390, NaN],
])('unknown or invalid dimensions keep fullscreen unrotated %#', (w, h, vw, vh) => {
  expect(getFullscreenRotation(w, h, vw, vh, 'auto', true)).toBe(false);
});

test('explicit portrait overrides survive desktop and unknown viewport; landscape never inherits manual90', () => {
  expect(getFullscreenRotation(1080, 1920, 0, 0, 'rotated', false)).toBe(true);
  expect(getFullscreenRotation(1080, 1920, 844, 390, 'upright', true)).toBe(false);
  expect(getFullscreenRotation(1920, 1080, 390, 844, 'rotated', true)).toBe(false);
  expect(getFullscreenRotation(0, 0, 390, 844, 'rotated', true)).toBe(false);
});

test('normalization avoids overflow for tiny media dimensions', () => {
  expect(getFullscreenRotation(Number.MIN_VALUE, Number.MIN_VALUE * 2, 844, 390, 'auto', true)).toBe(true);
  expect(getFullscreenRotation(Number.MAX_VALUE, Number.MAX_VALUE / 2, 390, 844, 'auto', true)).toBe(true);
});

test('portrait inline frame has a definite query-container height, not an auto/percentage chain', () => {
  expect(getMobilePortraitFrameStyle(1080, 1920, true)).toEqual({
    aspectRatio: '1080 / 1920',
    height: `min(70dvh, calc(100cqw * ${1920 / 1080}))`,
    maxHeight: '70dvh',
  });
  expect(getMobilePortraitFrameStyle(1920, 1080, true)).toBeUndefined();
  expect(getMobilePortraitFrameStyle(1080, 1920, false)).toBeUndefined();
});

test.each([
  [390, 844, undefined, { width: 390, height: 844, left: 0, top: 0 }],
  [390, 844, { width: 390, height: 640, offsetLeft: 0, offsetTop: 0 }, { width: 390, height: 640, left: 0, top: 0 }],
  [390, 844, { width: 390, height: 640, offsetLeft: 0, offsetTop: 50 }, { width: 390, height: 640, left: 0, top: 50 }],
  [390, 844, { width: 195, height: 300, offsetLeft: 50, offsetTop: 200 }, { width: 195, height: 300, left: 50, top: 200 }],
  [390, 844, { width: 195, height: 300, offsetLeft: -10, offsetTop: -20 }, { width: 195, height: 300, left: 0, top: 0 }],
  [390, 844, { width: 195, height: 300, offsetLeft: 999, offsetTop: 999 }, { width: 195, height: 300, left: 195, top: 544 }],
  [390, 844, { width: 844, height: 1000, offsetLeft: 10, offsetTop: 10 }, { width: 390, height: 844, left: 0, top: 0 }],
  [390, 844, { width: 390, height: 640, offsetLeft: NaN, offsetTop: Infinity }, { width: 390, height: 640, left: 0, top: 0 }],
  [390, 844, { width: 0, height: 640, offsetLeft: 0, offsetTop: 50 }, { width: 390, height: 844, left: 0, top: 0 }],
  [390, 844, { width: 390, height: NaN, offsetLeft: 0, offsetTop: 50 }, { width: 390, height: 844, left: 0, top: 0 }],
  [0, 844, undefined, { width: 0, height: 0, left: 0, top: 0 }],
  [390, Infinity, undefined, { width: 0, height: 0, left: 0, top: 0 }],
])('visible viewport sanitizes and bounds Safari geometry %#', (w, h, visual, expected) => {
  expect(getVisiblePlayerViewport(w, h, visual)).toEqual(expected);
});

test('visual viewport offset keeps the full rotated UI within its visible rectangle', () => {
  const rect = getVisiblePlayerViewport(390, 844, { width: 390, height: 640, offsetLeft: 0, offsetTop: 50 });
  expect(rect.top + rect.height).toBe(690);
  expect(getFullscreenRotation(1882, 1080, rect.width, rect.height, 'auto', true)).toBe(true);
});
