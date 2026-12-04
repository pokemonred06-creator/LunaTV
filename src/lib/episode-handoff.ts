const FIRST_FRAME_TIMEOUT_MS = 650;

export function canStartPreloadedEpisode(
  video: HTMLVideoElement | null,
): video is HTMLVideoElement {
  return (
    !!video &&
    !video.error &&
    !video.seeking &&
    video.paused &&
    video.readyState >= 3 &&
    video.videoWidth > 0 &&
    Number.isFinite(video.duration)
  );
}

/** Keep the outgoing picture visible until playback and frame presentation both succeed. */
export function playToFirstEpisodeFrame(
  video: HTMLVideoElement,
  play: () => Promise<void> | undefined,
  signal: AbortSignal,
): Promise<boolean> {
  if (signal.aborted) return Promise.resolve(false);
  return new Promise((resolve) => {
    let frameId: number | undefined;
    let settled = false;
    let played = false;
    let presented = typeof video.requestVideoFrameCallback !== 'function';
    const fail = () => finish(false);
    const timer = window.setTimeout(fail, FIRST_FRAME_TIMEOUT_MS);
    const finish = (success: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (frameId !== undefined) video.cancelVideoFrameCallback(frameId);
      signal.removeEventListener('abort', fail);
      video.removeEventListener('error', fail);
      resolve(success);
    };
    const ready = () => {
      if (played && presented) finish(true);
    };
    signal.addEventListener('abort', fail, { once: true });
    video.addEventListener('error', fail, { once: true });
    if (!presented) {
      frameId = video.requestVideoFrameCallback(() => {
        frameId = undefined;
        presented = true;
        ready();
      });
    }
    try {
      Promise.resolve(play()).then(() => {
        played = true;
        ready();
      }, fail);
    } catch {
      fail();
    }
  });
}
