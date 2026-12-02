/* global afterEach, beforeEach, expect, jest, test */
import { act, cleanup, renderHook } from '@testing-library/react';

import { usePlayerInlineHeight } from '@/lib/use-player-inline-height';

const originalProperties = new Map(
  ['innerWidth', 'innerHeight', 'scrollY', 'visualViewport', 'ResizeObserver'].map((key) => [key, Object.getOwnPropertyDescriptor(window, key)]),
);
let frame;
let player;
let nav;
let frameTop;
let navTop;
let visible;
let observers;

function rect(top, width = 402, height = 56) {
  return { x: 0, y: top, left: 0, right: width, top, bottom: top + height, width, height, toJSON: () => ({}) };
}
function notify() {
  act(() => observers.filter((observer) => !observer.disconnected).forEach((observer) => observer.notify()));
}
function changeViewport(values, event = 'resize') {
  act(() => {
    Object.assign(visible, values);
    visible.dispatchEvent(new Event(event));
  });
}
function mount(active = true, sourceKey = 'portrait-a') {
  const ref = { current: frame };
  return renderHook((props) => usePlayerInlineHeight(ref, props.active, props.sourceKey), { initialProps: { active, sourceKey } });
}

beforeEach(() => {
  frameTop = 238;
  navTop = 657;
  observers = [];
  visible = new EventTarget();
  Object.assign(visible, { width: 402, height: 874, offsetLeft: 0, offsetTop: 0 });
  Object.defineProperties(window, {
    innerWidth: { configurable: true, value: 402 },
    innerHeight: { configurable: true, value: 874 },
    scrollY: { configurable: true, value: 0 },
    visualViewport: { configurable: true, value: visible },
    ResizeObserver: { configurable: true, value: class {
      constructor(callback) { this.callback = callback; this.disconnected = false; this.observe = jest.fn(); this.disconnect = jest.fn(() => { this.disconnected = true; }); observers.push(this); }
      notify() { this.callback([], this); }
    } },
  });
  frame = document.createElement('div');
  player = document.createElement('div');
  player.className = 'player-container';
  frame.appendChild(player);
  nav = document.createElement('nav');
  nav.setAttribute('data-mobile-bottom-nav', 'true');
  document.body.append(frame, nav);
  jest.spyOn(frame, 'getBoundingClientRect').mockImplementation(() => rect(frameTop, 400, 500));
  jest.spyOn(nav, 'getBoundingClientRect').mockImplementation(() => rect(navTop));
});

afterEach(() => {
  cleanup();
  frame?.remove();
  player?.remove();
  nav?.remove();
  jest.restoreAllMocks();
  for (const [key, descriptor] of originalProperties) {
    if (descriptor) Object.defineProperty(window, key, descriptor);
    else delete window[key];
  }
});

test('Safari402×874 frame238 above nav657 receives411px so the inline toolbar stays visible', () => {
  const { result } = mount();
  expect(result.current).toBe(411);
  expect(observers[0].observe).toHaveBeenCalledWith(document.body);
  expect(observers[0].observe).toHaveBeenCalledWith(nav);
});

test('async header/season reflow reduces the existing budget', () => {
  const { result } = mount();
  frameTop = 300;
  notify();
  expect(result.current).toBe(349);
});

test('ordinary scrolling and observer notifications never expand the document-anchored budget', () => {
  const listen = jest.spyOn(window, 'addEventListener');
  const { result } = mount();
  Object.defineProperty(window, 'scrollY', { configurable: true, value: 200 });
  frameTop = 38;
  act(() => window.dispatchEvent(new Event('scroll')));
  notify();
  expect(result.current).toBe(411);
  expect(listen.mock.calls.filter(([event]) => event === 'scroll')).toHaveLength(0);
});

test('source change while scrolled cannot grant extra height that clips after returning to the top', () => {
  const { result, rerender } = mount();
  Object.defineProperty(window, 'scrollY', { configurable: true, value: 200 });
  frameTop = 38;
  rerender({ active: true, sourceKey: 'portrait-b' });
  expect(result.current).toBe(411);
  Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
  frameTop = 238;
  notify();
  expect(result.current).toBe(411);
});

test('visible viewport resize and toolbar offsets update the budget', () => {
  const { result } = mount();
  changeViewport({ height: 620 });
  expect(result.current).toBe(374);
  changeViewport({ height: 620, offsetTop: 20 }, 'scroll');
  expect(result.current).toBe(394);
});

test.each(['display', 'visibility', 'hidden', 'offscreen'])('a %s navigation rail does not take space from the video', (kind) => {
  if (kind === 'display') nav.style.display = 'none';
  if (kind === 'visibility') nav.style.visibility = 'hidden';
  if (kind === 'hidden') nav.hidden = true;
  if (kind === 'offscreen') navTop = 900;
  const { result } = mount();
  expect(result.current).toBe(628);
});

test('new or resized visible navigation is observed on body reflow', () => {
  const { result } = mount();
  nav.removeAttribute('data-mobile-bottom-nav');
  notify();
  expect(result.current).toBe(628);
  nav.setAttribute('data-mobile-bottom-nav', 'true');
  navTop = 600;
  notify();
  expect(result.current).toBe(354);
});

test('disabling the mobile portrait fit resets its cap and releases observers/listeners', () => {
  const removeWindow = jest.spyOn(window, 'removeEventListener');
  const removeVisual = jest.spyOn(visible, 'removeEventListener');
  const { result, rerender } = mount();
  expect(result.current).toBe(411);
  rerender({ active: false, sourceKey: 'portrait-a' });
  expect(result.current).toBeUndefined();
  expect(observers[0].disconnect).toHaveBeenCalledTimes(1);
  expect(removeWindow).toHaveBeenCalledWith('resize', expect.any(Function));
  expect(removeVisual).toHaveBeenCalledWith('resize', expect.any(Function));
  expect(removeVisual).toHaveBeenCalledWith('scroll', expect.any(Function));
});

test('fullscreen portal skips inline measurement and preserves the existing cap', () => {
  const { result } = mount();
  document.body.appendChild(player);
  frameTop = 300;
  navTop = 600;
  notify();
  expect(result.current).toBe(411);
  frame.appendChild(player);
  notify();
  expect(result.current).toBe(292);
});

test('positive but small budgets preserve a usable160px minimum; below-fold frame has no cap', () => {
  frameTop = 600;
  const { result } = mount();
  expect(result.current).toBe(160);
  frameTop = 900;
  notify();
  expect(result.current).toBeUndefined();
});

test('disabled and detached frames do not begin observing or throw', () => {
  const disabled = mount(false);
  expect(disabled.result.current).toBeUndefined();
  expect(observers).toHaveLength(0);
  disabled.unmount();
  const { result } = renderHook(() => usePlayerInlineHeight({ current: null }, true, 'source'));
  expect(result.current).toBeUndefined();
});

test('unchanged observer measurements do not keep rerendering the player page', () => {
  const values = [];
  const ref = { current: frame };
  renderHook(() => {
    const value = usePlayerInlineHeight(ref, true, 'source');
    values.push(value);
    return value;
  });
  const count = values.length;
  notify();
  notify();
  expect(values).toHaveLength(count);
});
