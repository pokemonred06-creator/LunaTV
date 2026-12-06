import { expect, Page, Route, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';

const origin = process.env.LUNATV_FIXTURE_ORIGIN ?? 'http://127.0.0.1:3784';
const activeVideo =
  '.video-wrapper .video-js:not([data-episode-standby]) video';
const standbyVideo = '[data-episode-standby] video';
const loadingMask = '.vod-player-frame .z-500';
const labels = ['Fixture One', 'Fixture Two', 'Fixture Three'];
const clipCache = new Map<string, Buffer>();

function clip(hls: boolean, episode: number, duration: number) {
  const key = `${hls}:${episode}:${duration}`;
  const cached = clipCache.get(key);
  if (cached) return cached;
  const color = ['red', 'lime', 'blue'][episode - 1];
  const data = execFileSync('ffmpeg', [
    '-nostdin',
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    `color=c=${color}:s=160x256:r=25`,
    '-f',
    'lavfi',
    '-i',
    `sine=frequency=${300 * episode}:sample_rate=48000`,
    '-t',
    String(duration),
    '-c:v',
    'libx264',
    '-g',
    '25',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    ...(hls ? [] : ['-movflags', 'frag_keyframe+empty_moov']),
    '-f',
    hls ? 'mpegts' : 'mp4',
    'pipe:1',
  ]);
  clipCache.set(key, data);
  return data;
}

async function sendClip(
  route: Route,
  hls: boolean,
  episode: number,
  duration: number,
) {
  const body = clip(hls, episode, duration);
  const contentType = hls ? 'video/mp2t' : 'video/mp4';
  const range = /^bytes=(\d+)-(\d*)$/.exec(
    route.request().headers().range || '',
  );
  if (!range) return route.fulfill({ body, contentType });
  const start = Number(range[1]);
  const end = range[2]
    ? Math.min(Number(range[2]), body.length - 1)
    : body.length - 1;
  if (start > end)
    return route.fulfill({
      status: 416,
      headers: { 'content-range': `bytes */${body.length}` },
    });
  return route.fulfill({
    status: 206,
    contentType,
    body: body.subarray(start, end + 1),
    headers: {
      'accept-ranges': 'bytes',
      'content-range': `bytes ${start}-${end}/${body.length}`,
    },
  });
}

async function startFixture(
  page: Page,
  source: 'hongguo' | 'eightmovie' | 'fixture-hls',
  delayMs = 0,
  duration = 10,
  beforeSecondEpisode?: (preparation: boolean) => Promise<void>,
) {
  const hls = source === 'fixture-hls';
  const id = '912345678';
  const prefix =
    source === 'hongguo' ? `/api/hongguo/media/${id}/` : '/episode-fixture/';
  const urls = [1, 2, 3].map((episode) =>
    hls
      ? `/api/proxy/m3u8?episode-fixture=${episode}`
      : `${prefix}${episode}.mp4`,
  );
  const detail = {
    id,
    source,
    title: 'Episode Fixture',
    source_name: 'Playback QA',
    episodes: urls,
    episodes_titles: labels,
    poster: '',
    year: '2026',
    desc: '',
    type_name: '短劇',
  };
  let preparationRequests = 0;
  await page.route('**/api/detail?**', (route) =>
    route.fulfill({ json: detail }),
  );
  await page.route('**/api/search?**', (route) =>
    route.fulfill({ json: { results: [detail] } }),
  );
  await page.route(
    (url) =>
      url.pathname === '/api/proxy/m3u8' &&
      url.searchParams.has('episode-fixture'),
    (route) => {
      const episode = new URL(route.request().url()).searchParams.get(
        'episode-fixture',
      );
      return route.fulfill({
        contentType: 'application/vnd.apple.mpegurl',
        body: `#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:${duration}\n#EXT-X-PLAYLIST-TYPE:VOD\n#EXTINF:${duration},\n/episode-fixture/${episode}.ts\n#EXT-X-ENDLIST\n`,
      });
    },
  );
  await page.route(`**${prefix}*`, async (route) => {
    const path = new URL(route.request().url()).pathname;
    const episode = Number(path.split('/').pop()?.split('.')[0]);
    const preparing =
      source === 'hongguo' && route.request().headers().range === 'bytes=0-0';
    if (episode === 2 && preparing) {
      preparationRequests++;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
    if (episode === 2) await beforeSecondEpisode?.(preparing);
    await sendClip(route, path.endsWith('.ts'), episode, duration);
  });
  const params = new URLSearchParams({
    source,
    id,
    title: detail.title,
    year: detail.year,
  });
  await page.goto(`${origin}/play?${params}`);
  const initialState = await page.waitForFunction((selector) => {
    const video = document.querySelector<HTMLVideoElement>(selector);
    if (video && !video.paused) return 'playing';
    if (document.querySelector('[aria-label="Start playback"]'))
      return 'blocked';
  }, activeVideo);
  if ((await initialState.jsonValue()) === 'blocked')
    await page
      .getByRole('button', { name: 'Start playback', exact: true })
      .click();
  await expectPlayingColor(page, 0);
  return () => preparationRequests;
}

async function expectPlayingColor(page: Page, channel: number) {
  await page.waitForFunction(
    ({ selector, channel }) => {
      const video = document.querySelector<HTMLVideoElement>(selector);
      if (
        !video ||
        video.paused ||
        video.readyState < 2 ||
        video.currentTime < 0.1
      )
        return false;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(video, 0, 0, 1, 1);
      const color = ctx.getImageData(0, 0, 1, 1).data;
      return (
        color[channel] > 160 &&
        [0, 1, 2].every((i) => i === channel || color[i] < 90)
      );
    },
    { selector: activeVideo, channel },
  );
}

async function selectSpeed(page: Page, speed: string) {
  const settings = page.getByRole('button', {
    name: 'Player settings',
    exact: true,
  });
  await settings.evaluate((button) => (button as HTMLButtonElement).click());
  await page.getByLabel('Playback speed').selectOption(speed);
  await settings.evaluate((button) => (button as HTMLButtonElement).click());
  await expect
    .poll(() =>
      page
        .locator(activeVideo)
        .evaluate((v: HTMLVideoElement) => v.playbackRate),
    )
    .toBe(Number(speed));
}

async function endEpisode(page: Page) {
  await page.locator(activeVideo).evaluate((video: HTMLVideoElement) => {
    video.currentTime = video.duration - 0.33;
  });
}

async function reachEpisodeEnd(page: Page) {
  await page.locator(activeVideo).evaluate((video: HTMLVideoElement) => {
    return new Promise<void>((resolve) => {
      video.addEventListener(
        'ended',
        () => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        },
        { once: true },
      );
      video.currentTime = video.duration - 0.33;
    });
  });
}

function holdSecondEpisode(holdPreparation: boolean) {
  let requested!: () => void;
  let release!: () => void;
  const started = new Promise<void>((resolve) => {
    requested = resolve;
  });
  const blocked = new Promise<void>((resolve) => {
    release = resolve;
  });
  const intercept = async (preparing: boolean) => {
    if (preparing !== holdPreparation) return;
    requested();
    await blocked;
  };
  return { started, release, intercept };
}

async function waitForStandby(page: Page) {
  await page.waitForFunction((selector) => {
    const video = document.querySelector<HTMLVideoElement>(selector);
    return (
      video && video.paused && video.readyState >= 3 && video.videoWidth > 0
    );
  }, standbyVideo);
}

test.use({
  channel: process.env.LUNATV_FIXTURE_CHANNEL,
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
});
test.beforeEach(async ({ context }) => {
  const result = await context.request.post(`${origin}/api/login`, {
    data: {
      username: 'canary-handoff',
      password: process.env.LUNATV_FIXTURE_PASSWORD ?? 'lunatv-local-fixture',
    },
  });
  expect(result.ok()).toBe(true);
});

for (const source of ['eightmovie', 'hongguo', 'fixture-hls'] as const) {
  test(`${source} displays a buffered frame with no loading mask or control flash`, async ({
    page,
  }) => {
    await startFixture(page, source, 850);
    await selectSpeed(page, '1.5');
    await page
      .getByRole('button', { name: 'Page Fullscreen', exact: true })
      .evaluate((button) => (button as HTMLButtonElement).click());
    await expect(page.locator('.player-container')).toHaveAttribute(
      'data-page-fullscreen',
      'true',
    );
    await waitForStandby(page);
    await expect(page.locator('.player-controls')).not.toHaveClass(
      /\bvisible\b/,
    );

    const handoff = page.evaluate(
      async ({ activeVideo, standbyVideo, loadingMask }) => {
        const outgoing = document.querySelector<HTMLVideoElement>(activeVideo)!;
        const incoming =
          document.querySelector<HTMLVideoElement>(standbyVideo)!;
        return new Promise<{
          gapMs: number;
          blank: boolean;
          mask: boolean;
          controls: boolean;
          reused: boolean;
        }>((resolve, reject) => {
          let end = 0;
          let blank = false;
          let mask = false;
          let controls = false;
          outgoing.addEventListener(
            'ended',
            () => {
              end = performance.now();
            },
            { once: true },
          );
          const check = () => {
            const active =
              document.querySelector<HTMLVideoElement>(activeVideo);
            blank ||=
              !active || active.readyState < 2 || active.videoWidth === 0;
            mask ||= !!document.querySelector(loadingMask);
            controls ||= !!document.querySelector('.player-controls.visible');
            if (end && active !== outgoing) {
              clearTimeout(timeout);
              resolve({
                gapMs: performance.now() - end,
                blank,
                mask,
                controls,
                reused: active === incoming,
              });
            } else if (performance.now() < deadline)
              requestAnimationFrame(check);
          };
          const deadline = performance.now() + 9000;
          const timeout = setTimeout(
            () => reject(new Error('Handoff did not complete')),
            9000,
          );
          requestAnimationFrame(check);
        });
      },
      { activeVideo, standbyVideo, loadingMask },
    );
    const result = await handoff;
    expect(result).toMatchObject({
      blank: false,
      mask: false,
      controls: false,
      reused: true,
    });
    expect(result.gapMs).toBeLessThan(350);
    console.log(
      `${source} EOF to visible frame: ${Math.round(result.gapMs)} ms`,
    );
    await expectPlayingColor(page, 1);
    await expect(page.locator('.player-container')).toHaveAttribute(
      'data-page-fullscreen',
      'true',
    );
    await expect
      .poll(() =>
        page
          .locator(activeVideo)
          .evaluate((v: HTMLVideoElement) => v.playbackRate),
      )
      .toBe(1.5);
    await waitForStandby(page);
    await endEpisode(page);
    await expectPlayingColor(page, 2);
    await expect(page.locator(standbyVideo)).toHaveCount(0);
    await expect
      .poll(() =>
        page
          .locator(activeVideo)
          .evaluate((v: HTMLVideoElement) => v.playbackRate),
      )
      .toBe(1.5);
  });
}

test('media buffering starts in the last minute at the selected speed', async ({
  page,
}) => {
  const nextMediaRequests: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/episode-fixture/2.mp4')
      nextMediaRequests.push(request.url());
  });
  await startFixture(page, 'eightmovie', 0, 72);
  await selectSpeed(page, '0.75');
  await page.locator(activeVideo).evaluate((video: HTMLVideoElement) => {
    video.currentTime = video.duration - 61.5 * video.playbackRate;
  });
  await expect
    .poll(() =>
      page.locator(activeVideo).evaluate((video: HTMLVideoElement) => ({
        seeking: video.seeking,
        inTestRange:
          (video.duration - video.currentTime) / video.playbackRate < 61.5,
      })),
    )
    .toEqual({ seeking: false, inTestRange: true });
  await expect(page.locator(standbyVideo)).toHaveCount(0);
  expect(nextMediaRequests).toHaveLength(0);
  await waitForStandby(page);
  const secondsLeft = await page
    .locator(activeVideo)
    .evaluate(
      (video: HTMLVideoElement) =>
        (video.duration - video.currentTime) / video.playbackRate,
    );
  expect(secondsLeft).toBeLessThanOrEqual(60);
  expect(secondsLeft).toBeGreaterThan(57);
  expect(nextMediaRequests.length).toBeGreaterThan(0);
});

for (const source of ['eightmovie', 'hongguo'] as const) {
  test(`${source} keeps the outgoing frame if the next episode arrives just after EOF`, async ({
    page,
  }) => {
    const gate = holdSecondEpisode(source === 'hongguo');
    try {
      await startFixture(page, source, 0, 10, gate.intercept);
      await gate.started;
      const outgoing = await page.locator(activeVideo).elementHandle();
      const incoming =
        source === 'eightmovie'
          ? await page.locator(standbyVideo).elementHandle()
          : null;
      await reachEpisodeEnd(page);
      expect(await page.locator(loadingMask).count()).toBe(0);
      expect(await outgoing?.evaluate((node) => node.isConnected)).toBe(true);
      if (source === 'eightmovie') {
        expect(await incoming?.evaluate((node) => node.isConnected)).toBe(true);
      }
      gate.release();
      await expectPlayingColor(page, 1);
      expect(await outgoing?.evaluate((node) => node.isConnected)).toBe(false);
      if (source === 'eightmovie') {
        expect(
          await incoming?.evaluate(
            (node, selector) => node === document.querySelector(selector),
            activeVideo,
          ),
        ).toBe(true);
      }
    } finally {
      gate.release();
    }
  });
}

test('slow Hongguo preparation is reused at EOF and keeps the selected speed', async ({
  page,
}) => {
  const gate = holdSecondEpisode(true);
  try {
    const requests = await startFixture(page, 'hongguo', 0, 10, gate.intercept);
    await gate.started;
    await selectSpeed(page, '1.25');
    await reachEpisodeEnd(page);
    expect(await page.locator(loadingMask).count()).toBe(0);
    await expect(page.locator(loadingMask)).toHaveCount(1, { timeout: 3000 });
    gate.release();
    await expectPlayingColor(page, 1);
    expect(requests()).toBe(1);
    await expect
      .poll(() =>
        page
          .locator(activeVideo)
          .evaluate((v: HTMLVideoElement) => v.playbackRate),
      )
      .toBe(1.25);
  } finally {
    gate.release();
  }
});

test('a blocked standby play falls back to the active video and keeps the selected speed', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      return this.closest('[data-episode-standby]')
        ? Promise.reject(
            new DOMException('Standby play blocked', 'NotAllowedError'),
          )
        : play.call(this);
    };
  });
  await startFixture(page, 'eightmovie');
  await selectSpeed(page, '0.75');
  await waitForStandby(page);
  const outgoing = await page.locator(activeVideo).elementHandle();
  await endEpisode(page);
  await expectPlayingColor(page, 1);
  expect(
    await outgoing?.evaluate(
      (video, selector) => video === document.querySelector(selector),
      activeVideo,
    ),
  ).toBe(true);
  await expect
    .poll(() =>
      page
        .locator(activeVideo)
        .evaluate((v: HTMLVideoElement) => v.playbackRate),
    )
    .toBe(0.75);
});

test('a failed Hongguo standby falls back without waiting for completed preparation', async ({
  page,
}) => {
  await startFixture(page, 'hongguo');
  await waitForStandby(page);
  await page.locator(standbyVideo).evaluate((video) => {
    Object.defineProperty(video, 'error', {
      value: { code: 2, message: 'Test network error' },
    });
    video.dispatchEvent(new Event('error'));
  });
  await expect(page.locator(standbyVideo)).toHaveCount(0);
  await reachEpisodeEnd(page);
  await expect
    .poll(
      () =>
        page
          .locator(activeVideo)
          .evaluate((video: HTMLVideoElement) => video.currentSrc),
      {
        timeout: 1200,
      },
    )
    .toContain('/2.mp4');
  await expectPlayingColor(page, 1);
});

test('manual selection cancels a pending handoff, keeps speed and allows final replay', async ({
  page,
}) => {
  const gate = holdSecondEpisode(true);
  try {
    await startFixture(page, 'hongguo', 0, 10, gate.intercept);
    await gate.started;
    await selectSpeed(page, '2');
    await reachEpisodeEnd(page);
    expect(await page.locator(loadingMask).count()).toBe(0);
    await page
      .getByRole('button', { name: labels[2], exact: true })
      .evaluate((button) => (button as HTMLButtonElement).click());
  } finally {
    gate.release();
  }
  await expectPlayingColor(page, 2);
  await expect(page.locator(standbyVideo)).toHaveCount(0);
  await endEpisode(page);
  await expect
    .poll(() =>
      page.locator(activeVideo).evaluate((v: HTMLVideoElement) => v.ended),
    )
    .toBe(true);
  await page
    .getByRole('button', { name: 'Play', exact: true })
    .evaluate((button) => (button as HTMLButtonElement).click());
  await expectPlayingColor(page, 2);
  await expect
    .poll(() =>
      page
        .locator(activeVideo)
        .evaluate((v: HTMLVideoElement) => v.playbackRate),
    )
    .toBe(2);
});
