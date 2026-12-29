import * as T from 'three';
import { partitionAvenueMeshes } from '../../pilot';
import { R05_TRUNK_FOOTPRINTS } from '../../trunks';
import { appendTaperedTube, buildSprigClusterGeometry, nearTrunks } from '../arrival-v1/planting';
import { buildNaturalFoliageMaterial } from '../arrival-study-07/trees';
import { random } from '../arrival-v1/surfaces';

const nearSet = new Set(nearTrunks.map((t) => `${t.lx},${t.lz}`));

/** Exact R05 palm coordinates so iconic palm silhouettes stay untouched. */
export function isPalmTrunk(lx: number, lz: number, r: number): boolean {
  if (lz === -24.5) return true; // Gate palms
  if (Math.abs(r - 0.18) < 0.0001 && lx > -18 && lx < 16 && lz < -193 && lz > -236) return true; // Central lawn palms
  return false;
}

/** All campus broadleaf trunks outside arrival-v1's bespoke 23 Gate-to-A trees. */
export const campusBroadleafTrunks = R05_TRUNK_FOOTPRINTS.TREES.filter(
  ([lx, lz, r]) => !nearSet.has(`${lx},${lz}`) && !isPalmTrunk(lx, lz, r),
).map(([lx, lz, r]) => ({ lx, lz, r }));

/** Build 1 lightweight organic curved tree archetype (normalized around r = 0.18, height ~1.0 unit scale). */
function buildTreeArchetype(seed: number, spreadMul: number, tallMul: number, leanMag: number) {
  const rand = random(seed);
  const wPos: number[] = [];
  const wNorm: number[] = [];
  const wUv: number[] = [];
  const wCol: number[] = [];
  const wWash: number[] = [];
  const wIdx: number[] = [];

  const rBase = 0.18;
  const H = (7.2 + rand() * 1.4) * tallMul;
  const radius = (3.4 + rand() * 0.9) * spreadMul;
  const lx = leanMag * (rand() - 0.5);
  const lz = leanMag * (rand() - 0.5);

  const p0 = new T.Vector3(0, 0, 0);
  const p1 = new T.Vector3(lx * 0.15, 1.32, lz * 0.15);
  const p2 = new T.Vector3(lx * 0.55, H * 0.39, lz * 0.55);
  const p3 = new T.Vector3(lx, H * 0.67, lz);
  const p4 = new T.Vector3(lx * 1.08, H * 0.88, lz * 1.05);
  // Continuous tapered trunk all the way into crown leader (no flat cut-off stub at fork!).
  appendTaperedTube(wPos, wNorm, wUv, wCol, wWash, wIdx, [p0, p1, p2, p3, p4], rBase * 1.05, rBase * 0.12, 6, 8, 1.24, true, rand() * 6, 0.95);

  const clusters: { matrix: T.Matrix4; tint: T.Color }[] = [];
  const dummy = new T.Object3D();
  const addCluster = (pos: T.Vector3, w: number, h: number, light: number) => {
    dummy.position.copy(pos);
    dummy.rotation.set((rand() - 0.5) * 0.85, rand() * Math.PI * 2, (rand() - 0.5) * 0.85);
    dummy.scale.set(w, h, w);
    dummy.updateMatrix();
    clusters.push({
      matrix: dummy.matrix.clone(),
      tint: new T.Color().setScalar(light),
    });
  };

  const boughs = 7;
  const phase = rand() * Math.PI * 2;
  for (let i = 0; i < boughs; i++) {
    const theta = i * 2.39996 + phase;
    const dx = Math.cos(theta);
    const dz = Math.sin(theta);
    const dist = radius * (0.68 + rand() * 0.38);
    const start = p1.clone().lerp(p3, 0.4 + (i / boughs) * 0.5);
    const mid = new T.Vector3(start.x + dx * dist * 0.48, start.y + H * 0.18, start.z + dz * dist * 0.48);
    const tip = new T.Vector3(start.x + dx * dist, H * (0.68 + (i / boughs) * 0.19), start.z + dz * dist);
    appendTaperedTube(wPos, wNorm, wUv, wCol, wWash, wIdx, [start, mid, tip], rBase * 0.38, rBase * 0.1, 4, 3, 0, false, 0, 0.9);
    const sunBias = 0.78 + (tip.y / H - 0.42) * 0.52;
    addCluster(tip, 3.7 + rand() * 1.1, 2.95 + rand() * 0.8, sunBias * 1.02);
    addCluster(mid.clone().lerp(tip, 0.58).add(new T.Vector3(0, 0.35, 0)), 3.65 + rand() * 0.65, 2.6 + rand() * 0.6, sunBias * 0.9);
  }
  addCluster(p4.clone().add(new T.Vector3(0, 0.7, 0)), 3.2, 2.45, 1.12);
  addCluster(p3.clone().add(new T.Vector3(0.8, 0.95, -0.6)), 2.65, 2.15, 0.98);
  addCluster(p3.clone().add(new T.Vector3(-0.7, 0.8, 0.7)), 2.55, 2.1, 0.94);

  const barkGeo = new T.BufferGeometry();
  barkGeo.setAttribute('position', new T.Float32BufferAttribute(wPos, 3));
  barkGeo.setAttribute('normal', new T.Float32BufferAttribute(wNorm, 3));
  barkGeo.setAttribute('uv', new T.Float32BufferAttribute(wUv, 2));
  barkGeo.setAttribute('color', new T.Float32BufferAttribute(wCol, 3));
  barkGeo.setAttribute('aWash', new T.Float32BufferAttribute(wWash, 1));
  barkGeo.setIndex(wIdx);
  barkGeo.computeBoundingSphere();

  return { barkGeo, clusters };
}

/** Merge instanced sprig cluster templates into 1 leaf crown BufferGeometry per archetype (1 draw call!). */
function mergeClusters(
  clusterGeo: T.BufferGeometry,
  items: { matrix: T.Matrix4; tint: T.Color }[],
): T.BufferGeometry {
  const srcPos = clusterGeo.getAttribute('position');
  const srcNorm = clusterGeo.getAttribute('normal');
  const srcUv = clusterGeo.getAttribute('uv');
  const srcIdx = clusterGeo.index!;
  const vCount = srcPos.count;

  const pos = new Float32Array(items.length * vCount * 3);
  const norm = new Float32Array(items.length * vCount * 3);
  const uv = new Float32Array(items.length * vCount * 2);
  const col = new Float32Array(items.length * vCount * 3);
  const idx = new Uint32Array(items.length * srcIdx.count);

  const v = new T.Vector3();
  const n = new T.Vector3();
  const nMat = new T.Matrix3();

  items.forEach(({ matrix, tint }, k) => {
    nMat.getNormalMatrix(matrix);
    const vOff = k * vCount;
    for (let i = 0; i < vCount; i++) {
      v.fromBufferAttribute(srcPos, i).applyMatrix4(matrix);
      n.fromBufferAttribute(srcNorm, i).applyMatrix3(nMat).normalize();
      pos[(vOff + i) * 3] = v.x;
      pos[(vOff + i) * 3 + 1] = v.y;
      pos[(vOff + i) * 3 + 2] = v.z;
      norm[(vOff + i) * 3] = n.x;
      norm[(vOff + i) * 3 + 1] = n.y;
      norm[(vOff + i) * 3 + 2] = n.z;
      uv[(vOff + i) * 2] = srcUv.getX(i);
      uv[(vOff + i) * 2 + 1] = srcUv.getY(i);
      col[(vOff + i) * 3] = tint.r;
      col[(vOff + i) * 3 + 1] = tint.g;
      col[(vOff + i) * 3 + 2] = tint.b;
    }
    const iOff = k * srcIdx.count;
    for (let i = 0; i < srcIdx.count; i++) idx[iOff + i] = srcIdx.getX(i) + vOff;
  });

  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(pos, 3));
  g.setAttribute('normal', new T.BufferAttribute(norm, 3));
  g.setAttribute('uv', new T.BufferAttribute(uv, 2));
  g.setAttribute('color', new T.BufferAttribute(col, 3));
  g.setIndex(new T.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  return g;
}

/**
 * Campus-wide instanced curved broadleaf trees (3 archetypes × 2 draw calls = 6 draw calls total
 * for ~188 registered R05 trees!) + organic shrubs replacing faceted lawn/plaza spheres.
 */
export function buildCampusFoliage(treesRoot: T.Object3D, barkSource: T.MeshStandardMaterial) {
  const rand = random(733);
  const group = new T.Group();
  group.name = 'Campus / instanced broadleaf canopy';

  const barkMat = barkSource.clone();
  barkMat.vertexColors = true;
  barkMat.name = 'Campus / weathered bark';
  barkMat.customProgramCacheKey = () => 'vj-arrival-bark-wash-v2';
  barkMat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'attribute float aWash;\nvarying float vVjWash;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvVjWash = aWash;');
    shader.fragmentShader =
      'varying float vVjWash;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        [
          '#include <map_fragment>',
          'float bLum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));',
          'vec3 limeCol = vec3(0.76, 0.74, 0.67) * (0.72 + clamp(bLum * 2.4, 0.0, 0.42));',
          'diffuseColor.rgb = mix(diffuseColor.rgb, limeCol, clamp(vVjWash, 0.0, 1.0));',
        ].join('\n'),
      );
  };

  const leafMat = buildNaturalFoliageMaterial();
  leafMat.vertexColors = true;
  const clusterGeo = buildSprigClusterGeometry();

  const archDefs = [
    buildTreeArchetype(101, 1.08, 1.0, 0.55),
    buildTreeArchetype(202, 0.96, 1.12, 0.4),
    buildTreeArchetype(303, 1.22, 0.92, 0.75),
  ];
  const crownGeos = archDefs.map((a) => mergeClusters(clusterGeo, a.clusters));
  const barkGeos = archDefs.map((a) => a.barkGeo);

  const buckets: { lx: number; lz: number; r: number }[][] = [[], [], []];
  campusBroadleafTrunks.forEach((t, idx) => buckets[idx % 3].push(t));

  // Tree silhouettes outside the plinth only, for parallax against the far hills.
  // Keep the open mouth of the campus road unobstructed in a reverse view.
  for (let i = 0; i < 68; i++) {
    const x = 55 + rand() * 17, z = 14 - 429 * rand();
    buckets[i % 3].push({ lx: x, lz: z, r: 0.14 + rand() * 0.16 });
  }
  for (let i = 0; i < 30; i++) {
    const x = -185 + 255 * rand();
    buckets[i % 3].push({ lx: x, lz: 24 + rand() * 19 + (Math.abs(x - 33) < 12 ? 21 : 0), r: 0.15 + rand() * 0.14 });
  }
  const palette = [0xe4dfbe, 0xc5d49d, 0xffebb4, 0xc1d3ad, 0xd5db9e];
  const dummy = new T.Object3D();
  const instMeshes: T.InstancedMesh[] = [];

  for (let a = 0; a < 3; a++) {
    const list = buckets[a];
    if (!list.length) continue;
    // Cull small geographic batches instead of submitting every tree on campus.
    const regions = new Map<number, typeof list>();
    for (const item of list) {
      const key = Math.floor((item.lz - 20) / 100) * 10 + (item.lx > 49 ? 2 : item.lx < -49 ? 1 : 0);
      if (!regions.has(key)) regions.set(key, []);
      regions.get(key)!.push(item);
    }
    for (const list of regions.values()) {
      const barkInst = new T.InstancedMesh(barkGeos[a], barkMat, list.length);
      const leafInst = new T.InstancedMesh(crownGeos[a], leafMat, list.length);
      barkInst.name = `Campus / bark ${a}`;
      leafInst.name = `Campus / canopy ${a}`;
      list.forEach(({ lx, lz, r }, i) => {
        const sRad = Math.max(0.68, Math.min(1.55, r / 0.18));
        const sH = 0.85 + (sRad - 0.8) * 0.4 + rand() * 0.16;
        // Shorter trees near hostels/courtyard match R05 proportions.
        const courtyardScale = lz < -325 && lx > -96 && lx < -60 ? 0.64 : lz < -296 && lx < -45 ? 0.72 : 1.0;
        dummy.position.set(lx, 0, lz);
        dummy.rotation.set(0, rand() * Math.PI * 2, 0);
        dummy.scale.set(sRad * courtyardScale, sH * courtyardScale, sRad * courtyardScale);
        dummy.updateMatrix();
        barkInst.setMatrixAt(i, dummy.matrix);
        leafInst.setMatrixAt(i, dummy.matrix);
        leafInst.setColorAt(i, new T.Color(palette[Math.floor(rand() * palette.length)]));
      });
      barkInst.castShadow = barkInst.receiveShadow = true;
      leafInst.castShadow = leafInst.receiveShadow = true;
      barkInst.computeBoundingSphere();
      leafInst.computeBoundingSphere();
      group.add(barkInst, leafInst);
      instMeshes.push(barkInst, leafInst);
    }
  }

  // Soft organic shrub clusters replacing giant low-poly green spheres on Central Lawn (G)
  // and box hedge strips around E Plaza & Hostel courts.
  const shrubLeafMat = leafMat.clone();
  shrubLeafMat.vertexColors = false;
  const shrubSpots: [number, number, number, number][] = [
    // Central Lawn (G) natural beds matching 07-g-lawn.png clusters (replaces giant low-poly spheres!)
    [-4.2, 0.75, -207.8, 1.55],
    [1.8, 0.68, -208.5, 1.4],
    [6.5, 0.78, -214.0, 1.55],
    [2.2, 0.82, -215.2, 1.6],
    [-1.2, 0.72, -220.4, 1.45],
    [9.4, 0.68, -219.2, 1.45],
    [-11.8, 0.78, -211.2, 1.4],
    [-11.8, 0.78, -217.5, 1.4],
    [-13.5, 0.85, -203.2, 1.35],
    [-13.5, 0.85, -225.8, 1.35],
    // E Block front planter bed (R4)
    [12.4, 0.72, -327.0, 1.25],
    [15.8, 0.72, -327.0, 1.15],
    [22.4, 0.72, -327.0, 1.2],
    [25.6, 0.72, -327.0, 1.15],
    // Hostel divider edge shrubs (along HS sides, keeping gates 100% open)
    [-90.0, 0.55, -338.5, 0.95],
    [-82.0, 0.55, -338.5, 0.95],
    [-74.0, 0.55, -338.5, 0.95],
    // Hostel gate frontage (HG/R5 side)
    [-51.8, 0.65, -320.0, 1.15],
    [-51.8, 0.65, -325.0, 1.15],
  ];
  const shrubInst = new T.InstancedMesh(clusterGeo, shrubLeafMat, shrubSpots.length * 3);
  shrubInst.name = 'Campus / organic shrubs';
  shrubSpots.forEach(([x, y, z, s], idx) => {
    for (let k = 0; k < 3; k++) {
      dummy.position.set(x + (rand() - 0.5) * 0.9, y + (rand() - 0.3) * 0.35, z + (rand() - 0.5) * 0.9);
      dummy.rotation.set((rand() - 0.5) * 0.5, rand() * Math.PI * 2, (rand() - 0.5) * 0.5);
      const sc = s * (0.85 + rand() * 0.35);
      dummy.scale.set(sc, sc * 0.78, sc);
      dummy.updateMatrix();
      shrubInst.setMatrixAt(idx * 3 + k, dummy.matrix);
      shrubInst.setColorAt(idx * 3 + k, new T.Color(palette[Math.floor(rand() * palette.length)]).multiplyScalar(0.86 + rand() * 0.22));
    }
  });
  shrubInst.castShadow = shrubInst.receiveShadow = true;
  shrubInst.computeBoundingSphere();
  group.add(shrubInst);
  instMeshes.push(shrubInst);

  // Partition/hide ALL faceted R05 broadleaf trees (both arrival's 23 and campus's ~188) in ONE clean pass
  // (leaving Gate_palms and central lawn palms 100% intact!).
  const allBroadleaf = [...nearTrunks, ...campusBroadleafTrunks];
  treesRoot.updateWorldMatrix(true, true);
  const inv = treesRoot.matrixWorld.clone().invert();
  const swaps = new Map<T.Mesh, T.BufferGeometry>();

  for (const child of treesRoot.children) {
    if (!/^TREES____(Avenue|Gate_grove|Lawn_and_palms|Hostel_and_plaza)/.test(child.name)) continue;
    const isAvenue = child.name.includes('Avenue');
    const isGateGrove = child.name.includes('Gate_grove');
    const isHostel = child.name.includes('Hostel_and_plaza');
    const cands = allBroadleaf.filter((t) => {
      if (isAvenue) return t.lx > 24.5 && t.lz <= -10;
      if (isGateGrove) return t.lx <= 24.5 && !(t.lx > -23 && t.lx < 23 && t.lz < -193 && t.lz > -236);
      if (isHostel) return t.lz < -298 && t.lx < 32;
      return t.lz > -236 && t.lz <= -194 && t.lx > -23 && t.lx < 47 || t.lz > -6;
    });
    if (!cands.length) continue;
    const partition = partitionAvenueMeshes(child, inv, cands, cands);
    for (const [m, keep] of partition.perMeshKeepIndices) {
      if (!keep || m.name.endsWith('_pilot_kept')) continue;
      if (!Array.isArray(m.material) && /^(Bark|Ivory|Wood|Rain|Neem|Oak|Forest|Leaf|Shade leaf|Olive|Hedge|Fir|Lime)$/.test(m.material.name)) {
        const replacement = m.geometry.clone();
        replacement.setIndex(keep);
        swaps.set(m, replacement);
      }
    }
  }

  // Also hide low faceted shrub spheres inside central lawn (y < 2.3 m in Lawn_and_palms_11 Lime)
  // AND G0 pier/booth/west-wall faceted shrubs (matching arrival-v1's clip).
  const shrubSwaps = new Map<T.Mesh, T.BufferGeometry>();
  treesRoot.traverse((m) => {
    if (!(m instanceof T.Mesh) || Array.isArray(m.material)) return;
    const isLawn = m.name.startsWith('TREES____Lawn_and_palms');
    const isGateGrove = m.name.startsWith('TREES____Gate_grove');
    const isAvenue = m.name.startsWith('TREES____Avenue_');
    if (!isLawn && !isGateGrove && !isAvenue) return;
    if (!/^(Rain|Neem|Oak|Forest|Leaf|Olive|Hedge|Lime)$/.test(m.material.name)) return;
    const base = swaps.get(m) ?? m.geometry;
    const p = base.getAttribute('position');
    const idx = base.index;
    if (!idx) return;
    const toLocal = inv.clone().multiply(m.matrixWorld);
    const pt = new T.Vector3();
    const keep: number[] = [];
    for (let i = 0; i < idx.count; i += 3) {
      const a = idx.getX(i);
      const b = idx.getX(i + 1);
      const c = idx.getX(i + 2);
      pt.fromBufferAttribute(p, a).applyMatrix4(toLocal);
      const { x, y, z } = pt;
      if (isAvenue && y < 1.85 && z > -103 && ((x > 38 && x < 41 && z < -16) || (x > 25 && x < 29 && z < -32))) continue;
      if (isLawn && y < 2.6 && ((z > 0.2 && x > 36 && x < 44) || (z > -4.6 && z < 2.5 && x > 6 && x < 27))) continue;
      // Clip ALL giant low-poly faceted shrub spheres on Central Lawn (G), keeping palm crowns (y >= 4.0) intact!
      if (isLawn && y < 3.2 && x > -22 && x < 26 && z > -233 && z < -194) continue;
      if (isGateGrove && y < 2.6 && z > -4.6 && x > 6 && x < 27.5) continue;
      keep.push(a, b, c);
    }
    if (keep.length < idx.count) {
      const copy = base.clone();
      copy.setIndex(keep);
      shrubSwaps.set(m, copy);
    }
  });

  return {
    group,
    swaps,
    shrubSwaps,
    treeCount: campusBroadleafTrunks.length,
    dispose() {
      swaps.forEach((g) => g.dispose());
      shrubSwaps.forEach((g) => g.dispose());
      instMeshes.forEach((m) => m.dispose());
      barkGeos.forEach((g) => g.dispose());
      crownGeos.forEach((g) => g.dispose());
      clusterGeo.dispose();
      barkMat.dispose();
      leafMat.map?.dispose();
      leafMat.dispose();
      shrubLeafMat.dispose();
    },
  };
}
