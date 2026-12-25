# VJITverse | Astra review of the R05 walkthrough

**Decision — repair before demo sign-off.** No build or model-loading blocker surfaced. The main route clears the collision checks, but the player can leave the terrain and a valid edit can strand a visitor. The revised opening camera still crops the entire red college name.

## Evidence and scope

Reviewed AGENTS.md, the brief, plan, edits contract, results, current app source, tests, staging and production files. This folder has no Git history for a diff. The R05 overrides are empty and there are no accepted update notes. Compared with the register, Overview and Entrances PNGs, private gate photo and review PDF pages 2, 7 and 11–13. No separate build screenshots were supplied.

**Build reviewed** — `app/dist/assets/index-Dh6zK-Cy.js` and `index-CfZi0STG.css`. The bundle and source timestamps are unchanged since the previous review. TypeScript passed with no emit. In-memory Three.js checks used the shipped GLB, runtime JSON and current app modules. The packaged GLB matches the canonical SHA-256. GLTFLoader resolved all 26 IDs. The distribution contains only the page, JS, CSS, model and two JSON files.

| R05 check | Result |
| --- | --- |
| G0 → A → B → K/T → lawn | Spawn X 33.2, Z 8 faces north (−Z). Straight movement reached Z −104.55 and the left turn reached X −0.25. A lies west on the left. One model supplies PATH, with no duplicate road drawn. K is single-storey. |
| E and hostel access | All 12,828 samples along 18 road centrelines at ≤0.1 m spacing had ground and collision clearance, including the full E loop and west lane by R2. Both HG openings allowed movement from X −52 to −77 at Z −329.75 and −347.25. HS stopped cross-court movement. The street stays outside both courts. |
| Central links | Clear westward crossings beneath L2 and L1 at Z −191 and −238. Each loaded root has deck-and-rail meshes for storeys 3 and 4 only (indices 2 and 3), starting at Y 7.33 and 11.13 m, plus a rain cover. |
| Storeys and facilities | Counts including ground match R05. A and D have 3, B has 5, E has 6, S/C/N and R1–R3 have 4, R6 has 2 and K has 1. A’s library and E’s auditorium are at index 0 with room IDs unset. |
| Map and destinations | North projects right and west up as on page 2. All 21 defined baseline approaches passed bounds and collider checks and had a downward hit on BASE or PATH. Arrival heading is a separate issue below. |

**Verification limits.** Neither configured demo port (4173 or 5173) had a listener at recheck. The earlier HTTP 200 confirmed page delivery only. RESULTS.md reports 11 passing tests, default and subpath builds and a WebView sample of 60 fps with 737 calls. I did not regenerate output or rerun that suite. Live framing, full manual walk, keyboard focus, narrow-screen interactions, pointer lock, retry after a blocked GLB, live override refresh and subpath loading still need browser confirmation. Test physical touch and sustained ≥30 fps on the 8 GB integrated-graphics laptop. No frame drop was established.

## Reproduced with the shipped model

### 1 · High — Walking beyond the plinth

**Files** — `app/src/collision.ts`, `scene.ts`, `walk.ts` (BASE).

**Reproduce** — Reset, keep yaw zero and strafe left from X 33.2 at Z 8 for 100 m. **Expected** — Stop at the last supported point. **Observed** — `resolveMove` reaches X −66.8 unblocked. Downward rays already miss BASE and PATH at X −40. The rectangular bounds include empty space and the fallback height invents ground.

**Repair and retest** — Require a valid walkable surface and acceptable height change on each movement substep and slide. Reject unsupported points instead of returning 0.03 m. Repeat along the recessed edge and corners, then check G0, all E turns and both HG entries. Treat the plinth as a movement limit only.

### 2 · High — An edited approach can trap the player

**Files** — `app/src/anchors.ts`, `collision.ts`, `scene.ts`, `ui.ts` (R8).

**Reproduce** — In memory only, apply R8 width 55 m and label “Test A” twice, resolve the approach and rebuild collisions. Then try origin [0.5, 0, −57.5] and width 38 m with the same label. Restore empty groups. Both fixtures use synthetic test values.

**Expected** — A supported exterior arrival or a disabled Visit action, with consistent labels. **Observed** — Both 55 m applications yield X 49.595, Z −57.5, beyond the effective X limit of 47.388. Visit checks only that coordinates exist and sets the pose directly. Normal substeps cannot return from there. The smaller edit yields a walkable X 35.111 but reproduces the same label mismatch. The anchor reads “Test A” while the collider retains “A Block”. Resetting overrides restored X 33.2 and the baseline label.

**Repair and retest** — Use resolved labels. Validate approach, spawn, reset and current pose against updated terrain and colliders. Choose a nearby verified frontage or disable Visit with a reason. Repeat twice with shift, scale and rename, compare map, card, shell and landing, then restore R05. Include this real-model case alongside the mock tests.

### 3 · Medium — G0 rear column admits the player

**Files** — `app/src/collision.ts` (G0).

**Reproduce** — Walk north to Z −6.8 and strafe right. **Expected** — Stop short of the rear support. **Observed** — A +X ray at Y 1.6 hits the granite pier and rear columns mesh at X 38.05. The collision world accepts that point and X 38.2. The front pier box ends at Z −1.6.

**Repair and retest** — Add small group-local footprints for the actual rear supports. Check both sides with debug outlines and keep a straight walk down X 33.2 clear.

### 4 · Medium — Entrance title remains above the frame

**Files** — `app/src/anchors.ts`, `scene.ts` (G0, PDF pages 7 and 13).

**Reproduce** — Project the college-name mesh through the 58° camera at the grounded reset pose, Z 8, pitch 0.08. **Expected** — Red name visible over the open lattice and avenue. **Observed** — All title vertices project to normalized Y 1.139–1.265, above the top edge at 1. Visit G0 uses Z 4.2 and pitch 0.02, cropping it further. This contradicts the reported framing fix.

**Repair and retest** — Share the entrance pose across entry, reset and Visit. At Z 8, pitch 0.24 gave Y 0.769–0.875 in projection. At 390×844 the same pose still spans X −2.49 to +2.50 against a visible range of −1 to +1. Use the pitch as a desktop starting point. For portrait, test a wide entrance preview before switching to the grounded walking view. Keep the camera on the plinth. Compare both captures against page 13.

### 5 · Medium — Hostel visits face along the street

**File** — `app/src/anchors.ts` (R1, R2, HG).

**Reproduce** — Resolve or visit each hostel wing. **Expected** — Face the corresponding gate from the street. **Observed** — Both approaches land 4.2 m east of their opening with yaw 0, looking north. The openings lie due west. **Repair and retest** — Derive yaw from each transformed opening (baseline +π/2). Verify each sign is ahead and forward movement enters the correct divided court.

### 6 · Medium — Avenue planting allows passage through solid geometry

**Files** — `app/src/collision.ts` (TREES, beside A).

**Reproduce** — At X 33.2, Z −25, strafe 10 m west. **Expected** — Stop or slide at the tree while leaving the pedestrian crossing usable. **Observed** — An eye-level ray at Y 1.6 hits the Avenue mesh at X 26.846. Movement reaches X 23.2 without a collision.

**Repair and retest** — Add small local footprints around solid trunks and raised beds. Keep canopies, walks and gaps clear. Repeat the strafe, then walk the A and B approaches from the avenue.

### 7 · Medium — Exact-name fallback fails after GLTFLoader import

**Files** — `app/src/campus.ts`, `app/tests/campus.test.ts` (R8).

**Reproduce** — Parse the shipped GLB, remove only the loaded R8 object's Map ID in memory and rerun `indexCampusRoots`. **Expected** — Recover R8 by exact source name. **Observed** — Indexing throws because `child.name` contains underscores in place of spaces. The mock test supplies the unmodified name. The intact R05 model loads because every ID is present.

**Repair and retest** — When the ID is absent, compare the original `child.userData.name` preserved by the installed loader with the register. Retain strict checks for duplicate and unknown IDs. Repeat the real import with and without the extra and verify all 26 matches, then verify an unknown name fails.

## Confirmed in code and layout calculations

These findings have reproducible code paths. The interaction retests below still require a browser.

| Severity and location | Reproduction, expected and observed | Narrow repair and retest |
| --- | --- | --- |
| High · `app/src/walk.ts`, `ui.ts` | Enter, Tab to Places and press Space. A focused button should activate. The window handler cancels Space on buttons while walking. Selection also replaces focused nodes and assigns listitem roles to buttons. | Preserve native button behavior, wrap buttons in list items and move focus to the details action, returning it on close. Keep background controls inert during entry. Complete entry → Places → Visit → Overview → Reset with Tab, Space and Enter. |
| Medium · `app/src/ui.ts`, `style.css` | At 390×844 with touch, select A and Visit. The stick should be immediately usable. The full-width bottom card remains open at layer 24 over the bottom-left stick at 18. Closing Places addresses only the drawer. | Collapse details after Visit/reset or reserve a clear stick area. Verify immediate movement plus simultaneous drag look after A and E visits. |
| Medium · `app/src/overview.ts`, `ui.ts`, `style.css` | Project C and L1/L2 at 390×844. Each marker should be independently tappable. Centres differ by only 20.4 px horizontally and 2.2 px vertically, less than the padded button footprints. | Offset close labels with leader lines or provide an expandable cluster. Preserve true anchor positions and Places access. Verify every central target in portrait and landscape. |
| Medium · `app/scripts/stage.mjs` | Trace a valid override containing a private change-note path. Expected runtime data omits evidence paths. Staging copies the entire groups object including `source`. Current groups are empty, so no path is exposed today. | Validate first and export only runtime fields per ID. Test a fixture with a source path and confirm both staged and built JSON omit it while the edit still applies. |

## Three visual priorities after navigation repairs

1. **G0** — Match the private photo’s pale lattice, red lettering, grey pier roughness and shadow pattern. Compare the same entrance angle with page 7. Keep the photo outside the bundle.
2. **A and the avenue** — Refine the sheet-roof seams, courtyard opening, frontage and pale walk to the crossing using page 13 and approved photos. Keep the one road and avoid speculative doors.
3. **Lawn and portico** — Add inexpensive contact shade under trees and P, vary foliage and distinguish the stone loop from grass. Preserve the matching N/S façades and open bridge passages. Measure the same route before considering draw-call batching.

## Repair prompt for Antigravity

```text
Read AGENTS.md, docs/BRIEF.md, docs/PLAN.md, docs/EDITS.md, docs/RESULTS.md and docs/REVIEW.md. Check accepted updates and overrides. Repair the existing R05 walkthrough under app/ on the team branch. Preserve team edits and canonical files. Record actual evidence and remaining gaps in docs/RESULTS.md. Do not publish or change approved data.

First prevent unsupported movement and unsafe arrivals after edits. Synchronize collider labels, guard reset and current poses, and add real-GLB regression checks for the recessed edge and both reversible R8 cases in the review. Fix G0 rear support and avenue trunk collisions. Verify entrance framing across entry, Visit and reset at desktop and portrait sizes. Aim R1/R2 at their own gates. Test exact source-name fallback with GLTFLoader. Restore keyboard focus and Space activation, clear the touch stick after visits, separate crowded portrait markers and exclude evidence paths from staged overrides.

Run typecheck, tests, default and subpath builds, preview and blocked-GLB retry. Walk the brief route from G0 along the single road with A left, past B to K/T and the lawn. Check both open passages below storeys 3 and 4, all four sides of E including the west lane, both hostel gates, road-free courts and HS. Verify A/E facilities, map heading and reset. Compare desktop and narrow captures against R05, including the red gate title. Record device, preset, sustained fps and dips. Mark unavailable checks pending. Keep the three visual refinements separate until route and interaction checks pass.
```
