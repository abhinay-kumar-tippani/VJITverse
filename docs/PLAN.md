# VJITverse | R05 implementation plan

## First release

Himanshu’s first demo should let a visitor enter at G0, walk past A and B to the canteen and lawn, find a block overhead, visit its exterior and reset. Use Vite, TypeScript, Three.js and GLTFLoader locally. One client, one existing campus scene, no backend, account or Blender dependency for visitors. Defer interiors and detailed art until the route works on the target laptop.

**Checked for this plan.** Read AGENTS.md, prompts/01-ASTRA.md, docs/BRIEF.md, docs/EDITS.md and both campus JSON files. Revision 05 has empty overrides and no accepted updates. Verified the local GLB SHA-256 against the register, its 26 root IDs and pivots, 185 nodes, 159 meshes, 755 primitives and 348,614 triangles. Inspected both VJITverse PNGs (Overview and Entrances), Main-gate.webp and VJITverse-Review.pdf pages 2, 7 and 11–13. These establish visual checks. Dimensions, clearances and the boundary remain provisional. Browser loading and interaction still need testing.

### Proposed files

```text
app/
  package.json  package-lock.json  tsconfig.json  vite.config.ts  README.md
  index.html
  scripts/stage.mjs
  public/campus/                 generated runtime files only
  src/
    main.ts  scene.ts  campus.ts  anchors.ts
    collision.ts  walk.ts  overview.ts  ui.ts  style.css  lighting.ts
  tests/campus.test.ts
```

## Build in order

Paths below are relative to `app/`. Keep each passing stage runnable. Complete the first check before adding controls or visual effects.

1. **Prove the view.** Set up the package, lockfile, configs, staging script, HTML, `main.ts`, `campus.ts` and `scene.ts`. Before dev and build, verify the register hash and copy only `assets/r05/VJITverse-Miniature.glb` and approved runtime fields from `campus/{r05,overrides}.json` into `public/campus/`. Keep evidence paths private. Serve from app only, restrict Vite filesystem access to app and resolve all three URLs against Vite’s base. Load the GLB once with simple daylight. Index roots by `userData["Map ID"]`, falling back to exact original glTF name matched to `nodeName` before name sanitisation. Reject missing or duplicate IDs. Never use array offsets.

   Keep metres and the imported axes (+X east, +Y up, −Z north). G0 is near [33.2, 0, 0]. Set a fixed camera at X 33.2, Z 4, about 1.6 m above the walkable surface, looking down −Z. **Pass** when the network shows one model fetch, 26 unique matches, and fixed eye and top views show the gate centred on one avenue with R8 left and R7 beyond. Compare pages 2 and 13. Keep the 18 road guides for checks only. PATH already includes roads and short A/B walks.

2. **Establish editable geometry.** In `campus.ts`, `anchors.ts` and `tests/campus.test.ts`, implement the correction contract below. Keep immutable baseline transforms and group-local label and approach points. **Pass** when empty data reproduces R05, repeated edits give identical transforms and invalid data reports the offending ID or field before any partial change.

3. **Walk safely.** In `collision.ts`, `walk.ts` and `scene.ts`, ground a small player capsule on terrain and walking surfaces only. Substep long frames, slide along walls and retain the last safe position at drops or the display edge. Check local XZ outlines against ground-level meshes. Split stepped shells and preserve A/D courtyard voids. Block piers, gatehouse, walls, portico posts, divider and planting beds individually. Leave openings, paths, courts and space below high decks clear. Debug with visible collider outlines. **Pass** when the visitor can walk from G0 to G, under both links, through each hostel gate and around E without crossing shells, HS or the edge.

4. **Make the tour usable.** In `index.html`, `main.ts`, `ui.ts`, `walk.ts` and `style.css`, show loading status, progress when known and **Enter campus** when ready. Offer WASD/arrows, keyboard turning, mouse look with Escape release, drag look without pointer lock, touch stick plus swipe, and reset. Clear movement on blur. Give controls visible focus, accessible names, high contrast and reduced-motion support. Announce errors, offer Retry for failed requests or parsing, and explain WebGL unavailability. **Pass** when keyboard alone and narrow touch each complete entry and reset, and restoring a blocked GLB then retrying creates one scene.

5. **Find and revisit places.** In `overview.ts`, `anchors.ts` and `ui.ts`, pause walking and switch to an orthographic camera over the same scene. Set screen up to −X so north points right as on page 2. Pages 7 and 12 use north-up insets. Project current anchors and player heading through this camera on changes and resize. Pair selectable markers with a keyboard list. Closing restores the previous pose. Visit grounds a checked exterior approach facing the landmark. Disable unsafe jumps. **Pass** when A, K, G, E and both HG approaches agree in both views, every listed arrival clears obstacles and reset always returns to G0.

6. **Measure and tune.** In `lighting.ts`, `scene.ts`, `ui.ts` and `README.md`, start with pixel ratio capped at 1, hemisphere and sun lighting, cheap contact shade and no live shadows. Offer lower resolution and optional shadows. Render the overview on demand. Profile draw calls before batching static parts within each ID. **Pass** when a timed walk past A, the tree line and lawn sustains at least 30 fps on an 8 GB integrated-graphics laptop. Record dips and retest after each art pass.

## Faculty corrections

Abhinay records evidence, units, IDs and an acceptance check in a dated change note under `updates/` on a dedicated branch. Check scale and north, align two known points and verify a third. Resolve conflicting fields with the team while continuing unrelated work. After acceptance, change only those fields in `campus/overrides.json`, keyed once by ID with a `source` note path. Restage data and reload without recompiling the client. Leave the shipped file empty for now.

- Require matching `baseRevision` ("05"), known IDs, supported fields, valid label/source strings, finite absolute `originXYZm` triples and positive finite `widthM`/`depthM` with positive draft counterparts. Preserve omitted values. Set the pivot directly. Multiply baseline X and Z scales by respective new/draft ratios, retaining Y scale.
- Update world matrices, then rebuild colliders, labels, safe approaches and map markers from local data together. Road lines, HG openings and HS endpoints start in world XZ. Convert once through the baseline inverse before following their owner. Recheck G0 against spawn and avenue, C against P/L1/L2 and R3 against HG/HS. Flag broken joins for review.
- Use a new Blender revision for changed footprints, roofs, storeys, doors, road bends or floor plans. Preserve R05 and Map IDs, export a Y-up GLB with custom properties, regenerate the register, guides and hash, update staging and retire baked overrides. Compare both versions from identical cameras. Roll back by restoring the previous reviewed data/model pair.

## Photo-led exterior work

Compare fixed views with approved current photos. Start at G0 with red lettering, pale open lattice and its shadows, left gatehouse, grey right pier and barred leaves clear of the avenue. Then match A’s frontage, crossing, sheet roof and open courtyard. At G refine the stone loop, shade, C portico and matching N/S façades while retaining distinct footprints. Extend materials, ground contact and foliage to the remaining campus after review. Keep the private photo, PDF, PNGs, source art and unapproved imagery outside the site.

Retain K even if absent in older photos. Page 7’s counter, openings and furniture are proposals. Show interiors as pending until approved floor drawings and site checks establish rooms, doors and connections. Keep unknown room IDs null. Exclude J, Y and R9–R13.

## Himanshu’s release checklist

- [ ] After plan review, work on the walkthrough branch with one writer per file. Document and run `npm ci`, `npm run dev`, `npm test`, `npm run build` and `npm run preview` from app after scaffolding. Repeat production preview with a subpath base. Inspect dist and requests for missing assets or private files.
- [ ] Walk straight through G0 past A on the left and five-storey B. Check for one continuous road with no parallel avenue or fork. Turn left (−X) near Z −104.55, then north near X −0.25 between single-storey K and basketball T.
- [ ] Reach G opposite P near Z −214.5. Check four-storey S, C and N, Q2 kabaddi near S and Q1 volleyball near N. Walk beneath L2 (S–C) and L1 (C–N). Confirm decks only on storeys 3 and 4 (indices 2 and 3).
- [ ] From overhead find open bus ground F, stepped three-storey D (R5) and two-storey R6 with Readers south and sports north. Walk all four sides of E, especially the narrow west lane beside R2. Compare pages 11–12.
- [ ] From the street check HG near X −56 at Z −329.75 and −347.25. Both gates open into separate road-free courts. HS meets R3 midway at Z −338.5. Check four-storey R1 boys, R2 girls and R3 boys south/girls north.
- [ ] Visit A (R8, three storeys, ground library) and E (R4, six, ground auditorium). Count ground as storey 1, index 0. Reset from E. Temporarily shift R8 and change width and label in memory, apply twice, compare mesh, collision, label, arrival and map, then restore and verify baseline.
- [ ] Run local keyboard, narrow viewport, emulated touch, failure and retry checks. Compare screenshots with the overview and entrance references. Separately verify physical touch and target laptop performance. Record device, browser, preset, frame rates, route evidence, failures and untested items in `docs/RESULTS.md` during implementation. Leave surveyed accuracy and indoor access pending new evidence.
