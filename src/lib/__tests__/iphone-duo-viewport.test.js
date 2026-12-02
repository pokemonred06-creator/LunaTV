/* global test, expect */
import { getVisiblePlayerViewport } from '@/lib/player-fullscreen';
const book = [
  { left: 0, top: 0, width: 465, height: 620 },
  { left: 486, top: 0, width: 465, height: 620 },
];
const laptop = [
  { left: 0, top: 0, width: 669, height: 430 },
  { left: 0, top: 450, width: 669, height: 452 },
];
test('folded book fullscreen stays in one complete segment', () => {
  expect(
    getVisiblePlayerViewport(951, 620, undefined, {
      posture: 'folded',
      segments: book,
    }),
  ).toEqual(book[0]);
});
test('laptop posture chooses the larger visible segment, never crosses the fold', () => {
  expect(
    getVisiblePlayerViewport(669, 902, undefined, {
      posture: 'folded',
      segments: laptop,
    }),
  ).toEqual(laptop[1]);
});
test('continuous screens never shrink just because optional segments exist', () => {
  expect(
    getVisiblePlayerViewport(951, 620, undefined, {
      posture: 'continuous',
      segments: book,
    }),
  ).toEqual({ left: 0, top: 0, width: 951, height: 620 });
});
test('browser chrome/keyboard and pan offsets clip segments before selection', () => {
  expect(
    getVisiblePlayerViewport(
      951,
      620,
      { width: 400, height: 500, offsetLeft: 520, offsetTop: 50 },
      { posture: 'folded', segments: book },
    ),
  ).toEqual({ left: 520, top: 50, width: 400, height: 500 });
});
test('unavailable or invalid fold data preserves ordinary fullscreen', () => {
  for (const fold of [
    undefined,
    { posture: 'folded', segments: [] },
    { posture: 'folded', segments: [book[0]] },
    {
      posture: 'folded',
      segments: [{ left: NaN, top: 0, width: 1, height: 2 }, book[0]],
    },
  ])
    expect(getVisiblePlayerViewport(951, 620, undefined, fold)).toEqual({
      left: 0,
      top: 0,
      width: 951,
      height: 620,
    });
});

import {
  readPlayerViewport,
  subscribePlayerViewport,
} from '@/lib/player-viewport';
test('flags-disabled browsers use their viewport without UA sniffing', () => {
  const source = {
    innerWidth: 385,
    innerHeight: 571,
    navigator: { userAgent: 'iPhone Duo' },
    matchMedia: () => ({ matches: false }),
  };
  expect(readPlayerViewport(source)).toEqual({
    left: 0,
    top: 0,
    width: 385,
    height: 571,
  });
  Object.defineProperty(source, 'viewport', {
    get() {
      throw Error('blocked optional API');
    },
  });
  expect(readPlayerViewport(source).width).toBe(385);
});
test('folded API updates and listener cleanup do not replace player media', () => {
  const win = new EventTarget(),
    visual = new EventTarget(),
    posture = new EventTarget(),
    media = new EventTarget();
  Object.assign(win, {
    innerWidth: 951,
    innerHeight: 620,
    visualViewport: visual,
    navigator: { devicePosture: posture },
    viewport: { segments: book },
    matchMedia: () => media,
  });
  Object.assign(posture, { type: 'folded' });
  Object.assign(media, { matches: true });
  let updates = 0;
  const clean = subscribePlayerViewport(win, () => updates++);
  win.dispatchEvent(new Event('resize'));
  visual.dispatchEvent(new Event('resize'));
  visual.dispatchEvent(new Event('scroll'));
  posture.dispatchEvent(new Event('change'));
  media.dispatchEvent(new Event('change'));
  expect(updates).toBe(5);
  expect(readPlayerViewport(win)).toEqual(book[0]);
  clean();
  posture.dispatchEvent(new Event('change'));
  win.dispatchEvent(new Event('resize'));
  expect(updates).toBe(5);
});
