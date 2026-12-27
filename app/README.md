# VJITverse Walkthrough (`app/`)

Interactive Revision 05 exterior campus walkthrough for Vidya Jyothi Institute of Technology, Hyderabad. Built locally with Vite, TypeScript, Three.js, and `GLTFLoader`. No backend, account, or Blender installation required.

## Commands

Run all commands from inside `app/`:

```powershell
cd app
npm install        # or `npm ci` to use the lockfile
npm run stage      # verify GLB/register SHA-256 and stage public/campus/
npm test           # run Vitest unit, override, collision, and overview tests
npm run dev        # start local dev server (auto-runs stage first)
npm run build      # typecheck + production bundle into app/dist/
npm run preview    # serve app/dist/ locally on port 4173
```

### Subpath Deployment Check

```powershell
cd app
$env:VITE_BASE="/vjitverse/"
npm run build
npm run preview
```

## Runtime Staging

`npm run stage` (`scripts/stage.mjs`) verifies `assets/r05/VJITverse-Miniature.glb` and `campus/r05.json` against `SHA256SUMS.txt` and copies only the runtime GLB and approved JSON fields into `app/public/campus/`:

- `public/campus/VJITverse-Miniature.glb`
- `public/campus/r05.json`
- `public/campus/overrides.json`

Source files (`source/`), reference images/PDFs (`reference/`), and update notes (`updates/`) are never staged or bundled into `dist/`.

## Controls

- **Walk**: `W`/`A`/`S`/`D` or arrow keys (hold `Shift` to move faster)
- **Look**: `Q`/`E` to turn, click-and-drag on the canvas, or double-click for pointer lock (`Esc` releases)
- **Touch**: On-screen virtual movement stick and drag-to-look on coarse-pointer/touch devices
- **Overview**: Orthographic top-down map with north pointing right (`North → · West ↑`), clickable markers, and live player heading arrow
- **Places**: Keyboard-accessible list showing storey counts (ground = storey 1, index 0), ground-floor facilities (unknown rooms marked pending), and safe **Visit exterior** landings
- **Display & Debug**: Quality preset selector (`Conservative DPR 1`, `Balanced DPR 1.5`, `Shadows`), collider debug outline toggle, live FPS, and draw call readout
- **Reset to G0**: Returns camera and walk pose to the exterior of Main Gate `G0`

## Campus routes and room previews

In **Places**, select A Block to walk to the library or E Block to walk to the auditorium. Follow the arrow and turn right inside. Select Readers & Sports Complex to start under the covered walkway to E Block. Search by room number to open a B Block preview. All 16 illustrative models are available through **More → Space previews** with Campus pilot on or off.

The app adds signs, finishes, entrance recesses and the walkway at runtime. The original R05 assets stay intact. The entrance routes end at the doors. Separate models show room layouts and do not establish room coordinates.

## Faculty Overrides

Edit `campus/overrides.json` (keyed by `Map ID` with matching `baseRevision: "05"`), then re-run `npm run stage` (or `npm run dev` / `npm run build`) and reload. Empty overrides retain the R05 transforms. Invalid revisions, unknown IDs, negative dimensions, or unsupported fields are rejected before any scene state changes.
