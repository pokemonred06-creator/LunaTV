import { getVisiblePlayerViewport, PlayerRect } from './player-fullscreen';

type ViewportEvents = Partial<
  Pick<EventTarget, 'addEventListener' | 'removeEventListener'>
>;
type Posture = ViewportEvents & { type?: string };
export type PlayerViewportWindow = Pick<
  Window,
  | 'innerWidth'
  | 'innerHeight'
  | 'visualViewport'
  | 'matchMedia'
  | 'addEventListener'
  | 'removeEventListener'
> & {
  navigator?: Navigator & { devicePosture?: Posture };
  viewport?: { segments?: readonly PlayerRect[] };
};

/** Safari exposes fold APIs behind flags; never require flags or a device UA. */
export function readPlayerViewport(source: PlayerViewportWindow) {
  let posture: string | undefined, segments: readonly PlayerRect[] | undefined;
  try {
    posture = source.navigator?.devicePosture?.type;
    if (!posture && source.matchMedia?.('(device-posture: folded)').matches)
      posture = 'folded';
    segments = source.viewport?.segments;
  } catch {
    /* Embedded/private browsers may expose inaccessible optional getters. */
  }
  return getVisiblePlayerViewport(
    source.innerWidth,
    source.innerHeight,
    source.visualViewport || undefined,
    { posture, segments },
  );
}

/** Folding/resizing must reflow the existing decoder, not recreate its source. */
export function subscribePlayerViewport(
  source: PlayerViewportWindow,
  update: () => void,
) {
  const cleanups: Array<() => void> = [];
  const watch = (target: ViewportEvents | null | undefined, event: string) => {
    if (typeof target?.addEventListener !== 'function') return;
    target.addEventListener(event, update);
    cleanups.push(() => target.removeEventListener?.(event, update));
  };
  watch(source, 'resize');
  watch(source.visualViewport, 'resize');
  watch(source.visualViewport, 'scroll');
  try {
    watch(source.navigator?.devicePosture, 'change');
    const media = source.matchMedia?.('(device-posture: folded)');
    if (typeof media?.addEventListener === 'function') watch(media, 'change');
    else if (typeof media?.addListener === 'function') {
      media.addListener(update);
      cleanups.push(() => media.removeListener(update));
    }
  } catch {
    /* Resize/visualViewport remain sufficient when fold APIs are absent. */
  }
  return () => cleanups.forEach((clean) => clean());
}
