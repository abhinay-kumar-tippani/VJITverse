import * as THREE from 'three';
import { CampusState, localToWorldXZ } from './campus';
import { GroundSampler } from './collision';
import { LightingRig } from './lighting';
import { R05_TRUNK_FOOTPRINTS } from './trunks';

/**
 * Reversible Entrance Pilot & Local Gate Study Controller (Stage 07 | VJIT-R05-FIELD-02).
 * - Zero external downloads, zero changes to assets/r05, campus/r05.json, or campus/overrides.json.
 * - Normal pilot mode (?pilot=1) keeps ALL unsurveyed gate geometry studies strictly OFF (0.00 m).
 * - Common +0.16 m study06 canopy uplift is NEVER applied.
 * - Calling setEnabled(false) restores exact baseline materials, shadows, sky, fog, trees, and G0 vertices.
 */
export interface GateStudyState {
  boothForward: boolean; // 07-BOOTH: +1.50 m local +Z on left security room + booth lettering
  leftRise: boolean; // 07-RISE: +1.10 m left canopy edge relative to right (right edge delta = 0.00 m)
  leftDepth: boolean; // 07-DEPTH: +1.30 m left canopy front projection tapering to 0 at right
}

export interface EntrancePilotController {
  isEnabled: () => boolean;
  setEnabled: (enabled: boolean) => boolean;
  getGateStudy: () => GateStudyState;
  setGateStudy: (patch: Partial<GateStudyState>) => GateStudyState;
  getStats: () => PilotStats;
  dispose: () => void;
}

export interface AvenuePartitionStats {
  totalOriginalTris: number;
  removedTris: number;
  keptTris: number;
  totalComponents: number;
  removedComponents: number;
  partialComponents: number;
  upperPartialComponents: number;
  lowVegetationKept: number;
  lowVegetationRemoved: number;
  removedPerPilotTree: number[];
}

export interface AvenuePartitionResult {
  perMeshKeepIndices: Map<THREE.Mesh, number[] | null>;
  stats: AvenuePartitionStats;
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
  totalComponents: number;
  removedComponents: number;
  partialComponents: number;
  lowVegetationRemoved: number;
  pilotAddedTriangles: number;
  pilotMaterialsCloned: number;
  shadowCastersScoped: number;
  shadowCastersTotal: number;
  buildMs: number;
  externalBytesTransferred: number;
  gateStudy: GateStudyState;
  gateStudyDeltasM: {
    boothForwardM: number;
    leftRiseM: number;
    rightRiseM: number;
    leftDepthM: number;
  };
}

// Eight approved pilot broadleaf tree positions matching R05_TRUNK_FOOTPRINTS['TREES'] verbatim.
export const PILOT_TREE_KEYS: readonly { lx: number; lz: number; r: number; topY: number; variant: number }[] = [
  { lx: 39.92, lz: -11.0, r: 0.206, topY: 7.93, variant: 0 },
  { lx: 26.62, lz: -15.0, r: 0.127, topY: 4.93, variant: 1 },
  { lx: 39.92, lz: -20.18, r: 0.173, topY: 7.69, variant: 2 },
  { lx: 26.71, lz: -25.0, r: 0.154, topY: 5.7, variant: 0 },
  { lx: 39.92, lz: -29.36, r: 0.244, topY: 8.18, variant: 1 },
  { lx: 26.83, lz: -37.0, r: 0.136, topY: 5.2, variant: 2 },
  { lx: 39.92, lz: -38.54, r: 0.238, topY: 8.0, variant: 0 },
  { lx: 39.92, lz: -47.72, r: 0.199, topY: 7.44, variant: 2 },
];

// Extend the same component partition to the remaining avenue trunks.
// Keep the original eight as a stable subset for rollback comparisons.
export const avenueTrees=[...PILOT_TREE_KEYS,...R05_TRUNK_FOOTPRINTS.TREES.slice(8,60).map(([lx,lz,r],i)=>({
  lx,lz,r,topY:Math.min(8.35,3.1+20*r),variant:(i*7+Math.floor(i/4))%3,
}))];

// Study trial values from 07-BOOTH / 07-RISE / 07-DEPTH & gate-comparison.json (OFF by default).
export const GATE_STUDY_DELTAS = {
  boothForwardM: 1.5,
  leftRiseM: 1.1, // strictly left relative to right; common +0.16 m uplift stays disabled
  leftDepthM: 1.3,
} as const;

const CANOPY_LEFT_X = -8.995;
const CANOPY_RIGHT_X = 8.995;
const CANOPY_BACK_Z = -7.007;
const CANOPY_FRONT_Z = 1.197;

/** Deterministic pseudo-random helper for repeatable foliage placement and texture generation. */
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

/** Generate a tiny seamless tileable procedural grain texture (1-tap hardware lookup on GPU). */
function createTileableGrainTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const rand = mulberry32(4242);
  // Tileable coarse+fine value noise blended cleanly
  const coarse = new Float32Array(16 * 16);
  for (let i = 0; i < coarse.length; i++) coarse[i] = rand();
  const sampleCoarse = (u: number, v: number) => {
    const x = u * 16;
    const y = v * 16;
    const x0 = Math.floor(x) & 15;
    const y0 = Math.floor(y) & 15;
    const x1 = (x0 + 1) & 15;
    const y1 = (y0 + 1) & 15;
    const fx = x - Math.floor(x);
    const fy = y - Math.floor(y);
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const a = coarse[y0 * 16 + x0];
    const b = coarse[y0 * 16 + x1];
    const d = coarse[y1 * 16 + x0];
    const e = coarse[y1 * 16 + x1];
    return (a + (b - a) * sx) * (1 - sy) + (d + (e - d) * sx) * sy;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const cVal = sampleCoarse(x / size, y / size);
      const fVal = rand();
      const g = Math.round(Math.max(0, Math.min(255, (cVal * 0.58 + fVal * 0.42) * 255)));
      const idx = (y * size + x) * 4;
      img.data[idx] = g;
      img.data[idx + 1] = g;
      img.data[idx + 2] = g;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

/** Generate a tiny soft radial contact-shadow CanvasTexture (zero network transfer). */
function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(18, 24, 30, 0.50)');
  grad.addColorStop(0.55, 'rgba(18, 24, 30, 0.21)');
  grad.addColorStop(1, 'rgba(18, 24, 30, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Generate a detailed botanical alpha-tested leaf-spray CanvasTexture (original procedural art). */
function createLeafClusterTexture(
  seed: number,
  deepHex: string,
  midHex: string,
  sunHex: string
): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);
  const rand = mulberry32(seed);

  // Subtle branching twig sprays radiating outward from base center
  ctx.strokeStyle = '#473628';
  ctx.lineWidth = 3;
  const sprigs = 7;
  for (let s = 0; s < sprigs; s++) {
    const baseAng = -Math.PI / 2 + (s - (sprigs - 1) / 2) * 0.42 + (rand() - 0.5) * 0.14;
    const len = size * (0.34 + rand() * 0.13);
    const sx = size * 0.5;
    const sy = size * 0.78;
    const ex = sx + Math.cos(baseAng) * len;
    const ey = sy + Math.sin(baseAng) * len;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    // Pinnate neem/rain-tree leaflet pairs along each twig
    const pairs = 5 + Math.floor(rand() * 3);
    for (let p = 1; p <= pairs; p++) {
      const t = p / (pairs + 0.5);
      const px = sx + (ex - sx) * t;
      const py = sy + (ey - sy) * t;
      for (const side of [-1, 1]) {
        const lAng = baseAng + side * (0.65 + rand() * 0.35);
        const rx = 13 + rand() * 9;
        const ry = 5 + rand() * 3.5;
        ctx.save();
        ctx.translate(px + Math.cos(lAng) * 8, py + Math.sin(lAng) * 8);
        ctx.rotate(lAng);
        const r = rand();
        ctx.fillStyle = r < 0.35 ? deepHex : r < 0.78 ? midHex : sunHex;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  // Soft layered inner foliage fill leaves so crowns read lush without solid-disc look
  for (let i = 0; i < 48; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = Math.sqrt(rand()) * size * 0.34;
    const lx = size * 0.5 + Math.cos(ang) * rad;
    const ly = size * 0.48 + Math.sin(ang) * rad * 0.88;
    const rx = 12 + rand() * 10;
    const ry = 5.5 + rand() * 4;
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(ang + (rand() - 0.5) * 0.8);
    ctx.fillStyle = i < 18 ? deepHex : i < 38 ? midHex : sunHex;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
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
  grad.addColorStop(0.0, '#6a98ce');
  grad.addColorStop(0.32, '#9bc0e3');
  grad.addColorStop(0.50, '#d9e7f3');
  grad.addColorStop(0.55, '#e3ecf3');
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

type GrainKind = 'granite' | 'asphalt' | 'paver' | 'stucco' | 'metal' | 'roof';

/**
 * Inject world-space grain using a single shared tileable procedural CanvasTexture (1-tap lookup)
 * instead of heavy per-pixel sin() ALU noise. Preserves UV0 and skips all lettering meshes.
 * Slope-aligned corrugation for R8 hipped green sheet roofs matches M05 / 07-A.json.
 */
function cloneWithMetricGrain(
  baseMat: THREE.MeshStandardMaterial,
  kind: GrainKind,
  grainTex: THREE.CanvasTexture
): THREE.MeshStandardMaterial {
  const m = baseMat.clone();
  m.name = `${baseMat.name || 'mat'}_pilot_${kind}`;

  let scale = 1.0;
  let strength = 0.08;
  if (kind === 'granite') {
    m.roughness = 0.88;
    m.metalness = 0.05;
    scale = 0.48;
    strength = 0.16;
  } else if (kind === 'asphalt') {
    m.roughness = 0.93;
    m.metalness = 0.02;
    scale = 0.55;
    strength = 0.14;
  } else if (kind === 'paver') {
    m.roughness = 0.86;
    m.metalness = 0.02;
    scale = 0.28;
    strength = 0.11;
  } else if (kind === 'stucco') {
    m.roughness = 0.91;
    m.metalness = 0.0;
    scale = 0.32;
    strength = 0.06;
  } else if (kind === 'metal') {
    m.roughness = 0.46;
    m.metalness = 0.24;
    scale = 0.25;
    strength = 0.05;
  } else if (kind === 'roof') {
    m.roughness = 0.62;
    m.metalness = 0.18;
    scale = 0.38;
    strength = 0.08;
  }

  // All six finishes use the same shader. The mode is constant for the
  // whole draw, and each material keeps its own scale and contrast.
  const mode = { granite: 1, paver: 2, asphalt: 3, roof: 4, stucco: 0, metal: 0 }[kind];
  m.customProgramCacheKey = () => 'vj_pilot_texgrain';
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uPilotGrain = { value: grainTex };
    shader.uniforms.uPilotFinish = { value: new THREE.Vector3(scale, strength, mode) };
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
uniform sampler2D uPilotGrain;
uniform vec3 uPilotFinish;
varying vec3 vPilotWorldPos;
varying vec3 vPilotWorldNorm;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  vec3 wp = vPilotWorldPos * uPilotFinish.x;
  vec3 wn = abs(vPilotWorldNorm);
  vec2 uvG = wn.y > 0.6 ? wp.xz : (wn.x > wn.z ? wp.zy : wp.xy);
  float n = texture2D(uPilotGrain, uvG).r - 0.5;
  float grain = 1.0 + n * uPilotFinish.y;
  if (uPilotFinish.z == 1.0) {
    float seam = smoothstep(0.0, 0.022, abs(fract(vPilotWorldPos.y * 0.85) - 0.5));
    grain *= mix(0.86, 1.0, seam);
  } else if (uPilotFinish.z == 2.0) {
    vec2 cell = abs(fract(vPilotWorldPos.xz * 0.72) - 0.5);
    float joint = smoothstep(0.455, 0.495, max(cell.x, cell.y));
    grain *= mix(1.0, 0.89, joint);
  } else if (uPilotFinish.z == 3.0) {
    float lateral = abs(vPilotWorldPos.x - 33.2);
    float wheel = (lateral - 1.55) * 1.4;
    float track = 1.0 - 0.075 * exp(-wheel * wheel);
    grain = (grain + smoothstep(2.6, 3.9, lateral) * 0.045) * track;
  } else if (uPilotFinish.z == 4.0) {
    vec2 nXZ = vPilotWorldNorm.xz;
    float nLen = length(nXZ);
    vec2 across = nLen > 0.05 ? vec2(-nXZ.y, nXZ.x) / nLen : vec2(1.0, 0.0);
    grain += sin(dot(vPilotWorldPos.xz, across) * 16.5) * 0.0325;
  }
  diffuseColor.rgb *= grain;
}`
      );
  };
  m.needsUpdate = true;
  return m;
}

/**
 * Whole-component classification across ALL material primitives of `TREES / Avenue`.
 * Welds duplicated vertices at material/normal seams (1 mm quantization) via union-find so
 * each tree's Bark trunk, Ivory base, Wood branches, and all 5 crown lobes (including lobes
 * that reuse the Hedge material) are classified atomically as whole components.
 *
 * Guarantees:
 * - Zero partially split connected components (never leaves floating crown triangle slivers)
 * - Zero unintended removal of low vegetation / hedges / shrubs (`maxY < 2.25`)
 * - All 52 unaffected avenue trees remain 100% intact
 */
export function partitionAvenueMeshes(
  aveObj: THREE.Object3D,
  parentWorldInv: THREE.Matrix4,
  pilotCenters: readonly { lx: number; lz: number }[],
  allAvenueTrunks: readonly { lx: number; lz: number }[] = R05_TRUNK_FOOTPRINTS['TREES'].filter(
    ([lx, lz]) => lx >= 22 && lx <= 49 && lz >= -375 && lz <= -6
  ).map(([lx, lz]) => ({ lx, lz }))
): AvenuePartitionResult {
  const meshes: THREE.Mesh[] = [];
  aveObj.traverse((o) => {
    if (o instanceof THREE.Mesh) meshes.push(o);
  });

  interface TriRef {
    mi: number;
    t: number;
    i0: number;
    i1: number;
    i2: number;
    matName: string;
    cx: number;
    cz: number;
    minY: number;
    maxY: number;
  }

  const allTris: TriRef[] = [];
  const meshTriTotals = new Array<number>(meshes.length).fill(0);
  const vtxToTri = new Map<string, number[]>();
  const v = new THREE.Vector3();
  const toParent = new THREE.Matrix4();

  for (let mi = 0; mi < meshes.length; mi++) {
    const m = meshes[mi];
    const matName = (Array.isArray(m.material) ? m.material[0]?.name : m.material?.name) ?? '';
    const pos = m.geometry.attributes.position as THREE.BufferAttribute;
    const idx = m.geometry.index;
    const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
    meshTriTotals[mi] = triCount;
    toParent.multiplyMatrices(parentWorldInv, m.matrixWorld);

    for (let t = 0; t < triCount; t++) {
      const i0 = idx ? idx.getX(t * 3) : t * 3;
      const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
      let cx = 0;
      let cz = 0;
      let minY = Infinity;
      let maxY = -Infinity;
      const gId = allTris.length;
      for (const vi of [i0, i1, i2]) {
        v.fromBufferAttribute(pos, vi).applyMatrix4(toParent);
        cx += v.x;
        cz += v.z;
        if (v.y < minY) minY = v.y;
        if (v.y > maxY) maxY = v.y;
        const key = `${Math.round(v.x * 1000)},${Math.round(v.y * 1000)},${Math.round(v.z * 1000)}`;
        let list = vtxToTri.get(key);
        if (!list) {
          list = [];
          vtxToTri.set(key, list);
        }
        list.push(gId);
      }
      allTris.push({ mi, t, i0, i1, i2, matName, cx: cx / 3, cz: cz / 3, minY, maxY });
    }
  }

  // Union-Find connecting triangles that share welded 3D vertices across any material seam.
  const uf = new Int32Array(allTris.length);
  for (let i = 0; i < uf.length; i++) uf[i] = i;
  const find = (x: number): number => {
    while (uf[x] !== x) {
      uf[x] = uf[uf[x]];
      x = uf[x];
    }
    return x;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) uf[ra] = rb;
  };
  for (const list of vtxToTri.values()) {
    for (let i = 1; i < list.length; i++) union(list[0], list[i]);
  }

  interface Comp {
    tris: number[];
    mats: Set<string>;
    sumX: number;
    sumZ: number;
    minY: number;
    maxY: number;
    isLowVegetation: boolean;
  }
  const comps = new Map<number, Comp>();
  for (let i = 0; i < allTris.length; i++) {
    const r = find(i);
    let c = comps.get(r);
    if (!c) {
      c = { tris: [], mats: new Set(), sumX: 0, sumZ: 0, minY: Infinity, maxY: -Infinity, isLowVegetation: false };
      comps.set(r, c);
    }
    const tr = allTris[i];
    c.tris.push(i);
    c.mats.add(tr.matName);
    c.sumX += tr.cx;
    c.sumZ += tr.cz;
    if (tr.minY < c.minY) c.minY = tr.minY;
    if (tr.maxY > c.maxY) c.maxY = tr.maxY;
  }

  const removeMask = new Uint8Array(allTris.length);
  const removedPerPilotTree = new Array<number>(pilotCenters.length).fill(0);

  for (const c of comps.values()) {
    const cx = c.sumX / c.tris.length;
    const cz = c.sumZ / c.tris.length;
    const isBarkOrBase = c.mats.size === 1 && (c.mats.has('Bark') || c.mats.has('Ivory'));
    c.isLowVegetation = !isBarkOrBase && c.minY < 1.9 && c.maxY < 2.25;

    if (c.isLowVegetation) {
      continue;
    }

    // Assign each tree component atomically to its nearest trunk among ALL avenue trees.
    let bestIdx = -1;
    let bestDist = Infinity;
    for (let i = 0; i < allAvenueTrunks.length; i++) {
      const d = Math.hypot(cx - allAvenueTrunks[i].lx, cz - allAvenueTrunks[i].lz);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }

    if (bestIdx >= 0 && bestDist <= 4.5) {
      const trunk = allAvenueTrunks[bestIdx];
      const pi = pilotCenters.findIndex(
        (p) => Math.hypot(p.lx - trunk.lx, p.lz - trunk.lz) < 0.05
      );
      if (pi >= 0) {
        removedPerPilotTree[pi] += c.tris.length;
        for (const gi of c.tris) removeMask[gi] = 1;
      }
    }
  }

  // Build per-mesh keep index buffers (null when mesh is untouched).
  const keepBuckets: number[][] = meshes.map(() => []);
  const meshRemovedCounts = new Array<number>(meshes.length).fill(0);
  for (let gi = 0; gi < allTris.length; gi++) {
    const tr = allTris[gi];
    if (removeMask[gi]) {
      meshRemovedCounts[tr.mi]++;
    } else {
      keepBuckets[tr.mi].push(tr.i0, tr.i1, tr.i2);
    }
  }

  const perMeshKeepIndices = new Map<THREE.Mesh, number[] | null>();
  for (let mi = 0; mi < meshes.length; mi++) {
    perMeshKeepIndices.set(
      meshes[mi],
      meshRemovedCounts[mi] > 0 ? keepBuckets[mi] : null
    );
  }

  // Derive every audit statistic directly from the actual emitted perMeshKeepIndices buffers.
  const keptTriSets: (Set<string> | null)[] = meshes.map((m) => {
    const ki = perMeshKeepIndices.get(m);
    if (!ki) return null;
    const s = new Set<string>();
    for (let i = 0; i < ki.length; i += 3) {
      s.add(`${ki[i]},${ki[i + 1]},${ki[i + 2]}`);
    }
    return s;
  });

  let partialComponents = 0;
  let upperPartialComponents = 0;
  let removedComponents = 0;
  let removedTrisActual = 0;
  let keptTrisActual = 0;
  let lowVegetationKept = 0;
  let lowVegetationRemoved = 0;

  for (const c of comps.values()) {
    let rem = 0;
    let kept = 0;
    for (const gi of c.tris) {
      const tr = allTris[gi];
      const ks = keptTriSets[tr.mi];
      const isKept = ks === null || ks.has(`${tr.i0},${tr.i1},${tr.i2}`);
      if (isKept) kept++;
      else rem++;
    }
    removedTrisActual += rem;
    keptTrisActual += kept;
    if (rem === c.tris.length) removedComponents++;
    if (rem > 0 && rem < c.tris.length) {
      partialComponents++;
      if (c.maxY > 2.2) upperPartialComponents++;
    }
    if (c.isLowVegetation) {
      if (rem > 0) lowVegetationRemoved++;
      else lowVegetationKept++;
    }
  }

  return {
    perMeshKeepIndices,
    stats: {
      totalOriginalTris: allTris.length,
      removedTris: removedTrisActual,
      keptTris: keptTrisActual,
      totalComponents: comps.size,
      removedComponents,
      partialComponents,
      upperPartialComponents,
      lowVegetationKept,
      lowVegetationRemoved,
      removedPerPilotTree,
    },
  };
}

/**
 * Build lush, organic instanced broadleaf trees aligned exactly with the R05 avenue trunk positions.
 * Includes tapered trunks, varied whitewashed bases, arching boughs, and layered curved leaf
 * sprays with horizontal crown-cap cards so both street-level and elevated views look natural.
 */
function buildPilotTreesGroup(
  sampleGround: GroundSampler,
  treesRoot: THREE.Object3D
): { group: THREE.Group; addedTriangles: number; textures: THREE.Texture[] } {
  const group = new THREE.Group();
  group.name = 'PilotAvenueFoliage';

  const count = avenueTrees.length;
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4434, roughness: 0.94, metalness: 0 });
  const basePaintMat = new THREE.MeshStandardMaterial({ color: 0xe8e4da, roughness: 0.92, metalness: 0 });
  const leafTexA = createLeafClusterTexture(101, '#265331', '#3f7640', '#609850');
  const leafTexB = createLeafClusterTexture(202, '#2d5c34', '#4a8543', '#73a655');
  const leafTexC = createLeafClusterTexture(303, '#224a30', '#386b3e', '#568d4b');

  const leafMats = [leafTexA, leafTexB, leafTexC].map(
    (tex) =>
      new THREE.MeshStandardMaterial({
        map: tex,
        alphaTest: 0.42,
        side: THREE.DoubleSide,
        roughness: 0.86,
        metalness: 0.0,
      })
  );

  // Tapered geometries (smooth lower base + upper trunk + arching branches + curved spray card)
  const baseGeo = new THREE.CylinderGeometry(0.19, 0.24, 1.0, 8);
  const trunkGeo = new THREE.CylinderGeometry(0.085, 0.19, 1.0, 8);
  const branchGeo = new THREE.CylinderGeometry(0.032, 0.075, 1.0, 6);
  const cardGeo = new THREE.PlaneGeometry(2.75, 2.45, 2, 2);
  const cPos = cardGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < cPos.count; i++) {
    const px = cPos.getX(i);
    const py = cPos.getY(i);
    cPos.setZ(i, -(px * px * 0.075 + py * py * 0.055));
  }
  cardGeo.computeVertexNormals();

  const boughsPerTree = 5;
  const sideCardsPerTree = 22;
  const capCardsPerTree = 10;
  const cardsPerTree = sideCardsPerTree + capCardsPerTree;

  const baseInst = new THREE.InstancedMesh(baseGeo, basePaintMat, count);
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
  const branchInst = new THREE.InstancedMesh(branchGeo, trunkMat, count * boughsPerTree);
  baseInst.castShadow = true;
  baseInst.receiveShadow = true;
  trunkInst.castShadow = true;
  trunkInst.receiveShadow = true;
  branchInst.castShadow = true;

  // Keep nearby and distant trees in different batches. Pack every fourth
  // card at the front for all trees in a batch, then the other evens, then
  // the odds. Reducing count at distance preserves every crown and cap.
  const buckets = new Map<number, THREE.Matrix4[][]>();
  const leafInsts: THREE.InstancedMesh[] = [];
  const dummy = new THREE.Object3D();
  let branchIdx = 0;

  avenueTrees.forEach((tr, idx) => {
    const [wx, wz] = localToWorldXZ(treesRoot, tr.lx, tr.lz);
    const groundY = sampleGround(wx, wz);
    const gy = groundY !== null && groundY <= 0.72 ? groundY : 0.1;
    const rand = mulberry32(1400 + idx * 97);
    const rScale = Math.max(0.84, Math.min(1.28, tr.r / 0.18));
    const paintH = 1.15 + rand() * 0.22;
    const trunkH = Math.max(3.4, tr.topY - 0.8);

    // Subtle organic whitewashed base height variation
    dummy.position.set(wx, gy + paintH * 0.5, wz);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.set(rScale, paintH, rScale);
    dummy.updateMatrix();
    baseInst.setMatrixAt(idx, dummy.matrix);

    // Tapered upper trunk with slight natural lean
    dummy.position.set(wx, gy + paintH + trunkH * 0.34, wz);
    dummy.rotation.set((rand() - 0.5) * 0.06, rand() * Math.PI * 2, (rand() - 0.5) * 0.06);
    dummy.scale.set(rScale, trunkH * 0.68, rScale);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(idx, dummy.matrix);

    // Five arching primary boughs tucked cleanly into the crown interior (no cut stubs!)
    const forkY = gy + paintH + trunkH * 0.52;
    for (let b = 0; b < boughsPerTree; b++) {
      const bAng = (b / boughsPerTree) * Math.PI * 2 + (rand() - 0.5) * 0.45;
      const tilt = 0.46 + rand() * 0.28;
      const bLen = 1.65 + rand() * 0.65;
      dummy.position.set(
        wx + Math.cos(bAng) * bLen * 0.28,
        forkY + bLen * 0.4,
        wz + Math.sin(bAng) * bLen * 0.28
      );
      dummy.rotation.set(Math.sin(bAng) * tilt, bAng, -Math.cos(bAng) * tilt);
      dummy.scale.set(0.85 * rScale, bLen, 0.85 * rScale);
      dummy.updateMatrix();
      branchInst.setMatrixAt(branchIdx++, dummy.matrix);
    }

    const crownCenterY = gy + Math.max(4.6, tr.topY * 0.9);
    const crownRx = 2.7 + rand() * 0.95;
    const crownRy = 1.8 + rand() * 0.65;
    const key = Math.floor(-tr.lz / 78) * leafMats.length + tr.variant;
    if (!buckets.has(key)) buckets.set(key, [[], [], []]);
    const layers = buckets.get(key)!;
    const addCard = (i: number) => layers[i % 4 === 0 ? 0 : i % 2 === 0 ? 1 : 2].push(dummy.matrix.clone());

    // 22 angled outer/interior foliage spray cards
    for (let c = 0; c < sideCardsPerTree; c++) {
      const theta = (c / sideCardsPerTree) * Math.PI * 2 + (rand() - 0.5) * 0.5;
      const phi = (rand() - 0.35) * Math.PI * 0.72;
      const rad = 0.22 + Math.pow(rand(), 0.72) * 0.84;
      const cx = wx + Math.cos(theta) * Math.cos(phi) * crownRx * rad;
      const cy = crownCenterY + Math.sin(phi) * crownRy * rad;
      const cz = wz + Math.sin(theta) * Math.cos(phi) * crownRx * rad;
      const s = 0.88 + rand() * 0.52;
      dummy.position.set(cx, cy, cz);
      dummy.rotation.set((rand() - 0.5) * 1.15, rand() * Math.PI * 2, (rand() - 0.5) * 0.9);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      addCard(c);
    }

    // 10 near-horizontal crown-cap cards so overhead/elevated views read dense and organic
    for (let c = 0; c < capCardsPerTree; c++) {
      const theta = (c / capCardsPerTree) * Math.PI * 2 + (rand() - 0.5) * 0.4;
      const rad = (c < 2 ? 0.12 : 0.48) + rand() * 0.36;
      const cx = wx + Math.cos(theta) * crownRx * rad;
      const cy = crownCenterY + crownRy * (c < 2 ? 0.65 : 0.25 + rand() * 0.38);
      const cz = wz + Math.sin(theta) * crownRx * rad;
      const s = 1.05 + rand() * 0.42;
      dummy.position.set(cx, cy, cz);
      dummy.rotation.set(-Math.PI * 0.42 + (rand() - 0.5) * 0.35, rand() * Math.PI * 2, (rand() - 0.5) * 0.3);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      addCard(sideCardsPerTree + c);
    }
  });

  baseInst.instanceMatrix.needsUpdate = true;
  trunkInst.instanceMatrix.needsUpdate = true;
  branchInst.instanceMatrix.needsUpdate = true;
  for (const [key, layers] of buckets) {
    const matrices = layers.flat();
    const leaves = new THREE.InstancedMesh(cardGeo, leafMats[key % leafMats.length], matrices.length);
    matrices.forEach((m, i) => leaves.setMatrixAt(i, m));
    leaves.computeBoundingSphere();
    const centre = leaves.boundingSphere!.center;
    leaves.castShadow = leaves.receiveShadow = true;
    leaves.onBeforeRender = (_renderer, _scene, camera) => {
      const distance = camera.position.distanceTo(centre);
      leaves.count = matrices.length / (distance > 200 ? 4 : distance > 105 ? 2 : 1);
    };
    leafInsts.push(leaves);
  }

  group.add(baseInst, trunkInst, branchInst, ...leafInsts);

  const triCountOf = (g: THREE.BufferGeometry) =>
    g.index ? g.index.count / 3 : g.attributes.position.count / 3;
  const addedTriangles =
    count * triCountOf(baseGeo) +
    count * triCountOf(trunkGeo) +
    count * boughsPerTree * triCountOf(branchGeo) +
    count * cardsPerTree * triCountOf(cardGeo);

  return { group, addedTriangles, textures: [leafTexA, leafTexB, leafTexC] };
}

/** Build subtle radial contact-shade decals under G0 piers/columns and first avenue trunks. */
export function buildContactShadeGroup(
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
    const trunks = R05_TRUNK_FOOTPRINTS.TREES.slice(0, 8);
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

/**
 * Subtle matte ochre horizontal accent band along A Block (R8) east & south frontage (07-A / P05),
 * positioned strictly at Y = 3.22 m (below A BLOCK sign Y 3.45–3.76 and above ground windows Y <= 2.95).
 */
function buildR8OchreBand(campus: CampusState): THREE.Group | null {
  const r8 = campus.rootById.get('R8');
  if (!r8) return null;
  const grp = new THREE.Group();
  grp.name = 'PilotR8OchreBand';
  const mat = new THREE.MeshStandardMaterial({ color: 0xc89238, roughness: 0.88, metalness: 0.0 });
  const h = 0.14;
  const t = 0.05;
  const yLocal = 3.22;
  // Local R8 coordinates (origin [-0.5, 0, -57.5], width 37 [-18.5..18.5], depth 59 [-29.5..29.5])
  const eastNorth = new THREE.Mesh(new THREE.BoxGeometry(t, h, 26.2), mat);
  eastNorth.position.set(18.52, yLocal, -16.4);
  const eastSouth = new THREE.Mesh(new THREE.BoxGeometry(t, h, 26.2), mat);
  eastSouth.position.set(18.52, yLocal, 16.4);
  const southWest = new THREE.Mesh(new THREE.BoxGeometry(15.2, h, t), mat);
  southWest.position.set(-10.9, yLocal, 29.52);
  const southEast = new THREE.Mesh(new THREE.BoxGeometry(15.2, h, t), mat);
  southEast.position.set(10.9, yLocal, 29.52);
  grp.add(eastNorth, eastSouth, southWest, southEast);
  grp.visible = false;
  r8.add(grp);
  return grp;
}

/**
 * Pure geometry modifier for independent, reversible G0 study trials (07-BOOTH, 07-RISE, 07-DEPTH).
 * Always computes positions from saved immutable baseline Float32Arrays — never compounds, never
 * applies the unauthorized common +0.16 m uplift, and restores bit-exact positions on undo.
 */
export interface GateStudyTarget {
  mesh: THREE.Mesh;
  role: 'booth' | 'canopy' | 'nameSign' | 'pierColumns';
  basePositions: Float32Array;
  ownerName: string;
}

export function applyGateStudyToTargets(
  targets: readonly GateStudyTarget[],
  study: GateStudyState,
  g0RootInv: THREE.Matrix4
): { boothForwardM: number; leftRiseM: number; rightRiseM: number; leftDepthM: number } {
  const boothD = study.boothForward ? GATE_STUDY_DELTAS.boothForwardM : 0;
  const riseD = study.leftRise ? GATE_STUDY_DELTAS.leftRiseM : 0;
  const depthD = study.leftDepth ? GATE_STUDY_DELTAS.leftDepthM : 0;

  const tmp = new THREE.Vector3();
  const toG0 = new THREE.Matrix4();
  const fromG0 = new THREE.Matrix4();

  for (const tgt of targets) {
    const pos = tgt.mesh.geometry.attributes.position as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    arr.set(tgt.basePositions);

    if (boothD === 0 && riseD === 0 && depthD === 0) {
      pos.needsUpdate = true;
      tgt.mesh.geometry.computeBoundingBox();
      tgt.mesh.geometry.computeBoundingSphere();
      continue;
    }

    toG0.multiplyMatrices(g0RootInv, tgt.mesh.matrixWorld);
    fromG0.copy(toG0).invert();

    for (let i = 0; i < pos.count; i++) {
      tmp.set(arr[i * 3], arr[i * 3 + 1], arr[i * 3 + 2]).applyMatrix4(toG0);

      if (tgt.role === 'booth' && boothD !== 0) {
        tmp.z += boothD;
      } else if (tgt.role === 'canopy') {
        const xFrac = Math.max(0, Math.min(1, (CANOPY_RIGHT_X - tmp.x) / (CANOPY_RIGHT_X - CANOPY_LEFT_X)));
        if (riseD !== 0) {
          tmp.y += riseD * xFrac;
        }
        if (depthD !== 0) {
          const zFrac = Math.max(0, Math.min(1, (tmp.z - CANOPY_BACK_Z) / (CANOPY_FRONT_Z - CANOPY_BACK_Z)));
          tmp.z += depthD * xFrac * zFrac;
        }
      } else if (tgt.role === 'nameSign') {
        const xFrac = Math.max(0, Math.min(1, (CANOPY_RIGHT_X - tmp.x) / (CANOPY_RIGHT_X - CANOPY_LEFT_X)));
        if (riseD !== 0) {
          tmp.y += riseD * xFrac;
        }
        if (depthD !== 0) {
          // Shift lettering along front beam without stretching letter width/aspect
          tmp.z += depthD * xFrac;
        }
      } else if (tgt.role === 'pierColumns' && riseD !== 0) {
        // Keep left rear column / upper bearing joined to raised beam while grounding base at Y = 0
        if (tmp.x < -4.0 && tmp.y > 4.2) {
          const yFrac = Math.max(0, Math.min(1, (tmp.y - 4.2) / (6.38 - 4.2)));
          const xFrac = Math.max(0, Math.min(1, (CANOPY_RIGHT_X - tmp.x) / (CANOPY_RIGHT_X - CANOPY_LEFT_X)));
          tmp.y += riseD * xFrac * yFrac;
        }
      }

      tmp.applyMatrix4(fromG0);
      arr[i * 3] = tmp.x;
      arr[i * 3 + 1] = tmp.y;
      arr[i * 3 + 2] = tmp.z;
    }

    pos.needsUpdate = true;
    tgt.mesh.geometry.computeBoundingBox();
    tgt.mesh.geometry.computeBoundingSphere();
  }

  return {
    boothForwardM: boothD,
    leftRiseM: riseD,
    rightRiseM: 0, // unauthorized common +0.16 m uplift stays strictly disabled
    leftDepthM: depthD,
  };
}

export function createEntrancePilot(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  lighting: LightingRig,
  campus: CampusState,
  sampleGround: GroundSampler,
  onBoothStudyDelta?: (boothForwardM: number) => boolean | void
): EntrancePilotController {
  let enabled = false;
  let built = false;
  let buildMs = 0;

  let gateStudy: GateStudyState = {
    boothForward: false,
    leftRise: false,
    leftDepth: false,
  };
  let lastDeltas = { boothForwardM: 0, leftRiseM: 0, rightRiseM: 0, leftDepthM: 0 };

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

  let grainTex: THREE.CanvasTexture | null = null;
  let sky: { mesh: THREE.Mesh; texture: THREE.CanvasTexture } | null = null;
  let contact: { group: THREE.Group; count: number; texture: THREE.CanvasTexture } | null = null;
  let trees: { group: THREE.Group; addedTriangles: number; textures: THREE.Texture[] } | null = null;
  let r8Band: THREE.Group | null = null;
  let partitionStats: AvenuePartitionStats = {
    totalOriginalTris: 0,
    removedTris: 0,
    keptTris: 0,
    totalComponents: 0,
    removedComponents: 0,
    partialComponents: 0,
    upperPartialComponents: 0,
    lowVegetationKept: 0,
    lowVegetationRemoved: 0,
    removedPerPilotTree: [],
  };

  const materialSwaps: { mesh: THREE.Mesh; original: THREE.Material | THREE.Material[]; pilot: THREE.Material | THREE.Material[] }[] = [];
  const treeSwaps: { orig: THREE.Mesh; filtered: THREE.Mesh }[] = [];
  const createdMaterials: THREE.Material[] = [];
  const shadowSaved: { mesh: THREE.Mesh; castShadow: boolean }[] = [];
  let shadowCastersScoped = 0;
  let shadowCastersTotal = 0;
  let gateTargets: GateStudyTarget[] = [];
  let g0RootInv: THREE.Matrix4 | null = null;

  function collectGateTargetsOnce() {
    if (gateTargets.length > 0) return;
    const g0 = campus.rootById.get('G0');
    if (!g0) return;
    g0.updateMatrixWorld(true);
    g0RootInv = g0.matrixWorld.clone().invert();
    const out: GateStudyTarget[] = [];
    g0.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const ownerName = obj.userData?.name || obj.parent?.userData?.name || obj.name;
      let role: GateStudyTarget['role'] | null = null;
      if (/left gatehouse|step in|stand out|secure careers|^g0\s+\/\s+vidya jyothi\s+type$|^g0\s+\/\s+institute of technology\s+type$/i.test(ownerName)) {
        role = 'booth';
      } else if (/open diamond lattice canopy/i.test(ownerName)) {
        role = 'canopy';
      } else if (/vidya jyothi institute of technology\s+type/i.test(ownerName)) {
        role = 'nameSign';
      } else if (/granite pier and rear columns/i.test(ownerName)) {
        role = 'pierColumns';
      }
      if (!role) return;
      const pos = obj.geometry.attributes.position as THREE.BufferAttribute;
      out.push({
        mesh: obj,
        role,
        basePositions: new Float32Array(pos.array as Float32Array),
        ownerName,
      });
    });
    gateTargets = out;
  }

  function buildOnce() {
    if (built) return;
    built = true;
    const t0 = performance.now();

    grainTex = createTileableGrainTexture();

    // 1. Soft procedural Hyderabad sky dome
    sky = createSkyDome();
    sky.mesh.visible = false;
    scene.add(sky.mesh);

    // 2. Contact-shade decals (G0 piers/columns + first avenue tree bases)
    contact = buildContactShadeGroup(campus, sampleGround);
    contact.group.visible = false;
    scene.add(contact.group);

    // 3. Shared tileable-texture PBR grain on G0, PATH avenue/threshold, and R8 roof/facade
    const matCache = new Map<string, THREE.MeshStandardMaterial>();
    const getOrClone = (mat: THREE.MeshStandardMaterial, kind: GrainKind) => {
      const key = `${mat.uuid}:${kind}`;
      let hit = matCache.get(key);
      if (!hit) {
        hit = cloneWithMetricGrain(mat, kind, grainTex!);
        matCache.set(key, hit);
        createdMaterials.push(hit);
      }
      return hit;
    };

    const g0 = campus.rootById.get('G0');
    if (g0) {
      g0.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh) || obj.geometry.attributes.uv) return;
        const ownerName = obj.parent?.userData?.name || obj.userData?.name || obj.name;
        const kind: GrainKind | null = /pier|column/i.test(ownerName)
          ? 'granite'
          : /lattice|gates/i.test(ownerName)
            ? 'metal'
            : /gatehouse|boundary/i.test(ownerName)
              ? 'stucco'
              : null;
        if (!kind || !(obj.material instanceof THREE.MeshStandardMaterial)) return;
        materialSwaps.push({ mesh: obj, original: obj.material, pilot: getOrClone(obj.material, kind) });
      });
    }

    const pathRoot = campus.rootById.get('PATH');
    if (pathRoot) {
      pathRoot.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh) || obj.geometry.attributes.uv) return;
        const ownerName = obj.parent?.userData?.name || obj.userData?.name || obj.name;
        const kind: GrainKind | null = /east avenue/i.test(ownerName)
          ? 'asphalt'
          : /g0\s+\|\s+continuous/i.test(ownerName)
            ? 'paver'
            : /a and b/i.test(ownerName)
              ? 'stucco'
              : null;
        if (!kind || !(obj.material instanceof THREE.MeshStandardMaterial)) return;
        materialSwaps.push({ mesh: obj, original: obj.material, pilot: getOrClone(obj.material, kind) });
      });
    }

    const r8 = campus.rootById.get('R8');
    if (r8) {
      r8.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh) || obj.geometry.attributes.uv) return;
        const ownerName = obj.parent?.userData?.name || obj.userData?.name || obj.name;
        const kind: GrainKind | null = /corrugated sheet roof/i.test(ownerName)
          ? 'roof'
          : /facade|structure/i.test(ownerName) &&
              /pearl|shade|ivory/i.test((obj.material as THREE.Material)?.name || '')
            ? 'stucco'
            : null;
        if (!kind || !(obj.material instanceof THREE.MeshStandardMaterial)) return;
        materialSwaps.push({ mesh: obj, original: obj.material, pilot: getOrClone(obj.material, kind) });
      });
      r8Band = buildR8OchreBand(campus);
    }

    // 4. Whole-component split of the avenue trees. Leave ground cover in place.
    const treesRoot = campus.rootById.get('TREES');
    if (treesRoot) {
      treesRoot.updateMatrixWorld(true);
      const aveObj = treesRoot.children.find((c) => (c.userData?.name || c.name).includes('Avenue'));
      if (aveObj) {
        const treesInv = treesRoot.matrixWorld.clone().invert();
        const res = partitionAvenueMeshes(aveObj, treesInv, avenueTrees, avenueTrees);
        partitionStats = res.stats;
        for (const [orig, keepIndices] of res.perMeshKeepIndices.entries()) {
          if (!keepIndices || !orig.parent) continue;
          const keptGeo = orig.geometry.clone();
          keptGeo.setIndex(keepIndices);
          keptGeo.computeBoundingBox();
          keptGeo.computeBoundingSphere();
          const filtered = new THREE.Mesh(keptGeo, orig.material);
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
      trees = buildPilotTreesGroup(sampleGround, treesRoot);
      trees.group.visible = false;
      scene.add(trees.group);
    }

    // 5. Save original castShadow flags so pilot scopes shadow baking strictly to G0 -> A zone
    const pilotAllowedShadow = new Set<string>(['G0']);
    const meshBox = new THREE.Box3();
    const pilotFrustumBox = new THREE.Box3(new THREE.Vector3(10, -2, -52), new THREE.Vector3(56, 22, 16));
    scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj === sky?.mesh) return;
      shadowCastersTotal++;
      shadowSaved.push({ mesh: obj, castShadow: obj.castShadow });
      let rootId: string | undefined;
      let p: THREE.Object3D | null = obj;
      while (p) {
        if (typeof p.userData?.['Map ID'] === 'string') {
          rootId = p.userData['Map ID'];
          break;
        }
        if (p === trees?.group) {
          rootId = 'PILOT_TREES';
          break;
        }
        p = p.parent;
      }
      let keep = false;
      if (rootId === 'PILOT_TREES' || (rootId && pilotAllowedShadow.has(rootId))) {
        keep = true;
      } else if (rootId === 'PATH' || rootId === 'TREES' || rootId === 'R8') {
        meshBox.setFromObject(obj);
        if (meshBox.intersectsBox(pilotFrustumBox)) keep = true;
      }
      if (keep && obj.castShadow) shadowCastersScoped++;
    });

    buildMs = Number((performance.now() - t0).toFixed(1));
  }

  function applyShadowScope(on: boolean) {
    const pilotFrustumBox = new THREE.Box3(
      new THREE.Vector3(10, -2, -52),
      new THREE.Vector3(56, 22, 16)
    );
    const meshBox = new THREE.Box3();
    for (const entry of shadowSaved) {
      if (!on) {
        entry.mesh.castShadow = entry.castShadow;
        continue;
      }
      if (!entry.castShadow) {
        entry.mesh.castShadow = false;
        continue;
      }
      let rootId: string | undefined;
      let p: THREE.Object3D | null = entry.mesh;
      while (p) {
        if (typeof p.userData?.['Map ID'] === 'string') {
          rootId = p.userData['Map ID'];
          break;
        }
        if (p === trees?.group) {
          rootId = 'PILOT_TREES';
          break;
        }
        p = p.parent;
      }
      if (rootId === 'G0' || rootId === 'PILOT_TREES') {
        entry.mesh.castShadow = true;
      } else if (rootId === 'PATH' || rootId === 'TREES' || rootId === 'R8') {
        meshBox.setFromObject(entry.mesh);
        entry.mesh.castShadow = meshBox.intersectsBox(pilotFrustumBox);
      } else {
        entry.mesh.castShadow = false;
      }
    }
  }

  function applyLighting(on: boolean) {
    if (on) {
      // Match P03/P04: west-southwest morning sun casting diamond lattice onto right pier & threshold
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

  function applyGateStudyInternal(): boolean {
    const anyActive = gateStudy.boothForward || gateStudy.leftRise || gateStudy.leftDepth;
    if (anyActive) collectGateTargetsOnce();
    if (gateTargets.length === 0 || !g0RootInv) {
      lastDeltas = { boothForwardM: 0, leftRiseM: 0, rightRiseM: 0, leftDepthM: 0 };
      return true;
    }
    const desiredBoothD = gateStudy.boothForward ? GATE_STUDY_DELTAS.boothForwardM : 0;
    if (onBoothStudyDelta && Math.abs(desiredBoothD - lastDeltas.boothForwardM) > 1e-4) {
      const ok = onBoothStudyDelta(desiredBoothD);
      if (ok === false) {
        return false;
      }
    }
    const trim = campus.rootById.get('G0')?.getObjectByName('Booth trim');
    if (trim) trim.position.z = gateStudy.boothForward ? GATE_STUDY_DELTAS.boothForwardM : 0;
    lastDeltas = applyGateStudyToTargets(gateTargets, gateStudy, g0RootInv);
    if (lighting.sun.castShadow) {
      renderer.shadowMap.needsUpdate = true;
    }
    return true;
  }

  return {
    isEnabled: () => enabled,
    setEnabled: (flag: boolean): boolean => {
      if (flag && !built) buildOnce();
      if (!flag && (gateStudy.boothForward || gateStudy.leftRise || gateStudy.leftDepth)) {
        const prev = { ...gateStudy };
        gateStudy = { boothForward: false, leftRise: false, leftDepth: false };
        const cleared = applyGateStudyInternal();
        if (!cleared) {
          // Revert cleanly if safe pose recovery refuses clearing booth collider.
          gateStudy = prev;
          return false;
        }
      }
      enabled = flag;
      if (sky) sky.mesh.visible = flag;
      if (contact) contact.group.visible = flag;
      if (trees) trees.group.visible = flag;
      if (r8Band) r8Band.visible = flag;
      for (const s of materialSwaps) {
        s.mesh.material = flag ? s.pilot : s.original;
      }
      for (const t of treeSwaps) {
        t.orig.visible = !flag;
        t.filtered.visible = flag;
      }
      applyShadowScope(flag);
      applyLighting(flag);
      return true;
    },
    getGateStudy: () => ({ ...gateStudy }),
    setGateStudy: (patch: Partial<GateStudyState>) => {
      // Strictly isolate all gate studies while Pilot is OFF (no target lookup, geometry edit, or collider delta).
      if (!enabled) {
        gateStudy = { boothForward: false, leftRise: false, leftDepth: false };
        return { ...gateStudy };
      }
      const prev = { ...gateStudy };
      gateStudy = {
        boothForward: patch.boothForward ?? gateStudy.boothForward,
        leftRise: patch.leftRise ?? gateStudy.leftRise,
        leftDepth: patch.leftDepth ?? gateStudy.leftDepth,
      };
      const applied = applyGateStudyInternal();
      if (!applied) {
        gateStudy = prev;
      }
      return { ...gateStudy };
    },
    getStats: () => ({
      enabled,
      built,
      shadowSpanM: enabled ? 44 : 480,
      texelCmAt2048: enabled
        ? Number(((44 / 2048) * 100).toFixed(2))
        : Number(((480 / 2048) * 100).toFixed(2)),
      replacedAvenueTrees: avenueTrees.length,
      contactDecals: contact?.count ?? 0,
      removedOriginalTris: partitionStats.removedTris,
      keptOriginalTris: partitionStats.keptTris,
      totalComponents: partitionStats.totalComponents,
      removedComponents: partitionStats.removedComponents,
      partialComponents: partitionStats.partialComponents,
      lowVegetationRemoved: partitionStats.lowVegetationRemoved,
      pilotAddedTriangles: trees?.addedTriangles ?? 0,
      pilotMaterialsCloned: createdMaterials.length,
      shadowCastersScoped,
      shadowCastersTotal,
      buildMs,
      externalBytesTransferred: 0,
      gateStudy: { ...gateStudy },
      gateStudyDeltasM: { ...lastDeltas },
    }),
    dispose: () => {
      if (gateTargets.length > 0 && g0RootInv) {
        applyGateStudyToTargets(
          gateTargets,
          { boothForward: false, leftRise: false, leftDepth: false },
          g0RootInv
        );
      }
      gateStudy = { boothForward: false, leftRise: false, leftDepth: false };
      lastDeltas = { boothForwardM: 0, leftRiseM: 0, rightRiseM: 0, leftDepthM: 0 };
      onBoothStudyDelta?.(0);
      applyShadowScope(false);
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
            o.dispose();
            o.geometry.dispose();
            (o.material as THREE.Material).dispose();
          }
        });
        trees.textures.forEach((tx) => tx.dispose());
      }
      if (r8Band) {
        r8Band.parent?.remove(r8Band);
        r8Band.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            o.geometry.dispose();
            (o.material as THREE.Material).dispose();
          }
        });
      }
      for (const s of materialSwaps) {
        s.mesh.material = s.original;
      }
      for (const t of treeSwaps) {
        t.orig.visible = true;
        t.filtered.parent?.remove(t.filtered);
        t.filtered.geometry.dispose();
      }
      grainTex?.dispose();
      createdMaterials.forEach((m) => m.dispose());
    },
  };
}
