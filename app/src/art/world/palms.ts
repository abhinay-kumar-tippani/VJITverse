import * as T from 'three';
import { R05_TRUNK_FOOTPRINTS } from '../../trunks';
import { random } from '../arrival-v1/surfaces';

// Build feathered blades along each original frond. Everything is in root
// space so translated or scaled groups still line up with their own trunks.
export function makePalmCrowns(
  parent: T.Object3D,
  id: 'TREES' | 'R5',
  source: (mesh: T.Mesh) => T.BufferGeometry = (mesh) => mesh.geometry,
) {
  const replacements = new Map<T.Mesh, T.BufferGeometry>();
  const group = new T.Group();
  group.name = 'Campus / palm crowns';
  const material = new T.MeshLambertMaterial({
    side: T.DoubleSide, vertexColors: true, emissive: 0x090d03,
  });
  const rand = random(773);
  const crowns = new Set<string>();
  let fronds = 0;
  parent.updateWorldMatrix(true, true);
  const inv = parent.matrixWorld.clone().invert();
  const centres = R05_TRUNK_FOOTPRINTS[id].filter(([, , r]) => r === 0.18);
  const parts = new Map<string, { pos: number[]; colors: number[]; indices: number[] }>();

  function grow(zone: string, a: T.Vector3, b: T.Vector3, tip: T.Vector3) {
    let part = parts.get(zone);
    if (!part) {
      part = { pos: [], colors: [], indices: [] };
      parts.set(zone, part);
    }
    const { pos, colors, indices } = part;
    const span = tip.clone().sub(a).setY(0);
    const side = new T.Vector3(-span.z, 0, span.x).normalize();
    const green = new T.Color().setHSL(0.2 + rand() * 0.063, 0.46 + rand() * 0.24, 0.27 + rand() * 0.115);
    const point = (p: T.Vector3, brightness: number) => {
      pos.push(p.x, p.y, p.z);
      colors.push(green.r * brightness, green.g * brightness, green.b * brightness);
      return pos.length / 3 - 1;
    };
    const curve = new T.CatmullRomCurve3([a, b, tip]);
    let prev = -1;
    const ribs = 22;
    for (let j = 0; j <= ribs; j++) {
      const t = j / ribs;
      const stem = curve.getPoint(t);
      const front = curve.getTangent(t);
      const w = 0.029 - t * 0.023;
      const k = point(stem.clone().addScaledVector(side, w), 1.22);
      point(stem.clone().addScaledVector(side, -w), 0.84);
      if (prev >= 0) indices.push(prev, prev + 1, k, k, prev + 1, k + 1);
      prev = k;
      if (!j || j === ribs) continue;
      for (const sign of [-1, 1]) {
        const length = (0.23 + 0.41 * Math.sin(t * Math.PI)) * (0.79 + rand() * 0.31);
        const edge = stem.clone().addScaledVector(side, sign * length * (0.92 - 0.39 * t));
        edge.addScaledVector(front, length * (0.32 + t * 0.27));
        edge.y -= length * (0.38 + t * 0.34 + rand() * 0.24);
        const fold = stem.clone().lerp(edge, 0.45);
        fold.y += length * 0.13;
        const lum = 0.54 + t * 0.17 + rand() * 0.39;
        const i = point(stem.clone().addScaledVector(front, -0.032), lum * 0.67);
        point(stem.clone().addScaledVector(front, 0.032), lum * 0.82);
        point(fold.clone().addScaledVector(front, -0.042), lum);
        point(fold.clone().addScaledVector(front, 0.042), lum * 1.21);
        point(edge, lum * 1.36);
        indices.push(i, i + 1, i + 2, i + 2, i + 1, i + 3, i + 2, i + 3, i + 4);
      }
    }
  }

  parent.traverse((m) => {
    if (!(m instanceof T.Mesh)) return;
    const zone = m.name.match(/____(Gate_palms|Lawn_and_palms|Courtyard_palms)_[4-7]$/)?.[1];
    if (!zone) return;
    const base = source(m);
    const p = base.getAttribute('position');
    if (!base.index || !p) return;
    const transform = inv.clone().multiply(m.matrixWorld);
    const local = (i: number) => new T.Vector3().fromBufferAttribute(p, i).applyMatrix4(transform);
    const remove = new Set<number>();
    // Each flat-shaded R05 frond has six triangles with duplicated vertices
    // along a central ridge. These buffers also hold shrubs and other trees.
    // Require a matching registered root and an intact, isolated component.
    const index = base.index.array;
    // A flat-shaded vertex must belong to one triangle within the same frond.
    const triangles = new Map<number, number>();
    for (let k = 0; k < index.length; k++) {
      const v = index[k];
      triangles.set(v, triangles.has(v) ? -1 : k - k % 3);
    }
    const intact = (start: number) => {
      for (let v = start; v < start + 18; v++) {
        const first = triangles.get(v);
        if (first === undefined || first < 0) return false;
        for (let k = first; k < first + 3; k++) {
          if (index[k] < start || index[k] >= start + 18) return false;
        }
      }
      return true;
    };
    for (let i = 0; i + 17 < p.count; i++) {
      if (!triangles.has(i) || !local(i).equals(local(i + 1))) continue;
      const a = local(i);
      if (a.y < 3 || !centres.some(([x, z]) => Math.hypot(x - a.x, z - a.z) < 0.005)) continue;
      const mid = local(i + 4);
      if (![5, 6, 7, 8, 9].every((j) => mid.equals(local(i + j)))) continue;
      if (![2, 10, 12, 14, 16].every((j) => local(i + j).equals(local(i + j + 1)))) continue;
      const tip = local(i + 16);
      if (a.distanceTo(tip) < 1) continue;
      if (!intact(i)) continue;
      for (let j = 0; j < 18; j++) remove.add(i + j);
      crowns.add(a.toArray().join(','));
      fronds++;
      grow(zone, a, mid, tip);
      i += 17;
    }
    if (remove.size) {
      const copy = base.clone();
      copy.setIndex(Array.from(index).filter((v) => !remove.has(v)));
      replacements.set(m, copy);
    }
  });
  for (const [zone, part] of parts) {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(part.pos, 3));
    geometry.setAttribute('color', new T.Float32BufferAttribute(part.colors, 3));
    geometry.setIndex(part.indices);
    geometry.computeVertexNormals();
    const mesh = new T.Mesh(geometry, material);
    mesh.name = 'Fronds / ' + zone;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.raycast = () => {};
    group.add(mesh);
  }
  return {
    group, replacements, count: crowns.size, fronds,
    dispose() {
      replacements.forEach((copy) => copy.dispose());
      group.children.forEach((m) => { if (m instanceof T.Mesh) m.geometry.dispose(); });
      material.dispose();
    },
  };
}
