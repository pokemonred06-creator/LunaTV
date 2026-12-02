/* global afterEach, beforeEach, expect, jest, test */
import { act, cleanup, renderHook } from '@testing-library/react';

import { useMobileUi } from '@/lib/use-mobile-ui';

const originalWidth = Object.getOwnPropertyDescriptor(window, 'innerWidth');
const originalUrl = window.location.href;

function setWidth(width) {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    value: width,
  });
}

function dispatch(type) {
  act(() => window.dispatchEvent(new Event(type)));
}

beforeEach(() => {
  setWidth(1024);
  localStorage.clear();
  document.cookie = 'mobile=; max-age=0; path=/';
  window.history.replaceState({}, '', '/play');
});

afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
  localStorage.clear();
  document.cookie = 'mobile=; max-age=0; path=/';
  window.history.replaceState({}, '', originalUrl);
  if (originalWidth) {
    Object.defineProperty(window, 'innerWidth', originalWidth);
  } else {
    delete window.innerWidth;
  }
});

test.each([
  [390, true],
  [767, true],
  [767.99, true],
  [768, false],
  [1024, false],
  [0, false],
  [-1, false],
  [NaN, false],
  [Infinity, false],
])('matches the mobile layout boundary at width %s', (width, expected) => {
  setWidth(width);
  const { result } = renderHook(() => useMobileUi());
  expect(result.current).toBe(expected);
});

test('starts with the SSR-compatible desktop value before reading browser state', () => {
  setWidth(390);
  const renders = [];
  const { result } = renderHook(() => {
    const mobileUi = useMobileUi();
    renders.push(mobileUi);
    return mobileUi;
  });
  expect(renders[0]).toBe(false);
  expect(result.current).toBe(true);
});

test.each(['query', 'cookie', 'storage'])(
  'honors forced mobile from %s on a desktop-sized viewport',
  (source) => {
    if (source === 'query') {
      window.history.replaceState({}, '', '/play?mobile=1');
    } else if (source === 'cookie') {
      document.cookie = 'mobile=1; path=/';
    } else {
      localStorage.setItem('mobile', '1');
    }
    const { result } = renderHook(() => useMobileUi());
    expect(result.current).toBe(true);
  },
);

test('updates when the viewport crosses between mobile and desktop UI', () => {
  const { result } = renderHook(() => useMobileUi());
  expect(result.current).toBe(false);
  setWidth(767);
  dispatch('resize');
  expect(result.current).toBe(true);
  setWidth(768);
  dispatch('resize');
  expect(result.current).toBe(false);
});

test('updates forced storage state and keeps a resized forced UI mobile', () => {
  const { result } = renderHook(() => useMobileUi());
  localStorage.setItem('mobile', '1');
  dispatch('storage');
  expect(result.current).toBe(true);
  setWidth(1280);
  dispatch('resize');
  expect(result.current).toBe(true);
  localStorage.removeItem('mobile');
  dispatch('storage');
  expect(result.current).toBe(false);
});

test('updates forced query state on browser navigation', () => {
  const { result } = renderHook(() => useMobileUi());
  window.history.replaceState({}, '', '/play?mobile=1');
  dispatch('popstate');
  expect(result.current).toBe(true);
  window.history.replaceState({}, '', '/play');
  dispatch('popstate');
  expect(result.current).toBe(false);
});

test.each(['query', 'cookie', 'viewport', 'none'])(
  'tolerates unavailable local storage and preserves %s eligibility',
  (source) => {
    if (source === 'query') {
      window.history.replaceState({}, '', '/play?mobile=1');
    } else if (source === 'cookie') {
      document.cookie = 'mobile=1; path=/';
    } else if (source === 'viewport') {
      setWidth(390);
    }
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Storage access denied', 'SecurityError');
    });
    const { result } = renderHook(() => useMobileUi());
    expect(result.current).toBe(source !== 'none');
    expect(() => dispatch('resize')).not.toThrow();
  },
);

test('does not use touch or user-agent detection to enable desktop Auto fit', () => {
  const userAgent = Object.getOwnPropertyDescriptor(navigator, 'userAgent');
  const maxTouchPoints = Object.getOwnPropertyDescriptor(
    navigator,
    'maxTouchPoints',
  );
  Object.defineProperties(navigator, {
    userAgent: { configurable: true, value: 'Android Mobile' },
    maxTouchPoints: { configurable: true, value: 5 },
  });
  try {
    const { result } = renderHook(() => useMobileUi());
    expect(result.current).toBe(false);
  } finally {
    if (userAgent) {
      Object.defineProperty(navigator, 'userAgent', userAgent);
    } else {
      delete navigator.userAgent;
    }
    if (maxTouchPoints) {
      Object.defineProperty(navigator, 'maxTouchPoints', maxTouchPoints);
    } else {
      delete navigator.maxTouchPoints;
    }
  }
});

test('removes every installed event handler when unmounted', () => {
  const add = jest.spyOn(window, 'addEventListener');
  const remove = jest.spyOn(window, 'removeEventListener');
  const { unmount } = renderHook(() => useMobileUi());
  const handlers = ['resize', 'storage', 'popstate'].map((name) => {
    const registered = add.mock.calls.find(([event]) => event === name);
    expect(registered).toBeDefined();
    return registered;
  });
  unmount();
  for (const [name, handler] of handlers) {
    expect(remove).toHaveBeenCalledWith(name, handler);
  }
});
