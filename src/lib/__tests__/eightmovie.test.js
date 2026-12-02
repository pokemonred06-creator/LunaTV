/** @jest-environment node */
jest.mock('server-only', () => ({}));
jest.mock('@/lib/guarded-fetch', () => ({ guardedFetch: jest.fn() }));
const { guardedFetch } = require('@/lib/guarded-fetch');
const {
  parseEightMovieListing,
  parseEightMovieManifest,
  validEightMovieMedia,
  browseEightMovie,
  getEightMovieDetail,
  fetchEightMovieMedia,
} = require('@/lib/eightmovie');

const card = (id, title = '測試短劇') =>
  `<a href='/movies/${id}' title='${title}'><img src='/p/${id}-test.jpg'/><eps>30&#38598;</eps></a>`;
const manifest = (
  id = '21119',
  src = `https://img30.dramasimida.com/m4/${id}/001_test.mp4`,
) =>
  `<meta name='id' content='${id}'><meta name='name' content='測試短劇'><meta name='pic' content='/p/${id}-test.jpg'><script>window.NdPlayMvData = {id: "${id}", episodes: [{"episode":"1","title":"001","src":"${src}","type":"video/mp4"}]};</script>`;
beforeEach(() => {
  guardedFetch.mockReset();
});
test('reads catalogue cards, entities, counts and exact string IDs, deduplicating', () => {
  const p = parseEightMovieListing(
    card('21119', 'A &amp; B') +
      card('21119') +
      "<div class='loadmore' total='20' load='2'></div>",
  );
  expect(p.results).toHaveLength(1);
  expect(p.results[0]).toMatchObject({
    id: '21119',
    title: 'A & B',
    source: 'eightmovie',
    type_name: '短劇',
    episode_count: 30,
  });
  expect(p.totalPages).toBe(20);
});
test('ignores navigation and rejects untrusted poster URLs', () => {
  expect(
    parseEightMovieListing(
      "<a href='/movies/1/'>分類</a>" +
        card('21120').replace('/p/21120-test.jpg', 'https://evil.test/x'),
    ).results,
  ).toEqual([]);
});
test('extracts only the literal JSON episode array, never executes page scripts', () => {
  global.__eightExecuted = false;
  const p = parseEightMovieManifest(
    manifest().replace('</script>', ';global.__eightExecuted=true;</script>'),
    '21119',
  );
  expect(p.episodes[0].src).toContain('001_test.mp4');
  expect(global.__eightExecuted).toBe(false);
  delete global.__eightExecuted;
});
test.each([
  'http://img30.dramasimida.com/m4/21119/001_test.mp4',
  'https://evil.test/m4/21119/001_test.mp4',
  'https://img30.dramasimida.com.evil.test/m4/21119/001_test.mp4',
  'https://u:p@img30.dramasimida.com/m4/21119/001_test.mp4',
  'https://img30.dramasimida.com:8443/m4/21119/001_test.mp4',
  'https://img30.dramasimida.com/m4/21120/001_test.mp4',
  'https://img30.dramasimida.com/m9/21119/001_test.mp4',
])('rejects media outside the exact public origin and series: %s', (src) => {
  expect(validEightMovieMedia(src, '21119')).toBe(false);
  expect(() =>
    parseEightMovieManifest(manifest('21119', src), '21119'),
  ).toThrow();
});
test('rejects wrong series, malformed manifest and absent episodes', () => {
  expect(() => parseEightMovieManifest(manifest('21120'), '21119')).toThrow();
  expect(() =>
    parseEightMovieManifest('<script>eval("anything")</script>', '21119'),
  ).toThrow();
  expect(() =>
    parseEightMovieManifest(
      manifest().replace('[{"episode"', '[evil(),{"episode"'),
      '21119',
    ),
  ).toThrow();
});
test('uses real fragment pagination and binds cursors to the search context', async () => {
  guardedFetch
    .mockResolvedValueOnce(
      new Response(card('21121') + "<div class='loadmore' total='2'></div>"),
    )
    .mockResolvedValueOnce(new Response(card('21122')));
  const first = await browseEightMovie({});
  expect(first.hasMore).toBe(true);
  const second = await browseEightMovie({ cursor: first.nextCursor });
  expect(second.results[0].id).toBe('21122');
  expect(second.hasMore).toBe(false);
  expect(guardedFetch.mock.calls[1][0]).toBe(
    'https://www.8movie.com/movies/update/2.html',
  );
  await expect(
    browseEightMovie({ query: 'changed', cursor: first.nextCursor }),
  ).rejects.toMatchObject({ status: 400 });
});
test('search query is URL encoded, including reserved characters', async () => {
  guardedFetch.mockResolvedValueOnce(new Response(card('21123')));
  await browseEightMovie({ query: '爸爸&x=1' });
  const url = new URL(guardedFetch.mock.calls[0][0]);
  expect(url.pathname).toBe('/search/');
  expect(url.searchParams.get('key')).toBe('爸爸&x=1');
  expect(url.searchParams.has('x')).toBe(false);
});
test('detail emits only same-site authenticated episode paths, not CDN addresses', async () => {
  guardedFetch.mockResolvedValueOnce(new Response(manifest('21124')));
  const d = await getEightMovieDetail('21124');
  expect(guardedFetch.mock.calls[0][0]).toBe(
    'https://www.8movie.com/play/21124/1/',
  );
  expect(d.episodes).toEqual(['/api/eightmovie/media/21124/1.mp4']);
  expect(d.source).toBe('eightmovie');
});
test('media is membership checked, carries only fixed referer and Range, and rejects redirects', async () => {
  guardedFetch.mockResolvedValueOnce(new Response(manifest('21125')));
  await expect(
    fetchEightMovieMedia('21125', '2', 'GET', null),
  ).rejects.toMatchObject({ status: 404 });
  guardedFetch.mockResolvedValueOnce(
    new Response('media', {
      status: 206,
      headers: { 'content-type': 'video/mp4' },
    }),
  );
  await fetchEightMovieMedia('21125', '1', 'GET', 'bytes=0-1023');
  const init = guardedFetch.mock.calls.at(-1)[1];
  expect(init.headers.Referer).toBe('https://www.8movie.com/');
  expect(init.headers.Range).toBe('bytes=0-1023');
  expect(init.headers.Cookie).toBeUndefined();
  expect(init.redirect).toBe('error');
});
test('oversized upstream pages fail closed', async () => {
  guardedFetch.mockResolvedValueOnce(new Response('x'.repeat(2_000_001)));
  await expect(browseEightMovie({ query: 'oversized' })).rejects.toThrow();
});

test('only manifest-declared matching captions are attached to exact episodes', () => {
  const withCaption = manifest().replace(
    'episodes:',
    'subtitles: {"1":[{"src":"https://img30.dramasimida.com/m4/21119/001_test.vtt"}]}, episodes:',
  );
  expect(
    parseEightMovieManifest(withCaption, '21119').detail.episode_subtitles,
  ).toEqual(['/api/eightmovie/media/21119/1.vtt']);
  expect(
    parseEightMovieManifest(
      withCaption.replace('001_test.vtt', 'other.vtt'),
      '21119',
    ).detail.episode_subtitles,
  ).toEqual(['']);
});

test.each(['img21.dramasimida.com', 'img5.shortspro.org'])(
  'accepts independently observed public CDN: %s',
  (host) => {
    const src = `https://${host}/m4/21119/001_test.mp4`;
    expect(validEightMovieMedia(src, '21119')).toBe(true);
    expect(
      parseEightMovieManifest(manifest('21119', src), '21119').episodes[0].src,
    ).toBe(src);
  },
);

test.each(['m3', 'm5'])(
  'accepts observed media directory %s while retaining exact series scope',
  (folder) => {
    expect(
      validEightMovieMedia(
        `https://img21.dramasimida.com/${folder}/21119/001_test.mp4`,
        '21119',
      ),
    ).toBe(true);
  },
);

test('posters use the existing same-site image bridge for Video.js CORS compatibility', () => {
  const result = parseEightMovieListing(card('21119')).results[0];
  expect(result.poster).toBe(
    '/api/image-proxy?url=' +
      encodeURIComponent('https://www.8movie.com/p/21119-test.jpg') +
      '&source=eightmovie&v=2',
  );
});
