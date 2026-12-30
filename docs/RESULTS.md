# VJITverse | Implementation & Verification Results

Date: 2026-12-25  
Revision: R05 (`bcbd2abd52ecccc5f708174ea361fd8efad7916056c4e6c63a8ca70e964f6d18`)  
Role: Antigravity (Implementation Lead for Himanshu)

## Summary

Implemented the first Phase 3 browser walkthrough in `app/` using Vite 6, TypeScript 5.7, Three.js 0.172, `GLTFLoader`, and Vitest 3.2. All original files (`assets/r05/`, `source/r05/`, `campus/r05.json`, `campus/overrides.json`, `reference/`, and `updates/`) were preserved unchanged. Nothing was committed, pushed, or deployed.

## Files Created Under `app/`

- `app/package.json`, `app/package-lock.json`, `app/tsconfig.json`, `app/vite.config.ts`, `app/index.html`, `app/README.md`
- `app/scripts/stage.mjs` — SHA-256 verification against `SHA256SUMS.txt` and runtime-only staging into `app/public/campus/`
- `app/src/campus.ts` — GLB root indexing by `userData["Map ID"]` (with exact `nodeName` fallback), strict override validation, idempotent transform application, join warnings
- `app/src/anchors.ts` — group-local labels, safe exterior approaches, `G0` spawn pose (`[33.2, 8.0]`, pitch `0.08`, looking north down `−Z`), ordinal storey formatter
- `app/src/collision.ts` — XZ bounds (`BASE`), building shells with preserved `R8`/`R5` courtyard voids, split `G0` gatehouse/pier/walls, split `HG` masonry around both hostel gates, `HS` corrugated sheet divider, open ground passages under `L1`/`L2`, toggleable wireframe debug overlay
- `app/src/walk.ts` — grounded first-person controller with substepped sliding collision, WASD/arrows, Q/E turn, drag look, pointer lock (`Esc` release), touch virtual stick support, key clear on blur
- `app/src/overview.ts` — orthographic top-down camera with screen up = `−X` so north (`−Z`) points right, matching PDF page 2 and `VJITverse-Entrances.png`
- `app/src/lighting.ts` — hemisphere + morning directional sun + fill, presets: `conservative` (default, DPR ≤ 1, no live shadows), `balanced` (DPR ≤ 1.5), `shadows` (DPR ≤ 1.5, soft directional shadow map)
- `app/src/scene.ts` — WebGL availability check, single GLB fetch, progress/error/retry handling without duplicate scenes, ground height raycasting on `BASE` + `PATH`
- `app/src/ui.ts`, `app/src/style.css`, `app/src/main.ts` — accessible HUD, entry/error/retry overlay, overview markers & player arrow, places drawer, info card, display/debug panel, responsive mobile layout
- `app/tests/campus.test.ts` — 11 automated tests

## Exact Commands Run

```powershell
cd app
npm install
npm run stage
npm test
npm run build
$env:VITE_BASE="/vjitverse/"; npm run build; Remove-Item Env:VITE_BASE; npm run build
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort
```

## Verification Results

### 1. Original File Integrity (Unchanged)
- Verified `assets/r05/VJITverse-Miniature.glb` and `campus/r05.json` SHA-256 hashes match `SHA256SUMS.txt` on every `npm run stage` run.
- `dist/` contains only `index.html`, bundled JS/CSS, `campus/VJITverse-Miniature.glb`, `campus/r05.json` (runtime fields only), and `campus/overrides.json`. No private references, PDFs, PNGs, or Blender sources are bundled.

### 2. Automated Tests (`npm test`)
- **Result**: `11/11 passed` (`vitest run`, ~0.8–1.1s)
  - 26 unique root `Map ID`s indexed; duplicate IDs rejected; exact `nodeName` fallback works
  - Empty overrides reproduce R05 baseline identically
  - Repeated `R8` override (shift + width/depth scale + label) is idempotent; Y scale retained; restoring empty overrides returns exact baseline
  - Invalid overrides (stale revision, unknown ID, negative width, `NaN` origin, missing baseline `draftWidthM`, unsupported field) throw before mutating scene state
  - Join warnings trigger when `G0` shifts off the east avenue centreline
  - `G0` avenue clear; left gatehouse & right pier block
  - `R8` (A Block) and `R5` (D Block) courtyard voids remain walkable while wing walls block
  - `L1` and `L2` ground passages stay clear (decks only on storeys 3 and 4)
  - `HG` boys gate (`-56, -329.75`) and girls gate (`-56, -347.25`) open; wall segments and `HS` divider block
  - All featured exterior approaches and `E` Block perimeter loop (including narrow west lane beside `R2`) are walkable
  - Overview camera projects north (`−Z`) to the right of south (`+Z`) and west (`−X`) above east (`+X`)

### 3. Production & Subpath Builds
- Default build (`VITE_BASE` unset / `./`): passed (`tsc --noEmit` + `vite build`, ~1.9s).
  - `dist/index.html` references `./assets/index-*.js` and `./assets/index-*.css`
  - JS bundle: `601.17 kB` (`156.54 kB` gzip)
- Subpath build (`VITE_BASE=/vjitverse/`): passed; `dist/index.html` emitted `/vjitverse/assets/...`.

### 4. Browser QA (Emulated WebView via Preview Server `http://127.0.0.1:4173/`)
- **Load & Console**: HTTP 200 OK, 6 network requests (0 failed), 0 console errors, `Enter campus` enabled (`Ready — 26 campus groups loaded.`).
- **Performance & Draw Calls**: `60 fps` reported at `Conservative (DPR 1)`, `737` draw calls in the browser WebView test environment. *(Note: target 8 GB integrated-graphics laptop hardware benchmark is still pending.)*
- **G0 Eye-Level View**: Gate canopy, pillars, side leaves, left gatehouse, and straight avenue lined with curbs/hedges/trees rendered cleanly.
- **Overview Map**: Orthographic map rendered with `North → · West ↑` legend and all 23 interactive markers.
- **Places & Visit Exterior**:
  - `R8` (A Block): confirmed `3 storeys` and `Library — Ground (storey 1, index 0) (room pending)`; `Visit exterior` moved to A Block frontage.
  - `R4` (E Block): confirmed `6 storeys` and `Auditorium — Ground (storey 1, index 0) (room pending)`.
  - `Reset to G0` returned visually to the G0 entrance pose.
- **Keyboard Movement**: Pressing `W` moved forward through G0 down the avenue.
- **Issues Found & Fixed During QA**:
  1. Mobile (`390×844`): opening `Places` and selecting a building left the drawer overlapping the info card. **Fixed** by auto-closing the `Places` drawer on viewports ≤ 640px when a place is selected and anchoring `.info-card` cleanly at the bottom.
  2. G0 initial spawn (`Z = 4.2`) sat slightly close to the lattice canopy so the top red lettering sat above frame. **Fixed** by pulling default spawn back to `Z = 8.0` (pitch `0.08`), still inside `BASE` (`Z <= 10.3`).
  3. Singular grammar polish in Places list (`1 storey` for Canteen `K` instead of `1 storeys`).

### 5. Verification Gaps / Pending Items
- **In-browser JS override smoke test (`window.__vjitverse.applyOverrides`)**: not run in the sandboxed WebView because `page.evaluate` is unsupported there (override logic is fully covered by automated Vitest tests in `tests/campus.test.ts`).
- **Physical touch device & 8 GB integrated-graphics laptop benchmark**: still pending manual verification on target hardware.
- **Retry-after-blocked-GLB manual test**: implemented in `src/main.ts` / `src/scene.ts` (disposes previous app instance before reloading), pending manual offline/throttle verification in DevTools.
- **Visual detail pass**: exterior lighting/materials match R05 directly; closer photo-led refinements (G0 lettering/pier sheen, A Block roof/frontage, foliage contact shade) and surveyed measurements/interior rooms remain pending approved evidence.

## Suggested Next Step for Astra Review
Review the R05 walkthrough build in `app/`, verify the updated `G0` spawn framing and mobile drawer behaviour, and decide whether the next pass should focus on draw-call batching within static `Map ID` groups or photo-led exterior material/contact-shade tuning at `G0` and `A` Block.

---

## Prompt 01 Repair Pass (`himanshu/repair-01`)

Date: 2026-12-25  
Base commit: `e7dc9a3` (`main`), local branch: `himanshu/repair-01` (not pushed, not deployed)  
Scope: Executed `VJITverse-Review-Kit/prompts/01-REPAIR.md` only; stopped before Prompt 02.

### Files Changed / Added
- `app/src/trunks.ts` *(new)* — standalone R05 parent-local `[localX, localZ, radiusM]` footprints for all 246 trunks (`R5`: 4, `R8`: 10, `TREES`: 232), derived from the shipped R05 GLB (cross-checked against `phase4/r05-trunks.json`, crowns excluded).
- `app/src/campus.ts` — `indexCampusRoots` falls back to preserved `child.userData.name` before sanitized `child.name` when `Map ID` extra is absent; strict duplicate/unknown rejection retained.
- `app/scripts/stage.mjs` — exported `sanitizeRuntimeOverrides` (CLI guarded) to strip change-note `source` paths and non-runtime fields when writing `public/campus/overrides.json` and `dist/campus/overrides.json`.
- `app/src/collision.ts` — added `CircleCollider` for all 246 trunks transformed in parent-local space; added `G0` rear column colliders (`local X ±[4.85, 6.27], Z [-7.25, -5.67]`); resolved collider labels via `state.resolvedGroups`; added `GroundSampler`, `MAX_STEP_M = 0.45`, `MIN_WALK_GROUND_Y = -0.25`, step/support validation in `isPositionWalkable` and every substep/slide of `resolveMove`; added `findNearestSafePosition` recovery and trunk rings in debug wireframe overlay.
- `app/src/anchors.ts` — unified `G0` pose across Entry/Visit/Reset (`[33.2, 8.0]`, `yaw 0`, `pitch 0.31`, portrait preview FOV `112°`); adopted all 13 `camera-trials.json` poses in parent-local coordinates with dynamic heading derivation (`yawLookingAt`) and per-view pitch; tuned `G`, `F` (`[42.0, 18.0]` clear of fence post), `T`, `L1`, `L2`, `Q1`, `Q2`; made `HG` a two-gate chooser (`boys`/`girls` transformed openings) and linked `HS`/`R3` to `HG`; anchored `R1`/`R2` to transformed `HG` openings (`yaw = +π/2`, `pitch 0.37`, portrait preview FOV `82°`); added `resolveValidatedApproach` with deterministic fallback search or disabled Visit reason.
- `app/src/walk.ts` — removed `0.03` ground fallback; stores `lastSafePose`; scopes movement strictly away from interactive/UI elements; clears held keys, drag state, touch input, and pointer capture on panel open, blur, visibility change, pointer unlock/cancel, and `lostpointercapture`; supports per-pose pitch and transient portrait preview FOV restored to `58°` on first move/input.
- `app/src/scene.ts` — replaced fallback `getGroundHeight` with `sampleGround(x, z): number | null` (raycasts `BASE` + `PATH` only, rejecting bevel drops `< -0.25 m`); validates spawn, reset, and `visitPoint` before moving; recovers current pose safely after override rebuilds; forwards `onFirstMoveOrInput`.
- `app/src/ui.ts`, `app/src/style.css`, `app/src/main.ts`, `app/index.html` — native `inert` background and strict Tab/Shift+Tab trap inside entry modal with keyboard-accessible `Browse places` directory exit and visible `Retry` focus; single active panel state (`none | places | details | settings`); Visit/mode-change/Reset clear panels & selection, restore walk controls, focus `#scene-canvas` (`tabindex="0"`), and display a dismissible arrival cue (sleek mobile pill with `Walk view` button for portrait wide preview); `<ul><li><button>` Places list with preserved DOM nodes, `textContent` rendering, `aria-pressed`/`aria-current`, `#info-title` focus, and `Back` restoring originating button and scroll; `HG` two-gate chooser and `HS`/`R3` link button; touch stick paused & hidden whenever any panel is open; `onOverviewRender` wired to `updateOverviewProjection()` so nodes aren't rebuilt; guarded `visitAnchor`/`resetToG0` until after entering; added QA inspection helpers on `window.__vjitverse`.
- `app/tests/campus.test.ts` — added `gateChoices` walkability check.
- `app/tests/glb-repair.test.ts` *(new)* — 8 real-GLB and staging regression tests covering omitted `Map ID` fallback (`userData.name`), duplicate/unknown rejection, plinth edge/corner/sprint stops, `G0` rear columns & avenue trunk collisions, all 18 road centrelines (`<= 0.5 m` spacing) + `E` loop + `L1`/`L2` + `HG`/`HS`, unified `G0` & all 21 active visits, both reversible `R8` fixtures applied twice + extreme override disabling Visit + revert, and `sanitizeRuntimeOverrides` stripping `source`.

### Exact Commands Run & Results
```powershell
git switch -c himanshu/repair-01
cd app
npm run stage          # pass — GLB SHA-256 verified: bcbd2abd52ec…, 26 groups, 18 roads
npm run typecheck      # pass — tsc --noEmit (0 errors)
npm test               # pass — 2 test files, 19/19 passed (campus.test.ts: 11, glb-repair.test.ts: 8)
$env:VITE_BASE='/vjitverse/'; npm run build   # pass — dist built cleanly for /vjitverse/
Remove-Item Env:VITE_BASE; npm run build      # pass — dist/assets/index-C-WgTW4c.js (624.89 kB), CSS (9.75 kB)
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort
```
Canonical `SHA256SUMS.txt` check: all 7 tracked files (`assets/r05/VJITverse-Miniature.glb`, `campus/r05.json`, `reference/*`, `source/r05/VJITverse-Miniature.blend`) match (`True`). `dist/` contains only `index.html`, bundled JS/CSS, and `campus/{VJITverse-Miniature.glb, r05.json, overrides.json}`.

### Live Browser QA Summary (`http://127.0.0.1:4173/`, Chromium via DevTools MCP)
- **Desktop `1366×768`**:
  - `G0`: full red title `VIDYA JYOTHI INSTITUTE OF TECHNOLOGY`, lattice, piers, gates, and straight avenue clear; `fov: 58`, `pitch: 0.31`, `z: 8.0`.
  - All 20 direct visits + both `HG` gate choices (`HG/boys`, `HG/girls`) visually inspected via contact sheets plus full-size captures for `G0`, `R4` (E Block / Auditorium), and fixed `F` (Bus ground clear of fence post): signs, approaches, court markings (`T` hoop + lines, `Q1` net + lines, `Q2` lines), `L1`/`L2` dual decks + open ground, `G` lawn clear of foreground trunk, `C` & `P` framed distinctly, `S`/`N`/`K`/`R6`/`R8`/`R7`/`R5`/`R1`/`R2` all readable and unobstructed.
- **Mobile Portrait `390×844` (emulated mobile + touch)**:
  - Entry modal: `Tab` × 2 stays on `enter-btn`, `Shift+Tab` reaches `entry-browse-btn`, `Enter` opens 23-item read-only directory focusing `entry-dir-title`, `Escape` exits, `hud-top` and `scene-canvas` are `inert`.
  - `G0` wide preview (`fov: 112`): full red title fits edge-to-edge; single-line arrival pill `Main Gate · Wide title preview [Walk view] [OK]` clears controls and touch stick; clicking `Walk view` restores `fov: 58` and focuses `scene-canvas`.
  - `R4`, `C`, `P`, `K` fit cleanly at `fov: 58`; `R1`/`R2` fit cleanly at preview `fov: 82`.
  - `A → Visit → Map → Gate`, `Places` `<ul><li><button>` semantics (`23` items), node preservation (`sameR8NodeAfterSelect: true`), `Back` focus restoration (`R8`), touch stick hidden during `Places`/`Details`/`HG` chooser and restored on `Visit`/`Reset`, `HS → Choose hostel gate → HG (Visit boys’ gate / Visit girls’ gate) → Back → HS`.
  - Live reversible `R8` fixtures applied twice via `window.__vjitverse.applyOverrides`:
    - `widthM: 55, label: "Test A"`: idempotent fallback to `X = 33.2`, collider labels `["Test A", "Test A trunk"]`.
    - `originXYZm: [0.5, 0, -57.5], widthM: 38, label: "Test A"`: `X = 35.111`, synced labels.
    - Revert restored `label: "A Block"`, `X = 33.2`, collider labels `["A Block", "A Block trunk"]`.
- **Mobile Landscape `844×390` (emulated mobile + touch)**:
  - Entry modal focus trap verified (`Tab` × 2 stays inside `#entry-overlay`, `hud-top` inert, pre-enter `visitAnchor` returns `{ ok: false, reason: "Enter campus first." }`).
  - `Space` on `#btn-places` activates once, opens `Places` focusing `places-title`; subsequent `w` and `ArrowUp` leave player pose unchanged.

### Status of Prompt 01 Findings
| ID | Status | Evidence / Notes |
| --- | --- | --- |
| UX-02 | Fixed (verified live) | Single `activePanel`; Visit/Map/Reset close panels & clear selection; arrival cue shown |
| UX-03 | Fixed (verified live) | `R4`, `C`, `P` signs & approaches clear on `1366×768` and `390×844` |
| UX-04 | Fixed (verified live) | `HG` two-gate chooser; `R1`/`R2` face transformed `HG` openings; `HS`/`R3` link to `HG` |
| UX-05 | Fixed (verified live) | `inert` background, Tab trap at `390×844` & `844×390`, `Browse places` exit, Retry focus implemented |
| UX-06 | Fixed (verified live) | `Space` on `#btn-places` activates once; `w`/`ArrowUp` inside `Places` leave pose unchanged |
| UX-07 | Fixed (verified live) | `<ul><li><button>`, preserved nodes, `#info-title` focus, `Back` restores button & scroll |
| UX-08 | Partially verified | Touch stick hides/pauses while panels open & restores on Visit (emulated touch); physical phone two-finger test still pending |
| UX-09 | Fixed (verified GLB) | `sampleGround` + `MAX_STEP_M = 0.45` stop at plinth bevels/voids across straight, diagonal, and sprint |
| UX-10 | Fixed (verified GLB + live) | Both `R8` fixtures idempotent, labels synced across anchor/collider/trunk, fallback & disabled-Visit tested |
| UX-12 | Fixed (verified live) | Unified `G0` pose (`z: 8, pitch: 0.31`) clears title at `1366×768`; `112°` portrait preview + `Walk view` at `390×844` |
| UX-13 | Fixed (verified live) | All 20 direct visits + 2 `HG` gate choices verified visually; `F` adjusted off fence post |
| UX-14 | Fixed (verified GLB) | `G0` rear columns (`Z -6.8`) & all 246 trunks block/slide; avenue & all 18 roads stay clear |

### Remaining Issues / Pending Verification
- **Physical touch device (UX-08)** — two-finger simultaneous walk + drag look, pointercancel during native OS gestures, and on-screen keyboard handling need a physical phone test.
- **8 GB integrated-graphics laptop performance** — sustained frame rate benchmark remains pending (Prompt 03).
- **Live blocked-GLB / WebGL-unavailable / context-loss Retry test** — UI Retry focus is implemented, full manual offline/context-loss check deferred to Prompt 02/03 (`UX-11`).
- **Missing `/favicon.ico` 404** — harmless dev/preview browser console 404 on first load (no app/JS errors).
- **Out of scope for Prompt 01 (deferred to Prompts 02–04)** — overview marker clustering (`UX-01`), searchable directory/aliases (`UX-15`), student-friendly map codes & copy (`UX-16`, `UX-17`, `UX-27`), map zoom/fit (`UX-18`), orientation/help/controls polish (`UX-19`–`UX-24`, `UX-28`, `UX-29`), idle rendering invalidation (`UX-25`), and realism pilot (`UX-26`).

---

## Prompt 02 (Wayfinding UI) & Prompt 03 (Verification) Pass (`himanshu/wayfinding-02-verify-03`)

Date: 2026-12-25  
Base commit: `24f7053` (`main`, Prompt 01 repairs deployed)  
Local branch: `himanshu/wayfinding-02-verify-03` (not pushed, not deployed, Prompt 04 not started, 3D campus assets untouched)

### Files Added / Changed Under `app/`
- `app/src/places.ts` *(new)* — standalone editorial catalog for all 23 IDs (from `design/places.json`), `PLACE_GROUPS`, compact map marks (`<= 4` chars for narrow badges), `normalizeSearchText` (case/punctuation/curly-apostrophe insensitive), ranked `scorePlaceMatch` (ID, resolved name, baseline label, facilities, aliases, group, summary), and static `FALLBACK_DIRECTORY_RECORDS` for offline/no-WebGL lookup.
- `app/src/layout-markers.ts` *(new)* — deterministic screen-space marker clustering adapted from `design/layout-markers.ts`, supporting `44×44` badges on narrow viewports and measured pill widths (`min 44×44`) on desktop, reserving the labelled `You` arrow rect and safe toolbar/bottom-bar insets, emitting anchor coordinates for SVG leader lines.
- `app/src/ui-kit.css` *(new)* — scoped `#ui-root.vj-ui` tokens, `44px` minimum hit areas, two-tone focus ring (`#fcd34d` + `#101b2a` halo), non-color `[aria-pressed]`/`[aria-current]` teal left-bar state, `100dvh` safe-area sheets, short-landscape and `320px` sizing, and `prefers-reduced-motion: reduce`.
- `app/src/overview.ts` — inset-aware `fitBounds`, `resetFit`, `zoomBy` (`1×–8×`), `panByScreen`, and `focusWorldXZ` while preserving north-right (`up = (-1, 0, 0)`) and leaving walk pose untouched.
- `app/src/walk.ts` — added `setSpeedMode('explore' | 'fast')` (`1.8 m/s` vs `9.0 m/s`, `Shift` sprint `17.0 m/s`), tap alternatives (`step`, `turn`, `lookPitch`), and `onCameraChange` callback for immediate demand-driven render wakeup.
- `app/src/scene.ts` — demand-driven rendering (`needsWalkRender`, `idleFramesSkipped`, `walkFramesRendered`, `overviewFramesRendered`, `lastRenderMs`, `movingFps` only when moving; pauses behind entry dialog and stationary views), `webglcontextlost`/`webglcontextrestored` recovery listeners, named loading stages with `null` indeterminate fraction for unknown length, student-friendly error messages without raw paths, and overview zoom/pan/focus/inset methods.
- `app/src/anchors.ts` — exposed `facilityNames`, `facilities`, and `baselineLabel` on `ResolvedAnchor` so search and override renaming stay synchronized.
- `app/scripts/stage.mjs` — `sanitizeRuntimeOverrides` now also validates `baseRevision` and `Map ID` keys against `campus/r05.json` before whitelisting runtime fields (`label`, `originXYZm`, `widthM`, `depthM`, stripping `source`).
- `app/index.html` — title updated to `VJITverse — Explore VJIT`, inline SVG data-URL favicon added (removes `/favicon.ico` 404), `#ui-root.vj-ui` scope applied.
- `app/src/main.ts` — loads `ui-kit.css` after `style.css`, wires `onContextLost`/`onContextRestored`, maps WebGL/GLB errors to friendly copy, exposes `getPerfStats`, `setMode`, `zoomMap`, `focusMapPlace`, `fitMap` on `window.__vjitverse`.
- `app/src/ui.ts` & `app/src/style.css` — full Prompt 02 UI preserving all Prompt 01 repairs:
  - Entry modal: `Explore VJIT`, concise exterior-only scope line, indeterminate progress bar when unknown length, `Start at Main Gate` + `Find a place` (works independently of GLB and WebGL, falling back through `anchors` → `r05.json` → `FALLBACK_DIRECTORY_RECORDS`), `Retry 3D` with visible focus, `webglcontextlost` recovery banner.
  - Top bar: 4 crisp `44px` single-row controls (`Map` / `Back to walk`, `Places`, `More`, `Main gate`) fitting `320×568` with zero wrap/overflow.
  - Searchable directory: labelled `Find a place` input, `Clear`, category chips (`All`, `Campus`, `Academic`, `Sports`, `Hostels`), grouped `<ul><li><button>` rows rendered via `textContent`, `HS`/`R3` nested as `.supporting` items under `Hostels`, empty state + `Clear search` (fixed `.empty-state[hidden]` CSS), query/category/scroll/focus preserved on `Back`.
  - Concise Details card: resolved name heading (no `R8 —`), `"3 floors including ground"` (no internal `index 0`), single facility line + `"Room to be confirmed."`, primary rose `View <Name>`, `HG` two-gate chooser, `HS`/`R3` link to `HG`, and `Show on map` button.
  - Clustered Campus Map: SVG leader lines for displaced markers/clusters, labelled `You` player arrow reserved from overlap, `cluster` chooser sheet, bottom `+`/`−`/`Fit` + `N → · W ↑` legend bar, drag pan when zoomed in, `All places` fallback if `listOnly` triggers.
  - `More` sheet: mode-specific `Help & controls` (reopenable), `Graphics & diagnostics` (`Performance`, `Balanced`, `Detailed shadows` with safe `localStorage` persistence, `Reset saved settings`, and collapsed `<details>` `Developer diagnostics` auto-open only with `?debug=1`), `Slow inspection speed` toggle (`1.8 m/s` vs `9 m/s`), `Step & look buttons` toggle (`44×44` tap pad), and `About VJITverse` (holds `Revision 05` notice).
- `app/tests/wayfinding.test.ts` *(new)* — 5 tests covering 23-ID alignment, search/aliases/typos/curly apostrophes/IDs/empty queries, `layoutMarkers` determinism & zero overlap across all 5 viewports, `overview` zoom/focus/resetFit, and `sanitizeRuntimeOverrides` rejecting stale revision/unknown IDs while stripping `source`.

### Commands Run & Outcomes
```powershell
git switch -c himanshu/wayfinding-02-verify-03
node C:/Users/cadet/OneDrive/Desktop/VJITverse-Review-Kit/qa/layout-test.mjs .
# Output: 320x568: 6, 390x844: 6, 844x390: 16, 1366x768: 23, 1536x735: 23 targets, no intersection

cd app
npm run stage         # pass — GLB SHA-256 verified: bcbd2abd52ec…, 26 groups, 18 roads
npm run typecheck     # pass — tsc --noEmit (0 errors)
npm test              # pass — 3 files, 24/24 passed (campus: 11, wayfinding: 5, glb-repair: 8)
$env:VITE_BASE='/vjitverse/'; npm run build   # pass — /vjitverse/assets/index-*.js & .css emitted
Remove-Item Env:VITE_BASE; npm run build      # pass — dist/index.html (1.11 kB), CSS (15.20 kB), JS (660.57 kB)
```
Canonical file hashes (`SHA256SUMS.txt`): all 7 tracked files match (`True`).  
Bundle leak scan (`Main-gate.webp`, `.blend`, `.pdf`, `review-only`, `VJITverse-Review-Kit`, local paths): **0 real leaks** (only Three.js `this.blending` / `gl.BLEND` identifiers matched `.blend` substring).  
Console errors on default build: **0** (inline SVG favicon eliminated `/favicon.ico` 404).

### DOM Marker Geometry Check (`qa/marker-check.mjs` logic in live Chromium)
| Viewport (CSS px) | Visible targets | IDs covered | Intersections | Center blocked | Outside | Below 44 px | Header height | Horiz. overflow |
| --- | ---: | ---: | --- | --- | --- | --- | ---: | --- |
| `320×568` (mobile+touch) | 5 | 23/23 | `[]` | `[]` | `[]` | `[]` | `44 px` | `false` |
| `390×844` (mobile+touch) | 6 | 23/23 | `[]` | `[]` | `[]` | `[]` | `44 px` | `false` |
| `844×390` (landscape+touch) | 9 | 23/23 | `[]` | `[]` | `[]` | `[]` | `44 px` | `false` |
| `683×384` (200% zoom sim.) | 9 | 23/23 | `[]` | `[]` | `[]` | `[]` | `44 px` | `false` |
| `1366×768` (desktop) | 22 | 23/23 | `[]` | `[]` | `[]` | `[]` | `44 px` | `false` |
| `1536×735` (desktop) | 21 | 23/23 | `[]` | `[]` | `[]` | `[]` | `44 px` | `false` |

### Idle Rendering & Walking Benchmark (Local Dev PC Chromium — NOT target 8 GB laptop)
Viewport: `1366×768`, DPR `1` (Conservative/Performance), `1`–`1.5` (Balanced/Shadows). Route: G0 (`Z 8.0`) walking straight north (`KeyW`, `50` animation frames).
- **Idle behind Entry dialog**: `walkFramesRendered` stayed fixed at `2` over 600 ms (`idleFramesSkipped`: `819 → 855`, `isIdleSettled: true`, `movingFps: null`).
- **Idle after Enter (`G0`)**: `walkFramesRendered` stayed fixed at `3` over 400 ms (`idleFramesSkipped` +24).
- **Immediate wake on tap control**: `tap-fwd` + `tap-up` moved `Z` by `-1.4 m`, `pitch` by `+0.14 rad`, and rendered immediately (`framesDelta: +1`).
- **Walking samples (`50` frames, `G0 → Z ~0.5`)**:
  - `Performance` (`conservative`, DPR ≤ 1, no shadows): `movingFps: 60`, median `16.7 ms`, p95 `16.8 ms`, `lastRenderMs: 4.3 ms`, `732` calls, `330,774` triangles.
  - `Balanced` (`balanced`, DPR ≤ 1.5, no shadows): `movingFps: 60`, median `16.7 ms`, p95 `16.8 ms`, `lastRenderMs: 9.0 ms`, `732` calls, `330,774` triangles.
  - `Detailed shadows` (`shadows`, DPR ≤ 1.5, 2048 px soft shadow map): `movingFps: 59`, median `16.7 ms`, p95 `16.8 ms`, `lastRenderMs: 9.4 ms` (initial shadow-map build `103.6 ms`), `732` calls, `330,774` triangles.

*(Limitation: sustained 3×60-second walk benchmark on the target 8 GB integrated-graphics laptop and physical phone FPS/battery tests remain pending.)*

### Full UX Status Matrix (UX-01 to UX-30, excluding Prompt 04 UX-26)
| ID | Status | Evidence |
| --- | --- | --- |
| UX-01 | Pass (live DOM) | Zero intersections at `320`, `390`, `683` (200%), `844`, `1366`, `1536 px`; all 23 IDs reachable via clusters |
| UX-02 | Pass (Prompt 01 + re-check) | Single `activePanel`; Visit/Map/Main gate close panels & clear selection |
| UX-03 | Pass (Prompt 01) | `R4`, `C`, `P` signs & approaches clear on desktop and portrait |
| UX-04 | Pass (Prompt 01) | `HG` two-gate chooser; `R1`/`R2` face transformed `HG` openings; `HS`/`R3` link to `HG` |
| UX-05 | Pass (Prompt 01 + live) | `inert` background, Tab trap, `Find a place` exit, visible `Retry 3D` focus |
| UX-06 | Pass (Prompt 01 + live) | `Space` activates buttons once; `KeyW` while `#btn-more` focused left `Z=8.0` unchanged |
| UX-07 | Pass (Prompt 01 + live) | `<ul><li><button>`, `Back` restored query `"Library"` and focus on `R8` |
| UX-08 | Pending physical phone | Verified under emulated touch; two-finger walk+look and OS `pointercancel` need real device |
| UX-09 | Pass (GLB tests) | `sampleGround` + `MAX_STEP_M = 0.45` stop before bevels/voids across straight, diagonal, sprint |
| UX-10 | Pass (GLB + live) | Both `R8` fixtures idempotent, synced labels, fallback recovery, extreme width disables Visit |
| UX-11 | Pass (live fault injection) | Blocked GLB & simulated missing WebGL both show friendly error, working `Find a place` (`Library`→`A Block`, `Auditorium`→`E Block`), and clean `Retry 3D` (`4` HUD buttons, `7` sheets, `26` roots) |
| UX-12 | Pass (Prompt 01) | Unified `G0` pose (`z: 8, pitch: 0.31`); `112°` portrait preview + `Walk view` |
| UX-13 | Pass (Prompt 01) | All 20 direct visits + 2 `HG` gate choices verified visually; `F` clear of fence post |
| UX-14 | Pass (GLB tests) | `G0` rear columns (`Z -6.8`) & all 246 trunks block/slide; all 18 roads clear |
| UX-15 | Pass (live + test) | `Library`→`R8`, `auditorium`→`R4`, `Readers`/`Sports Complex`→`R6`, unknown→empty state + `Clear search` |
| UX-16 | Pass (live) | Friendly labels (`A`, `B`, `E`, `Gate`, `Food`, `Lawn`, `Readers`, etc.), IDs searchable, `HS`/`R3` nested |
| UX-17 | Pass (live) | No `index 0` or redundant facility text; `Library` & `Room to be confirmed.` appear once each |
| UX-18 | Pass (live + test) | Inset-fit, `+`/`−`/`Fit`, `focusMapPlace('C', 2.8)` exposes `C`, `Back to walk` preserves exact walk pose |
| UX-19 | Pass (live) | Arrival cue clears on walk away; labelled `You` arrow clear of all markers |
| UX-20 | Pass (live) | Mode-specific `Help & controls` in `More` covers Walk (keys/mouse/touch) and Map |
| UX-21 | Pass (live) | `320×568`, `390×844`, `844×390`, `683×384` (200% zoom): single-row `44px` header, zero horizontal scroll |
| UX-22 | Pass (live) | `Explore (1.8 m/s)` / `Fast (9 m/s)` toggle + `44×44` tap pad (`tap-fwd`, `tap-up` moved `-1.4 m` / `+0.14 rad`) |
| UX-23 | Pass (live) | `Performance`/`Balanced`/`Detailed shadows` radios, `localStorage` persistence, `Reset saved settings`, collapsed diagnostics by default |
| UX-24 | Pass (live) | Named loading stages, indeterminate bar for unknown length, early `Find a place` works on failure |
| UX-25 | Pass (live dev PC) | Idle rendering stops (`walkFramesRendered` flat), first tap wakes immediately; 8 GB laptop sustained test pending |
| UX-26 | Deferred (Prompt 04) | Realism pilot not started |
| UX-27 | Pass (live) | `Explore VJIT`, exterior-only notice, `Start at Main Gate`, `Find a place`; revision moved to `About` |
| UX-28 | Pass (live) | One rose primary action per panel, teal left-bar pressed/current states, two-tone amber+navy focus ring |
| UX-29 | Pass (live) | In-memory `R8.label = "A <Block> & Lab"` rendered literally across row, card, marker `aria-label`, and collider labels; zero HTML injection |
| UX-30 | Pass (GLB test) | Omitted `Map ID` on real R05 GLB recovers via `userData.name`, indexes 26 unique roots, rejects duplicate & unknown roots |

### Release Decisions (Prompt 03)
1. **Faculty Demo Readiness — READY WITH HARDWARE CAVEATS (Conditional Go).**
   - All software/UX/accessibility/collision/error-fallback/build checks pass cleanly (`24/24` tests, `0` console errors, `0` marker overlaps across all 6 tested sizes, verified subpath and default builds, clean `dist/`).
   - **Open caveats before live sign-off:** test physical phone two-finger touch & OS gestures (`UX-08`), run the 3×60-second walk benchmark on the target 8 GB integrated-graphics laptop (`UX-25`), and run a quick real screen-reader pass (NVDA/VoiceOver).
   - **Repository privacy flag for Abhinay (no Git history/visibility altered):** `origin` (`github.com/abhinay-kumar-tippani/VJITverse`) was noted as public in the review kit and contains `reference/Main-gate.webp` (marked private in `docs/BRIEF.md`), `reference/VJITverse-Review.pdf`, and `source/r05/VJITverse-Miniature.blend` in existing history. Resolve repository visibility/permissions before adding faculty drawings.
2. **Phase 4 Gate Realism Pilot (`04-REALISM-PILOT.md`) — HOLD until target hardware baseline + Abhinay/Himanshu UX acceptance.**
   - Do not start Prompt 04 yet. Once the 8 GB laptop baseline is recorded (`732` draw calls / `330k–341k` triangles in Performance) and the team accepts Prompts 01–03 navigation, start the Main Gate → A Block pilot on a separate branch.

---

## Prompt 04 — Reversible Entrance Realism Pilot (`himanshu/realism-pilot-04`)

Date: 2026-12-25  
Base commit: `92686a1` (`himanshu/wayfinding-02-verify-03`, Prompts 02+03 committed locally)  
Local branch: `himanshu/realism-pilot-04` (not pushed, not deployed; `assets/r05/`, `source/r05/`, `campus/r05.json`, `campus/overrides.json`, `reference/`, and `SHA256SUMS.txt` untouched)

### Scope Implemented (Behind Default-OFF Toggle)
- Toggle inside `More → Graphics & diagnostics → Developer diagnostics → Entrance pilot (G0 → A)` (also `?pilot=1` or `window.__vjitverse.setPilotEnabled(true/false)`). Default remains the **unchanged R05 baseline**.
- **Localized sun & shadow frustum (`G0` → threshold):** West-southwest morning sun (`gx - 30, 32, gz + 20` targeting `gx + 2, 0, gz - 4`) matching `reference/Main-gate.webp` diamond lattice shadows across the right granite pier, rear columns, steel gate, and warm paver threshold. Shadow frustum tightened from `480 m` (`23.44 cm/texel`) to **`44 m × 52 m`** (`2.15 cm/texel` at 2048 px — **10.9× sharper**), `bias: -0.00025`, `normalBias: 0.035`, `shadowMap.autoUpdate = false` (bakes once on change; zero per-frame shadow redraw while walking or idle).
- **Contact shade (all tiers):** 20 radial instanced ground decals (`CanvasTexture`, `polygonOffset`, `depthWrite: false`) under `G0` gatehouse, right pier, both rear columns, and the first avenue trunks (`Z` in `[-85, -6]`).
- **Metric world-space procedural PBR materials (no UVs added, lettering untouched):** 40 cloned pilot materials sharing **6** compiled shader programs (`granite`, `asphalt`, `paver`, `stucco`, `metal`, `roof`) via `customProgramCacheKey` (`vj_pilot_grain_${kind}`), leaving all 31 UV-mapped lettering meshes intact.
- **Surgical near-avenue foliage replacement (first 8 avenue broadleaf trees only):** Partitioned `TREES / Avenue` triangle buffers losslessly on cloned render copies (`splitAvenueMeshTriangles`: `2,393` pilot triangles removed, `24,647` kept; `0` hedge triangles removed; remaining `52` avenue trees untouched) and placed 8 instanced original procedural multi-branch broadleaf trees (3 deterministic crown silhouettes, whitewashed lower trunk bases, alpha-tested leaf-cluster cards) at the exact `R05_TRUNK_FOOTPRINTS` positions.
- **Soft Hyderabad sky dome & horizon fog:** Procedural vertical gradient sky sphere (`#6d9bd0` zenith → `#e2ebf2` pale horizon) with `Fog(0xe0ebf3, 180, 520)`.

### Files Changed / Added
- `app/src/pilot.ts` *(new)* — lazy-built, fully reversible Entrance Pilot controller + `splitAvenueMeshTriangles` helper.
- `app/src/scene.ts`, `app/src/ui.ts`, `app/src/main.ts` — wired `setPilotEnabled`, `isPilotEnabled`, `getPilotStats`, `?pilot=1`, checkbox inside `Developer diagnostics`, and `pilot.dispose()`.
- `app/tests/pilot.test.ts` *(new)* — 2 real-GLB tests checking exact 8-tree trunk collider alignment and lossless `TREES / Avenue` split (`kept + removed === original`, `hedgeRemoved === 0`).

### Procedural Asset Register (Zero External Downloads)
| Asset | Creator / Owner | Source / Local ID | Permission / Licence | Redistribution | Attribution | Revision | Target Use | Transfer Bytes | Texture Dims | Triangles | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | ---: | --- | ---: | --- |
| Avenue broadleaf variants (×3) | Procedural code in `app/src/pilot.ts` | Original generated | Project-owned | Yes | None required | R05 pilot | First 8 avenue trees (`G0 → A`) | 0 B | `128×128` ×3 canvas | 2,688 added (`-2,393` replaced) | Trial (toggleable) |
| Rough granite & pier seams | Procedural ALU shader in `pilot.ts` | Original generated | Project-owned | Yes | None required | R05 pilot | `G0` piers & rear columns | 0 B | World-space noise | 0 added | Trial (toggleable) |
| Painted metal sheen | Procedural ALU shader in `pilot.ts` | Original generated | Project-owned | Yes | None required | R05 pilot | `G0` lattice & steel gates | 0 B | World-space noise | 0 added | Trial (toggleable) |
| Asphalt & paver threshold grain | Procedural ALU shader in `pilot.ts` | Original generated | Project-owned | Yes | None required | R05 pilot | East avenue & `G0` threshold | 0 B | World-space noise | 0 added | Trial (toggleable) |
| Radial contact-shade decals | Procedural `CanvasTexture` in `pilot.ts` | Original generated | Project-owned | Yes | None required | R05 pilot | `G0` bases & avenue trunks | 0 B | `64×64` canvas | 40 (20 quads) | Trial (toggleable) |
| Soft sky gradient dome | Procedural `CanvasTexture` in `pilot.ts` | Original generated | Project-owned | Yes | None required | R05 pilot | Background sky/horizon | 0 B | `4×128` canvas | 560 | Trial (toggleable) |

### Commands Run & Verification Results
```powershell
git commit -m "Implement Prompt 02 wayfinding UI and Prompt 03 verification"  # 92686a1 on himanshu/wayfinding-02-verify-03
git switch -c himanshu/realism-pilot-04
cd app
npm run stage         # pass — GLB SHA-256 verified: bcbd2abd52ec…
npm run typecheck     # pass — tsc --noEmit (0 errors)
npm test              # pass — 4 files, 26/26 passed (campus: 11, wayfinding: 5, pilot: 2, glb-repair: 8)
$env:VITE_BASE='/vjitverse/'; npm run build   # pass
Remove-Item Env:VITE_BASE; npm run build      # pass — dist/index.html (1.11 kB), CSS (15.20 kB), JS (678.00 kB)
```
Bundle leak check: `Main-gate.webp`, `VJITverse-Review-Kit`, and `review-only` have **0 matches** in `dist/`. `0` console errors in live Chromium.

### Matched Performance & Rollback Check (Dev PC Chromium, `1366×768` — NOT target 8 GB laptop)
| State | Calls (idle `G0`) | Triangles (idle `G0`) | Walking (`G0 → Z 3.35`, 30 frames) | Render time | Shadow span / texel | External bytes |
| --- | ---: | ---: | --- | ---: | --- | ---: |
| Baseline (`Performance`, Pilot OFF) | 750 | 340,834 | 60 fps (`16.7 ms` med) | `4.3–12.5 ms` | N/A | 0 B |
| Pilot ON (`Performance`, contact shade) | 758 (745 moving) | 341,689 (331,749 moving) | 60 fps (`16.7 ms` med, `17.8 ms` p95) | `7.8 ms` | Contact decals only | 0 B |
| Pilot ON (`Detailed shadows`, static bake) | 758 (745 moving) | 341,689 (331,749 moving) | 60 fps (`16.7 ms` med, `16.8 ms` p95) | `9.1 ms` (1st compile+bake `2,030 ms`) | `44 m` / `2.15 cm` | 0 B |
| Rollback (`setPilotEnabled(false)`) | **750** | **340,834** | exact baseline restored | `12.5 ms` | `480 m` / `23.44 cm` | 0 B |

### Visual Comparison Summary & Remaining Gaps (`UX-26`)
- **Verified matched `G0` Performance, `G0` Detailed shadows, `A Block (R8)`, and `Central lawn (G)`:** diamond lattice shadow lands crisply across the right granite pier, rear column, steel gate, and paver threshold with no diagonal pavement banding; piers, lattice, paving, and roof show subtle metric variation; first 8 avenue trees show feathery layered foliage with whitewashed bases and zero residual polygon crown slivers; `A Block` sign stays legible; `Central lawn (G)` stays unchanged outside the pilot zone.
- **Rollback procedure:** uncheck `Entrance pilot (G0 → A)` (instant runtime rollback to exact baseline `750` calls / `340,834` tris), or switch back to `himanshu/wayfinding-02-verify-03` (`92686a1`) / `main` (`24f7053`).
- **Remaining gaps / pending evidence before campus-wide expansion:**
  1. Target **8 GB integrated-graphics laptop** `3×60 s` walk benchmark (and phone FPS check) across both Baseline and Pilot ON still pending.
  2. Close-up mid-avenue (`Z -18` to `Z -25`) standalone matched screenshot was skipped in the automated sheet (because `tap-fwd` requires the tap pad to be visible; visual inspection was done down-avenue from `G0`). Verify tree base contact & seam transition closely in motion on target hardware.
  3. First-enable shader compile + initial shadow bake takes `~2.0 s` on dev PC (could pre-warm lazily after idle if desired).
  4. Real-world approved current photos of the road, trees, and A Block corrugated sheet roof (beyond `Main-gate.webp`) are still needed before expanding beyond `G0 → A`.

## Campus walkthrough · 27 December 2026

The starting build at `6f85ff2` passed 65 tests. See [the change record](../updates/2026-12-27-campus-walkthrough.md) for Q01–Q12 and the manual checks. The app keeps the original 26 model groups. It applies the new details once at runtime, independently of the Campus pilot toggle.

- `npm run build` passed staging, the GLB checksum, TypeScript and Vite.
- `npm test -- --maxWorkers=2 --testTimeout=30000` passed 69 tests in 8 files. The new checks traverse the covered approach and both right turns in both directions, inspect the actual pavement meshes near K and R2, and follow all 18 road guides with pilot collision rules off and on. They also check the paint, signs, room identities and drawing tables.
- Headless Chromium with software WebGL loaded all 26 groups. The browser check opened all 16 previews, moved forward and back, returned to Places, used the three walking shortcuts and opened the map. It also opened the C Block lab, E Block details and B-402 at 390 × 844. No browser errors were logged. Matched views were inspected with Campus pilot off and on. This exercise did not measure performance on a physical phone or the target laptop.

The recovered notes contain 12 decisions. The detailed 71 records, 46 original comparison pairs and surveyed dimensions were unavailable. Keep the current scale, the three unresolved E classroom numbers, the unnumbered C Block lab and the Health Center door offset open for field confirmation. Check the grey side gate near the volleyball ground against the long tour at 13:49 before placing it. Door positions and preview layouts are approximate.

## Complete campus audit · 28 December 2026

The 46 changes are mapped to their audit IDs in [the campus audit record](../updates/2026-12-28-campus-audit.md). The previous build at `c6807d7` passed 69 tests.

- Staging verified the original GLB checksum. TypeScript and the Vite production build passed. The output contains the application HTML, two JS files, two stylesheets and the three campus files. The release contains no review material.
- `npm test -- --maxWorkers=2 --testTimeout=45000` passed 94 tests across eight files. Checks cover the 18 road guides, two underpasses, E loop, both hostel gate choices, 23 anchors including linked destinations, A and E door turns, the new shelter centreline and post collisions, steps, hoop bases, sign counts, disposal and the 60 avenue trees. Eight pilot toggles retained collider counts and both canteen end signs.
- Chromium with software WebGL loaded the 26 groups and checked 28 search inputs. All 37 separate views passed step, reverse, far limit and reset checks. Keyboard and emulated touch at 390 × 844 exercised both door actions in both modes. Each exit restored pose and focus. The two prop-top probes and a non-finite yaw were rejected without changing the pose.
- During the browser checks, eight pilot toggles alternated between 902 and 925 draw calls at the gate without growth. The first long session timed out taking a map screenshot. A fresh graphics run completed the map capture, zoom from 1 to 2.2 and fit to 1, all three graphics presets and the older paint comparison followed by reset, with no console errors.
- Physical phone and 8 GB laptop frame rates remain unmeasured. A visual review of a model cannot verify site dimensions, access rules or present-day departmental assignments. See the eight outstanding evidence questions in the change record.

## Sports Complex and E Block correction • 28 December 2026

Removed both red screens and their colliders. The plaza crossing stays open. The shed now touches a short section of outer wall beside the avenue. Its position and length are estimates pending an on-site reference.

The production build passed. All eight layout tests passed against the checksum-verified R05 model, including the former screen positions, the wall and shed, the plaza crossing and all road guides. No visual browser review was performed.

## Gate and A Block daylight pilot • 28 December 2026

Local visual review against main 1d18669. In More, switch on **Gate & A Block daylight**. It starts off, runs in walk mode and suspends for the map. Campus pilot remains independently selectable. The switch restores the previous scene when disabled. Original R05, checksums, collision data, signs, navigation, room previews and the corrected plaza remain in place.

- Added generated metric surface maps, a daylight sky, static shadows, two local reflection probes and reversible trim derived from the R8 window boxes. Replaced nearby crown detail at 23 registered trunk positions with instanced branches and leaf clusters. Reused the gate contact shading and kept distant planting at reduced detail.
- All new art is generated by local code under app/src/art/arrival-v1. No external assets, scans or photographic textures were staged. Surface maps, vegetation and the sky remain illustrative. The active daylight switch uses a fixed 1536 px shadow map at Performance or Balanced and up to 3072 px at Detailed shadows. The ordinary presets remain unchanged with the switch off.
- Typecheck and production build passed. Nine suites passed with 99 tests, including five new checks. Vite and Vitest used --configLoader runner to avoid Windows parent-directory enumeration. Rechecked all twelve walking views at DPR 1 in Chrome WebGL2. Gate rollback matched its baseline PNG byte for byte. Checked map return, A Block approach and turn, plaza, reset, saved quality on reload and a 390 px emulated layout.
- On Intel UHD graphics at 1280 × 720, three 60 s Performance keyboard walks averaged 58.44, 55.66 and 59.70 FPS. Other local work ran concurrently. First daylight enable took 3.42 s in that run. The first-load response bodies grew by 16,011 bytes uncompressed. Measurements describe the local test setup.
- Remaining review points include the first-toggle pause, edge of the miniature, fixed glass reflections, distant leaf aliasing and texture scale. Physical phone testing and human visual approval remain open. No rollout or publication.

## Gate and A Block daylight pilot v2.2 refinement • 28 December 2026

Refined `app/src/art/arrival-v1/` locally on `feat/photorealism-g0-a` (still opt-in via **More → Gate & A Block daylight** or `?daylight=1`, pending Abhinay visual approval before Prompt 5 expansion and making daylight default). Canonical R05 assets (`SHA256SUMS.txt` 7/7 intact), overrides, collisions, signs, navigation and the cleared Sports Complex plaza remain unchanged.

- **Architecture & glazing:** Replaced raw 256 px `-0.5` LOD cubemap sampling with two 128 px linear-mip probes sampled at positive mip bias (`+2.0`/`+3.2`) for smooth Fresnel sky/foliage reflections and recessed interior depth, eliminating blocky pixel staircases on A Block windows. Added slim painted-aluminum mullions & security-grille bars (`windowMullions`) alongside `windowReturns`, and added corrugated GI sheet ribbing (`roof`).
- **Materials & anti-tiling:** Switched ground/wall surfaces to fast periodic grid generation (`256 px` metric tiles, `128 px` kerbs) backed by **one** shared shader cache key (`vj-arrival-macro-v3`) with world-space breakup, asphalt tire-track sheen/gutter dust, wall-base contact AO, authentic alternating light-grey/charcoal A Block sidewalk pavers (`sidewalk`), hairline honed granite cladding (`granite`, `graniteDark`), weathered kerb paint (`kerbYellow`, `kerbBlack`) and compacted sandy gate aprons (`soil`).
- **Vegetation & horizon continuity:** Replaced straight mitered trunk segments and smooth white cylinders with a single merged tapered `CatmullRomCurve3` bark mesh across the 23 registered trunk centres featuring root flare and weathered vertex-attributed limewash (`aWash`), paired with curved 3-plane crossed botanical sprig clusters (`MeshLambertMaterial` + sunlit top-biased dome normals + warm backlit translucency). Clipped low-poly faceted R05 icosahedron shrubs at the G0 right pier, booth corner and west boundary wall in favour of organic shrub clusters, and added a non-colliding pale sage-earth horizon skirt with lighter atmospheric fog (`Fog(0xdbe7f0, 145, 560)`).
- **Verification:** `npm run typecheck` passed; `npm run build -- --configLoader runner` succeeded in `3.36 s` (`index-WEvQDSzZ.js`: `797.20 kB` / `224.47 kB` gzip); `npm test -- --configLoader runner --maxWorkers=1 --testTimeout=180000` passed **100/100 tests across 9 files** (including 1 new `arrival.test.ts` test). Real Chrome WebGL2 (Intel UHD, `1440×810`, DPR 1) captured all matched views, elevated/approach/window close-up rigs with **0 console errors and 0 warnings**, exact byte-for-byte baseline rollback (`rollbackExactMatch: true`), and lower triangle counts (`440,738` vs `453,966` at gate; `156,978` vs `178,422` reverse).
- **Performance & open items:** A 20 s Performance walk (`1280×720`, DPR 1, `v2.1` build) averaged **51.45 FPS** (`p50: 18.8 ms`, `p95: 24.4 ms`, `p99: 31.8 ms`, `856` calls, `408,611` tris). First synchronous enable on cold shader cache (`--disable-gpu-shader-disk-cache`) varied widely (`4.6 s`–`12.6 s` under concurrent local load; repeat cached enable `48–51 ms`, disable `17–18 ms`). Three full 60 s walks per preset, async shader pre-warm, physical phone touch test and Abhinay visual approval remain pending. Private 3-column comparisons saved to `../pilot-qa-v2/VJITverse-Pilot-Comparison-v2.png`.

## Campus-wide photorealism rollout & final local QA (Prompts 5 & 6) • 28 December 2026

Following user approval of pilot v2.2, expanded Enhanced daylight across all five campus batches via `app/src/art/campus-v1/` (`materials.ts`, `foliage.ts`, `index.ts`) and enabled it by default on fresh visits (`/`), keeping a reversible **Classic R05** option (`More → Graphics & diagnostics`, `localStorage` key `vjitverse.visualStyle.v1`, `?classic=1` / `?daylight=1`). All canonical files (`SHA256SUMS.txt` 7/7 `True`), overrides, collisions, signage (exact South Block boards, white canteen `K` with no `CAFETERIA` sign), bright Q17 basketball paint (`T`), bare-earth bus ground (`F`), 16 room previews, and the December 28 cleared Sports Complex–E Block plaza remain unchanged. No external textures or third-party assets were added (`0 B` external transfer).

- **Rollout & polish:** Linear RGB `normalizeTintRatio` material tinting across all 26 root groups (`R6` terracotta roof, `R4` crimson recess, white `K`, deep-navy `HG` beam preserved), 3 instanced curved-bark + 7-bough + continuous leader broadleaf archetypes (`186` remaining trunks in 6 draw calls; exact R05 palms kept; Central Lawn faceted spheres clipped and replaced with organic shrubs), 5 zone-snapped static shadow anchors (`arrival`, `academic`, `central`, `rear`, `hostels`; `autoUpdate = false`, `22 m` hysteresis; bias/normalBias calibrated to remove diagonal shadow acne), two `128×128` linear-mip reflection probes, and cached `contactCache` decals (`tOn: 22.5–27.7 ms`, `tOff: 15.0–22.9 ms`; GC reclaims heap cleanly `102.6 → 80.1 MB`).
- **Build, tests & integrity:** `npm run typecheck` passed; `npm test -- --configLoader runner --maxWorkers=1 --testTimeout=180000` passed **104/104 tests across 10 files** (`51.03 s`, including 4 new tests in `app/tests/campus-art.test.ts`); production build passed (`2.45 s`, `index-BoavBU9v.js` `812.84 kB` / `229.46 kB` gzip; fresh load `19,729,026 B`); subpath build (`VITE_BASE=/vjitverse/`) passed (`2.91 s`, default build restored); `dist/` leak scan reported **0 private reference leaks**.
- **Browser QA (`qa-report.json`, Chrome WebGL2, Intel UHD, `1280×720`):** **10/10 checks passed** with `0` console errors and `0` warnings (`freshDefaultDaylight`, `repeatedToggles`, `keyboardAndReset`, `mapRoundTrip`, `all20VisitsAndZones` across all 5 zones, `searchDestinations`, `persistenceAndReset`, `classicUrlOverride`, `mobileEmulated390x844` `scrollW: 390 / headerH: 44 px`, `blockedGlbRetry`).
- **Sustained 3×60 s walk benchmarks (`1280×720`, DPR 1, Intel UHD, `keyW`/`keyS` `z: 7.35 ↔ -100.38`, `arrival` zone, `errors: []`):**
  - Performance (`conservative`, 1024 px static): **48.35, 42.76, 42.24 FPS** (mean `44.45 FPS`, mean p95 `30.3 ms`, `699–802` calls, `406k–457k` tris).
  - Balanced (`balanced`, 1536 px static): **43.80, 43.80, 44.21 FPS** (mean `43.94 FPS`, mean p95 `33.6 ms`, `700–703` calls, `407k–409k` tris).
  - Detailed shadows (`shadows`, 2048 px static): **47.05, 53.60, 53.36 FPS** (mean `51.34 FPS`, mean p95 `26.1 ms`, `703` calls, `409k` tris).
  - First usable frame on fresh Chrome profile: `12.26 s` (bench) / `16.35 s` (QA). Because `autoUpdate = false`, higher static shadow resolution added zero per-frame intra-zone cost; later-run speedups reflect system/CPU settling.
- **Open items:** Cold shader compilation latency on uncached profiles, minor `TREES____Avenue_11` hedge top facets past `z = -103` (`22-side-gate.png`), fixed cubemap parallax, open horizon skirt, physical mobile phone touch/FPS testing, live screen-reader walkthrough, and the 8 survey/evidence questions in `updates/2026-12-28-campus-audit.md`. Private review bundle packaged outside Git at `../VJITverse-Final-Review/` and `../VJITverse-Final-Review.zip`. Nothing committed, pushed, merged, or deployed.

## Phase 7 Main Gate → A Block arrival study (isolated local pilot) • 28 December 2026

Implemented locally on branch `feat/arrival-realism-07` from `origin/main` (`329e87f345927706d2954883f1802f7367dca597`) without changing the default Enhanced daylight scene, Classic R05 mode, saved preferences, canonical R05 assets (`SHA256SUMS.txt` 7/7 `True`), overrides, collisions, signage, 16 room previews, E loop, hostel gates, or cleared Sports Complex plaza. Active renderer traced: `app/src/scene.ts` → `createCampusDaylight` (`app/src/art/campus-v1/index.ts`).

- **Isolation flags (zero `localStorage` writes, no third UI style):**
  - `/?daylight=1&arrivalStudy=1` enables `app/src/art/arrival-study-07/` (`textures.ts`, `gate-and-avenue.ts`, `a-block.ts`, `trees.ts`, `index.ts`) across G0, A Block (`R8`), entrance avenue `z >= -96.5`, and the 23 registered near-avenue trunks.
  - `/?daylight=1&framingTrial=1` runs the separate desktop entry camera experiment (`G0` local `(0, 8.45)`, `yaw 0`, `pitch 0.20`, `FOV 74°`) via `walk.setBaseFov(74)` with zero FOV jump on first move and matching Main Gate reset; default `DEFAULT_SPAWN_LOCAL` (`z = 8.0, pitch = 0.31, FOV = 58°`) remains unchanged.
- **Visual changes:** Pale silver-grey granite with hairline joints, cooler painted steel gate bars, cream diamond-lattice canopy casting crisp shadows (`2048 px`, `52 m` half-span = `5.08 cm/texel`, `autoUpdate = false`), three tapered terracotta pots at the right pier base, dry warm-grey tarmac, reversible masking of `PATH____East_avenue_3` white centre dashes over `z ∈ [-96.5, +5.5]`, calm concrete verge replacing the road-edge checkerboard strip, softened alternating A Block footpath tiles, weathered kerb paint, unlettered blue directory silhouette and layered right-side planting, varied fork-height olive-neem avenue trees with muted bark/wash, A Block ochre bands (below `A BLOCK` sign), slate uprights (clear of Library opening), downpipes, AC units offset `±0.64 m` onto blank plaster, `1×64` `DataTexture` base staining, and a dedicated `256×256` local `R8` reflection probe (`LOD +2.0/+3.2`). Zero external textures downloaded.
- **Verification:** `npm run typecheck` passed; `npm test -- --configLoader runner --maxWorkers=1 --testTimeout=180000` passed **107/107 across 11 files** (`36.14 s`, including 3 new checks in `app/tests/arrival-study-07.test.ts`); subpath (`VITE_BASE=/vjitverse/`) and restored default builds passed (`2.70 s` / `2.63 s`, `index-Xwco2qsU.js` `839.89 kB` / `238.74 kB` gzip); `dist/` leak scan found **0 private reference leaks**. Browser QA passed `defaultUnchanged`, `classicRollback`, `framingTrialNoFovJump`, `togglesAndNav`, idle pause (`34 → 34` frames, `30` skipped), and recorded `0` console errors.
- **Zone-crossing checks (`x = 33.2`, `z = -99.5 → -119.5 → -70`):** Baseline (`329e87f`) crossed `arrival → academic` at `z = -107.59` (`32.9 ms`) and back at `z = -82.88` (`24.1 ms`). Phase 7 study crossed `arrival → academic` at `z = -107.74` (`43.7 ms`) and back at `z = -82.88` (`23.9 ms`, with one `61.9 ms` frame at `z = -83.03`).
- **Cold starts (3 fresh Chrome profiles, `1280×720` DPR 1, Intel UHD):** Baseline `329e87f` ready in `8.96, 10.45, 10.55 s` (`firstMove: 125–172 ms`); Phase 7 study ready in `16.04, 14.75, 15.67 s` (`firstMove: 167–184 ms`).
- **Sustained 3×60 s walks (`1280×720` DPR 1, Intel UHD, `z: 7.2 ↔ -100.1`, `arrival` zone, `0` errors):**
  - Performance (`conservative`): **53.69, 52.65, 56.60 FPS** (mean `54.31 FPS`, mean p95 `23.0 ms`, `0–2` stutters > 50 ms, `702–705` calls, `410k–412k` tris).
  - Balanced (`balanced`): **56.36, 56.34, 54.24 FPS** (mean `55.65 FPS`, mean p95 `22.9 ms`, `0–2` stutters).
  - Detailed shadows (`shadows`): **54.16, 54.84, 54.88 FPS** (mean `54.63 FPS`, mean p95 `24.4 ms`, `0–1` stutters).
- **Open items:** Fresh-profile cold start is `~5 s` slower due to the `256 px` `r8Probe` and `2048 px` `arrivalShadow` bake; one slender behind-gate twig still rises behind the `"TE"` letters in `TECHNOLOGY`; physical mobile phone touch/FPS and live screen-reader checks remain pending; other campus blocks intentionally await Abhinay's review before expansion. Nothing committed, pushed, merged, or deployed.

## Campus lighting and activity · 29 December 2026

Built on Himanshu's Phase 7 commit `9a00ad0` on the local branch `abhinay/campus-lighting`. The entrance study is now on by default for enhanced visuals. The landscape entry uses a 76° vertical field of view at G0 local Z 8.45, pitch 0.175 and yaw 0. The temporary portrait preview widens to fit the gate sign. The earlier study and framing switches can be turned off independently. See the app README for controls and build commands.

### What changed

- Daylight, Golden hour and After rain change the sky, visibility, lighting and reflections. The wet surface uses a second camera clipped to a shared road plane. It approximates uneven paving and costs more to render.
- Local reflections, textured surfaces, branches, roadside planting, scattered leaves and contact shading add detail. Distant scenery and the eleven pedestrians are illustrative. Six walking loops are sampled against the shipped paths. No new room locations, collision volumes or navigable roads were added.
- A north-up minimap opens the original full map. More includes walking student visibility and a clean JPEG export. Reduced motion starts with the students off. Slow frames suspend idle animation. Small screens on Performance bypass the depth-based finishing pass.
- The standalone HTML bundles the verified runtime assets and the space previews. The normal site build retains separate files and lazy loading. Source art and review materials stay outside both builds.

### Checks

- All seven original checksum entries passed. The embedded model decompresses to the exact source GLB and the two embedded JSON files match the staged copies byte for byte.
- All 114 Vitest tests in 12 files passed, including seven new checks for lighting inputs, deterministic noise, planting, gait, path continuity, walkable pedestrian routes and palm geometry.
- TypeScript and the normal, subpath (`/vjitverse/`) and offline builds passed. The subpath bundle references its prefixed CSS and JavaScript.
- A touch-enabled 390 × 844 Chromium viewport showed the complete gate lettering on the title screen and after Start. The published campus and remote repository were left unchanged.
- The revised palm crowns follow all 297 original fronds on 27 palms and keep the original stems. Inspected the central lawn and D Block approaches at 960 × 540. At 1366 × 768 the desktop scene reported 850 calls and 588,397 triangles for the first main daylight view. This excludes the one-time probe work and additional wet reflection pass.
- Opening the standalone build with networking disabled in Chromium worked. The initial verification covered each lighting mode, camera-only JPEGs, hiding and showing students, walking straight from G0, entering and exiting the overview, finding Library, Classic and enhanced switching, opening and closing room previews, and visiting A, B, basketball, canteen, lawn, C, E and the separate hostel approaches. No external web requests or browser errors were recorded.

### Limits

The runtime still uses the original approximate building shells and illustrative interiors. The pedestrians follow predefined routes and cannot interact with the player. WebGL checks used Chromium with SwiftShader. Physical phone controls, performance on the target laptop, other browsers and a live screen reader remain unverified. The earlier Phase 7 frame rates do not measure this revision.

## Main gate reference pass · 29 December 2026

Updated the enhanced exterior locally on `abhinay/entrance-match` from `c63f1d0`. The complete change set starts at Himanshu’s `9a00ad0`. No changes to the hosted site, remote branch, GLB, survey register or player colliders.

### Appearance

- Reused the raised R05 name on a new open lattice with separate rails, posts and braces. The two sign textures are small samples of the supplied gate reference. The remainder of the scene uses the model and procedural detail. Classic retains the original mesh and signage.
- Refined the granite, dark glazing, grille rails, ochre trim, planters, tarmac and foliage, including high limbs attached to existing trees. The left wall treatment is illustrative. The image alone does not establish a department location, so the Library keeps its existing identity.
- The landscape entrance view starts at local X 1.26 and Z 8.45 with the walker facing straight down the avenue. A temporary lens shift and higher viewpoint ease out at the threshold. New near-gate shadows use the existing 2048 map and return to the wider coverage farther along the street.
- In the 1536 × 864 Daylight export, the main red letters span approximately 73.2% of the width. In the supplied image they span about 73.8%. This measures framing only. The repeated foliage, simplified students, window reflections, rear supports and masonry still differ from the reference.

### Verification

- All 116 tests in 12 files passed, including new checks for framing falloff and preservation of sign geometry. All seven source checksums passed.
- TypeScript, the standard site, the `/vjitverse/` subpath build and the single-file offline build passed. Verified the prefixed runtime asset URLs, the decompressed GLB, the staged JSON files and the two embedded sign textures.
- Chromium using software WebGL showed the complete overhead name at 1536 × 864, 1024 × 650 and in a touch-enabled 390 × 844 viewport. The narrow portrait crop omits some of the side pier. Enter and More worked at both smaller sizes, including emulated taps on the phone. No errors appeared in that run.
- The first 1536 × 864 conservative Daylight view reported 859 draws and 614,195 triangles. This is a single-frame count. It excludes probe setup and the extra wet reflection pass. Physical phone controls, laptop GPU frame rate and other browsers remain unverified.
- The standalone HTML passed the offline Chromium test at 1536 × 864 with zero external requests and zero browser errors. It exercised all three lighting presets, clean JPEG exports outside and inside G0, activity controls, walking, map round-trip, Library search, Classic and Enhanced switching, all five lighting zones, the two hostel approaches, the main gate reset and opening and closing room previews.

## Mobile entrance and rotation · 29 December 2026

- Reproduced the top of the G0 name being clipped after rotating from 390 × 844 to 686 × 229. The landscape lighting picker and entry actions covered the approach. The Enhanced camera now starts from the same walkable point in either orientation and fits the available canvas. The compact controls respect the screen edges.
- TypeScript, the production build and the offline build passed. All 123 tests in 12 files passed, including six short landscape projections and a laptop projection. The R05 model, campus data and room content are unchanged.
- Checked entry, walk and map control bounds across 40 viewport sizes in Chromium, including simulated side cutouts and bottom insets. The 120 layout checks passed. In a separate touch-enabled WebGL run, the full name, gate and planters were visible in the 686 × 229 landscape view after rotation. Also checked the lighting buttons, Library search, A Block visit, Main gate reset and map return.
- Tested fullscreen entry, exit and browser-driven exit on both the title screen and walk toolbar. Both labels followed the browser’s fullscreenchange event. With fullscreen disabled the button stayed hidden. A simulated rejection displayed a brief message and left the regular controls available.
- Verification used Chromium emulation with software WebGL. Device-specific Android browser bars, physical cutouts and iOS behavior still need on-device confirmation.

## Building expansion · 30 December 2026

- The shipped plan enlarges the width and depth of all twelve buildings by 25% each. The live GLB bounds test checks the dimensions twice to catch compounding transforms. Storey heights and counts, the main gate position, court and parking dimensions, and the connections from C to North and South on storeys 3 and 4 are preserved.
- The new space check uses the seven academic outlines, excludes ground floors and open courtyards and keeps 40% of complete squares in reserve. The remaining 130 planning spaces cover 76 B.Tech sections, 4 MBA sections and 40 provisional shared labs. See [the assumptions and dimensions](../updates/2026-12-30-building-expansion.md). Room fit, room numbers, actual lab counts, stairs and internal routes still need references. No existing room previews were replaced.
- Verified all 18 road guides, including the E loop, the two bridge underpasses, both hostel gates, divider collision, all 21 visit destinations, six pedestrian paths, the Library and Auditorium approaches and the alignment of the east shed with its wall.
- TypeScript and the production and offline builds passed. The original model checksum matched the staged GLB. The first parallel run hit a worker reporting timeout. The long road checks now yield between routes. All 127 tests in 13 files passed in both the single-worker and two-worker runs.
- Chromium with software WebGL showed the full gate name in a 686 × 229 touch viewport. Checked A, C and E Blocks and the boys’ hostel entrance, then viewed the map at 920 × 490 and 400 × 810. The wider touch layout exposed an overlap between the mini-map and joystick, so the mini-map now sits above the stick when both are visible. The final 920 × 490 touch test measured a 32 px gap between the controls and verified opening the map, returning to walking and visiting the girls’ hostel gate. Physical phones and other browsers remain unverified.
