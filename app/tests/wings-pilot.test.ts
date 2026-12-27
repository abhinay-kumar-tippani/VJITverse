import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  CampusRegister,
  CampusState,
  applyCampusOverrides,
  indexCampusRoots,
} from '../src/campus';
import {
  buildCollisionWorld,
  isPositionWalkable,
  recoverSafePose,
  resolveMove,
} from '../src/collision';
import { resolveAnchors } from '../src/anchors';
import { createLightingRig } from '../src/lighting';
import { createEntrancePilot } from '../src/pilot';
import { createBktPilot } from '../src/pilot-bkt';
import { createPlazaPilot } from '../src/pilot-plaza';
import { createWingsPilot } from '../src/pilot-wings';
import {
  applyAtomicPilotToggle,
  collectPilotGroundMeshes,
  createGroundSampler,
} from '../src/scene';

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
    createImageData: (w: number, h: number) => ({
      data: new Uint8ClampedArray(w * h * 4),
      width: w,
      height: h,
    }),
    putImageData: noop,
    getImageData: (_x: number, _y: number, w: number, h: number) => ({
      data: new Uint8ClampedArray(w * h * 4),
      width: w,
      height: h,
    }),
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

describe('Stage 08b (08-WINGS) — Academic Wings & Central Portico', () => {
  beforeAll(() => {
    const buf = fs.readFileSync(glbPath);
    rawGlbBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  });

  it('fits shared wing bay module independently to S and N, places C/P signage and emblems, and switches S filmed/P22 reversibly', async () => {
    const sceneRoot = await parseShippedGlb();
    const campus = buildCampusState(sceneRoot);
    const scene = new THREE.Scene();
    scene.add(sceneRoot);

    const wings = createWingsPilot(scene, campus);
    expect(wings.getStats().built).toBe(false);
    expect(wings.getStats().activeTriangles).toBe(0);

    wings.setEnabled(true);
    scene.updateMatrixWorld(true);
    const st = wings.getStats();
    expect(st.centreAxisRatio).toBe(0.5);
    expect(st.porticoColumns).toBe(4);
    expect(st.bayPitchM).toBeNull();
    expect(st.wingPortholes).toBe(24); // 2 wings × 2 cheeks × 2 faces × 3 storeys
    expect(st.windowGrilles).toBe(12); // 2 wings × 2 sides × 3 storeys
    expect(st.planters).toBe(6); // S(2) + N(2) + P(2)
    expect(st.porticoCollars).toBe(4);
    expect(st.porticoCrests).toBe(2);
    expect(st.adminDoorCue).toBe(true);
    expect(st.sSignMode).toBe('filmed');
    expect(st.allocatedTriangles).toBeGreaterThan(st.variantsOffTriangles);
    expect(st.activeTriangles).toBe(st.variantsOffTriangles);
    expect(st.externalBytesTransferred).toBe(0);

    // S entrance centered at world Z = -174.50; N entrance centered at world Z = -255.70 (independent R05 footprint!).
    const sRoot = campus.rootById.get('S')!;
    const nRoot = campus.rootById.get('N')!;
    const sLeftFilmed = sRoot.getObjectByName('vj_08b_s_sign_left_filmed')!;
    const sLeftP22 = sRoot.getObjectByName('vj_08b_s_sign_left_p22')!;
    const sRight = sRoot.getObjectByName('vj_08b_s_sign_right')!;
    const nLeft = nRoot.getObjectByName('vj_08b_n_sign_left_filmed')!;
    const nRight = nRoot.getObjectByName('vj_08b_n_sign_right')!;

    expect(sLeftFilmed.visible).toBe(true);
    expect(sLeftP22.visible).toBe(false);
    // Facing -X (west) from lawn/courts: viewer's LEFT is +Z, RIGHT is -Z.
    const sLeftC = new THREE.Box3().setFromObject(sLeftFilmed).getCenter(new THREE.Vector3());
    const sRightC = new THREE.Box3().setFromObject(sRight).getCenter(new THREE.Vector3());
    const nLeftC = new THREE.Box3().setFromObject(nLeft).getCenter(new THREE.Vector3());
    const nRightC = new THREE.Box3().setFromObject(nRight).getCenter(new THREE.Vector3());
    expect(sLeftC.z).toBeGreaterThan(-174.5);
    expect(sRightC.z).toBeLessThan(-174.5);
    expect((sLeftC.z + sRightC.z) * 0.5).toBeCloseTo(-174.5, 1);
    expect(nLeftC.z).toBeGreaterThan(-255.7);
    expect(nRightC.z).toBeLessThan(-255.7);
    expect((nLeftC.z + nRightC.z) * 0.5).toBeCloseTo(-255.7, 1);

    // Direct unobstructed LOS from front lawn/courts to S, N, and C/P signage
    const rc = new THREE.Raycaster();
    for (const [originXYZ, targetObj, expected] of [
      [[0, 2.2, -174.5], sLeftFilmed, 'vj_08b_s_sign_left_filmed'],
      [[0, 2.2, -174.5], sRight, 'vj_08b_s_sign_right'],
      [[0, 2.2, -255.7], nLeft, 'vj_08b_n_sign_left_filmed'],
      [[0, 2.2, -255.7], nRight, 'vj_08b_n_sign_right'],
    ] as const) {
      const origin = new THREE.Vector3(...originXYZ);
      const tc = new THREE.Box3().setFromObject(targetObj).getCenter(new THREE.Vector3());
      rc.set(origin, tc.sub(origin).normalize());
      const hits = rc.intersectObject(sceneRoot, true);
      expect(hits.length).toBeGreaterThan(0);
      expect(hits[0].object.name).toBe(expected);
    }

    // Reversible P22 sign swap (filmed AI <-> P22 CSE AI&ML)
    wings.setVariants({ southP22Sign: true });
    expect(wings.getStats().sSignMode).toBe('p22');
    expect(sLeftFilmed.visible).toBe(false);
    expect(sLeftP22.visible).toBe(true);
    wings.setVariants({ southP22Sign: false });
    expect(sLeftFilmed.visible).toBe(true);
    expect(sLeftP22.visible).toBe(false);

    // Central Block & Portico cues
    const cRoot = campus.rootById.get('C')!;
    const pRoot = campus.rootById.get('P')!;
    expect(cRoot.getObjectByName('vj_08b_c_roof_banner')).toBeTruthy();
    expect(cRoot.getObjectByName('vj_08b_c_admin_sign')).toBeTruthy();
    expect(cRoot.getObjectByName('vj_08b_c_admin_door')).toBeTruthy();
    expect(pRoot.getObjectByName('vj_08b_p_crest_flame')).toBeTruthy();
    expect(pRoot.getObjectByName('vj_08b_p_crest_shield')).toBeTruthy();
    expect(pRoot.getObjectByName('vj_08b_p_column_collars')).toBeTruthy();

    // Bridge decks remain strictly on storeys 3 & 4 (indices 2 & 3) and clear at ground level
    for (const id of ['L1', 'L2']) {
      expect(register.groups[id].deckFloorIndices).toEqual([2, 3]);
      const bb = new THREE.Box3().setFromObject(campus.rootById.get(id)!);
      expect(bb.min.y).toBeGreaterThan(7.0);
    }

    wings.dispose();
  });

  it('protects S/N planters, P inner columns & planters, and C vestibule columns while keeping entrances, bridges, Q1/Q2, and BASE/PATH intact', async () => {
    const sceneRoot = await parseShippedGlb();
    const campus = buildCampusState(sceneRoot);
    const scene = new THREE.Scene();
    scene.add(sceneRoot);
    const wings = createWingsPilot(scene, campus);
    const baselineMeshes = ['BASE', 'PATH'].map((id) => campus.rootById.get(id)!);
    const pilotExtra = collectPilotGroundMeshes(campus.rootById);
    const prodSample = createGroundSampler(baselineMeshes, pilotExtra, () => wings.isEnabled());

    // Baseline OFF world has no Stage 08b colliders
    const offWorld = buildCollisionWorld(campus, { includeWingsPilotColliders: false });
    expect(offWorld.colliders.some((c) => c.label.includes('inner column') || c.label.includes('planter'))).toBe(false);

    // Enable Pilot ON
    wings.setEnabled(true);
    scene.updateMatrixWorld(true);
    const onWorld = buildCollisionWorld(campus, { includeWingsPilotColliders: true });

    // S & N flanking planters block walking; central entrances stay open
    for (const [px, pz, label] of [
      [-10.65, -170.0, 'S south planter'],
      [-10.65, -179.0, 'S north planter'],
      [-10.65, -251.2, 'N south planter'],
      [-10.65, -260.2, 'N north planter'],
    ] as const) {
      expect(isPositionWalkable(onWorld, px, pz, prodSample), `${label} must block`).toBe(false);
    }
    expect(isPositionWalkable(onWorld, -9.2, -174.5, prodSample), 'S entrance open').toBe(true);
    expect(isPositionWalkable(onWorld, -9.2, -255.7, prodSample), 'N entrance open').toBe(true);

    // P both inner columns, both flanking planters, and C twin vestibule columns block walking
    for (const [px, pz, label] of [
      [-16.53, -215.79, 'P inner north column'],
      [-16.53, -211.21, 'P inner south column'],
      [-17.2, -221.1, 'P north planter'],
      [-17.2, -205.9, 'P south planter'],
      [-20.3, -215.65, 'C north vestibule column'],
      [-20.3, -211.35, 'C south vestibule column'],
    ] as const) {
      expect(isPositionWalkable(onWorld, px, pz, prodSample), `${label} must block`).toBe(false);
    }
    // All 3 wide P bays stay open and lawn-to-portico central path is unobstructed
    expect(isPositionWalkable(onWorld, -16.53, -217.6, prodSample)).toBe(true);
    expect(isPositionWalkable(onWorld, -16.53, -213.5, prodSample)).toBe(true);
    expect(isPositionWalkable(onWorld, -16.53, -209.4, prodSample)).toBe(true);
    const pWalk = resolveMove(onWorld, -12.0, -213.5, -7.5, 0, prodSample);
    expect(pWalk.blocked, 'Central portico entry walk must remain open').toBe(false);

    // Both bridge ground-level underpasses (L2 S-C at Z=-191, L1 C-N at Z=-238) remain open
    for (const bz of [-191.0, -238.0]) {
      let cx = -30.0;
      for (let x = -30.5; x >= -44.0; x -= 0.5) {
        const m = resolveMove(onWorld, cx, bz, x - cx, 0, prodSample);
        expect(m.blocked, `bridge underpass z=${bz} x=${x}`).toBe(false);
        cx = m.x;
      }
    }

    // Production sampler keeps PATH pole at (20.45, -40) blocked even with Stage 08b enabled
    const poleMove = resolveMove(onWorld, 20.45, -41.0, 0, 2.0, prodSample);
    expect(poleMove.blocked).toBe(true);
    expect(poleMove.z).toBeLessThan(-40.0);

    // Safe recovery when enabling Pilot inside newly blocked P inner column or planter
    const fb = { x: 33.2, z: 4.0, yaw: 0, pitch: 0.08, valid: true };
    for (const [tx, tz] of [[-16.53, -215.79], [-17.2, -205.9], [-20.3, -211.35]] as const) {
      const rec = recoverSafePose(onWorld, tx, tz, 0.5, 0.05, prodSample, fb);
      expect(rec.status).toBe('nearest');
      expect(isPositionWalkable(onWorld, rec.x, rec.z, prodSample)).toBe(true);
    }

    // Anchors for S, N, C, P, G, Q1, Q2 remain valid
    const anchors = resolveAnchors(campus, { collisionWorld: onWorld, sampleGround: prodSample });
    for (const id of ['S', 'N', 'C', 'P', 'G', 'Q1', 'Q2']) {
      expect(anchors.find((a) => a.id === id)?.approachValid, `anchor ${id}`).toBe(true);
    }

    wings.dispose();
  });

  it('isolates Pilot OFF variants, enforces atomic 4-module rejection rollback, and restores exact baseline materials', async () => {
    const sceneRoot = await parseShippedGlb();
    const campus = buildCampusState(sceneRoot);
    const scene = new THREE.Scene();
    scene.add(sceneRoot);

    const origMats = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
    for (const id of ['S', 'N', 'C', 'P', 'L1', 'L2', 'G', 'Q1', 'Q2']) {
      campus.rootById.get(id)!.traverse((o) => {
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
    const wings = createWingsPilot(scene, campus);

    // OFF isolation
    expect(wings.setVariants({ southP22Sign: true })).toEqual({ southP22Sign: false });
    expect(wings.getStats().built).toBe(false);
    expect(wings.getStats().activeTriangles).toBe(0);

    const plaza = createPlazaPilot(campus);
    expect(applyAtomicPilotToggle(true, pilot, bkt, wings, plaza)).toBe(true);
    pilot.setGateStudy({ boothForward: true });
    bkt.setVariants({ kTealMint: true, courtPaintVariant: true });
    wings.setVariants({ southP22Sign: true });

    // Reject the change and preserve every pilot component.
    rejectBoothDelta = true;
    expect(applyAtomicPilotToggle(false, pilot, bkt, wings, plaza)).toBe(false);
    expect(sceneRoot.getObjectByName('R6 plaza details')!.visible).toBe(true);
    expect(pilot.isEnabled()).toBe(true);
    expect(bkt.isEnabled()).toBe(true);
    expect(wings.isEnabled()).toBe(true);
    expect(pilot.getGateStudy().boothForward).toBe(true);
    expect(bkt.getVariants()).toEqual({ kTealMint: true, courtPaintVariant: true });
    expect(wings.getVariants()).toEqual({ southP22Sign: true });

    // Allow deactivation and check the original materials.
    rejectBoothDelta = false;
    expect(applyAtomicPilotToggle(false, pilot, bkt, wings, plaza)).toBe(true);
    expect(sceneRoot.getObjectByName('R6 plaza details')!.visible).toBe(false);
    plaza.dispose();
    expect(pilot.isEnabled()).toBe(false);
    expect(bkt.isEnabled()).toBe(false);
    expect(wings.isEnabled()).toBe(false);
    expect(wings.getVariants()).toEqual({ southP22Sign: false });
    expect(wings.getStats().activeTriangles).toBe(0);
    for (const [mesh, mat] of origMats.entries()) {
      expect(mesh.material).toBe(mat);
    }

    wings.dispose();
    bkt.dispose();
    pilot.dispose();
  });


  it('keeps an eye-height radius clear at the canopy, angled edge, glazing and tower ends', async () => {
    const model = await parseShippedGlb();
    const state = buildCampusState(model);
    const scene = new THREE.Scene();
    scene.add(model);
    const wings = createWingsPilot(scene, state);
    const sample = createGroundSampler(['BASE','PATH'].map(id => state.rootById.get(id)!),
      collectPilotGroundMeshes(state.rootById), () => wings.isEnabled(), wings.getWalkableSurfaces);
    wings.setEnabled(true);
    scene.updateMatrixWorld(true);
    const world = buildCollisionWorld(state, { includeWingsPilotColliders: true });
    for (const [id, start, z] of [
      ['S',-7,-174.50], ['N',-7,-255.70], ['N',-7,-243.65],
      ['C',-18,-223.20], ['C',-18,-203.80], ['C',-19,-209.40], ['C',-19,-217.60]
    ] as const) {
      let x = start as number;
      for (let i = 0; i < 500; i++) {
        const m = resolveMove(world,x,z,-0.02,0,sample);
        x = m.x;
        if (m.blocked) break;
      }
      expect(x).toBeLessThan(start - 1);
      // Include the player's whole head, including the riser-to-projection transition.
      for (const y of [1.65,1.895,2.125]) {
        const ray = new THREE.Raycaster(new THREE.Vector3(start,y,z), new THREE.Vector3(-1,0,0));
        const hit = ray.intersectObject(state.rootById.get(id)!,true)[0];
        expect(x - hit.point.x, id+' '+z+' '+hit.object.name).toBeGreaterThanOrEqual(0.449);
      }
      expect(resolveMove(world,x,z,start-x,0,sample).blocked).toBe(false);
    }
    wings.dispose();
  });

  it('Stage 08b.1 FIX 01: blocks C admin door, glazed sides, S/N entrance frames, and projecting outer blue fins', async () => {
    const sceneRoot = await parseShippedGlb();
    const campus = buildCampusState(sceneRoot);
    const scene = new THREE.Scene();
    scene.add(sceneRoot);
    const wings = createWingsPilot(scene, campus);
    const baselineMeshes = ['BASE', 'PATH'].map((id) => campus.rootById.get(id)!);
    const pilotExtra = collectPilotGroundMeshes(campus.rootById);
    const prodSample = createGroundSampler(
      baselineMeshes,
      pilotExtra,
      () => wings.isEnabled(),
      () => wings.getWalkableSurfaces()
    );

    wings.setEnabled(true);
    scene.updateMatrixWorld(true);
    const onWorld = buildCollisionWorld(campus, { includeWingsPilotColliders: true });

    // Independent raycast check: admin door front face X ≈ -20.90
    const rc = new THREE.Raycaster();
    rc.set(new THREE.Vector3(-18.0, 1.6, -213.5), new THREE.Vector3(-1, 0, 0));
    const doorHit = rc.intersectObject(campus.rootById.get('C')!, true)[0];
    expect(doorHit.object.name).toBe('vj_08b_c_admin_door');
    const doorFrontX = doorHit.point.x;
    expect(doorFrontX).toBeCloseTo(-20.9, 2);

    // Straight approach in 0.01 m steps toward Administrative Block door
    let cx = -12.0;
    let blockedAdmin = false;
    for (let i = 0; i < 1000; i++) {
      const m = resolveMove(onWorld, cx, -213.5, -0.01, 0, prodSample);
      cx = m.x;
      if (m.blocked) {
        blockedAdmin = true;
        break;
      }
    }
    expect(blockedAdmin, 'Admin door approach must block').toBe(true);
    expect(cx, `Player stopped at X=${cx.toFixed(3)}, penetrating door at ${doorFrontX.toFixed(3)}`).toBeGreaterThanOrEqual(doorFrontX + 0.449);

    // Diagonal approach into admin door & glazed side panel
    const diagAdmin = resolveMove(onWorld, -19.5, -212.5, -2.5, -1.5, prodSample);
    expect(diagAdmin.blocked).toBe(true);
    expect(diagAdmin.x).toBeGreaterThanOrEqual(doorFrontX + 0.449);
    const sideGlass = resolveMove(onWorld, -19.5, -217.5, -3.0, 0, prodSample);
    expect(sideGlass.blocked).toBe(true);
    expect(sideGlass.x).toBeGreaterThanOrEqual(-20.73 - 0.01);

    // South & North entrance clearance (door steel frame X ≈ -10.6025 -> stop >= -10.153)
    for (const [label, z] of [['S', -174.5], ['N', -255.7]] as const) {
      let wx = -7.0;
      let stopped = false;
      for (let i = 0; i < 500; i++) {
        const m = resolveMove(onWorld, wx, z, -0.01, 0, prodSample);
        wx = m.x;
        if (m.blocked) {
          stopped = true;
          break;
        }
      }
      expect(stopped, `${label} entrance must stop at door frame`).toBe(true);
      expect(wx, `${label} player stopped at X=${wx.toFixed(3)} (expected >= -10.153)`).toBeGreaterThanOrEqual(-10.155);
    }

    // Projecting outer blue fin towers (visible face X ≈ -9.67 -> stop >= -9.22)
    for (const [label, z] of [
      ['S south fin', -165.5],
      ['S north fin', -183.5],
      ['N south fin', -246.7],
      ['N north fin', -264.7],
    ] as const) {
      let fx = -7.0;
      let blocked = false;
      for (let i = 0; i < 400; i++) {
        const m = resolveMove(onWorld, fx, z, -0.01, 0, prodSample);
        fx = m.x;
        if (m.blocked) {
          blocked = true;
          break;
        }
      }
      expect(blocked, `${label} must block`).toBe(true);
      expect(fx, `${label} stopped at X=${fx.toFixed(3)} (expected >= -9.22)`).toBeGreaterThanOrEqual(-9.225);
    }

    // All three portico passages stay accessible
    for (const pz of [-217.6, -213.5, -209.4]) {
      expect(isPositionWalkable(onWorld, -16.53, pz, prodSample), `P bay z=${pz}`).toBe(true);
    }

    wings.dispose();
  });

  it('Stage 08b.1 FIX 02: follows visible P steps, podium, admin ramp, and S/N entrance steps in Pilot ON while preserving OFF parity', async () => {
    const sceneRoot = await parseShippedGlb();
    const campus = buildCampusState(sceneRoot);
    const scene = new THREE.Scene();
    scene.add(sceneRoot);
    const wings = createWingsPilot(scene, campus);
    const baselineMeshes = ['BASE', 'PATH'].map((id) => campus.rootById.get(id)!);
    const pilotExtra = collectPilotGroundMeshes(campus.rootById);
    const prodSample = createGroundSampler(
      baselineMeshes,
      pilotExtra,
      () => wings.isEnabled(),
      () => wings.getWalkableSurfaces()
    );

    // Pilot OFF retains baseline PATH heights
    expect(prodSample(-20.0, -213.5)!).toBeCloseTo(0.0454, 3);
    expect(prodSample(-10.1, -174.5)!).toBeCloseTo(0.108, 3);
    expect(prodSample(-10.1, -255.7)!).toBeCloseTo(0.109, 3);
    expect(prodSample(20.45, -40.0)!).toBeGreaterThan(4.0);

    // Enable Pilot ON
    wings.setEnabled(true);
    scene.updateMatrixWorld(true);
    const onWorld = buildCollisionWorld(campus, { includeWingsPilotColliders: true });

    // Central Portico & Administrative ramp expected model heights (Z = -213.50)
    for (const [x, expectedY] of [
      [-15.0, 0.165],
      [-15.35, 0.295],
      [-15.7, 0.425],
      [-16.05, 0.555],
      [-17.0, 0.525],
      [-20.0, 0.56],
    ] as const) {
      expect(prodSample(x, -213.5), `P/C ground Y at x=${x}`).toBeCloseTo(expectedY, 3);
    }

    // South & North entrance steps
    expect(prodSample(-10.1, -174.5), 'S step at -10.10').toBeCloseTo(0.295, 3);
    expect(prodSample(-10.1, -255.7), 'N step at -10.10').toBeCloseTo(0.295, 3);

    // Continuous walk from lawn toward C admin door and back
    let p = { x: -13.0, z: -213.5 };
    let maxY = -1;
    for (let x = -13.2; x >= -20.4; x -= 0.2) {
      const m = resolveMove(onWorld, p.x, p.z, x - p.x, 0, prodSample);
      expect(m.blocked, `P walk in x=${x.toFixed(2)}`).toBe(false);
      if (m.y !== null && m.y > maxY) maxY = m.y;
      p = { x: m.x, z: m.z };
    }
    expect(maxY).toBeGreaterThanOrEqual(0.55);
    for (let x = p.x + 0.2; x <= -13.0; x += 0.2) {
      const m = resolveMove(onWorld, p.x, p.z, x - p.x, 0, prodSample);
      expect(m.blocked, `P walk out x=${x.toFixed(2)}`).toBe(false);
      p = { x: m.x, z: m.z };
    }

    // Continuous walk up and back on S & N entrance steps
    for (const [label, z] of [['S', -174.5], ['N', -255.7]] as const) {
      let wx = -8.0;
      let peakY = 0;
      // Head clearance limits forward travel before the second tread.
      // Its actual support height remains checked independently above.
      for (let x = -8.2; x >= -9.91; x -= 0.1) {
        const m = resolveMove(onWorld, wx, z, x - wx, 0, prodSample);
        expect(m.blocked, `${label} step walk in x=${x.toFixed(2)}`).toBe(false);
        if (m.y !== null && m.y > peakY) peakY = m.y;
        wx = m.x;
      }
      expect(peakY, `${label} reached first tread`).toBeCloseTo(0.165, 3);
      expect(resolveMove(onWorld, wx, z, -0.2, 0, prodSample).blocked).toBe(true);
      expect(prodSample(-10.10, z)).toBeCloseTo(0.295, 3);
      const back = resolveMove(onWorld, wx, z, -8.0 - wx, 0, prodSample);
      expect(back.blocked, `${label} step walk out`).toBe(false);
    }

    // Excluded decorative/high items never become ground (PATH pole still blocked in ON)
    expect(prodSample(20.45, -40.0)!).toBeGreaterThan(4.0);
    expect(prodSample(-16.53, -213.5)!).toBeLessThanOrEqual(0.72);
    expect(isPositionWalkable(onWorld, -17.2, -221.1, prodSample)).toBe(false); // P planter top excluded

    // Pilot OFF restores baseline surface heights cleanly
    wings.setEnabled(false);
    expect(prodSample(-20.0, -213.5)!).toBeCloseTo(0.0454, 3);
    expect(prodSample(-10.1, -174.5)!).toBeCloseTo(0.108, 3);
    expect(prodSample(-10.1, -255.7)!).toBeCloseTo(0.109, 3);

    wings.dispose();
  });

  it('Stage 08b.1 FIX 03: keeps wing geometry and colliders synchronized under in-memory overrides before/after activation and scaling', async () => {
    const shiftOverride = {
      baseRevision: '05',
      groups: {
        S: { originXYZm: [-31.5, 0, -174.5] as [number, number, number] },
        N: { originXYZm: [-32.0, 0, -256.5] as [number, number, number] },
      },
    };

    // Scenario A: override applied BEFORE first pilot activation
    {
      const sceneRoot = await parseShippedGlb();
      const campus = buildCampusState(sceneRoot);
      const scene = new THREE.Scene();
      scene.add(sceneRoot);
      applyCampusOverrides(campus, shiftOverride);
      const wings = createWingsPilot(scene, campus);
      wings.setEnabled(true);
      scene.updateMatrixWorld(true);

      const sPlanter = campus.rootById.get('S')!.getObjectByName('vj_08b_s_planter_base_south')!;
      const nPlanter = campus.rootById.get('N')!.getObjectByName('vj_08b_n_planter_base_south')!;
      const sBox = new THREE.Box3().setFromObject(sPlanter);
      const nBox = new THREE.Box3().setFromObject(nPlanter);
      expect(sBox.min.x).toBeCloseTo(-10.0, 2);
      expect(sBox.max.x).toBeCloseTo(-9.38, 2);
      expect(nBox.min.x).toBeCloseTo(-10.0, 2);
      expect(nBox.max.x).toBeCloseTo(-9.38, 2);

      const world = buildCollisionWorld(campus, { includeWingsPilotColliders: true });
      const sCol = world.colliders.find((c) => c.groupId === 'S' && c.label.includes('planter (south)'))!;
      const nCol = world.colliders.find((c) => c.groupId === 'N' && c.label.includes('planter (south)'))!;
      expect(sCol.kind === 'box' && sCol.minX).toBeCloseTo(-10.0, 2);
      expect(sCol.kind === 'box' && sCol.maxX).toBeCloseTo(-9.38, 2);
      expect(nCol.kind === 'box' && nCol.minX).toBeCloseTo(-10.0, 2);
      expect(nCol.kind === 'box' && nCol.maxX).toBeCloseTo(-9.38, 2);
      expect(isPositionWalkable(world, -9.44, -169.75)).toBe(false);
      expect(isPositionWalkable(world, -9.44, -250.95)).toBe(false);
      wings.dispose();
    }

    // Scenario B: pilot activated FIRST, then override applied, independent width scaling, and reset
    {
      const sceneRoot = await parseShippedGlb();
      const campus = buildCampusState(sceneRoot);
      const scene = new THREE.Scene();
      scene.add(sceneRoot);
      const wings = createWingsPilot(scene, campus);
      wings.setEnabled(true);
      applyCampusOverrides(campus, shiftOverride);
      scene.updateMatrixWorld(true);

      const sPlanter = campus.rootById.get('S')!.getObjectByName('vj_08b_s_planter_base_south')!;
      const nPlanter = campus.rootById.get('N')!.getObjectByName('vj_08b_n_planter_base_south')!;
      expect(new THREE.Box3().setFromObject(sPlanter).max.x).toBeCloseTo(-9.38, 2);
      expect(new THREE.Box3().setFromObject(nPlanter).max.x).toBeCloseTo(-9.38, 2);

      const worldB = buildCollisionWorld(campus, { includeWingsPilotColliders: true });
      expect(isPositionWalkable(worldB, -9.44, -169.75)).toBe(false);
      expect(isPositionWalkable(worldB, -9.44, -250.95)).toBe(false);

      // Independent S width scaling (43 -> 47 m; N untouched)
      applyCampusOverrides(campus, {
        baseRevision: '05',
        groups: { S: { widthM: 47 } },
      });
      scene.updateMatrixWorld(true);
      const sScaledBox = new THREE.Box3().setFromObject(sPlanter);
      const nUnscaledBox = new THREE.Box3().setFromObject(nPlanter);
      const worldScaled = buildCollisionWorld(campus, { includeWingsPilotColliders: true });
      const sScaledCol = worldScaled.colliders.find((c) => c.groupId === 'S' && c.label.includes('planter (south)'))!;
      expect(sScaledCol.kind === 'box' && sScaledCol.minX).toBeCloseTo(sScaledBox.min.x, 3);
      expect(sScaledCol.kind === 'box' && sScaledCol.maxX).toBeCloseTo(sScaledBox.max.x, 3);
      expect(nUnscaledBox.max.x).toBeCloseTo(-10.38, 2);

      // Reset to empty overrides restores exact baseline [-11.00, -10.38]
      applyCampusOverrides(campus, { baseRevision: '05', groups: {} });
      scene.updateMatrixWorld(true);
      expect(new THREE.Box3().setFromObject(sPlanter).min.x).toBeCloseTo(-11.0, 2);
      expect(new THREE.Box3().setFromObject(sPlanter).max.x).toBeCloseTo(-10.38, 2);
      wings.dispose();
    }
  });
});
