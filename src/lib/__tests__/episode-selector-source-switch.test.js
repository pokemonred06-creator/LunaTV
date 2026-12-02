/* global jest, test, expect, beforeEach, afterEach */
import { fireEvent, render, screen } from '@testing-library/react';

import EpisodeSelector from '@/components/EpisodeSelector';

const mockRouter = { push: jest.fn() };
jest.mock('next/navigation', () => ({ useRouter: () => mockRouter }));
jest.mock('@/lib/utils', () => ({
  getVideoResolutionFromM3u8: jest.fn(async () => ({
    quality: 'MP4', loadSpeed: 'unknown', pingTime: 0,
  })),
  processImageUrl: (url) => url,
}));

const originalScrollTo = HTMLElement.prototype.scrollTo;
const originalScrollBy = HTMLElement.prototype.scrollBy;
beforeEach(() => {
  localStorage.setItem('enableOptimization', 'false');
  HTMLElement.prototype.scrollTo = jest.fn();
  HTMLElement.prototype.scrollBy = jest.fn();
});
afterEach(() => {
  localStorage.removeItem('enableOptimization');
  HTMLElement.prototype.scrollTo = originalScrollTo;
  HTMLElement.prototype.scrollBy = originalScrollBy;
});

function props(totalEpisodes, overrides = {}) {
  return {
    currentSource: 'hongguo',
    currentId: 'official-drama',
    totalEpisodes,
    episodes_titles: Array.from({ length: totalEpisodes }, (_, i) => `第${i + 1}集`),
    value: 1,
    ...overrides,
  };
}

function expectEpisodes() {
  expect(screen.getByRole('button', { name: '1', exact: true })).toBeInTheDocument();
}

test('official episodes return after selecting a combined-video source and switching back', () => {
  const view = render(<EpisodeSelector {...props(102)} />);
  expectEpisodes();
  fireEvent.click(screen.getByText('换源', { exact: true }));
  view.rerender(<EpisodeSelector {...props(1, { currentSource: 'combined', currentId: 'movie' })} />);
  expect(screen.queryByText('选集', { exact: true })).not.toBeInTheDocument();
  expect(screen.getByText('暂无可用的换源')).toBeInTheDocument();
  view.rerender(<EpisodeSelector {...props(102)} />);
  expectEpisodes();
});

test.each([0, 1])('initial %i-episode summary becomes a multi-episode detail on the same source', (count) => {
  const view = render(<EpisodeSelector {...props(count)} />);
  view.rerender(<EpisodeSelector {...props(102)} />);
  expectEpisodes();
});

test('a new source identity with multiple episodes reopens episodes without remounting', () => {
  const view = render(<EpisodeSelector {...props(102)} />);
  fireEvent.click(screen.getByText('换源', { exact: true }));
  view.rerender(<EpisodeSelector {...props(96, { currentId: 'another-official-drama' })} />);
  expectEpisodes();
});

test('an intentional source-tab selection survives same-source metadata updates', () => {
  const view = render(<EpisodeSelector {...props(102)} />);
  fireEvent.click(screen.getByText('换源', { exact: true }));
  view.rerender(<EpisodeSelector {...props(103, { sourceSearchLoading: true })} />);
  expect(screen.getByText('搜索中...')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '1', exact: true })).not.toBeInTheDocument();
});

test('a transient zero-episode detail restores an automatically hidden episode panel', () => {
  const view = render(<EpisodeSelector {...props(102)} />);
  view.rerender(<EpisodeSelector {...props(0)} />);
  expect(screen.getByText('暂无可用的换源')).toBeInTheDocument();
  view.rerender(<EpisodeSelector {...props(102)} />);
  expectEpisodes();
});

test('transient same-source loading does not override an intentional source-tab selection', () => {
  const view = render(<EpisodeSelector {...props(102)} />);
  fireEvent.click(screen.getByText('换源', { exact: true }));
  view.rerender(<EpisodeSelector {...props(0)} />);
  view.rerender(<EpisodeSelector {...props(102)} />);
  expect(screen.getByText('暂无可用的换源')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '1', exact: true })).not.toBeInTheDocument();
});

test('both chooser tabs are native keyboard-focusable buttons when episodes exist', () => {
  render(<EpisodeSelector {...props(102)} />);
  const episodes = screen.getByRole('button', { name: '选集', exact: true });
  const sources = screen.getByRole('button', { name: '换源', exact: true });
  expect(episodes).toHaveAttribute('type', 'button');
  expect(sources).toHaveAttribute('type', 'button');
  expect(episodes).toHaveAttribute('aria-pressed', 'true');
  sources.focus();
  expect(sources).toHaveFocus();
  fireEvent.click(sources);
  expect(sources).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(episodes);
  expectEpisodes();
});

test('a combined-video source still exposes a keyboard-focusable source chooser', () => {
  render(<EpisodeSelector {...props(1)} />);
  expect(screen.getByRole('button', { name: '换源', exact: true })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.queryByRole('button', { name: '选集', exact: true })).not.toBeInTheDocument();
});

test('switching directly from episodes to a combined video automatically reveals source choices', () => {
  const view = render(<EpisodeSelector {...props(102)} />);
  view.rerender(<EpisodeSelector {...props(1, { currentSource: 'combined', currentId: 'movie' })} />);
  expect(screen.getByRole('button', { name: '换源', exact: true })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByText('暂无可用的换源')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '1', exact: true })).not.toBeInTheDocument();
});

test('source-card selection roundtrip retains callbacks and restores official episodes', () => {
  const sources = [
    { source: 'hongguo', id: 'official-drama', title: '官方分集', source_name: '紅果短劇', episodes: Array.from({ length: 102 }, (_, i) => `official-${i}`), episodes_titles: [], poster: '', year: '' },
    { source: 'combined', id: 'movie', title: '合併影片', source_name: '合併來源', episodes: ['combined-video'], episodes_titles: [], poster: '', year: '' },
  ];
  const onSourceChange = jest.fn((source, id) => {
    const selected = sources.find((item) => item.source === source && item.id === id);
    view.rerender(<EpisodeSelector {...props(selected.episodes.length, { currentSource: source, currentId: id, availableSources: sources, onSourceChange })} />);
  });
  const view = render(<EpisodeSelector {...props(102, { availableSources: sources, onSourceChange })} />);
  fireEvent.click(screen.getByRole('button', { name: '换源', exact: true }));
  fireEvent.click(screen.getByRole('heading', { name: '合併影片', exact: true }));
  expect(screen.getByRole('button', { name: '换源', exact: true })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByRole('heading', { name: '官方分集', exact: true }));
  expectEpisodes();
  expect(onSourceChange.mock.calls).toEqual([
    ['combined', 'movie', '合併影片'],
    ['hongguo', 'official-drama', '官方分集'],
  ]);
});

test('restored episode buttons keep the parent episode callback', () => {
  const onChange = jest.fn();
  const view = render(<EpisodeSelector {...props(1, { onChange })} />);
  view.rerender(<EpisodeSelector {...props(102, { onChange })} />);
  fireEvent.click(screen.getByRole('button', { name: '4', exact: true }));
  expect(onChange).toHaveBeenCalledTimes(1);
  expect(onChange).toHaveBeenCalledWith(4);
});
