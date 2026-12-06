# Synology deployment

## Build the current release from source

Synology uses the `short-drama` target. It builds the LunaTV web application,
Go proxy, and pinned Hongguo core from source. The default target builds
LunaTV without the bundled core.

```sh
docker build --target short-drama --platform linux/amd64 -t lunatv:release .
```

The runtime pins Node.js 26.14.0 on Alpine 3.24 and retains FFmpeg for the
existing media routes. It copies the traced Next.js runtime, static assets and
compiled binaries into a fresh runtime stage. This replaces the historical
method of copying new application files on top of a prior release image.

The December 2 source integration incorporates the verified EightMovie,
Hongguo, fullscreen swipe, episode handoff, touch scrolling and login changes.
Dependency verification uses the frozen pnpm lockfile, strict peer checks,
TypeScript, lint, Jest, the Go suite, production build, and npm production audit.
Video.js 8 and TypeScript 6 remain within their plugins' supported peer ranges,
and ESLint 9 remains compatible with the React and Next lint plugins.

## Late short-drama handoff release — 7 December 2026

Synology runs `lunatv:short-drama-late-handoff-20261207` from source checkpoint
`d875d8e`. At the end of a short-drama episode, LunaTV can hold the outgoing
frame for up to two seconds while the next episode finishes preparing or
buffering. The player falls back to its normal loading flow if the next frame
misses that deadline.

Ten Chrome and ten WebKit canary checks passed. Public Chrome advanced from
episode 1 to episode 2 of 万妖图录传第一季 in 88 ms at 1.25×. Both public
player bundles matched the deployed image, and three consecutive health
checks passed with zero restarts. [Release receipt](../deployment/short-drama-late-handoff-20261207/RELEASE.json)

The verified cold data backup and exact previous image are retained. Rollback
restores the previous LunaTV image and Compose image reference.

```sh
ssh synology 'python3 /volume5/docker/.lunatv-late-handoff-20261207.VvaeBn/cutover.py rollback'
```

## Short-drama playback release — 5 December 2026

Synology moved to `lunatv:short-drama-seamless-20261205` from source checkpoint
`f065b92`. LunaTV buffers the next short-drama episode during the final
minute of playback at the selected speed. The handoff keeps the player in
place until the new frame is ready and carries the selected speed forward.

Seven Chrome and seven WebKit canary checks passed. Public Chrome played
Hongguo episode 4 and advanced to episode 5 in 99 ms while preserving 1.25×
speed. Both live player bundles matched the deployed image. LunaTV passed
three consecutive health checks and all 60 other containers retained their
runtime state. [Release receipt](../deployment/short-drama-seamless-20261205/RELEASE.json)

The exact previous image and verified cold backup are retained on Synology.
Rollback restores the previous LunaTV image and Compose image reference.

```sh
ssh synology 'python3 /volume5/docker/.lunatv-seamless-20261205.V12dJc/cutover.py rollback'
```

## Hongguo playback release — 4 December 2026

Synology moved to `lunatv:hongguo-direct-20261204` from source checkpoint
`5c95e57`. The pinned [Hongguo core fix](https://github.com/aston314/hongguo-tv/pull/114)
restores complete episode lists after the upstream directory stopped
returning data. LunaTV serves the available H.264 and H.265 MP4 streams
through the authenticated byte-range route for client decoding. Stale
`?compat=h264` requests return HTTP 410.

The two reference series returned 86 and 71 episodes on loopback and public
HTTPS. Chrome played and sought through the two affected real H.265 episodes
on the public site. H.264 and H.265 fixtures also passed byte-for-byte checks
and browser playback through the built media route.

The protected transaction directory retains the cold application data backup,
the pre-deployment Compose file, and the rollback helper. Rollback restores
only the previous LunaTV image and Compose image reference.

```sh
ssh synology 'python3 /volume5/docker/.lunatv-hongguo-direct-20261204.wjDNPV/cutover.py rollback'
```

## Legacy `lunatv:custom` workflow

Run `bash deploy.sh` from the repository root after `pnpm typecheck`,
`pnpm lint:web`, and `pnpm test --runInBand` pass. Docker Desktop must be
running. The script builds the current working tree, including uncommitted
changes, for `linux/amd64` with the pnpm frozen lockfile. Base images are refreshed
with `--pull` while reusable build layers remain cached.

The deployment uses SSH alias `synology`, compose project `/volume5/docker`,
and Synology Container Manager binaries. It replaces only service `lunatv`;
the NAS compose file, environment file, Redis container, and persistent data
are retained. The existing NAS health check must report healthy within three
minutes. A successful deployment also verifies the running image ID.

The previous image receives a timestamped `lunatv:rollback-...` tag before
loading the new image. The script automatically restores that image if
recreation or health verification fails. It does not prune NAS images.
Retain the rollback image until the deployment has been accepted. Image
rollback does not roll back data; changes involving database migrations need
a separate backup and migration plan.

For a manual rollback on the NAS, select the timestamped tag reported by the
script, tag it as `lunatv:custom`, then run the existing compose configuration
with `up -d --no-deps --force-recreate lunatv`. Verify container health and
HTTP access again.

## September 2026 review

- Search requests now abort upstream work when the aggregate deadline expires
  or the client disconnects, and clean up timers and listeners after completion.
- The eight-second upstream timeout remains active while reading response
  bodies, preventing a provider from stalling indefinitely after sending headers.
- Already-cancelled downstream searches skip cache and network access.
- Regression tests cover stalled bodies, user cancellation without caching a
  provider failure, and pre-cancelled requests.
- Jest and its jsdom environment were updated together to 30.5.1 on September 10;
  all 28 regression tests pass. The previously problematic 30.4.x release is
  superseded.
- The full Docker build uses a dedicated ignore file to exclude local data,
  cookies, environment files, build outputs, and unrelated mobile app sources.
- Docker layer caching is enabled and dependency installation uses the frozen
  pnpm lockfile. pnpm is the package manager declared by this project.

These changes address unnecessary background search work and deployment
reliability. They do not establish an end-user latency improvement without
measurements against the same upstream providers and cache state.


## Previous deployment — 22 October 2026

The reviewed web build is live as `lunatv:review-fixes-20261021T205429Z` on Node 22.23.4 / Next.js 16.3.6.
Runtime and rollback evidence is recorded in
[review-remediation-deployment-2026-10-22.json](review-remediation-deployment-2026-10-22.json).
Only the LunaTV Compose image line changed; environment, Redis, volumes,
networks, port 8899 and the approved stream ports were retained.

The generic `deploy.sh` above assumes Compose uses `lunatv:custom`. The current
Compose image is a unique release tag, so this release used the image-aware,
targeted helper retained with the protected snapshots rather than that script.
For this exact release, rollback with:

```sh
ssh synology python3 /volume5/docker/.lunatv-review-20261021T205429Z/rollout.py --rollback
```

This restores the previous application image on the same patched Node version;
it does not restore or clear Redis/data. Private recovery snapshots are beside
the helper. Keep them until the release is accepted. Signed IPTV exports now
require login and expire within seven days of the issuing session. The companion
OrionTV playlist-auth change needs an app update; it is not installed by a NAS
container deployment.


## Previous deployment — 23 October 2026 playback repair

`lunatv:playback-fix-20261023` is healthy on Node 22.23.4 / Next.js 16.4.2. VOD source permissions and the server-side cover rendering failure are fixed. Real public-browser VOD and live-TV playback pass. Only LunaTV was replaced; environment, Redis, mounts, networks and other containers are preserved.

Use the image-aware helper for rollback:

```sh
ssh synology 'python3 /volume5/docker/.lunatv-playback-repair-20261023/rollout.py rollback lunatv --root /volume5/docker/.lunatv-playback-repair-20261023'
```

The rollback tag is `lunatv-playback-rollback/lunatv:20261023`; rollback retains data and reintroduces the playback defects. See [release evidence](playback-repair-2026-10-23.md).


## Previous deployment — 23 October 2026 Safari and dependencies

`lunatv:dependencies-20261023` is healthy on Node 22.23.4 / Next.js 16.4.2. It includes the native Safari HLS Range repair and 23 compatible dependency updates. Exact reported-fixture WebKit playback and 119 tests pass; configuration/data/other services are retained.

Immediate rollback retains the Safari fix:

```sh
ssh synology 'python3 /volume5/docker/.lunatv-dependencies-20261023/rollout.py rollback lunatv --root /volume5/docker/.lunatv-dependencies-20261023'
```

Use the image-aware helper; generic `deploy.sh` assumes another tag. See [release receipt and pnpm 12 bootstrap](safari-dependency-release-2026-10-23.md).


## Current deployment — 23 October 2026 mobile Pause label

`lunatv:pause-fix-20261023` is healthy and removes the duplicate mobile playback overlay. Custom play/pause and rotated fullscreen pass on the exact public video page in mobile WebKit. Existing Safari/dependency fixes and application configuration/data are retained; only LunaTV changed.

Immediate rollback: `lunatv-pause-rollback/lunatv:20261023`. Use:

```sh
ssh synology 'python3 /volume5/docker/.lunatv-pause-fix-20261023/rollout.py rollback lunatv --root /volume5/docker/.lunatv-pause-fix-20261023'
```

See [release verification and recovery](pause-label-release-2026-10-23.md).
