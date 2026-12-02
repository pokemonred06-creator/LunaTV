/* global test, expect */
import fs from 'fs';
import { createRequire } from 'module';
import path from 'path';

import packageJson from '../../../package.json';
// Native resolution respects pnpm's isolated dependency graph, unlike Jest's
// root-only resolver. semver is an existing transitive tool, not an app import.
const installedRequire = createRequire(path.resolve('package.json'));
const eslintRequire = createRequire(
  installedRequire.resolve('eslint/package.json'),
);
const semver = eslintRequire('semver');

test('ESLint satisfies the original peer ranges without rewriting plugin peers', () => {
  const eslintVersion = installedRequire('eslint/package.json').version;
  const plugins = [
    'eslint-plugin-react',
    'eslint-plugin-import',
    'eslint-plugin-jsx-a11y',
  ];
  for (const name of plugins) {
    const root = path.dirname(installedRequire.resolve('eslint-config-next'));
    const file = installedRequire.resolve(`${name}/package.json`, {
      paths: [root, process.cwd()],
    });
    const originalRange = JSON.parse(fs.readFileSync(file, 'utf8'))
      .peerDependencies.eslint;
    expect(semver.satisfies(eslintVersion, originalRange)).toBe(true);
    expect(packageJson.overrides[name]).toBeUndefined();
    expect(fs.readFileSync('pnpm-workspace.yaml', 'utf8')).not.toContain(
      `${name}>eslint`,
    );
  }
});

test('TypeScript remains inside the parser supported range', () => {
  const version = installedRequire('typescript/package.json').version;
  const peer = installedRequire('@typescript-eslint/parser/package.json')
    .peerDependencies.typescript;
  expect(semver.satisfies(version, peer)).toBe(true);
});

test('Video.js stays compatible with the mobile player plugin', () => {
  const version = installedRequire('video.js/package.json').version;
  const peer = installedRequire('videojs-mobile-ui/package.json')
    .peerDependencies['video.js'];
  expect(semver.satisfies(version, peer)).toBe(true);
});

test('Docker package managers match the pinned project version', () => {
  expect(fs.readFileSync('Dockerfile', 'utf8')).toContain(
    packageJson.packageManager,
  );
  expect(fs.readFileSync('pnpm-workspace.yaml', 'utf8')).toContain(
    'strictPeerDependencies: true',
  );
});
