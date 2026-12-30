import { expect, it } from 'vitest';
import register from '../../campus/r05.json';
import overrides from '../../campus/overrides.json';
import { type CampusRegister, type GroupDefinition, validateOverrides } from '../src/campus';

// A scale check only. No rooms, routes or department locations are inferred.
// 12 m square allows an 8 x 11 m teaching space, a 3 m strip for circulation
// and some wall thickness. Skip incomplete squares and the whole ground floor.
function upperFloorSpaces(def: GroupDefinition, width: number, depth: number) {
  const side = 12;
  const rings = [def.approxOutlineLocalXZm!, ...(def.approxVoidsLocalXZm ?? [])];
  const edges = rings.flatMap(ring => ring.map(([x, z], i) => {
    const [u, v] = ring[(i + 1) % ring.length];
    const sx = width / def.draftWidthM!, sz = depth / def.draftDepthM!;
    return [x * sx, z * sz, u * sx, v * sz];
  }));

  function fits(x: number, z: number) {
    const cx = x + side / 2, cz = z + side / 2;
    let inside = false;
    for (const [x1, z1, x2, z2] of edges) {
      // Reject any edge whose bounds reach inside the square. Conservative
      // at slanted walls, also catches a courtyard entirely inside a square.
      if (Math.max(x1, x2) > x && Math.min(x1, x2) < x + side &&
          Math.max(z1, z2) > z && Math.min(z1, z2) < z + side) return false;
      // Even/odd crossings across all rings exclude the open courtyards.
      if ((z1 > cz) !== (z2 > cz) && cx < x1 + (cz - z1) * (x2 - x1) / (z2 - z1)) {
        inside = !inside;
      }
    }
    return inside;
  }

  let count = 0;
  for (let x = -width / 2; x + side <= width / 2; x += side) {
    for (let z = -depth / 2; z + side <= depth / 2; z += side) {
      if (fits(x, z)) count++;
    }
  }
  return count * (def.floorsIncludingGround! - 1);
}

it('allows for four B.Tech cohorts, two MBA cohorts and shared labs in the draft upper floors', () => {
  const btech = { CSE: 4, AIML: 3, DS: 2, IT: 3, ECE: 4, EEE: 1, Civil: 1, Mech: 1 };
  const sections = 4 * Object.values(btech).reduce((a, b) => a + b, 0) + 2 * 2;
  expect(sections).toBe(80);
  const provisionalLabs = Math.ceil(sections / 2);
  const campus = register as CampusRegister;
  const plan = validateOverrides(campus, overrides);
  const scale = plan.planScaleXZ ?? 1;
  let spaces = 0;
  for (const [id, def] of Object.entries(campus.groups)) {
    if (def.category !== 'academic') continue;
    const width = plan.groups[id]?.widthM ?? def.draftWidthM! * scale;
    const depth = plan.groups[id]?.depthM ?? def.draftDepthM! * scale;
    spaces += upperFloorSpaces(def, width, depth);
  }
  // Also reserve 40% for stairs, unusual lab sizes, offices and other uses.
  expect(Math.floor(spaces * 0.6)).toBeGreaterThanOrEqual(sections + provisionalLabs);
});
