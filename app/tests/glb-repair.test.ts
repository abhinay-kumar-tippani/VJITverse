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
  resolveAnchors,
  resolveSpawnPose,
} from '../src/anchors';
import {
  MIN_WALK_GROUND_Y,
  buildCollisionWorld,
  findNearestSafePosition,
  isPointBlocked,
  isPositionWalkable,
  resolveMove,
} from '../src/collision';
import { R05_TRUNK_FOOTPRINTS } from '../src/trunks';
// @ts-expect-error ESM helper script without .d.ts
import { sanitizeRuntimeOverrides } from '../scripts/stage.mjs';

const repoRoot = path.resolve(__dirname, '../..');
const glbPath = path.join(repoRoot, 'assets/r05/VJITverse-Miniature.glb');
const registerPath = path.join(repoRoot, 'campus/r05.json');
const register = JSON.parse(fs.readFileSync(registerPath, 'utf8')) as CampusRegister;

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

function makeGroundSampler(rootById: Map<string, THREE.Object3D>) {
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

describe('Shipped R05 GLB repair regressions', () => {
  beforeAll(() => {
    const buf = fs.readFileSync(glbPath);
    rawGlbBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  });

  it('recovers R8 via preserved GLTFLoader userData.name when Map ID extra is omitted and rejects unknowns', async () => {
    const intact = await parseShippedGlb();
    expect(indexCampusRoots(intact, register).rootById.size).toBe(26);

    const stripped = await parseShippedGlb();
    const r8 = stripped.children.find((c) => c.userData?.['Map ID'] === 'R8');
    expect(r8).toBeTruthy();
    expect(r8!.name).not.toBe(register.groups.R8.nodeName); // GLTFLoader sanitizes spaces
    delete r8!.userData['Map ID'];
    const recovered = indexCampusRoots(stripped, register);
    expect(recovered.rootById.size).toBe(26);
    expect(recovered.rootById.get('R8')).toBe(r8);

    const unknown = await parseShippedGlb();
    const stray = new THREE.Group();
    stray.name = 'Unrecognized_Root';
    unknown.add(stray);
    expect(() => indexCampusRoots(unknown, register)).toThrow(/missing a recognised Map ID/);

    const dup = await parseShippedGlb();
    const dupNode = new THREE.Group();
    dupNode.userData['Map ID'] = 'R8';
    dup.add(dupNode);
    expect(() => indexCampusRoots(dup, register)).toThrow(/Duplicate Map ID/);
  });

  it('stops on real BASE/PATH support at plinth edges and recessed corners (straight, diagonal, sprint)', async () => {
    const sceneRoot = await parseShippedGlb();
    const state = buildLiveState(sceneRoot);
    const sampleGround = makeGroundSampler(state.rootById);
    const world = buildCollisionWorld(state);

    // West strafe from G0 spawn along Z=8 toward recessed plinth edge
    const west = resolveMove(world, 33.2, 8.0, -100, 0, sampleGround);
    expect(west.blocked).toBe(true);
    expect(west.x).toBeGreaterThan(-27.0);
    expect(sampleGround(west.x, west.z)).not.toBeNull();

    // South sprint past edge at Z=9.5 -> -0.85 bevel
    const south = resolveMove(world, 33.2, 8.0, 0, 10, sampleGround);
    expect(south.blocked).toBe(true);
    expect(south.z).toBeLessThan(10.0);
    expect(sampleGround(south.x, south.z)).not.toBeNull();

    // Diagonal sprint southwest toward recessed corner
    const diag = resolveMove(world, 33.2, 8.0, -70, 5, sampleGround);
    expect(diag.blocked).toBe(true);
    expect(sampleGround(diag.x, diag.z)).not.toBeNull();

    // East edge from G0 spawn
    const east = resolveMove(world, 33.2, 8.0, 20, 0, sampleGround);
    expect(east.blocked).toBe(true);
    expect(sampleGround(east.x, east.z)).not.toBeNull();
  });

  it('blocks G0 rear columns at Z -6.8 and avenue trunk near (26.71, -25) while keeping avenue open', async () => {
    const sceneRoot = await parseShippedGlb();
    const state = buildLiveState(sceneRoot);
    const sampleGround = makeGroundSampler(state.rootById);
    const world = buildCollisionWorld(state);

    // Walk straight north down avenue past rear columns and avenue trees
    const north = resolveMove(world, 33.2, 8.0, 0, -40, sampleGround);
    expect(north.blocked).toBe(false);
    expect(north.z).toBeCloseTo(-32.0, 2);

    // At Z=-6.8, strafing right hits right rear column (X = 38.05)
    const rightCol = resolveMove(world, 33.2, -6.8, 6.0, 0, sampleGround);
    expect(rightCol.blocked).toBe(true);
    expect(rightCol.x).toBeLessThan(37.65);

    // At Z=-6.8, strafing left hits left rear column (X = 28.35)
    const leftCol = resolveMove(world, 33.2, -6.8, -6.0, 0, sampleGround);
    expect(leftCol.blocked).toBe(true);
    expect(leftCol.x).toBeGreaterThan(28.75);

    // At Z=-25, strafing west stops short of trunk near (26.71, -25)
    const trunkHit = resolveMove(world, 33.2, -25.0, -10.0, 0, sampleGround);
    expect(trunkHit.blocked).toBe(true);
    expect(trunkHit.x).toBeGreaterThan(26.71);

    // Confirm all 246 trunk tuples are loaded in collision world
    const circleCount = world.colliders.filter((c) => c.kind === 'circle').length;
    expect(circleCount).toBe(246);
    expect(Object.values(R05_TRUNK_FOOTPRINTS).flat().length).toBe(246);
  });

  it('keeps all 18 road centrelines, L1/L2 underpasses, E loop, and both HG gates walkable with valid support', async () => {
    const sceneRoot = await parseShippedGlb();
    const state = buildLiveState(sceneRoot);
    const sampleGround = makeGroundSampler(state.rootById);
    const world = buildCollisionWorld(state);

    for (const [roadId, road] of Object.entries(register.roads)) {
      const pts = road.lineWorldXZm;
      for (let i = 0; i < pts.length - 1; i++) {
        const [ax, az] = pts[i];
        const [bx, bz] = pts[i + 1];
        const len = Math.hypot(bx - ax, bz - az);
        const steps = Math.max(1, Math.ceil(len / 0.5));
        let prevY: number | null = null;
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          const x = ax + (bx - ax) * t;
          const z = az + (bz - az) * t;
          const gy = sampleGround(x, z);
          expect(gy, `Road ${roadId} ground at (${x.toFixed(2)}, ${z.toFixed(2)})`).not.toBeNull();
          if (prevY !== null && gy !== null) {
            expect(Math.abs(gy - prevY), `Road ${roadId} step`).toBeLessThanOrEqual(0.45);
          }
          expect(
            isPointBlocked(world, x, z),
            `Road ${roadId} blocked at (${x.toFixed(2)}, ${z.toFixed(2)})`
          ).toBeNull();
          prevY = gy;
        }
      }
    }

    // Both HG openings allow passage straight west into separate courts; HS blocks crossing
    const boysIn = resolveMove(world, -51.8, -329.75, -12, 0, sampleGround);
    expect(boysIn.blocked).toBe(false);
    expect(boysIn.x).toBeLessThan(-60);

    const girlsIn = resolveMove(world, -51.8, -347.25, -12, 0, sampleGround);
    expect(girlsIn.blocked).toBe(false);
    expect(girlsIn.x).toBeLessThan(-60);

    const crossDivider = resolveMove(world, -79.5, -335.0, 0, -6, sampleGround);
    expect(crossDivider.blocked).toBe(true);
    expect(crossDivider.z).toBeGreaterThan(-338.5);
  });

  it('validates unified G0 pose, all 21 active visits, HG two-gate chooser, and dynamic R1/R2 heading', async () => {
    const sceneRoot = await parseShippedGlb();
    const state = buildLiveState(sceneRoot);
    const sampleGround = makeGroundSampler(state.rootById);
    const world = buildCollisionWorld(state);
    const ctx = { collisionWorld: world, sampleGround };

    const spawn = resolveSpawnPose(state, ctx);
    const anchors = resolveAnchors(state, ctx);
    const g0 = anchors.find((a) => a.id === 'G0')!;
    expect(spawn.valid).toBe(true);
    expect(g0.approachWorldXZ).toEqual([spawn.x, spawn.z]);
    expect(g0.approachYaw).toBe(spawn.yaw);
    expect(g0.approachPitch).toBe(0.31);

    // Every direct Visit (20) plus HG gate choices (2) must be valid & ground-supported
    let directCount = 0;
    for (const a of anchors) {
      if (a.id === 'HG') {
        expect(a.approachWorldXZ).toBeUndefined();
        expect(a.gateChoices?.length).toBe(2);
        for (const c of a.gateChoices!) {
          expect(c.approachValid, `HG ${c.id} valid`).toBe(true);
          expect(isPositionWalkable(world, c.approachWorldXZ[0], c.approachWorldXZ[1], sampleGround)).toBe(true);
          expect(c.approachYaw).toBeCloseTo(Math.PI / 2, 3);
        }
      } else if (a.id === 'HS' || a.id === 'R3') {
        expect(a.approachWorldXZ).toBeUndefined();
        expect(a.relatedPlaceId).toBe('HG');
      } else {
        directCount++;
        expect(a.approachValid, `Anchor ${a.id} valid`).toBe(true);
        expect(a.approachWorldXZ, `Anchor ${a.id} coords`).toBeTruthy();
        expect(
          isPositionWalkable(world, a.approachWorldXZ![0], a.approachWorldXZ![1], sampleGround),
          `Anchor ${a.id} walkable & supported at ${a.approachWorldXZ}`
        ).toBe(true);
      }
    }
    expect(directCount).toBe(20);

    // R1 and R2 face straight west into their respective HG openings
    const r1 = anchors.find((a) => a.id === 'R1')!;
    const r2 = anchors.find((a) => a.id === 'R2')!;
    expect(r1.approachYaw).toBeCloseTo(Math.PI / 2, 3);
    expect(r2.approachYaw).toBeCloseTo(Math.PI / 2, 3);
    expect(r1.approachPitch).toBe(0.37);
    expect(r2.approachPitch).toBe(0.37);

    // Check R4 (E Block) framing matches camera trial
    const r4 = anchors.find((a) => a.id === 'R4')!;
    expect(r4.approachWorldXZ![0]).toBeCloseTo(23.0, 2);
    expect(r4.approachWorldXZ![1]).toBeCloseTo(-329.4, 2);
    expect(r4.approachYaw).toBeCloseTo(0.236, 2);
    expect(r4.approachPitch).toBe(0.115);
  });

  it('handles both reversible R8 review fixtures idempotently with synced labels and safe recovery', async () => {
    const sceneRoot = await parseShippedGlb();
    const state = buildLiveState(sceneRoot);
    const sampleGround = makeGroundSampler(state.rootById);

    // Fixture 1: widthM 55, label "Test A" (applied twice)
    const fix1 = {
      baseRevision: '05',
      groups: { R8: { widthM: 55, label: 'Test A' } },
    };
    applyCampusOverrides(state, fix1);
    const world1a = buildCollisionWorld(state);
    const anchor1a = resolveAnchors(state, { collisionWorld: world1a, sampleGround }).find((a) => a.id === 'R8')!;

    applyCampusOverrides(state, fix1);
    const world1b = buildCollisionWorld(state);
    const anchor1b = resolveAnchors(state, { collisionWorld: world1b, sampleGround }).find((a) => a.id === 'R8')!;

    expect(anchor1a.approachWorldXZ).toEqual(anchor1b.approachWorldXZ);
    expect(anchor1a.label).toBe('Test A');
    expect(world1b.colliders.find((c) => c.groupId === 'R8' && c.kind === 'polyShell')?.label).toBe('Test A');
    expect(world1b.colliders.find((c) => c.groupId === 'R8' && c.kind === 'circle')?.label).toBe('Test A trunk');
    // Scaled local approach X≈49.6 is off the slab, so resolver must fall back onto supported avenue
    expect(anchor1b.approachValid).toBe(true);
    expect(anchor1b.approachUsedFallback).toBe(true);
    expect(
      isPositionWalkable(world1b, anchor1b.approachWorldXZ![0], anchor1b.approachWorldXZ![1], sampleGround)
    ).toBe(true);

    // If a player stood where the widened wall grew, nearest safe position recovers onto clear ground
    const recovered = findNearestSafePosition(world1b, 20, -57.5, sampleGround);
    expect(recovered).not.toBeNull();
    expect(isPositionWalkable(world1b, recovered!.x, recovered!.z, sampleGround)).toBe(true);

    // Fixture 2: originXYZm [0.5, 0, -57.5], widthM 38, label "Test A" (applied twice)
    const fix2 = {
      baseRevision: '05',
      groups: { R8: { originXYZm: [0.5, 0, -57.5], widthM: 38, label: 'Test A' } },
    };
    applyCampusOverrides(state, fix2);
    applyCampusOverrides(state, fix2);
    const world2 = buildCollisionWorld(state);
    const anchor2 = resolveAnchors(state, { collisionWorld: world2, sampleGround }).find((a) => a.id === 'R8')!;
    expect(anchor2.approachValid).toBe(true);
    expect(anchor2.approachWorldXZ![0]).toBeCloseTo(35.111, 2);
    expect(anchor2.label).toBe('Test A');
    expect(world2.colliders.find((c) => c.groupId === 'R8' && c.kind === 'polyShell')?.label).toBe('Test A');

    // Revert to empty overrides
    applyCampusOverrides(state, { baseRevision: '05', groups: {} });
    const worldBase = buildCollisionWorld(state);
    const anchorBase = resolveAnchors(state, { collisionWorld: worldBase, sampleGround }).find((a) => a.id === 'R8')!;
    expect(state.rootById.get('R8')!.position.toArray()).toEqual([-0.5, 0, -57.5]);
    expect(state.rootById.get('R8')!.scale.toArray()).toEqual([1, 1, 1]);
    expect(anchorBase.label).toBe('A Block');
    expect(anchorBase.approachWorldXZ![0]).toBeCloseTo(33.2, 2);
    expect(worldBase.colliders.find((c) => c.groupId === 'R8' && c.kind === 'polyShell')?.label).toBe('A Block');
  });

  it('disables Visit with a reason when an extreme override blocks every candidate frontage', async () => {
    const sceneRoot = await parseShippedGlb();
    const state = buildLiveState(sceneRoot);
    const sampleGround = makeGroundSampler(state.rootById);
    applyCampusOverrides(state, {
      baseRevision: '05',
      groups: { R8: { widthM: 110, label: 'Oversized A' } },
    });
    const world = buildCollisionWorld(state);
    const anchor = resolveAnchors(state, { collisionWorld: world, sampleGround }).find((a) => a.id === 'R8')!;
    expect(anchor.approachValid).toBe(false);
    expect(anchor.approachDisabledReason).toBeTruthy();

    applyCampusOverrides(state, { baseRevision: '05', groups: {} });
  });

  it('strips change-note source paths during staging while keeping runtime fields', () => {
    const cleaned = sanitizeRuntimeOverrides({
      baseRevision: '05',
      groups: {
        R8: {
          label: 'A Block',
          originXYZm: [-0.5, 0, -57.5],
          widthM: 37,
          depthM: 59,
          source: 'review-only/demo-note',
          privateMeta: 'secret',
        },
      },
    });
    expect(cleaned).toEqual({
      baseRevision: '05',
      groups: {
        R8: {
          label: 'A Block',
          originXYZm: [-0.5, 0, -57.5],
          widthM: 37,
          depthM: 59,
        },
      },
    });
    expect(JSON.stringify(cleaned)).not.toContain('review-only/demo-note');
  });
});
