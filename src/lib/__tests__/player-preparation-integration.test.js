/* global jest, test, expect */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import * as ts from 'typescript';

function callback(kind, sandbox) {
  const name = path.join(process.cwd(), 'src/app/play/page.tsx'),
    source = fs.readFileSync(name, 'utf8');
  const file = ts.createSourceFile(
    name,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  let expression;
  const visit = (node) => {
    if (
      kind === 'preparation' &&
      ts.isCallExpression(node) &&
      node.expression.getText(file) === 'useEffect' &&
      node.arguments[0]?.getText(file).includes('const newUrl = getVodProxyUrl')
    )
      expression = node.arguments[0];
    if (
      kind === 'watchdog' &&
      ts.isCallExpression(node) &&
      node.expression.getText(file) === 'useEffect' &&
      node.arguments[0]?.getText(file).includes('const TIMEOUT_DURATION')
    )
      expression = node.arguments[0];
    if (
      kind === 'progress' &&
      ts.isVariableDeclaration(node) &&
      node.name.getText(file) === 'handleVideoProgress'
    )
      expression = node.initializer?.arguments?.[0];
    if (
      kind === 'error' &&
      ts.isJsxAttribute(node) &&
      node.name.getText(file) === 'onError'
    )
      expression = node.initializer?.expression;
    ts.forEachChild(node, visit);
  };
  visit(file);
  if (!expression) throw new Error('real page callback not found');
  const code = ts.transpileModule(
    'globalThis.callback=' + expression.getText(file),
    {
      compilerOptions: {
        target: ts.ScriptTarget.ES2020,
        module: ts.ModuleKind.None,
      },
    },
  ).outputText;
  vm.runInNewContext(code, sandbox);
  return sandbox.callback;
}
function context() {
  return {
    AbortController,
    process: { env: { NODE_ENV: 'production' } },
    detail: { source: 'hongguo', episodes: ['/api/hongguo/media/123/456.mp4'] },
    currentEpisodeIndex: 0,
    videoUrl: '/api/hongguo/media/123/456.mp4',
    activeVideoUrlRef: { current: '/api/hongguo/media/123/456.mp4' },
    preloadedEpisodeRef: { current: null },
    nextPreparationRef: { current: null },
    getVodProxyUrl: (url) => url,
    setEpisodeError: jest.fn(),
    setVideoUrl: jest.fn(),
    setIsVideoLoading: jest.fn(),
    setError: jest.fn(),
    prepareHongguoEpisode: jest.fn(),
    currentSource: 'hongguo',
    currentId: '123',
    currentSourceRef: { current: 'hongguo' },
    currentIdRef: { current: '123' },
    currentEpisodeIndexRef: { current: 0 },
  };
}
test('real selected-episode effect reports preparation errors locally without replacing the page/picker', async () => {
  const s = context();
  s.prepareHongguoEpisode.mockRejectedValue(new Error('紅果尚未返回播放資料'));
  const cleanup = callback('preparation', s)();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(s.setEpisodeError).toHaveBeenLastCalledWith('紅果尚未返回播放資料');
  expect(s.setError).not.toHaveBeenCalled();
  expect(s.setIsVideoLoading).toHaveBeenLastCalledWith(false);
  cleanup();
});
test('late preparation from an old episode cannot overwrite the new episode URL', async () => {
  const s = context();
  let done;
  s.prepareHongguoEpisode.mockReturnValue(
    new Promise((resolve) => {
      done = resolve;
    }),
  );
  const cleanup = callback('preparation', s)();
  cleanup();
  done();
  await Promise.resolve();
  await Promise.resolve();
  expect(s.setVideoUrl).toHaveBeenCalledTimes(1);
  expect(s.setVideoUrl).toHaveBeenCalledWith('');
  expect(s.setEpisodeError).toHaveBeenCalledTimes(1);
});
test.each([2, 3, 4])(
  'real native player error %i keeps failure source-local instead of the all-sources page',
  (code) => {
    const s = context();
    callback('error', s)({ code });
    expect(s.setEpisodeError).toHaveBeenCalledWith(
      expect.stringContaining(code === 3 ? '解碼失敗' : '載入失敗'),
    );
    expect(s.setError).not.toHaveBeenCalled();
    expect(s.setVideoUrl).toHaveBeenCalledWith('');
  },
);
test('a late native error from a canceled episode is ignored while its replacement is preparing', () => {
  const s = context();
  s.activeVideoUrlRef.current = '';
  callback('error', s)({ code: 2 });
  expect(s.setEpisodeError).not.toHaveBeenCalled();
  expect(s.setError).not.toHaveBeenCalled();
});

function watchdogContext(source = 'hongguo') {
  let now = 0;
  let tick;
  const s = {
    ...context(),
    currentSource: source,
    currentSourceRef: { current: source },
    isVideoLoading: true,
    lastProgressTimeRef: { current: 0 },
    // The existing lock isolates the ordinary-provider deadline from its
    // separately tested asynchronous source-failover implementation.
    sourceFailoverLockRef: { current: true },
    Date: { now: () => now },
    console: { warn: jest.fn() },
    window: {
      setInterval: jest.fn((fn) => {
        tick = fn;
        return 71;
      }),
      clearInterval: jest.fn(),
    },
    at(time) {
      now = time;
      tick();
    },
  };
  return s;
}

test('real Hongguo watchdog does not abort native startup at the old15second limit', () => {
  const s = watchdogContext();
  const cleanup = callback('watchdog', s)();
  s.at(18000);
  expect(s.setEpisodeError).not.toHaveBeenCalled();
  expect(s.setVideoUrl).not.toHaveBeenCalled();
  expect(s.setIsVideoLoading).not.toHaveBeenCalled();
  cleanup();
});

test('real Hongguo watchdog retains a finite120second startup deadline and source-local retry error', () => {
  const s = watchdogContext();
  const cleanup = callback('watchdog', s)();
  s.at(120000);
  expect(s.setEpisodeError).not.toHaveBeenCalled();
  s.at(120001);
  expect(s.setEpisodeError).toHaveBeenCalledWith('紅果影片載入逾時，請重試或切換集數／播放源。');
  expect(s.setVideoUrl).toHaveBeenCalledWith('');
  expect(s.setIsVideoLoading).toHaveBeenCalledWith(false);
  expect(s.setError).not.toHaveBeenCalled();
  expect(s.window.clearInterval).toHaveBeenCalledWith(71);
  cleanup();
});

test('real ordinary-provider watchdog preserves the existing15second deadline', () => {
  const s = watchdogContext('cms');
  const cleanup = callback('watchdog', s)();
  s.at(15000);
  expect(s.setIsVideoLoading).not.toHaveBeenCalled();
  s.at(18000);
  expect(s.setIsVideoLoading).toHaveBeenCalledWith(false);
  expect(s.setEpisodeError).not.toHaveBeenCalled();
  expect(s.setVideoUrl).not.toHaveBeenCalled();
  cleanup();
});

test('actual playback progress refreshes the Hongguo watchdog idle deadline', () => {
  const s = watchdogContext();
  const cleanup = callback('watchdog', s)();
  s.at(90000);
  callback('progress', s)();
  expect(s.lastProgressTimeRef.current).toBe(90000);
  s.at(121000);
  expect(s.setEpisodeError).not.toHaveBeenCalled();
  s.at(210001);
  expect(s.setEpisodeError).toHaveBeenCalledTimes(1);
  cleanup();
});

test('watchdog cleanup unregisters the old episode interval', () => {
  const s = watchdogContext();
  const cleanup = callback('watchdog', s)();
  cleanup();
  expect(s.window.clearInterval).toHaveBeenCalledWith(71);
});

test.each([
  { videoUrl: '' },
  { isVideoLoading: false },
])('watchdog stays inactive before preparation or after startup: %j', (state) => {
  const s = Object.assign(watchdogContext(), state);
  expect(callback('watchdog', s)()).toBeUndefined();
  expect(s.window.setInterval).not.toHaveBeenCalled();
});
