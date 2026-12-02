/* global jest, test, expect, beforeEach, afterEach */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import MobileShortDramaFilters from '@/components/MobileShortDramaFilters';

const filters = [
  { type: 'genre', label: '類型', options: [
    { id: 'short_play', label: '真人劇' },
    { id: 'comic_series', label: '漫劇' },
    { id: 'ai_series', label: 'AI劇' },
  ] },
  { type: 'category_dim_theme', label: '主題', options: [
    { id: 'cate_165', label: '懸疑' }, { id: 'cate_10', label: '都市' },
    { id: 'cate_11', label: '甜寵' },
  ] },
  { type: 'category_dim_role', label: '設定', options: [
    { id: 'cate_36', label: '重生' },
    { id: 'cate_77', label: '暗衛守護' },
    ...Array.from({ length: 24 }, (_, index) => ({ id: `cate_${100 + index}`, label: `其他設定${index + 1}` })),
  ] },
  { type: 'category_dim_epoch', label: '背景', options: [{ id: 'cate_758', label: '古代' }] },
  { type: 'sort', label: '排序', options: [
    { id: 'hot_score', label: '推薦' }, { id: 'online_time', label: '最新' },
  ] },
  { type: 'gender', label: '受眾', options: [{ id: '1', label: '男頻' }, { id: '0', label: '女頻' }] },
  { type: 'online_time', label: '時間', options: [{ id: 'days_7', label: '7天內' }] },
  { type: 'creation_status', label: '狀態', options: [{ id: 'creation_status_0', label: '已完結' }] },
];

const convert = (value) => value;
let onSelect;
let onApply;
let bodyStyle;
const externalElements = [];

beforeEach(() => {
  onSelect = jest.fn();
  onApply = jest.fn();
  bodyStyle = document.body.style.cssText;
});
afterEach(() => {
  for (const element of externalElements.splice(0)) element.remove();
  document.body.style.cssText = bodyStyle;
});

function props(filterQuery = '', extra = {}) {
  return { filters, filterQuery, loading: false, convert, onSelect, onApply, ...extra };
}

function openSheet() {
  const opener = screen.getByRole('button', { name: '開啟篩選' });
  opener.focus();
  fireEvent.click(opener);
  return { opener, dialog: screen.getByRole('dialog', { name: '篩選短劇' }) };
}

function expand(dialog, label) {
  const trigger = within(dialog).getByRole('button', { name: new RegExp(`^${label}`) });
  if (trigger.getAttribute('aria-expanded') !== 'true') fireEvent.click(trigger);
  expect(trigger).toHaveAttribute('aria-expanded', 'true');
}

function externalControl() {
  const button = document.createElement('button');
  button.textContent = 'New page focus';
  document.body.appendChild(button);
  externalElements.push(button);
  return button;
}

test('opens a named modal, moves focus inside, and restores the connected opener on Escape', async () => {
  render(<MobileShortDramaFilters {...props()} />);
  const { opener, dialog } = openSheet();
  expect(dialog).toHaveAttribute('aria-modal', 'true');
  await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
  expect(within(dialog).getByRole('button', { name: '關閉篩選' })).toHaveAccessibleName();
  fireEvent.keyDown(document, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  await waitFor(() => expect(opener).toHaveFocus());
  expect(onSelect).not.toHaveBeenCalled();
  expect(onApply).not.toHaveBeenCalled();
});

test('draft changes are isolated and Cancel discards them without changing navigation', async () => {
  render(<MobileShortDramaFilters {...props('category_dim_theme=cate_165')} />);
  let { dialog } = openSheet();
  expand(dialog, '主題');
  fireEvent.click(within(dialog).getByRole('button', { name: '都市', exact: true }));
  expect(within(dialog).getByRole('button', { name: '都市', exact: true })).toHaveAttribute('aria-pressed', 'true');
  expect(onSelect).not.toHaveBeenCalled();
  expect(onApply).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole('button', { name: '取消', exact: true }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  const reopened = openSheet();
  dialog = reopened.dialog;
  expand(dialog, '主題');
  expect(within(dialog).getByRole('button', { name: '懸疑', exact: true })).toHaveAttribute('aria-pressed', 'true');
  expect(within(dialog).getByRole('button', { name: '都市', exact: true })).toHaveAttribute('aria-pressed', 'false');
  expect(onSelect).not.toHaveBeenCalled();
  expect(onApply).not.toHaveBeenCalled();
});

test('Tab and Shift-Tab wrap inside the modal rather than reaching the page behind it', async () => {
  render(<MobileShortDramaFilters {...props()} />);
  const { dialog } = openSheet();
  await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
  const tabStops = [...dialog.querySelectorAll('button, input, select, textarea, a[href], [tabindex]')]
    .filter((element) => !element.disabled && element.tabIndex >= 0 && !element.closest('[hidden]'));
  expect(tabStops.length).toBeGreaterThan(2);
  const first = tabStops[0];
  const last = tabStops.at(-1);
  first.focus();
  fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
  expect(last).toHaveFocus();
  last.focus();
  fireEvent.keyDown(document, { key: 'Tab' });
  expect(first).toHaveFocus();
});

test('restores previous body styles on close and unmount instead of leaving scrolling locked', async () => {
  document.body.style.overflow = 'scroll';
  document.body.style.paddingRight = '13px';
  document.body.style.position = 'relative';
  const view = render(<MobileShortDramaFilters {...props()} />);
  let { dialog } = openSheet();
  expect(document.body.style.overflow).toBe('hidden');
  fireEvent.click(within(dialog).getByRole('button', { name: '取消', exact: true }));
  await waitFor(() => expect(document.body.style.overflow).toBe('scroll'));
  expect(document.body.style.paddingRight).toBe('13px');
  expect(document.body.style.position).toBe('relative');
  const reopened = openSheet();
  dialog = reopened.dialog;
  expect(dialog).toBeInTheDocument();
  expect(document.body.style.overflow).toBe('hidden');
  const destination = externalControl();
  const restoreFocus = jest.spyOn(reopened.opener, 'focus');
  view.unmount();
  expect(document.body.style.overflow).toBe('scroll');
  expect(document.body.style.paddingRight).toBe('13px');
  expect(document.body.style.position).toBe('relative');
  expect(restoreFocus).not.toHaveBeenCalled();
  destination.focus();
  expect(destination).toHaveFocus();
});

test('searching a long option list does not discard the selected value', async () => {
  render(<MobileShortDramaFilters {...props('category_dim_role=cate_36')} />);
  const { dialog } = openSheet();
  expand(dialog, '設定');
  const search = within(dialog).getByRole('searchbox', { name: '搜尋設定選項' });
  fireEvent.change(search, { target: { value: '暗衛' } });
  expect(within(dialog).getByRole('button', { name: '暗衛守護', exact: true })).toBeInTheDocument();
  expect(within(dialog).queryByRole('button', { name: '其他設定1', exact: true })).not.toBeInTheDocument();
  fireEvent.change(search, { target: { value: '' } });
  expect(within(dialog).getByRole('button', { name: '重生', exact: true })).toHaveAttribute('aria-pressed', 'true');
  expect(onSelect).not.toHaveBeenCalled();
  expect(onApply).not.toHaveBeenCalled();
});

test('removing one active chip changes only that dimension through the parent selection handler', () => {
  render(<MobileShortDramaFilters {...props('genre=comic_series&category_dim_theme=cate_165&gender=1')} />);
  fireEvent.click(screen.getByRole('button', { name: '移除主題：懸疑' }));
  expect(onSelect).toHaveBeenCalledTimes(1);
  expect(onSelect).toHaveBeenCalledWith('category_dim_theme', '');
  expect(onApply).not.toHaveBeenCalled();
});

test.each(['comic_series', ''])('Reset clears advanced drafts while retaining current genre %s until Apply', async (genre) => {
  const filterQuery = new URLSearchParams({ genre, category_dim_theme: 'cate_165', gender: '1', sort: 'online_time' }).toString();
  render(<MobileShortDramaFilters {...props(filterQuery)} />);
  const { dialog } = openSheet();
  fireEvent.click(within(dialog).getByRole('button', { name: '重設', exact: true }));
  expect(onSelect).not.toHaveBeenCalled();
  expect(onApply).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole('button', { name: '套用篩選', exact: true }));
  expect(onApply).toHaveBeenCalledTimes(1);
  const applied = new URLSearchParams(onApply.mock.calls[0][0]);
  expect(applied.has('genre')).toBe(true);
  expect(applied.get('genre')).toBe(genre);
  expect([...applied.keys()]).toEqual(['genre']);
});

test('a URL-context change closes stale drafts and does not steal focus from the destination', async () => {
  const view = render(<MobileShortDramaFilters {...props('category_dim_theme=cate_165')} />);
  const { dialog, opener } = openSheet();
  expand(dialog, '主題');
  fireEvent.click(within(dialog).getByRole('button', { name: '都市', exact: true }));
  const destination = externalControl();
  const restoreFocus = jest.spyOn(opener, 'focus');
  view.rerender(<MobileShortDramaFilters {...props('gender=1')} />);
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(restoreFocus).not.toHaveBeenCalled();
  destination.focus();
  expect(destination).toHaveFocus();
  expect(onApply).not.toHaveBeenCalled();
  expect(onSelect).not.toHaveBeenCalled();
});

test('refreshing equivalent option data does not close the sheet or erase its draft', () => {
  const view = render(<MobileShortDramaFilters {...props('category_dim_theme=cate_165')} />);
  let { dialog } = openSheet();
  expand(dialog, '主題');
  fireEvent.click(within(dialog).getByRole('button', { name: '都市', exact: true }));
  const refreshed = filters.map((row) => ({ ...row, options: row.options.map((option) => ({ ...option })) }));
  view.rerender(<MobileShortDramaFilters {...props('category_dim_theme=cate_165', { filters: refreshed })} />);
  dialog = screen.getByRole('dialog', { name: '篩選短劇' });
  expect(within(dialog).getByRole('button', { name: '都市', exact: true })).toHaveAttribute('aria-pressed', 'true');
  expect(onApply).not.toHaveBeenCalled();
});

test('Apply with a changed URL delegates navigation without restoring old opener focus', async () => {
  render(<MobileShortDramaFilters {...props('category_dim_theme=cate_165')} />);
  const { dialog, opener } = openSheet();
  expand(dialog, '主題');
  fireEvent.click(within(dialog).getByRole('button', { name: '都市', exact: true }));
  const restoreFocus = jest.spyOn(opener, 'focus');
  fireEvent.click(within(dialog).getByRole('button', { name: '套用篩選', exact: true }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(restoreFocus).not.toHaveBeenCalled();
  expect(onApply).toHaveBeenCalledTimes(1);
  expect(Object.fromEntries(new URLSearchParams(onApply.mock.calls[0][0]))).toEqual({ category_dim_theme: 'cate_10' });
  expect(onSelect).not.toHaveBeenCalled();
});

test('Apply with an unchanged draft closes and restores focus without navigation', async () => {
  render(<MobileShortDramaFilters {...props('category_dim_theme=cate_165')} />);
  const { dialog, opener } = openSheet();
  fireEvent.click(within(dialog).getByRole('button', { name: '套用篩選', exact: true }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(opener).toHaveFocus();
  expect(onApply).not.toHaveBeenCalled();
  expect(onSelect).not.toHaveBeenCalled();
});
