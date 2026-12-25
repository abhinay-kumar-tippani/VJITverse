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
