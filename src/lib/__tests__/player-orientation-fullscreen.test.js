/* global jest, test, expect, beforeEach, afterEach */
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';

import { getMobilePortraitFrameStyle } from '@/lib/player-fullscreen';

import VideoJsPlayer from '@/components/VideoJsPlayer';

const mockPlayers = [];
let mockClock = 10000;

jest.mock('video.js', () => ({
  __esModule: true,
  default: jest.fn((element) => {
    const video = document.createElement('video');
    element.appendChild(video);
    const events = new Map();
    let dimensions = { width: 0, height: 0 };
    let time = 0;
    let paused = true;
    let source = '';
    let disposed = false;
    let actualSource = null;
    Object.defineProperties(video, {
      src: { configurable: true, get: () => new URL(actualSource?.declared ?? source, window.location.href).href },
      currentSrc: { configurable: true, get: () => source ? new URL(actualSource?.current ?? source, window.location.href).href : '' },
      videoWidth: { configurable: true, get: () => dimensions.width },
      videoHeight: { configurable: true, get: () => dimensions.height },
      currentTime: {
        configurable: true,
        get: () => time,
        set: (value) => {
          time = value;
        },
      },
      duration: { configurable: true, get: () => 200 },
      paused: { configurable: true, get: () => paused },
      readyState: {
        configurable: true,
        get: () => (dimensions.width > 0 ? 1 : 0),
      },
    });
    video.pause = jest.fn(() => {
      paused = true;
    });
    video.play = jest.fn(() => {
      paused = false;
      return Promise.resolve();
    });
    video.load = jest.fn();
    const player = {
      video,
      setActualSource(declared, current) { actualSource = { declared, current }; },
      setDimensions(width, height) {
        dimensions = { width, height };
      },
      on: jest.fn((names, callback) => {
        for (const name of Array.isArray(names) ? names : [names]) {
          if (!events.has(name)) events.set(name, new Set());
          events.get(name).add(callback);
        }
        return player;
      }),
      off: jest.fn((names, callback) => {
        for (const name of Array.isArray(names) ? names : [names]) {
          if (callback) events.get(name)?.delete(callback);
          else events.delete(name);
        }
        return player;
      }),
      trigger: jest.fn((event) => {
        const name = typeof event === 'string' ? event : event.type;
        for (const callback of [...(events.get(name) || [])])
          callback.call(player, { type: name });
        return player;
      }),
      ready: jest.fn((callback) => callback()),
      tech: jest.fn(() => ({ el: () => video })),
      el: jest.fn(() => element),
      src: jest.fn((value) => {
        if (value !== undefined) {
          source = typeof value === 'string' ? value : value.src;
          actualSource = null;
          dimensions = { width: 0, height: 0 };
        }
        return source;
      }),
      currentSrc: jest.fn(() => source),
      currentSource: jest.fn(() => ({ src: source, type: 'video/mp4' })),
      currentTime: jest.fn((value) => {
        if (value !== undefined) time = value;
        return time;
      }),
      duration: jest.fn(() => 200),
      remainingTime: jest.fn(() => 200 - time),
      scrubbing: jest.fn(() => false),
      paused: jest.fn(() => paused),
      pause: jest.fn(() => {
        paused = true;
      }),
      play: jest.fn(() => {
        paused = false;
        return Promise.resolve();
      }),
      playbackRate: jest.fn(() => 1),
      muted: jest.fn(),
      load: jest.fn(),
      error: jest.fn(() => null),
      isDisposed: jest.fn(() => disposed),
      dispose: jest.fn(() => {
        disposed = true;
        events.clear();
      }),
    };
    mockPlayers.push(player);
    return player;
  }),
}));
jest.mock('flv.js', () => ({
  __esModule: true,
  default: { isSupported: () => false },
}));
jest.mock('mpegts.js', () => ({
  __esModule: true,
  default: { isSupported: () => false },
}));
jest.mock('videojs-flvjs', () => ({}));
jest.mock('hls.js', () => ({
  __esModule: true,
  default: { isSupported: () => false },
}));
jest.mock('@/lib/logger', () => ({ remoteLog: jest.fn() }));
jest.mock('@/components/LanguageProvider', () => ({
  useLanguage: () => ({ convert: (value) => value }),
}));

const originalFetch = global.fetch;
const originalMatchMedia = window.matchMedia;
const originalPointerEvent = window.PointerEvent;
const originalVisualViewport = Object.getOwnPropertyDescriptor(window, 'visualViewport');
const originalBodyOverflow = document.body.style.overflow;
const originalBodyCss = document.body.style.cssText;
const originalHtmlCss = document.documentElement.style.cssText;
const originalViewportProperties = new Map(
  ['innerWidth', 'innerHeight'].map((name) => [
    name,
    Object.getOwnPropertyDescriptor(window, name),
  ]),
);
const fullscreenProperties = [
  'fullscreenEnabled',
  'fullscreenElement',
  'exitFullscreen',
];
const originalFullscreenProperties = new Map(
  fullscreenProperties.map((name) => [
    name,
    Object.getOwnPropertyDescriptor(document, name),
  ]),
);

beforeEach(() => {
  mockPlayers.length = 0;
  mockClock = 10000;
  localStorage.clear();
  localStorage.setItem('lunatv_cas_enabled', 'false');
  localStorage.setItem('mobile', '1');
  document.body.style.overflow = 'scroll';
  Object.defineProperties(window, {
    innerWidth: { configurable: true, value: 1024 },
    innerHeight: { configurable: true, value: 768 },
  });
  global.fetch = jest.fn(async () => ({ ok: true, status: 200 }));
  window.matchMedia = jest.fn(() => ({
    matches: false,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
    addListener: jest.fn(),
    removeListener: jest.fn(),
  }));
  window.PointerEvent = class extends MouseEvent {
    constructor(type, options = {}) {
      super(type, options);
      Object.assign(this, {
        pointerId: options.pointerId ?? 1,
        pointerType: options.pointerType ?? 'touch',
        isPrimary: options.isPrimary ?? true,
      });
    }
  };
  jest.spyOn(Date, 'now').mockImplementation(() => mockClock);
});

afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
  global.fetch = originalFetch;
  window.matchMedia = originalMatchMedia;
  window.PointerEvent = originalPointerEvent;
  if (originalVisualViewport) Object.defineProperty(window, 'visualViewport', originalVisualViewport);
  else delete window.visualViewport;
  document.body.style.overflow = originalBodyOverflow;
  document.body.style.cssText = originalBodyCss;
  document.documentElement.style.cssText = originalHtmlCss;
  for (const [name, descriptor] of originalViewportProperties) {
    if (descriptor) Object.defineProperty(window, name, descriptor);
    else delete window[name];
  }
  for (const [name, descriptor] of originalFullscreenProperties) {
    if (descriptor) Object.defineProperty(document, name, descriptor);
    else delete document[name];
  }
});

async function mountPlayer(url = '/fixtures/portrait.mp4') {
  const result = render(
    <VideoJsPlayer url={url} type='video/mp4' autoPlay={false} />,
  );
  await waitFor(() => expect(mockPlayers).toHaveLength(1));
  const player = mockPlayers[0];
  await waitFor(() => expect(player.src).toHaveBeenCalled());
  return {
    ...result,
    player,
    container: result.container.querySelector('.player-container'),
    pageButton: screen.getByTitle('Page Fullscreen'),
  };
}

function metadata(player, width, height, event = 'loadedmetadata') {
  act(() => {
    player.setDimensions(width, height);
    fireEvent(player.video, new Event(event));
    player.trigger(event);
  });
}

function setTime(player, time) {
  act(() => {
    player.currentTime(time);
    player.trigger('timeupdate');
  });
}

function rectangle(element, { left = 0, top = 0, width, height }) {
  const value = {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON: () => ({}),
  };
  jest.spyOn(element, 'getBoundingClientRect').mockReturnValue(value);
  return value;
}

function doubleTap(element, clientX, clientY) {
  act(() => {
    mockClock += 500;
    fireEvent.click(element, { clientX, clientY });
    mockClock += 100;
    fireEvent.click(element, { clientX, clientY });
  });
}

function viewport(width, height) {
  act(() => {
    Object.defineProperties(window, {
      innerWidth: { configurable: true, value: width },
      innerHeight: { configurable: true, value: height },
    });
    fireEvent(window, new Event('resize'));
  });
}

test('portrait Auto fit stays upright in an upright phone viewport', async () => {
  viewport(390, 844);
  const { player, container, pageButton } = await mountPlayer();
  metadata(player, 720, 1280);
  expect(screen.getByRole('button', { name: 'Rotate video 90°' })).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(pageButton);
  expect(container).toHaveClass('videojs-page-fullscreen');
  expect(container).not.toHaveClass('videojs-rotated-fullscreen');
  expect(container).toHaveAttribute('data-video-orientation', 'portrait');
  expect(container).toHaveAttribute('data-portrait-fit', 'auto');
  expect(
    screen.getByRole('button', { name: 'Rotate video 90°' }),
  ).toHaveAttribute('aria-pressed', 'false');
});

test('portrait Auto fit recomputes on viewport rotation without re-entering fullscreen', async () => {
  viewport(390, 844);
  const { player, container, pageButton } = await mountPlayer();
  metadata(player, 720, 1280);
  fireEvent.click(pageButton);
  expect(container).not.toHaveClass('videojs-rotated-fullscreen');
  viewport(844, 390);
  expect(container).toHaveClass('videojs-rotated-fullscreen');
  expect(container).toHaveAttribute('data-portrait-fit', 'auto');
  expect(pageButton).toHaveAttribute('aria-pressed', 'true');
  viewport(390, 844);
  expect(container).not.toHaveClass('videojs-rotated-fullscreen');
  expect(container).toHaveClass('videojs-page-fullscreen');
  expect(
    screen.getByRole('button', { name: 'Rotate video 90°' }),
  ).toHaveAttribute('aria-pressed', 'false');
});

test('manual90 rotation is independent from page fullscreen and toggles back upright', async () => {
  viewport(390, 844);
  const { player, container, pageButton } = await mountPlayer();
  metadata(player, 720, 1280);
  fireEvent.click(pageButton);
  const rotateButton = screen.getByRole('button', { name: 'Rotate video 90°' });
  fireEvent.click(rotateButton);
  expect(container).toHaveClass('videojs-rotated-fullscreen');
  expect(container).toHaveAttribute('data-portrait-fit', 'rotated');
  expect(rotateButton).toHaveAttribute('aria-pressed', 'true');
  expect(pageButton).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(rotateButton);
  expect(container).not.toHaveClass('videojs-rotated-fullscreen');
  expect(container).toHaveAttribute('data-portrait-fit', 'upright');
  expect(rotateButton).toHaveAttribute('aria-pressed', 'false');
  expect(container).toHaveClass('videojs-page-fullscreen');
});

test('manual portrait fitting survives viewport changes and Auto can be restored in settings', async () => {
  viewport(390, 844);
  const { player, container, pageButton } = await mountPlayer();
  metadata(player, 720, 1280);
  fireEvent.click(pageButton);
  const rotateButton = screen.getByRole('button', { name: 'Rotate video 90°' });
  fireEvent.click(rotateButton);
  viewport(844, 390);
  expect(container).toHaveAttribute('data-portrait-fit', 'rotated');
  expect(container).toHaveClass('videojs-rotated-fullscreen');
  fireEvent.click(rotateButton);
  expect(container).toHaveAttribute('data-portrait-fit', 'upright');
  expect(container).not.toHaveClass('videojs-rotated-fullscreen');
  viewport(390, 844);
  viewport(844, 390);
  expect(container).not.toHaveClass('videojs-rotated-fullscreen');
  fireEvent.click(screen.getByRole('button', { name: 'Player settings' }));
  const fitting = screen.getByRole('combobox', {
    name: 'Portrait orientation',
  });
  expect(fitting).toHaveValue('upright');
  fireEvent.change(fitting, { target: { value: 'auto' } });
  expect(container).toHaveAttribute('data-portrait-fit', 'auto');
  expect(container).toHaveClass('videojs-rotated-fullscreen');
  viewport(390, 844);
  expect(container).not.toHaveClass('videojs-rotated-fullscreen');
});

test('manual portrait fitting never rotates a landscape video or unknown dimensions', async () => {
  viewport(390, 844);
  const { player, container, pageButton } = await mountPlayer();
  fireEvent.click(pageButton);
  expect(container).not.toHaveClass('videojs-rotated-fullscreen');
  expect(screen.queryByRole('button', { name: 'Rotate video 90°' })).toBeNull();
  metadata(player, 720, 1280);
  fireEvent.click(screen.getByRole('button', { name: 'Rotate video 90°' }));
  expect(container).toHaveClass('videojs-rotated-fullscreen');
  metadata(player, 1920, 1080, 'resize');
  expect(container).not.toHaveClass('videojs-rotated-fullscreen');
  expect(container).toHaveAttribute('data-video-orientation', 'landscape');
  expect(screen.queryByRole('button', { name: 'Rotate video 90°' })).toBeNull();
});

test('switching source clears a manual portrait override before recognizing new metadata', async () => {
  viewport(390, 844);
  const { player, container, pageButton, rerender } = await mountPlayer();
  metadata(player, 720, 1280);
  fireEvent.click(pageButton);
  fireEvent.click(screen.getByRole('button', { name: 'Rotate video 90°' }));
  expect(container).toHaveAttribute('data-portrait-fit', 'rotated');
  rerender(
    <VideoJsPlayer
      url='/fixtures/new-portrait.mp4'
      type='video/mp4'
      autoPlay={false}
    />,
  );
  await waitFor(() =>
    expect(player.src).toHaveBeenLastCalledWith(
      expect.objectContaining({ src: '/fixtures/new-portrait.mp4' }),
    ),
  );
  expect(container).toHaveAttribute('data-portrait-fit', 'auto');
  expect(container).toHaveAttribute('data-video-orientation', 'unknown');
  expect(container).not.toHaveClass('videojs-rotated-fullscreen');
  expect(screen.queryByRole('button', { name: 'Rotate video 90°' })).toBeNull();
  metadata(player, 720, 1280);
  expect(container).not.toHaveClass('videojs-rotated-fullscreen');
  expect(container).toHaveClass('videojs-page-fullscreen');
});

test.each(['series', 'type'])(
  'same-URL %s reattachment resets manual portrait fitting to Auto',
  async (replacement) => {
    viewport(390, 844);
    const url = '/fixtures/portrait.mp4';
    const { player, container, pageButton, rerender } = await mountPlayer(url);
    metadata(player, 720, 1280);
    fireEvent.click(pageButton);
    fireEvent.click(screen.getByRole('button', { name: 'Rotate video 90°' }));
    expect(container).toHaveAttribute('data-portrait-fit', 'rotated');
    expect(container).toHaveClass('videojs-rotated-fullscreen');
    const attachments = player.src.mock.calls.length;
    rerender(
      <VideoJsPlayer
        url={url}
        type={replacement === 'type' ? 'video/webm' : 'video/mp4'}
        seriesId={replacement === 'series' ? 'replacement-series' : undefined}
        autoPlay={false}
      />,
    );
    await waitFor(() =>
      expect(player.src.mock.calls.length).toBeGreaterThan(attachments),
    );
    expect(container).toHaveAttribute('data-video-orientation', 'unknown');
    expect(container).toHaveAttribute('data-portrait-fit', 'auto');
    expect(container).not.toHaveClass('videojs-rotated-fullscreen');
    expect(container).toHaveClass('videojs-page-fullscreen');
    metadata(player, 720, 1280);
    expect(container).toHaveAttribute('data-portrait-fit', 'auto');
    expect(container).not.toHaveClass('videojs-rotated-fullscreen');
  },
);

test.each(['button', 'Escape'])(
  '%s exit resets manual portrait fitting before the next page-fullscreen entry',
  async (exit) => {
    viewport(390, 844);
    const { player, container, pageButton } = await mountPlayer();
    metadata(player, 720, 1280);
    fireEvent.click(pageButton);
    fireEvent.click(screen.getByRole('button', { name: 'Rotate video 90°' }));
    expect(container).toHaveClass('videojs-rotated-fullscreen');
    if (exit === 'button') fireEvent.click(pageButton);
    else fireEvent.keyDown(document, { key: 'Escape' });
    expect(container).not.toHaveClass('videojs-page-fullscreen');
    expect(container).toHaveAttribute('data-portrait-fit', 'auto');
    fireEvent.click(pageButton);
    expect(container).toHaveClass('videojs-page-fullscreen');
    expect(container).not.toHaveClass('videojs-rotated-fullscreen');
    expect(container).toHaveAttribute('data-portrait-fit', 'auto');
  },
);

test.each(['manual rotation', 'Auto viewport rotation'])(
  '%s preserves double-tap, swipe and progress seeking on the rotated logical axis',
  async (transition) => {
    viewport(390, 844);
    const { player, container, pageButton } = await mountPlayer();
    metadata(player, 720, 1280);
    fireEvent.click(pageButton);
    if (transition === 'manual rotation') {
      fireEvent.click(screen.getByRole('button', { name: 'Rotate video 90°' }));
    } else viewport(844, 390);
    expect(container).toHaveClass('videojs-rotated-fullscreen');
    setTime(player, 50);
    const layer = container.querySelector('.tap-layer');
    const rect = rectangle(layer, {
      width: transition === 'manual rotation' ? 390 : 844,
      height: transition === 'manual rotation' ? 844 : 390,
    });
    doubleTap(layer, rect.width * 0.5, rect.height * 0.9);
    expect(player.currentTime()).toBe(60);
    doubleTap(layer, rect.width * 0.5, rect.height * 0.1);
    expect(player.currentTime()).toBe(50);
    fireEvent.pointerDown(layer, {
      pointerId: 1,
      clientX: rect.width * 0.4,
      clientY: rect.height * 0.4,
    });
    fireEvent.pointerMove(layer, {
      pointerId: 1,
      clientX: rect.width * 0.4,
      clientY: rect.height * 0.525,
    });
    fireEvent.pointerUp(layer, { pointerId: 1 });
    expect(player.currentTime()).toBeCloseTo(70);
    const bar = container.querySelector('.progress-bar');
    rectangle(bar, { width: 24, height: rect.height });
    fireEvent.pointerDown(bar, {
      pointerId: 1,
      clientX: 12,
      clientY: rect.height * 0.7,
    });
    fireEvent.pointerUp(document, { pointerId: 1 });
    expect(player.currentTime()).toBeCloseTo(140);
  },
);

test.each(['manual upright', 'Auto viewport roundtrip'])(
  '%s restores the horizontal seeking axis without changing shortcut values',
  async (transition) => {
    viewport(390, 844);
    const { player, container, pageButton } = await mountPlayer();
    metadata(player, 720, 1280);
    fireEvent.click(pageButton);
    if (transition === 'manual upright') {
      const rotateButton = screen.getByRole('button', {
        name: 'Rotate video 90°',
      });
      fireEvent.click(rotateButton);
      fireEvent.click(rotateButton);
    } else {
      viewport(844, 390);
      viewport(390, 844);
    }
    expect(container).not.toHaveClass('videojs-rotated-fullscreen');
    setTime(player, 50);
    const layer = container.querySelector('.tap-layer');
    const rect = rectangle(layer, { width: 390, height: 844 });
    doubleTap(layer, rect.width * 0.9, rect.height * 0.5);
    expect(player.currentTime()).toBe(60);
    doubleTap(layer, rect.width * 0.1, rect.height * 0.5);
    expect(player.currentTime()).toBe(50);
    fireEvent.pointerDown(layer, {
      pointerId: 1,
      clientX: rect.width * 0.4,
      clientY: rect.height * 0.4,
    });
    fireEvent.pointerMove(layer, {
      pointerId: 1,
      clientX: rect.width * 0.525,
      clientY: rect.height * 0.4,
    });
    fireEvent.pointerUp(layer, { pointerId: 1 });
    expect(player.currentTime()).toBeCloseTo(70);
    const bar = container.querySelector('.progress-bar');
    rectangle(bar, { width: rect.width, height: 24 });
    fireEvent.pointerDown(bar, {
      pointerId: 1,
      clientX: rect.width * 0.7,
      clientY: 12,
    });
    fireEvent.pointerUp(document, { pointerId: 1 });
    expect(player.currentTime()).toBeCloseTo(140);
  },
);

test.each(['swipe', 'progress'])(
  'manual90 rotation cancels an active %s before the coordinate system changes',
  async (gesture) => {
    viewport(390, 844);
    const { player, container, pageButton } = await mountPlayer();
    metadata(player, 720, 1280);
    fireEvent.click(pageButton);
    setTime(player, 50);
    const layer = container.querySelector('.tap-layer');
    rectangle(layer, { width: 390, height: 844 });
    if (gesture === 'swipe') {
      fireEvent.pointerDown(layer, {
        pointerId: 1,
        clientX: 100,
        clientY: 300,
      });
      fireEvent.pointerMove(layer, {
        pointerId: 1,
        clientX: 180,
        clientY: 300,
      });
    } else {
      const bar = container.querySelector('.progress-bar');
      rectangle(bar, { width: 390, height: 24 });
      fireEvent.pointerDown(bar, { pointerId: 1, clientX: 78, clientY: 12 });
    }
    fireEvent.click(screen.getByRole('button', { name: 'Rotate video 90°' }));
    expect(container).toHaveClass('videojs-rotated-fullscreen');
    setTime(player, 80);
    player.currentTime.mockClear();
    await act(async () => {
      fireEvent.pointerMove(gesture === 'swipe' ? layer : document, {
        pointerId: 1,
        clientX: 180,
        clientY: 700,
      });
      fireEvent.pointerUp(gesture === 'swipe' ? layer : document, {
        pointerId: 1,
      });
      await new Promise((resolve) => setTimeout(resolve, 25));
    });
    expect(player.currentTime).not.toHaveBeenCalled();
    expect(player.currentTime()).toBe(80);
  },
);

test('portrait metadata makes Page Fullscreen rotate the actual player90CW', async () => {
  const { player, container, pageButton } = await mountPlayer();
  metadata(player, 720, 1280);
  fireEvent.click(pageButton);
  expect(container).toHaveClass(
    'videojs-page-fullscreen',
    'videojs-rotated-fullscreen',
  );
  expect(container).toHaveAttribute('data-video-orientation', 'portrait');
  expect(container).toHaveAttribute('data-page-fullscreen', 'true');
  expect(pageButton).toHaveAttribute('aria-label', 'Page Fullscreen');
  expect(pageButton).toHaveAttribute('aria-pressed', 'true');
  expect(document.body.style.overflow).toBe('hidden');
});

test('landscape metadata fills the page without a portrait rotation', async () => {
  const { player, container, pageButton } = await mountPlayer(
    '/fixtures/landscape.mp4',
  );
  metadata(player, 1920, 1080);
  fireEvent.click(pageButton);
  expect(container).not.toHaveClass('videojs-rotated-fullscreen');
  expect(container).toHaveClass('videojs-page-fullscreen');
  expect(container).toHaveAttribute('data-video-orientation', 'landscape');
  expect(pageButton).toHaveAttribute('aria-pressed', 'true');
});

test('entering before metadata stays unrotated until portrait dimensions arrive', async () => {
  const { player, container, pageButton } = await mountPlayer();
  fireEvent.click(pageButton);
  expect(container).not.toHaveClass('videojs-rotated-fullscreen');
  expect(container).toHaveClass('videojs-page-fullscreen');
  expect(container).toHaveAttribute('data-video-orientation', 'unknown');
  metadata(player, 720, 1280);
  expect(container).toHaveClass('videojs-rotated-fullscreen');
});

test('source switching clears stale portrait rotation then recognizes the landscape source', async () => {
  const { player, container, pageButton, rerender } = await mountPlayer();
  metadata(player, 720, 1280);
  fireEvent.click(pageButton);
  expect(container).toHaveClass('videojs-rotated-fullscreen');
  rerender(
    <VideoJsPlayer
      url='/fixtures/landscape.mp4'
      type='video/mp4'
      autoPlay={false}
    />,
  );
  await waitFor(() =>
    expect(player.src).toHaveBeenLastCalledWith(
      expect.objectContaining({
        src: '/fixtures/landscape.mp4',
      }),
    ),
  );
  expect(container).toHaveAttribute('data-video-orientation', 'unknown');
  expect(container).not.toHaveClass('videojs-rotated-fullscreen');
  expect(container).toHaveClass('videojs-page-fullscreen');
  metadata(player, 1920, 1080);
  expect(container).toHaveAttribute('data-video-orientation', 'landscape');
  expect(container).not.toHaveClass('videojs-rotated-fullscreen');
});

test('native video resize recomputes orientation without re-entering page fullscreen', async () => {
  const { player, container, pageButton } = await mountPlayer();
  metadata(player, 720, 1280);
  fireEvent.click(pageButton);
  expect(container).toHaveClass('videojs-rotated-fullscreen');
  metadata(player, 1920, 1080, 'resize');
  expect(container).not.toHaveClass('videojs-rotated-fullscreen');
  expect(container).toHaveClass('videojs-page-fullscreen');
  expect(container).toHaveAttribute('data-video-orientation', 'landscape');
});

test('button exit and Escape restore the prior body overflow and page state', async () => {
  const { player, container, pageButton } = await mountPlayer();
  metadata(player, 720, 1280);
  fireEvent.click(pageButton);
  expect(document.body.style.overflow).toBe('hidden');
  fireEvent.click(pageButton);
  expect(container).not.toHaveClass('videojs-page-fullscreen');
  expect(container).not.toHaveClass('videojs-rotated-fullscreen');
  expect(pageButton).toHaveAttribute('aria-pressed', 'false');
  expect(document.body.style.overflow).toBe('scroll');
  fireEvent.click(pageButton);
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(container).not.toHaveClass('videojs-page-fullscreen');
  expect(container).not.toHaveClass('videojs-rotated-fullscreen');
  expect(container).toHaveAttribute('data-page-fullscreen', 'false');
  expect(document.body.style.overflow).toBe('scroll');
});

test('unmounting a page-fullscreen player releases its body scroll lock', async () => {
  const { player, pageButton, unmount } = await mountPlayer();
  metadata(player, 720, 1280);
  fireEvent.click(pageButton);
  expect(document.body.style.overflow).toBe('hidden');
  unmount();
  expect(document.body.style.overflow).toBe('scroll');
});

test.each(['portrait', 'landscape'])(
  '%s page fullscreen preserves visual-side double-tap +/-10seconds',
  async (orientation) => {
    const portrait = orientation === 'portrait';
    const { player, container, pageButton } = await mountPlayer();
    metadata(player, portrait ? 720 : 1920, portrait ? 1280 : 1080);
    fireEvent.click(pageButton);
    setTime(player, 50);
    const layer = container.querySelector('.tap-layer');
    const rect = rectangle(layer, {
      left: 40,
      top: 80,
      width: portrait ? 360 : 640,
      height: portrait ? 640 : 360,
    });
    const middleX = rect.left + rect.width / 2;
    const middleY = rect.top + rect.height / 2;
    doubleTap(
      layer,
      portrait ? middleX : rect.left + rect.width * 0.9,
      portrait ? rect.top + rect.height * 0.9 : middleY,
    );
    expect(player.currentTime()).toBe(60);
    doubleTap(
      layer,
      portrait ? middleX : rect.left + rect.width * 0.1,
      portrait ? rect.top + rect.height * 0.1 : middleY,
    );
    expect(player.currentTime()).toBe(50);
    expect(player.paused()).toBe(true);
  },
);

async function changeActiveLayout(harness, kind) {
  if (kind === 'source') {
    harness.rerender(
      <VideoJsPlayer
        url='/fixtures/new-landscape.mp4'
        type='video/mp4'
        autoPlay={false}
      />,
    );
    await waitFor(() =>
      expect(harness.player.src).toHaveBeenLastCalledWith(
        expect.objectContaining({
          src: '/fixtures/new-landscape.mp4',
        }),
      ),
    );
    metadata(harness.player, 1920, 1080);
  } else if (kind === 'orientation') {
    metadata(harness.player, 1920, 1080, 'resize');
  } else {
    fireEvent(window, new Event('resize'));
  }
}

test.each([
  ['swipe', 'source'],
  ['swipe', 'orientation'],
  ['swipe', 'viewport'],
  ['progress', 'source'],
  ['progress', 'orientation'],
  ['progress', 'viewport'],
])(
  'active %s is canceled on %s change without applying old coordinates',
  async (gesture, transition) => {
    const harness = await mountPlayer();
    const { player, container, pageButton } = harness;
    metadata(player, 720, 1280);
    fireEvent.click(pageButton);
    setTime(player, 50);
    await act(async () => {
      await player.play();
      player.trigger('playing');
    });
    const layer = container.querySelector('.tap-layer');
    rectangle(layer, { left: 40, top: 80, width: 360, height: 640 });
    if (gesture === 'swipe') {
      fireEvent.pointerDown(layer, {
        pointerId: 1,
        clientX: 160,
        clientY: 300,
      });
      fireEvent.pointerMove(layer, {
        pointerId: 1,
        clientX: 160,
        clientY: 380,
      });
    } else {
      const bar = container.querySelector('.progress-bar');
      rectangle(bar, { left: 40, top: 80, width: 24, height: 640 });
      fireEvent.pointerDown(bar, { pointerId: 1, clientX: 52, clientY: 208 });
    }
    expect(player.paused()).toBe(true);
    await changeActiveLayout(harness, transition);
    expect(container).toHaveClass('videojs-page-fullscreen');
    expect(player.paused()).toBe(transition === 'source');
    setTime(player, 80);
    player.currentTime.mockClear();
    await act(async () => {
      fireEvent.pointerMove(gesture === 'swipe' ? layer : document, {
        pointerId: 1,
        clientX: 380,
        clientY: 650,
      });
      fireEvent.pointerUp(gesture === 'swipe' ? layer : document, {
        pointerId: 1,
      });
      // An uncanceled preview frame must not overwrite the new source/layout's
      // current time after its pointer listeners have been detached.
      await new Promise((resolve) => setTimeout(resolve, 25));
    });
    expect(player.currentTime).not.toHaveBeenCalled();
    expect(player.currentTime()).toBe(80);
  },
);

test.each(['source', 'viewport'])(
  'a pending double tap cannot cross a %s change',
  async (transition) => {
    const harness = await mountPlayer('/fixtures/landscape.mp4');
    const { player, container, pageButton } = harness;
    metadata(player, 1920, 1080);
    fireEvent.click(pageButton);
    setTime(player, 50);
    const layer = container.querySelector('.tap-layer');
    const rect = rectangle(layer, {
      left: 40,
      top: 80,
      width: 640,
      height: 360,
    });
    const point = {
      clientX: rect.left + rect.width * 0.9,
      clientY: rect.top + rect.height * 0.5,
    };
    mockClock += 500;
    fireEvent.click(layer, point);
    await changeActiveLayout(harness, transition);
    setTime(player, 80);
    mockClock += 100;
    fireEvent.click(layer, point);
    expect(player.currentTime()).toBe(80);
    mockClock += 100;
    fireEvent.click(layer, point);
    expect(player.currentTime()).toBe(90);
  },
);

test('Page Fullscreen restores both exact overflow values and CSS priorities', async () => {
  document.body.style.setProperty('overflow', 'clip', 'important');
  document.documentElement.style.setProperty('overflow', 'auto');
  document.body.style.setProperty('--player-test-preserve', 'yes');
  const { player, pageButton, unmount } = await mountPlayer();
  metadata(player, 720, 1280);
  fireEvent.click(pageButton);
  for (const element of [document.body, document.documentElement]) {
    expect(element.style.getPropertyValue('overflow')).toBe('hidden');
    expect(element.style.getPropertyPriority('overflow')).toBe('important');
  }
  fireEvent.click(pageButton);
  expect(document.body.style.getPropertyValue('overflow')).toBe('clip');
  expect(document.body.style.getPropertyPriority('overflow')).toBe('important');
  expect(document.documentElement.style.getPropertyValue('overflow')).toBe(
    'auto',
  );
  expect(document.documentElement.style.getPropertyPriority('overflow')).toBe(
    '',
  );
  expect(document.body.style.getPropertyValue('--player-test-preserve')).toBe(
    'yes',
  );
  fireEvent.click(pageButton);
  unmount();
  expect(document.body.style.getPropertyValue('overflow')).toBe('clip');
  expect(document.body.style.getPropertyPriority('overflow')).toBe('important');
  expect(document.documentElement.style.getPropertyValue('overflow')).toBe(
    'auto',
  );
  expect(document.documentElement.style.getPropertyPriority('overflow')).toBe(
    '',
  );
});

function enableNativeFullscreen(container) {
  Object.defineProperties(document, {
    fullscreenEnabled: { configurable: true, value: true },
    fullscreenElement: { configurable: true, writable: true, value: null },
    exitFullscreen: {
      configurable: true,
      value: jest.fn(async () => {
        document.fullscreenElement = null;
        fireEvent(document, new Event('fullscreenchange'));
      }),
    },
  });
  container.requestFullscreen = jest.fn(async () => {
    document.fullscreenElement = container;
    fireEvent(document, new Event('fullscreenchange'));
  });
}

test('mixed overflow longhands and their priorities survive Escape and unmount', async () => {
  const elements = [document.body, document.documentElement];
  const properties = ['overflow', 'overflow-x', 'overflow-y'];
  for (const element of elements) {
    for (const property of properties) element.style.removeProperty(property);
  }
  // A y-only declaration cannot be faithfully saved as an overflow shorthand.
  document.body.style.setProperty('overflow-y', 'scroll', 'important');
  document.documentElement.style.setProperty('overflow-x', 'clip', 'important');
  document.documentElement.style.setProperty('overflow-y', 'auto');
  const previous = elements.map((element) =>
    properties.map((property) => ({
      property,
      value: element.style.getPropertyValue(property),
      priority: element.style.getPropertyPriority(property),
    })),
  );
  const assertRestored = () => {
    elements.forEach((element, index) => {
      for (const { property, value, priority } of previous[index]) {
        expect(element.style.getPropertyValue(property)).toBe(value);
        expect(element.style.getPropertyPriority(property)).toBe(priority);
      }
    });
  };
  const { player, pageButton, unmount } = await mountPlayer();
  metadata(player, 720, 1280);
  fireEvent.click(pageButton);
  fireEvent.keyDown(document, { key: 'Escape' });
  assertRestored();
  fireEvent.click(pageButton);
  unmount();
  assertRestored();
});

test('the native fullscreen button clears page rotation before entering native mode', async () => {
  localStorage.removeItem('mobile');
  const { player, container, pageButton } = await mountPlayer();
  enableNativeFullscreen(container);
  metadata(player, 720, 1280);
  fireEvent.click(pageButton);
  fireEvent.click(screen.getByRole('button', { name: 'Rotate video 90°' }));
  expect(container).toHaveClass('videojs-rotated-fullscreen');
  const nativeButton =
    pageButton.parentElement.querySelector('button:last-child');
  expect(nativeButton).not.toBe(pageButton);
  await act(async () => {
    fireEvent.click(nativeButton);
  });
  expect(container.requestFullscreen).toHaveBeenCalledTimes(1);
  expect(document.fullscreenElement).toBe(container);
  expect(container).not.toHaveClass('videojs-page-fullscreen');
  expect(container).not.toHaveClass('videojs-rotated-fullscreen');
  expect(document.body.style.overflow).toBe('scroll');
});

test('entering page mode exits native fullscreen first rather than compounding transforms', async () => {
  const { player, container, pageButton } = await mountPlayer();
  enableNativeFullscreen(container);
  metadata(player, 720, 1280);
  act(() => {
    document.fullscreenElement = container;
    fireEvent(document, new Event('fullscreenchange'));
  });
  await act(async () => {
    fireEvent.click(pageButton);
  });
  expect(document.exitFullscreen).toHaveBeenCalledTimes(1);
  expect(document.fullscreenElement).toBeNull();
  expect(container).toHaveClass(
    'videojs-page-fullscreen',
    'videojs-rotated-fullscreen',
  );
  expect(container.requestFullscreen).not.toHaveBeenCalled();
});

test('a rejected native fullscreen exit never enables page rotation on top of native mode', async () => {
  const { player, container, pageButton } = await mountPlayer();
  enableNativeFullscreen(container);
  metadata(player, 720, 1280);
  act(() => {
    document.fullscreenElement = container;
    fireEvent(document, new Event('fullscreenchange'));
  });
  document.exitFullscreen.mockRejectedValueOnce(
    new Error('fixture native exit rejected'),
  );
  await act(async () => {
    fireEvent.click(pageButton);
  });
  expect(document.exitFullscreen).toHaveBeenCalledTimes(1);
  expect(document.fullscreenElement).toBe(container);
  expect(container).not.toHaveClass('videojs-page-fullscreen');
  expect(container).not.toHaveClass('videojs-rotated-fullscreen');
  expect(document.body.style.overflow).toBe('scroll');
});

test('native video fullscreen events release page rotation and scroll lock', async () => {
  const { player, container, pageButton } = await mountPlayer();
  metadata(player, 720, 1280);
  fireEvent.click(pageButton);
  fireEvent(player.video, new Event('webkitbeginfullscreen'));
  expect(container).not.toHaveClass('videojs-page-fullscreen');
  expect(container).not.toHaveClass('videojs-rotated-fullscreen');
  expect(document.body.style.overflow).toBe('scroll');
});

test.each(['swipe', 'progress'])(
  'same-URL media reattachment cancels an active %s even when orientation stays landscape',
  async (gesture) => {
    const url = '/fixtures/landscape.mp4';
    const { player, container, pageButton, rerender } = await mountPlayer(url);
    metadata(player, 1920, 1080);
    fireEvent.click(pageButton);
    setTime(player, 50);
    const layer = container.querySelector('.tap-layer');
    rectangle(layer, { left: 40, top: 80, width: 640, height: 360 });
    if (gesture === 'swipe') {
      fireEvent.pointerDown(layer, {
        pointerId: 1,
        clientX: 180,
        clientY: 180,
      });
      fireEvent.pointerMove(layer, {
        pointerId: 1,
        clientX: 260,
        clientY: 180,
      });
    } else {
      const bar = container.querySelector('.progress-bar');
      rectangle(bar, { left: 40, top: 80, width: 640, height: 24 });
      fireEvent.pointerDown(bar, { pointerId: 1, clientX: 168, clientY: 92 });
    }
    const attachments = player.src.mock.calls.length;
    rerender(
      <VideoJsPlayer
        url={url}
        type='video/mp4'
        seriesId='replacement-series'
        autoPlay={false}
      />,
    );
    await waitFor(() =>
      expect(player.src.mock.calls.length).toBeGreaterThan(attachments),
    );
    metadata(player, 1920, 1080);
    setTime(player, 80);
    player.currentTime.mockClear();
    await act(async () => {
      fireEvent.pointerMove(gesture === 'swipe' ? layer : document, {
        pointerId: 1,
        clientX: 520,
        clientY: 180,
      });
      fireEvent.pointerUp(gesture === 'swipe' ? layer : document, {
        pointerId: 1,
      });
      await new Promise((resolve) => setTimeout(resolve, 25));
    });
    expect(player.currentTime).not.toHaveBeenCalled();
    expect(player.currentTime()).toBe(80);
  },
);

test('same-URL media reattachment clears a pending double tap from the previous series', async () => {
  const url = '/fixtures/landscape.mp4';
  const { player, container, pageButton, rerender } = await mountPlayer(url);
  metadata(player, 1920, 1080);
  fireEvent.click(pageButton);
  setTime(player, 50);
  const layer = container.querySelector('.tap-layer');
  const rect = rectangle(layer, { left: 40, top: 80, width: 640, height: 360 });
  const point = {
    clientX: rect.left + rect.width * 0.9,
    clientY: rect.top + rect.height * 0.5,
  };
  mockClock += 500;
  fireEvent.click(layer, point);
  const attachments = player.src.mock.calls.length;
  rerender(
    <VideoJsPlayer
      url={url}
      type='video/mp4'
      seriesId='replacement-series'
      autoPlay={false}
    />,
  );
  await waitFor(() =>
    expect(player.src.mock.calls.length).toBeGreaterThan(attachments),
  );
  metadata(player, 1920, 1080);
  setTime(player, 80);
  mockClock += 100;
  fireEvent.click(layer, point);
  expect(player.currentTime()).toBe(80);
});

test.each(['portrait', 'landscape'])(
  '%s page fullscreen progress drag keeps the same fraction',
  async (orientation) => {
    const portrait = orientation === 'portrait';
    const { player, container, pageButton } = await mountPlayer();
    metadata(player, portrait ? 720 : 1920, portrait ? 1280 : 1080);
    fireEvent.click(pageButton);
    const bar = container.querySelector('.progress-bar');
    const rect = rectangle(bar, {
      left: 40,
      top: 80,
      width: portrait ? 24 : 640,
      height: portrait ? 640 : 24,
    });
    fireEvent.pointerDown(bar, {
      clientX: rect.left + rect.width * (portrait ? 0.5 : 0.7),
      clientY: rect.top + rect.height * (portrait ? 0.7 : 0.5),
    });
    fireEvent.pointerUp(document);
    expect(player.currentTime()).toBeCloseTo(140);
  },
);

test.each(['portrait', 'landscape'])(
  '%s page fullscreen swipe keeps the same logical seeking distance',
  async (orientation) => {
    const portrait = orientation === 'portrait';
    const { player, container, pageButton } = await mountPlayer();
    metadata(player, portrait ? 720 : 1920, portrait ? 1280 : 1080);
    fireEvent.click(pageButton);
    setTime(player, 50);
    await act(async () => {
      await player.play();
      player.trigger('playing');
    });
    const layer = container.querySelector('.tap-layer');
    const logicalWidth = 640;
    const logicalHeight = 360;
    Object.defineProperties(layer, {
      clientWidth: { configurable: true, value: logicalWidth },
      clientHeight: { configurable: true, value: logicalHeight },
    });
    const rect = rectangle(layer, {
      left: 40,
      top: 80,
      width: portrait ? logicalHeight : logicalWidth,
      height: portrait ? logicalWidth : logicalHeight,
    });
    const x = rect.left + rect.width * 0.4;
    const y = rect.top + rect.height * 0.4;
    const delta = logicalWidth * 0.125;
    fireEvent.pointerDown(layer, {
      pointerId: 1,
      isPrimary: true,
      clientX: x,
      clientY: y,
    });
    fireEvent.pointerMove(layer, {
      pointerId: 1,
      isPrimary: true,
      clientX: x + (portrait ? 0 : delta),
      clientY: y + (portrait ? delta : 0),
    });
    fireEvent.pointerUp(layer, { pointerId: 1, isPrimary: true });
    // Both layouts move one eighth of the logical player width, at the existing
    // 0.8 seeking sensitivity:200seconds*0.125*0.8=20seconds.
    expect(player.currentTime()).toBeCloseTo(70);
    expect(player.pause).toHaveBeenCalled();
    expect(player.paused()).toBe(false);
  },
);


test('desktop Auto never rotates; explicit manual90 remains available', async () => {
  localStorage.removeItem('mobile');
  viewport(1280, 720);
  const { player, container, pageButton } = await mountPlayer();
  metadata(player, 1080, 1920);
  fireEvent.click(pageButton);
  expect(container).not.toHaveClass('videojs-rotated-fullscreen');
  fireEvent.click(screen.getByRole('button', { name: 'Player settings' }));
  expect(screen.queryByRole('combobox', { name: 'Portrait orientation' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Rotate video 90°' }));
  expect(container).toHaveClass('videojs-rotated-fullscreen');
});

test('mobile portrait fullscreen action uses the fitted custom player, not native landscape lock', async () => {
  viewport(390, 844);
  const { player, container } = await mountPlayer();
  enableNativeFullscreen(container);
  metadata(player, 1080, 1920);
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Fullscreen' })));
  expect(container).toHaveClass('videojs-page-fullscreen');
  expect(container).not.toHaveClass('videojs-rotated-fullscreen');
  expect(container.requestFullscreen).not.toHaveBeenCalled();
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Fullscreen' })));
  expect(container).not.toHaveClass('videojs-page-fullscreen');
});

test('Auto stops on mobile to desktop layout transition but manual90 is retained', async () => {
  localStorage.removeItem('mobile');
  viewport(700, 390);
  const { player, container, pageButton } = await mountPlayer();
  metadata(player, 1080, 1920);
  fireEvent.click(pageButton);
  expect(container).toHaveClass('videojs-rotated-fullscreen');
  viewport(768, 390);
  expect(container).not.toHaveClass('videojs-rotated-fullscreen');
  fireEvent.click(screen.getByRole('button', { name: 'Rotate video 90°' }));
  viewport(1280, 720);
  expect(container).toHaveClass('videojs-rotated-fullscreen');
});

test('decoded dimensions report raw source URL, reset on source/reload and ignore old tech events', async () => {
  const dimensions = jest.fn();
  const result = render(<VideoJsPlayer url='/fixtures/portrait.mp4' type='video/mp4' autoPlay={false} onVideoDimensionsChange={dimensions} />);
  await waitFor(() => expect(mockPlayers).toHaveLength(1));
  const player = mockPlayers[0];
  await waitFor(() => expect(player.src).toHaveBeenCalled());
  metadata(player, 1080, 1920);
  expect(dimensions).toHaveBeenLastCalledWith(1080, 1920, '/fixtures/portrait.mp4');
  result.rerender(<VideoJsPlayer url='/fixtures/portrait.mp4' reloadTrigger={1} type='video/mp4' autoPlay={false} onVideoDimensionsChange={dimensions} />);
  await waitFor(() => expect(dimensions).toHaveBeenLastCalledWith(0, 0, '/fixtures/portrait.mp4'));
  metadata(player, 720, 1280);
  expect(dimensions).toHaveBeenLastCalledWith(720, 1280, '/fixtures/portrait.mp4');
  result.rerender(<VideoJsPlayer url='/fixtures/landscape.mp4' type='video/mp4' autoPlay={false} onVideoDimensionsChange={dimensions} />);
  await waitFor(() => expect(dimensions).toHaveBeenLastCalledWith(0, 0, '/fixtures/landscape.mp4'));
  metadata(player, 1920, 1080);
  expect(dimensions).toHaveBeenLastCalledWith(1920, 1080, '/fixtures/landscape.mp4');
  result.unmount();
  dimensions.mockClear();
  fireEvent(player.video, new Event('resize'));
  expect(dimensions).not.toHaveBeenCalled();
});


test('iOS regression: landscape fullscreen rotates the complete custom UI on an upright phone', async () => {
  viewport(390, 844);
  const { player, container } = await mountPlayer('/fixtures/landscape.mp4');
  enableNativeFullscreen(container);
  metadata(player, 1920, 1080);
  expect(container).toHaveAttribute('data-video-orientation', 'landscape');
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Fullscreen', exact: true })));
  expect(container).toHaveClass('videojs-page-fullscreen', 'videojs-rotated-fullscreen');
  expect(container).toHaveAttribute('data-fullscreen-rotation', '90');
  expect(player.video.closest('.player-container')).toBe(container);
  expect(container.requestFullscreen).not.toHaveBeenCalled();
});

test('iOS regression: fullscreen escapes clipping ancestors without recreating video or losing progress', async () => {
  viewport(390, 844);
  const { player, container, pageButton } = await mountPlayer();
  const originalVideo = player.video;
  const originalMount = container.parentElement.parentElement;
  metadata(player, 1080, 1920);
  setTime(player, 50);
  fireEvent.click(pageButton);
  expect(container.parentElement.parentElement).toBe(document.body);
  expect(container.parentElement).toHaveAttribute('data-player-portal-host', 'true');
  expect(player.video).toBe(originalVideo);
  expect(player.currentTime()).toBe(50);
  expect(mockPlayers).toHaveLength(1);
  expect(player.dispose).not.toHaveBeenCalled();
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(container.parentElement.parentElement).toBe(originalMount);
  expect(player.video).toBe(originalVideo);
  expect(player.currentTime()).toBe(50);
});

test('iOS regression: visible viewport bounds include Safari toolbar offsets and resize', async () => {
  viewport(390, 844);
  const visible = new EventTarget();
  Object.assign(visible, { width: 375, height: 620, offsetLeft: 9, offsetTop: 17 });
  Object.defineProperty(window, 'visualViewport', { configurable: true, value: visible });
  const { player, container, pageButton } = await mountPlayer();
  metadata(player, 1080, 1920);
  fireEvent.click(pageButton);
  for (const [key, value] of Object.entries({ width: '375px', height: '620px', left: '9px', top: '17px' })) expect(container.style.getPropertyValue(`--player-fullscreen-${key}`)).toBe(value);
  act(() => { Object.assign(visible, { height: 700, offsetTop: 10 }); visible.dispatchEvent(new Event('resize')); });
  for (const [key, value] of Object.entries({ width: '375px', height: '700px', left: '9px', top: '10px' })) expect(container.style.getPropertyValue(`--player-fullscreen-${key}`)).toBe(value);
});

test('iOS regression: old same-node portrait metadata cannot classify a new landscape source', async () => {
  viewport(390, 844);
  const { player, container, rerender } = await mountPlayer();
  metadata(player, 1080, 1920);
  expect(container).toHaveAttribute('data-video-orientation', 'portrait');
  rerender(<VideoJsPlayer url='/fixtures/landscape.mp4' type='video/mp4' autoPlay={false} />);
  await waitFor(() => expect(player.currentSource().src).toBe('/fixtures/landscape.mp4'));
  player.setActualSource('/fixtures/portrait.mp4', '/fixtures/portrait.mp4');
  metadata(player, 1080, 1920);
  expect(container).toHaveAttribute('data-video-orientation', 'unknown');
  player.setActualSource('/fixtures/landscape.mp4', '/fixtures/landscape.mp4');
  metadata(player, 1920, 1080);
  expect(container).toHaveAttribute('data-video-orientation', 'landscape');
});


test('iOS regression: portrait button enters fullscreen and turns video with its controls in one action', async () => {
  viewport(390, 844);
  const { player, container } = await mountPlayer();
  metadata(player, 1080, 1920);
  fireEvent.click(screen.getByRole('button', { name: 'Rotate video 90°' }));
  await waitFor(() => expect(container).toHaveClass('videojs-page-fullscreen', 'videojs-rotated-fullscreen'));
  expect(container).toHaveAttribute('data-portrait-fit', 'rotated');
  fireEvent.click(screen.getByRole('button', { name: 'Rotate video 90°' }));
  expect(container).toHaveClass('videojs-page-fullscreen');
  expect(container).not.toHaveClass('videojs-rotated-fullscreen');
});


test('iOS regression: older WebKit reparent pause resumes the same playing video', async () => {
  viewport(390, 844);
  const { player, container, pageButton } = await mountPlayer();
  metadata(player, 1080, 1920);
  setTime(player, 50);
  player.play();
  const append = document.body.appendChild.bind(document.body);
  jest.spyOn(document.body, 'appendChild').mockImplementation((node) => {
    const result = append(node);
    if (node.hasAttribute?.('data-player-portal-host')) player.pause();
    return result;
  });
  fireEvent.click(pageButton);
  expect(container.parentElement.parentElement).toBe(document.body);
  expect(player.video.play).toHaveBeenCalled();
  expect(player.paused()).toBe(false);
  expect(player.currentTime()).toBe(50);
  expect(player.dispose).not.toHaveBeenCalled();
});

test('iOS regression: short drama keeps only the new portrait control, ordinary movies retain their legacy control', async () => {
  viewport(390, 844);
  const result = render(<VideoJsPlayer url='/fixtures/portrait.mp4' type='video/mp4' autoPlay={false} shortDrama={true} />);
  await waitFor(() => expect(mockPlayers).toHaveLength(1));
  const player = mockPlayers[0];
  await waitFor(() => expect(player.src).toHaveBeenCalled());
  metadata(player, 1080, 1920);
  expect(screen.queryByRole('button', { name: 'Rotate video 90°' })).toBeNull();
  const portrait = screen.getAllByRole('button', { name: 'Portrait video', exact: true });
  expect(portrait).toHaveLength(1);
  fireEvent.click(portrait[0]);
  await waitFor(() => expect(document.querySelector('.player-container')).toHaveClass('videojs-page-fullscreen', 'videojs-rotated-fullscreen'));
  result.rerender(<VideoJsPlayer url='/fixtures/portrait.mp4' type='video/mp4' autoPlay={false} shortDrama={false} />);
  expect(screen.queryByRole('button', { name: 'Portrait video', exact: true })).toBeNull();
  expect(screen.getAllByRole('button', { name: 'Rotate video 90°' })).toHaveLength(1);
  expect(mockPlayers).toHaveLength(1);
});


test('iOS regression: inline portrait frame height respects the space above mobile navigation', () => {
  const style = getMobilePortraitFrameStyle(1080, 1920, true, 411);
  expect(style.height).toBe('min(70dvh, calc(100cqw * 1.7777777777777777), 411px)');
  expect(getMobilePortraitFrameStyle(1920, 1080, true, 411)).toBeUndefined();
  expect(getMobilePortraitFrameStyle(1080, 1920, false, 411)).toBeUndefined();
});

test('iOS regression: autoplay prompt cannot intercept the new portrait control first tap', async () => {
  viewport(390, 844);
  const result = render(<VideoJsPlayer url='/fixtures/portrait.mp4' type='video/mp4' autoPlay={true} shortDrama={true} />);
  await waitFor(() => expect(mockPlayers).toHaveLength(1));
  const player = mockPlayers[0];
  await waitFor(() => expect(player.src).toHaveBeenCalled());
  const successfulPlay = player.play.getMockImplementation();
  act(() => { player.pause(); });
  player.play.mockRejectedValue(new DOMException('gesture required', 'NotAllowedError'));
  metadata(player, 1080, 1920);
  const start = await screen.findByRole('button', { name: 'Start playback', exact: true }, { timeout: 2500 });
  expect(start).toHaveAttribute('data-autoplay-prompt', 'center-only');
  expect(start).not.toHaveClass('absolute', 'inset-0');
  const calls = player.play.mock.calls.length;
  player.play.mockImplementation(successfulPlay);
  fireEvent.click(screen.getByRole('button', { name: 'Portrait video', exact: true }));
  await waitFor(() => expect(result.container.ownerDocument.querySelector('.player-container')).toHaveClass('videojs-page-fullscreen', 'videojs-rotated-fullscreen'));
  await waitFor(() => expect(player.play.mock.calls.length).toBeGreaterThan(calls));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Start playback', exact: true })).toBeNull());
  expect(player.paused()).toBe(false);
});

test('short-drama fit controls preserve an intentional manual pause', async () => {
  viewport(390, 844);
  const result = render(<VideoJsPlayer url='/fixtures/portrait.mp4' type='video/mp4' autoPlay={false} shortDrama={true} />);
  await waitFor(() => expect(mockPlayers).toHaveLength(1));
  const player = mockPlayers[0];
  await waitFor(() => expect(player.src).toHaveBeenCalled());
  metadata(player, 1080, 1920);
  act(() => { player.pause(); });
  const calls = player.play.mock.calls.length;
  fireEvent.click(screen.getByRole('button', { name: 'Portrait video', exact: true }));
  await waitFor(() => expect(result.container.ownerDocument.querySelector('.player-container')).toHaveClass('videojs-page-fullscreen', 'videojs-rotated-fullscreen'));
  fireEvent.click(screen.getByRole('button', { name: 'Portrait video', exact: true }));
  expect(player.play.mock.calls.length).toBe(calls);
  expect(player.paused()).toBe(true);
});


test('iOS regression: bottom Play clears blocked autoplay through a trusted gesture', async () => {
  viewport(390, 844);
  render(<VideoJsPlayer url='/fixtures/portrait.mp4' type='video/mp4' autoPlay={true} shortDrama={true} />);
  await waitFor(() => expect(mockPlayers).toHaveLength(1));
  const player = mockPlayers[0];
  await waitFor(() => expect(player.src).toHaveBeenCalled());
  const successfulPlay = player.play.getMockImplementation();
  act(() => { player.pause(); });
  player.play.mockRejectedValue(new DOMException('gesture required', 'NotAllowedError'));
  metadata(player, 1080, 1920);
  await screen.findByRole('button', { name: 'Start playback', exact: true }, { timeout: 2500 });
  player.play.mockImplementation(successfulPlay);
  fireEvent.click(screen.getByRole('button', { name: 'Play', exact: true }));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Start playback', exact: true })).toBeNull());
  expect(player.paused()).toBe(false);
  expect(screen.getByRole('button', { name: 'Portrait video', exact: true })).toHaveAttribute('aria-pressed', 'false');
});

async function withMobileControlTimers(run) {
  // Keep this suite's explicit Date.now tap clock, while making UI deadlines
  // deterministic. No production hook or source state is replaced.
  jest.useFakeTimers({ doNotFake: ['Date'] });
  try {
    await run();
  } finally {
    cleanup();
    jest.useRealTimers();
  }
}

async function elapseMobileControlTime(milliseconds) {
  await act(async () => {
    jest.advanceTimersByTime(milliseconds);
  });
}

async function playWithMediaEvent(player) {
  await act(async () => {
    await player.play();
    player.trigger('playing');
  });
}

function pressControl(button) {
  fireEvent.pointerDown(button, {
    pointerId: 1,
    pointerType: 'touch',
    isPrimary: true,
  });
  fireEvent.pointerUp(button, { pointerId: 1, pointerType: 'touch' });
  fireEvent.click(button);
}

test('mobile control regression: opening Settings prevents a previous auto-hide deadline from hiding the popup', async () => {
  await withMobileControlTimers(async () => {
    viewport(390, 844);
    const { player, container } = await mountPlayer();
    metadata(player, 1080, 1920);
    await playWithMediaEvent(player);
    const settings = screen.getByRole('button', { name: 'Player settings' });
    pressControl(settings);
    expect(settings).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Speed')).toBeDefined();
    await elapseMobileControlTime(3100);
    expect(container.querySelector('.player-controls')).toHaveClass('visible');
    expect(settings).toHaveAttribute('aria-expanded', 'true');
  });
});

test('mobile control regression: intentional Pause keeps controls visible past the old playing auto-hide deadline', async () => {
  await withMobileControlTimers(async () => {
    viewport(390, 844);
    const { player, container } = await mountPlayer();
    metadata(player, 1080, 1920);
    setTime(player, 50);
    await playWithMediaEvent(player);
    pressControl(screen.getByRole('button', { name: 'Pause', exact: true }));
    act(() => player.trigger('pause'));
    expect(player.paused()).toBe(true);
    const playCalls = player.play.mock.calls.length;
    await elapseMobileControlTime(3100);
    expect(container.querySelector('.player-controls')).toHaveClass('visible');
    expect(player.paused()).toBe(true);
    expect(player.play).toHaveBeenCalledTimes(playCalls);
    expect(player.currentTime()).toBe(50);
  });
});

test('mobile control regression: first Play arms auto-hide from the new playing state', async () => {
  await withMobileControlTimers(async () => {
    viewport(390, 844);
    const { player, container } = await mountPlayer();
    metadata(player, 1080, 1920);
    pressControl(screen.getByRole('button', { name: 'Play', exact: true }));
    act(() => player.trigger('playing'));
    expect(player.paused()).toBe(false);
    expect(container.querySelector('.player-controls')).toHaveClass('visible');
    await elapseMobileControlTime(3100);
    expect(container.querySelector('.player-controls')).not.toHaveClass('visible');
  });
});

async function scheduleOneRejectedAutoplay() {
  viewport(390, 844);
  const result = render(
    <VideoJsPlayer url='/fixtures/portrait.mp4' type='video/mp4' autoPlay={true} />,
  );
  await waitFor(() => expect(mockPlayers).toHaveLength(1));
  const player = mockPlayers[0];
  await waitFor(() => expect(player.src).toHaveBeenCalled());
  const successfulPlay = player.play.getMockImplementation();
  act(() => {
    player.pause();
    player.trigger('pause');
  });
  player.play.mockRejectedValueOnce(
    new DOMException('gesture required', 'NotAllowedError'),
  );
  metadata(player, 1080, 1920);
  // Flush the rejected play's promise catch so its real retry is scheduled,
  // but do not advance its one-second deadline yet.
  await act(async () => {});
  player.play.mockImplementation(successfulPlay);
  return { ...result, player };
}

test('mobile control regression: an old autoplay retry cannot start a newer paused source', async () => {
  await withMobileControlTimers(async () => {
    const { player, rerender } = await scheduleOneRejectedAutoplay();
    const callsBeforeSourceChange = player.play.mock.calls.length;
    rerender(
      <VideoJsPlayer
        url='/fixtures/new-landscape.mp4'
        type='video/mp4'
        autoPlay={false}
      />,
    );
    await waitFor(() => expect(player.src).toHaveBeenLastCalledWith(
      expect.objectContaining({ src: '/fixtures/new-landscape.mp4' }),
    ));
    metadata(player, 1920, 1080);
    expect(player.paused()).toBe(true);
    expect(player.play).toHaveBeenCalledTimes(callsBeforeSourceChange);
    await elapseMobileControlTime(1100);
    expect(player.play).toHaveBeenCalledTimes(callsBeforeSourceChange);
    expect(player.paused()).toBe(true);
  });
});

test('mobile control regression: an old autoplay retry cannot undo a subsequent Play then Pause intent', async () => {
  await withMobileControlTimers(async () => {
    const { player } = await scheduleOneRejectedAutoplay();
    pressControl(screen.getByRole('button', { name: 'Play', exact: true }));
    act(() => player.trigger('playing'));
    expect(player.paused()).toBe(false);
    pressControl(screen.getByRole('button', { name: 'Pause', exact: true }));
    act(() => player.trigger('pause'));
    expect(player.paused()).toBe(true);
    const playCalls = player.play.mock.calls.length;
    await elapseMobileControlTime(1100);
    expect(player.play).toHaveBeenCalledTimes(playCalls);
    expect(player.paused()).toBe(true);
  });
});

test.each(['pointermove', 'pointerup', 'pointercancel'])(
  'mobile control regression: progress scrubbing ignores another finger %s',
  async (foreignEvent) => {
    viewport(390, 844);
    const { player, container } = await mountPlayer();
    metadata(player, 1080, 1920);
    setTime(player, 50);
    await playWithMediaEvent(player);
    const bar = container.querySelector('.progress-bar');
    rectangle(bar, { width: 200, height: 24 });
    fireEvent.pointerDown(bar, {
      pointerId: 1,
      pointerType: 'touch',
      isPrimary: true,
      clientX: 100,
      clientY: 12,
    });
    act(() => player.trigger('pause'));
    await waitFor(() => expect(player.currentTime()).toBe(100));
    expect(player.paused()).toBe(true);
    fireEvent(document, new window.PointerEvent(foreignEvent, {
      bubbles: true,
      pointerId: 2,
      pointerType: 'touch',
      isPrimary: false,
      clientX: 180,
      clientY: 12,
    }));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 25));
    });
    expect(player.currentTime()).toBe(100);
    expect(player.paused()).toBe(true);
    // The real owner must still be able to move and finish; disabling the
    // scrubber altogether would not satisfy this regression.
    fireEvent.pointerMove(document, {
      pointerId: 1,
      pointerType: 'touch',
      isPrimary: true,
      clientX: 140,
      clientY: 12,
    });
    await waitFor(() => expect(player.currentTime()).toBe(140));
    fireEvent.pointerUp(document, { pointerId: 1, pointerType: 'touch' });
    act(() => player.trigger('playing'));
    expect(player.currentTime()).toBe(140);
    expect(player.paused()).toBe(false);
  },
);

function mobileControlsDeferredPlay() {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

async function schedulePendingMobileAutoplay() {
  viewport(390, 844);
  const mounted = render(<VideoJsPlayer url='/fixtures/portrait.mp4' type='video/mp4' autoPlay={true} />);
  await waitFor(() => expect(mockPlayers).toHaveLength(1));
  const player = mockPlayers[0];
  await waitFor(() => expect(player.src).toHaveBeenCalled());
  await act(async () => {});
  const successfulPlay = player.play.getMockImplementation();
  act(() => { player.pause(); player.trigger('pause'); });
  const pending = mobileControlsDeferredPlay();
  player.play.mockImplementationOnce(() => {
    // HTMLMediaElement.play() changes paused synchronously, before its promise
    // settles. Preserve that real ordering without replacing component logic.
    successfulPlay();
    return pending.promise;
  });
  const previousCalls = player.play.mock.calls.length;
  metadata(player, 1080, 1920);
  expect(player.play).toHaveBeenCalledTimes(previousCalls + 1);
  act(() => player.trigger('playing'));
  return { ...mounted, player, pending, successfulPlay };
}

test.each(['manual Pause', 'source replacement'])(
  'mobile controls edge: a late autoplay rejection after %s cannot retry or expose blocked UI',
  async (replacement) => {
    await withMobileControlTimers(async () => {
      const { player, pending, rerender } = await schedulePendingMobileAutoplay();
      if (replacement === 'manual Pause') {
        pressControl(screen.getByRole('button', { name: 'Pause', exact: true }));
        act(() => player.trigger('pause'));
      } else {
        rerender(<VideoJsPlayer url='/fixtures/new-landscape.mp4' type='video/mp4' autoPlay={false} />);
        await waitFor(() => expect(player.currentSource().src).toBe('/fixtures/new-landscape.mp4'));
        metadata(player, 1920, 1080);
      }
      expect(player.paused()).toBe(true);
      const calls = player.play.mock.calls.length;
      await act(async () => pending.reject(new DOMException('old request rejected', 'NotAllowedError')));
      await elapseMobileControlTime(1100);
      expect(player.play).toHaveBeenCalledTimes(calls);
      expect(player.paused()).toBe(true);
      expect(screen.queryByRole('button', { name: 'Start playback', exact: true })).toBeNull();
    });
  },
);

test('mobile controls edge: a late autoplay resolution cannot clear a newer source blocked prompt', async () => {
  await withMobileControlTimers(async () => {
    const { player, pending, rerender } = await schedulePendingMobileAutoplay();
    player.play.mockRejectedValue(new DOMException('new source needs a gesture', 'NotAllowedError'));
    rerender(<VideoJsPlayer url='/fixtures/new-landscape.mp4' type='video/mp4' autoPlay={true} />);
    await waitFor(() => expect(player.currentSource().src).toBe('/fixtures/new-landscape.mp4'));
    metadata(player, 1920, 1080);
    await act(async () => {});
    await elapseMobileControlTime(1100);
    expect(screen.getByRole('button', { name: 'Start playback', exact: true })).toBeDefined();
    expect(player.paused()).toBe(true);
    const calls = player.play.mock.calls.length;
    await act(async () => pending.resolve());
    expect(screen.getByRole('button', { name: 'Start playback', exact: true })).toBeDefined();
    expect(player.play).toHaveBeenCalledTimes(calls);
    expect(player.paused()).toBe(true);
  });
});

test('mobile controls edge: a native canplay after manual Pause cannot rearm autoplay', async () => {
  await withMobileControlTimers(async () => {
    viewport(390, 844);
    render(<VideoJsPlayer url='/fixtures/portrait.mp4' type='video/mp4' autoPlay={true} />);
    await waitFor(() => expect(mockPlayers).toHaveLength(1));
    const player = mockPlayers[0];
    await waitFor(() => expect(player.src).toHaveBeenCalled());
    metadata(player, 1080, 1920);
    await playWithMediaEvent(player);
    pressControl(screen.getByRole('button', { name: 'Pause', exact: true }));
    act(() => player.trigger('pause'));
    const calls = player.play.mock.calls.length;
    act(() => fireEvent(player.video, new Event('canplay')));
    await elapseMobileControlTime(1100);
    expect(player.play).toHaveBeenCalledTimes(calls);
    expect(player.paused()).toBe(true);
    expect(screen.getByRole('button', { name: 'Play', exact: true })).toBeDefined();
  });
});

test('mobile controls edge: hidden controls leave accessibility and focus ownership until revealed', async () => {
  await withMobileControlTimers(async () => {
    viewport(390, 844);
    const { player, container } = await mountPlayer();
    metadata(player, 1080, 1920);
    await playWithMediaEvent(player);
    const controls = container.querySelector('.player-controls');
    expect(screen.getByRole('button', { name: 'Player settings', exact: true })).toBeDefined();
    await elapseMobileControlTime(3100);
    expect(controls).not.toHaveClass('visible');
    expect(controls).toHaveAttribute('aria-hidden', 'true');
    expect(controls).toHaveAttribute('inert');
    expect(screen.queryByRole('button', { name: 'Player settings', exact: true })).toBeNull();
    fireEvent.click(container.querySelector('.tap-layer'), { clientX: 180, clientY: 200 });
    await elapseMobileControlTime(300);
    expect(controls).toHaveClass('visible');
    expect(controls).toHaveAttribute('aria-hidden', 'false');
    expect(controls).not.toHaveAttribute('inert');
    expect(screen.getByRole('button', { name: 'Player settings', exact: true })).toBeDefined();
  });
});

test('mobile controls edge: nonprimary progress pointerdown cannot steal the active scrub owner', async () => {
  viewport(390, 844);
  const { player, container } = await mountPlayer();
  metadata(player, 1080, 1920);
  setTime(player, 50);
  await playWithMediaEvent(player);
  const bar = container.querySelector('.progress-bar');
  rectangle(bar, { width: 200, height: 24 });
  fireEvent.pointerDown(bar, { pointerId: 1, pointerType: 'touch', isPrimary: true, clientX: 100, clientY: 12 });
  act(() => player.trigger('pause'));
  await waitFor(() => expect(player.currentTime()).toBe(100));
  fireEvent.pointerDown(bar, { pointerId: 2, pointerType: 'touch', isPrimary: false, clientX: 180, clientY: 12 });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 25)); });
  expect(player.currentTime()).toBe(100);
  expect(player.paused()).toBe(true);
  fireEvent.pointerMove(document, { pointerId: 1, pointerType: 'touch', isPrimary: true, clientX: 140, clientY: 12 });
  await waitFor(() => expect(player.currentTime()).toBe(140));
  fireEvent.pointerUp(document, { pointerId: 1, pointerType: 'touch', isPrimary: true });
  act(() => player.trigger('playing'));
  expect(player.currentTime()).toBe(140);
  expect(player.paused()).toBe(false);
});

test('episode swipes only commit once on intentional short-drama Page Fullscreen touch release', async () => {
  viewport(390, 844);
  const swipe = jest.fn();
  const ui = (shortDrama) => <VideoJsPlayer url='/fixtures/portrait.mp4' type='video/mp4'
    shortDrama={shortDrama} onSwipeEpisode={swipe} autoPlay={false} />;
  const view = render(ui(true));
  await waitFor(() => expect(mockPlayers[0]?.src).toHaveBeenCalled());
  metadata(mockPlayers[0], 720, 1280);
  const layer = document.querySelector('.tap-layer');
  const drag = (dx, dy, end = 'pointerup', pointerType = 'touch', second = false) => {
    const start = {pointerId: 1, pointerType, clientX: 150, clientY: 250};
    const finish = {...start, clientX: 150 + dx, clientY: 250 + dy};
    fireEvent.pointerDown(layer, start);
    if (second) fireEvent.pointerDown(layer, {...start, pointerId: 2, isPrimary: false});
    fireEvent.pointerMove(layer, finish);
    fireEvent(layer, new window.PointerEvent(end, {...finish, bubbles: true}));
    fireEvent.pointerUp(layer, finish); // duplicate delivery must be harmless
  };
  drag(0, -130);
  expect(swipe).not.toHaveBeenCalled();
  fireEvent.click(screen.getByTitle('Page Fullscreen'));
  drag(5, -140);
  drag(3, 135);
  expect(swipe.mock.calls).toEqual([[1], [-1]]);
  const clickAfterSwipe = new MouseEvent('click', {bubbles: true, cancelable: true});
  expect(layer.dispatchEvent(clickAfterSwipe)).toBe(false);
  drag(0, 30); drag(72, 78); drag(0, 130, 'pointercancel');
  drag(0, 130, 'lostpointercapture'); drag(0, 130, 'pointerup', 'mouse');
  drag(0, -160, 'pointerup', 'touch', true);
  expect(swipe).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByRole('button', {name:'Portrait video'}));
  drag(150, 0);
  expect(swipe.mock.calls).toEqual([[1], [-1], [1]]);
  view.rerender(ui(false)); drag(150, 0);
  expect(swipe).toHaveBeenCalledTimes(3);
});
