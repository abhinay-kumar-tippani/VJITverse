# VJITverse | What to build

**First demonstration** — Open the campus on a laptop, walk straight through the main gate, pass A on the left, reach the canteen and explore the central lawn. Switch to an overhead view, select a block and return to a known position. This should work in a browser without Blender or an account.

**Longer goal** — Build a realistic, navigable VJIT campus for students and visitors. Develop the exterior first. Later add accurate floors, classrooms and indoor connections using approved references. Preserve a usable demonstration at the end of each stage.

## Files to trust

| File | Use |
| --- | --- |
| `assets/r05/VJITverse-Miniature.glb` | Complete browser model. Start here. |
| `source/r05/VJITverse-Miniature.blend` | Editable Blender source. Preserve it for later geometry changes. |
| `campus/r05.json` | 26 root groups, 18 road sections, draft dimensions, spatial guides and floor counts. |
| `campus/overrides.json` | Accepted changes to apply after loading the base scene. Initially empty. |
| `reference/VJITverse-Review.pdf` | Page 2 map, pages 3–8 buildings, page 9 references, page 10 measurements, page 11 roads, pages 12–13 entrances. |
| `reference/VJITverse-Overview.png` | Overall massing, relative heights and colours. |
| `reference/VJITverse-Entrances.png` | Latest gate alignment, A frontage and hostel layout. North points right in both plans. |
| `reference/Main-gate.webp` | Team-supplied reference for entrance proportions and details. Keep this photo private. |

The model is an exterior miniature. Its estimated measurements, planted areas, road widths and façades are open to correction. The display base is a presentation edge. The approved boundary and individual room layouts are still pending.

## Campus register

All counts include the ground storey. Use ordinal storeys for visitors and zero-based indices for data. Ground is index 0.

| ID | Place | Storeys | Details to preserve |
| --- | --- | ---: | --- |
| G0 | Main entrance | — | Red name, pale lattice canopy, grey pier and gatehouse. The avenue runs straight through the opening. |
| R8 | A Block | 3 | Library on ground. Sheet roof around an open courtyard. One road beside A. |
| R7 | B Block | 5 | Between A and the canteen. |
| K | Canteen | 1 | Ground only. Keep it even when older photos omit it. |
| S / C / N | South, Central, North | 4 each | N and S have matching front façades. Preserve their separate estimated footprints. P is C’s entrance portico. |
| L2 / L1 | S–C and C–N links | — | Bridge decks only on storeys 3 and 4, indices 2 and 3. Ground passage remains open. |
| R5 | D Block | 3 | Courtyard and stepped footprint. |
| R4 | E Block | 6 | Auditorium on ground. Keep the road around all four sides, including the narrow side by R2. |
| R6 | Readers and sports complex | 2 | Readers shop at the south/front and sports complex at the north/back. |
| R1 / R2 / R3 | Hostel wings | 4 each | R1 boys, R2 girls. R3 south half boys and north half girls. |
| HG / HS | Hostel wall and divider | — | Two separate gates. The sheet divider meets the middle of R3. The road stays outside. No roads in either courtyard. |
| F / G | Bus ground and central lawn | — | F is open bus parking. G faces the C portico. |
| T / Q1 / Q2 | Basketball, volleyball, kabaddi | — | T beside K, Q1 near N, Q2 near S. |
| PATH / TREES / BASE | Site components | — | Existing roads and walks, landscaping, and display base with ground. |

Exclude J, Y and R9–R13. Library and auditorium are facilities inside existing blocks. Unknown doors, rooms and connections must stay unassigned.

## First build and visual direction

- Prefer Vite, TypeScript and Three.js with a glTF loader for a lightweight client. Reuse an existing suitable stack if the team has started one. No backend is needed for this demonstration.
- Start from the GLB once. Package the GLB locally from its canonical path. Only the runtime model and approved runtime data belong in the published bundle. Resolve asset URLs for local preview and subpath deployment.
- Offer a clear **Enter campus** action, loading progress, a recoverable error state, compact controls and an uncluttered full-screen view. Start near G0 looking down the avenue. Use WASD or arrows and mouse look, a way to release the pointer, touch movement and drag-to-look, reset, overhead view and selectable destinations.
- Keep the camera on the terrain. Avoid clipping through building shells, gates, perimeter edges and the divider. Allow passage through actual openings. Pick destinations at walkable approaches. Mark unverified interiors as pending.
- Improve daylight, materials, ground contact, shade and foliage while retaining the college’s colours, signs and proportions. Use the entrance and A Block as the first high-detail area. Avoid adding scenery that changes the layout. Aim for realistic visuals in later passes using approved current photography.
- Design for an 8 GB integrated-graphics laptop. Measure performance. Target 30 fps or better on a conservative preset. Offer a lower pixel ratio and cheaper shadows where necessary. Report the test device and any untested targets.

## Geometry and loading

- Blender uses X east, Y north, Z up. The supplied GLB is already Y-up. In the browser X is east, Y is height and north is negative Z. One model unit is one metre. Do not rotate or convert it again.
- The GLB has 185 nodes, 159 meshes, 755 primitives and 348,614 triangles. Find each root by the glTF extra `Map ID`, normally available as `userData["Map ID"]`. Match the exact source name if needed. Inspect import behaviour before relying on sanitised names. Do not hardcode node array offsets.
- G0 is at approximately `[33.2, 0, 0]`. The centreline follows X 33.2 past A and B. Use a grounded camera near X 33.2 and Z 4, facing negative Z. The first cross road is beyond B near Z −104.55. The lawn and C are near Z −214.5. A left turn from the avenue heads towards negative X.
- Road data describes the existing mesh. Drawing it as a second set of roads duplicates the avenue. Use it for orientation, testing or an inset map. Road endpoints can overlap at junctions. Narrow walks connect A and B to the road.
- Approximate outlines are relative to the group pivot. Treat openings, planted areas, upper bridges and building shells separately. A single solid collision box around a gate, the entire PATH group or an open courtyard will block the tour. Use simplified collision geometry and check it in the scene.
- Read `docs/EDITS.md` before implementing position or dimension changes. Every saved change should move the geometry, labels, destinations and collision shapes together.

## Acceptance route

1. Start outside G0. Look through the gate, walk through the opening, and confirm A on the left. There is no fork or parallel vehicle lane in front of A.
2. Pass B. Take the first cross road towards the single-storey canteen and basketball court. Reach the central lawn, C portico, N and S. Confirm that ground-level passages under the upper links are open.
3. Use the overview to find the bus ground, D, Readers and E. Inspect the loop around E for continuity, including its west side. Check both hostel gates from the street. Verify the open courtyards and sheet divider.
4. Select A and E. Check their on-ground facilities and floor counts. Reset the view from the far end. Confirm that the camera never starts inside a wall.
5. Test a narrow viewport, touch or emulated touch, keyboard navigation, the loading error case and a production build. Test one reversible, temporary change in memory against R8 and restore the default. Save test evidence in `docs/RESULTS.md`.
