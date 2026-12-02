/* global jest, test, expect, beforeEach, afterEach */
import { act, fireEvent, render, screen, within } from '@testing-library/react';

import ShortDramaPage from '@/app/short-drama/page';

let mockQuery = '';
const mockPush = jest.fn();
const mockRouter = { push: mockPush };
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
  default: ({ title }) => <div>{title}</div>,
}));
jest.mock('@/components/LanguageProvider', () => ({
  useLanguage: () => ({ convert: (value) => value }),
}));

const originalFetch = global.fetch;
const originalMatchMedia = window.matchMedia;
const listeners = new Set();
let mobile = true;
const filters = [
  {
    type: 'genre',
    label: '體裁',
    options: [
      { id: 'short_play', label: '真人劇' },
      { id: 'comic_series', label: '漫劇' },
      { id: 'ai_series', label: 'AI劇' },
    ],
  },
  {
    type: 'category_dim_theme',
    label: '主題',
    options: Array.from({ length: 8 }, (_, i) => ({
      id: `cate_${i + 10}`,
      label: `主題${i + 1}`,
    })),
  },
  {
    type: 'category_dim_role',
    label: '設定',
    options: [{ id: 'cate_36', label: '重生' }],
  },
  {
    type: 'sort',
    label: '排序',
    options: [
      { id: 'hot_score', label: '推薦' },
      { id: 'online_time', label: '最新' },
    ],
  },
];

beforeEach(() => {
  mockQuery = '';
  mobile = true;
  listeners.clear();
  mockPush.mockReset();
  window.matchMedia = jest.fn(() => ({
    matches: mobile,
    addEventListener: (_event, listener) => listeners.add(listener),
    removeEventListener: (_event, listener) => listeners.delete(listener),
  }));
  global.fetch = jest.fn(async () => ({
    ok: true,
    json: async () => ({ results: [], hasMore: false, filters }),
  }));
});
afterEach(() => {
  global.fetch = originalFetch;
  window.matchMedia = originalMatchMedia;
});

test('mobile offers a filter sheet instead of the desktop dropdown wall', async () => {
  render(<ShortDramaPage />);
  expect(
    await screen.findByRole('button', { name: '開啟篩選' }),
  ).toBeInTheDocument();
  expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
});

test('stale selected taxonomy never exposes a raw cate ID as its label', async () => {
  mockQuery = 'category_dim_theme=cate_751';
  render(<ShortDramaPage />);
  await screen.findByRole('button', { name: '開啟篩選' });
  expect(screen.queryByText(/cate_751/)).not.toBeInTheDocument();
  expect(screen.getByText(/已失效，請重選/)).toBeInTheDocument();
});

test('a changed filter context exposes current choices and an explicit reset, not an empty result', async () => {
  mockQuery = 'category_dim_theme=cate_751';
  global.fetch.mockResolvedValue({ok:false,status:409,json:async()=>({error:'分類選項已更新，請重新選擇。',code:'FILTER_CONTEXT_CHANGED',filters})});
  render(<ShortDramaPage />);
  expect(await screen.findByRole('alert')).toHaveTextContent('分類選項已更新');
  fireEvent.click(screen.getByRole('button',{name:'清除失效篩選'}));
  expect(mockPush).toHaveBeenCalledWith('/short-drama');
  expect(screen.queryByText('目前沒有可顯示的短劇。')).not.toBeInTheDocument();
});

test('mobile genre chips keep independent filters and reset genre-dependent subcategories', async () => {
  mockQuery =
    'category_dim_theme=cate_10&category_dim_role=cate_36&sort=online_time';
  render(<ShortDramaPage />);
  fireEvent.click(await screen.findByRole('button', { name: '漫劇' }));
  expect(mockPush).toHaveBeenCalledTimes(1);
  expect(mockPush).toHaveBeenCalledWith(
    '/short-drama?genre=comic_series&sort=online_time',
  );
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('quick theme chips use official IDs while preserving other URL selections', async () => {
  mockQuery = 'gender=1';
  render(<ShortDramaPage />);
  fireEvent.click(await screen.findByRole('button', { name: '主題2' }));
  expect(mockPush).toHaveBeenCalledWith(
    '/short-drama?category_dim_theme=cate_11&gender=1',
  );
});

test('mobile sheet drafts are local and Apply navigates exactly once', async () => {
  mockQuery = 'genre=comic_series';
  render(<ShortDramaPage />);
  fireEvent.click(await screen.findByRole('button', { name: '更多主題' }));
  const sheet = within(screen.getByRole('dialog', { name: '篩選短劇' }));
  fireEvent.click(sheet.getByRole('button', { name: '主題8' }));
  expect(mockPush).not.toHaveBeenCalled();
  expect(fetch).toHaveBeenCalledTimes(1);
  fireEvent.click(sheet.getByRole('button', { name: '套用篩選' }));
  expect(mockPush).toHaveBeenCalledTimes(1);
  expect(mockPush).toHaveBeenCalledWith(
    '/short-drama?genre=comic_series&category_dim_theme=cate_17',
  );
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('Cancel discards sheet drafts without routing or fetching', async () => {
  render(<ShortDramaPage />);
  fireEvent.click(await screen.findByRole('button', { name: '開啟篩選' }));
  const sheet = within(screen.getByRole('dialog', { name: '篩選短劇' }));
  fireEvent.click(sheet.getByRole('button', { name: '主題3' }));
  fireEvent.click(sheet.getByRole('button', { name: '取消' }));
  expect(mockPush).not.toHaveBeenCalled();
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('changing to desktop unmounts the sheet and restores body styles without fetching', async () => {
  const originalOverflow = document.body.style.overflow;
  render(<ShortDramaPage />);
  fireEvent.click(await screen.findByRole('button', { name: '開啟篩選' }));
  expect(document.body.style.overflow).toBe('hidden');
  act(() => {
    mobile = false;
    for (const listener of listeners) listener();
  });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: '開啟篩選' }),
  ).not.toBeInTheDocument();
  expect(
    await screen.findByRole('combobox', { name: '主題' }),
  ).toBeInTheDocument();
  expect(document.body.style.overflow).toBe(originalOverflow);
  expect(mockPush).not.toHaveBeenCalled();
  expect(fetch).toHaveBeenCalledTimes(1);
});
