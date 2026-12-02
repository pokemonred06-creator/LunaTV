# Tesla browser touch scrolling

Status: deployed and verified on 6 November 2026. Physical Tesla verification remains pending.

## Problem and change

On `/douban?type=movie`, finger swipes over posters, titles and grid gaps did
not scroll the page, while swipes over the fixed left sidebar worked.

`src/app/globals.css` applied `overflow-x: hidden` and
`overscroll-behavior: none` to both `html` and `body`. The body's computed
vertical overflow became `auto`, creating another scroll container. Its
overscroll rule trapped content gestures before they reached the viewport.

Keep shared minimum height on `html, body`, and move clipping and overscroll
suppression to `html` alone. Card handlers, navigation and player styles do
not change.

## Verification

Native Chromium touch input on the actual Next.js Douban page, with a mocked
catalog and autumn effects enabled:

| Gesture | Original CSS | Fixed CSS |
| --- | ---: | ---: |
| Poster | 0 px | 225 px |
| Title | 0 px | 225 px |
| Grid gap | 0 px | 225 px |
| Sidebar | 225 px | 225 px |
| After dismissing a long press | 0 px | 225 px |

A fresh reload of the source fix, without injected styles, passed desktop
1280 × 800 and mobile 390 × 844 checks. Native taps navigate, long presses
open the action sheet, and dismissal restores scrolling. Root scroll width
equals viewport width at both sizes. No page errors occurred.

Evidence is retained in the dedicated checkout under
`output/playwright/tesla-scroll-red-green-20261106.json` and
`output/playwright/tesla-scroll-final-source-20261106.json`, with the matching
CLI harnesses and screenshots. Browser evidence does not certify the physical
Tesla touchscreen.

## Progress and release scope

- [x] Reproduce the reported left-only scrolling with native touch input.
- [x] Verify the root-only scroll constraints restore content swipes.
- [x] Apply the focused CSS change in the dedicated checkout and isolated branch.
- [x] Verify desktop/mobile touch, taps, long press and horizontal clipping.
- [x] Preserve unrelated checkout edits and the sealed deployed source artifacts.
- [x] Package and deploy a release preserving the current runtime and rollback.
- [ ] Verify the physical Tesla browser.

## Live release — 6 November 2026

User approved deployment. `lunatv:tesla-scroll-20261106`, image
`sha256:1e980fef5285f7b4eece3b52c448fd8e7a1a31cfeae07e1a405f6cc42f19e352`,
is running and healthy with zero restarts/OOM. The inventory gate verified only
LunaTV changed. Environment, mounts, host settings and networks are preserved.

The Linux production build and TypeScript checks passed. Native-touch tests
against an isolated container using the built release passed at desktop and
mobile sizes, including taps, long press recovery and horizontal clipping.
Authenticated production login and catalog requests return HTTP 200. The public
HTTPS login page serves `7489eac4d22de526.css`, whose SHA-256
`9e627c0c57cdd99e0cb85f3b8c1cdad9932e915d188a2ba9004347585ca05033`
matches the tested artifact. Fresh hashed assets avoid reuse of the old CSS.

This is a web-only overlay on the exact prior runtime image
`sha256:79fa88428e1df39e4697859ed16d1fe195795ff808a35d1600b78a3650c124c0`.
All 329 baseline source hashes were checked before staging; only
`src/app/globals.css` changed. The runtime, provider core, proxy and startup
executables remain byte-identical. The existing sealed source and its previous
release artifacts remain intact.

Release source, build output, source audit, production browser evidence and
sanitized verification are retained in the dedicated checkout under
`output/tesla-scroll-20261106/`. `BUILD_SOURCE` is the frozen source for this
release. The original dirty checkout and unrelated changes were preserved;
source fix commit is `37ba98a`.

Protected NAS recovery root:
`/volume5/docker/.lunatv-tesla-scroll-20261106/`. It retains the prior image under
`lunatv-tesla-scroll-rollback/lunatv:20261106`, private settings snapshots and a
cold application-data backup. The local `ROLLBACK.sh` in the release evidence
calls the scoped image rollback and waits for readiness/preservation checks.
The prior image was retained; an actual post-release downgrade was not run.
Rollback keeps ongoing application data rather than restoring the backup.
