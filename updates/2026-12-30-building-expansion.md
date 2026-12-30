# Space for classes and labs · 30 December 2026

The walkthrough uses a provisional 1.25 multiplier for width and depth, giving each building 56.25% more floor area at its existing height. Abhinay supplied the section counts and requested larger buildings. The multiplier and lab allowance are modelling choices pending photos and dimensions. No classroom locations or new indoor routes have been assigned.

## Teaching space

| Programme | Sections per year | Years | Sections in all years |
| --- | ---: | ---: | ---: |
| CSE | 4 | 4 | 16 |
| CSE (AI & ML) | 3 | 4 | 12 |
| CSE (DS) | 2 | 4 | 8 |
| IT | 3 | 4 | 12 |
| ECE | 4 | 4 | 16 |
| EEE | 1 | 4 | 4 |
| Civil | 1 | 4 | 4 |
| Mechanical | 1 | 4 | 4 |
| MBA | 2 | 2 | 4 |
| **Total** | | | **80** |

The working estimate allows one classroom per section and one shared lab for every two sections, or 80 classrooms and 40 labs. Actual labs may need different sizes, equipment or dedicated floors.

The test in `app/tests/teaching-space.test.ts` checks the seven academic footprints against a simple grid. It excludes all ground floors, incomplete squares, courtyard openings and squares intersecting outline edges. Each 12 × 12 m square allows an illustrative 8 × 11 m room, a 3 m circulation strip and space for walls. The 22 upper floors contain 217 complete squares under these assumptions. Setting 40% aside for stairs, larger labs, offices and other uses leaves 130 whole spaces against a target of 120. This is a preliminary area check. Actual usable rooms, corridor connections, structure and access depend on the floor plans.

## Draft model dimensions

| Building | Map ID | Width × depth in model metres | Floors including ground |
| --- | --- | ---: | ---: |
| A | R8 | 46.25 × 73.75 | 3 |
| B | R7 | 48.75 × 13.75 | 5 |
| Central | C | 43.75 × 48.75 | 4 |
| North | N | 55 × 36.25 | 4 |
| South | S | 53.75 × 31.25 | 4 |
| D | R5 | 57.5 × 53.75 | 3 |
| E | R4 | 111.25 × 42.5 | 6 |
| Boys’ hostel | R1 | 102.5 × 25 | 4 |
| Girls’ hostel | R2 | 103.75 × 27.5 | 4 |
| Shared hostel wing | R3 | 43.75 × 46.25 | 4 |
| Canteen | K | 15 × 60 | 1 |
| Readers and Sports Complex | R6 | 25 × 28.75 | 2 |

## Updating the walkthrough

- The original R05 model and register remain unchanged. Adjust `planScaleXZ` in `campus/overrides.json` and rebuild to change the preliminary scale. An individual group's measured `widthM`, `depthM` or `originXYZm` takes precedence over the corresponding draft value. Run staging and the layout tests after any change, especially near the bridges.
- The main gate is the fixed point. Building centres, adjoining paths, site boundaries, landscaping, hostel divider, bridges and portico move together. The sports courts and bus parking retain their own dimensions. The wider spacing increases walking distances. Visitors can still jump to an exterior through Places.
- When references arrive, confirm the block, floor, room numbers, lab use, corridors, stairs and any actual dimensions before placing rooms. Existing room previews remain available.
