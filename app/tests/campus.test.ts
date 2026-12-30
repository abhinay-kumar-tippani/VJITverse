import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  CampusRegister,
  CampusState,
  applyCampusOverrides,
  checkJoinWarnings,
  indexCampusRoots,
  validateOverrides,
} from '../src/campus';
import { resolveAnchors, resolveSpawnPose } from '../src/anchors';
import { buildCollisionWorld, isPositionWalkable, resolveMove } from '../src/collision';
import { createOverviewController } from '../src/overview';

const registerPath = path.resolve(__dirname, '../../campus/r05.json');
const register = JSON.parse(fs.readFileSync(registerPath, 'utf8')) as CampusRegister;

function createMockCampusScene(): CampusState {
  const sceneRoot = new THREE.Group();
  for (const [id, def] of Object.entries(register.groups)) {
    const g = new THREE.Group();
    g.name = def.nodeName;
    g.userData['Map ID'] = id;
    g.position.set(def.originXYZm[0], def.originXYZm[1], def.originXYZm[2]);
    // Give BASE a realistic bounding box for bounds derivation
    if (id === 'BASE') {
      const geo = new THREE.BoxGeometry(211.86, 4.4, 400.64);
      const mesh = new THREE.Mesh(geo);
      mesh.position.set(-55.84, -2.2, -190.02);
      g.add(mesh);
    }
    sceneRoot.add(g);
  }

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

describe('VJITverse R05 campus contract', () => {
  it('indexes all 26 unique root Map IDs and rejects missing or duplicate IDs', () => {
    const state = createMockCampusScene();
    expect(state.rootById.size).toBe(26);
    expect(state.resolvedGroups.get('R8')?.floorsIncludingGround).toBe(3);
    expect(state.resolvedGroups.get('R4')?.floorsIncludingGround).toBe(6);

    const dupScene = new THREE.Group();
    for (const [id, def] of Object.entries(register.groups)) {
      const g = new THREE.Group();
      g.userData['Map ID'] = id;
      g.name = def.nodeName;
      dupScene.add(g);
    }
    const extra = new THREE.Group();
    extra.userData['Map ID'] = 'R8';
    dupScene.add(extra);
    expect(() => indexCampusRoots(dupScene, register)).toThrow(/Duplicate Map ID/);
  });

  it('matches exact nodeName when Map ID extra is omitted', () => {
    const sceneRoot = new THREE.Group();
    for (const [, def] of Object.entries(register.groups)) {
      const g = new THREE.Group();
      g.name = def.nodeName;
      sceneRoot.add(g);
    }
    const { rootById } = indexCampusRoots(sceneRoot, register);
    expect(rootById.size).toBe(26);
  });

  it('rejects invalid plan factors and lets a later measurement replace one dimension', () => {
    const state = createMockCampusScene();
    const plan = { baseRevision: '05', planScaleXZ: 1.25, groups: { R8: { widthM: 44 } } };
    for (const planScaleXZ of [0, -1, Infinity, NaN, '1.25', null]) {
      expect(() => applyCampusOverrides(state, { ...plan, planScaleXZ })).toThrow(/planScaleXZ/);
    }
    applyCampusOverrides(state, plan);
    expect(state.resolvedGroups.get('R8')).toMatchObject({ widthM: 44, depthM: 73.75 });
    expect(state.rootById.get('R8')!.scale.toArray()).toEqual([44 / 37, 1, 1.25]);
    applyCampusOverrides(state, { baseRevision: '05', groups: {} });
    expect(state.rootById.get('R8')!.scale.toArray()).toEqual([1, 1, 1]);
  });

  it('reproduces R05 baseline with empty overrides and applies edits idempotently', () => {
    const state = createMockCampusScene();
    const r8Base = state.rootById.get('R8')!;
    expect(r8Base.position.toArray()).toEqual([-0.5, 0, -57.5]);
    expect(r8Base.scale.toArray()).toEqual([1, 1, 1]);

    const edit = {
      baseRevision: '05',
      groups: {
        R8: {
          label: 'A Block (Test Shift)',
          originXYZm: [2.5, 0, -60.5],
          widthM: 40,
          depthM: 62,
          source: 'tests/campus.test.ts',
        },
      },
    };

    applyCampusOverrides(state, edit);
    const p1 = r8Base.position.toArray();
    const s1 = r8Base.scale.toArray();
    const a1 = resolveAnchors(state).find((a) => a.id === 'R8')!;

    // Apply identical override a second time — must not compound!
    applyCampusOverrides(state, edit);
    expect(r8Base.position.toArray()).toEqual(p1);
    expect(r8Base.scale.toArray()).toEqual(s1);
    expect(r8Base.scale.y).toBe(1); // Y scale retained
    expect(a1.label).toBe('A Block (Test Shift)');

    // Restore empty overrides and confirm exact baseline returns
    applyCampusOverrides(state, { baseRevision: '05', groups: {} });
    expect(r8Base.position.toArray()).toEqual([-0.5, 0, -57.5]);
    expect(r8Base.scale.toArray()).toEqual([1, 1, 1]);
    expect(state.resolvedGroups.get('R8')?.label).toBe('A Block');
  });

  it('rejects invalid overrides before mutating scene state', () => {
    const state = createMockCampusScene();
    expect(() =>
      validateOverrides(register, { baseRevision: '04', groups: {} })
    ).toThrow(/baseRevision/);
    expect(() =>
      validateOverrides(register, { baseRevision: '05', groups: { R99: {} } })
    ).toThrow(/R99/);
    expect(() =>
      validateOverrides(register, { baseRevision: '05', groups: { R8: { widthM: -5 } } })
    ).toThrow(/widthM/);
    expect(() =>
      validateOverrides(register, {
        baseRevision: '05',
        groups: { R8: { originXYZm: [1, NaN, 2] } },
      })
    ).toThrow(/originXYZm/);
    expect(() =>
      validateOverrides(register, {
        baseRevision: '05',
        groups: { G0: { widthM: 10 } },
      })
    ).toThrow(/draftWidthM/);
    expect(() =>
      validateOverrides(register, {
        baseRevision: '05',
        groups: { R8: { floors: 99 } },
      })
    ).toThrow(/Unsupported override field/);

    // Ensure R8 stayed untouched after rejected overrides
    expect(state.rootById.get('R8')!.position.toArray()).toEqual([-0.5, 0, -57.5]);
  });

  it('flags join warnings when G0 or R3 shifts away from its partner', () => {
    const state = createMockCampusScene();
    expect(checkJoinWarnings(state)).toEqual([]);

    applyCampusOverrides(state, {
      baseRevision: '05',
      groups: { G0: { originXYZm: [38, 0, 0] } },
    });
    const warnings = checkJoinWarnings(state);
    expect(warnings.some((w) => w.includes('G0'))).toBe(true);
  });
});

describe('VJITverse R05 collision and navigation checks', () => {
  it('spawns outside G0, keeps avenue open, and blocks gatehouse/pier', () => {
    const state = createMockCampusScene();
    const world = buildCollisionWorld(state);
    const spawn = resolveSpawnPose(state);

    expect(isPositionWalkable(world, spawn.x, spawn.z)).toBe(true);
    // Walk straight north through G0 opening past A (left) and B
    expect(isPositionWalkable(world, 33.2, 0)).toBe(true);
    expect(isPositionWalkable(world, 33.2, -57.5)).toBe(true);
    expect(isPositionWalkable(world, 33.2, -104.55)).toBe(true);

    // Gatehouse (left) and right granite pier block
    expect(isPositionWalkable(world, 33.2 - 7.5, -2.0)).toBe(false);
    expect(isPositionWalkable(world, 33.2 + 7.0, -0.5)).toBe(false);
  });

  it('preserves courtyard voids in A (R8) and D (R5) while blocking shells', () => {
    const state = createMockCampusScene();
    const world = buildCollisionWorld(state);

    // Center of A Block courtyard is open
    expect(isPositionWalkable(world, -0.5, -57.5)).toBe(true);
    // Enter the east lobby, with a solid wall immediately beside it.
    expect(isPositionWalkable(world, -0.5 + 14.0, -57.5)).toBe(true);
    expect(isPositionWalkable(world, -0.5 + 14.0, -54.5)).toBe(false);

    // Center of D Block courtyard is open
    expect(isPositionWalkable(world, -20.0, -315.5)).toBe(true);
    // Solid wing of D Block blocks
    expect(isPositionWalkable(world, -20.0 + 15.0, -315.5)).toBe(false);
  });

  it('keeps ground passages clear beneath bridges L1 and L2', () => {
    const state = createMockCampusScene();
    const world = buildCollisionWorld(state);

    expect(isPositionWalkable(world, -37, -238)).toBe(true);
    expect(isPositionWalkable(world, -37, -191)).toBe(true);
  });

  it('keeps both hostel gates open while blocking HG wall segments and HS divider', () => {
    const state = createMockCampusScene();
    const world = buildCollisionWorld(state);

    // Both gates open
    expect(isPositionWalkable(world, -56, -329.75)).toBe(true); // Boys gate
    expect(isPositionWalkable(world, -56, -347.25)).toBe(true); // Girls gate

    // Solid center wall at Z -338.5 and corrugated divider HS
    expect(isPositionWalkable(world, -56, -338.5)).toBe(false);
    expect(isPositionWalkable(world, -79.5, -338.5)).toBe(false);

    // Moving straight across HS stops cleanly
    const res = resolveMove(world, -79.5, -335.0, 0, -6.0);
    expect(res.blocked).toBe(true);
    expect(res.z).toBeGreaterThan(-338.5);
  });

  it('keeps all featured exterior approaches walkable and E loop clear', () => {
    const state = createMockCampusScene();
    const world = buildCollisionWorld(state);
    const anchors = resolveAnchors(state);

    for (const a of anchors) {
      if (a.approachWorldXZ) {
        const ok = isPositionWalkable(world, a.approachWorldXZ[0], a.approachWorldXZ[1]);
        expect(ok, `Approach for ${a.id} at ${a.approachWorldXZ} should be walkable`).toBe(
          true
        );
      }
      if (a.gateChoices) {
        for (const c of a.gateChoices) {
          const ok = isPositionWalkable(world, c.approachWorldXZ[0], c.approachWorldXZ[1]);
          expect(ok, `HG gate choice ${c.id} at ${c.approachWorldXZ} should be walkable`).toBe(
            true
          );
        }
      }
    }

    // E Block perimeter loop including narrow west lane beside R2
    expect(isPositionWalkable(world, 42.07, -360)).toBe(true); // east
    expect(isPositionWalkable(world, -6.5, -381.23)).toBe(true); // north
    expect(isPositionWalkable(world, -52.5, -360)).toBe(true); // west
    expect(isPositionWalkable(world, -6.5, -340.2)).toBe(true); // south
  });

  it('orients overview camera with north (-Z) pointing right and west (-X) up', () => {
    const ov = createOverviewController();
    const bounds = new THREE.Box3(
      new THREE.Vector3(-162, -4, -390),
      new THREE.Vector3(49, 1, 10)
    );
    ov.fitBounds(bounds, 1280, 720);

    const g0 = ov.projectWorldXZ(33.2, 0, 1280, 720);
    const eBlock = ov.projectWorldXZ(-6.5, -360, 1280, 720);
    const bus = ov.projectWorldXZ(-108, -224.5, 1280, 720);

    // North (-Z) must appear to the RIGHT of south (+Z)
    expect(eBlock.x).toBeGreaterThan(g0.x);
    // West (-X) must appear ABOVE east (+X)
    expect(bus.y).toBeLessThan(g0.y);
  });
});
