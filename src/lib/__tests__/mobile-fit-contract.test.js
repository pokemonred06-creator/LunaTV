/* global expect, jest, test */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import * as ts from 'typescript';

import {
  getMobilePortraitFrameStyle,
} from '@/lib/player-fullscreen';
import { createVideoMetadataOwner } from '@/lib/player-video-metadata';

function sourceFile(relativePath) {
  const filename = path.join(process.cwd(), relativePath);
  return ts.createSourceFile(
    filename,
    fs.readFileSync(filename, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
}

function findAll(file, predicate) {
  const found = [];
  const visit = (node) => {
    if (predicate(node)) found.push(node);
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

function expression(expression, file, sandbox = {}) {
  const compiled = ts.transpileModule(
    `globalThis.actualExpression = (${expression.getText(file)});`,
    { compilerOptions: { target: ts.ScriptTarget.ES2020 } },
  ).outputText;
  vm.runInNewContext(compiled, sandbox);
  return sandbox.actualExpression;
}

test.each([
  [720, 1280],
  [1080, 1920],
  [600, 1200],
])('mobile decoded portrait %s × %s receives a bounded natural frame', (width, height) => {
  expect(getMobilePortraitFrameStyle(width, height, true)).toEqual({
    aspectRatio: `${width} / ${height}`,
    height: `min(70dvh, calc(100cqw * ${height / width}))`,
    maxHeight: '70dvh',
  });
  expect(getMobilePortraitFrameStyle(width, height, false)).toBeUndefined();
});

test.each([
  [1920, 1080],
  [1882, 1080],
  [1080, 1080],
  [0, 0],
  [0, 1920],
  [1080, 0],
  [-1, 1920],
  [1080, -1],
  [NaN, 1920],
  [1080, NaN],
  [Infinity, 1920],
  [1080, Infinity],
])('nonportrait or unknown %s × %s retains the ordinary frame', (width, height) => {
  expect(getMobilePortraitFrameStyle(width, height, true)).toBeUndefined();
});

test('the actual page refuses dimensions belonging to a different media URL', () => {
  const file = sourceFile('src/app/play/page.tsx');
  const declarations = findAll(file, (node) =>
    ts.isVariableDeclaration(node) && node.name.getText(file) === 'portraitFrameStyle',
  );
  expect(declarations).toHaveLength(1);
  const evaluate = (url, mobileUi = true) => expression(declarations[0].initializer, file, {
    videoDimensions: { width: 1080, height: 1920, url },
    videoUrl: '/current.mp4',
    portraitInlineHeight: undefined,
    mobileUi,
    getMobilePortraitFrameStyle,
  });
  expect(evaluate('/old.mp4')).toBeUndefined();
  expect(evaluate('/current.mp4')).toEqual(getMobilePortraitFrameStyle(1080, 1920, true));
  expect(evaluate('/current.mp4', false)).toBeUndefined();

  const player = findAll(file, (node) => ts.isJsxSelfClosingElement(node) &&
    node.tagName.getText(file) === 'VideoJsPlayer');
  expect(player).toHaveLength(1);
  const callback = player[0].attributes.properties.find((node) =>
    ts.isJsxAttribute(node) && node.name.getText(file) === 'onVideoDimensionsChange');
  expect(callback.initializer.expression.getText(file)).toBe('handleVideoDimensionsChange');

  const containers = findAll(file, (node) => ts.isJsxAttribute(node) &&
    node.name.getText(file) === 'style' &&
    node.initializer?.expression?.getText(file).includes('containerType'));
  expect(containers).toHaveLength(1);
  expect(expression(containers[0].initializer.expression, file)).toEqual({
    containerType: 'inline-size',
  });
});

test('the actual player passes mobile UI eligibility into Auto rotation', () => {
  const file = sourceFile('src/components/VideoJsPlayer.tsx');
  const calls = findAll(file, (node) => ts.isCallExpression(node) &&
    node.expression.getText(file) === 'getFullscreenRotation');
  expect(calls).toHaveLength(1);
  expect(calls[0].arguments[5].getText(file)).toBe('mobileUi');
});

function dimensionEffect(sandbox) {
  const file = sourceFile('src/components/VideoJsPlayer.tsx');
  const effects = findAll(file, (node) => ts.isCallExpression(node) &&
    node.expression.getText(file) === 'useEffect' &&
    node.arguments[0]?.getText(file).includes("video.addEventListener('loadedmetadata', update)"));
  expect(effects).toHaveLength(1);
  return expression(effects[0].arguments[0], file, sandbox);
}

function dimensionSandbox() {
  const video = document.createElement('video');
  const finalUrl = '/current.mp4?t=9';
  const mediaUrl = new URL(finalUrl, window.location.href).href;
  Object.defineProperties(video, {
    src: { configurable: true, writable: true, value: mediaUrl },
    currentSrc: { configurable: true, writable: true, value: mediaUrl },
    readyState: { configurable: true, writable: true, value: 1 },
    videoWidth: { configurable: true, writable: true, value: 1080 },
    videoHeight: { configurable: true, writable: true, value: 1920 },
  });
  const callback = jest.fn();
  return {
    playerReady: true,
    getTechVideoEl: jest.fn(() => video),
    sourceSwitchEpochRef: { current: 7 },
    sourceMetadataRef: {
      current: {
        epoch: 7,
        logicalUrl: finalUrl,
        previousUrl: '/old-portrait.mp4',
        video,
        owner: null,
      },
    },
    mountedRef: { current: true },
    setDecodedDimensions: jest.fn(),
    setIsPageFullscreen: jest.fn(),
    callbacksRef: { current: { onVideoDimensionsChange: callback } },
    createVideoMetadataOwner,
    window,
    url: '/current.mp4',
    finalUrl,
    video,
    callback,
  };
}

test('actual dimension listeners report the raw source URL during reload and clean up once', () => {
  const sandbox = dimensionSandbox();
  const add = jest.spyOn(sandbox.video, 'addEventListener');
  const remove = jest.spyOn(sandbox.video, 'removeEventListener');
  const cleanup = dimensionEffect(sandbox)();
  sandbox.video.dispatchEvent(new Event('loadedmetadata'));
  expect(sandbox.callback).toHaveBeenLastCalledWith(1080, 1920, '/current.mp4');
  expect(sandbox.setDecodedDimensions).toHaveBeenLastCalledWith({ width: 1080, height: 1920 });
  sandbox.video.dispatchEvent(new Event('loadeddata'));
  sandbox.video.dispatchEvent(new Event('resize'));
  expect(sandbox.callback).toHaveBeenCalledTimes(3);
  sandbox.video.dispatchEvent(new Event('emptied'));
  expect(sandbox.callback).toHaveBeenLastCalledWith(0, 0, '/current.mp4');
  const registrations = [...add.mock.calls];
  expect(registrations.map(([event]) => event)).toEqual([
    'loadedmetadata', 'loadeddata', 'resize', 'emptied', 'loadstart', 'webkitbeginfullscreen',
  ]);
  cleanup();
  for (const [event, handler] of registrations) {
    expect(remove).toHaveBeenCalledWith(event, handler);
  }
  sandbox.video.dispatchEvent(new Event('loadedmetadata'));
  expect(sandbox.callback).toHaveBeenCalledTimes(4);
  add.mockRestore();
  remove.mockRestore();
});

test.each(['epoch', 'tech', 'unmount'])(
  'actual dimension listeners ignore stale %s metadata',
  (kind) => {
    const sandbox = dimensionSandbox();
    const cleanup = dimensionEffect(sandbox)();
    if (kind === 'epoch') sandbox.sourceSwitchEpochRef.current += 1;
    if (kind === 'tech') sandbox.getTechVideoEl.mockReturnValue(document.createElement('video'));
    if (kind === 'unmount') sandbox.mountedRef.current = false;
    sandbox.video.dispatchEvent(new Event('loadedmetadata'));
    sandbox.video.dispatchEvent(new Event('resize'));
    sandbox.video.dispatchEvent(new Event('loadstart'));
    expect(sandbox.callback).not.toHaveBeenCalled();
    expect(sandbox.setDecodedDimensions).not.toHaveBeenCalled();
    cleanup();
  },
);

test('actual listeners reject old native metadata until the selected media owns both URLs', () => {
  const sandbox = dimensionSandbox();
  const mediaUrl = sandbox.video.src;
  sandbox.video.src = sandbox.video.currentSrc = '/old-portrait.mp4';
  const cleanup = dimensionEffect(sandbox)();
  sandbox.video.dispatchEvent(new Event('loadedmetadata'));
  expect(sandbox.callback).not.toHaveBeenCalled();
  sandbox.video.src = mediaUrl;
  sandbox.video.dispatchEvent(new Event('loadedmetadata'));
  expect(sandbox.callback).not.toHaveBeenCalled();
  sandbox.video.currentSrc = mediaUrl;
  sandbox.video.videoWidth = 1920;
  sandbox.video.videoHeight = 1080;
  sandbox.video.dispatchEvent(new Event('loadeddata'));
  expect(sandbox.callback).toHaveBeenLastCalledWith(1920, 1080, '/current.mp4');
  expect(sandbox.setDecodedDimensions).toHaveBeenLastCalledWith({ width: 1920, height: 1080 });
  cleanup();
});

test('actual listeners refuse metadata before HAVE_METADATA despite matching media URLs', () => {
  const sandbox = dimensionSandbox();
  sandbox.video.readyState = 0;
  const cleanup = dimensionEffect(sandbox)();
  sandbox.video.dispatchEvent(new Event('loadedmetadata'));
  expect(sandbox.callback).not.toHaveBeenCalled();
  sandbox.video.readyState = 1;
  sandbox.video.dispatchEvent(new Event('loadeddata'));
  expect(sandbox.callback).toHaveBeenCalledTimes(1);
  cleanup();
});

test('actual listeners reject a reused previous blob and accept a current-source replacement tech blob', () => {
  const sandbox = dimensionSandbox();
  const previousBlob = 'blob:https://tv.example/old-portrait';
  const currentBlob = 'blob:https://tv.example/new-landscape';
  sandbox.sourceMetadataRef.current.previousUrl = previousBlob;
  sandbox.sourceMetadataRef.current.video = document.createElement('video');
  sandbox.video.src = sandbox.video.currentSrc = previousBlob;
  const cleanup = dimensionEffect(sandbox)();
  sandbox.video.dispatchEvent(new Event('loadedmetadata'));
  expect(sandbox.callback).not.toHaveBeenCalled();
  sandbox.video.src = sandbox.video.currentSrc = currentBlob;
  sandbox.video.videoWidth = 1920;
  sandbox.video.videoHeight = 1080;
  sandbox.video.dispatchEvent(new Event('loadeddata'));
  expect(sandbox.callback).toHaveBeenLastCalledWith(1920, 1080, '/current.mp4');
  cleanup();
});

function productionPluginOptions() {
  const file = sourceFile('src/app/play/page.tsx');
  const calls = findAll(file, (node) => ts.isCallExpression(node) &&
    ts.isPropertyAccessExpression(node.expression) &&
    node.expression.name.text === 'mobileUi');
  // The real player initialization has one registration, not per-resize setup.
  expect(calls).toHaveLength(1);
  return expression(calls[0].arguments[0], file);
}

function realMobilePlugin(platform) {
  class Component {}
  Component.registerComponent = jest.fn();
  const videojs = {
    getComponent: () => Component,
    browser: { IS_ANDROID: platform === 'Android', IS_IOS: platform === 'iOS' },
    obj: {
      merge: (defaults, overrides) => ({
        ...defaults,
        ...overrides,
        touchControls: { ...defaults.touchControls, ...overrides.touchControls },
        fullscreen: { ...defaults.fullscreen, ...overrides.fullscreen },
      }),
    },
    registerPlugin: jest.fn(),
  };
  const unchangedOrientationHandler = jest.fn();
  const window = {
    screen: {
      orientation: {
        type: 'landscape-primary',
        onchange: unchangedOrientationHandler,
        lock: jest.fn(),
        unlock: jest.fn(),
      },
    },
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  };
  const sandbox = {
    module: { exports: {} },
    require: (name) => {
      if (name === 'video.js') return videojs;
      if (name === 'global/window') return window;
      throw new Error(`Unexpected plugin dependency: ${name}`);
    },
  };
  const pluginPath = path.join(process.cwd(), 'node_modules/videojs-mobile-ui/dist/videojs-mobile-ui.cjs.js');
  vm.runInNewContext(fs.readFileSync(pluginPath, 'utf8'), sandbox, { filename: pluginPath });
  return { plugin: sandbox.module.exports, window, unchangedOrientationHandler };
}

test.each(['Android', 'iOS'])(
  'the real %s plugin honors actual page options without competing or duplicate handlers',
  (platform) => {
    const options = productionPluginOptions();
    expect(options.fullscreen.disabled).toBe(true);
    expect(options.touchControls.disabled).toBe(true);
    const { plugin, window, unchangedOrientationHandler } = realMobilePlugin(platform);
    const player = {
      ready: jest.fn((callback) => callback()),
      addClass: jest.fn(),
      addChild: jest.fn(),
      on: jest.fn(),
      requestFullscreen: jest.fn(),
    };
    plugin.call(player, options);
    plugin.call(player, options);
    expect(player.ready).toHaveBeenCalledTimes(2);
    expect(player.addClass).toHaveBeenCalledWith('vjs-mobile-ui');
    expect(player.addChild).not.toHaveBeenCalled();
    expect(player.on).not.toHaveBeenCalled();
    expect(window.addEventListener).not.toHaveBeenCalled();
    expect(window.screen.orientation.onchange).toBe(unchangedOrientationHandler);
    expect(window.screen.orientation.lock).not.toHaveBeenCalled();
    expect(player.requestFullscreen).not.toHaveBeenCalled();
  },
);
