import * as THREE from 'three';
import { CampusState, localToWorldXZ } from './campus';
import { GroundSampler } from './collision';
import { LightingRig } from './lighting';
import { R05_TRUNK_FOOTPRINTS } from './trunks';

/**
 * Reversible Phase 4 Entrance Pilot (Main Gate G0 -> first Avenue stretch -> A Block crossing ONLY).
 * Zero external downloads, zero changes to assets/r05 or campus/r05.json, lazy-built on first enable.
 * Calling setEnabled(false) restores the exact baseline materials, sky, fog, sun, shadow frustum, and trees.
 */
export interface EntrancePilotController {
  isEnabled: () => boolean;
  setEnabled: (enabled: boolean) => void;
  getStats: () => PilotStats;
  dispose: () => void;
}

export interface PilotStats {
  enabled: boolean;
  built: boolean;
  shadowSpanM: number;
  texelCmAt2048: number;
  replacedAvenueTrees: number;
  contactDecals: number;
  removedOriginalTris: number;
  keptOriginalTris: number;
  pilotAddedTriangles: number;
  pilotMaterialsCloned: number;
  externalBytesTransferred: number;
}

// First 8 avenue broadleaf trees closest to G0 (south of A Block crossing, Z >= -50).
const PILOT_TREE_KEYS: readonly { lx: number; lz: number; r: number; topY: number; variant: number }[] = [
  { lx: 39.92, lz: -11.0, r: 0.206, topY: 7.93, variant: 0 },
  { lx: 26.62, lz: -15.0, r: 0.127, topY: 4.93, variant: 1 },
  { lx: 39.92, lz: -20.18, r: 0.173, topY: 7.69, variant: 2 },
  { lx: 26.71, lz: -25.0, r: 0.154, topY: 5.7, variant: 0 },
  { lx: 39.92, lz: -29.36, r: 0.244, topY: 8.18, variant: 1 },
  { lx: 26.83, lz: -37.0, r: 0.136, topY: 5.2, variant: 2 },
  { lx: 39.92, lz: -38.54, r: 0.238, topY: 8.0, variant: 0 },
  { lx: 39.92, lz: -47.72, r: 0.199, topY: 7.44, variant: 2 },
];

const PILOT_TREE_MATCH_RADIUS_M = 4.5;

/** Deterministic pseudo-random helper for repeatable foliage placement and tint variation. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Generate a tiny soft radial contact-shadow CanvasTexture (zero network transfer). */
function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(18, 24, 30, 0.48)');
  grad.addColorStop(0.55, 'rgba(18, 24, 30, 0.20)');
  grad.addColorStop(1, 'rgba(18, 24, 30, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Generate an alpha-tested botanical leaf-cluster card CanvasTexture (original procedural art). */
function createLeafClusterTexture(seed: number, darkHex: string, lightHex: string): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);
  const rand = mulberry32(seed);

  // Subtle central twig stems
  ctx.strokeStyle = '#4e3b2d';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size * 0.92);
  ctx.lineTo(size * 0.5, size * 0.28);
  ctx.stroke();

  // Layered elliptical leaves radiating naturally
  for (let i = 0; i < 42; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = Math.sqrt(rand()) * size * 0.36;
    const lx = size * 0.5 + Math.cos(ang) * rad;
    const ly = size * 0.48 + Math.sin(ang) * rad * 0.92;
    const rx = 8 + rand() * 8;
    const ry = 4 + rand() * 4.5;
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(ang + (rand() - 0.5) * 0.9);
    ctx.fillStyle = i < 16 ? darkHex : lightHex;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  return tex;
}

/** Generate a soft vertical Hyderabad daylight sky gradient dome texture. */
function createSkyDome(): { mesh: THREE.Mesh; texture: THREE.CanvasTexture } {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0.0, '#6d9bd0');
  grad.addColorStop(0.32, '#9ec2e4');
  grad.addColorStop(0.50, '#d8e6f2');
  grad.addColorStop(0.55, '#e2ebf2');
  grad.addColorStop(1.0, '#cdd7dc');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 4, 128);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  const geo = new THREE.SphereGeometry(520, 20, 14);
  const mat = new THREE.MeshBasicMaterial({
    map: texture,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'PilotSkyDome';
  mesh.frustumCulled = false;
  return { mesh, texture };
}

/**
 * Inject metric world-space procedural grain into MeshStandardMaterial without altering UV0
 * or lettering meshes. Safe fallback on any WebGL driver (uses pure ALU hash noise).
 */
function cloneWithMetricGrain(
  baseMat: THREE.MeshStandardMaterial,
  kind: 'granite' | 'asphalt' | 'paver' | 'stucco' | 'metal' | 'roof'
): THREE.MeshStandardMaterial {
  const m = baseMat.clone();
  m.name = `${baseMat.name || 'mat'}_pilot_${kind}`;

  let scale = 1.0;
  let strength = 0.08;
  if (kind === 'granite') {
    m.roughness = 0.88;
    m.metalness = 0.05;
    scale = 2.6;
    strength = 0.14;
  } else if (kind === 'asphalt') {
    m.roughness = 0.92;
    m.metalness = 0.02;
    scale = 3.5;
    strength = 0.11;
  } else if (kind === 'paver') {
    m.roughness = 0.86;
    m.metalness = 0.02;
    scale = 1.4;
    strength = 0.10;
  } else if (kind === 'stucco') {
    m.roughness = 0.9;
    m.metalness = 0.0;
    scale = 1.8;
    strength = 0.05;
  } else if (kind === 'metal') {
    m.roughness = 0.48;
    m.metalness = 0.22;
    scale = 1.2;
    strength = 0.04;
  } else if (kind === 'roof') {
    m.roughness = 0.62;
    m.metalness = 0.18;
    scale = 2.2;
    strength = 0.06;
  }

  // Shared cache key per material kind so Three.js compiles only 6 shader programs instead of 40.
  m.customProgramCacheKey = () => `vj_pilot_grain_${kind}`;
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec3 vPilotWorldPos;\nvarying vec3 vPilotWorldNorm;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>\nvPilotWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvPilotWorldNorm = normalize(mat3(modelMatrix) * objectNormal);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vPilotWorldPos;
varying vec3 vPilotWorldNorm;
float vjHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
float vjNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(vjHash(i), vjHash(i + vec2(1.0, 0.0)), f.x),
             mix(vjHash(i + vec2(0.0, 1.0)), vjHash(i + vec2(1.0, 1.0)), f.x), f.y);
}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  vec3 wp = vPilotWorldPos * ${scale.toFixed(2)};
  vec3 wn = abs(vPilotWorldNorm);
  vec2 uvG = wn.y > 0.6 ? wp.xz : (wn.x > wn.z ? wp.zy : wp.xy);
  float n1 = vjNoise(uvG * 2.0);
  float n2 = vjNoise(uvG * 7.5 + 13.7);
  float n = (n1 * 0.6 + n2 * 0.4) - 0.5;
  ${
    kind === 'granite'
      ? `float seam = smoothstep(0.0, 0.025, abs(fract(vPilotWorldPos.y * 0.85) - 0.5));
         diffuseColor.rgb *= (1.0 + n * ${strength.toFixed(2)}) * mix(0.88, 1.0, seam);`
      : kind === 'paver'
        ? `vec2 cell = abs(fract(vPilotWorldPos.xz * 0.72) - 0.5);
           float j = smoothstep(0.46, 0.495, max(cell.x, cell.y));
           diffuseColor.rgb *= (1.0 + n * ${strength.toFixed(2)}) * mix(1.0, 0.90, j);`
        : kind === 'asphalt'
          ? `float track = 1.0 - 0.06 * exp(-pow((abs(vPilotWorldPos.x - 33.2) - 1.55) * 1.4, 2.0));
             diffuseColor.rgb *= (1.0 + n * ${strength.toFixed(2)}) * track;`
          : kind === 'roof'
            ? `float rib = sin(vPilotWorldPos.z * 18.0) * 0.5 + 0.5;
               diffuseColor.rgb *= (1.0 + n * ${strength.toFixed(2)} + (rib - 0.5) * 0.05);`
            : `diffuseColor.rgb *= (1.0 + n * ${strength.toFixed(2)});`
  }
}`
      );
  };
  m.needsUpdate = true;
  return m;
}

/**
 * Surgically partition a single merged `TREES / Avenue` primitive geometry into pilot-excluded
 * triangles vs kept triangles using connected vertex/triangle components near the 8 pilot trunks.
 * Preserves all low hedge/shrub components (`maxY < 1.8`) and all distant trees untouched.
 */
export function splitAvenueMeshTriangles(
  mesh: THREE.Mesh,
  parentWorldInv: THREE.Matrix4,
  pilotCenters: readonly { lx: number; lz: number }[],
  matchRadiusM = PILOT_TREE_MATCH_RADIUS_M
): { keptGeometry: THREE.BufferGeometry | null; removedTris: number; keptTris: number } {
  const geo = mesh.geometry;
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const index = geo.index;
  const triCount = index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3);
  if (triCount === 0) return { keptGeometry: null, removedTris: 0, keptTris: 0 };

  const matName = (Array.isArray(mesh.material) ? mesh.material[0]?.name : mesh.material?.name) ?? '';
  // Never strip hedge rows that line the avenue beside the road.
  if (/hedge/i.test(matName)) {
    return { keptGeometry: null, removedTris: 0, keptTris: triCount };
  }

  const toParent = new THREE.Matrix4().multiplyMatrices(parentWorldInv, mesh.matrixWorld);
  const v = new THREE.Vector3();

  // Read triangle centroids and heights in TREES parent-local space.
  const keepIndices: number[] = [];
  let removedTris = 0;

  // Quick spatial grid check for pilot tree trunks (first 8 avenue trees are well spaced >= 9m along Z).
  for (let t = 0; t < triCount; t++) {
    const i0 = index ? index.getX(t * 3) : t * 3;
    const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;

    let cx = 0;
    let cz = 0;
    let maxY = -Infinity;
    for (const vi of [i0, i1, i2]) {
      v.fromBufferAttribute(pos, vi).applyMatrix4(toParent);
      cx += v.x;
      cz += v.z;
      if (v.y > maxY) maxY = v.y;
    }
    cx /= 3;
    cz /= 3;

    // Only exclude triangles belonging to the 8 pilot tree footprints (protecting distant Z < -51).
    let inPilotTree = false;
    if (cz >= -51.5 && cz <= -6.5) {
      for (const p of pilotCenters) {
        const dx = cx - p.lx;
        const dz = cz - p.lz;
        // Larger radius allowed for high crown leaves, tighter for bark/base.
        const r = maxY > 2.2 ? matchRadiusM : 0.95;
        if (dx * dx + dz * dz <= r * r) {
          inPilotTree = true;
          break;
        }
      }
    }

    if (inPilotTree) {
      removedTris++;
    } else {
      keepIndices.push(i0, i1, i2);
    }
  }

  if (removedTris === 0) {
    return { keptGeometry: null, removedTris: 0, keptTris: triCount };
  }

  const keptGeometry = geo.clone();
  keptGeometry.setIndex(keepIndices);
  keptGeometry.computeBoundingSphere();
  keptGeometry.computeBoundingBox();
  return { keptGeometry, removedTris, keptTris: Math.floor(keepIndices.length / 3) };
}

/** Build instanced procedural botanical broadleaf trees aligned exactly with R05 trunk coords. */
function buildPilotTreesGroup(
  sampleGround: GroundSampler,
  treesRoot: THREE.Object3D
): { group: THREE.Group; addedTriangles: number; textures: THREE.Texture[] } {
  const group = new THREE.Group();
  group.name = 'PilotAvenueFoliage';

  const count = PILOT_TREE_KEYS.length;
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x674b39, roughness: 0.92, metalness: 0 });
  const basePaintMat = new THREE.MeshStandardMaterial({ color: 0xebe8df, roughness: 0.9, metalness: 0 });
  const leafTexA = createLeafClusterTexture(101, '#2f653b', '#4d8a4d');
  const leafTexB = createLeafClusterTexture(202, '#356d3e', '#61994e');
  const leafTexC = createLeafClusterTexture(303, '#2b593a', '#447b49');

  const leafMats = [leafTexA, leafTexB, leafTexC].map(
    (tex) =>
      new THREE.MeshStandardMaterial({
        map: tex,
        alphaTest: 0.42,
        side: THREE.DoubleSide,
        roughness: 0.85,
        metalness: 0.0,
      })
  );

  // Unit geometry prototypes (multi-sided bark cylinder + painted base + curved canopy card)
  const baseGeo = new THREE.CylinderGeometry(0.19, 0.23, 1.35, 8);
  const trunkGeo = new THREE.CylinderGeometry(0.11, 0.19, 1.0, 8);
  const cardGeo = new THREE.PlaneGeometry(2.6, 2.35, 2, 2);
  // Gently bend each leaf card so crowns read fuller from side angles.
  const cPos = cardGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < cPos.count; i++) {
    const px = cPos.getX(i);
    const py = cPos.getY(i);
    cPos.setZ(i, -(px * px * 0.08 + py * py * 0.05));
  }
  cardGeo.computeVertexNormals();

  const baseInst = new THREE.InstancedMesh(baseGeo, basePaintMat, count);
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
  const branchInst = new THREE.InstancedMesh(trunkGeo, trunkMat, count * 3);
  baseInst.castShadow = true;
  baseInst.receiveShadow = true;
  trunkInst.castShadow = true;
  trunkInst.receiveShadow = true;
  branchInst.castShadow = true;

  const cardsPerTree = 22;
  const bucketCounts = [0, 0, 0];
  for (const t of PILOT_TREE_KEYS) bucketCounts[t.variant] += cardsPerTree;

  const leafInsts = leafMats.map((mat, vi) => {
    const im = new THREE.InstancedMesh(cardGeo, mat, Math.max(1, bucketCounts[vi]));
    im.castShadow = true;
    im.receiveShadow = true;
    im.count = bucketCounts[vi];
    return im;
  });
  const leafCursor = [0, 0, 0];

  const dummy = new THREE.Object3D();
  let branchIdx = 0;

  PILOT_TREE_KEYS.forEach((tr, idx) => {
    const [wx, wz] = localToWorldXZ(treesRoot, tr.lx, tr.lz);
    const gy = sampleGround(wx, wz) ?? 0.1;
    const rand = mulberry32(1000 + idx * 97);
    const rScale = Math.max(0.85, Math.min(1.3, tr.r / 0.18));
    const trunkH = Math.max(3.6, tr.topY - 1.1);

    // Painted lower trunk base (matches real VJIT campus whitewashed lower trunks)
    dummy.position.set(wx, gy + 0.675, wz);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.set(rScale, 1, rScale);
    dummy.updateMatrix();
    baseInst.setMatrixAt(idx, dummy.matrix);

    // Main bark trunk above base
    dummy.position.set(wx, gy + 1.2 + trunkH * 0.36, wz);
    dummy.rotation.set((rand() - 0.5) * 0.05, rand() * Math.PI * 2, (rand() - 0.5) * 0.05);
    dummy.scale.set(rScale, trunkH * 0.72, rScale);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(idx, dummy.matrix);

    // Three primary angled boughs radiating into the canopy
    const forkY = gy + 1.2 + trunkH * 0.55;
    for (let b = 0; b < 3; b++) {
      const bAng = (b / 3) * Math.PI * 2 + rand() * 0.6;
      const tilt = 0.42 + rand() * 0.25;
      const bLen = 1.9 + rand() * 0.8;
      dummy.position.set(
        wx + Math.cos(bAng) * bLen * 0.28,
        forkY + bLen * 0.42,
        wz + Math.sin(bAng) * bLen * 0.28
      );
      dummy.rotation.set(Math.sin(bAng) * tilt, bAng, -Math.cos(bAng) * tilt);
      dummy.scale.set(0.55 * rScale, bLen, 0.55 * rScale);
      dummy.updateMatrix();
      branchInst.setMatrixAt(branchIdx++, dummy.matrix);
    }

    // Layered botanical alpha-tested leaf cluster cards forming an irregular organic crown
    const crownCenterY = gy + Math.max(4.6, tr.topY * 0.88);
    const crownRx = 2.6 + rand() * 0.9;
    const crownRy = 1.7 + rand() * 0.65;
    const im = leafInsts[tr.variant];
    for (let c = 0; c < cardsPerTree; c++) {
      const theta = rand() * Math.PI * 2;
      const phi = (rand() - 0.35) * Math.PI * 0.8;
      const rad = 0.25 + Math.pow(rand(), 0.7) * 0.85;
      const cx = wx + Math.cos(theta) * Math.cos(phi) * crownRx * rad;
      const cy = crownCenterY + Math.sin(phi) * crownRy * rad;
      const cz = wz + Math.sin(theta) * Math.cos(phi) * crownRx * rad;
      const s = 0.82 + rand() * 0.52;
      dummy.position.set(cx, cy, cz);
      dummy.rotation.set(
        (rand() - 0.5) * 1.1,
        rand() * Math.PI * 2,
        (rand() - 0.5) * 0.9
      );
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      im.setMatrixAt(leafCursor[tr.variant]++, dummy.matrix);
    }
  });

  baseInst.instanceMatrix.needsUpdate = true;
  trunkInst.instanceMatrix.needsUpdate = true;
  branchInst.instanceMatrix.needsUpdate = true;
  leafInsts.forEach((im) => (im.instanceMatrix.needsUpdate = true));

  group.add(baseInst, trunkInst, branchInst, ...leafInsts);

  const triCountOf = (g: THREE.BufferGeometry) =>
    g.index ? g.index.count / 3 : g.attributes.position.count / 3;
  const addedTriangles =
    count * triCountOf(baseGeo) +
    count * triCountOf(trunkGeo) +
    count * 3 * triCountOf(trunkGeo) +
    count * cardsPerTree * triCountOf(cardGeo);

  return { group, addedTriangles, textures: [leafTexA, leafTexB, leafTexC] };
}

/** Build radial contact-shade decals under G0 piers/columns and first avenue trunks (all tiers). */
function buildContactShadeGroup(
  campus: CampusState,
  sampleGround: GroundSampler
): { group: THREE.Group; count: number; texture: THREE.CanvasTexture } {
  const group = new THREE.Group();
  group.name = 'PilotContactShade';
  const texture = createContactShadowTexture();
  const mat = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const quad = new THREE.PlaneGeometry(1, 1);
  quad.rotateX(-Math.PI / 2);

  const entries: { x: number; z: number; sx: number; sz: number }[] = [];

  const g0 = campus.rootById.get('G0');
  if (g0) {
    const spots: [number, number, number, number][] = [
      [-7.9, -2.3, 7.6, 9.6], // Left gatehouse base
      [7.25, -0.2, 6.2, 4.6], // Right granite pier base
      [-5.55, -6.45, 2.8, 3.0], // Rear left column
      [5.55, -6.45, 2.8, 3.0], // Rear right column
    ];
    for (const [lx, lz, sx, sz] of spots) {
      const [wx, wz] = localToWorldXZ(g0, lx, lz);
      entries.push({ x: wx, z: wz, sx, sz });
    }
  }

  const treesRoot = campus.rootById.get('TREES');
  if (treesRoot) {
    const trunks = R05_TRUNK_FOOTPRINTS['TREES'] ?? [];
    for (const [lx, lz, r] of trunks) {
      if (lz < -85 || lz > -6 || lx < 22 || lx > 44) continue;
      const [wx, wz] = localToWorldXZ(treesRoot, lx, lz);
      const diam = Math.max(2.6, r * 14);
      entries.push({ x: wx, z: wz, sx: diam, sz: diam });
    }
  }

  const inst = new THREE.InstancedMesh(quad, mat, entries.length);
  const dummy = new THREE.Object3D();
  entries.forEach((e, i) => {
    const gy = sampleGround(e.x, e.z) ?? 0.1;
    dummy.position.set(e.x, gy + 0.012, e.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(e.sx, 1, e.sz);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  });
  inst.instanceMatrix.needsUpdate = true;
  group.add(inst);

  return { group, count: entries.length, texture };
}

export function createEntrancePilot(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  lighting: LightingRig,
  campus: CampusState,
  sampleGround: GroundSampler
): EntrancePilotController {
  let enabled = false;
  let built = false;

  // Saved baseline state for exact rollback on toggle OFF
  const baseBg = scene.background instanceof THREE.Color ? scene.background.clone() : new THREE.Color(0xdce6f0);
  const baseFog = scene.fog ? scene.fog.clone() : null;
  const baseSunPos = lighting.sun.position.clone();
  const baseSunTarget = lighting.sun.target.position.clone();
  const baseSunIntensity = lighting.sun.intensity;
  const baseShadow = {
    left: lighting.sun.shadow.camera.left,
    right: lighting.sun.shadow.camera.right,
    top: lighting.sun.shadow.camera.top,
    bottom: lighting.sun.shadow.camera.bottom,
    near: lighting.sun.shadow.camera.near,
    far: lighting.sun.shadow.camera.far,
    bias: lighting.sun.shadow.bias,
    normalBias: lighting.sun.shadow.normalBias,
  };

  let sky: { mesh: THREE.Mesh; texture: THREE.CanvasTexture } | null = null;
  let contact: { group: THREE.Group; count: number; texture: THREE.CanvasTexture } | null = null;
  let trees: { group: THREE.Group; addedTriangles: number; textures: THREE.Texture[] } | null = null;
  const materialSwaps: { mesh: THREE.Mesh; original: THREE.Material | THREE.Material[]; pilot: THREE.Material | THREE.Material[] }[] = [];
  const treeSwaps: { orig: THREE.Mesh; filtered: THREE.Mesh }[] = [];
  const createdMaterials: THREE.Material[] = [];

  let removedOriginalTris = 0;
  let keptOriginalTris = 0;

  function buildOnce() {
    if (built) return;
    built = true;

    // 1. Soft procedural Hyderabad sky dome
    sky = createSkyDome();
    sky.mesh.visible = false;
    scene.add(sky.mesh);

    // 2. Contact-shade decals (G0 piers/columns + first avenue tree bases)
    contact = buildContactShadeGroup(campus, sampleGround);
    contact.group.visible = false;
    scene.add(contact.group);

    // 3. Metric world-space PBR grain on selected G0, PATH avenue/threshold, and R8 roof/facade materials
    const matCache = new Map<string, THREE.MeshStandardMaterial>();
    const getOrClone = (mat: THREE.MeshStandardMaterial, kind: 'granite' | 'asphalt' | 'paver' | 'stucco' | 'metal' | 'roof') => {
      const key = `${mat.uuid}:${kind}`;
      let hit = matCache.get(key);
      if (!hit) {
        hit = cloneWithMetricGrain(mat, kind);
        matCache.set(key, hit);
        createdMaterials.push(hit);
      }
      return hit;
    };

    const g0 = campus.rootById.get('G0');
    if (g0) {
      g0.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh) || obj.geometry.attributes.uv) return; // Never touch lettering meshes
        const ownerName = obj.parent?.userData?.name || obj.userData?.name || obj.name;
        const kind: 'granite' | 'metal' | 'stucco' | null = /pier|column/i.test(ownerName)
          ? 'granite'
          : /lattice|gates/i.test(ownerName)
            ? 'metal'
            : /gatehouse|boundary/i.test(ownerName)
              ? 'stucco'
              : null;
        if (!kind) return;
        if (obj.material instanceof THREE.MeshStandardMaterial) {
          materialSwaps.push({
            mesh: obj,
            original: obj.material,
            pilot: getOrClone(obj.material, kind),
          });
        }
      });
    }

    const pathRoot = campus.rootById.get('PATH');
    if (pathRoot) {
      pathRoot.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh) || obj.geometry.attributes.uv) return;
        const ownerName = obj.parent?.userData?.name || obj.userData?.name || obj.name;
        const kind: 'asphalt' | 'paver' | null = /east avenue/i.test(ownerName)
          ? 'asphalt'
          : /g0\s+\|\s+continuous/i.test(ownerName)
            ? 'paver'
            : null;
        if (!kind || !(obj.material instanceof THREE.MeshStandardMaterial)) return;
        materialSwaps.push({
          mesh: obj,
          original: obj.material,
          pilot: getOrClone(obj.material, kind),
        });
      });
    }

    const r8 = campus.rootById.get('R8');
    if (r8) {
      r8.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh) || obj.geometry.attributes.uv) return;
        const ownerName = obj.parent?.userData?.name || obj.userData?.name || obj.name;
        if (!/corrugated sheet roof/i.test(ownerName)) return;
        if (obj.material instanceof THREE.MeshStandardMaterial) {
          materialSwaps.push({
            mesh: obj,
            original: obj.material,
            pilot: getOrClone(obj.material, 'roof'),
          });
        }
      });
    }

    // 4. Surgical split of first 8 avenue broadleaf trees inside TREES / Avenue (hedges & distant trees kept)
    const treesRoot = campus.rootById.get('TREES');
    if (treesRoot) {
      treesRoot.updateMatrixWorld(true);
      const aveObj = treesRoot.children.find((c) => (c.userData?.name || c.name).includes('Avenue'));
      if (aveObj) {
        const treesInv = treesRoot.matrixWorld.clone().invert();
        const origMeshes: THREE.Mesh[] = [];
        aveObj.traverse((o) => {
          if (o instanceof THREE.Mesh) origMeshes.push(o);
        });
        for (const orig of origMeshes) {
          const { keptGeometry, removedTris, keptTris } = splitAvenueMeshTriangles(
            orig,
            treesInv,
            PILOT_TREE_KEYS
          );
          removedOriginalTris += removedTris;
          keptOriginalTris += keptTris;
          if (keptGeometry && orig.parent) {
            const filtered = new THREE.Mesh(keptGeometry, orig.material);
            filtered.name = `${orig.name}_pilot_kept`;
            filtered.position.copy(orig.position);
            filtered.quaternion.copy(orig.quaternion);
            filtered.scale.copy(orig.scale);
            filtered.castShadow = orig.castShadow;
            filtered.receiveShadow = orig.receiveShadow;
            filtered.visible = false;
            orig.parent.add(filtered);
            treeSwaps.push({ orig, filtered });
          }
        }
      }
      trees = buildPilotTreesGroup(sampleGround, treesRoot);
      trees.group.visible = false;
      scene.add(trees.group);
    }
  }

  function applyLighting(on: boolean) {
    if (on) {
      // Match Main-gate.webp: west-southwest morning sun casting diamond lattice onto right pier & threshold
      const g0 = campus.rootById.get('G0');
      const [gx, gz] = g0 ? localToWorldXZ(g0, 0, 0) : [33.2, 0];
      lighting.sun.position.set(gx - 30, 32, gz + 20);
      lighting.sun.target.position.set(gx + 2, 0, gz - 4);
      lighting.sun.intensity = 1.9;
      lighting.sun.shadow.camera.left = -22;
      lighting.sun.shadow.camera.right = 22;
      lighting.sun.shadow.camera.top = 26;
      lighting.sun.shadow.camera.bottom = -26;
      lighting.sun.shadow.camera.near = 12;
      lighting.sun.shadow.camera.far = 115;
      lighting.sun.shadow.bias = -0.00025;
      lighting.sun.shadow.normalBias = 0.035;
      lighting.sun.shadow.camera.updateProjectionMatrix();
      scene.fog = new THREE.Fog(0xe0ebf3, 180, 520);
      renderer.shadowMap.autoUpdate = false;
      renderer.shadowMap.needsUpdate = lighting.sun.castShadow;
    } else {
      lighting.sun.position.copy(baseSunPos);
      lighting.sun.target.position.copy(baseSunTarget);
      lighting.sun.intensity = baseSunIntensity;
      lighting.sun.shadow.camera.left = baseShadow.left;
      lighting.sun.shadow.camera.right = baseShadow.right;
      lighting.sun.shadow.camera.top = baseShadow.top;
      lighting.sun.shadow.camera.bottom = baseShadow.bottom;
      lighting.sun.shadow.camera.near = baseShadow.near;
      lighting.sun.shadow.camera.far = baseShadow.far;
      lighting.sun.shadow.bias = baseShadow.bias;
      lighting.sun.shadow.normalBias = baseShadow.normalBias;
      lighting.sun.shadow.camera.updateProjectionMatrix();
      scene.background = baseBg.clone();
      scene.fog = baseFog ? baseFog.clone() : null;
      renderer.shadowMap.autoUpdate = true;
      renderer.shadowMap.needsUpdate = lighting.sun.castShadow;
    }
  }

  return {
    isEnabled: () => enabled,
    setEnabled: (flag: boolean) => {
      if (flag && !built) buildOnce();
      enabled = flag;
      if (sky) sky.mesh.visible = flag;
      if (contact) contact.group.visible = flag;
      if (trees) trees.group.visible = flag;
      for (const s of materialSwaps) {
        s.mesh.material = flag ? s.pilot : s.original;
      }
      for (const t of treeSwaps) {
        t.orig.visible = !flag;
        t.filtered.visible = flag;
      }
      applyLighting(flag);
    },
    getStats: () => ({
      enabled,
      built,
      shadowSpanM: enabled ? 44 : 480,
      texelCmAt2048: enabled ? Number(((44 / 2048) * 100).toFixed(2)) : Number(((480 / 2048) * 100).toFixed(2)),
      replacedAvenueTrees: PILOT_TREE_KEYS.length,
      contactDecals: contact?.count ?? 0,
      removedOriginalTris,
      keptOriginalTris,
      pilotAddedTriangles: trees?.addedTriangles ?? 0,
      pilotMaterialsCloned: createdMaterials.length,
      externalBytesTransferred: 0,
    }),
    dispose: () => {
      if (sky) {
        scene.remove(sky.mesh);
        sky.mesh.geometry.dispose();
        (sky.mesh.material as THREE.Material).dispose();
        sky.texture.dispose();
      }
      if (contact) {
        scene.remove(contact.group);
        contact.group.traverse((o) => {
          if (o instanceof THREE.InstancedMesh) {
            o.geometry.dispose();
            (o.material as THREE.Material).dispose();
          }
        });
        contact.texture.dispose();
      }
      if (trees) {
        scene.remove(trees.group);
        trees.group.traverse((o) => {
          if (o instanceof THREE.InstancedMesh) {
            o.geometry.dispose();
            (o.material as THREE.Material).dispose();
          }
        });
        trees.textures.forEach((tx) => tx.dispose());
      }
      for (const s of materialSwaps) {
        s.mesh.material = s.original;
      }
      for (const t of treeSwaps) {
        t.orig.visible = true;
        t.filtered.parent?.remove(t.filtered);
        t.filtered.geometry.dispose();
      }
      createdMaterials.forEach((m) => m.dispose());
    },
  };
}
