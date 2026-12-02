export type VideoOrientation = 'unknown' | 'portrait' | 'landscape';
export type PortraitFitMode = 'auto' | 'upright' | 'rotated';

export interface PlayerRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface PlayerPosition {
  x: number;
  y: number;
}

/** Use decoded video dimensions, not the window orientation or content label. */
export function getVideoOrientation(
  width: number,
  height: number,
): VideoOrientation {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return 'unknown';
  }
  return height > width ? 'portrait' : 'landscape';
}

/** Choose the larger contain fit in Auto; manual90 applies only to portrait media. */
export function getPortraitFullscreenRotation(
  orientation: VideoOrientation,
  viewportWidth: number,
  viewportHeight: number,
  mode: PortraitFitMode = 'auto',
  mobileUi = false,
): boolean {
  if (orientation !== 'portrait') return false;
  if (mode === 'rotated') return true;
  if (mode === 'upright' || !mobileUi) return false;
  return (
    Number.isFinite(viewportWidth) &&
    Number.isFinite(viewportHeight) &&
    viewportWidth > 0 &&
    viewportHeight > 0 &&
    viewportWidth > viewportHeight
  );
}

/**
 * Fit the entire mobile player, including controls, using decoded dimensions.
 * Auto may rotate either orientation; the existing manual90 remains portrait-only.
 */
export function getFullscreenRotation(
  videoWidth: number,
  videoHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  mode: PortraitFitMode = 'auto',
  mobileUi = false,
): boolean {
  const orientation = getVideoOrientation(videoWidth, videoHeight);
  if (orientation === 'unknown') return false;
  if (mode === 'rotated') return orientation === 'portrait';
  if (mode === 'upright' || !mobileUi) return false;
  if (getVideoOrientation(viewportWidth, viewportHeight) === 'unknown') return false;

  // Ratios, not absolute media resolution, determine the larger contain fit.
  // Normalizing the media avoids overflow with very small positive dimensions.
  const longestVideoSide = Math.max(videoWidth, videoHeight);
  const normalizedWidth = videoWidth / longestVideoSide;
  const normalizedHeight = videoHeight / longestVideoSide;
  const upright = Math.min(
    viewportWidth / normalizedWidth,
    viewportHeight / normalizedHeight,
  );
  const rotated = Math.min(
    viewportHeight / normalizedWidth,
    viewportWidth / normalizedHeight,
  );
  const tolerance = Math.max(upright, rotated) * Number.EPSILON * 16;
  return rotated > upright + tolerance;
}

/** Bound a Safari visual viewport to finite layout coordinates and dimensions. */
function getVisibleLayoutViewport(
  layoutWidth: number,
  layoutHeight: number,
  visual?: {
    width: number;
    height: number;
    offsetLeft: number;
    offsetTop: number;
  },
): PlayerRect {
  if (getVideoOrientation(layoutWidth, layoutHeight) === 'unknown') {
    return { width: 0, height: 0, left: 0, top: 0 };
  }
  if (!visual || getVideoOrientation(visual.width, visual.height) === 'unknown') {
    return { width: layoutWidth, height: layoutHeight, left: 0, top: 0 };
  }

  const width = Math.min(layoutWidth, visual.width);
  const height = Math.min(layoutHeight, visual.height);
  const left = Number.isFinite(visual.offsetLeft)
    ? Math.min(Math.max(0, visual.offsetLeft), layoutWidth - width)
    : 0;
  const top = Number.isFinite(visual.offsetTop)
    ? Math.min(Math.max(0, visual.offsetTop), layoutHeight - height)
    : 0;
  return { width, height, left, top };
}

/** Optional fold APIs must not change ordinary browsers or a continuous screen. */
export function getVisiblePlayerViewport(
  layoutWidth: number, layoutHeight: number,
  visual?: {width:number;height:number;offsetLeft:number;offsetTop:number},
  fold?: {posture?:string;segments?:readonly PlayerRect[]},
): PlayerRect {
  const base=getVisibleLayoutViewport(layoutWidth,layoutHeight,visual);
  if(fold?.posture!=='folded'||!Array.isArray(fold.segments)) return base;
  const valid=fold.segments.filter(s=>s&&[s.left,s.top,s.width,s.height].every(Number.isFinite)&&s.left>=0&&s.top>=0&&s.width>0&&s.height>0);
  if(valid.length<2) return base;
  const visible=valid.map(s=>{
    const left=Math.max(base.left,s.left),top=Math.max(base.top,s.top);
    return {left,top,width:Math.min(base.left+base.width,s.left+s.width)-left,height:Math.min(base.top+base.height,s.top+s.height)-top};
  }).filter(s=>s.width>0&&s.height>0).sort((a,b)=>b.width*b.height-a.width*a.height||a.top-b.top||a.left-b.left);
  return visible[0]||base;
}

function clampUnit(value: number): number {
  return Math.max(0, Math.min(1, value));
}

/**
 * Map viewport coordinates back to the player's logical axes. The rectangle
 * must be its measured, transformed getBoundingClientRect() rectangle.
 * A clockwise quarter-turn maps logical +X to viewport +Y.
 */
export function getPlayerPosition(
  clientX: number,
  clientY: number,
  rect: PlayerRect,
  rotated: boolean,
): PlayerPosition {
  if (
    !Number.isFinite(clientX) ||
    !Number.isFinite(clientY) ||
    !Number.isFinite(rect.left) ||
    !Number.isFinite(rect.top) ||
    !Number.isFinite(rect.width) ||
    !Number.isFinite(rect.height) ||
    rect.width <= 0 ||
    rect.height <= 0
  ) {
    return { x: 0, y: 0 };
  }

  const viewportX = clampUnit((clientX - rect.left) / rect.width);
  const viewportY = clampUnit((clientY - rect.top) / rect.height);
  return rotated
    ? { x: viewportY, y: 1 - viewportX }
    : { x: viewportX, y: viewportY };
}

/** Signed logical horizontal movement; the seek owner clamps playback time. */
export function getPlayerSeekDelta(
  dx: number,
  dy: number,
  rect: PlayerRect,
  rotated: boolean,
): number {
  const displacement = rotated ? dy : dx;
  const span = rotated ? rect.height : rect.width;
  if (!Number.isFinite(displacement) || !Number.isFinite(span) || span <= 0) {
    return 0;
  }
  const delta = displacement / span;
  return Number.isFinite(delta) ? delta : 0;
}


/** Only mobile portrait media replaces the ordinary movie/desktop frame. */
export function getMobilePortraitFrameStyle(
  width: number,
  height: number,
  mobileUi: boolean,
  availableHeight?: number,
) {
  if (!mobileUi || getVideoOrientation(width, height) !== 'portrait') return undefined;
  const ratio = height / width;
  if (!Number.isFinite(ratio)) return undefined;
  return {
    aspectRatio: `${width} / ${height}`,
    // The parent supplies container-type:inline-size. A definite height avoids
    // WebKit resolving nested100% heights against the former auto-height frame.
    height: `min(70dvh, calc(100cqw * ${ratio})${Number.isFinite(availableHeight) && availableHeight! > 0 ? `, ${Math.floor(availableHeight!)}px` : ''})`,
    maxHeight: '70dvh',
  };
}
