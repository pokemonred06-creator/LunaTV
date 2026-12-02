/** @jest-environment node */
/* global jest, test, expect, beforeEach */
import { NextRequest } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth/server';
import { isOwnerUsername } from '@/lib/auth/shared';
import { getAvailableApiSites, getConfig } from '@/lib/config';
import { browseHongguo, HongguoError } from '@/lib/hongguo';
import { browseTinghuadaoCollection } from '@/lib/tinghuadao';
import { converter, isBlocked, shouldFilterItem } from '@/lib/yellow-filter';

import { GET } from '@/app/api/hongguo/route';
jest.mock('server-only', () => ({}));
jest.mock('@/lib/auth/server', () => ({ getAuthInfoFromCookie: jest.fn() }));
jest.mock('@/lib/auth/shared', () => ({ isOwnerUsername: jest.fn() }));
jest.mock('@/lib/config', () => ({ getAvailableApiSites: jest.fn(), getConfig: jest.fn() }));
jest.mock('@/lib/yellow-filter', () => ({ converter: jest.fn((q) => q), isBlocked: jest.fn(), shouldFilterItem: jest.fn() }));
jest.mock('@/lib/hongguo', () => ({ ...jest.requireActual('@/lib/hongguo'), browseHongguo: jest.fn() }));
jest.mock('@/lib/tinghuadao', () => ({ ...jest.requireActual('@/lib/tinghuadao'), browseTinghuadaoCollection: jest.fn() }));
const one = { id: '7700000000000000001', source: 'hongguo', source_name: '紅果短劇', title: '已核實作品' };
const collection = { id: 'tinghuadao', label: '聽花島精選', verifiedCount: 10, updatedAt: '2026-11-02', complete: false };
const request = (query = '?collection=tinghuadao') => new NextRequest(`http://site.invalid/api/hongguo${query}`, { headers: { Cookie: 'auth=viewer-private' } });
beforeEach(() => {
  jest.clearAllMocks();
  getAuthInfoFromCookie.mockResolvedValue({ username: 'viewer' });
  isOwnerUsername.mockReturnValue(false);
  getAvailableApiSites.mockResolvedValue([{ key: 'hongguo', api: 'builtin:hongguo' }]);
  getConfig.mockResolvedValue({ SiteConfig: { DisableYellowFilter: false }, UserConfig: { Users: [{ username: 'viewer' }] } });
  converter.mockImplementation((q) => q);
  isBlocked.mockReturnValue(false);
  shouldFilterItem.mockReturnValue(false);
  browseTinghuadaoCollection.mockResolvedValue({ results: [one], hasMore: true, nextCursor: 'collection-cursor', collection });
  browseHongguo.mockResolvedValue({ results: [one], hasMore: false });
});

test('collection remains behind normal login, source ACL and private/no-store response', async () => {
  getAuthInfoFromCookie.mockResolvedValueOnce(null);
  const denied = await GET(request());
  expect(denied.status).toBe(401);
  expect(denied.headers.get('cache-control')).toBe('private, no-store');
  expect(browseTinghuadaoCollection).not.toHaveBeenCalled();
  expect(getAvailableApiSites).not.toHaveBeenCalled();
  getAvailableApiSites.mockResolvedValueOnce([{ key: 'other', api: 'https://example.com' }]);
  expect((await GET(request())).status).toBe(403);
  expect(browseTinghuadaoCollection).not.toHaveBeenCalled();
});

test('collection query uses trimmed converted local search and cancellation without forwarding viewer headers', async () => {
  converter.mockImplementation((value) => value.replace('歡', '欢'));
  const req = request('?collection=tinghuadao&q=%20歡迎%20&cursor=collection-cursor');
  const response = await GET(req);
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(await response.json()).toEqual({ results: [one], hasMore: true, nextCursor: 'collection-cursor', collection });
  expect(browseTinghuadaoCollection).toHaveBeenCalledWith({ query: '欢迎', cursor: 'collection-cursor', signal: req.signal });
  expect(browseHongguo).not.toHaveBeenCalled();
});

test.each([
  '?collection=unknown', '?collection=', '?collection=tinghuadao&collection=tinghuadao',
  '?collection=tinghuadao&genre=comic_series', '?collection=tinghuadao&genre=',
  '?collection=tinghuadao&category_dim_theme=cate_165', '?collection=tinghuadao&sort=hot_score',
  '?collection=tinghuadao&api=https://example.com', '?collection=tinghuadao&q=a&q=b',
  '?collection=tinghuadao&cursor=a&cursor=b',
])('rejects unknown/duplicate collections and incompatible browse parameters %s', async (query) => {
  const response = await GET(request(query));
  expect(response.status).toBe(400);
  expect(browseTinghuadaoCollection).not.toHaveBeenCalled();
  expect(browseHongguo).not.toHaveBeenCalled();
});

test('oversized collection search fails before fetching', async () => {
  expect((await GET(request(`?collection=tinghuadao&q=${'x'.repeat(201)}`))).status).toBe(400);
  expect(browseTinghuadaoCollection).not.toHaveBeenCalled();
});

test('existing blocked-query and result filtering policies apply unchanged to collection', async () => {
  isBlocked.mockReturnValueOnce(true);
  const blocked = await GET(request('?collection=tinghuadao&q=blocked'));
  expect(await blocked.json()).toEqual({ results: [], hasMore: false, blocked: true });
  expect(browseTinghuadaoCollection).not.toHaveBeenCalled();
  shouldFilterItem.mockReturnValueOnce(true);
  const filtered = await GET(request());
  expect(await filtered.json()).toEqual({ results: [], hasMore: true, nextCursor: 'collection-cursor', collection });
});

test.each(['owner', 'site-disabled', 'user-disabled'])('existing filter exemption %s is honored', async (mode) => {
  if (mode === 'owner') isOwnerUsername.mockReturnValue(true);
  if (mode === 'site-disabled') getConfig.mockResolvedValue({ SiteConfig: { DisableYellowFilter: true }, UserConfig: { Users: [] } });
  if (mode === 'user-disabled') getConfig.mockResolvedValue({ SiteConfig: {}, UserConfig: { Users: [{ username: 'viewer', disableYellowFilter: true }] } });
  isBlocked.mockReturnValue(true); shouldFilterItem.mockReturnValue(true);
  expect((await (await GET(request('?collection=tinghuadao&q=blocked'))).json()).results).toEqual([one]);
});

test('ordinary browse and all-drama search retain existing adapter path when no collection is selected', async () => {
  const browseRequest = request('?genre=comic_series&sort=online_time');
  expect((await GET(browseRequest)).status).toBe(200);
  expect(browseHongguo).toHaveBeenLastCalledWith({ query: '', cursor: undefined, signal: browseRequest.signal, filters: { genre: 'comic_series', sort: 'online_time' } });
  const searchRequest = request('?q=聽花島&cursor=global-cursor');
  expect((await GET(searchRequest)).status).toBe(200);
  expect(browseHongguo).toHaveBeenLastCalledWith({ query: '聽花島', cursor: 'global-cursor', signal: searchRequest.signal });
  expect(browseTinghuadaoCollection).not.toHaveBeenCalled();
});

test('collection error statuses are actionable but unexpected error details remain private', async () => {
  browseTinghuadaoCollection.mockRejectedValueOnce(new HongguoError('精選尚未有已核實作品', 503));
  expect((await GET(request())).status).toBe(503);
  browseTinghuadaoCollection.mockRejectedValueOnce(new Error('private token or backend address'));
  const response = await GET(request());
  expect(response.status).toBe(502);
  expect(JSON.stringify(await response.json())).not.toContain('private token');
});
