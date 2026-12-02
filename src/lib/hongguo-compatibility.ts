import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { mkdtemp, open, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import 'server-only';

import { fetchHongguoCore, HongguoError, resolveHongguoMedia } from './hongguo';

const INPUT_LIMIT = 32 * 1024 * 1024;
const OUTPUT_LIMIT = 64 * 1024 * 1024;
const TTL = 10 * 60_000;
const DEADLINE = 120_000;
const PREFIX = 'lunatv-hongguo-h264-';
type Entry = {
  directory: string;
  output: string;
  size: number;
  touched: number;
  users: number;
  done: boolean;
  controller: AbortController;
  ready: Promise<void>;
};
type Prepare = (directory: string, signal: AbortSignal) => Promise<number>;

/** One bounded job per episode; waiting clients and open streams pin the entry. */
export class HongguoCompatibilityCache {
  private entries = new Map<string, Entry>();
  private active = 0;
  private queue: Promise<void> = Promise.resolve();
  constructor(
    private limit = 2,
    private maximum = 4,
    private deadline = DEADLINE,
  ) {}
  private async remove(key: string, entry: Entry) {
    if (this.entries.get(key) === entry) this.entries.delete(key);
    await rm(entry.directory, { recursive: true, force: true });
  }
  async sweep() {
    for (const [key, entry] of this.entries) {
      if (entry.done && !entry.users && Date.now() - entry.touched > TTL)
        await this.remove(key, entry);
    }
  }
  async acquire(key: string, prepare: Prepare, signal: AbortSignal) {
    // Serialize only admission, not conversion. Prevent concurrent misses from
    // exceeding the process or disk bound while mkdtemp/eviction yields.
    const prior = this.queue;
    let unlock!: () => void;
    this.queue = new Promise<void>((resolve) => {
      unlock = resolve;
    });
    await prior;
    let entry: Entry;
    try {
      if (signal.aborted) throw new HongguoError('播放請求已取消', 499);
      const existing = this.entries.get(key);
      if (existing && !existing.controller.signal.aborted) entry = existing;
      else {
        if (this.active >= this.limit || existing)
          throw new HongguoError('相容播放忙碌中，請稍後重試', 503);
        await this.sweep();
        if (this.entries.size >= this.maximum) {
          const evict = [...this.entries]
            .filter(([, e]) => e.done && !e.users)
            .sort((a, b) => a[1].touched - b[1].touched)[0];
          if (!evict) throw new HongguoError('相容播放忙碌中，請稍後重試', 503);
          await this.remove(...evict);
        }
        const directory = await mkdtemp(path.join(tmpdir(), PREFIX));
        const controller = new AbortController();
        entry = {
          directory,
          output: path.join(directory, 'output.mp4'),
          size: 0,
          users: 0,
          touched: Date.now(),
          done: false,
          controller,
          ready: Promise.resolve(),
        };
        this.entries.set(key, entry);
        this.active++;
        const job = entry;
        const timer = setTimeout(() => controller.abort(), this.deadline);
        job.ready = Promise.resolve()
          .then(() => prepare(directory, controller.signal))
          .then((size) => {
            if (
              controller.signal.aborted ||
              !Number.isSafeInteger(size) ||
              size <= 0 ||
              size > OUTPUT_LIMIT
            )
              throw new Error('Invalid compatibility output');
            job.size = size;
            job.done = true;
          })
          .catch(async () => {
            await this.remove(key, job);
            throw new HongguoError('相容影片準備失敗，請稍後重試', 502);
          })
          .finally(() => {
            clearTimeout(timer);
            this.active--;
          });
        void job.ready.catch(() => {
          /* All waiters get the sanitized failure. */
        });
      }
      entry.users++;
      entry.touched = Date.now();
    } finally {
      unlock();
    }
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      entry.users--;
      entry.touched = Date.now();
      if (!entry.users && !entry.done) entry.controller.abort();
    };
    let abort!: () => void;
    try {
      await Promise.race([
        entry.ready,
        new Promise<never>((_, reject) => {
          abort = () => reject(new HongguoError('播放請求已取消', 499));
          signal.addEventListener('abort', abort, { once: true });
          if (signal.aborted) abort();
        }),
      ]);
      return { entry, release };
    } catch (error) {
      release();
      throw error;
    } finally {
      signal.removeEventListener('abort', abort);
    }
  }
}

function run(
  binary: string,
  args: string[],
  signal: AbortSignal,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      signal,
      killSignal: 'SIGKILL',
    });
    let output = '',
      bytes = 0,
      failed = false;
    const fail = () => {
      failed = true;
      child.kill('SIGKILL');
      reject(new Error('Media processing failed'));
    };
    child.stdout.on('data', (chunk: Buffer) => {
      output += chunk.toString();
      if (output.length > 128 * 1024) fail();
    });
    // Decoder paths and source metadata must not leak to logs or clients.
    child.stderr.on('data', (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > 128 * 1024) fail();
    });
    child.on('error', fail);
    child.on('close', (code) => {
      if (!failed && code === 0) resolve(output);
      else reject(new Error('Media processing failed'));
    });
  });
}

async function probe(file: string, signal: AbortSignal) {
  const data = JSON.parse(
    await run(
      'ffprobe',
      [
        '-v',
        'error',
        '-show_entries',
        'stream=codec_type,codec_name,width,height:format=duration',
        '-of',
        'json',
        file,
      ],
      signal,
    ),
  );
  const video = data.streams?.find(
    (stream: { codec_type: string }) => stream.codec_type === 'video',
  );
  const duration = Number(data.format?.duration);
  if (
    !video ||
    !(video.width > 0 && video.height > 0) ||
    !Number.isFinite(duration) ||
    duration <= 0 ||
    duration > 600 ||
    video.width * video.height > 3840 * 2160
  )
    throw new Error('Unsupported episode dimensions or duration');
  return { video, duration };
}

async function prepare(
  series: string,
  vid: string,
  directory: string,
  signal: AbortSignal,
) {
  const mediaPath = await resolveHongguoMedia(series, vid, signal);
  const response = await fetchHongguoCore(mediaPath, {
    signal,
    stream: true,
    timeout: 100_000,
  });
  if (
    response.status !== 200 ||
    !/^video\/mp4(?:;|$)/i.test(response.headers.get('content-type') || '') ||
    !response.body ||
    Number(response.headers.get('content-length')) > INPUT_LIMIT
  ) {
    await response.body?.cancel();
    throw new Error('Invalid media');
  }
  const input = path.join(directory, 'input.mp4');
  const output = path.join(directory, 'output.mp4');
  const handle = await open(input, 'wx', 0o600);
  const reader = response.body.getReader();
  let bytes = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      bytes += part.value.byteLength;
      if (signal.aborted || bytes > INPUT_LIMIT)
        throw new Error('Media budget exceeded');
      let offset = 0;
      while (offset < part.value.length) {
        const result = await handle.write(
          part.value,
          offset,
          part.value.length - offset,
        );
        if (!result.bytesWritten) throw new Error('Media write failed');
        offset += result.bytesWritten;
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
    await handle.close();
  }
  const original = await probe(input, signal);
  await run(
    'ffmpeg',
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-nostdin',
      '-threads',
      '2',
      '-i',
      input,
      '-map',
      '0:v:0',
      '-map',
      '0:a:0?',
      '-map_metadata',
      '-1',
      '-sn',
      '-dn',
      '-c:v',
      'libx264',
      '-threads',
      '2',
      '-filter_threads',
      '1',
      '-preset',
      'ultrafast',
      '-crf',
      '24',
      '-maxrate',
      '2000k',
      '-bufsize',
      '4000k',
      '-vf',
      "scale='if(gte(iw,ih),min(iw,1280),min(iw,720))':'if(gte(iw,ih),min(ih,720),min(ih,1280))':force_original_aspect_ratio=decrease:force_divisible_by=2",
      '-pix_fmt',
      'yuv420p',
      '-tag:v',
      'avc1',
      '-c:a',
      'aac',
      '-b:a',
      '128k',
      '-ac',
      '2',
      '-movflags',
      '+faststart',
      '-fs',
      String(OUTPUT_LIMIT),
      output,
    ],
    signal,
  );
  const converted = await probe(output, signal);
  const factor = Math.min(
    1,
    1280 / Math.max(original.video.width, original.video.height),
    720 / Math.min(original.video.width, original.video.height),
  );
  const width = Math.floor((original.video.width * factor) / 2) * 2;
  const height = Math.floor((original.video.height * factor) / 2) * 2;
  if (
    converted.video.codec_name !== 'h264' ||
    Math.abs(original.duration - converted.duration) > 0.5 ||
    Math.abs(width - converted.video.width) > 2 ||
    Math.abs(height - converted.video.height) > 2
  )
    throw new Error('Incomplete media conversion');
  await rm(input);
  return (await stat(output)).size;
}

export function compatibilityRange(
  range: string | null,
  size: number,
): { start: number; end: number } | null {
  if (!range) return { start: 0, end: size - 1 };
  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!match || (!match[1] && !match[2])) return null;
  const a = match[1] ? Number(match[1]) : null;
  const b = match[2] ? Number(match[2]) : null;
  if (
    [a, b].some(
      (value) => value !== null && (!Number.isSafeInteger(value) || value < 0),
    )
  )
    return null;
  const start = a ?? Math.max(0, size - (b || 0));
  const end = a === null ? size - 1 : Math.min(b ?? size - 1, size - 1);
  return start >= size || end < start ? null : { start, end };
}

const state = globalThis as typeof globalThis & {
  __hongguoCompatibility?: {
    cache: HongguoCompatibilityCache;
    timer: ReturnType<typeof setInterval>;
  };
};
function cache() {
  if (!state.__hongguoCompatibility) {
    const instance = new HongguoCompatibilityCache();
    const timer = setInterval(() => {
      void instance.sweep().catch(() => {});
    }, 60_000);
    timer.unref();
    state.__hongguoCompatibility = { cache: instance, timer };
    // Recover only this feature's abandoned private directories after a crash.
    void (async () => {
      for (const name of (await readdir(tmpdir())).filter((name) =>
        name.startsWith(PREFIX),
      )) {
        const directory = path.join(tmpdir(), name);
        if (Date.now() - (await stat(directory)).mtimeMs > 60 * 60_000)
          await rm(directory, { recursive: true, force: true });
      }
    })().catch(() => {});
  }
  return state.__hongguoCompatibility.cache;
}

/** Call only AFTER authentication, source permission and episode membership checks. */
export async function serveHongguoCompatibility(
  request: Request,
  series: string,
  vid: string,
): Promise<Response> {
  const { entry, release } = await cache().acquire(
    `${series}/${vid}`,
    (dir, signal) => prepare(series, vid, dir, signal),
    request.signal,
  );
  const headers = new Headers({
    'Cache-Control': 'private, no-store',
    'Content-Type': 'video/mp4',
    'X-Content-Type-Options': 'nosniff',
    'Accept-Ranges': 'bytes',
    'X-LunaTV-Video-Codec': 'h264',
  });
  try {
    const range = request.headers.get('range');
    const selected = compatibilityRange(range, entry.size);
    if (!selected) {
      headers.set('Content-Range', `bytes */${entry.size}`);
      release();
      return new Response(null, { status: 416, headers });
    }
    headers.set('Content-Length', String(selected.end - selected.start + 1));
    if (range)
      headers.set(
        'Content-Range',
        `bytes ${selected.start}-${selected.end}/${entry.size}`,
      );
    if (request.method === 'HEAD') {
      release();
      return new Response(null, { status: range ? 206 : 200, headers });
    }
    const stream = createReadStream(entry.output, {
      ...selected,
      signal: request.signal,
    });
    stream.once('close', release);
    return new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>, {
      status: range ? 206 : 200,
      headers,
    });
  } catch (error) {
    release();
    throw error;
  }
}
