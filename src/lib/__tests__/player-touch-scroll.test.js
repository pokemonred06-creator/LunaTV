/** @jest-environment node */
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(
  path.join(process.cwd(), 'src/components/VideoJsPlayer.tsx'),
  'utf8',
);
const css = source.match(/const CSS = `([\s\S]*?)`;/)[1];
const rule = (selector) =>
  css.split('\n').find((line) => line.startsWith(selector + ' {')) || '';

test('inline video touch surface gives native vertical page panning to browser', () => {
  expect(rule('.tap-layer')).toMatch(/touch-action:\s*pan-y\s*;/);
});
test.each([
  '.player-container.videojs-page-fullscreen .tap-layer',
  '.player-container:fullscreen .tap-layer',
  '.player-container:-webkit-full-screen .tap-layer',
])('fullscreen surface retains touch ownership: %s', (selector) => {
  expect(rule(selector)).toMatch(/touch-action:\s*none\s*;/);
});
test('progress scrubber retains dedicated touch ownership', () => {
  expect(rule('.progress-bar')).toMatch(/touch-action:\s*none\s*;/);
});
test('gesture handler captures only after seek intent, not on pointerdown', () => {
  const start = source.slice(
    source.indexOf('    const handleStart = (e: PointerEvent)'),
    source.indexOf('    const handleMove = (e: PointerEvent)'),
  );
  expect(start).not.toContain('safeCapture(');
  const move = source.slice(
    source.indexOf('    const handleMove = (e: PointerEvent)'),
    source.indexOf('    const handleEnd = (e: PointerEvent)'),
  );
  expect(move).toContain('if (shouldSeek)');
  expect(move).toContain('safeCapture(e.pointerId)');
  expect(move).toContain('g.active = false');
});

test('style-injection revision prevents retaining the old all-axis inline rule', () => {
  expect(
    Number(source.match(/const id = 'lunatv-player-css-v(\d+)'/)[1]),
  ).toBeGreaterThanOrEqual(12);
});
