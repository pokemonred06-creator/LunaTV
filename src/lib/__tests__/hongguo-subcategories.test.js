/** @jest-environment node */
/* global jest, test, expect, beforeEach, afterEach */
import {
  browseHongguo,
  normalizeHongguoFilters,
  validHongguoFilter,
} from '@/lib/hongguo';

jest.mock('server-only', () => ({}));

const series = '7399999999999999999';
const secondSeries = '7388888888888888888';
const originalFetch = global.fetch;
const originalOrigin = process.env.HONGGUO_CORE_URL;
const drama = (id = series) => ({
  series_id: id,
  title: '官方分類 fixture',
  vid_list: ['7499999999999999999'],
});
const response = (data = {}) => new Response(JSON.stringify({
  ok: true,
  data: { items: [drama()], has_more: false, ...data },
}), { headers: { 'Content-Type': 'application/json' } });
const cursor = (data) => Buffer.from(JSON.stringify(data)).toString('base64url');
const lastRequest = () => new URL(global.fetch.mock.calls.at(-1)[0]);

beforeEach(() => {
  process.env.HONGGUO_CORE_URL = 'http://127.0.0.1:18797';
  global.fetch = jest.fn();
});
afterEach(() => {
  global.fetch = originalFetch;
  if (originalOrigin === undefined) delete process.env.HONGGUO_CORE_URL;
  else process.env.HONGGUO_CORE_URL = originalOrigin;
});

test('normalizes implicit defaults while preserving explicit all-genre semantics', () => {
  expect(normalizeHongguoFilters()).toEqual({});
  expect(normalizeHongguoFilters({ genre: 'short_play', sort: 'hot_score', gender: '', category_dim_theme: '' })).toEqual({});
  expect(normalizeHongguoFilters({ genre: '', category_dim_theme: 'cate_165', gender: '1' })).toEqual({
    genre: '', category_dim_theme: 'cate_165', gender: '1',
  });
});

test.each([
  ['genre', 'short_play'], ['genre', 'comic_series'], ['genre', 'ai_series'], ['genre', ''],
  ['category_dim_theme', 'cate_165'], ['category_dim_role', 'cate_36'], ['category_dim_epoch', 'cate_758'],
  ['sort', 'hot_score'], ['sort', 'online_time'], ['sort', 'hot_collect'],
  ['gender', '0'], ['gender', '1'], ['online_time', 'days_7'], ['online_time', 'days_90'],
  ['creation_status', 'creation_status_0'], ['creation_status', 'creation_status_1'],
])('recognizes official filter %s=%s', (key, value) => {
  expect(validHongguoFilter(key, value)).toBe(true);
});

test.each([
  ['genre', 'film'], ['category_dim_theme', 'https://external.invalid'],
  ['category_dim_role', 'cate_-1'], ['category_dim_epoch', 'cate_123456789'],
  ['sort', 'best'], ['gender', '2'], ['online_time', 'days_365'],
  ['creation_status', 'creation_status_99'], ['url', 'https://external.invalid'],
  ['category_dim_theme', 165], ['genre', null],
])('rejects unknown/malformed filter %s=%s before any fetch', async (key, value) => {
  expect(validHongguoFilter(key, value)).toBe(false);
  await expect(browseHongguo({ filters: { [key]: value } })).rejects.toMatchObject({ status: 400 });
  expect(global.fetch).not.toHaveBeenCalled();
});

test('first browse requests official selector rows with the default real-drama scene', async () => {
  global.fetch.mockResolvedValueOnce(response());
  await browseHongguo();
  const url = lastRequest();
  expect(url.origin).toBe('http://127.0.0.1:18797');
  expect(url.pathname).toBe('/api/v1/category');
  expect(url.searchParams.get('selectors')).toBe('1');
  expect(url.searchParams.get('path')).toBe('/category/real-drama');
  expect(url.searchParams.get('offset')).toBe('0');
  expect(url.searchParams.has('genre')).toBe(false);
  expect(url.searchParams.has('sort')).toBe(false);
});

test.each([
  ['comic_series', '/category/comic-drama'], ['ai_series', '/category/ai-drama'],
])('keeps %s request scene consistent with the selected genre', async (genre, path) => {
  global.fetch.mockResolvedValueOnce(response());
  await browseHongguo({ filters: { genre } });
  expect(lastRequest().searchParams.get('genre')).toBe(genre);
  expect(lastRequest().searchParams.get('path')).toBe(path);
});

test('forwards allowed compound filters without substituting title searches', async () => {
  const filters = {
    genre: '', category_dim_theme: 'cate_165', category_dim_role: 'cate_36',
    category_dim_epoch: 'cate_758', sort: 'hot_collect', gender: '1',
    online_time: 'days_7', creation_status: 'creation_status_0',
  };
  global.fetch.mockResolvedValueOnce(response());
  await browseHongguo({ filters });
  const url = lastRequest();
  expect(url.pathname).toBe('/api/v1/category');
  for (const [key, value] of Object.entries(filters)) expect(url.searchParams.get(key)).toBe(value);
  expect(url.searchParams.has('q')).toBe(false);
});

test('sanitizes upstream rows/options to supported official opaque IDs and deduplicates options', async () => {
  global.fetch.mockResolvedValueOnce(response({ filters: [
    { type: 'category_dim_theme', label: '主题', private: 'drop', options: [
      { id: 'cate_165', label: '悬疑', url: 'https://external.invalid' },
      { id: 'cate_165', label: 'duplicate' },
      { id: 'https://external.invalid', label: 'wrong source' },
      { id: 'cate_bad', label: 'invalid ID' },
    ] },
    { type: 'url', label: 'unsupported', options: [{ id: 'anything', label: 'drop' }] },
    { type: 'gender', label: '受众', options: [{ id: '0', label: '女频' }, { id: '9', label: 'invalid' }] },
    { type: 'sort', label: '推荐', options: 'malformed' },
  ] }));
  const page = await browseHongguo();
  expect(page.filters).toEqual([
    { type: 'category_dim_theme', label: '主題', options: [{ id: 'cate_165', label: '悬疑' }] },
    { type: 'gender', label: '受眾', options: [{ id: '0', label: '女频' }] },
  ]);
});

test('pagination keeps selection, session and precise shown IDs but does not request selector rows again', async () => {
  const filters = { gender: '1', category_dim_theme: 'cate_165' };
  global.fetch.mockResolvedValueOnce(response({ has_more: true, next_offset: 15, session_id: 'opaque-session' }))
    .mockResolvedValueOnce(response({ items: [drama(secondSeries)] }));
  const first = await browseHongguo({ filters });
  expect(first.hasMore).toBe(true);
  await browseHongguo({ filters: { category_dim_theme: 'cate_165', gender: '1' }, cursor: first.nextCursor });
  const url = lastRequest();
  expect(url.searchParams.get('offset')).toBe('15');
  expect(url.searchParams.get('session_id')).toBe('opaque-session');
  expect(url.searchParams.get('gender')).toBe('1');
  expect(url.searchParams.get('category_dim_theme')).toBe('cate_165');
  expect(url.searchParams.get('shown').split(',')).toContain(series);
  expect(url.searchParams.has('selectors')).toBe(false);
});

test('rejects cross-category cursor reuse before contacting the core', async () => {
  global.fetch.mockResolvedValueOnce(response({ has_more: true, next_offset: 15 }));
  const first = await browseHongguo({ filters: { category_dim_theme: 'cate_165' } });
  global.fetch.mockClear();
  await expect(browseHongguo({ filters: { category_dim_theme: 'cate_166' }, cursor: first.nextCursor })).rejects.toMatchObject({ status: 400 });
  expect(global.fetch).not.toHaveBeenCalled();
});

test('distinguishes explicit all genres from default short-play selection in cursor binding', async () => {
  global.fetch.mockResolvedValueOnce(response({ has_more: true, next_offset: 15 }));
  const first = await browseHongguo({ filters: { genre: '' } });
  global.fetch.mockClear();
  await expect(browseHongguo({ cursor: first.nextCursor })).rejects.toMatchObject({ status: 400 });
  expect(global.fetch).not.toHaveBeenCalled();
});

test('allows a legacy cursor only for the default category and rejects it with selected filters', async () => {
  const legacy = cursor({ q: '', offset: 15, session_id: 'legacy' });
  global.fetch.mockResolvedValueOnce(response());
  await browseHongguo({ cursor: legacy });
  expect(lastRequest().searchParams.get('offset')).toBe('15');
  global.fetch.mockClear();
  await expect(browseHongguo({ filters: { gender: '0' }, cursor: legacy })).rejects.toMatchObject({ status: 400 });
  expect(global.fetch).not.toHaveBeenCalled();
});

test('does not falsely apply category filters to keyword search', async () => {
  await expect(browseHongguo({ query: '短劇', filters: { category_dim_theme: 'cate_165' } })).rejects.toMatchObject({ status: 400 });
  expect(global.fetch).not.toHaveBeenCalled();
});

test('ordinary search retains its existing endpoint without category selector or filter parameters', async () => {
  global.fetch.mockResolvedValueOnce(response());
  await browseHongguo({ query: '短劇' });
  const url = lastRequest();
  expect(url.pathname).toBe('/api/v1/lists/search');
  expect(Object.fromEntries(url.searchParams)).toEqual({ offset: '0', q: '短劇' });
});
