/* global test, expect */
import {
  getPlayerPosition,
  getPlayerSeekDelta,
  getPortraitFullscreenRotation,
  getVideoOrientation,
} from '@/lib/player-fullscreen';

const rect = { left: 20, top: 40, width: 400, height: 800 };

test.each([
  [720, 1280, 'portrait'],
  [1080, 1920, 'portrait'],
  [1920, 1080, 'landscape'],
  [1882, 1080, 'landscape'],
  [1080, 1080, 'landscape'],
  [1, 2, 'portrait'],
  [1, 1, 'landscape'],
])('classifies decoded dimensions %s × %s as %s', (width, height, expected) => {
  expect(getVideoOrientation(width, height)).toBe(expected);
});

test.each([
  [0, 0],
  [0, 1080],
  [1920, 0],
  [-1, 1080],
  [1920, -1],
  [NaN, 1080],
  [1920, NaN],
  [Infinity, 1080],
  [1920, -Infinity],
])(
  'does not guess orientation for invalid dimensions %s × %s',
  (width, height) => {
    expect(getVideoOrientation(width, height)).toBe('unknown');
  },
);

test.each([
  [390, 844, false],
  [320, 568, false],
  [844, 390, true],
  [900, 600, true],
  [600, 600, false],
  [600.25, 600, true],
  [600, 600.25, false],
])(
  'automatically fits portrait video to viewport %s × %s, rotated=%s',
  (width, height, rotated) => {
    expect(getPortraitFullscreenRotation('portrait', width, height, 'auto', true)).toBe(
      rotated,
    );
    expect(getPortraitFullscreenRotation('portrait', width, height, 'auto', true)).toBe(
      rotated,
    );
  },
);

test.each([
  [0, 0],
  [0, 390],
  [844, 0],
  [-1, 390],
  [844, -1],
  [NaN, 390],
  [844, NaN],
  [Infinity, 390],
  [844, Infinity],
  [-Infinity, 390],
])('keeps Auto upright for invalid viewport %s × %s', (width, height) => {
  expect(getPortraitFullscreenRotation('portrait', width, height, 'auto', true)).toBe(false);
});

test.each([
  [390, 844],
  [844, 390],
  [600, 600],
  [0, 0],
  [NaN, Infinity],
])(
  'honors explicit portrait orientation independently of viewport %s × %s',
  (width, height) => {
    expect(
      getPortraitFullscreenRotation('portrait', width, height, 'upright'),
    ).toBe(false);
    expect(
      getPortraitFullscreenRotation('portrait', width, height, 'rotated'),
    ).toBe(true);
  },
);

test.each(['unknown', 'landscape'])(
  '%s video never inherits portrait rotation, including manual override',
  (orientation) => {
    for (const mode of ['auto', 'upright', 'rotated']) {
      expect(getPortraitFullscreenRotation(orientation, 844, 390, mode)).toBe(
        false,
      );
      expect(getPortraitFullscreenRotation(orientation, 390, 844, mode)).toBe(
        false,
      );
    }
  },
);

test.each([
  [20, 40, { x: 0, y: 0 }],
  [420, 40, { x: 1, y: 0 }],
  [20, 840, { x: 0, y: 1 }],
  [420, 840, { x: 1, y: 1 }],
  [220, 440, { x: 0.5, y: 0.5 }],
  [120, 640, { x: 0.25, y: 0.75 }],
])(
  'maps normal viewport point (%s,%s) to logical coordinates',
  (x, y, expected) => {
    expect(getPlayerPosition(x, y, rect, false)).toEqual(expected);
  },
);

test.each([
  [20, 40, { x: 0, y: 1 }],
  [420, 40, { x: 0, y: 0 }],
  [20, 840, { x: 1, y: 1 }],
  [420, 840, { x: 1, y: 0 }],
  [220, 440, { x: 0.5, y: 0.5 }],
  [120, 640, { x: 0.75, y: 0.75 }],
])('inverts clockwise90° viewport point (%s,%s)', (x, y, expected) => {
  expect(getPlayerPosition(x, y, rect, true)).toEqual(expected);
});

test.each([false, true])(
  'clamps taps outside the measured rectangle, rotated=%s',
  (rotated) => {
    expect(getPlayerPosition(-100, -100, rect, rotated)).toEqual(
      rotated ? { x: 0, y: 1 } : { x: 0, y: 0 },
    );
    expect(getPlayerPosition(900, 1800, rect, rotated)).toEqual(
      rotated ? { x: 1, y: 0 } : { x: 1, y: 1 },
    );
  },
);

test('supports a viewport rectangle with negative screen offsets', () => {
  const offset = { left: -100, top: -200, width: 400, height: 800 };
  expect(getPlayerPosition(0, 400, offset, false)).toEqual({
    x: 0.25,
    y: 0.75,
  });
  expect(getPlayerPosition(0, 400, offset, true)).toEqual({ x: 0.75, y: 0.75 });
});

test.each([
  { ...rect, width: 0 },
  { ...rect, height: 0 },
  { ...rect, width: -1 },
  { ...rect, height: NaN },
  { ...rect, width: Infinity },
  { ...rect, left: NaN },
  { ...rect, top: Infinity },
])('returns a finite neutral point for invalid geometry %#', (invalid) => {
  expect(getPlayerPosition(220, 440, invalid, false)).toEqual({ x: 0, y: 0 });
  expect(getPlayerPosition(220, 440, invalid, true)).toEqual({ x: 0, y: 0 });
});

test.each([
  [NaN, 100],
  [100, Infinity],
  [-Infinity, 100],
])('rejects nonfinite viewport coordinates (%s,%s)', (x, y) => {
  expect(getPlayerPosition(x, y, rect, false)).toEqual({ x: 0, y: 0 });
  expect(getPlayerPosition(x, y, rect, true)).toEqual({ x: 0, y: 0 });
});

test.each([
  [{ left: 0, top: 0, width: 800, height: 450 }, 80, 0, false, 0.1],
  [{ left: 0, top: 0, width: 800, height: 450 }, -80, 0, false, -0.1],
  [{ left: 0, top: 0, width: 390, height: 844 }, 39, 0, false, 0.1],
  [{ left: 0, top: 0, width: 390, height: 844 }, 0, 84.4, true, 0.1],
  [{ left: 0, top: 0, width: 390, height: 844 }, 0, -84.4, true, -0.1],
  [{ left: 0, top: 0, width: 844, height: 390 }, 0, 39, true, 0.1],
])(
  'normalizes swipe against the measured logical horizontal span %#',
  (geometry, dx, dy, rotated, expected) => {
    expect(getPlayerSeekDelta(dx, dy, geometry, rotated)).toBeCloseTo(expected);
  },
);

test('normal and rotated swipes keep forward/rewind signs and ignore the perpendicular axis', () => {
  expect(getPlayerSeekDelta(100, -900, rect, false)).toBe(0.25);
  expect(getPlayerSeekDelta(-900, 200, rect, true)).toBe(0.25);
  expect(getPlayerSeekDelta(-100, 900, rect, false)).toBe(-0.25);
  expect(getPlayerSeekDelta(900, -200, rect, true)).toBe(-0.25);
  expect(getPlayerSeekDelta(0, 300, rect, false)).toBe(0);
  expect(getPlayerSeekDelta(300, 0, rect, true)).toBe(0);
});

test('leaves large signed movement to the playback-time clamp', () => {
  expect(getPlayerSeekDelta(1200, 0, rect, false)).toBe(3);
  expect(getPlayerSeekDelta(0, -2400, rect, true)).toBe(-3);
});

test.each([
  [NaN, 0, rect, false],
  [0, Infinity, rect, true],
  [100, 0, { ...rect, width: 0 }, false],
  [0, 100, { ...rect, height: 0 }, true],
  [100, 0, { ...rect, width: -1 }, false],
  [0, 100, { ...rect, height: NaN }, true],
  [100, 0, { ...rect, width: Infinity }, false],
  [Number.MAX_VALUE, 0, { ...rect, width: Number.MIN_VALUE }, false],
])(
  'returns finite zero for invalid seek geometry or displacement %#',
  (dx, dy, geometry, rotated) => {
    expect(getPlayerSeekDelta(dx, dy, geometry, rotated)).toBe(0);
  },
);


test('Auto is opt-in for mobile; explicit rotation remains desktop-capable', () => {
  expect(getPortraitFullscreenRotation('portrait', 1280, 720)).toBe(false);
  expect(getPortraitFullscreenRotation('portrait', 1280, 720, 'auto', false)).toBe(false);
  expect(getPortraitFullscreenRotation('portrait', 1280, 720, 'auto', true)).toBe(true);
  expect(getPortraitFullscreenRotation('portrait', 1280, 720, 'rotated', false)).toBe(true);
});
