import { makePalmCrowns } from '../src/art/world/palms';
import { detailedEntrance } from '../src/art/world/entrance';
import { campusPromenades, promenadePose, promenades } from '../src/art/world/students';
import fs from 'node:fs';
import path from 'node:path';
import { setImmediate } from 'node:timers/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { installCampusDetails } from '../src/campus-details';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  CampusRegister,
  CampusState,
  applyCampusOverrides,
  checkJoinWarnings,
  indexCampusRoots,
  localToWorldXZ,
} from '../src/campus';
import { createPlazaPilot, ePiers, plazaTread } from '../src/pilot-plaza';
import { coverPlan, doorInReach, shedWall } from '../src/entrances';
import { canPlaceOutside, collectPilotGroundMeshes, createGroundSampler } from '../src/scene';
import { ANCHOR_DEFS, resolveAnchors } from '../src/anchors';
import {
  FALLBACK_DIRECTORY_RECORDS,
  PLACES_CATALOG,
} from '../src/places';
import {
  CollisionWorld,
  GroundSampler,
  MIN_WALK_GROUND_Y,
  buildCollisionWorld,
  isPositionWalkable,
  resolveMove,
} from '../src/collision';

const repoRoot = path.resolve(__dirname, '../..');
const glbPath = path.join(repoRoot, 'assets/r05/VJITverse-Miniature.glb');
const registerPath = path.join(repoRoot, 'campus/r05.json');
const register = JSON.parse(fs.readFileSync(registerPath, 'utf8')) as CampusRegister;

const shippedPlan = JSON.parse(fs.readFileSync(path.join(repoRoot, 'campus/overrides.json'), 'utf8'));
let rawGlbBuffer: ArrayBuffer;

async function parseShippedGlb(): Promise<THREE.Group> {
  const g = globalThis as Record<string, unknown>;
  if (!g.self) g.self = globalThis;
  if (!g.window) g.window = globalThis;
  if (!g.DOMParser) {
    g.DOMParser = class {
      parseFromString() {
        return {};
      }
    };
  }
  if (!g.createImageBitmap) {
    g.createImageBitmap = async () => ({ width: 1, height: 1, close() {} });
  }
  const loader = new GLTFLoader();
  return new Promise<THREE.Group>((resolve, reject) => {
    loader.parse(rawGlbBuffer.slice(0), '', (gltf) => resolve(gltf.scene), reject);
  });
}

function makeGroundSampler(rootById: Map<string, THREE.Object3D>): GroundSampler {
  const groundMeshes: THREE.Object3D[] = [];
  for (const id of ['BASE', 'PATH']) {
    const obj = rootById.get(id);
    if (obj) groundMeshes.push(obj);
  }
  const raycaster = new THREE.Raycaster();
  const origin = new THREE.Vector3();
  const dir = new THREE.Vector3(0, -1, 0);
  return (wx: number, wz: number): number | null => {
    origin.set(wx, 12, wz);
    raycaster.set(origin, dir);
    const hits = raycaster.intersectObjects(groundMeshes, true);
    if (
      hits.length > 0 &&
      Number.isFinite(hits[0].point.y) &&
      hits[0].point.y >= MIN_WALK_GROUND_Y
    ) {
      return hits[0].point.y;
    }
    return null;
  };
}

function buildLiveState(sceneRoot: THREE.Group): CampusState {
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

/**
 * Walk continuously from waypoint[0] through waypoint[n-1] using frame-sized resolveMove steps
 * (~0.35 m per step) to prove uninterrupted ground support and collision clearance end-to-end.
 */
function walkPolyline(
  world: CollisionWorld,
  sampleGround: GroundSampler,
  points: [number, number][],
  stepM = 0.35,
  label = 'route'
): { endX: number; endZ: number; steps: number; minY: number; maxY: number } {
  let x = points[0][0];
  let z = points[0][1];
  const startY = sampleGround(x, z);
  expect(startY, `${label} start ground at (${x}, ${z})`).not.toBeNull();
  let minY = startY!;
  let maxY = startY!;
  let totalSteps = 0;

  for (let i = 1; i < points.length; i++) {
    const [tx, tz] = points[i];
    const dist = Math.hypot(tx - x, tz - z);
    const frames = Math.max(1, Math.ceil(dist / stepM));
    for (let f = 0; f < frames; f++) {
      const remX = tx - x;
      const remZ = tz - z;
      const frac = 1 / (frames - f);
      const res = resolveMove(world, x, z, remX * frac, remZ * frac, sampleGround);
      expect(
        res.blocked,
        `${label} blocked at (${x.toFixed(2)}, ${z.toFixed(2)}) -> (${tx.toFixed(2)}, ${tz.toFixed(2)})`
      ).toBe(false);
      expect(res.y, `${label} ground lost at (${res.x.toFixed(2)}, ${res.z.toFixed(2)})`).not.toBeNull();
      x = res.x;
      z = res.z;
      minY = Math.min(minY, res.y!);
      maxY = Math.max(maxY, res.y!);
      totalSteps++;
    }
    expect(
      Math.hypot(tx - x, tz - z),
      `${label} failed to reach waypoint (${tx}, ${tz})`
    ).toBeLessThan(0.15);
  }
  return { endX: x, endZ: z, steps: totalSteps, minY, maxY };
}

describe('Stage 06 layout topology invariants (R05 GLB)', () => {
  let sceneRoot: THREE.Group;
  let state: CampusState;
  let sampleGround: GroundSampler;
  let world: CollisionWorld;

  beforeAll(async () => {
    const buf = fs.readFileSync(glbPath);
    rawGlbBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    sceneRoot = await parseShippedGlb();
    state = buildLiveState(sceneRoot);
    sampleGround = makeGroundSampler(state.rootById);
    world = buildCollisionWorld(state);
  });

  it('refits the shipped sign in a separate visual group and leaves G0 geometry and raycasts intact', () => {
    const gate = state.rootById.get('G0')!;
    const source = gate.getObjectByName('G0____VIDYA_JYOTHI_INSTITUTE_OF_TECHNOLOGY__type') as THREE.Mesh;
    const positions = source.geometry.getAttribute('position').array.slice();
    const stone = new THREE.MeshStandardMaterial();
    const glass = new THREE.MeshStandardMaterial();
    const art = detailedEntrance(gate, stone, glass);
    expect(art.original.has(source)).toBe(true);
    expect([...art.original].filter(m => m.name.startsWith('G0____Open_diamond'))).toHaveLength(3);
    expect([...art.original].some(m => m.name.startsWith('G0____Open_steel_gates'))).toBe(false);
    const sign = art.group.getObjectByName('Entrance / original raised college name') as THREE.Mesh;
    expect(sign.geometry).not.toBe(source.geometry);
    expect(sign.geometry.getAttribute('position').count).toBe(positions.length / 3);
    const size = new THREE.Box3().setFromObject(sign).getSize(new THREE.Vector3());
    expect(size.x).toBeCloseTo(13.46);
    expect(size.y).toBeCloseTo(.595);
    expect(size.z).toBeGreaterThan(.01);
    const ray = new THREE.Raycaster(new THREE.Vector3(0, 12, 1.1), new THREE.Vector3(0, -1, 0));
    art.group.updateMatrixWorld();
    expect(ray.intersectObject(art.group, true)).toHaveLength(0);
    art.dispose();
    stone.dispose();
    glass.dispose();
    expect(source.geometry.getAttribute('position').array).toEqual(positions);
    expect(source.visible).toBe(true);
  });

  it('refines only the eleven original fronds of each of the 27 registered palms', () => {
    for (const id of ['TREES', 'R5'] as const) {
      const art = makePalmCrowns(state.rootById.get(id)!, id);
      expect(art.count).toBe(id === 'TREES' ? 23 : 4);
      expect(art.fronds).toBe(art.count * 11);
      let removed = 0;
      art.replacements.forEach((copy, mesh) => {
        removed += mesh.geometry.index!.count - copy.index!.count;
        expect(copy.index!.count % 3).toBe(0);
        const original = mesh.geometry.index!.array;
        const kept = new Set(copy.index!.array);
        for (let i = 0; i < original.length; i += 3) {
          const n = [0, 1, 2].filter((j) => kept.has(original[i + j])).length;
          if (n !== 0 && n !== 3) throw new Error('Split triangle in ' + mesh.name);
        }
      });
      expect(removed).toBe(art.fronds * 18);
      art.dispose();
    }
  });

  it('keeps pedestrian loops on clear ground, including both turns', () => {
    const failures = [];
    for (const route of promenades) {
      const length = 2 * (route[1] - route[2] + Math.PI * route[3]);
      for (let distance = 0; distance < length; distance += 0.48) {
        const { x, z } = promenadePose(route, distance);
        if (!isPositionWalkable(world, x, z, sampleGround) || (sampleGround(x, z) ?? 1) > 0.4) {
          failures.push([x, z]);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  it('enlarges all twelve buildings once while retaining heights, the gate, courts and bridge joins', async () => {
    const campus = buildLiveState(await parseShippedGlb());
    const roots = campus.rootById;
    const before = new Map([...roots].map(([id, root]) => [
      id, new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3()),
    ]));
    applyCampusOverrides(campus, shippedPlan);
    applyCampusOverrides(campus, shippedPlan);
    expect(checkJoinWarnings(campus)).toEqual([]);
    let buildings = 0;
    for (const [id, group] of campus.resolvedGroups) {
      const original = before.get(id)!;
      const size = new THREE.Box3().setFromObject(roots.get(id)!).getSize(new THREE.Vector3());
      expect(size.y, id).toBeCloseTo(original.y, 4);
      if (group.floorsIncludingGround) {
        buildings++;
        expect(group.floorsIncludingGround).toBe(register.groups[id].floorsIncludingGround);
        expect(size.x, id).toBeCloseTo(original.x * 1.25, 4);
        expect(size.z, id).toBeCloseTo(original.z * 1.25, 4);
        expect(group.widthM).toBeCloseTo(register.groups[id].draftWidthM! * 1.25);
        expect(group.depthM).toBeCloseTo(register.groups[id].draftDepthM! * 1.25);
      } else if (id === 'G0' || group.category === 'court' || id === 'F') {
        expect(size.distanceTo(original), id).toBeLessThan(0.001);
      }
    }
    expect(buildings).toBe(12);
    expect(roots.get('G0')!.position).toEqual(campus.baselineById.get('G0')!.position);
    const edge = (id: string, side: number) => {
      const g = campus.resolvedGroups.get(id)!;
      return g.origin[2] + side * g.depthM! / 2;
    };
    for (const [id, wing, side] of [['L1', 'N', -1], ['L2', 'S', 1]] as const) {
      expect(campus.resolvedGroups.get(id)!.deckFloorIndices).toEqual([2, 3]);
      expect(edge('C', side)).toBeCloseTo(edge(id, -side));
      expect(edge(id, side)).toBeCloseTo(edge(wing, -side));
    }
  });

  it('keeps the deployed roads, visits, student paths, door turns and hostel entrances open', async () => {
    const model = await parseShippedGlb();
    const campus = applyCampusOverrides(buildLiveState(model), shippedPlan);
    const roots = campus.rootById;
    const roads = roots.get('PATH')!;
    const project = ([x, z]: [number, number]) => localToWorldXZ(roads, x, z);
    const canvas = { getContext: () => ({ fillText() {}, fillRect() {}, strokeRect() {} }) };
    vi.stubGlobal('document', { createElement: () => canvas });
    const changes = installCampusDetails(campus);
    const plaza = createPlazaPilot(campus);
    try {
      plaza.setEnabled(true);
      model.updateMatrixWorld(true);
      const live = buildCollisionWorld(campus, {
        includePlazaPilotColliders: true, includeWingsPilotColliders: true, includeBktPilotColliders: true,
      });
      const ground = createGroundSampler(
        [roots.get('BASE')!, roads, ...changes.ground], collectPilotGroundMeshes(roots), () => true
      );
      const anchors = resolveAnchors(campus, { collisionWorld: live, sampleGround: ground });
      const visits = anchors.filter(a => a.id !== 'R3' && a.id !== 'HS');
      expect(visits).toHaveLength(21);
      for (const a of visits) {
        if (a.id === 'HG') expect(a.gateChoices).toHaveLength(2);
        for (const dest of a.gateChoices ?? [a]) {
          expect(dest.approachValid, dest.id).toBe(true);
          const [x, z] = dest.approachWorldXZ!;
          expect(isPositionWalkable(live, x, z, ground), dest.id).toBe(true);
        }
      }
      for (const [name, road] of Object.entries(register.roads)) {
        // Let the test worker report progress between CPU-heavy raycast sweeps.
        await setImmediate();
        walkPolyline(live, ground, road.lineWorldXZm.map(project), 0.45, name);
      }
      for (const z of [-238, -191])
        walkPolyline(live, ground, [project([-24, z]), project([-50, z])], 0.4, 'underpass');
      for (const z of [-329.75, -347.25])
        walkPolyline(live, ground, [project([-52, z]), project([-85, z])], 0.4, 'hostel');
      expect(resolveMove(live, ...project([-75, -330]), 0, -20, ground).blocked).toBe(true);
      for (const route of campusPromenades(roads)) {
        const length = 2 * (route[1] - route[2] + Math.PI * route[3]);
        for (let d = 0; d < length; d += 0.5) {
          const { x, z } = promenadePose(route, d);
          expect(isPositionWalkable(live, x, z, ground), 'student at ' + [x, z]).toBe(true);
        }
      }
      for (const [name, yaw, points] of [
        ['library', 0, [[33.2, -57.5], [13.5, -57.5], [13.5, -61.45]]],
        ['auditorium', -Math.PI / 2, [[14.1, -318.61], [14.1, -341], [18.64, -341], [18.64, -347.87], [22.55, -347.87]]],
      ] as const) {
        const route = points.map(([x, z]) => project([x, z]));
        const { endX: x, endZ: z } = walkPolyline(live, ground, route, 0.18, name);
        expect(doorInReach(campus, { x, z, yaw, pitch: 0 })).toBe(name);
      }
      const roof = new THREE.Box3().setFromObject(changes.cover);
      expect(roof.max.x).toBeCloseTo(project([shedWall.face, 0])[0], 3);
    } finally {
      plaza.dispose();
      changes.dispose();
      vi.unstubAllGlobals();
    }
  }, 90000);

  it('preserves 26 roots, 23 directory entries, 18 roads, and excludes J, Y, R9-R13 and U1-U3', () => {
    expect(state.rootById.size).toBe(26);
    expect(Object.keys(register.roads).length).toBe(18);
    expect(ANCHOR_DEFS.length).toBe(23);
    expect(Object.keys(PLACES_CATALOG).length).toBe(23);
    expect(FALLBACK_DIRECTORY_RECORDS.length).toBe(23);

    for (const excluded of ['J', 'Y', 'R9', 'R10', 'R11', 'R12', 'R13', 'U1', 'U2', 'U3']) {
      expect(state.rootById.has(excluded), `${excluded} must remain absent`).toBe(false);
      expect(PLACES_CATALOG[excluded], `${excluded} must not appear in catalog`).toBeUndefined();
    }

    // Spatial topology checks: G0 aligns with avenue, A left when entering north, K beside T, Q1 near N, Q2 near S
    expect(register.groups.G0.originXYZm[0]).toBeCloseTo(33.2, 2);
    expect(register.groups.R8.originXYZm[0]).toBeLessThan(register.groups.G0.originXYZm[0]);
    expect(register.groups.K.floorsIncludingGround).toBe(1);
    expect(Math.abs(register.groups.K.originXYZm[2] - register.groups.T.originXYZm[2])).toBeLessThan(5);
    expect(Math.abs(register.groups.Q1.originXYZm[2] - register.groups.N.originXYZm[2])).toBeLessThan(5);
    expect(Math.abs(register.groups.Q2.originXYZm[2] - register.groups.S.originXYZm[2])).toBeLessThan(10);
  });

  it('continuously walks the full four-sided E Block loop including the narrow west return beside R2', () => {
    const east = register.roads['e-east'].lineWorldXZm;
    const north = register.roads['e-north'].lineWorldXZm;
    const west = register.roads['e-west'].lineWorldXZm;
    const westApproach = register.roads['e-west-approach'].lineWorldXZm;
    const south = register.roads['e-south'].lineWorldXZm;

    // Close the loop: east -> north -> west (narrow return) -> south -> east junction [42.07, -340.2]
    const loopPts: [number, number][] = [
      ...east,
      ...north.slice(1),
      ...west.slice(1),
      ...south.slice(1),
    ];
    const loopRes = walkPolyline(world, sampleGround, loopPts, 0.35, 'E-loop');
    expect(loopRes.steps).toBeGreaterThan(700);
    // Closing point sits directly on the e-east perimeter segment
    expect(loopRes.endX).toBeCloseTo(42.07, 1);
    expect(loopRes.endZ).toBeCloseTo(-340.2, 1);

    // Narrow west approach spur beside R2
    walkPolyline(world, sampleGround, westApproach, 0.35, 'e-west-approach');

    // Verify GLB building gap between R2 east edge and R4 west edge stays wide enough for walker diameter (0.9 m)
    const r2Box = new THREE.Box3().setFromObject(state.rootById.get('R2')!);
    const r4Box = new THREE.Box3().setFromObject(state.rootById.get('R4')!);
    expect(r4Box.min.x - r2Box.max.x).toBeGreaterThan(2.0);
  });

  it('continuously walks from G0 through A, B, canteen/basketball, central plaza, and hostel approach', () => {
    const route: [number, number][] = [
      ...register.roads['east-avenue'].lineWorldXZm.slice(0, 4), // [33.2, 7.8] -> [33.2, -104.55]
      ...register.roads['canteen-junction'].lineWorldXZm.slice(1, 3), // -> [-0.25, -104.55]
      ...register.roads['canteen'].lineWorldXZm.slice(1), // -> [-5.57, -191]
      ...register.roads['central-front'].lineWorldXZm.slice(1), // -> [-5.54, -238]
      ...register.roads['north-drive'].lineWorldXZm.slice(1), // -> [-5.54, -279]
      ...register.roads['bus-north'].lineWorldXZm.slice(2, 5), // -> [-51.1, -286]
      ...register.roads['hostel-approach'].lineWorldXZm.slice(1), // -> [-52.26, -340.2]
      ...register.roads['outside-hostel-wall'].lineWorldXZm.slice(2), // -> [-53.49, -347.25]
    ];
    walkPolyline(world, sampleGround, route, 0.4, 'G0-to-hostels');
    // Also verify D-to-R6 side lane end-to-end
    walkPolyline(world, sampleGround, register.roads['d-readers-lane'].lineWorldXZm, 0.4, 'd-readers-lane');
  });

  it('enforces L1 and L2 bridge decks strictly on storeys 3 and 4 with clear lower passages', () => {
    for (const [id, zCenter] of [['L1', -238], ['L2', -191]] as const) {
      expect(register.groups[id].deckFloorIndices).toEqual([2, 3]);
      const root = state.rootById.get(id)!;
      expect(root.children.length).toBe(3);

      const bridgeBox = new THREE.Box3().setFromObject(root);
      expect(bridgeBox.min.y, `${id} must stay well above ground & 2nd storey`).toBeGreaterThanOrEqual(7.3);
      expect(bridgeBox.max.y, `${id} rain cover height`).toBeLessThan(16.0);

      // Continuous east->west and west->east walks underneath each bridge pair
      walkPolyline(world, sampleGround, [[-24, zCenter], [-50, zCenter]], 0.35, `${id}-underpass-W`);
      walkPolyline(world, sampleGround, [[-50, zCenter], [-24, zCenter]], 0.35, `${id}-underpass-E`);
    }
  });

  it('08-NORTH restores the original surfaces and follows the R05 openings and steps', () => {
    const roots = state.rootById;
    const pilot = createPlazaPilot(state);
    const lane = roots.get('PATH')!.getObjectByName('PATH____D_and_R6___|___Side_lane_2') as THREE.Mesh;
    const original = lane.material;
    const originalGeometry = lane.geometry;
    const samples = collectPilotGroundMeshes(roots);
    expect(samples.filter(m => m instanceof THREE.Mesh && plazaTread(m))).toHaveLength(6);
    const ground = createGroundSampler([roots.get('BASE')!,roots.get('PATH')!], samples, () => true, () => []);
    try {
      pilot.setEnabled(true);
      const live = buildCollisionWorld(state, { includePlazaPilotColliders: true });
      expect(lane.geometry).toBe(originalGeometry);
      // Red paving belongs only around the pedestrian edges, never on the road.
      expect(lane.material).toBe(original);
      expect((lane.material as THREE.MeshStandardMaterial).color.getHex()).not.toBe(0xb95e4a);
      expect(ePiers(roots.get('R4')!)).toHaveLength(30);
      for (const [id, count] of [
        ['R5', 369],
        ['R6', 130],
        ['R4', 8],
      ] as const) {
        const detail = roots.get(id)!.getObjectByName(id + ' plaza details') as THREE.InstancedMesh;
        expect(detail.count).toBe(count);
        expect(detail.visible).toBe(true);
      }
      for (const [x, z, dir] of [
        [-21.38, -337.9, 1],
        [16, -317.9, 1],
        [16, -293, -1],
      ]) {
        expect(ground(x, z)).toBeCloseTo(0.295, 2);
        expect(resolveMove(live, x, z, 0, 0.18 * dir, ground).blocked).toBe(true);
        expect(resolveMove(live, x, z, 0, -0.18 * dir, ground).blocked).toBe(false);
      }
      pilot.setEnabled(false);
      expect(lane.material).toBe(original);
      expect(roots.get('R4')!.getObjectByName('R4 plaza details')!.visible).toBe(false);
      pilot.setEnabled(true);
      expect(roots.get('R5')!.children.filter((o) => o.name === 'R5 plaza details')).toHaveLength(1);
    } finally {
      pilot.dispose();
    }
    expect(lane.material).toBe(original);
    expect(roots.get('R5')!.getObjectByName('R5 plaza details')).toBeUndefined();
  });

  it('10 walks the E circuit and all return routes with the pilot collision rules', () => {
    const roots = state.rootById;
    const live = buildCollisionWorld(state, {
      includePlazaPilotColliders:true, includeWingsPilotColliders:true, includeBktPilotColliders:true,
    });
    const ground = createGroundSampler([roots.get('BASE')!,roots.get('PATH')!],
      collectPilotGroundMeshes(roots), () => true, () => []);
    const road = (name:string) => register.roads[name].lineWorldXZm;
    const loop = [...road('e-east'),...road('e-north').slice(1),...road('e-west').slice(1),...road('e-south').slice(1)];
    expect(walkPolyline(live,ground,loop,.35,'live E').steps).toBeGreaterThan(700);
    const trips: [number,number][][] = [road('d-readers-lane'), road('e-west-approach'),
      [[-52.26,-329.75],[-85,-329.75]], [[-53.49,-347.25],[-85,-347.25]],
      [[-24,-238],[-50,-238]], [[-24,-191],[-50,-191]]];
    for(const points of trips) walkPolyline(live,ground,[...points,...points.slice(0,-1).reverse()],.4,'return');
  }, 30000);

  it('walks the new approaches in both directions and keeps all road guides clear', async () => {
    const model = await parseShippedGlb();
    const campus = buildLiveState(model);
    const roots = campus.rootById;
    const canvas = { getContext: () => ({ fillText() {}, fillRect() {}, strokeRect() {} }) };
    vi.stubGlobal('document', { createElement: () => canvas });
    const changes = installCampusDetails(campus);
    const plaza = createPlazaPilot(campus);
    try {
      model.updateMatrixWorld(true);
      const path = roots.get('PATH')!;
      const base = roots.get('BASE')!;
      const health = roots.get('R6')!.getObjectByName('health-center')!;
      expect(health.position.x).toBeLessThan(0);
      expect(health.userData.lines).toEqual(['←  Health Center']);
      const paint = roots.get('K')!.getObjectByName('K____Sides_and_clerestories_1') as THREE.Mesh;
      expect((paint.material as THREE.MeshStandardMaterial).color.getHex()).toBe(0xffffff);
      const roof = new THREE.Box3().setFromObject(changes.cover);
      expect(roof.max.z).toBeCloseTo(shedWall.start, 2);
      expect(roof.min.z).toBeCloseTo(shedWall.end, 2);
      expect(roof.max.x).toBeCloseTo(shedWall.face, 3);
      expect(roof.min.x).toBeGreaterThan(44);
      // Check the actual road meshes, rather than the outlines of their
      // combined bounding boxes, at the two measured intersections.
      for (const [pattern, x, z] of [
        [/Canteen_drive/, -5.06, -154.97],
        [/North_perimeter/, -54.08, -378.94],
      ] as const) {
        const meshes: THREE.Mesh[] = [];
        path.traverse((m) => {
          if (m instanceof THREE.Mesh && pattern.test(m.name)) meshes.push(m);
        });
        expect(meshes.length).toBe(2);
        const cast = new THREE.Raycaster(new THREE.Vector3(x, 2, z), new THREE.Vector3(0, -1, 0));
        expect(cast.intersectObjects(meshes, false)).toHaveLength(0);
      }
      const cover = coverPlan(campus)!;
      for (const [x] of cover.path) expect(x + 1.585).toBeCloseTo(shedWall.face);
      expect(cover.posts).toHaveLength(8);
      const canteen = roots.get('K')!;
      for (const name of ['K____Removable_sheet_roof_4', 'K____VJIT___CANTEEN__type']) {
        expect(canteen.getObjectByName(name)?.visible, name).toBe(false);
      }
      const door = (x: number, z: number, yaw: number, pitch = 0) =>
        doorInReach(campus, { x, z, yaw, pitch });
      expect(door(13.5, -61.45, 0)).toBe('library');
      expect(door(22.55, -347.87, -Math.PI / 2)).toBe('auditorium');
      expect(door(13.5, -61.45, Math.PI)).toBeUndefined();
      expect(door(22.55, -347.87, -Math.PI / 2, 1)).toBeUndefined();
      expect(door(18.64, -347.87, -Math.PI / 2)).toBeUndefined();
      expect(door(13.5, -62.8, Math.PI)).toBeUndefined();
      const routes: [number, number][][] = [
        [[14.1, -318.61], [14.1, -341], [18.64, -341], [18.64, -347.87]],
        [[cover.centre(), -317], [cover.centre(), -330.9]],
        [
          [33.2, -57.5],
          [13.5, -57.5],
          [13.5, -61.45],
        ],
        [
          [14.1, -318.6],
          [14.1, -339.4],
          [18.64, -341],
          [18.64, -347.87],
          [22.55, -347.87],
        ],
        [
          [23, -329.4],
          [22, -337.8],
          [18.64, -341],
          [18.64, -347.87],
        ],
      ];
      for (const on of [false, true]) {
        plaza.setEnabled(on);
        const live = buildCollisionWorld(campus, {
          includePlazaPilotColliders: on,
          includeWingsPilotColliders: on,
          includeBktPilotColliders: on,
        });
        const ground = createGroundSampler(
          [base, path, ...changes.ground],
          collectPilotGroundMeshes(roots),
          () => on
        );
        for (const x of [20.45, 21.4]) expect(canPlaceOutside(live, ground, x, -40, 0, 0)).toBe(false);
        for (const [x, z] of cover.posts) expect(canPlaceOutside(live, ground, x, z, 0, 0)).toBe(false);
        for (const [x, z] of [
          ...[7.32, 11.13, 21.17, 26.16].map(x => [x, -326.45]),
          [12.82, -319.41], [15.38, -319.41],
          [13.5, -61.45],
          [22.55, -347.87],
        ])
          expect(canPlaceOutside(live, ground, x, z, 0, 0)).toBe(true);
        for (const points of routes) {
          walkPolyline(live, ground, [...points, ...points.slice(0, -1).reverse()], 0.18, 'approach');
        }
        for (const [name, road] of Object.entries(register.roads)) {
          await setImmediate();
          walkPolyline(live, ground, road.lineWorldXZm, 0.4, name);
        }
        for (const [x, z, dx, dz] of [
          [13.5, -61.45, 0, -1],
          [22.55, -347.87, 1, 0],
          [45.6, -320, 2, 0],
        ])
          expect(resolveMove(live, x, z, dx, dz, ground).blocked).toBe(true);
        for (const [x, z, dx, dz, distance] of [
          [23, -57.5, -1, 0, 10],
          [18.64, -340, 0, -1, 8],
        ]) {
          const ray = new THREE.Raycaster(
            new THREE.Vector3(x, 1.65, z),
            new THREE.Vector3(dx, 0, dz),
            0,
            distance
          );
          expect(ray.intersectObject(model, true).map((h) => h.object.name)).toEqual([]);
        }
      }
    } finally {
      plaza.dispose();
      changes.dispose();
      vi.unstubAllGlobals();
    }
  }, 60000);

  it('preserves distinct hostel gates, HS divider aligned to R3 midpoint, and road-free earth courtyards', () => {
    expect(register.groups.R1.floorsIncludingGround).toBe(4);
    expect(register.groups.R2.floorsIncludingGround).toBe(4);
    expect(register.groups.R3.floorsIncludingGround).toBe(4);
    expect(register.groups.R3.splitAtZMetres).toBeCloseTo(-338.5, 3);

    const r3Box = new THREE.Box3().setFromObject(state.rootById.get('R3')!);
    const hsBox = new THREE.Box3().setFromObject(state.rootById.get('HS')!);
    expect((r3Box.min.z + r3Box.max.z) / 2).toBeCloseTo(-338.5, 1);
    expect((hsBox.min.z + hsBox.max.z) / 2).toBeCloseTo(-338.5, 1);
    expect(hsBox.min.x).toBeLessThanOrEqual(-103.0);
    expect(hsBox.max.x).toBeGreaterThanOrEqual(-56.0);

    // Continuous street-to-court walk through BOTH gates
    walkPolyline(world, sampleGround, [[-52.26, -329.75], [-85, -329.75]], 0.35, 'boys-gate-entry');
    walkPolyline(world, sampleGround, [[-53.49, -347.25], [-85, -347.25]], 0.35, 'girls-gate-entry');

    // Cross-court movement blocked along entire HS length from both sides
    for (const testX of [-65, -79.5, -95]) {
      const nBlock = resolveMove(world, testX, -334, 0, -9, sampleGround);
      expect(nBlock.blocked, `HS north block at X=${testX}`).toBe(true);
      expect(nBlock.z).toBeGreaterThan(-338.5);

      const sBlock = resolveMove(world, testX, -343, 0, 9, sampleGround);
      expect(sBlock.blocked, `HS south block at X=${testX}`).toBe(true);
      expect(sBlock.z).toBeLessThan(-338.5);
    }

    // Center wall between gates stays solid
    const wallHit = resolveMove(world, -52.26, -338.5, -8, 0, sampleGround);
    expect(wallHit.blocked).toBe(true);
    expect(wallHit.x).toBeGreaterThan(-56.0);

    // Verify ZERO asphalt hits inside either hostel courtyard; only earth/dirt/stone/gravel surfaces
    const pathRoot = state.rootById.get('PATH')!;
    const streetBox = new THREE.Box3().setFromObject(
      pathRoot.children.find((c) => (c.userData?.name || c.name).includes('Street outside gates'))!
    );
    expect(streetBox.min.x).toBeGreaterThan(-56.0);

    const rc = new THREE.Raycaster();
    const down = new THREE.Vector3(0, -1, 0);
    const origin = new THREE.Vector3();
    let boysSamples = 0;
    let girlsSamples = 0;
    let totalHits = 0;
    for (let x = -101; x <= -58; x += 2) {
      // 16 z-rows in girls court (-355..-340) + 16 z-rows in boys court (-337..-322) = 704 unique sample coords
      for (const zRange of [[-355, -340], [-337, -322]] as const) {
        for (let z = zRange[0]; z <= zRange[1]; z += 1) {
          origin.set(x, 12, z);
          rc.set(origin, down);
          const hits = rc.intersectObject(pathRoot, true);
          expect(hits.length, `Court ground at (${x}, ${z})`).toBeGreaterThan(0);
          if (z > -338.5) boysSamples++;
          else girlsSamples++;
          for (const h of hits) {
            totalHits++;
            const matName =
              h.object instanceof THREE.Mesh && !Array.isArray(h.object.material)
                ? h.object.material.name
                : '';
            expect(
              /asphalt/i.test(matName),
              `Unexpected asphalt surface (${matName}) inside hostel court at (${x}, ${z})`
            ).toBe(false);
          }
        }
      }
    }
    expect(boysSamples).toBe(352);
    expect(girlsSamples).toBe(352);
    expect(boysSamples + girlsSamples).toBe(704);
    expect(totalHits).toBeGreaterThanOrEqual(1408); // 2 non-asphalt ground layers per coordinate
  });
});
