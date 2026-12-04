/* global jest, test, expect, beforeEach, afterEach */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import * as ts from 'typescript';

import {
  hydratePlayerSource,
  mergePlayerSourceDetails,
} from '@/lib/player-source-detail';

const originalFetch = global.fetch;
beforeEach(() => { global.fetch = jest.fn(); });
afterEach(() => { global.fetch = originalFetch; });

const OFFICIAL_A = '7701935931787316286';
const OFFICIAL_B = '7701334722449787928';
const OFFICIAL_C = '7701935931787316288';

function drama(source, id, count, title = id) {
  return {
    source, id, title, source_name: source,
    episodes: Array.from({ length: count }, (_, i) => `${source}-${id}-${i}`),
    episodes_titles: Array.from({ length: count }, (_, i) => `第${i + 1}集`),
    poster: '', year: '', desc: '',
  };
}

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

function response(detail, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => detail };
}

/** Execute the real page handler, not a separately reimplemented switch model. */
function handlerFromPage(sandbox) {
  const source = fs.readFileSync(path.join(process.cwd(), 'src/app/play/page.tsx'), 'utf8');
  const start = source.indexOf('  const handleSourceChange = async (');
  const seasonBoundary = source.indexOf('\n  const handleSeasonSelect', start);
  const probeBoundary = source.indexOf('\n  const probeEpisodePlayable', start);
  const end = seasonBoundary >= 0 ? seasonBoundary : probeBoundary;
  if (start < 0 || end <= start) throw new Error('Cannot locate actual page source-switch handler');
  const compiled = ts.transpileModule(
    `${source.slice(start, end)}\nglobalThis.sourceSwitch = handleSourceChange;`,
    { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.None } },
  ).outputText;
  vm.runInNewContext(compiled, sandbox, { filename: 'actual-player-source-switch.js' });
  return sandbox.sourceSwitch;
}

function expressionFromPage(matches) {
  const filePath = path.join(process.cwd(), 'src/app/play/page.tsx');
  const source = fs.readFileSync(filePath, 'utf8');
  const file = ts.createSourceFile(filePath, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found = [];
  const visit = (node) => {
    const expression = matches(node, file);
    if (expression) found.push(expression.getText(file));
    ts.forEachChild(node, visit);
  };
  visit(file);
  if (found.length !== 1) throw new Error(`Expected one real page callback; found ${found.length}`);
  return found[0];
}

function compileExpression(expression, sandbox) {
  const compiled = ts.transpileModule(`globalThis.testedCallback = ${expression};`, {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.None },
  }).outputText;
  vm.runInNewContext(compiled, sandbox, { filename: 'actual-player-page-callback.js' });
  return sandbox.testedCallback;
}

function historyEffectFromPage(sandbox) {
  const expression = expressionFromPage((node, file) => {
    if (
      ts.isCallExpression(node) && node.expression.getText(file) === 'useEffect' &&
      node.arguments[0]?.getText(file).includes('const initFromHistory')
    ) return node.arguments[0];
    return undefined;
  });
  // Observe completion of the real fire-and-forget read across VM realms;
  // a fixed number of outer-realm microtask turns is not a completion signal.
  if (!expression.includes('initFromHistory();')) throw new Error('History effect startup call missing');
  return compileExpression(expression.replace(
    'initFromHistory();', 'globalThis.pendingHistoryRead = initFromHistory();',
  ), sandbox);
}

function seasonHandlerFromPage(sandbox) {
  const expression = expressionFromPage((node) => (
    ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) &&
    node.name.text === 'handleSeasonSelect' ? node.initializer : undefined
  ));
  return compileExpression(expression, sandbox);
}

function historySandbox(currentId = OFFICIAL_A) {
  return {
    currentSource: 'hongguo', currentId, currentEpisodeIndex: 0, videoDesc: '',
    historyGenerationRef: { current: 0 },
    resumeTimeRef: { current: 0 },
    getAllPlayRecords: jest.fn(),
    generateStorageKey: (source, id) => `${source}+${id}`,
    setCurrentEpisodeIndex: jest.fn(),
    setVideoDesc: jest.fn(),
    console: { error: jest.fn() },
  };
}

function seasonSandbox() {
  return {
    ...historySandbox(),
    URLSearchParams,
    currentEpisodeIndex: 77,
    sourceSwitchAbortRef: { current: new AbortController() },
    initAbortRef: { current: new AbortController() },
    playerRef: { current: { isDisposed: () => false, pause: jest.fn() } },
    resumeTimeRef: { current: 612 },
    pendingResumeTargetRef: { current: { source: 'hongguo', id: OFFICIAL_A, episodeIndex: 77 } },
    setDetail: jest.fn(),
    setVideoUrl: jest.fn(),
    setOfficialSeasonContext: jest.fn(),
    setFavorited: jest.fn(),
    setSkipConfig: jest.fn(),
    setError: jest.fn(),
    setLoading: jest.fn(),
    setIsVideoLoading: jest.fn(),
    router: { push: jest.fn() },
  };
}

function harness() {
  const official = drama('hongguo', OFFICIAL_A, 102, '官方劇集第五部');
  const combined = drama('combined', 'movie', 1, '合併版');
  const previews = [
    drama('hongguo', OFFICIAL_A, 1, official.title),
    combined,
    drama('hongguo', OFFICIAL_B, 1, '另一官方劇集'),
    drama('hongguo', OFFICIAL_C, 1, '第三官方劇集'),
  ];
  for (const item of previews) {
    Object.freeze(item.episodes);
    Object.freeze(item.episodes_titles);
    Object.freeze(item);
  }
  Object.freeze(previews);
  const state = { detail: official, sources: previews, error: null };
  const sandbox = {
    URL, URLSearchParams, AbortController, DOMException, Error, Map,
    hydratePlayerSource, mergePlayerSourceDetails,
    availableSources: previews,
    currentEpisodeIndex: 0,
    currentSourceRef: { current: official.source },
    currentIdRef: { current: official.id },
    currentEpisodeIndexRef: { current: 0 },
    activeVideoUrlRef: { current: '/fixture/episode.mp4' },
    nextPreparationRef: { current: null },
    episodeIntentRef: { current: 0 },
    detailRef: { current: official },
    playerRef: { current: null },
    resumeTimeRef: { current: null },
    pendingResumeTargetRef: { current: null },
    skipConfigRef: { current: { enable: false, intro_time: 0, outro_time: 0 } },
    lastInitKeyRef: { current: '' },
    searchTitleRef: { current: official.title },
    searchType: 'tv',
    sourceSwitchAbortRef: { current: null },
    sourceDetailsRef: { current: new Map([[`hongguo:${OFFICIAL_A}`, official]]) },
    window: {
      location: { href: `https://tv.fishred.duckdns.org/play?source=hongguo&id=${OFFICIAL_A}&title=old-title` },
      history: { replaceState: jest.fn((_state, _unused, url) => { sandbox.window.location.href = url; }) },
    },
    deletePlayRecord: jest.fn(async () => {}),
    deleteSkipConfig: jest.fn(async () => {}),
    saveSkipConfig: jest.fn(async () => {}),
    setVideoLoadingStage: jest.fn(),
    setIsVideoLoading: jest.fn(),
    setVideoTitle: jest.fn(),
    setVideoYear: jest.fn(),
    setVideoCover: jest.fn(),
    setVideoDesc: jest.fn(),
    setVideoDoubanId: jest.fn(),
    setCurrentSource: jest.fn((value) => { sandbox.currentSourceRef.current = value; }),
    setCurrentId: jest.fn((value) => { sandbox.currentIdRef.current = value; }),
    setCurrentEpisodeIndex: jest.fn((value) => {
      sandbox.currentEpisodeIndex = value;
      sandbox.currentEpisodeIndexRef.current = value;
    }),
    setDetail: jest.fn((value) => { state.detail = value; sandbox.detailRef.current = value; }),
    setError: jest.fn((value) => { state.error = value; }),
    setAvailableSources: jest.fn((update) => {
      state.sources = typeof update === 'function' ? update(state.sources) : update;
      sandbox.availableSources = state.sources;
    }),
  };
  return { switchSource: handlerFromPage(sandbox), state, sandbox, official, combined, previews };
}

function clearEffects(sandbox) {
  for (const value of Object.values(sandbox)) if (jest.isMockFunction(value)) value.mockClear();
  sandbox.window.history.replaceState.mockClear();
  global.fetch.mockClear();
}

test('mobile control regression: delayed source hydration preserves a newer episode selection', async () => {
  const { sandbox } = harness();
  const pendingFetch = deferred();
  global.fetch.mockReturnValueOnce(pendingFetch.promise);
  const sourceExpression = expressionFromPage((node) => (
    ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) &&
    node.name.text === 'handleSourceChange' ? node.initializer : undefined
  ));
  // A pending React callback retains its render's index even after a new
  // render updates the live ref. The existing VM globals alone would hide
  // this bug by changing that captured index when the setter runs.
  const switchSource = compileExpression(
    `((currentEpisodeIndex) => (${sourceExpression}))(${sandbox.currentEpisodeIndex})`,
    sandbox,
  );
  const episodeExpression = expressionFromPage((node) => (
    ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) &&
    node.name.text === 'handleEpisodeChange' ? node.initializer : undefined
  ));
  sandbox.setEpisodeRetry = jest.fn();
  const chooseEpisode = compileExpression(episodeExpression, sandbox);
  const pendingSwitch = switchSource('hongguo', OFFICIAL_B, 'next source');
  expect(global.fetch).toHaveBeenCalledTimes(1);
  chooseEpisode(10);
  expect(sandbox.currentEpisodeIndexRef.current).toBe(9);
  pendingFetch.resolve(response(drama('hongguo', OFFICIAL_B, 100, 'next source')));
  await pendingSwitch;
  expect(sandbox.currentEpisodeIndexRef.current).toBe(9);
  expect(sandbox.setCurrentEpisodeIndex).not.toHaveBeenLastCalledWith(0);
});

function sourceEpisodeIntentHandlers(sandbox) {
  const sourceExpression = expressionFromPage((node) => (
    ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) &&
    node.name.text === 'handleSourceChange' ? node.initializer : undefined
  ));
  const episodeExpression = expressionFromPage((node) => (
    ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) &&
    node.name.text === 'handleEpisodeChange' ? node.initializer : undefined
  ));
  sandbox.setEpisodeRetry = jest.fn();
  return {
    switchSource: compileExpression(
      `((currentEpisodeIndex) => (${sourceExpression}))(${sandbox.currentEpisodeIndex})`,
      sandbox,
    ),
    chooseEpisode: compileExpression(episodeExpression, sandbox),
  };
}

function pausedSourceProgress(sandbox, time = 83) {
  sandbox.playerRef.current = {
    isDisposed: () => false,
    paused: () => true,
    currentTime: () => time,
  };
  sandbox.resumeTimeRef.current = time;
  sandbox.pendingResumeTargetRef.current = {
    source: 'hongguo', id: OFFICIAL_A, episodeIndex: 0,
  };
}

test.each(['same-index retry', 'toggle back'])(
  'source episode intent: %s during hydration never restores departing progress',
  async (action) => {
    const { sandbox } = harness();
    pausedSourceProgress(sandbox);
    const pendingFetch = deferred();
    global.fetch.mockReturnValueOnce(pendingFetch.promise);
    const { switchSource, chooseEpisode } = sourceEpisodeIntentHandlers(sandbox);
    const pending = switchSource('hongguo', OFFICIAL_B, 'next source');
    if (action === 'toggle back') chooseEpisode(10);
    chooseEpisode(1);
    expect(sandbox.currentEpisodeIndexRef.current).toBe(0);
    expect(sandbox.resumeTimeRef.current).toBe(0);
    expect(sandbox.pendingResumeTargetRef.current).toBeNull();
    pendingFetch.resolve(response(drama('hongguo', OFFICIAL_B, 100, 'next source')));
    await pending;
    expect(sandbox.currentEpisodeIndexRef.current).toBe(0);
    expect(sandbox.resumeTimeRef.current).toBe(0);
    expect(sandbox.pendingResumeTargetRef.current).toBeNull();
    expect(sandbox.episodeIntentRef.current).toBe(action === 'toggle back' ? 2 : 1);
    expect(sandbox.setEpisodeRetry).toHaveBeenCalledTimes(action === 'toggle back' ? 0 : 1);
  },
);

test('source episode intent: selection during the final record await is the committed index', async () => {
  const { sandbox } = harness();
  pausedSourceProgress(sandbox);
  global.fetch.mockResolvedValueOnce(response(drama('hongguo', OFFICIAL_B, 100, 'next source')));
  const enteredStorage = deferred();
  const pendingStorage = deferred();
  sandbox.saveSkipConfig.mockImplementationOnce(() => {
    enteredStorage.resolve();
    return pendingStorage.promise;
  });
  const { switchSource, chooseEpisode } = sourceEpisodeIntentHandlers(sandbox);
  const pending = switchSource('hongguo', OFFICIAL_B, 'next source');
  await enteredStorage.promise;
  chooseEpisode(10);
  pendingStorage.resolve();
  await pending;
  expect(sandbox.currentEpisodeIndexRef.current).toBe(9);
  expect(sandbox.resumeTimeRef.current).toBe(0);
  expect(sandbox.pendingResumeTargetRef.current).toBeNull();
  expect(sandbox.deletePlayRecord).toHaveBeenCalledTimes(1);
  expect(sandbox.deleteSkipConfig).toHaveBeenCalledTimes(1);
  expect(sandbox.saveSkipConfig).toHaveBeenCalledTimes(1);
});

test('source episode intent: a newer index still clamps to one episode on a combined source', async () => {
  const { sandbox, state } = harness();
  pausedSourceProgress(sandbox);
  const pendingFetch = deferred();
  global.fetch.mockReturnValueOnce(pendingFetch.promise);
  const { switchSource, chooseEpisode } = sourceEpisodeIntentHandlers(sandbox);
  const pending = switchSource('hongguo', OFFICIAL_B, 'combined source');
  chooseEpisode(10);
  pendingFetch.resolve(response(drama('hongguo', OFFICIAL_B, 1, 'combined source')));
  await pending;
  expect(state.detail.episodes).toHaveLength(1);
  expect(sandbox.currentEpisodeIndexRef.current).toBe(0);
  expect(sandbox.resumeTimeRef.current).toBe(0);
  expect(sandbox.pendingResumeTargetRef.current).toBeNull();
});

test('source episode intent: an unchanged episode preserves existing source-switch resume behavior', async () => {
  const { sandbox } = harness();
  pausedSourceProgress(sandbox);
  global.fetch.mockResolvedValueOnce(response(drama('hongguo', OFFICIAL_B, 100, 'next source')));
  await sourceEpisodeIntentHandlers(sandbox).switchSource('hongguo', OFFICIAL_B, 'next source');
  expect(sandbox.currentEpisodeIndexRef.current).toBe(0);
  expect(sandbox.resumeTimeRef.current).toBe(83);
  expect(sandbox.pendingResumeTargetRef.current).toEqual({
    source: 'hongguo', id: OFFICIAL_B, episodeIndex: 0,
  });
});

test('the real page handler hydrates official preview detail before restoring 102 episodes', async () => {
  const { switchSource, sandbox, state, official, combined, previews } = harness();
  await switchSource(combined.source, combined.id, combined.title);
  expect(state.detail.episodes).toHaveLength(1);
  clearEffects(sandbox);

  const pendingFetch = deferred();
  global.fetch.mockReturnValueOnce(pendingFetch.promise);
  const pendingSwitch = switchSource('hongguo', OFFICIAL_A, 'preview title');
  const beforeResolution = {
    deletes: sandbox.deletePlayRecord.mock.calls.length,
    commits: sandbox.setDetail.mock.calls.length,
    urlChanges: sandbox.window.history.replaceState.mock.calls.length,
  };
  pendingFetch.resolve(response(official));
  await pendingSwitch;

  expect(beforeResolution).toEqual({ deletes: 0, commits: 0, urlChanges: 0 });
  expect(global.fetch).toHaveBeenCalledTimes(1);
  const [requested, init] = global.fetch.mock.calls[0];
  const url = new URL(requested, 'https://tv.fishred.duckdns.org');
  expect(url.pathname).toBe('/api/detail');
  expect(url.searchParams.get('source')).toBe('hongguo');
  expect(url.searchParams.get('id')).toBe(OFFICIAL_A);
  expect(init.cache).toBe('no-store');
  expect(init.signal).toBeDefined();
  expect(state.detail.episodes).toHaveLength(102);
  expect(sandbox.setDetail).toHaveBeenCalledWith(official);
  expect(sandbox.sourceDetailsRef.current.get(`hongguo:${OFFICIAL_A}`).episodes).toHaveLength(102);
  expect(state.sources.find((item) => item.source === 'hongguo' && item.id === OFFICIAL_A).episodes).toHaveLength(102);
  expect(previews.find((item) => item.id === OFFICIAL_A).episodes).toHaveLength(1);
  expect(new URL(sandbox.window.location.href).searchParams.get('title')).toBe(official.title);
});

test('failed official hydration preserves old history, source maps, detail and URL', async () => {
  const { switchSource, sandbox, state, combined } = harness();
  await switchSource(combined.source, combined.id, combined.title);
  clearEffects(sandbox);
  const beforeURL = sandbox.window.location.href;
  const beforeMap = [...sandbox.sourceDetailsRef.current.entries()];
  const beforeSources = state.sources;
  global.fetch.mockResolvedValueOnce(response({ error: 'denied' }, 403));
  await switchSource('hongguo', OFFICIAL_A, 'official');
  expect(sandbox.deletePlayRecord).not.toHaveBeenCalled();
  expect(sandbox.deleteSkipConfig).not.toHaveBeenCalled();
  expect(sandbox.saveSkipConfig).not.toHaveBeenCalled();
  expect(sandbox.setDetail).not.toHaveBeenCalled();
  expect(sandbox.setCurrentSource).not.toHaveBeenCalled();
  expect(sandbox.setCurrentId).not.toHaveBeenCalled();
  expect(sandbox.window.history.replaceState).not.toHaveBeenCalled();
  expect(sandbox.window.location.href).toBe(beforeURL);
  expect(state.detail).toBe(combined);
  expect(state.sources).toBe(beforeSources);
  expect([...sandbox.sourceDetailsRef.current.entries()]).toEqual(beforeMap);
  expect(sandbox.setError).toHaveBeenCalledWith('無法取得官方完整集數，請重試。');
  expect(sandbox.setIsVideoLoading).toHaveBeenLastCalledWith(false);
});

test('rapid official selections ignore a late first response even if fetch ignores abort', async () => {
  const { switchSource, sandbox, state, previews } = harness();
  const firstResponse = deferred();
  const second = drama('hongguo', OFFICIAL_C, 96, '勝出第三季');
  global.fetch
    .mockReturnValueOnce(firstResponse.promise)
    .mockResolvedValueOnce(response(second));
  const first = switchSource('hongguo', OFFICIAL_B, 'first');
  const firstSignal = global.fetch.mock.calls[0][1].signal;
  await switchSource('hongguo', OFFICIAL_C, 'second');
  firstResponse.resolve(response(drama('hongguo', OFFICIAL_B, 102, '遲到第二季')));
  await first;
  expect(firstSignal.aborted).toBe(true);
  expect(sandbox.setDetail).toHaveBeenCalledTimes(1);
  expect(state.detail).toBe(second);
  expect(sandbox.setCurrentId).toHaveBeenCalledTimes(1);
  expect(sandbox.setCurrentId).toHaveBeenLastCalledWith(OFFICIAL_C);
  expect(sandbox.window.history.replaceState).toHaveBeenCalledTimes(1);
  expect(new URL(sandbox.window.location.href).searchParams.get('id')).toBe(OFFICIAL_C);
  expect(sandbox.sourceDetailsRef.current.has(`hongguo:${OFFICIAL_B}`)).toBe(false);
  expect(sandbox.sourceDetailsRef.current.get(`hongguo:${OFFICIAL_A}`).episodes).toHaveLength(102);
  expect(sandbox.sourceDetailsRef.current.get(`hongguo:${OFFICIAL_C}`).episodes).toHaveLength(96);
  expect(previews.find((item) => item.id === OFFICIAL_C).episodes).toHaveLength(1);
  expect(sandbox.setError).toHaveBeenCalledTimes(1);
  expect(sandbox.setError).toHaveBeenCalledWith(null);
});

test('unknown source selection never deletes records or commits a new source', async () => {
  const { switchSource, sandbox, state, official } = harness();
  await switchSource('missing', 'not-in-source-menu', 'unknown');
  expect(global.fetch).not.toHaveBeenCalled();
  expect(sandbox.deletePlayRecord).not.toHaveBeenCalled();
  expect(sandbox.deleteSkipConfig).not.toHaveBeenCalled();
  expect(sandbox.saveSkipConfig).not.toHaveBeenCalled();
  expect(sandbox.setDetail).not.toHaveBeenCalled();
  expect(state.detail).toBe(official);
  expect(sandbox.window.history.replaceState).not.toHaveBeenCalled();
  expect(sandbox.setError).toHaveBeenCalledWith('未找到匹配结果');
});

test('known hydrated detail remains selectable when absent from a refreshed preview list', async () => {
  const { switchSource, sandbox, state, official } = harness();
  sandbox.availableSources = [];
  state.sources = [];
  global.fetch.mockResolvedValueOnce(response(official));
  await switchSource('hongguo', OFFICIAL_A, official.title);
  expect(global.fetch).toHaveBeenCalledTimes(1);
  expect(sandbox.setDetail).toHaveBeenCalledWith(official);
  expect(state.sources).toEqual([official]);
});

test('real history-effect cleanup prevents a delayed old source record overwriting reset progress', async () => {
  const sandbox = historySandbox();
  const reading = deferred();
  sandbox.getAllPlayRecords.mockReturnValueOnce(reading.promise);
  const cleanup = historyEffectFromPage(sandbox)();
  expect(typeof cleanup).toBe('function');
  cleanup();
  reading.resolve({ [`hongguo+${OFFICIAL_A}`]: { index: 88, play_time: 999, desc: '舊季描述' } });
  await sandbox.pendingHistoryRead;
  expect(sandbox.setCurrentEpisodeIndex).not.toHaveBeenCalled();
  expect(sandbox.resumeTimeRef.current).toBe(0);
  expect(sandbox.setVideoDesc).not.toHaveBeenCalled();
  expect(sandbox.console.error).not.toHaveBeenCalled();
});

test('real season selection invalidates an old history read immediately before effect cleanup', async () => {
  const sandbox = seasonSandbox();
  const reading = deferred();
  sandbox.getAllPlayRecords.mockReturnValueOnce(reading.promise);
  const cleanup = historyEffectFromPage(sandbox)();
  seasonHandlerFromPage(sandbox)(OFFICIAL_B, '第二季');
  sandbox.setCurrentEpisodeIndex.mockClear();
  reading.resolve({ [`hongguo+${OFFICIAL_A}`]: { index: 88, play_time: 999, desc: '舊季描述' } });
  await sandbox.pendingHistoryRead;
  expect(sandbox.historyGenerationRef.current).toBe(1);
  expect(sandbox.resumeTimeRef.current).toBe(0);
  expect(sandbox.setCurrentEpisodeIndex).not.toHaveBeenCalled();
  expect(sandbox.setVideoDesc).not.toHaveBeenCalled();
  expect(sandbox.console.error).not.toHaveBeenCalled();
  cleanup();
});

test('a new season restores only its own saved episode and seek time', async () => {
  const sandbox = historySandbox(OFFICIAL_B);
  const records = Promise.resolve({
    [`hongguo+${OFFICIAL_A}`]: { index: 88, play_time: 999, desc: '第一季描述' },
    [`hongguo+${OFFICIAL_B}`]: { index: 3, play_time: 45, desc: '第二季描述' },
  });
  sandbox.historyGenerationRef.current = 1;
  sandbox.getAllPlayRecords.mockReturnValueOnce(records);
  const cleanup = historyEffectFromPage(sandbox)();
  await sandbox.pendingHistoryRead;
  expect(sandbox.setCurrentEpisodeIndex).toHaveBeenCalledTimes(1);
  expect(sandbox.setCurrentEpisodeIndex).toHaveBeenCalledWith(2);
  expect(sandbox.resumeTimeRef.current).toBe(45);
  expect(sandbox.setVideoDesc).toHaveBeenCalledWith('第二季描述');
  expect(sandbox.console.error).not.toHaveBeenCalled();
  cleanup();
});

test('a season without its own saved record never inherits another season progress', async () => {
  const sandbox = historySandbox(OFFICIAL_B);
  const records = Promise.resolve({
    [`hongguo+${OFFICIAL_A}`]: { index: 88, play_time: 999, desc: '第一季描述' },
  });
  sandbox.getAllPlayRecords.mockReturnValueOnce(records);
  const cleanup = historyEffectFromPage(sandbox)();
  await sandbox.pendingHistoryRead;
  expect(sandbox.setCurrentEpisodeIndex).not.toHaveBeenCalled();
  expect(sandbox.resumeTimeRef.current).toBe(0);
  expect(sandbox.setVideoDesc).not.toHaveBeenCalled();
  cleanup();
});

test('the real season handler aborts old work and resets episode, seek and source-specific state', () => {
  const sandbox = seasonSandbox();
  seasonHandlerFromPage(sandbox)(OFFICIAL_B, '官方第二部');
  expect(sandbox.historyGenerationRef.current).toBe(1);
  expect(sandbox.sourceSwitchAbortRef.current.signal.aborted).toBe(true);
  expect(sandbox.initAbortRef.current.signal.aborted).toBe(true);
  expect(sandbox.playerRef.current.pause).toHaveBeenCalledTimes(1);
  expect(sandbox.resumeTimeRef.current).toBe(0);
  expect(sandbox.pendingResumeTargetRef.current).toBe(null);
  expect(sandbox.setCurrentEpisodeIndex).toHaveBeenCalledWith(0);
  expect(sandbox.setDetail).toHaveBeenCalledWith(null);
  expect(sandbox.setVideoUrl).toHaveBeenCalledWith('');
  expect(sandbox.setOfficialSeasonContext).toHaveBeenCalledWith(null);
  expect(sandbox.setFavorited).toHaveBeenCalledWith(false);
  expect(sandbox.setSkipConfig).toHaveBeenCalledWith({ enable: false, intro_time: 0, outro_time: 0 });
  expect(sandbox.setError).toHaveBeenCalledWith(null);
  expect(sandbox.setLoading).toHaveBeenCalledWith(true);
  expect(sandbox.setIsVideoLoading).toHaveBeenCalledWith(true);
  expect(sandbox.router.push).toHaveBeenCalledTimes(1);
  const target = new URL(sandbox.router.push.mock.calls[0][0], 'https://tv.fishred.duckdns.org');
  expect(target.pathname).toBe('/play');
  expect([...target.searchParams.keys()]).toEqual(['source', 'id', 'title']);
  expect(target.searchParams.get('source')).toBe('hongguo');
  expect(target.searchParams.get('id')).toBe(OFFICIAL_B);
  expect(target.searchParams.get('title')).toBe('官方第二部');
  expect(target.searchParams.has('stitle')).toBe(false);
  expect(target.searchParams.has('episode')).toBe(false);
});
