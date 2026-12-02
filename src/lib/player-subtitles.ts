import type Player from 'video.js/dist/types/player';

/** Same-site authenticated captions only; source changes dispose the old track. */
export function installPlayerSubtitle(
  player: Player,
  src: string,
): (() => void) | undefined {
  if (!/^\/api\/eightmovie\/media\/[1-9]\d{0,9}\/[1-9]\d{0,9}\.vtt$/.test(src))
    return;
  const track = player.addRemoteTextTrack(
    { kind: 'subtitles', src, srclang: 'zh', label: '中文字幕', default: true },
    true,
  );
  const textTrack = (track as unknown as { track?: { mode: string } })?.track;
  if (textTrack) textTrack.mode = 'showing';
  // The custom player deliberately hides stock Video.js components. Opt in
  // only this authenticated caption track, and restore the original style.
  const display = player
    .el?.()
    ?.querySelector('.vjs-text-track-display') as HTMLElement | null;
  const styles: Record<string, string> = {
    display: 'block',
    position: 'absolute',
    top: '0',
    right: '0',
    left: '0',
    bottom: 'calc(64px + env(safe-area-inset-bottom, 0px))',
    'z-index': '2',
    'pointer-events': 'none',
  };
  const previous = Object.keys(styles).map((key) => ({
    key,
    value: display?.style.getPropertyValue(key) || '',
    priority: display?.style.getPropertyPriority(key) || '',
  }));
  for (const [key, value] of Object.entries(styles))
    display?.style.setProperty(key, value, 'important');
  return () => {
    if (!player.isDisposed()) player.removeRemoteTextTrack(track);
    for (const { key, value, priority } of previous) {
      if (value) display?.style.setProperty(key, value, priority);
      else display?.style.removeProperty(key);
    }
  };
}
