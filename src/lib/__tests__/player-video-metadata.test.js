/* global expect, test */
import { createVideoMetadataOwner } from '@/lib/player-video-metadata';

const base = 'https://tv.example/play';
const requested = '/api/hongguo/media/123/456.mp4';
const absolute = new URL(requested, base).href;

function video(overrides = {}) {
  return {
    src: absolute,
    currentSrc: absolute,
    readyState: 1,
    videoWidth: 1080,
    videoHeight: 1920,
    ...overrides,
  };
}

test('metadata stays unreadable until its actual attachment is explicitly armed', () => {
  const media = video();
  const owner = createVideoMetadataOwner(media, requested, base);
  expect(owner.canRead()).toBe(false);
  expect(owner.arm(requested, requested)).toBe(true);
  expect(owner.canRead()).toBe(true);
});

test('a new source never adopts the old native metadata on the reused element', () => {
  const media = video({ src: '/old-portrait.mp4', currentSrc: '/old-portrait.mp4' });
  const owner = createVideoMetadataOwner(media, requested, base);
  expect(owner.arm('/old-portrait.mp4', requested)).toBe(false);
  expect(owner.canRead()).toBe(false);
  expect(owner.arm(requested, requested)).toBe(true);
  expect(owner.canRead()).toBe(false);
  media.src = requested;
  expect(owner.canRead()).toBe(false);
  media.currentSrc = requested;
  media.videoWidth = 1920;
  media.videoHeight = 1080;
  expect(owner.canRead()).toBe(true);
});

test.each([
  ['native relative', requested, requested],
  ['native absolute', absolute, requested],
  ['relative HLS', '/series/index.m3u8', '/series/index.m3u8'],
  ['absolute HLS', 'https://cdn.example/index.m3u8?token=123', 'https://cdn.example/index.m3u8?token=123'],
  ['same-origin HLS proxy', '/api/proxy/m3u8?url=https%3A%2F%2Fcdn.example%2Findex.m3u8', 'https://cdn.example/index.m3u8'],
  ['same-origin MP4 proxy', '/api/proxy/mp4?url=https%3A%2F%2Fcdn.example%2Fvideo.mp4&media-sign=signed', 'https://cdn.example/video.mp4'],
  ['same-origin FLV proxy', '/api/proxy/flv?url=https%3A%2F%2Fcdn.example%2Fvideo.flv', 'https://cdn.example/video.flv'],
  ['same-origin TS proxy', '/api/proxy/ts?url=https%3A%2F%2Fcdn.example%2Fvideo.ts', 'https://cdn.example/video.ts'],
])('%s resolves attachment ownership without comparing only raw URLs', (_name, attached, logical) => {
  const media = video({ src: attached, currentSrc: new URL(attached, base).href });
  const owner = createVideoMetadataOwner(media, logical, base);
  expect(owner.arm(attached, logical)).toBe(true);
  expect(owner.canRead()).toBe(true);
});

test.each([
  '/arbitrary?url=https%3A%2F%2Fcdn.example%2Fvideo.mp4',
  '/api/proxy/unknown?url=https%3A%2F%2Fcdn.example%2Fvideo.mp4',
  'https://other.example/api/proxy/mp4?url=https%3A%2F%2Fcdn.example%2Fvideo.mp4',
  '/api/proxy/mp4?url=https%3A%2F%2Fother.example%2Fvideo.mp4',
])('does not infer ownership through an unrelated wrapper: %s', (attached) => {
  const media = video({ src: attached, currentSrc: attached });
  const owner = createVideoMetadataOwner(media, 'https://cdn.example/video.mp4', base);
  expect(owner.arm(attached, 'https://cdn.example/video.mp4')).toBe(false);
  expect(owner.canRead()).toBe(false);
});

test('the logical attachment must belong to the expected selected source', () => {
  const media = video();
  const owner = createVideoMetadataOwner(media, requested, base);
  expect(owner.arm(requested, '/different.mp4')).toBe(false);
  expect(owner.canRead()).toBe(false);
});

test('an explicitly owned new MSE blob can expose metadata without matching the request URL', () => {
  const oldBlob = 'blob:https://tv.example/old';
  const newBlob = 'blob:https://tv.example/new';
  const media = video({ src: oldBlob, currentSrc: oldBlob });
  const owner = createVideoMetadataOwner(media, requested, base);
  expect(owner.arm(oldBlob, requested)).toBe(false);
  expect(owner.arm(newBlob, requested)).toBe(true);
  expect(owner.canRead()).toBe(false);
  media.src = newBlob;
  media.currentSrc = newBlob;
  expect(owner.canRead()).toBe(true);
});

test('an arbitrary unarmed or unrelated-source blob is never accepted', () => {
  const media = video({ src: '', currentSrc: '' });
  const owner = createVideoMetadataOwner(media, requested, base);
  media.src = media.currentSrc = 'blob:https://tv.example/unrelated';
  expect(owner.canRead()).toBe(false);
  expect(owner.arm(media.src, '/other.mp4')).toBe(false);
  expect(owner.canRead()).toBe(false);
});

test('a replacement tech accepts the current blob only with an explicit prior-source snapshot', () => {
  const newBlob = 'blob:https://tv.example/current-tech';
  const media = video({ src: newBlob, currentSrc: newBlob });
  const recaptured = createVideoMetadataOwner(media, requested, base);
  expect(recaptured.arm(newBlob, requested)).toBe(false);
  const owner = createVideoMetadataOwner(media, requested, base, 'blob:https://tv.example/previous-source');
  expect(owner.arm(newBlob, requested)).toBe(true);
  expect(owner.canRead()).toBe(true);
});

test('the explicit previous-source blob remains invalid on a replacement tech', () => {
  const oldBlob = 'blob:https://tv.example/previous-source';
  const media = video({ src: oldBlob, currentSrc: oldBlob });
  const owner = createVideoMetadataOwner(media, requested, base, oldBlob);
  expect(owner.arm(oldBlob, requested)).toBe(false);
  expect(owner.canRead()).toBe(false);
});

test('a later unowned blob replacement invalidates the armed metadata identity', () => {
  const media = video({ src: '', currentSrc: '' });
  const owner = createVideoMetadataOwner(media, requested, base);
  const owned = 'blob:https://tv.example/owned';
  expect(owner.arm(owned, requested)).toBe(true);
  media.src = media.currentSrc = owned;
  expect(owner.canRead()).toBe(true);
  media.src = media.currentSrc = 'blob:https://tv.example/unowned';
  expect(owner.canRead()).toBe(false);
});

test.each([
  { readyState: 0 },
  { readyState: NaN },
  { readyState: Infinity },
  { videoWidth: 0 },
  { videoHeight: 0 },
  { videoWidth: -1 },
  { videoHeight: -1 },
  { videoWidth: NaN },
  { videoHeight: Infinity },
  { src: '/different.mp4' },
  { currentSrc: '/different.mp4' },
  { src: '' },
  { currentSrc: '' },
])('refuses stale, unready or invalid metadata %#', (overrides) => {
  const media = video(overrides);
  const owner = createVideoMetadataOwner(media, requested, base);
  expect(owner.arm(requested, requested)).toBe(true);
  expect(owner.canRead()).toBe(false);
});

test('invalidating an owner is terminal even if an old asynchronous attachment tries to rearm', () => {
  const media = video();
  const owner = createVideoMetadataOwner(media, requested, base);
  expect(owner.arm(requested, requested)).toBe(true);
  expect(owner.canRead()).toBe(true);
  owner.invalidate();
  expect(owner.canRead()).toBe(false);
  expect(owner.arm(requested, requested)).toBe(false);
  expect(owner.canRead()).toBe(false);
});

test('a failed arm disarms an earlier successful attachment', () => {
  const media = video();
  const owner = createVideoMetadataOwner(media, requested, base);
  expect(owner.arm(requested, requested)).toBe(true);
  expect(owner.arm('/unrelated.mp4', requested)).toBe(false);
  expect(owner.canRead()).toBe(false);
});

test.each(['', 'data:video/mp4,AAAA', 'javascript:alert(1)', 'blob:https://tv.example/request'])
('invalid logical source %s is never armed', (logical) => {
  const media = video();
  const owner = createVideoMetadataOwner(media, logical, base);
  expect(owner.arm(requested, logical)).toBe(false);
  expect(owner.canRead()).toBe(false);
});
