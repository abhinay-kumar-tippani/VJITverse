import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createLightingRig } from '../src/lighting';
import {
  GATE_STUDY_DELTAS,
  GateStudyTarget,
  PILOT_TREE_KEYS,
  applyGateStudyToTargets,
  createEntrancePilot,
  partitionAvenueMeshes,
  avenueTrees,
} from '../src/pilot';
import {
  CampusRegister,
  CampusState,
  applyCampusOverrides,
  indexCampusRoots,
} from '../src/campus';
import {
  MIN_WALK_GROUND_Y,
  buildCollisionWorld,
  isPositionWalkable,
  recoverSafePose,
  resolveMove,
} from '../src/collision';
import { resolveSpawnPose } from '../src/anchors';
import { R05_TRUNK_FOOTPRINTS } from '../src/trunks';

const glbPath = path.resolve(__dirname, '../../assets/r05/VJITverse-Miniature.glb');
const registerPath = path.resolve(__dirname, '../../campus/r05.json');
const register = JSON.parse(fs.readFileSync(registerPath, 'utf8')) as CampusRegister;
let rawGlbBuffer: ArrayBuffer;

function makeGroundSampler(rootById: Map<string, THREE.Object3D>) {
  const groundMeshes: THREE.Object3D[] = [];
  for (const id of ['BASE', 'PATH']) {
    const obj = rootById.get(id);
    if (obj) groundMeshes.push(obj);
  }
  const rc = new THREE.Raycaster();
  const origin = new THREE.Vector3();
  const down = new THREE.Vector3(0, -1, 0);
  return (wx: number, wz: number): number | null => {
    origin.set(wx, 12, wz);
    rc.set(origin, down);
    const hits = rc.intersectObjects(groundMeshes, true);
    if (hits.length > 0 && Number.isFinite(hits[0].point.y) && hits[0].point.y >= MIN_WALK_GROUND_Y) {
      return hits[0].point.y;
    }
    return null;
  };
}

function buildCampusState(sceneRoot: THREE.Group): CampusState {
  const { rootById, baselineById } = indexCampusRoots(sceneRoot, register);
  const state: CampusState = {
    register,
    rootById,
    baselineById,
    resolvedGroups: new Map(),
    appliedOverrides: { baseRevision: register.revision, groups: {} },
  };
  return applyCampusOverrides(state, { baseRevision: '05', groups: {} });
}

async function parseShippedGlb(): Promise<THREE.Group> {
  const g = globalThis as Record<string, unknown>;
  if (!g.self) g.self = globalThis;
  if (!g.window) g.window = globalThis;
  if (!g.DOMParser) g.DOMParser = class { parseFromString() { return {}; } };
  if (!g.createImageBitmap) g.createImageBitmap = async () => ({ width: 1, height: 1, close() {} });

  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    new GLTFLoader().parse(rawGlbBuffer.slice(0), '', resolve, reject);
  });
  gltf.scene.updateMatrixWorld(true);
  return gltf.scene;
}

it('keeps the shader filter key stable through a full lighting cycle without enabling shadows in Performance', () => {
  const renderer = {
    shadowMap: { enabled: false, type: THREE.PCFShadowMap },
    setPixelRatio: vi.fn(),
  } as unknown as THREE.WebGLRenderer;
  vi.stubGlobal('window', { devicePixelRatio: 2 });
  try {
    const rig = createLightingRig(new THREE.Scene(), renderer);
    const filter = renderer.shadowMap.type;
    expect(filter).toBe(THREE.PCFSoftShadowMap);
    for (const preset of ['balanced', 'shadows', 'conservative'] as const) {
      rig.setPreset(renderer, preset);
      expect(renderer.shadowMap.type).toBe(filter);
      expect(renderer.shadowMap.enabled).toBe(preset === 'shadows');
      expect(rig.sun.castShadow).toBe(preset === 'shadows');
    }
    expect(renderer.setPixelRatio).toHaveBeenLastCalledWith(1);
  } finally {
    vi.unstubAllGlobals();
  }
});

describe('Stage 07 Entrance Pilot & foliage whole-component checks', () => {
  beforeAll(() => {
    const buf = fs.readFileSync(glbPath);
    rawGlbBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  });

  it('aligns all 8 pilot broadleaf placements with R05 trunk collision footprints', () => {
    const trees = R05_TRUNK_FOOTPRINTS['TREES'];
    expect(trees.length).toBe(232);
    expect(PILOT_TREE_KEYS.length).toBe(8);
    for (const p of PILOT_TREE_KEYS) {
      const hit = trees.find(([lx, lz]) => Math.hypot(lx - p.lx, lz - p.lz) < 0.05);
      expect(hit, `Pilot tree (${p.lx}, ${p.lz}) must match a trunk collider`).toBeTruthy();
    }
  });

  it('replaces each avenue trunk exactly once without removing low shrubs', async () => {
    const scene = await parseShippedGlb();
    const root = scene.children.find((c) => c.userData?.['Map ID'] === 'TREES')!;
    const avenue = root.children.find((c) => (c.userData?.name || c.name).includes('Avenue'))!;
    const { stats } = partitionAvenueMeshes(
      avenue,
      root.matrixWorld.clone().invert(),
      avenueTrees,
      avenueTrees
    );
    expect(avenueTrees).toHaveLength(60);
    expect(stats.removedPerPilotTree).toEqual(Array(60).fill(272));
    expect(stats.partialComponents).toBe(0);
    expect(stats.lowVegetationRemoved).toBe(0);
    expect(stats.keptTris + stats.removedTris).toBe(stats.totalOriginalTris);
  });

  it('classifies TREES / Avenue by whole connected component with zero partial splits, floating fragments, or shrub loss', async () => {
    const scene = await parseShippedGlb();
    const treesRoot = scene.children.find((c) => c.userData?.['Map ID'] === 'TREES')!;
    const aveObj = treesRoot.children.find((c) => (c.userData?.name || c.name).includes('Avenue'))!;
    const treesInv = treesRoot.matrixWorld.clone().invert();

    const res = partitionAvenueMeshes(aveObj, treesInv, PILOT_TREE_KEYS);
    const s = res.stats;

    expect(s.totalOriginalTris).toBe(27040);
    expect(s.keptTris + s.removedTris).toBe(s.totalOriginalTris);
    // Exact 8 pilot trees × 11 components (1 Bark, 1 Ivory base, 4 Wood branches, 5 crown lobes) = 88 comps / 2,176 tris
    expect(s.removedComponents).toBe(88);
    expect(s.removedTris).toBe(2176);
    expect(s.keptTris).toBe(24864);
    expect(s.removedPerPilotTree).toEqual([272, 272, 272, 272, 272, 272, 272, 272]);

    // Zero partial splits, zero floating upper-crown remnants, zero low-vegetation loss (verified against emitted buffers)
    expect(s.partialComponents).toBe(0);
    expect(s.upperPartialComponents).toBe(0);
    expect(s.lowVegetationRemoved).toBe(0);
    expect(s.lowVegetationKept).toBe(538);

    // Ensure neighbouring unaffected avenue trees (e.g. Z = -49.0 and Z = -56.9) have zero triangles removed
    const toParent = new THREE.Matrix4();
    const v = new THREE.Vector3();
    for (const [mesh, keepIndices] of res.perMeshKeepIndices.entries()) {
      if (!keepIndices) continue;
      const origIdx = mesh.geometry.index;
      const pos = mesh.geometry.attributes.position as THREE.BufferAttribute;
      const origTriCount = origIdx ? Math.floor(origIdx.count / 3) : Math.floor(pos.count / 3);
      expect(keepIndices.length % 3).toBe(0);
      expect(keepIndices.length / 3).toBeLessThanOrEqual(origTriCount);

      // Every removed triangle must be spatially associated with one of the 8 pilot trees, never Z <= -52
      const keptSet = new Set<string>();
      for (let i = 0; i < keepIndices.length; i += 3) {
        keptSet.add(`${keepIndices[i]},${keepIndices[i + 1]},${keepIndices[i + 2]}`);
      }
      toParent.multiplyMatrices(treesInv, mesh.matrixWorld);
      for (let t = 0; t < origTriCount; t++) {
        const i0 = origIdx ? origIdx.getX(t * 3) : t * 3;
        const i1 = origIdx ? origIdx.getX(t * 3 + 1) : t * 3 + 1;
        const i2 = origIdx ? origIdx.getX(t * 3 + 2) : t * 3 + 2;
        if (keptSet.has(`${i0},${i1},${i2}`)) continue;
        let cz = 0;
        for (const vi of [i0, i1, i2]) {
          v.fromBufferAttribute(pos, vi).applyMatrix4(toParent);
          cz += v.z;
        }
        cz /= 3;
        expect(cz, `Neighboring tree at Z=${cz.toFixed(2)} must remain untouched`).toBeGreaterThan(-51.5);
      }
    }
  });

  it('applies 07-BOOTH, 07-RISE (no +0.16 m common uplift), and 07-DEPTH independently and reverts bit-exactly', async () => {
    const scene = await parseShippedGlb();
    const g0 = scene.children.find((c) => c.userData?.['Map ID'] === 'G0')!;
    const g0Inv = g0.matrixWorld.clone().invert();

    const targets: GateStudyTarget[] = [];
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
      targets.push({ mesh: obj, role, basePositions: new Float32Array(pos.array as Float32Array), ownerName });
    });

    const measureEdge = (role: GateStudyTarget['role'], filter: (v: THREE.Vector3) => boolean) => {
      const v = new THREE.Vector3();
      const toG0 = new THREE.Matrix4();
      let minY = Infinity;
      let maxY = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (const t of targets) {
        if (t.role !== role) continue;
        toG0.multiplyMatrices(g0Inv, t.mesh.matrixWorld);
        const pos = t.mesh.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(toG0);
          if (!filter(v)) continue;
          minY = Math.min(minY, v.y);
          maxY = Math.max(maxY, v.y);
          minZ = Math.min(minZ, v.z);
          maxZ = Math.max(maxZ, v.z);
        }
      }
      return { minY, maxY, minZ, maxZ };
    };

    const maxVertexError = () => {
      let err = 0;
      for (const t of targets) {
        const arr = t.mesh.geometry.attributes.position.array as Float32Array;
        for (let i = 0; i < arr.length; i++) err = Math.max(err, Math.abs(arr[i] - t.basePositions[i]));
      }
      return err;
    };

    const baseBooth = measureEdge('booth', () => true);
    const baseNameSign = measureEdge('nameSign', () => true);
    expect(targets.filter((t) => t.role === 'nameSign').length).toBe(1);
    expect(targets.filter((t) => t.role === 'booth' && /step in|stand out|secure careers|vidya jyothi|institute/i.test(t.ownerName)).length).toBe(5);
    // Match gate-comparison.json outer-strip definition: |X| >= 8.90
    const baseCanLeft = measureEdge('canopy', (v) => v.x <= -8.9);
    const baseCanRight = measureEdge('canopy', (v) => v.x >= 8.9);
    const baseColLeftBase = measureEdge('pierColumns', (v) => v.x < -4.0 && v.y < 1.0);
    const baseColLeftTop = measureEdge('pierColumns', (v) => v.x < -4.0 && v.y > 6.2);

    // 1. 07-BOOTH alone
    const dBooth = applyGateStudyToTargets(targets, { boothForward: true, leftRise: false, leftDepth: false }, g0Inv);
    expect(dBooth).toEqual({ boothForwardM: GATE_STUDY_DELTAS.boothForwardM, leftRiseM: 0, rightRiseM: 0, leftDepthM: 0 });
    expect(measureEdge('booth', () => true).maxZ - baseBooth.maxZ).toBeCloseTo(1.5, 4);
    expect(measureEdge('booth', () => true).minZ - baseBooth.minZ).toBeCloseTo(1.5, 4);
    expect(measureEdge('canopy', (v) => v.x <= -8.9).maxY).toBeCloseTo(baseCanLeft.maxY, 4);
    expect(measureEdge('canopy', (v) => v.x <= -8.9).maxZ).toBeCloseTo(baseCanLeft.maxZ, 4);

    // 2. 07-RISE alone (strictly +1.10 m left relative to right; +0.16 m common uplift DISABLED!)
    const dRise = applyGateStudyToTargets(targets, { boothForward: false, leftRise: true, leftDepth: false }, g0Inv);
    expect(dRise).toEqual({ boothForwardM: 0, leftRiseM: 1.1, rightRiseM: 0, leftDepthM: 0 });
    expect(measureEdge('canopy', (v) => v.x <= -8.9).maxY - baseCanLeft.maxY).toBeCloseTo(1.1, 2);
    expect(measureEdge('canopy', (v) => v.x >= 8.9).maxY - baseCanRight.maxY).toBeCloseTo(0.0, 2);
    expect(measureEdge('nameSign', () => true).maxY).toBeGreaterThan(baseNameSign.maxY + 0.6);
    expect(measureEdge('booth', () => true).maxZ).toBeCloseTo(baseBooth.maxZ, 4);
    expect(measureEdge('pierColumns', (v) => v.x < -4.0 && v.y < 1.0).minY).toBeCloseTo(baseColLeftBase.minY, 4);
    expect(measureEdge('pierColumns', (v) => v.x < -4.0 && v.y > 6.2).maxY).toBeGreaterThan(baseColLeftTop.maxY + 0.85);

    // 3. 07-DEPTH alone (+1.30 m left front edge, right edge & all heights unchanged!)
    const dDepth = applyGateStudyToTargets(targets, { boothForward: false, leftRise: false, leftDepth: true }, g0Inv);
    expect(dDepth).toEqual({ boothForwardM: 0, leftRiseM: 0, rightRiseM: 0, leftDepthM: 1.3 });
    expect(measureEdge('canopy', (v) => v.x <= -8.9).maxZ - baseCanLeft.maxZ).toBeCloseTo(1.3, 2);
    expect(measureEdge('canopy', (v) => v.x >= 8.9).maxZ - baseCanRight.maxZ).toBeCloseTo(0.0, 2);
    expect(measureEdge('nameSign', () => true).maxZ).toBeGreaterThan(baseNameSign.maxZ + 0.6);
    expect(measureEdge('canopy', (v) => v.x <= -8.9).maxY).toBeCloseTo(baseCanLeft.maxY, 4);
    expect(measureEdge('booth', () => true).maxZ).toBeCloseTo(baseBooth.maxZ, 4);

    // 4. Undo restores bit-exact baseline positions
    applyGateStudyToTargets(targets, { boothForward: false, leftRise: false, leftDepth: false }, g0Inv);
    expect(maxVertexError()).toBe(0);
  });

  it('recovers player safely for both reproduced booth-trap coordinates (26.0, 2.4) and (25.0, -5.6) while keeping valid poses untouched', async () => {
    const scene = await parseShippedGlb();
    const state = buildCampusState(scene);
    const sampleGround = makeGroundSampler(state.rootById);
    const worldOff = buildCollisionWorld(state, { g0BoothForwardM: 0 });
    const worldOn = buildCollisionWorld(state, { g0BoothForwardM: 1.5 });
    const spawnOn = resolveSpawnPose(state, { collisionWorld: worldOn, sampleGround });
    const spawnOff = resolveSpawnPose(state, { collisionWorld: worldOff, sampleGround });

    // Case A: (26.0, 2.4) reachable with booth OFF, blocked with booth ON
    expect(isPositionWalkable(worldOff, 26.0, 2.4, sampleGround)).toBe(true);
    expect(isPositionWalkable(worldOn, 26.0, 2.4, sampleGround)).toBe(false);
    const recA = recoverSafePose(worldOn, 26.0, 2.4, 0.42, 0.15, sampleGround, spawnOn);
    expect(recA.status).toBe('nearest');
    expect(recA.yaw).toBeCloseTo(0.42, 5);
    expect(recA.pitch).toBeCloseTo(0.15, 5);
    expect(isPositionWalkable(worldOn, recA.x, recA.z, sampleGround)).toBe(true);
    // Verify movement works freely after recovery
    const moveA = [
      resolveMove(worldOn, recA.x, recA.z, 2.0, 0, sampleGround),
      resolveMove(worldOn, recA.x, recA.z, -2.0, 0, sampleGround),
      resolveMove(worldOn, recA.x, recA.z, 0, 2.0, sampleGround),
      resolveMove(worldOn, recA.x, recA.z, 0, -2.0, sampleGround),
    ];
    expect(moveA.some((m) => Math.hypot(m.x - recA.x, m.z - recA.z) > 0.5)).toBe(true);

    // Case B: (25.0, -5.6) reachable with booth ON, blocked with booth OFF
    expect(isPositionWalkable(worldOn, 25.0, -5.6, sampleGround)).toBe(true);
    expect(isPositionWalkable(worldOff, 25.0, -5.6, sampleGround)).toBe(false);
    const recB = recoverSafePose(worldOff, 25.0, -5.6, -1.1, 0.08, sampleGround, spawnOff);
    expect(recB.status).toBe('nearest');
    expect(recB.yaw).toBeCloseTo(-1.1, 5);
    expect(recB.pitch).toBeCloseTo(0.08, 5);
    expect(isPositionWalkable(worldOff, recB.x, recB.z, sampleGround)).toBe(true);
    const moveB = [
      resolveMove(worldOff, recB.x, recB.z, 2.0, 0, sampleGround),
      resolveMove(worldOff, recB.x, recB.z, -2.0, 0, sampleGround),
      resolveMove(worldOff, recB.x, recB.z, 0, 2.0, sampleGround),
      resolveMove(worldOff, recB.x, recB.z, 0, -2.0, sampleGround),
    ];
    expect(moveB.some((m) => Math.hypot(m.x - recB.x, m.z - recB.z) > 0.5)).toBe(true);

    // Ordinary valid position remains completely unchanged
    const recValid = recoverSafePose(worldOn, 33.2, 8.0, 0, 0.31, sampleGround, spawnOn);
    expect(recValid).toEqual({ status: 'unchanged', x: 33.2, z: 8.0, yaw: 0, pitch: 0.31 });

    // Unrecoverable spot falls back to valid spawn when provided, else returns 'failed'
    const recSpawn = recoverSafePose(worldOff, -200, -200, 0.5, 0.1, sampleGround, spawnOff);
    expect(recSpawn.status).toBe('spawn');
    expect(recSpawn.x).toBeCloseTo(spawnOff.x, 4);
    const recFail = recoverSafePose(worldOff, -200, -200, 0.5, 0.1, sampleGround, {
      x: -200, z: -200, yaw: 0, pitch: 0, valid: false,
    });
    expect(recFail.status).toBe('failed');
  });

  it('keeps all three gate studies strictly isolated and inert while Pilot is OFF', async () => {
    const scene = await parseShippedGlb();
    const state = buildCampusState(scene);
    const sampleGround = makeGroundSampler(state.rootById);
    const g0 = state.rootById.get('G0')!;
    const snapshot = new Map<THREE.Mesh, Float32Array>();
    g0.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        snapshot.set(o, new Float32Array(o.geometry.attributes.position.array as Float32Array));
      }
    });

    const threeScene = new THREE.Scene();
    threeScene.add(scene);
    const fakeRenderer = { shadowMap: { autoUpdate: true, needsUpdate: false, enabled: false } } as unknown as THREE.WebGLRenderer;
    const sun = new THREE.DirectionalLight();
    const fakeLighting = {
      hemi: new THREE.HemisphereLight(),
      sun,
      fill: new THREE.DirectionalLight(),
      setPreset: () => {},
      getPreset: () => 'conservative' as const,
    };
    const boothDeltas: number[] = [];
    const pilot = createEntrancePilot(threeScene, fakeRenderer, fakeLighting, state, sampleGround, (d) => {
      boothDeltas.push(d);
      return true;
    });

    // All three study mutations while Pilot is OFF must be no-ops
    expect(pilot.isEnabled()).toBe(false);
    expect(pilot.setGateStudy({ boothForward: true })).toEqual({ boothForward: false, leftRise: false, leftDepth: false });
    expect(pilot.setGateStudy({ leftRise: true })).toEqual({ boothForward: false, leftRise: false, leftDepth: false });
    expect(pilot.setGateStudy({ leftDepth: true })).toEqual({ boothForward: false, leftRise: false, leftDepth: false });
    expect(pilot.setGateStudy({ boothForward: true, leftRise: true, leftDepth: true })).toEqual({
      boothForward: false, leftRise: false, leftDepth: false,
    });
    expect(boothDeltas).toEqual([]);
    expect(pilot.getStats().gateStudyDeltasM).toEqual({
      boothForwardM: 0, leftRiseM: 0, rightRiseM: 0, leftDepthM: 0,
    });

    // Bit-exact verification that no G0 vertex moved while Pilot was OFF
    for (const [mesh, base] of snapshot.entries()) {
      const cur = mesh.geometry.attributes.position.array as Float32Array;
      for (let i = 0; i < base.length; i++) {
        expect(cur[i]).toBe(base[i]);
      }
    }
  });
});
