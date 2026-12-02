/** @jest-environment node */
/* global jest, test, expect, beforeEach */
import { NextRequest } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth/server';
import { getAvailableApiSites } from '@/lib/config';
import { getHongguoSeasons, HongguoError } from '@/lib/hongguo';

import { GET } from '@/app/api/hongguo/seasons/route';

jest.mock('server-only', () => ({}));
jest.mock('@/lib/auth/server', () => ({ getAuthInfoFromCookie: jest.fn() }));
jest.mock('@/lib/config', () => ({ getAvailableApiSites: jest.fn() }));
jest.mock('@/lib/hongguo', () => ({
  ...jest.requireActual('@/lib/hongguo'),
  getHongguoSeasons: jest.fn(),
}));

const id = '7690163276214176792';
const catalog = { current_series_id: id, items: [] };
const request = (suffix = `?series_id=${id}`) => new NextRequest(`http://site.invalid/api/hongguo/seasons${suffix}`, {
  headers: { Cookie: 'auth=private', Authorization: 'viewer-private' },
});

beforeEach(() => {
  jest.clearAllMocks();
  getAuthInfoFromCookie.mockResolvedValue({ username: 'viewer' });
  getAvailableApiSites.mockResolvedValue([{ key: 'hongguo', api: 'builtin:hongguo' }]);
  getHongguoSeasons.mockResolvedValue(catalog);
});

test('requires login before checking source access or calling the backend', async () => {
  getAuthInfoFromCookie.mockResolvedValueOnce(null);
  const response = await GET(request());
  expect(response.status).toBe(401);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(getAvailableApiSites).not.toHaveBeenCalled();
  expect(getHongguoSeasons).not.toHaveBeenCalled();
});

test.each([
  { sites: [] },
  { sites: [{ key: 'cms', api: 'https://cms.invalid' }] },
  { sites: [{ key: 'hongguo', api: 'https://untrusted.invalid' }] },
])('does not bypass an unavailable or restricted canonical Hongguo source', async ({ sites }) => {
  getAvailableApiSites.mockResolvedValueOnce(sites);
  const response = await GET(request());
  expect(response.status).toBe(403);
  expect(getAvailableApiSites).toHaveBeenCalledWith('viewer');
  expect(getHongguoSeasons).not.toHaveBeenCalled();
});

test.each([
  '', '?series_id=', '?series_id=0', '?series_id=bad', '?series_id=../secret',
  `?series_id=${id}&series_id=123`, `?series_id=${id}&url=http://private.invalid`,
  '?series_id=123%26url%3Dexternal', `?series_id=${'1'.repeat(33)}`,
])('rejects missing, malformed, duplicate, or unrelated input %s', async (suffix) => {
  const response = await GET(request(suffix));
  expect(response.status).toBe(400);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(getHongguoSeasons).not.toHaveBeenCalled();
});

test('passes only exact ID and cancellation to the fixed backend, never viewer credentials', async () => {
  const req = request();
  const response = await GET(req);
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(await response.json()).toEqual(catalog);
  expect(getHongguoSeasons).toHaveBeenCalledTimes(1);
  expect(getHongguoSeasons).toHaveBeenCalledWith(id, { signal: req.signal });
  expect(response.headers.get('set-cookie')).toBeNull();
});

test('preserves safe domain errors and hides unexpected internal details', async () => {
  getHongguoSeasons.mockRejectedValueOnce(new HongguoError('Fixture unavailable', 503));
  const unavailable = await GET(request());
  expect(unavailable.status).toBe(503);
  expect(await unavailable.json()).toEqual({ error: 'Fixture unavailable' });
  getHongguoSeasons.mockRejectedValueOnce(new Error('private origin and token'));
  const response = await GET(request());
  expect(response.status).toBe(502);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(JSON.stringify(await response.json())).not.toContain('private origin and token');
});
