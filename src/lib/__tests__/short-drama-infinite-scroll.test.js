/* global jest, test, expect, beforeEach, afterEach */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import ShortDramaPage from '@/app/short-drama/page';

let mockQuery = '';
const mockRouter = { push: jest.fn() };
jest.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
  useSearchParams: () => new URLSearchParams(mockQuery),
}));
jest.mock('@/components/PageLayout', () => ({
  __esModule: true,
  default: ({ children }) => <main>{children}</main>,
}));
jest.mock('@/components/VideoCard', () => ({
  __esModule: true,
  default: ({ id, title }) => <a href={`/play?id=${id}`}>{title}</a>,
}));
jest.mock('@/components/LanguageProvider', () => ({
  useLanguage: () => ({ convert: (label) => label }),
}));

const originalFetch = global.fetch;
const originalObserver = global.IntersectionObserver;
const observers = [];
class FakeObserver {
  constructor(callback, options) {
    this.callback = callback;
    this.options = options;
    this.targets = new Set();
    this.disconnected = false;
    observers.push(this);
  }
  observe(target) { this.targets.add(target); }
  unobserve(target) { this.targets.delete(target); }
  disconnect() { this.disconnected = true; this.targets.clear(); }
  emit(isIntersecting = true) {
    // Also supports already-queued callbacks after disconnect/unmount.
    this.callback([{ isIntersecting, target: [...this.targets][0] }], this);
  }
}
const drama = (id, title) => ({
  id, title, source: 'hongguo', source_name: '紅果短劇', poster: '',
  episodes: ['/api/hongguo/media/123/456.mp4'], episodes_titles: ['第1集'], year: '',
});
const first = drama('7692049770637954110', '第一頁短劇');
const second = drama('7692049770637954111', '第二頁短劇');
const fresh = drama('7692049770637954112', '新的分類短劇');
const page = (results, nextCursor) => ({
  ok: true,
  json: async () => ({ results, hasMore: !!nextCursor, nextCursor }),
});
function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}
async function activeObserver() {
  let observer;
  await waitFor(() => {
    observer = [...observers].reverse().find((item) => !item.disconnected && item.targets.size);
    expect(observer).toBeDefined();
  });
  return observer;
}
beforeEach(() => {
  mockQuery = '';
  observers.length = 0;
  mockRouter.push.mockReset();
  global.IntersectionObserver = FakeObserver;
  global.fetch = jest.fn();
});
afterEach(() => {
  global.fetch = originalFetch;
  global.IntersectionObserver = originalObserver;
});

test('the bottom sentinel automatically requests the next cursor without tapping Load More', async () => {
  fetch.mockResolvedValueOnce(page([first], 'cursor-2')).mockResolvedValueOnce(page([second]));
  render(<ShortDramaPage />);
  await screen.findByRole('link', { name: first.title });
  const observer = await activeObserver();
  expect(observer.options).toMatchObject({ rootMargin: '300px', threshold: 0 });
  act(() => observer.emit(false));
  expect(fetch).toHaveBeenCalledTimes(1);
  act(() => observer.emit());
  await screen.findByRole('link', { name: second.title });
  expect(fetch.mock.calls.map(([url]) => url)).toEqual(['/api/hongguo?', '/api/hongguo?cursor=cursor-2']);
  expect(screen.getByRole('link', { name: first.title })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '載入更多' })).not.toBeInTheDocument();
});

test('repeated queued observer entries and a button click cannot duplicate or abort pagination', async () => {
  const pending = deferred();
  fetch.mockResolvedValueOnce(page([first], 'cursor-2')).mockImplementationOnce(() => pending.promise);
  render(<ShortDramaPage />);
  await screen.findByRole('link', { name: first.title });
  const observer = await activeObserver();
  act(() => { observer.emit(); observer.emit(); observer.emit(); });
  expect(fetch).toHaveBeenCalledTimes(2);
  const signal = fetch.mock.calls[1][1].signal;
  fireEvent.click(screen.getByRole('button', { name: '正在載入…' }));
  act(() => observer.emit());
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(signal.aborted).toBe(false);
  await act(async () => pending.resolve(page([second])));
  await screen.findByRole('link', { name: second.title });
});

test.each(['q=new', 'genre=comic_series'])('URL context %s disconnects old callbacks and ignores old pagination results', async (nextQuery) => {
  const oldPage = deferred();
  fetch.mockResolvedValueOnce(page([first], 'old-cursor')).mockImplementationOnce(() => oldPage.promise).mockResolvedValueOnce(page([fresh], 'fresh-cursor')).mockResolvedValueOnce(page([second]));
  const view = render(<ShortDramaPage />);
  await screen.findByRole('link', { name: first.title });
  const oldObserver = await activeObserver();
  act(() => oldObserver.emit());
  expect(fetch).toHaveBeenCalledTimes(2);
  const oldSignal = fetch.mock.calls[1][1].signal;
  mockQuery = nextQuery;
  view.rerender(<ShortDramaPage />);
  await screen.findByRole('link', { name: fresh.title });
  expect(oldSignal.aborted).toBe(true);
  expect(oldObserver.disconnected).toBe(true);
  act(() => oldObserver.emit());
  expect(fetch).toHaveBeenCalledTimes(3);
  await act(async () => oldPage.resolve(page([drama('999', '過期短劇')], 'stale-next')));
  expect(screen.queryByText('過期短劇')).not.toBeInTheDocument();
  const currentObserver = await activeObserver();
  act(() => currentObserver.emit());
  await screen.findByRole('link', { name: second.title });
  const query = new URL(fetch.mock.calls[3][0], 'http://site.invalid').searchParams;
  expect(query.get('cursor')).toBe('fresh-cursor');
  expect(query.get(nextQuery.startsWith('q=') ? 'q' : 'genre')).toBe(nextQuery.split('=')[1]);
});

test('pagination error preserves cards and pauses automatic retries until explicit Retry on the same cursor', async () => {
  fetch.mockResolvedValueOnce(page([first], 'retry-cursor')).mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({ error: '暫時無法載入' }) }).mockResolvedValueOnce(page([second]));
  render(<ShortDramaPage />);
  await screen.findByRole('link', { name: first.title });
  const observer = await activeObserver();
  act(() => observer.emit());
  await screen.findByRole('alert');
  expect(screen.getByRole('link', { name: first.title })).toBeInTheDocument();
  act(() => { observer.emit(); observer.emit(); });
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(observer.disconnected).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: '重試' }));
  await screen.findByRole('link', { name: second.title });
  expect(fetch.mock.calls[1][0]).toBe(fetch.mock.calls[2][0]);
});

test.each([undefined, 'cursor-2'])('exhausted or nonadvancing cursor %s stops automatic pagination', async (nextCursor) => {
  fetch.mockResolvedValueOnce(page([first], 'cursor-2')).mockResolvedValueOnce(page([second], nextCursor));
  render(<ShortDramaPage />);
  await screen.findByRole('link', { name: first.title });
  const observer = await activeObserver();
  act(() => observer.emit());
  await screen.findByRole('link', { name: second.title });
  act(() => observer.emit());
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole('button', { name: '載入更多' })).not.toBeInTheDocument();
  expect(observers.filter((item) => !item.disconnected && item.targets.size)).toHaveLength(0);
});

test('unsupported IntersectionObserver retains working manual pagination', async () => {
  global.IntersectionObserver = undefined;
  fetch.mockResolvedValueOnce(page([first], 'manual-cursor')).mockResolvedValueOnce(page([second]));
  render(<ShortDramaPage />);
  await screen.findByRole('link', { name: first.title });
  expect(observers).toHaveLength(0);
  fireEvent.click(screen.getByRole('button', { name: '載入更多' }));
  await screen.findByRole('link', { name: second.title });
  expect(fetch.mock.calls[1][0]).toBe('/api/hongguo?cursor=manual-cursor');
});

test('unmount disconnects the observer, aborts pagination, and rejects queued callbacks', async () => {
  const pending = deferred();
  fetch.mockResolvedValueOnce(page([first], 'cursor-2')).mockImplementationOnce(() => pending.promise);
  const view = render(<ShortDramaPage />);
  await screen.findByRole('link', { name: first.title });
  const observer = await activeObserver();
  act(() => observer.emit());
  expect(fetch).toHaveBeenCalledTimes(2);
  const signal = fetch.mock.calls[1][1].signal;
  view.unmount();
  expect(signal.aborted).toBe(true);
  expect(observer.disconnected).toBe(true);
  act(() => observer.emit());
  expect(fetch).toHaveBeenCalledTimes(2);
  await act(async () => pending.resolve(page([second])));
});

test.each([{ results: [] }, { results: [first] }])('empty or duplicate-only next page %j pauses auto-chaining while retaining the button fallback', async ({ results }) => {
  fetch.mockResolvedValueOnce(page([first], 'cursor-2')).mockResolvedValueOnce(page(results, 'cursor-3')).mockResolvedValueOnce(page([second]));
  render(<ShortDramaPage />);
  await screen.findByRole('link', { name: first.title });
  const observer = await activeObserver();
  act(() => observer.emit());
  await waitFor(() => expect(screen.getByRole('button', { name: '載入更多' })).toBeEnabled());
  act(() => { for (const item of observers) item.emit(); });
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(screen.getAllByRole('link', { name: first.title })).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: '載入更多' }));
  await screen.findByRole('link', { name: second.title });
  expect(fetch.mock.calls[2][0]).toBe('/api/hongguo?cursor=cursor-3');
});

test('a completed old observer cannot reuse its cursor after the next page is committed', async () => {
  fetch.mockResolvedValueOnce(page([first], 'cursor-2')).mockResolvedValueOnce(page([second], 'cursor-3')).mockResolvedValueOnce(page([fresh]));
  render(<ShortDramaPage />);
  await screen.findByRole('link', { name: first.title });
  const oldObserver = await activeObserver();
  act(() => oldObserver.emit());
  await screen.findByRole('link', { name: second.title });
  expect(oldObserver.disconnected).toBe(true);
  act(() => oldObserver.emit());
  expect(fetch).toHaveBeenCalledTimes(2);
  const currentObserver = await activeObserver();
  expect(currentObserver).not.toBe(oldObserver);
  act(() => currentObserver.emit());
  await screen.findByRole('link', { name: fresh.title });
  expect(fetch.mock.calls[2][0]).toBe('/api/hongguo?cursor=cursor-3');
});

test('manual advance past an empty page resumes automatic loading after a normal append', async () => {
  fetch.mockResolvedValueOnce(page([first], 'cursor-2')).mockResolvedValueOnce(page([], 'cursor-3')).mockResolvedValueOnce(page([second], 'cursor-4')).mockResolvedValueOnce(page([fresh]));
  render(<ShortDramaPage />);
  await screen.findByRole('link', { name: first.title });
  const oldObserver = await activeObserver();
  act(() => oldObserver.emit());
  await waitFor(() => expect(screen.getByRole('button', { name: '載入更多' })).toBeEnabled());
  expect(observers.filter((item) => !item.disconnected && item.targets.size)).toHaveLength(0);
  fireEvent.click(screen.getByRole('button', { name: '載入更多' }));
  await screen.findByRole('link', { name: second.title });
  const resumed = await activeObserver();
  act(() => resumed.emit());
  await screen.findByRole('link', { name: fresh.title });
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    '/api/hongguo?', '/api/hongguo?cursor=cursor-2', '/api/hongguo?cursor=cursor-3', '/api/hongguo?cursor=cursor-4',
  ]);
});
