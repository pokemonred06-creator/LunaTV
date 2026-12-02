/** @jest-environment node */
/* global jest, test, expect, beforeEach, afterEach */
import { browseHongguo, resolveHongguoMedia } from '@/lib/hongguo';
jest.mock('server-only', () => ({}));
const originalFetch = global.fetch,
  originalOrigin = process.env.HONGGUO_CORE_URL;
beforeEach(() => {
  process.env.HONGGUO_CORE_URL = 'http://127.0.0.1:18797';
  global.fetch = jest.fn();
});
afterEach(() => {
  global.fetch = originalFetch;
  if (originalOrigin === undefined) delete process.env.HONGGUO_CORE_URL;
  else process.env.HONGGUO_CORE_URL = originalOrigin;
});
const response = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
const rows = [
  { type: 'category_dim_theme', options: [{ id: 'cate_5004', label: '悬疑' }] },
];
test('preserves a safe VIDEO_MODEL_EMPTY code instead of losing the preparation failure', async () => {
  global.fetch.mockResolvedValue(
    response(
      {
        ok: false,
        error: 'private URL and token must not escape',
        preparation: {
          code: 'VIDEO_MODEL_EMPTY',
          stage: 'multi_video_model',
          http_status: 200,
          response_bytes: 0,
          private: 'secret',
        },
      },
      502,
    ),
  );
  await expect(resolveHongguoMedia('123', '456')).rejects.toMatchObject({
    status: 502,
    code: 'VIDEO_MODEL_EMPTY',
    message: expect.stringContaining('播放資料'),
  });
});
test('does not expose arbitrary upstream messages or unknown diagnostic codes', async () => {
  global.fetch.mockResolvedValue(
    response(
      {
        ok: false,
        error: 'https://private/?token=secret',
        preparation: { code: 'UNTRUSTED-secret' },
      },
      502,
    ),
  );
  await expect(resolveHongguoMedia('123', '456')).rejects.toMatchObject({
    status: 502,
    message: '紅果服務暫時無法處理請求，請稍後重試。',
  });
});
test('rejects stale taxonomy IDs with current options rather than showing a false empty result', async () => {
  global.fetch.mockResolvedValue(
    response({ ok: true, data: { items: [], filters: rows, has_more: false } }),
  );
  await expect(
    browseHongguo({ filters: { category_dim_theme: 'cate_751' } }),
  ).rejects.toMatchObject({
    status: 409,
    code: 'FILTER_CONTEXT_CHANGED',
    filters: [expect.objectContaining({ type: 'category_dim_theme' })],
  });
});
test('binds pagination to the successful core category context', async () => {
  global.fetch.mockResolvedValueOnce(
    response({
      ok: true,
      data: {
        items: [],
        filters: rows,
        filter_context: 'aaaaaaaaaaaaaaaaaaaaaaaa',
        has_more: true,
        next_offset: 15,
      },
    }),
  );
  const first = await browseHongguo();
  const cursor = JSON.parse(
    Buffer.from(first.nextCursor, 'base64url').toString('utf8'),
  );
  expect(cursor.context).toBe('aaaaaaaaaaaaaaaaaaaaaaaa');
  global.fetch.mockResolvedValueOnce(
    response({
      ok: true,
      data: {
        items: [],
        filter_context: 'bbbbbbbbbbbbbbbbbbbbbbbb',
        has_more: false,
      },
    }),
  );
  await expect(
    browseHongguo({ cursor: first.nextCursor }),
  ).rejects.toMatchObject({ status: 409, code: 'FILTER_CONTEXT_CHANGED' });
});
