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
