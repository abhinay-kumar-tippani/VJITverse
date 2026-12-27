import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  K_EAST_DOOR_LOCAL_Z,
  K_EAST_WINDOW_LOCAL_Z,
  K_TRUSS_LOCAL_Z,
  R7_SOUTH_LEDGE_YS,
  R7_WORKSHOP_BACK_Z,
  R7_WORKSHOP_SIGN_WORLD_POS,
  R7_WORKSHOP_STAIR_FRONT_Z,
  R7_WORKSHOP_UPPER_SLAB_YS,
  createBktPilot,
} from '../src/pilot-bkt';
import { installCampusDetails } from '../src/campus-details';
import { createPlazaPilot } from '../src/pilot-plaza';
import { createWingsPilot } from '../src/pilot-wings';
import { canPlaceOutside } from '../src/scene';
import { createEntrancePilot } from '../src/pilot';
import {
  applyAtomicPilotToggle,
  collectPilotGroundMeshes,
  createGroundSampler,
} from '../src/scene';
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
import { resolveAnchors } from '../src/anchors';
import { createLightingRig } from '../src/lighting';

const glbPath = path.resolve(__dirname, '../../assets/r05/VJITverse-Miniature.glb');
const registerPath = path.resolve(__dirname, '../../campus/r05.json');
const register = JSON.parse(fs.readFileSync(registerPath, 'utf8')) as CampusRegister;
let rawGlbBuffer: ArrayBuffer;

function ensureStubCanvas() {
  const g = globalThis as Record<string, unknown>;
  if (g.document) return;
  const noop = () => {};
  const grad = { addColorStop: noop };
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    fillRect: noop,
    strokeRect: noop,
    clearRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    arc: noop,
    ellipse: noop,
    stroke: noop,
    fill: noop,
    fillText: noop,
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
    putImageData: noop,
    getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
  };
  g.document = {
    createElement: (tag: string) => {
      if (tag === 'canvas') {
        return { width: 0, height: 0, getContext: () => ctx };
      }
      return {};
    },
  };
}

function makeBaselineGroundSampler(rootById: Map<string, THREE.Object3D>) {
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

function makeProductionSampler(
  rootById: Map<string, THREE.Object3D>,
  isPilotEnabled: () => boolean,
  extraWalkable: () => THREE.Object3D[]
) {
  const baselineMeshes: THREE.Object3D[] = [];
  for (const id of ['BASE', 'PATH']) {
    const obj = rootById.get(id);
    if (obj) baselineMeshes.push(obj);
  }
  const pilotExtraMeshes = collectPilotGroundMeshes(rootById);
  return createGroundSampler(baselineMeshes, pilotExtraMeshes, isPilotEnabled, extraWalkable);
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
  ensureStubCanvas();

  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    new GLTFLoader().parse(rawGlbBuffer.slice(0), '', resolve, reject);
  });
  gltf.scene.updateMatrixWorld(true);
  return gltf.scene;
}

describe('Stage 08a.1 (08-BKT) — Review Corrections', () => {
  beforeAll(() => {
    const buf = fs.readFileSync(glbPath);
    rawGlbBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  });

  it('retains reviewed details, outdoor anchors and ground during eight optional pilot toggles', async () => {
    const root = await parseShippedGlb();
    const campus = buildCampusState(root);
    const scene = new THREE.Scene();
    scene.add(root);
    const renderer = {
      shadowMap: { autoUpdate: true, needsUpdate: false, enabled: false, type: THREE.PCFSoftShadowMap },
      setPixelRatio() {},
    } as unknown as THREE.WebGLRenderer;
    const lighting = createLightingRig(scene, renderer, 'conservative');
    const details = installCampusDetails(campus);
    scene.add(details.cover);
    const roots = campus.rootById;
    const pilotMeshes = collectPilotGroundMeshes(roots);
    const bkt = createBktPilot(scene, campus);
    const wings = createWingsPilot(scene, campus);
    const plaza = createPlazaPilot(campus);
    const ground = createGroundSampler(
      [roots.get('BASE')!, roots.get('PATH')!, ...details.ground],
      pilotMeshes,
      () => true,
      () => [...bkt.getWalkableSurfaces(), ...wings.getWalkableSurfaces()]
    );
    const pilot = createEntrancePilot(scene, renderer, lighting, campus, ground);
    bkt.setEnabled(true);
    bkt.setVariants({ courtPaintVariant: true });
    wings.setEnabled(true);
    plaza.setEnabled(true);
    scene.updateMatrixWorld(true);
    const world = () =>
      buildCollisionWorld(campus, {
        includeBktPilotColliders: true,
        includeWingsPilotColliders: true,
        includePlazaPilotColliders: true,
      });
    const count = world().colliders.length;
    try {
      const anchors = resolveAnchors(campus, { collisionWorld: world(), sampleGround: ground });
      expect(anchors).toHaveLength(23);
      for (const anchor of anchors) {
        if (anchor.relatedPlaceId) continue;
        for (const choice of anchor.gateChoices ?? [anchor]) {
          expect(choice.approachValid, anchor.id).toBe(true);
          const [x, z] = choice.approachWorldXZ!;
          expect(canPlaceOutside(world(), ground, x, z, 0, 0), anchor.id).toBe(true);
        }
      }
      const signs = [
        'K____VJIT__CANTEEN__type',
        'K____VJIT__CANTEEN__type001',
        'vj_08a_r7_workshop_sign',
        'Health doorway',
        'vj_08a_t_court_variant',
      ];
      for (let n = 0; n <= 8; n++) {
        if (n) pilot.setEnabled(n % 2 === 1);
        expect(pilot.isEnabled()).toBe(n % 2 === 1);
        expect(world().colliders).toHaveLength(count);
        const visible: string[] = [];
        scene.traverseVisible((o) => visible.push(o.name));
        for (const name of signs)
          expect(
            visible.filter((v) => v === name),
            name
          ).toHaveLength(1);
        expect(visible).not.toContain('K____VJIT___CANTEEN__type');
        expect(visible).not.toContain('K____Removable_sheet_roof_4');
        expect(bkt.getVariants().courtPaintVariant).toBe(true);
        expect(canPlaceOutside(world(), ground, 26.71, -25, 0, 0)).toBe(false);
      }
    } finally {
      pilot.dispose();
      wings.dispose();
      plaza.dispose();
      bkt.dispose();
      details.dispose();
    }
    expect(roots.get('K')!.getObjectByName('K____VJIT___CANTEEN__type')!.visible).toBe(true);
    expect(scene.getObjectByName('Health doorway')).toBeUndefined();
  }, 30000);

  it('FIX 1: places Engineering Workshop frontage & sign on R7 lane-facing north wall with unobstructed LOS from K–T lane', async () => {
    const sceneRoot = await parseShippedGlb();
    const campus = buildCampusState(sceneRoot);
    const scene = new THREE.Scene();
    scene.add(sceneRoot);

    const bkt = createBktPilot(scene, campus);
    bkt.setEnabled(true);
    scene.updateMatrixWorld(true);

    // Three-tier K-T clearance reporting (model estimates, not surveyed)
    const kBox = new THREE.Box3().setFromObject(campus.rootById.get('K')!);
    const tBox = new THREE.Box3().setFromObject(campus.rootById.get('T')!);
    const r7Box = new THREE.Box3().setFromObject(campus.rootById.get('R7')!);
    const q2Box = new THREE.Box3().setFromObject(campus.rootById.get('Q2')!);
    expect(tBox.min.x - kBox.max.x).toBeCloseTo(8.778, 2); // full bounds incl. VJIT CANTEEN sign
    expect(q2Box.intersectsBox(tBox)).toBe(false);
    expect(q2Box.max.z).toBeLessThan(tBox.min.z);

    // Facing B from K-T lane (+Z), T (+X) is LEFT, K (-X) is RIGHT.
    const kCenter = kBox.getCenter(new THREE.Vector3());
    const tCenter = tBox.getCenter(new THREE.Vector3());
    const r7Center = r7Box.getCenter(new THREE.Vector3());
    expect(kCenter.z).toBeLessThan(r7Center.z);
    expect(tCenter.x).toBeGreaterThan(kCenter.x);

    // Workshop sign sits on north lane-facing wall (NOT on east avenue canopy [20.19, 3.12, -96.5]).
    const sign = campus.rootById.get('R7')!.getObjectByName('vj_08a_r7_workshop_sign')!;
    const signBox = new THREE.Box3().setFromObject(sign);
    const signCenter = signBox.getCenter(new THREE.Vector3());
    expect(signCenter.x).toBeCloseTo(R7_WORKSHOP_SIGN_WORLD_POS[0], 1);
    expect(signCenter.y).toBeCloseTo(R7_WORKSHOP_SIGN_WORLD_POS[1], 1);
    expect(signCenter.z).toBeCloseTo(R7_WORKSHOP_SIGN_WORLD_POS[2], 1);
    expect(signCenter.x).toBeLessThan(5); // nowhere near east avenue canopy X=20.19

    // Line-of-sight rays from both Astra test origins hit the workshop sign directly first (no R7 glazing first).
    const rc = new THREE.Raycaster();
    for (const [ox, oz] of [[-0.25, -120], [2.5, -120]] as const) {
      const origin = new THREE.Vector3(ox, 1.7, oz);
      const dir = new THREE.Vector3().subVectors(signCenter, origin).normalize();
      rc.set(origin, dir);
      const hits = rc.intersectObject(sceneRoot, true);
      expect(hits.length, `LOS hit from (${ox},${oz})`).toBeGreaterThan(0);
      expect(hits[0].object.name, `First hit from (${ox},${oz}) must be workshop sign`).toBe(
        'vj_08a_r7_workshop_sign'
      );
    }

    // No workshop railing left on the east avenue-facing B BLOCK canopy (X > 18, Z in [-100..-93]).
    const rails = campus.rootById.get('R7')!.getObjectByName('vj_08a_r7_railings') as THREE.InstancedMesh;
    const m = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    for (let i = 0; i < rails.count; i++) {
      rails.getMatrixAt(i, m);
      pos.setFromMatrixPosition(m).applyMatrix4(rails.matrixWorld);
      const onEastCanopy = pos.x > 18.0 && pos.z > -100.0 && pos.z < -93.0;
      expect(onEastCanopy, `Unexpected railing instance on east canopy at ${pos.toArray()}`).toBe(false);
    }

    // R7 north workshop stairs clear canteen-junction walking line Z = -104.55.
    const steps = campus.rootById.get('R7')!.getObjectByName('vj_08a_r7_ws_steps')!;
    const stepsBox = new THREE.Box3().setFromObject(steps);
    expect(stepsBox.min.z).toBeGreaterThan(-104.1);
    expect(stepsBox.min.y).toBeCloseTo(0.0, 2);

    bkt.dispose();
  });

  it('FIX 2: protects both basketball hoop posts & R7 east canopy columns and grounds player cleanly on court & variant surfaces', async () => {
    const sceneRoot = await parseShippedGlb();
    const campus = buildCampusState(sceneRoot);
    const scene = new THREE.Scene();
    scene.add(sceneRoot);
    const bkt = createBktPilot(scene, campus);

    // Baseline (Pilot OFF): ground sampler at court centre uses BASE/PATH only (~0.031 m).
    const baseSample = makeBaselineGroundSampler(campus.rootById);
    const baseWorld = buildCollisionWorld(campus, { includeBktPilotColliders: false });
    expect(baseSample(14.0, -132.5)).toBeLessThan(0.1);

    // Pilot ON: basketball hoop posts & R7 east canopy columns have transform-aware colliders.
    bkt.setEnabled(true);
    const pilotSample = makeProductionSampler(
      campus.rootById,
      () => bkt.isEnabled(),
      () => bkt.getWalkableSurfaces()
    );
    const pilotWorld = buildCollisionWorld(campus, { includeBktPilotColliders: true });

    // Court center grounding: both schemes use the original pitch at 0.259 m
    expect(pilotSample(14.0, -132.5)!).toBeGreaterThan(0.24);
    expect(pilotSample(14.0, -132.5)!).toBeLessThan(0.31);
    bkt.setVariants({ courtPaintVariant: true });
    expect(pilotSample(14.0, -132.5)!).toBeCloseTo(0.259, 2);
    bkt.setVariants({ courtPaintVariant: false });

    // Non-walkable high hoop geometry/backboards are never returned as walkable ground (<= 0.72 m cap)
    expect(pilotSample(14.0, -119.0)!).toBeLessThan(0.4);
    // R7 east steps are walkable and elevated cleanly
    expect(pilotSample(18.2, -96.5)!).toBeGreaterThan(0.12);
    expect(pilotSample(17.2, -96.5)!).toBeGreaterThan(0.5);

    // Both basketball hoop posts block approach from all 4 cardinal directions
    for (const [label, px, pz] of [
      ['south post', 14.0, -117.75],
      ['north post', 14.0, -147.25],
    ] as const) {
      expect(isPositionWalkable(pilotWorld, px, pz, pilotSample), `${label} interior`).toBe(false);
      for (const [dir, sx, sz, dx, dz] of [
        ['from N', px, pz - 2.0, 0, 2.0],
        ['from S', px, pz + 2.0, 0, -2.0],
        ['from W', px - 2.0, pz, 2.0, 0],
        ['from E', px + 2.0, pz, -2.0, 0],
      ] as const) {
        if (!isPositionWalkable(pilotWorld, sx, sz, pilotSample)) continue;
        const res = resolveMove(pilotWorld, sx, sz, dx, dz, pilotSample);
        expect(res.blocked, `${label} ${dir}`).toBe(true);
      }
    }

    // Both R7 east canopy columns block walking, while doorway center (19.56, -96.5) stays open
    expect(isPositionWalkable(pilotWorld, 19.56, -93.83, pilotSample)).toBe(false);
    expect(isPositionWalkable(pilotWorld, 19.56, -99.17, pilotSample)).toBe(false);
    expect(isPositionWalkable(pilotWorld, 19.56, -96.5, pilotSample)).toBe(true);

    // Walking across court & entering/leaving from the K-T lane stays unobstructed
    let cur = { x: 2.0, z: -132.5 };
    for (let x = 2.5; x <= 20.0; x += 0.5) {
      const n = resolveMove(pilotWorld, cur.x, cur.z, x - cur.x, 0, pilotSample);
      expect(n.blocked, `court crossing x=${x}`).toBe(false);
      cur = { x: n.x, z: n.z };
    }

    // Continuous K-T pedestrian lane walk + canteen junction past workshop steps (Z = -104.55)
    for (const laneX of [-0.25, 2.5]) {
      let p = { x: laneX, z: -104.55 };
      for (let z = -104.8; z >= -151.0; z -= 0.25) {
        const n = resolveMove(pilotWorld, p.x, p.z, laneX - p.x, z - p.z, pilotSample);
        expect(n.blocked, `laneX=${laneX} z=${z}`).toBe(false);
        p = { x: n.x, z: n.z };
      }
      for (let z = -150.75; z <= -104.55; z += 0.25) {
        const n = resolveMove(pilotWorld, p.x, p.z, laneX - p.x, z - p.z, pilotSample);
        expect(n.blocked, `rev laneX=${laneX} z=${z}`).toBe(false);
        p = { x: n.x, z: n.z };
      }
    }

    // Base world remains unaffected (pilot rollback restores no-post baseline)
    expect(baseWorld.colliders.some((c) => c.label.includes('hoop post'))).toBe(false);
    expect(pilotWorld.colliders.some((c) => c.label.includes('hoop post'))).toBe(true);

    const anchors = resolveAnchors(campus, { collisionWorld: pilotWorld, sampleGround: pilotSample });
    for (const id of ['R7', 'K', 'T', 'Q2']) {
      expect(anchors.find((a) => a.id === id)?.approachValid).toBe(true);
    }

    bkt.dispose();
  });

  it('FIX 3: grounds every railing, stair nosing, ceiling fan downrod, and workshop stair with zero unsupported gaps', async () => {
    const sceneRoot = await parseShippedGlb();
    const campus = buildCampusState(sceneRoot);
    const scene = new THREE.Scene();
    scene.add(sceneRoot);
    const bkt = createBktPilot(scene, campus);
    bkt.setEnabled(true);
    scene.updateMatrixWorld(true);

    const r7Root = campus.rootById.get('R7')!;
    const rails = r7Root.getObjectByName('vj_08a_r7_railings') as THREE.InstancedMesh;
    const rc = new THREE.Raycaster();
    const m = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const quat = new THREE.Quaternion();

    // Verify Astra's two east canopy side-rail coordinates have zero floating pilot railings.
    for (const [tx, tz] of [[18.4, -99.35], [18.4, -93.65]] as const) {
      let near = 0;
      for (let i = 0; i < rails.count; i++) {
        rails.getMatrixAt(i, m);
        m.decompose(pos, quat, scale);
        pos.applyMatrix4(rails.matrixWorld);
        if (Math.hypot(pos.x - tx, pos.z - tz) < 1.5 && pos.y > 3.5) near++;
      }
      expect(near, `No floating east-canopy rail near (${tx},${tz})`).toBe(0);
    }

    // Collect every vertical baluster (height > 0.5 m) and verify downward raycast hits solid support within 0.02 m.
    const supportMeshes: THREE.Object3D[] = [];
    r7Root.traverse((o) => {
      if (o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh) && o.name !== 'vj_08a_r7_workshop_sign') {
        supportMeshes.push(o);
      }
    });
    let checkedBalusters = 0;
    const barDir = new THREE.Vector3();
    for (let i = 0; i < rails.count; i++) {
      rails.getMatrixAt(i, m);
      m.decompose(pos, quat, scale);
      barDir.set(0, 1, 0).applyQuaternion(quat);
      if (Math.abs(barDir.y) < 0.9 || scale.y < 0.5) continue; // only vertical balusters (skip rotated horizontal rails)
      const wp = pos.clone().applyMatrix4(rails.matrixWorld);
      const bottomY = wp.y - scale.y * 0.5;
      rc.set(new THREE.Vector3(wp.x, bottomY + 0.08, wp.z), new THREE.Vector3(0, -1, 0));
      const hits = rc.intersectObjects(supportMeshes, false);
      expect(hits.length, `Support missing beneath baluster at (${wp.x.toFixed(2)}, ${bottomY.toFixed(2)}, ${wp.z.toFixed(2)})`).toBeGreaterThan(0);
      const gap = bottomY - hits[0].point.y;
      expect(
        Math.abs(gap),
        `Gap ${gap.toFixed(4)}m beneath baluster at (${wp.x.toFixed(2)}, bottomY=${bottomY.toFixed(3)}, ${wp.z.toFixed(2)}) hit ${hits[0].object.name} at y=${hits[0].point.y.toFixed(3)}`
      ).toBeLessThanOrEqual(0.02);
      checkedBalusters++;
    }
    expect(checkedBalusters).toBeGreaterThan(60);

    // Check R7 east stair nosings rest flush (<= 0.02 m) on actual step treads
    const nosings = r7Root.getObjectByName('vj_08a_r7_step_nosings') as THREE.InstancedMesh;
    for (let i = 0; i < nosings.count; i++) {
      nosings.getMatrixAt(i, m);
      m.decompose(pos, quat, scale);
      const wp = pos.clone().applyMatrix4(nosings.matrixWorld);
      const bottomY = wp.y - scale.y * 0.5;
      rc.set(new THREE.Vector3(wp.x, bottomY + 0.08, wp.z), new THREE.Vector3(0, -1, 0));
      const hits = rc.intersectObjects(supportMeshes, false);
      expect(hits.length).toBeGreaterThan(0);
      expect(Math.abs(bottomY - hits[0].point.y)).toBeLessThanOrEqual(0.02);
    }

    // Check K ceiling fan downrods reach tie chord height Y = 4.22 (0.000 m gap)
    const kRoot = campus.rootById.get('K')!;
    const fanRods = kRoot.getObjectByName('vj_08a_k_fan_rods') as THREE.InstancedMesh;
    let rodsChecked = 0;
    for (let i = 0; i < fanRods.count; i++) {
      fanRods.getMatrixAt(i, m);
      m.decompose(pos, quat, scale);
      if (scale.y < 0.4) continue; // skip motor hub cylinders
      const topY = pos.y + scale.y * 0.5;
      expect(Math.abs(topY - 4.22)).toBeLessThanOrEqual(0.01);
      rodsChecked++;
    }
    expect(rodsChecked).toBe(10);

    // Confirm known south ledge & workshop slab arrays remain intact
    expect(R7_SOUTH_LEDGE_YS.length).toBe(4);
    expect(R7_WORKSHOP_UPPER_SLAB_YS.length).toBe(4);

    bkt.dispose();
  });

  it('FIX 4 & 5: enforces atomic Pilot OFF rejection rollback, distinguishes allocated vs active triangles, and isolates OFF mode', async () => {
    const sceneRoot = await parseShippedGlb();
    const campus = buildCampusState(sceneRoot);
    const scene = new THREE.Scene();
    scene.add(sceneRoot);
    const g0 = campus.rootById.get('G0')!;
    const r8 = campus.rootById.get('R8')!;
    const q2 = campus.rootById.get('Q2')!;
    const origMats = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
    for (const root of [campus.rootById.get('R7')!, campus.rootById.get('K')!, campus.rootById.get('T')!, q2, g0, r8]) {
      root.traverse((o) => {
        if (o instanceof THREE.Mesh) origMats.set(o, o.material);
      });
    }

    const fakeRenderer = {
      shadowMap: { autoUpdate: true, needsUpdate: false, enabled: false, type: THREE.PCFSoftShadowMap },
      setPixelRatio() {},
    } as unknown as THREE.WebGLRenderer;
    const lighting = createLightingRig(scene, fakeRenderer, 'conservative');
    let rejectBoothDelta = false;
    const pilot = createEntrancePilot(
      scene,
      fakeRenderer,
      lighting,
      campus,
      () => 0,
      () => !rejectBoothDelta
    );
    const bkt = createBktPilot(scene, campus);

    // Isolated while OFF
    expect(bkt.setVariants({ courtPaintVariant: true })).toEqual({
      courtPaintVariant: false,
    });
    expect(bkt.getStats().built).toBe(false);
    expect(bkt.getStats().activeTriangles).toBe(0);

    // Enable both atomically
    expect(applyAtomicPilotToggle(true, pilot, bkt)).toBe(true);
    expect(pilot.isEnabled()).toBe(true);
    expect(bkt.isEnabled()).toBe(true);
    const offVarStats = bkt.getStats();
    expect(offVarStats.variantsOffTriangles).toBeGreaterThan(0);
    expect(offVarStats.variantsOnTriangles).toBeGreaterThan(offVarStats.variantsOffTriangles);
    expect(offVarStats.allocatedTriangles).toBe(offVarStats.variantsOnTriangles);
    expect(offVarStats.activeTriangles).toBe(offVarStats.variantsOffTriangles);
    expect(offVarStats.kTrussBayCount).toBe(K_TRUSS_LOCAL_Z.length);
    expect(offVarStats.kShutterHousings).toBe(K_EAST_DOOR_LOCAL_Z.length);
    expect(offVarStats.kWindowGrilles).toBe(K_EAST_WINDOW_LOCAL_Z.length);

    // Turn on booth study & the court paint variant
    pilot.setGateStudy({ boothForward: true });
    bkt.setVariants({ courtPaintVariant: true });
    expect(bkt.getStats().activeTriangles).toBe(offVarStats.variantsOnTriangles);

    // Force booth recovery rejection on Pilot OFF -> BOTH modules must stay ON with ALL selections preserved!
    rejectBoothDelta = true;
    expect(applyAtomicPilotToggle(false, pilot, bkt)).toBe(false);
    expect(pilot.isEnabled()).toBe(true);
    expect(bkt.isEnabled()).toBe(true);
    expect(pilot.getGateStudy().boothForward).toBe(true);
    expect(bkt.getVariants()).toEqual({ courtPaintVariant: true });
    expect(bkt.getStats().activeTriangles).toBe(offVarStats.variantsOnTriangles);

    // Allow deactivation -> BOTH clear cleanly, activeTriangles = 0, original materials restored
    rejectBoothDelta = false;
    expect(applyAtomicPilotToggle(false, pilot, bkt)).toBe(true);
    expect(pilot.isEnabled()).toBe(false);
    expect(bkt.isEnabled()).toBe(false);
    expect(pilot.getGateStudy()).toEqual({ boothForward: false, leftRise: false, leftDepth: false });
    expect(bkt.getVariants()).toEqual({ courtPaintVariant: false });
    expect(bkt.getStats().activeTriangles).toBe(0);
    for (const [mesh, mat] of origMats.entries()) {
      expect(mesh.material).toBe(mat);
    }

    bkt.dispose();
    pilot.dispose();
  });

  it('Stage 08a.2: workshop visibility, pier/rear collisions, activation recovery, and HEAD OFF ground parity', async () => {
    const sceneRoot = await parseShippedGlb();
    const campus = buildCampusState(sceneRoot);
    const scene = new THREE.Scene();
    scene.add(sceneRoot);
    const bkt = createBktPilot(scene, campus);
    const r7Root = campus.rootById.get('R7')!;

    // Use the exact production ground sampler and baseline HEAD sampler.
    const headSample = makeBaselineGroundSampler(campus.rootById);
    const prodSample = makeProductionSampler(
      campus.rootById,
      () => bkt.isEnabled(),
      () => bkt.getWalkableSurfaces()
    );

    // 1. BASE/PATH parity at Astra's regression coordinate (X=20.45, Z=-41 -> -39) in Pilot OFF.
    const offWorld = buildCollisionWorld(campus, { includeBktPilotColliders: false });
    expect(headSample(20.45, -40.0)).toBeGreaterThan(4.0);
    expect(prodSample(20.45, -40.0)).toBeCloseTo(headSample(20.45, -40.0)!, 4);
    expect(prodSample(14.0, -132.5)).toBeCloseTo(headSample(14.0, -132.5)!, 4);
    expect(prodSample(14.0, -132.5)!).toBeLessThan(0.1);
    const offRegMove = resolveMove(offWorld, 20.45, -41.0, 0, 2.0, prodSample);
    expect(offRegMove.blocked, 'Pilot OFF must block PATH pole at (20.45,-40)').toBe(true);
    expect(offRegMove.z).toBeLessThan(-40.0);
    // Workshop colliders absent in Pilot OFF
    expect(offWorld.colliders.some((c) => c.label.includes('workshop'))).toBe(false);

    // 2. Enable Pilot ON: verify PATH pole remains blocked even when pilot ground meshes are active.
    bkt.setEnabled(true);
    scene.updateMatrixWorld(true);
    const onWorld = buildCollisionWorld(campus, { includeBktPilotColliders: true });
    expect(prodSample(20.45, -40.0)).toBeCloseTo(headSample(20.45, -40.0)!, 4);
    const onRegMove = resolveMove(onWorld, 20.45, -41.0, 0, 2.0, prodSample);
    expect(onRegMove.blocked, 'Pilot ON must still block PATH pole at (20.45,-40)').toBe(true);
    expect(onRegMove.z).toBeLessThan(-40.0);
    // Court & variant grounding still work with production sampler
    expect(prodSample(14.0, -132.5)!).toBeGreaterThan(0.24);
    expect(prodSample(14.0, -132.5)!).toBeLessThan(0.31);
    bkt.setVariants({ courtPaintVariant: true });
    expect(prodSample(14.0, -132.5)!).toBeCloseTo(0.259, 2);
    bkt.setVariants({ courtPaintVariant: false });

    // 3. Visible workshop stair flight, illuminated landing window (viewer's LEFT / +X), and brown door (viewer's RIGHT / -X).
    const wsBack = r7Root.getObjectByName('vj_08a_r7_ws_back')!;
    const wsBackBox = new THREE.Box3().setFromObject(wsBack);
    const signCenter = new THREE.Box3()
      .setFromObject(r7Root.getObjectByName('vj_08a_r7_workshop_sign')!)
      .getCenter(new THREE.Vector3());
    const winMesh = r7Root.getObjectByName('vj_08a_r7_ws_landing_win')!;
    const winBox = new THREE.Box3().setFromObject(winMesh);
    const winCenter = winBox.getCenter(new THREE.Vector3());
    const doorMesh = r7Root.getObjectByName('vj_08a_r7_ws_door')!;
    const doorCenter = new THREE.Box3().setFromObject(doorMesh).getCenter(new THREE.Vector3());
    const midStep = r7Root.getObjectByName('vj_08a_r7_ws_istep_3')!;
    const midStepBox = new THREE.Box3().setFromObject(midStep);
    const midStepCenter = midStepBox.getCenter(new THREE.Vector3());

    // Strictly in front (north, smaller Z) of opaque ws_back plane
    expect(winBox.max.z).toBeLessThan(wsBackBox.min.z + 0.001);
    for (let i = 0; i < 6; i++) {
      const sb = new THREE.Box3().setFromObject(r7Root.getObjectByName(`vj_08a_r7_ws_istep_${i}`)!);
      expect(sb.max.z, `istep_${i} must sit north of ws_back`).toBeLessThan(wsBackBox.min.z + 0.001);
    }
    // Facing +Z from K-T lane: stairs & window on viewer's LEFT (+X > signX); door on viewer's RIGHT (-X < signX)
    expect(winCenter.x).toBeGreaterThan(signCenter.x);
    expect(midStepCenter.x).toBeGreaterThan(signCenter.x);
    expect(doorCenter.x).toBeLessThan(signCenter.x);

    // Raycast visibility from all 4 lane positions (X = -0.25 and +2.50, Z = -120 and -110)
    const rc = new THREE.Raycaster();
    for (const [ox, oz] of [[-0.25, -120], [-0.25, -110], [2.5, -120], [2.5, -110]] as const) {
      const origin = new THREE.Vector3(ox, 1.7, oz);
      rc.set(origin, new THREE.Vector3().subVectors(winCenter, origin).normalize());
      const winHits = rc.intersectObject(sceneRoot, true);
      expect(winHits.length, `landing win hit from (${ox},${oz})`).toBeGreaterThan(0);
      expect(winHits[0].object.name, `landing win first hit from (${ox},${oz})`).toBe('vj_08a_r7_ws_landing_win');

      rc.set(origin, new THREE.Vector3(midStepCenter.x, 1.25, midStepBox.min.z + 0.01).sub(origin).normalize());
      const stairHits = rc.intersectObject(sceneRoot, true);
      expect(stairHits.length, `stair hit from (${ox},${oz})`).toBeGreaterThan(0);
      expect(
        stairHits[0].object.name.startsWith('vj_08a_r7_ws_istep'),
        `stair first hit from (${ox},${oz}) got ${stairHits[0].object.name}`
      ).toBe(true);
    }
    // Brown door (or its mounted pull handle) directly visible on viewer's right from (-0.25, -110) and (2.5, -110)
    for (const [ox, oz] of [[-0.25, -110], [2.5, -110]] as const) {
      const origin = new THREE.Vector3(ox, 1.5, oz);
      rc.set(origin, new THREE.Vector3().subVectors(doorCenter, origin).normalize());
      const doorHits = rc.intersectObject(sceneRoot, true);
      expect(doorHits.length, `door hit from (${ox},${oz})`).toBeGreaterThan(0);
      expect(
        doorHits[0].object.name.startsWith('vj_08a_r7_ws_door'),
        `door first hit from (${ox},${oz}) got ${doorHits[0].object.name}`
      ).toBe(true);
    }
    // No R05 glazing bleed-through inside the bay across ground level
    for (const tx of [-2.2, -1.2, -0.25, 0.8, 1.8]) {
      const origin = new THREE.Vector3(-0.25, 2.0, -110);
      rc.set(origin, new THREE.Vector3(tx, 2.0, -102.18).sub(origin).normalize());
      const hits = rc.intersectObject(sceneRoot, true);
      expect(hits.length).toBeGreaterThan(0);
      expect(
        hits[0].object.name.startsWith('vj_08a_r7_ws_'),
        `R05 bleed-through at x=${tx}: hit ${hits[0].object.name}`
      ).toBe(true);
    }

    // 4. Workshop pier collisions at Astra's exact reproduction coordinates + diagonal sliding
    for (const [label, px, pz] of [
      ['west pier', -2.8, -103.0],
      ['east pier', 2.3, -103.0],
    ] as const) {
      expect(isPositionWalkable(onWorld, px, pz, prodSample), `${label} interior blocked`).toBe(false);
    }
    const pierWApproach = resolveMove(onWorld, -2.8, -104.55, 0, 2.0, prodSample);
    expect(pierWApproach.blocked).toBe(true);
    expect(pierWApproach.z).toBeLessThanOrEqual(-103.96);
    const pierEApproach = resolveMove(onWorld, 2.3, -104.55, 0, 2.0, prodSample);
    expect(pierEApproach.blocked).toBe(true);
    expect(pierEApproach.z).toBeLessThanOrEqual(-103.96);
    // Diagonal slide along west pier keeps player moving westward without penetrating pier
    const diagSlide = resolveMove(onWorld, -2.8, -104.05, -0.8, 1.0, prodSample);
    expect(diagSlide.blocked).toBe(true);
    expect(diagSlide.x).toBeLessThan(-2.95);

    // 5. Rear wall stopping distance (0.45 m player radius from stair front -103.00 -> stops <= -103.45)
    const stairWalk = resolveMove(onWorld, -0.25, -104.55, 0, 3.0, prodSample);
    expect(stairWalk.blocked).toBe(true);
    const wsBackWorldZ = -96.5 + R7_WORKSHOP_BACK_Z; // -102.42
    const stairFrontWorldZ = -96.5 + R7_WORKSHOP_STAIR_FRONT_Z; // -103.00
    expect(stairWalk.z).toBeLessThanOrEqual(stairFrontWorldZ - 0.44);
    expect(wsBackWorldZ - stairWalk.z).toBeGreaterThanOrEqual(1.0); // >> 0.20 m camera near plane
    expect(prodSample(-0.25, -103.62)!).toBeGreaterThan(0.14); // exterior steps accessible & grounded

    // Cross-junction Z = -104.55 remains fully walkable across the entire workshop frontage
    let jx = -5.0;
    for (let x = -4.5; x <= 5.0; x += 0.5) {
      const m = resolveMove(onWorld, jx, -104.55, x - jx, 0, prodSample);
      expect(m.blocked, `junction x=${x}`).toBe(false);
      jx = m.x;
    }

    // 6. Safe recovery when activating Pilot inside newly blocked workshop piers or rear bay + clean rollback
    const fallbackSpawn = { x: 33.2, z: 4.0, yaw: 0, pitch: 0.08, valid: true };
    for (const [tx, tz] of [[-2.8, -103.0], [2.3, -103.0], [-0.25, -102.7]] as const) {
      const rec = recoverSafePose(onWorld, tx, tz, 1.2, 0.1, prodSample, fallbackSpawn);
      expect(rec.status, `recover from (${tx},${tz})`).toBe('nearest');
      expect(rec.yaw).toBeCloseTo(1.2, 5);
      expect(rec.pitch).toBeCloseTo(0.1, 5);
      expect(isPositionWalkable(onWorld, rec.x, rec.z, prodSample)).toBe(true);
    }

    // Disabling Pilot removes workshop colliders cleanly
    bkt.setEnabled(false);
    const rolledWorld = buildCollisionWorld(campus, { includeBktPilotColliders: false });
    expect(rolledWorld.colliders.some((c) => c.label.includes('workshop'))).toBe(false);
    expect(prodSample(20.45, -40.0)).toBeCloseTo(headSample(20.45, -40.0)!, 4);

    bkt.dispose();
  });
});
