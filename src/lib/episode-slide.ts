// Visual feedback only. The play page still owns episode selection and playback.
export type EpisodeStep = -1 | 1;
export type EpisodePreview = { url: string; label: string };
export type EpisodeSlide = ReturnType<typeof createEpisodeSlide>;

// Capture one muted frame on demand, not a second playing stream. Unsupported
// formats, data saver, slow networks and decoder errors keep the poster/label.
function captureFrame(url: string, canvas: HTMLCanvasElement): () => void {
  const media = new URL(url, location.href);
  if (media.origin !== location.origin ||
      !(/\.mp4$/i.test(media.pathname) || media.pathname === '/api/proxy/mp4') ||
      (navigator as Navigator & {connection?: {saveData?: boolean}}).connection?.saveData)
    return () => {};
  const v = document.createElement('video');
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    clearTimeout(timeout);
    v.onloadeddata = v.onerror = null;
    v.removeAttribute('src');
    v.load();
  };
  const timeout = setTimeout(stop, 1800);
  v.muted = true;
  v.playsInline = true;
  v.preload = 'auto';
  v.onerror = stop;
  v.onloadeddata = () => {
    try {
      if (v.videoWidth && v.videoHeight) {
        const scale = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight));
        canvas.width = Math.max(1, Math.round(v.videoWidth * scale));
        canvas.height = Math.max(1, Math.round(v.videoHeight * scale));
        const ctx = canvas.getContext('2d');
        if (ctx) { ctx.drawImage(v, 0, 0, canvas.width, canvas.height); canvas.hidden = false; }
      }
    } catch { /* Poster remains visible. */ } finally { stop(); }
  };
  v.src = media.href;
  return stop;
}

export function createEpisodeSlide(
  picture: HTMLElement, card: HTMLElement,
  neighbor: (step: EpisodeStep) => EpisodePreview | null,
) {
  const canvas = card.querySelector('canvas')!;
  const caption = card.querySelector('span')!;
  let phase: 'idle' | 'drag' | 'settle' | 'hold' = 'idle';
  let target: EpisodePreview | null = null;
  let side: EpisodeStep | 0 = 0, height = 0;
  let stopPreview = () => {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const translate = (el: HTMLElement, y: number) => {
    el.style.transform = 'translate3d(0,' + y + 'px,0)';
  };
  function reset() {
    clearTimeout(timer);
    stopPreview(); stopPreview = () => {};
    phase = 'idle'; side = 0; target = null; height = 0;
    picture.style.removeProperty('transition'); picture.style.removeProperty('transform');
    card.style.removeProperty('transition'); card.style.removeProperty('transform');
    card.hidden = canvas.hidden = true;
    caption.textContent = '';
  }
  function move(y: number) {
    if (reduced() || phase === 'settle') return;
    if (phase === 'hold') reset();
    if (phase === 'idle') {
      height = picture.offsetHeight;
      if (!height) return;
      phase = 'drag';
    }
    const dir: EpisodeStep = y <= 0 ? 1 : -1;
    if (dir !== side) {
      stopPreview(); canvas.hidden = true;
      side = dir; target = neighbor(dir); card.hidden = !target;
      caption.textContent = target?.label || '';
      if (target) stopPreview = captureFrame(target.url, canvas);
    }
    // At a boundary, provide resistance, not an empty adjacent episode.
    const offset = target ? Math.max(-height, Math.min(height, y)) :
      Math.sign(y) * Math.min(Math.abs(y) * 0.22, 38);
    translate(picture, offset);
    if (target) translate(card, side * height + offset);
  }
  function finish(step: EpisodeStep | null, select: (step: EpisodeStep) => void) {
    if (reduced() || phase !== 'drag') {
      reset(); if (step && neighbor(step)) select(step);
      return;
    }
    const landing = step && side === step && target && neighbor(step)?.url === target.url ? target : null;
    phase = 'settle';
    const transition = 'transform 185ms cubic-bezier(.2,.7,.25,1)';
    picture.style.transition = card.style.transition = transition;
    translate(picture, landing ? -side * height : 0);
    if (target) translate(card, landing ? 0 : side * height);
    timer = setTimeout(() => {
      if (!step || !landing || neighbor(step)?.url !== landing.url) { reset(); return; }
      // Keep the centered preview above the old tech until the new source owns
      // a decoded frame. An error/slow source must not hide the player forever.
      phase = 'hold';
      picture.style.transition = 'none'; picture.style.removeProperty('transform');
      card.style.transition = 'none';
      timer = setTimeout(reset, 2000);
      select(step);
    }, 190);
  }
  return {
    move, finish, reset,
    busy: () => phase === 'settle',
    cancelGesture: () => { if (phase !== 'hold') reset(); },
    ready: (url: string) => { if (phase === 'hold' && target?.url === url) reset(); },
  };
}
