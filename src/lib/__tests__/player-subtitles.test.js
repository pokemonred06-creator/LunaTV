const { installPlayerSubtitle } = require('@/lib/player-subtitles');

test('reveals only this caption display despite the custom-player stock UI rule, then restores it', () => {
  const root = document.createElement('div');
  root.innerHTML = '<div class="vjs-text-track-display"></div>';
  const display = root.firstElementChild;
  const player = {
    el: () => root,
    addRemoteTextTrack: () => ({ track: {} }),
    removeRemoteTextTrack: jest.fn(),
    isDisposed: () => false,
  };
  const cleanup = installPlayerSubtitle(
    player,
    '/api/eightmovie/media/21119/1.vtt',
  );
  expect(display.style.display).toBe('block');
  expect(display.style.position).toBe('absolute');
  expect(display.style.bottom).toContain('64px');
  expect(display.style.getPropertyPriority('display')).toBe('important');
  cleanup();
  expect(display.style.display).toBe('');
  expect(display.style.position).toBe('');
  expect(display.style.bottom).toBe('');
});
test('scopes caption source and cleans up precisely the installed track', () => {
  const track = { track: { mode: 'disabled' } };
  const player = {
    addRemoteTextTrack: jest.fn(() => track),
    removeRemoteTextTrack: jest.fn(),
    isDisposed: () => false,
  };
  const cleanup = installPlayerSubtitle(
    player,
    '/api/eightmovie/media/21119/1.vtt',
  );
  expect(track.track.mode).toBe('showing');
  expect(player.addRemoteTextTrack).toHaveBeenCalledWith(
    expect.objectContaining({
      kind: 'subtitles',
      src: '/api/eightmovie/media/21119/1.vtt',
    }),
    true,
  );
  cleanup();
  expect(player.removeRemoteTextTrack).toHaveBeenCalledWith(track);
  player.addRemoteTextTrack.mockClear();
  expect(
    installPlayerSubtitle(player, 'https://evil.test/sub.vtt'),
  ).toBeUndefined();
  expect(player.addRemoteTextTrack).not.toHaveBeenCalled();
});
