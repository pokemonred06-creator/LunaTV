export const EPISODE_HANDOFF_GRACE_MS = 2000;

/** Keep the outgoing picture visible until playback and frame presentation both succeed. */
export function playToFirstEpisodeFrame(
  video: HTMLVideoElement,
  play: () => Promise<void> | undefined,
  signal: AbortSignal,
  timeoutMs: number,
): Promise<boolean> {
  if (signal.aborted || timeoutMs <= 0) return Promise.resolve(false);
  return new Promise((resolve) => {
    let frameId: number | undefined;
    let settled = false;
    let played = false;
    let presented = typeof video.requestVideoFrameCallback !== 'function';
    const fail = () => finish(false);
    const timer = window.setTimeout(fail, timeoutMs);
    const finish = (success: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (frameId !== undefined) video.cancelVideoFrameCallback(frameId);
      signal.removeEventListener('abort', fail);
      video.removeEventListener('error', fail);
      video.removeEventListener('playing', onPlaying);
      resolve(success);
    };
    const ready = () => {
      if (played && presented && video.readyState >= 2 && video.videoWidth > 0) {
        finish(true);
      }
    };
    const onPlaying = () => {
      played = true;
      ready();
    };
    signal.addEventListener('abort', fail, { once: true });
    video.addEventListener('error', fail, { once: true });
    video.addEventListener('playing', onPlaying, { once: true });
    try {
      if (!presented) {
        frameId = video.requestVideoFrameCallback(() => {
          frameId = undefined;
          presented = true;
          ready();
        });
      }
      void play()?.then(onPlaying, fail);
    } catch {
      fail();
    }
  });
}
