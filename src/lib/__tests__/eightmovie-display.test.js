/** @jest-environment node */
jest.mock('server-only', () => ({}));
jest.mock('@/lib/config', () => ({
  getConfig: jest.fn(async () => ({ SiteConfig: {} })),
}));
jest.mock('@/lib/guarded-fetch', () => ({ guardedFetch: jest.fn() }));
jest.mock('@/lib/ssrf-guard', () => ({
  validateSafeUrl: jest.fn(async () => true),
}));
const { NextRequest } = require('next/server');
const { guardedFetch } = require('@/lib/guarded-fetch');
const { validateSafeUrl } = require('@/lib/ssrf-guard');
const { GET } = require('@/app/api/image-proxy/route');
const { processImageUrl } = require('@/lib/utils');
const {
  validEightMovieMedia,
  parseEightMovieListing,
} = require('@/lib/eightmovie');
const target = 'https://www.8movie.com/p/21283-akhi.jpg';
const old = '/api/image-proxy?url=' + encodeURIComponent(target);
const versioned = old + '&source=eightmovie&v=2';
const image = (url = target) => {
  const r = new Response(
    Uint8Array.from([255, 216, 255, 224, 0, 16, 74, 70, 73, 70]),
    { headers: { 'content-type': 'image/jpeg' } },
  );
  Object.defineProperty(r, 'url', { value: url });
  return r;
};
const request = (url) =>
  new NextRequest(
    'http://localhost/api/image-proxy?url=' + encodeURIComponent(url),
  );
beforeEach(() => {
  jest.clearAllMocks();
  validateSafeUrl.mockResolvedValue(true);
});
test.each([
  'img8.dramasimida.com',
  'img17.dramasimida.com',
  'img99.shortspro.org',
])(
  'accepts bounded numbered CDN family from literal series manifests: %s',
  (host) => {
    expect(
      validEightMovieMedia(`https://${host}/m3/21283/001_ketnph.mp4`, '21283'),
    ).toBe(true);
  },
);
test.each([
  'https://img0.dramasimida.com',
  'https://img100.dramasimida.com',
  'https://img08.dramasimida.com',
  'https://img8.dramasimida.com.evil.test',
  'https://evil.img8.dramasimida.com',
  'https://img8.dramasimida.com:8443',
  'http://img8.dramasimida.com',
  'https://u:p@img8.dramasimida.com',
])('retains strict CDN origin boundaries: %s', (origin) => {
  expect(
    validEightMovieMedia(`${origin}/m3/21283/001_ketnph.mp4`, '21283'),
  ).toBe(false);
});
test('fresh catalogue URLs bypass previously cached hotlink branding', () => {
  const html =
    "<a href='/movies/21283' title='New drama'><img src='/p/21283-akhi.jpg'/><eps>30集</eps></a>";
  expect(parseEightMovieListing(html).results[0].poster).toBe(versioned);
});
test('existing saved covers upgrade without mutating records or double wrapping', () => {
  expect(processImageUrl(target)).toBe(versioned);
  expect(processImageUrl(old)).toBe(versioned);
  expect(processImageUrl(versioned)).toBe(versioned);
  expect(
    processImageUrl('/api/image-proxy?url=https%3A%2F%2Fexample.test%2Fa.jpg'),
  ).toBe('/api/image-proxy?url=https%3A%2F%2Fexample.test%2Fa.jpg');
});
test('poster bridge sends normal site referrer and never viewer cookies', async () => {
  guardedFetch.mockResolvedValueOnce(image());
  const r = await GET(request(target));
  expect(r.status).toBe(200);
  const init = guardedFetch.mock.calls[0][1];
  expect(init.headers.Referer).toBe('https://www.8movie.com/');
  expect(init.headers.Cookie).toBeUndefined();
  expect(init.redirect).toBe('manual');
});
test('does not send EightMovie referrer to lookalike or unrelated hosts', async () => {
  guardedFetch.mockResolvedValueOnce(
    image('https://www.8movie.com.evil.test/p/21283-akhi.jpg'),
  );
  expect(
    (await GET(request('https://www.8movie.com.evil.test/p/21283-akhi.jpg')))
      .status,
  ).toBe(200);
  expect(guardedFetch.mock.calls[0][1].headers.Referer).toBeUndefined();
});
test('rejects hotlink promo redirects instead of caching a fake poster as HTTP200', async () => {
  guardedFetch
    .mockResolvedValueOnce(
      new Response(null, {
        status: 302,
        headers: { location: 'https://8movie.com/images/hotlink.jpg' },
      }),
    )
    .mockResolvedValueOnce(image('https://8movie.com/images/hotlink.jpg'));
  const r = await GET(request(target));
  expect(r.status).toBe(502);
  expect(r.headers.get('cache-control')).toContain('no-store');
});
test('redirect DNS and private-address validation remain active', async () => {
  validateSafeUrl.mockImplementation(async (url) => !url.includes('127.0.0.1'));
  guardedFetch.mockResolvedValueOnce(
    new Response(null, {
      status: 302,
      headers: { location: 'http://127.0.0.1/private' },
    }),
  );
  const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
  try {
    expect((await GET(request(target))).status).toBe(403);
    expect(guardedFetch).toHaveBeenCalledTimes(1);
  } finally {
    spy.mockRestore();
  }
});
