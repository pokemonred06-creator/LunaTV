/* global jest, test, expect, beforeEach, afterEach */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import MobileBottomNav from '@/components/MobileBottomNav';
import Sidebar from '@/components/Sidebar';

import ShortDramaPage from '@/app/short-drama/page';

let mockQuery = '';
const mockPush = jest.fn();
const mockRouter = { push: mockPush };

jest.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
  useSearchParams: () => new URLSearchParams(mockQuery),
  usePathname: () => '/short-drama',
}));
jest.mock('next/link', () => ({
  __esModule: true,
  default: ({ children, ...props }) => <a {...props}>{children}</a>,
}));
jest.mock('@/components/PageLayout', () => ({
  __esModule: true,
  default: ({ children }) => <main>{children}</main>,
}));
jest.mock('@/components/VideoCard', () => ({
  __esModule: true,
  default: ({ id, source, source_name, title }) => (
    <div>
      <a href={`/play?source=${source}&id=${id}`}>{title}</a>
      <span>{source_name}</span>
    </div>
  ),
}));
jest.mock('@/components/LanguageProvider', () => ({
  useLanguage: () => ({ convert: (label) => label.replace('劇', '剧') }),
}));
jest.mock('@/components/SiteProvider', () => ({
  useSite: () => ({ siteName: 'LunaTV' }),
}));

const originalFetch = global.fetch;
const drama = (id, title) => ({
  id,
  title,
  source: 'hongguo',
  source_name: '紅果短劇',
  poster: 'https://example.com/cover.jpg',
  episodes: ['/api/hongguo/media/123/456.mp4'],
  episodes_titles: ['第1集'],
  year: '',
});
const page = (results, nextCursor, filters) => ({
  ok: true,
  json: async () => ({
    results,
    hasMore: Boolean(nextCursor),
    nextCursor,
    filters,
  }),
});
const filterPanel = [
  {
    type: 'genre',
    label: '体裁',
    options: [
      { id: 'short_play', label: '真人' },
      { id: 'comic_series', label: '漫剧' },
      { id: 'ai_series', label: 'AI剧' },
    ],
  },
  {
    type: 'category_dim_theme',
    label: '主题',
    options: [
      { id: 'cate_165', label: '悬疑' },
      { id: 'cate_10', label: '都市' },
    ],
  },
  {
    type: 'category_dim_role',
    label: '设定',
    options: [{ id: 'cate_36', label: '重生' }],
  },
  {
    type: 'category_dim_epoch',
    label: '背景',
    options: [{ id: 'cate_758', label: '古代' }],
  },
  {
    type: 'sort',
    label: '推荐',
    options: [
      { id: 'hot_score', label: '推荐' },
      { id: 'online_time', label: '最新' },
    ],
  },
  {
    type: 'gender',
    label: '受众',
    options: [
      { id: '1', label: '男频' },
      { id: '0', label: '女频' },
    ],
  },
  {
    type: 'online_time',
    label: '时间',
    options: [{ id: 'days_7', label: '7天内' }],
  },
  {
    type: 'creation_status',
    label: '状态',
    options: [{ id: 'creation_status_0', label: '已完结' }],
  },
];

beforeEach(() => {
  mockQuery = '';
  mockPush.mockReset();
  global.fetch = jest.fn();
  localStorage.clear();
});

afterEach(() => {
  global.fetch = originalFetch;
});

test('shows literal 短劇 navigation in desktop and mobile even in simplified language', () => {
  render(
    <>
      <Sidebar activePath='/short-drama' />
      <MobileBottomNav activePath='/short-drama' />
    </>,
  );
  const links = screen.getAllByRole('link', { name: '短劇' });
  expect(links).toHaveLength(2);
  for (const link of links)
    expect(link).toHaveAttribute('href', '/short-drama');
});

test('browses without media resolution and appends deduplicated string IDs', async () => {
  const first = drama('7692049770637954110', '第一部短劇');
  const second = drama('7692049770637954111', '第二部短劇');
  fetch
    .mockResolvedValueOnce(page([first], 'next-page'))
    .mockResolvedValueOnce(page([first, second]));
  render(<ShortDramaPage />);
  expect(
    await screen.findByRole('link', { name: first.title }),
  ).toHaveAttribute('href', '/play?source=hongguo&id=7692049770637954110');
  fireEvent.click(screen.getByRole('button', { name: '載入更多' }));
  await screen.findByRole('link', { name: second.title });
  expect(screen.getAllByRole('link', { name: first.title })).toHaveLength(1);
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    '/api/hongguo?',
    '/api/hongguo?cursor=next-page',
  ]);
  expect(fetch.mock.calls[0][1]).toMatchObject({
    credentials: 'same-origin',
    cache: 'no-store',
  });
  expect(
    screen.queryByRole('button', { name: '載入更多' }),
  ).not.toBeInTheDocument();
});

test('submits Enter searches into the URL and restores URL search state', async () => {
  mockQuery = 'q=%E8%A5%BF%E9%81%8A';
  fetch.mockResolvedValue(page([]));
  render(<ShortDramaPage />);
  const input = screen.getByRole('searchbox', { name: '搜尋短劇' });
  expect(input).toHaveValue('西遊');
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  expect(fetch.mock.calls[0][0]).toBe(
    '/api/search?q=%E8%A5%BF%E9%81%8A&scope=short-drama',
  );
  fireEvent.change(input, { target: { value: ' 新劇 ' } });
  fireEvent.submit(screen.getByRole('search'));
  expect(mockPush).toHaveBeenCalledWith('/short-drama?q=%E6%96%B0%E5%8A%87');
  fireEvent.click(screen.getByRole('button', { name: '返回瀏覽' }));
  expect(mockPush).toHaveBeenLastCalledWith('/short-drama');
});

test('keeps existing cards on pagination errors and retries the same cursor', async () => {
  const first = drama('7692049770637954110', '保留的短劇');
  const second = drama('7692049770637954111', '下一頁短劇');
  fetch
    .mockResolvedValueOnce(page([first], 'retry-this-page'))
    .mockResolvedValueOnce({
      ok: false,
      status: 503,
      json: async () => ({ error: '來源暫時不可用' }),
    })
    .mockResolvedValueOnce(page([second]));
  render(<ShortDramaPage />);
  await screen.findByRole('link', { name: first.title });
  fireEvent.click(screen.getByRole('button', { name: '載入更多' }));
  await screen.findByRole('alert');
  expect(screen.getByRole('link', { name: first.title })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '重試' }));
  await screen.findByRole('link', { name: second.title });
  expect(fetch.mock.calls[1][0]).toBe(fetch.mock.calls[2][0]);
});

test('aborts old query requests and ignores stale responses after URL navigation', async () => {
  let resolveOld;
  fetch.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        resolveOld = resolve;
      }),
  );
  const view = render(<ShortDramaPage />);
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
  const oldSignal = fetch.mock.calls[0][1].signal;
  mockQuery = 'q=new';
  fetch.mockResolvedValueOnce(page([drama('123', '新搜尋結果')]));
  view.rerender(<ShortDramaPage />);
  await screen.findByRole('link', { name: '新搜尋結果' });
  expect(oldSignal.aborted).toBe(true);
  resolveOld(page([drama('456', '過期結果')]));
  await waitFor(() =>
    expect(screen.queryByText('過期結果')).not.toBeInTheDocument(),
  );
});

test('renders official subcategory options and restores their URL selections', async () => {
  mockQuery = 'category_dim_theme=cate_165&gender=1&sort=online_time';
  fetch.mockResolvedValue(page([], undefined, filterPanel));
  render(<ShortDramaPage />);
  expect(await screen.findByRole('combobox', { name: '主題' })).toHaveValue(
    'cate_165',
  );
  expect(screen.getByRole('combobox', { name: '受眾' })).toHaveValue('1');
  expect(screen.getByRole('combobox', { name: '排序' })).toHaveValue(
    'online_time',
  );
  expect(screen.getByRole('button', { name: '真人' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(screen.getByRole('option', { name: '悬疑' })).toHaveValue('cate_165');
  expect(fetch.mock.calls[0][0]).toBe(
    '/api/hongguo?category_dim_theme=cate_165&sort=online_time&gender=1',
  );
  fireEvent.change(screen.getByRole('combobox', { name: '主題' }), {
    target: { value: 'cate_10' },
  });
  expect(mockPush).toHaveBeenLastCalledWith(
    '/short-drama?category_dim_theme=cate_10&sort=online_time&gender=1',
  );
});

test('filtered pagination keeps selections and selector options even when a later page omits them', async () => {
  mockQuery = 'category_dim_theme=cate_165&gender=0';
  fetch
    .mockResolvedValueOnce(
      page([drama('123', '第一頁')], 'filtered-next', filterPanel),
    )
    .mockResolvedValueOnce(page([drama('456', '下一頁')]));
  render(<ShortDramaPage />);
  await screen.findByRole('link', { name: '第一頁' });
  fireEvent.click(screen.getByRole('button', { name: '載入更多' }));
  await screen.findByRole('link', { name: '下一頁' });
  expect(fetch.mock.calls[1][0]).toBe(
    '/api/hongguo?category_dim_theme=cate_165&gender=0&cursor=filtered-next',
  );
  expect(screen.getByRole('combobox', { name: '主題' })).toHaveValue(
    'cate_165',
  );
  expect(screen.getByRole('combobox', { name: '受眾' })).toHaveValue('0');
});

test('genre selection clears incompatible subcategories but preserves independent controls', async () => {
  mockQuery =
    'category_dim_theme=cate_165&category_dim_role=cate_36&category_dim_epoch=cate_758&sort=online_time&gender=1&online_time=days_7&creation_status=creation_status_0';
  fetch.mockResolvedValue(page([], undefined, filterPanel));
  render(<ShortDramaPage />);
  fireEvent.click(await screen.findByRole('button', { name: '漫剧' }));
  expect(mockPush).toHaveBeenLastCalledWith(
    '/short-drama?genre=comic_series&sort=online_time&gender=1&online_time=days_7',
  );
});

test('explicit all-genres selection remains distinct from the default short_play genre', async () => {
  mockQuery = 'genre=';
  fetch.mockResolvedValue(page([], undefined, filterPanel));
  render(<ShortDramaPage />);
  expect(await screen.findByRole('button', { name: '全部' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(fetch.mock.calls[0][0]).toBe('/api/hongguo?genre=');
  fireEvent.click(screen.getByRole('button', { name: '真人' }));
  expect(mockPush).toHaveBeenLastCalledWith('/short-drama');
});

test('keyword search spans providers and never silently applies URL browse filters', async () => {
  mockQuery = 'q=都市&category_dim_theme=cate_165';
  fetch.mockResolvedValue(
    page(
      [
        {
          ...drama('75841', 'U酷獨家測試'),
          source: 'uku',
          source_name: 'U酷资源',
        },
        {
          ...drama('110485', '優質測試'),
          source: 'youzhi',
          source_name: '优质资源',
        },
      ],
      undefined,
      filterPanel,
    ),
  );
  render(<ShortDramaPage />);
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
  expect(fetch.mock.calls[0][0]).toBe(
    '/api/search?q=%E9%83%BD%E5%B8%82&scope=short-drama',
  );
  expect(
    await screen.findByRole('link', { name: 'U酷獨家測試' }),
  ).toHaveAttribute('href', '/play?source=uku&id=75841');
  expect(await screen.findByRole('link', { name: '優質測試' })).toHaveAttribute(
    'href',
    '/play?source=youzhi&id=110485',
  );
  expect(screen.getByText('U酷资源')).toBeInTheDocument();
  expect(screen.getByText('优质资源')).toBeInTheDocument();
  expect(
    screen.queryByRole('region', { name: '短劇分類' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('combobox', { name: '主題' }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByText(/關鍵字搜尋涵蓋可用來源，不套用分類篩選/),
  ).toBeInTheDocument();
});

test('URL category navigation cancels stale requests and resets the old result set', async () => {
  let resolveOld;
  fetch.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        resolveOld = resolve;
      }),
  );
  const view = render(<ShortDramaPage />);
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
  const oldSignal = fetch.mock.calls[0][1].signal;
  mockQuery = 'category_dim_role=cate_36';
  fetch.mockResolvedValueOnce(
    page([drama('123', '重生分類')], undefined, filterPanel),
  );
  view.rerender(<ShortDramaPage />);
  await screen.findByRole('link', { name: '重生分類' });
  expect(oldSignal.aborted).toBe(true);
  expect(fetch.mock.calls[1][0]).toBe('/api/hongguo?category_dim_role=cate_36');
  resolveOld(page([drama('456', '舊分類')], 'old-next', filterPanel));
  await waitFor(() =>
    expect(screen.queryByText('舊分類')).not.toBeInTheDocument(),
  );
  expect(
    screen.queryByRole('button', { name: '載入更多' }),
  ).not.toBeInTheDocument();
});

test('reset category controls returns to the default browse route', async () => {
  mockQuery = 'category_dim_theme=cate_165';
  fetch.mockResolvedValue(page([], undefined, filterPanel));
  render(<ShortDramaPage />);
  fireEvent.click(await screen.findByRole('button', { name: '重設分類' }));
  expect(mockPush).toHaveBeenLastCalledWith('/short-drama');
});

test('a failed genre navigation does not leave old genre-specific selectors active', async () => {
  fetch.mockResolvedValueOnce(page([], undefined, filterPanel));
  const view = render(<ShortDramaPage />);
  await screen.findByRole('combobox', { name: '主題' });
  mockQuery = 'genre=comic_series';
  fetch.mockResolvedValueOnce({
    ok: false,
    status: 502,
    json: async () => ({ error: '分類暫時不可用' }),
  });
  view.rerender(<ShortDramaPage />);
  await screen.findByRole('alert');
  expect(
    screen.queryByRole('combobox', { name: '主題' }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: '漫剧' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  fetch.mockResolvedValueOnce(page([], undefined, filterPanel));
  fireEvent.click(screen.getByRole('button', { name: '重試' }));
  await screen.findByRole('combobox', { name: '主題' });
  expect(fetch.mock.calls[2][0]).toBe('/api/hongguo?genre=comic_series');
});
