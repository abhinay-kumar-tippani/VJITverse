import * as THREE from 'three';
import { localToWorldXZ, type CampusState } from './campus';

type XZ = [number, number];

// Short illustrative ground-floor approaches. Local +X is a visitor's right,
// -Z is inward. R8 faces the avenue. R4 uses the clear bay between two piers.
export const entrances = {
  R8: { x: 18.5, z: 0, yaw: Math.PI / 2, half: 1.84, floor: 0.56, label: 'Library' },
  R4: { x: 25.14, z: 16.63, yaw: 0, half: 1.46, floor: 0.535, label: 'Auditorium' },
};
export const turnDepth = 4.5;
export const sideHalf = 1.45;
export const doorX = 4.7;
export const innerEnd = turnDepth + sideHalf;

export function entranceOutline(id: string, outline: XZ[]): XZ[] {
  if (id !== 'R8' && id !== 'R4') return outline;
  const { x, z, half: w } = entrances[id];
  // Insert a recess into the existing edge. A standalone courtyard void
  // would leave a solid collision segment across the front of the door.
  const lip = (u: number) => (id === 'R8' ? 0 : (u * 1.7) / 89 + (15.3 + ((x + 44.5) * 1.7) / 89 - z));
  const path: XZ[] = [
    [w, lip(w)],
    [w, -turnDepth + sideHalf],
    [doorX, -turnDepth + sideHalf],
    [doorX, -innerEnd],
    [-w, -innerEnd],
    [-w, lip(-w)],
  ];
  const notch: XZ[] = path.map(([u, v]) => (id === 'R8' ? [x + v, z - u] : [x + u, z + v]));
  const index = id === 'R8' ? 2 : outline.length - 1;
  return [...outline.slice(0, index), ...notch, ...outline.slice(index)];
}

// The northbound approach runs west of both tree beds. Span the two roads
// without posts on either carriageway. Re-evaluate the ends after overrides.
export function coverPlan(campus: CampusState) {
  const sports = campus.rootById.get('R6'),
    e = campus.rootById.get('R4');
  if (!sports || !e) return;
  const [x, start] = localToWorldXZ(sports, -1.9, -12.11);
  const [, end] = localToWorldXZ(e, 20.6, 17.53);
  if (start <= end) return;
  // Bend across the lane toward the gap between the two plaza planters.
  // Interpolate the lateral offset, preserving both endpoint ties.
  const centre = (z: number) => x + 2.1 * Math.max(0, Math.min(1, (start - z - 7.2) / 8.26, (z - end) / 5.8));
  const stations = [start - 1.8, start - 7.2, end + 9.4, end + 5.8]
    .filter((z) => z > end && z < start && Math.abs(z + 330.7) > 1.5 && Math.abs(z + 340.2) > 2.5)
    .sort((a, b) => b - a);
  const path: XZ[] = [start, ...stations, end].map((z) => [centre(z), z]);
  const posts: XZ[] = stations.flatMap(
    (z) =>
      [
        [centre(z) - 1.28, z],
        [centre(z) + 1.28, z],
      ] as XZ[]
  );
  return { x, start, end, posts, path, centre };
}

// Subtract a box in root coordinates from the flat-shaded R05 architectural
// triangles. Split crossing faces instead of deleting entire road or wall
// triangles. The imported geometries are never mutated.
export function trimBox(root: THREE.Object3D, names: RegExp, box: THREE.Box3) {
  root.updateWorldMatrix(true, true);
  const inv = root.matrixWorld.clone().invert();
  const restore: (() => void)[] = [];
  root.traverse((m) => {
    if (!(m instanceof THREE.Mesh) || !names.test(m.name)) return;
    const old: THREE.BufferGeometry = m.geometry;
    const transform = inv.clone().multiply(m.matrixWorld);
    const back = transform.clone().invert();
    const pos = old.getAttribute('position');
    if (!old.boundingBox) old.computeBoundingBox();
    if (!box.intersectsBox(old.boundingBox!.clone().applyMatrix4(transform))) return;
    const output: number[] = [];
    const emit = (points: THREE.Vector3[]) => {
      for (let i = 2; i < points.length; i++) {
        for (const p of [points[0], points[i - 1], points[i]]) output.push(p.x, p.y, p.z);
      }
    };
    const read = (i: number) =>
      new THREE.Vector3().fromBufferAttribute(pos, old.index?.getX(i) ?? i).applyMatrix4(transform);
    const triangle = new THREE.Box3();
    for (let i = 0; i < (old.index?.count ?? pos.count); i += 3) {
      let polygon = [read(i), read(i + 1), read(i + 2)];
      if (!box.intersectsBox(triangle.setFromPoints(polygon))) {
        emit(polygon);
        continue;
      }
      // Output the outside portion once per plane. Discard what survives all six.
      for (const axis of ['x', 'y', 'z'] as const) {
        for (const side of [1, -1]) {
          if (!polygon.length) break;
          const at = (side === 1 ? box.min : box.max)[axis];
          const inside: THREE.Vector3[] = [],
            outside: THREE.Vector3[] = [];
          let a = polygon[polygon.length - 1];
          for (const b of polygon) {
            const da = (a[axis] - at) * side,
              db = (b[axis] - at) * side;
            if (da >= 0 !== db >= 0) {
              const p = a.clone().lerp(b, da / (da - db));
              inside.push(p);
              outside.push(p);
            }
            (db >= 0 ? inside : outside).push(b);
            a = b;
          }
          emit(outside);
          polygon = inside;
        }
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(output, 3));
    geometry.applyMatrix4(back);
    geometry.computeVertexNormals();
    m.geometry = geometry;
    restore.push(() => {
      m.geometry = old;
      geometry.dispose();
    });
  });
  return () => restore.forEach((fn) => fn());
}

// The visitor must be inside the side leg, close to the panel and looking
// down the leg. This prevents activation across the outer wall or turn.
export function doorInReach(campus: CampusState, pose: { x: number; z: number; yaw: number; pitch: number }) {
  if (Math.abs(pose.pitch) > 0.78) return;
  for (const id of ['R8', 'R4'] as const) {
    const root = campus.rootById.get(id);
    if (!root) continue;
    const e = entrances[id];
    const local = root.worldToLocal(new THREE.Vector3(pose.x, 0, pose.z));
    const u = id === 'R8' ? e.z - local.z : local.x - e.x;
    const v = id === 'R8' ? local.x - e.x : local.z - e.z;
    if (u <= e.half || u >= doorX || Math.abs(v + turnDepth) > sideHalf - 0.22) continue;
    const [x, z] = localToWorldXZ(
      root,
      e.x + (id === 'R8' ? -turnDepth : doorX),
      e.z - (id === 'R8' ? doorX : turnDepth)
    );
    const dx = x - pose.x,
      dz = z - pose.z,
      distance = Math.hypot(dx, dz);
    if (distance <= 2.45 && -Math.sin(pose.yaw) * dx - Math.cos(pose.yaw) * dz > 0.62 * distance)
      return id === 'R8' ? 'library' : 'auditorium';
  }
}
