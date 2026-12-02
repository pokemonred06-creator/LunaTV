/* global jest, test, expect, beforeEach, afterEach */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import ShortDramaPage from '@/app/short-drama/page';

let mockQuery = '';
const mockRouter = { push: jest.fn() };
jest.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
  useSearchParams: () => new URLSearchParams(mockQuery),
}));
jest.mock('@/components/PageLayout', () => ({ __esModule: true, default: ({ children }) => <main>{children}</main> }));
jest.mock('@/components/VideoCard', () => ({
  __esModule: true,
  default: ({ id, source, source_name, title }) => <a href={`/play?source=${source}&id=${id}`} data-source-name={source_name}>{title}</a>,
}));
jest.mock('@/components/LanguageProvider', () => ({ useLanguage: () => ({ convert: (label) => label }) }));

const originalFetch = global.fetch;
const originalObserver = global.IntersectionObserver;
const observers = [];
class FakeObserver {
  constructor(callback) { this.callback = callback; this.active = true; observers.push(this); }
  observe() {}
  disconnect() { this.active = false; }
  emit() { this.callback([{ isIntersecting: true }]); }
}
const item = (id, title) => ({ id, title, source: 'hongguo', source_name: '紅果短劇', poster: '', episodes: ['episode'], episodes_titles: ['第1集'], year: '' });
const first = item('7701935931787316286', '已核實聽花島作品');
const second = item('7512797350914444313', '另一部已核實作品');
const general = item('7692049770637954110', '其他短劇');
const filters = [
  { type: 'genre', label: '類型', options: [{ id: 'short_play', label: '真人劇' }, { id: 'comic_series', label: '漫劇' }] },
  { type: 'category_dim_theme', label: '主題', options: [{ id: 'cate_165', label: '懸疑' }] },
];
const page = (results, nextCursor, extra = {}) => ({ ok: true, json: async () => ({ results, hasMore: !!nextCursor, nextCursor, ...extra }) });
const deferred = () => { let resolve; const promise = new Promise((done) => { resolve = done; }); return { promise, resolve }; };
async function activeObserver() {
  let observer;
  await waitFor(() => { observer = [...observers].reverse().find((entry) => entry.active); expect(observer).toBeDefined(); });
  return observer;
}
beforeEach(() => {
  mockQuery = '';
  mockRouter.push.mockReset();
  observers.length = 0;
  global.IntersectionObserver = FakeObserver;
  global.fetch = jest.fn();
});
afterEach(() => { global.fetch = originalFetch; global.IntersectionObserver = originalObserver; });

test('scope chips open the curated collection while preserving committed search and clearing browse filters', async () => {
  mockQuery = 'q=家里&genre=comic_series&category_dim_theme=cate_165';
  fetch.mockResolvedValue(page([general]));
  render(<ShortDramaPage />);
  await screen.findByRole('link', { name: general.title });
  expect(screen.getByRole('button', { name: '全部短劇' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByRole('button', { name: '聽花島精選' }));
  expect(mockRouter.push).toHaveBeenCalledWith('/short-drama?collection=tinghuadao&q=%E5%AE%B6%E9%87%8C');
});

test('collection requests ignore incompatible URL browse filters and preserve real Hongguo playback identity', async () => {
  mockQuery = 'collection=tinghuadao&genre=comic_series&category_dim_theme=cate_165';
  fetch.mockResolvedValue(page([first], undefined, { filters, collection: { id: 'tinghuadao', verifiedCount: 12, complete: false } }));
  render(<ShortDramaPage />);
  const card = await screen.findByRole('link', { name: first.title });
  expect(fetch.mock.calls[0][0]).toBe('/api/hongguo?collection=tinghuadao');
  expect(card).toHaveAttribute('href', `/play?source=hongguo&id=${first.id}`);
  expect(card).toHaveAttribute('data-source-name', '紅果短劇');
  expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  expect(screen.queryByRole('group', { name: '類型' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: '聽花島精選' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByText(/並非完整官方目錄/)).toBeInTheDocument();
});

test('searching and returning to browse retain the collection scope', async () => {
  mockQuery = 'collection=tinghuadao&q=家里';
  fetch.mockResolvedValue(page([first]));
  render(<ShortDramaPage />);
  await screen.findByRole('link', { name: first.title });
  expect(screen.getByRole('searchbox', { name: '搜尋聽花島精選作品' })).toHaveValue('家里');
  expect(screen.queryByText(/搜尋涵蓋所有短劇/)).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: '太奶奶' } });
  fireEvent.submit(screen.getByRole('search'));
  expect(mockRouter.push).toHaveBeenLastCalledWith('/short-drama?collection=tinghuadao&q=%E5%A4%AA%E5%A5%B6%E5%A5%B6');
  fireEvent.click(screen.getByRole('button', { name: '返回瀏覽' }));
  expect(mockRouter.push).toHaveBeenLastCalledWith('/short-drama?collection=tinghuadao');
  fireEvent.click(screen.getByRole('button', { name: '全部短劇' }));
  expect(mockRouter.push).toHaveBeenLastCalledWith('/short-drama?q=%E5%AE%B6%E9%87%8C');
});

test('general browse still shows upstream categories and selected active scope is a no-op', async () => {
  mockQuery = 'genre=comic_series';
  fetch.mockResolvedValue(page([general], undefined, { filters }));
  render(<ShortDramaPage />);
  await screen.findByRole('link', { name: general.title });
  expect(screen.getByRole('combobox', { name: '主題' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '全部短劇' }));
  expect(mockRouter.push).not.toHaveBeenCalled();
});

test('collection context cancels old pagination and queued observers before loading collection cursors', async () => {
  const late = deferred();
  fetch.mockResolvedValueOnce(page([general], 'all-next')).mockImplementationOnce(() => late.promise).mockResolvedValueOnce(page([first], 'brand-next')).mockResolvedValueOnce(page([second]));
  const view = render(<ShortDramaPage />);
  await screen.findByRole('link', { name: general.title });
  const oldObserver = await activeObserver();
  act(() => oldObserver.emit());
  const oldSignal = fetch.mock.calls[1][1].signal;
  mockQuery = 'collection=tinghuadao';
  view.rerender(<ShortDramaPage />);
  await screen.findByRole('link', { name: first.title });
  expect(oldSignal.aborted).toBe(true);
  act(() => oldObserver.emit());
  expect(fetch).toHaveBeenCalledTimes(3);
  await act(async () => late.resolve(page([general], 'stale-next')));
  expect(screen.queryByRole('link', { name: general.title })).not.toBeInTheDocument();
  act(() => observers.filter((entry) => entry.active).at(-1).emit());
  await screen.findByRole('link', { name: second.title });
  expect(fetch.mock.calls[3][0]).toBe('/api/hongguo?collection=tinghuadao&cursor=brand-next');
});

test('collection pagination errors retry the same collection/query/cursor and retain existing cards', async () => {
  mockQuery = 'collection=tinghuadao&q=太奶';
  fetch.mockResolvedValueOnce(page([first], 'brand-next')).mockResolvedValueOnce({ ok: false, status: 502, json: async () => ({ error: '片單暫時無法載入' }) }).mockResolvedValueOnce(page([second]));
  render(<ShortDramaPage />);
  await screen.findByRole('link', { name: first.title });
  const observer = await activeObserver();
  act(() => observer.emit());
  await screen.findByRole('alert');
  expect(screen.getByRole('link', { name: first.title })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '重試' }));
  await screen.findByRole('link', { name: second.title });
  expect(fetch.mock.calls[1][0]).toBe(fetch.mock.calls[2][0]);
  const params = new URL(fetch.mock.calls[2][0], 'http://site.invalid').searchParams;
  expect(Object.fromEntries(params)).toEqual({ collection: 'tinghuadao', q: '太奶', cursor: 'brand-next' });
});

test.each(['collection=unknown', 'collection=', 'collection=tinghuadao&collection=other'])('invalid collection URL %s remains an explicit API error, not silent general browse', async (invalidQuery) => {
  mockQuery = invalidQuery;
  fetch.mockResolvedValue({ ok: false, status: 400, json: async () => ({ error: '無效的片單' }) });
  render(<ShortDramaPage />);
  expect(await screen.findByRole('alert')).toHaveTextContent('無效的片單');
  expect(fetch.mock.calls[0][0]).toBe('/api/hongguo?' + invalidQuery);
  expect(screen.queryByText(/並非完整官方目錄/)).not.toBeInTheDocument();
});

test('collection manual pagination stays available when IntersectionObserver is unsupported', async () => {
  global.IntersectionObserver = undefined;
  mockQuery = 'collection=tinghuadao';
  fetch.mockResolvedValueOnce(page([first], 'brand-next')).mockResolvedValueOnce(page([second]));
  render(<ShortDramaPage />);
  await screen.findByRole('link', { name: first.title });
  fireEvent.click(screen.getByRole('button', { name: '載入更多' }));
  await screen.findByRole('link', { name: second.title });
  expect(fetch.mock.calls[1][0]).toBe('/api/hongguo?collection=tinghuadao&cursor=brand-next');
});
