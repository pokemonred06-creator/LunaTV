/* global jest, test, expect, beforeEach, afterEach */
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';

import ShortDramaSeasonSelector from '@/components/ShortDramaSeasonSelector';

jest.mock('@/components/LanguageProvider', () => ({
  useLanguage: () => ({ convert: (value) => value }),
}));

const originalFetch = global.fetch;
const context = {
  id: '1300',
  title: '官方短劇第十三部',
  season_index: 13,
  is_multi_season: true,
};
const item = (id, season_index, extra = {}) => ({
  id,
  source: 'hongguo',
  title: `官方短劇第${season_index}部`,
  poster: '',
  label: `第${season_index}季`,
  subtitle: '',
  season_index,
  episode_count: 80,
  playable: true,
  upcoming: false,
  is_current: id === '1300',
  ...extra,
});
const response = (items, currentId = '1300') => ({
  ok: true,
  json: async () => ({ current_series_id: currentId, items }),
});
let onSelect;
const props = (extra = {}) => ({
  context,
  currentSource: 'hongguo',
  currentId: '1300',
  onSelect,
  ...extra,
});
const deferred = () => {
  let resolve;
  const promise = new Promise((done) => {
    resolve = done;
  });
  return { promise, resolve };
};

beforeEach(() => {
  onSelect = jest.fn();
  global.fetch = jest.fn(async () =>
    response([
      item('1200', 12),
      item('1300', 13),
      item('1400', 14, { upcoming: true, playable: false }),
    ]),
  );
});
afterEach(() => {
  global.fetch = originalFetch;
  jest.useRealTimers();
});

test('loads only the official catalog and does not navigate until an available season is clicked', async () => {
  render(<ShortDramaSeasonSelector {...props()} />);
  expect(screen.getByRole('status')).toHaveTextContent('正在讀取官方分季');
  const group = await screen.findByRole('group', { name: '官方季度' });
  expect(global.fetch).toHaveBeenCalledWith(
    '/api/hongguo/seasons?series_id=1300',
    expect.objectContaining({
      signal: expect.any(AbortSignal),
      cache: 'no-store',
    }),
  );
  expect(within(group).getByRole('button', { name: /第13季/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(onSelect).not.toHaveBeenCalled();
  fireEvent.click(within(group).getByRole('button', { name: /第12季/ }));
  expect(onSelect).toHaveBeenCalledTimes(1);
  expect(onSelect).toHaveBeenCalledWith('1200', '官方短劇第12部');
});

test('upcoming is disabled even when malformed catalog claims playable and contains a preview VID', async () => {
  global.fetch.mockResolvedValue(
    response([
      item('1300', 13),
      item('1400', 14, { upcoming: true, playable: true, vid: 'preview' }),
      item('1500', 15, { playable: false }),
    ]),
  );
  render(<ShortDramaSeasonSelector {...props()} />);
  const upcoming = await screen.findByRole('button', {
    name: /第14季.*即將推出/,
  });
  expect(upcoming).toBeDisabled();
  expect(
    screen.getByRole('button', { name: /第15季.*暫未提供播放/ }),
  ).toBeDisabled();
  fireEvent.click(upcoming);
  expect(onSelect).not.toHaveBeenCalled();
});

test('retains the known current detail when the official selector omits it without inventing season one', async () => {
  global.fetch.mockResolvedValue(response([item('1200', 12)]));
  render(<ShortDramaSeasonSelector {...props()} />);
  const current = await screen.findByRole('button', { name: /第13季/ });
  expect(current).toHaveAttribute('aria-pressed', 'true');
  expect(
    screen.queryByRole('button', { name: /^第1季/ }),
  ).not.toBeInTheDocument();
  fireEvent.click(current);
  expect(onSelect).not.toHaveBeenCalled();
});

test('an unknown current index uses current-season wording rather than guessed numbering', async () => {
  global.fetch.mockResolvedValue(response([item('1200', 12)]));
  render(
    <ShortDramaSeasonSelector
      {...props({
        context: { id: '1300', title: '同一短劇', is_multi_season: true },
      })}
    />,
  );
  const current = await screen.findByRole('button', { name: /目前這一季/ });
  expect(current).toHaveAttribute('aria-pressed', 'true');
  expect(
    screen.queryByRole('button', { name: /^第1季/ }),
  ).not.toBeInTheDocument();
});

test('the same season context stays usable through a combined source and official source switchback without refetching', async () => {
  const view = render(<ShortDramaSeasonSelector {...props()} />);
  await screen.findByRole('button', { name: /第13季/ });
  view.rerender(
    <ShortDramaSeasonSelector
      {...props({ currentSource: 'combined', currentId: 'movie' })}
    />,
  );
  const current = screen.getByRole('button', { name: /第13季/ });
  expect(current).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(current);
  expect(onSelect).toHaveBeenCalledWith('1300', '官方短劇第13部');
  view.rerender(<ShortDramaSeasonSelector {...props()} />);
  expect(screen.getByRole('button', { name: /第13季/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(global.fetch).toHaveBeenCalledTimes(1);
});

test('does not fetch or render without an official context', () => {
  const { container } = render(
    <ShortDramaSeasonSelector
      {...props({ context: null, currentSource: 'other' })}
    />,
  );
  expect(container).toBeEmptyDOMElement();
  expect(global.fetch).not.toHaveBeenCalled();
});

test('ignores a late old catalog and aborts its request after the context changes', async () => {
  const first = deferred();
  global.fetch
    .mockImplementationOnce(() => first.promise)
    .mockResolvedValueOnce(
      response([item('2200', 2), item('2300', 3)], '2200'),
    );
  const view = render(<ShortDramaSeasonSelector {...props()} />);
  const oldSignal = global.fetch.mock.calls[0][1].signal;
  view.rerender(
    <ShortDramaSeasonSelector
      {...props({
        context: {
          id: '2200',
          title: '另一短劇',
          season_index: 2,
          is_multi_season: true,
        },
        currentId: '2200',
      })}
    />,
  );
  expect(oldSignal.aborted).toBe(true);
  await screen.findByRole('button', { name: /第3季/ });
  await act(async () =>
    first.resolve(response([item('1200', 12), item('1300', 13)])),
  );
  expect(
    screen.queryByRole('button', { name: /第13季/ }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: /第2季/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('exposes a retry for network errors and never auto-selects a season', async () => {
  global.fetch
    .mockRejectedValueOnce(new Error('network'))
    .mockResolvedValueOnce(response([item('1200', 12), item('1300', 13)]));
  render(<ShortDramaSeasonSelector {...props()} />);
  expect(await screen.findByRole('alert')).toHaveTextContent(
    '未能讀取官方分季',
  );
  fireEvent.click(screen.getByRole('button', { name: '重試分季' }));
  await screen.findByRole('button', { name: /第12季/ });
  expect(global.fetch).toHaveBeenCalledTimes(2);
  expect(onSelect).not.toHaveBeenCalled();
});

test('shows exactly one current season for a confirmed single-season catalog and removes it with its context', async () => {
  global.fetch.mockResolvedValue(
    response([item('1300', 1, { title: '單季短劇' })]),
  );
  const view = render(
    <ShortDramaSeasonSelector
      {...props({
        context: {
          id: '1300',
          title: '單季短劇',
          season_index: 1,
          is_multi_season: false,
        },
      })}
    />,
  );
  const group = await screen.findByRole('group', { name: '官方季度' });
  expect(within(group).getAllByRole('button')).toHaveLength(1);
  const current = within(group).getByRole('button', { name: '第1季' });
  expect(current).toHaveAttribute('aria-pressed', 'true');
  expect(current).toHaveAttribute('title', '單季短劇');
  expect(screen.getByText('共1季')).toBeInTheDocument();
  fireEvent.click(current);
  expect(onSelect).not.toHaveBeenCalled();
  view.rerender(<ShortDramaSeasonSelector {...props({ context: null })} />);
  expect(
    screen.queryByRole('region', { name: '官方分季' }),
  ).not.toBeInTheDocument();
});

test('recognizes one official current season when the upstream omits its false multi-season flag', async () => {
  global.fetch.mockResolvedValue(response([item('1300', 1)]));
  render(
    <ShortDramaSeasonSelector
      {...props({
        context: { id: '1300', title: '單季短劇', season_index: 1 },
      })}
    />,
  );
  const group = await screen.findByRole('group', { name: '官方季度' });
  expect(within(group).getAllByRole('button')).toHaveLength(1);
  expect(within(group).getByRole('button', { name: '第1季' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(screen.getByText('共1季')).toBeInTheDocument();
});

test('an unnumbered single current season uses its official title without inventing season one', async () => {
  global.fetch.mockResolvedValue(
    response([
      item('1300', undefined, { title: '只有這一部', label: '' }),
      item('1300', undefined, { title: '只有這一部', label: '' }),
    ]),
  );
  render(
    <ShortDramaSeasonSelector
      {...props({ context: { id: '1300', title: '只有這一部' } })}
    />,
  );
  const group = await screen.findByRole('group', { name: '官方季度' });
  expect(within(group).getAllByRole('button')).toHaveLength(1);
  expect(
    within(group).getByRole('button', { name: '只有這一部' }),
  ).toHaveAttribute('aria-pressed', 'true');
  expect(
    screen.queryByRole('button', { name: '第1季' }),
  ).not.toBeInTheDocument();
  expect(screen.getByText('共1季')).toBeInTheDocument();
});

test('empty official membership stays unknown even if detail suggests a single season', async () => {
  global.fetch.mockResolvedValue(response([]));
  render(
    <ShortDramaSeasonSelector
      {...props({
        context: { id: '1300', title: '只有詳情', is_multi_season: false },
      })}
    />,
  );
  await waitFor(() =>
    expect(screen.queryByRole('status')).not.toBeInTheDocument(),
  );
  expect(screen.queryByText('共1季')).not.toBeInTheDocument();
  expect(
    screen.queryByRole('group', { name: '官方季度' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: '第1季' }),
  ).not.toBeInTheDocument();
});

test('an explicitly multi-season detail is not relabeled single when the selector returns only the current row', async () => {
  global.fetch.mockResolvedValue(response([item('1300', 13)]));
  render(<ShortDramaSeasonSelector {...props()} />);
  const group = await screen.findByRole('group', { name: '官方季度' });
  expect(within(group).getByRole('button', { name: '第13季' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(screen.queryByText('共1季')).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: '第1季' }),
  ).not.toBeInTheDocument();
});

test('single-season detail cannot discard a real other or upcoming official season', async () => {
  global.fetch.mockResolvedValue(
    response([
      item('1300', 1),
      item('1400', 2, { upcoming: true, playable: true }),
    ]),
  );
  render(
    <ShortDramaSeasonSelector
      {...props({
        context: {
          id: '1300',
          title: '有新季',
          season_index: 1,
          is_multi_season: false,
        },
      })}
    />,
  );
  const group = await screen.findByRole('group', { name: '官方季度' });
  expect(within(group).getAllByRole('button')).toHaveLength(2);
  expect(
    within(group).getByRole('button', { name: /第2季.*即將推出/ }),
  ).toBeDisabled();
  expect(screen.queryByText('共1季')).not.toBeInTheDocument();
});

test('a stalled request has a bounded deadline and ignores an eventual late response', async () => {
  jest.useFakeTimers();
  const pending = deferred();
  global.fetch.mockImplementation(() => pending.promise);
  render(<ShortDramaSeasonSelector {...props()} />);
  const signal = global.fetch.mock.calls[0][1].signal;
  act(() => jest.advanceTimersByTime(30_000));
  expect(signal.aborted).toBe(true);
  expect(screen.getByRole('alert')).toHaveTextContent('未能讀取官方分季');
  expect(screen.getByRole('button', { name: '重試分季' })).toBeInTheDocument();
  await act(async () => pending.resolve(response([item('1200', 12)])));
  expect(screen.getByRole('alert')).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: /第12季/ }),
  ).not.toBeInTheDocument();
  expect(onSelect).not.toHaveBeenCalled();
});

test('rejects a mismatched catalog identity and never enables entries without explicit official playable', async () => {
  global.fetch.mockResolvedValueOnce(
    response([item('2300', 3)], 'other-series'),
  );
  const view = render(<ShortDramaSeasonSelector {...props()} />);
  await screen.findByRole('alert');
  expect(
    screen.queryByRole('button', { name: /第3季/ }),
  ).not.toBeInTheDocument();
  view.unmount();
  global.fetch.mockResolvedValueOnce(
    response([item('1300', 13), item('1400', 14, { playable: undefined })]),
  );
  render(<ShortDramaSeasonSelector {...props()} />);
  expect(
    await screen.findByRole('button', { name: /第14季.*暫未提供播放/ }),
  ).toBeDisabled();
});
