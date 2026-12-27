import { siteProps } from './site-finishes';
import * as THREE from 'three';
import { coverPlan, entranceOutline, entrances } from './entrances';
import { CampusState, localToWorldXZ } from './campus';
import {
  R7_WORKSHOP_BAY_HALF_W,
  R7_WORKSHOP_FRONT_Z,
  R7_WORKSHOP_LINING_THICKNESS,
  R7_WORKSHOP_LOCAL_CENTER_X,
  R7_WORKSHOP_PIER_THICKNESS,
  R7_WORKSHOP_STAIR_FRONT_Z,
} from './pilot-bkt';
import {
  C_ADMIN_COLS_LOCAL_Z,
  C_ADMIN_COL_HALF,
  C_ADMIN_COL_LOCAL_X,
  C_ADMIN_DOOR_HALF_Z,
  C_ADMIN_DOOR_LOCAL_X_MAX,
  C_CORNER_TOWER_LOCAL_X_MAX,
  C_EAST_WALL_LOCAL_X,
  C_ENTRANCE_LOCAL_Z,
  C_GLASS_BAY_LOCAL_X_MAX,
  N_EAST_WALL_LOCAL_X,
  N_ENTRANCE_LOCAL_Z,
  P_INNER_COLS_LOCAL_Z,
  P_INNER_COL_HALF,
  P_INNER_COL_LOCAL_X,
  P_PLANTER_LOCAL_X_RANGE,
  P_PLANTER_LOCAL_Z_RANGES,
  S_EAST_WALL_LOCAL_X,
  S_ENTRANCE_LOCAL_Z,
  WING_CHEEK_FIN_DEPTH_M,
  WING_CHEEK_FIN_INNER_DZ,
  WING_CHEEK_FIN_OUTER_DZ,
  WING_DOOR_DEPTH_M,
  WING_DOOR_HALF_Z,
  WING_FIN_DEPTH_M,
  WING_FIN_INNER_DZ,
  WING_FIN_OUTER_DZ,
  WING_PLANTER_DEPTH_M,
  WING_PLANTER_INNER_DZ,
  WING_PLANTER_OUTER_DZ,
} from './pilot-wings';
import { ePiers } from './pilot-plaza';
import { R05_TRUNK_FOOTPRINTS } from './trunks';

export type PointXZ = [number, number];

/** Returns real ground surface Y (metres) when supported, or null over voids / bevel drops. */
export type GroundSampler = (x: number, z: number) => number | null;

export const MAX_STEP_M = 0.45;
export const MIN_WALK_GROUND_Y = -0.25;

export interface BoxCollider {
  kind: 'box';
  groupId: string;
  label: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface PolyShellCollider {
  kind: 'polyShell';
  groupId: string;
  label: string;
  outer: PointXZ[];
  voids: PointXZ[][];
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface CircleCollider {
  kind: 'circle';
  groupId: string;
  label: string;
  cx: number;
  cz: number;
  radius: number;
}

export type Collider = BoxCollider | PolyShellCollider | CircleCollider;

export interface CampusBoundsXZ {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface CollisionWorld {
  bounds: CampusBoundsXZ;
  colliders: Collider[];
  playerRadius: number;
}

const SOLID_BUILDING_IDS = new Set([
  'N',
  'S',
  'C',
  'R8',
  'R7',
  'R5',
  'R4',
  'R1',
  'R2',
  'R3',
  'K',
  'R6',
]);

function makeBoxCollider(
  groupId: string,
  label: string,
  p0: PointXZ,
  p1: PointXZ
): BoxCollider {
  return {
    kind: 'box',
    groupId,
    label,
    minX: Math.min(p0[0], p1[0]),
    maxX: Math.max(p0[0], p1[0]),
    minZ: Math.min(p0[1], p1[1]),
    maxZ: Math.max(p0[1], p1[1]),
  };
}

function pointInPolygonXZ(x: number, z: number, poly: PointXZ[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const zi = poly[i][1];
    const xj = poly[j][0];
    const zj = poly[j][1];
    const intersect =
      zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function polyBounds(poly: PointXZ[]): CampusBoundsXZ {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [x, z] of poly) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return { minX, maxX, minZ, maxZ };
}

function distToSegmentSq(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const vx = bx - ax;
  const vz = bz - az;
  const wx = px - ax;
  const wz = pz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq <= 1e-12) return wx * wx + wz * wz;
  const t = Math.max(0, Math.min(1, (wx * vx + wz * vz) / lenSq));
  const cx = ax + t * vx;
  const cz = az + t * vz;
  const dx = px - cx;
  const dz = pz - cz;
  return dx * dx + dz * dz;
}

/**
 * Rebuild all simplified 2D XZ colliders from the current CampusState.
 * Bridges (L1, L2), open courtyards (A/R8, D/R5, hostel courts), and gate openings
 * (G0 central avenue, HG boys & girls gates) remain walkable.
 */
export interface CollisionWorldOptions {
  playerRadius?: number;
  /** Temporary local 07-BOOTH study delta (metres forward along G0 local +Z). Always 0 in default/pilot modes. */
  g0BoothForwardM?: number;
  /** Stage 08a pilot-scoped colliders for T hoop posts, R7 east canopy columns, and north workshop bay (off in baseline mode). */
  includeBktPilotColliders?: boolean;
  /** Stage 08b pilot-scoped colliders for S/N planters, P inner columns & planters, and C vestibule columns (off in baseline mode). */
  includeWingsPilotColliders?: boolean;
  includePlazaPilotColliders?: boolean;
}

export function buildCollisionWorld(
  state: CampusState,
  playerRadiusOrOpts: number | CollisionWorldOptions = 0.45
): CollisionWorld {
  const playerRadius =
    typeof playerRadiusOrOpts === 'number'
      ? playerRadiusOrOpts
      : (playerRadiusOrOpts.playerRadius ?? 0.45);
  const g0BoothForwardM =
    typeof playerRadiusOrOpts === 'number'
      ? 0
      : (playerRadiusOrOpts.g0BoothForwardM ?? 0);
  const includeBktPilotColliders =
    typeof playerRadiusOrOpts === 'number'
      ? false
      : Boolean(playerRadiusOrOpts.includeBktPilotColliders);
  const includeWingsPilotColliders =
    typeof playerRadiusOrOpts === 'number'
      ? false
      : Boolean(playerRadiusOrOpts.includeWingsPilotColliders);
  const colliders: Collider[] = [];

  // 1. Display slab perimeter bounds (conservative inward margin of 1.5 m)
  const baseObj = state.rootById.get('BASE');
  let bounds: CampusBoundsXZ = {
    minX: -161,
    maxX: 47.5,
    minZ: -388.5,
    maxZ: 8.8,
  };
  if (baseObj) {
    baseObj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(baseObj);
    if (!box.isEmpty()) {
      const m = 1.25;
      bounds = {
        minX: box.min.x + m,
        maxX: box.max.x - m,
        minZ: box.min.z + m,
        maxZ: box.max.z - m,
      };
    }
  }

  // Helper to resolve current override-aware label once for every collider.
  const labelFor = (id: string, fallback: string) =>
    state.resolvedGroups.get(id)?.label ?? fallback;

  // 2. Building outlines (with courtyard voids preserved for R8 and R5)
  for (const id of SOLID_BUILDING_IDS) {
    const def = state.register.groups[id];
    const root = state.rootById.get(id);
    if (!def || !root || !def.approxOutlineLocalXZm) continue;

    root.updateMatrixWorld(true);
    const outer = entranceOutline(id, def.approxOutlineLocalXZm).map(([lx, lz]) =>
      localToWorldXZ(root, lx, lz)
    );
    const voids = (def.approxVoidsLocalXZm ?? []).map((ring) =>
      ring.map(([lx, lz]) => localToWorldXZ(root, lx, lz))
    );
    const b = polyBounds(outer);

    colliders.push({
      kind: 'polyShell',
      groupId: id,
      label: labelFor(id, def.label),
      outer,
      voids,
      ...b,
    });
  }

  for (const [id, name, x, z, w, d] of siteProps(state)) {
    const root = state.rootById.get(id);
    if (root)
      colliders.push(
        makeBoxCollider(
          id,
          name,
          localToWorldXZ(root, x - w / 2, z - d / 2),
          localToWorldXZ(root, x + w / 2, z + d / 2)
        )
      );
  }
  for (const [x, z] of coverPlan(state)?.posts ?? []) {
    colliders.push(makeBoxCollider('TREES', 'Boundary shed post', [x - 0.13, z - 0.13], [x + 0.13, z + 0.13]));
  }
  for (const side of [-1, 1]) {
    const e = state.rootById.get('R4'),
      a = state.rootById.get('R8');
    const { x, z, half } = entrances.R4;
    if (e)
      colliders.push(
        makeBoxCollider(
          'R4',
          'Main grille',
          localToWorldXZ(e, x + side * (half - 0.5), z + 0.32),
          localToWorldXZ(e, x + side * half, z + 0.82)
        )
      );
    if (a)
      colliders.push(
        makeBoxCollider(
          'R8',
          'A Block canopy',
          localToWorldXZ(a, 20.84, side * 2.47),
          localToWorldXZ(a, 21.28, side * 2.87)
        )
      );
  }

  // 3. Main Gate G0 — split into left gatehouse, right granite pier, rear columns, and flanking walls.
  // Central avenue opening (approx local X [-4.4, 4.4] clear for radius 0.45) stays completely open.
  const g0 = state.rootById.get('G0');
  if (g0) {
    const g0Label = labelFor('G0', 'Main gate');
    g0.updateMatrixWorld(true);
    colliders.push(
      makeBoxCollider(
        'G0',
        `${g0Label} left gatehouse`,
        localToWorldXZ(g0, -10.8, -6.2 + g0BoothForwardM),
        localToWorldXZ(g0, -5.2, 1.6 + g0BoothForwardM)
      ),
      makeBoxCollider(
        'G0',
        `${g0Label} right granite pier`,
        localToWorldXZ(g0, 5.1, -1.6),
        localToWorldXZ(g0, 9.4, 1.55)
      ),
      // Rear lattice support columns verified from R05 GLB (local Z [-7.25, -5.67], X ±[4.85, 6.27])
      makeBoxCollider(
        'G0',
        `${g0Label} rear column (left)`,
        localToWorldXZ(g0, -6.27, -7.25),
        localToWorldXZ(g0, -4.85, -5.67)
      ),
      makeBoxCollider(
        'G0',
        `${g0Label} rear column (right)`,
        localToWorldXZ(g0, 4.85, -7.25),
        localToWorldXZ(g0, 6.27, -5.67)
      ),
      makeBoxCollider(
        'G0',
        `${g0Label} west boundary wall`,
        localToWorldXZ(g0, -60.2, -0.5),
        localToWorldXZ(g0, -10.8, 0.2)
      ),
      makeBoxCollider(
        'G0',
        `${g0Label} east boundary wall`,
        localToWorldXZ(g0, 9.4, -0.5),
        localToWorldXZ(g0, 11.3, 0.2)
      )
    );
  }

  // 4. Hostel frontage wall HG — split around BOTH gate openings so both gates stay open.
  // Baseline HG origin is [-56, 0, -338.5]; boys gate local Z ≈ +8.75, girls gate local Z ≈ -8.75.
  const hg = state.rootById.get('HG');
  if (hg) {
    const hgLabel = labelFor('HG', 'Hostel wall and two gates');
    hg.updateMatrixWorld(true);
    const halfWallX = 0.35;
    const gateHalfZ = 2.6;
    const boysZ = 8.75;
    const girlsZ = -8.75;
    // South wall segment (from R1 north face to boys gate)
    colliders.push(
      makeBoxCollider(
        'HG',
        `${hgLabel} (south)`,
        localToWorldXZ(hg, -halfWallX, boysZ + gateHalfZ),
        localToWorldXZ(hg, halfWallX, 18.8)
      )
    );
    // Center wall segment (between boys gate and girls gate, meeting HS)
    colliders.push(
      makeBoxCollider(
        'HG',
        `${hgLabel} (center)`,
        localToWorldXZ(hg, -halfWallX, girlsZ + gateHalfZ),
        localToWorldXZ(hg, halfWallX, boysZ - gateHalfZ)
      )
    );
    // North wall segment (from girls gate to R2 south face)
    colliders.push(
      makeBoxCollider(
        'HG',
        `${hgLabel} (north)`,
        localToWorldXZ(hg, -halfWallX, -18.8),
        localToWorldXZ(hg, halfWallX, girlsZ - gateHalfZ)
      )
    );
  }

  // 5. Hostel corrugated sheet divider HS — separates boys and girls courts continuously.
  const hs = state.rootById.get('HS');
  if (hs) {
    hs.updateMatrixWorld(true);
    colliders.push(
      makeBoxCollider(
        'HS',
        labelFor('HS', 'Hostel sheet divider'),
        localToWorldXZ(hs, -23.6, -0.25),
        localToWorldXZ(hs, 23.6, 0.25)
      )
    );
  }

  // 6. Central portico P — keep front/sides walkable while blocking outer piers only.
  const p = state.rootById.get('P');
  if (p) {
    const pLabel = labelFor('P', 'Central portico');
    p.updateMatrixWorld(true);
    colliders.push(
      makeBoxCollider(
        'P',
        `${pLabel} south pier`,
        localToWorldXZ(p, 2.2, 5.4),
        localToWorldXZ(p, 3.6, 6.7)
      ),
      makeBoxCollider(
        'P',
        `${pLabel} north pier`,
        localToWorldXZ(p, 2.2, -6.7),
        localToWorldXZ(p, 3.6, -5.4)
      )
    );
  }

  // 6b. Stage 08a pilot-scoped colliders: Basketball hoop post bases (T) & B Block east canopy columns (R7).
  // Kept transform-aware in each group's local space so overrides move geometry and colliders together.
  if (includeBktPilotColliders) {
    const t = state.rootById.get('T');
    if (t) {
      const tLabel = labelFor('T', 'Basketball');
      t.updateMatrixWorld(true);
      colliders.push(
        makeBoxCollider(
          'T',
          `${tLabel} hoop post (south)`,
          localToWorldXZ(t, -0.59, 14.26),
          localToWorldXZ(t, 0.59, 15.26)
        ),
        makeBoxCollider(
          'T',
          `${tLabel} hoop post (north)`,
          localToWorldXZ(t, -0.59, -15.26),
          localToWorldXZ(t, 0.59, -14.26)
        )
      );
    }
    const r7 = state.rootById.get('R7');
    if (r7) {
      const r7Label = labelFor('R7', 'B Block');
      r7.updateMatrixWorld(true);
      const wsCx = R7_WORKSHOP_LOCAL_CENTER_X;
      const wsXL = wsCx - R7_WORKSHOP_BAY_HALF_W; // west inner edge (viewer's right from K-T lane)
      const wsXR = wsCx + R7_WORKSHOP_BAY_HALF_W; // east inner edge (viewer's left from K-T lane)
      const wsRearZ = -5.5; // meets R7 baseline north wall collider
      colliders.push(
        makeBoxCollider(
          'R7',
          `${r7Label} east canopy column (south)`,
          localToWorldXZ(r7, 21.845, 2.475),
          localToWorldXZ(r7, 22.275, 2.865)
        ),
        makeBoxCollider(
          'R7',
          `${r7Label} east canopy column (north)`,
          localToWorldXZ(r7, 21.845, -2.865),
          localToWorldXZ(r7, 22.275, -2.475)
        ),
        // Workshop west pier + inner lining (world X [-2.95, -2.61], Z [-103.52, -102.00])
        makeBoxCollider(
          'R7',
          `${r7Label} workshop west pier`,
          localToWorldXZ(r7, wsXL - R7_WORKSHOP_PIER_THICKNESS, R7_WORKSHOP_FRONT_Z),
          localToWorldXZ(r7, wsXL + R7_WORKSHOP_LINING_THICKNESS, wsRearZ)
        ),
        // Workshop east pier + inner lining (world X [2.11, 2.45], Z [-103.52, -102.00])
        makeBoxCollider(
          'R7',
          `${r7Label} workshop east pier`,
          localToWorldXZ(r7, wsXR - R7_WORKSHOP_LINING_THICKNESS, R7_WORKSHOP_FRONT_Z),
          localToWorldXZ(r7, wsXR + R7_WORKSHOP_PIER_THICKNESS, wsRearZ)
        ),
        // Workshop closed rear vestibule boundary (covers interior stairs & rear wall; world Z [-103.00, -102.00])
        makeBoxCollider(
          'R7',
          `${r7Label} workshop rear boundary`,
          localToWorldXZ(r7, wsXL, R7_WORKSHOP_STAIR_FRONT_Z),
          localToWorldXZ(r7, wsXR, wsRearZ)
        )
      );
    }
  }

  // 6c. Stage 08b / 08b.1 pilot-scoped colliders: S/N planters, door frames, projecting cheek & blue outer fins,
  // P inner columns & planters, and C admin door, glazed side bays, corner blue towers & vestibule columns.
  // Anchored strictly in each group's immutable R05 local space so overrides move geometry and colliders together.
  if (typeof playerRadiusOrOpts !== 'number' && playerRadiusOrOpts.includePlazaPilotColliders) {
    const add = (id: string, name: string, x1: number, z1: number, x2: number, z2: number) => {
      const root = state.rootById.get(id);
      if (!root) return;
      root.updateMatrixWorld(true);
      colliders.push(makeBoxCollider(id, name, localToWorldXZ(root, x1, z1), localToWorldXZ(root, x2, z2)));
    };
    const e = state.rootById.get('R4');
    if (e) for (const {min,max} of ePiers(e)) add('R4','E gallery fin',min.x,min.z,max.x,max.z);
    add('R5','D entrance',-4.21,-21.92,1.44,-21.5);
    add('R6','Sports hall entrance',-2.14,-11.92,2.14,-11.5);
    add('R6','Readers storefront',-8.86,11.5,8.86,11.98);
    for (const x of [-8.5,8.5]) add('R6','Readers post',x-.23,11.5,x+.23,13.12);
  }

  if (includeWingsPilotColliders) {
    for (const [id, fallback, localWallX, entryLocalZ] of [
      ['S', 'S Block', S_EAST_WALL_LOCAL_X, S_ENTRANCE_LOCAL_Z],
      ['N', 'N Block', N_EAST_WALL_LOCAL_X, N_ENTRANCE_LOCAL_Z],
    ] as const) {
      const root = state.rootById.get(id);
      if (!root) continue;
      root.updateMatrixWorld(true);
      const lbl = labelFor(id, fallback);
      colliders.push(
        makeBoxCollider(
          id,
          `${lbl} planter (south)`,
          localToWorldXZ(root, localWallX, entryLocalZ + WING_PLANTER_INNER_DZ),
          localToWorldXZ(root, localWallX + WING_PLANTER_DEPTH_M, entryLocalZ + WING_PLANTER_OUTER_DZ)
        ),
        makeBoxCollider(
          id,
          `${lbl} planter (north)`,
          localToWorldXZ(root, localWallX, entryLocalZ - WING_PLANTER_OUTER_DZ),
          localToWorldXZ(root, localWallX + WING_PLANTER_DEPTH_M, entryLocalZ - WING_PLANTER_INNER_DZ)
        ),
        // Clear the low gold panel as well as the steel frame when standing on the treads.
        makeBoxCollider(
          id,
          `${lbl} entrance door frame`,
          localToWorldXZ(root, localWallX, entryLocalZ - WING_DOOR_HALF_Z),
          localToWorldXZ(root, localWallX + WING_DOOR_DEPTH_M, entryLocalZ + WING_DOOR_HALF_Z)
        ),
        // Gold entrance cheek fins (dz = +-1.75; thin projections flanking the steps)
        makeBoxCollider(
          id,
          `${lbl} entrance fin (south)`,
          localToWorldXZ(root, localWallX, entryLocalZ + WING_CHEEK_FIN_INNER_DZ),
          localToWorldXZ(root, localWallX + WING_CHEEK_FIN_DEPTH_M, entryLocalZ + WING_CHEEK_FIN_OUTER_DZ)
        ),
        makeBoxCollider(
          id,
          `${lbl} entrance fin (north)`,
          localToWorldXZ(root, localWallX, entryLocalZ - WING_CHEEK_FIN_OUTER_DZ),
          localToWorldXZ(root, localWallX + WING_CHEEK_FIN_DEPTH_M, entryLocalZ - WING_CHEEK_FIN_INNER_DZ)
        ),
        // Include the lip projecting 5 cm beyond the blue fins.
        makeBoxCollider(
          id,
          `${lbl} outer blue fin (south)`,
          localToWorldXZ(root, localWallX, entryLocalZ + WING_FIN_INNER_DZ),
          localToWorldXZ(root, localWallX + WING_FIN_DEPTH_M, entryLocalZ + WING_FIN_OUTER_DZ)
        ),
        makeBoxCollider(
          id,
          `${lbl} outer blue fin (north)`,
          localToWorldXZ(root, localWallX, entryLocalZ - WING_FIN_OUTER_DZ),
          localToWorldXZ(root, localWallX + WING_FIN_DEPTH_M, entryLocalZ - WING_FIN_INNER_DZ)
        )
      );
    }

    // Oblique return at the south end of N, derived from the shipped ground-storey fins.
    const north = state.rootById.get('N');
    if (north) {
      const outer = [[21.2, 12], [22.5, 12], [22.5, 12.76], [21.7, 13.5], [20.6, 13.5]]
        .map(([x,z]) => localToWorldXZ(north,x,z));
      const xs = outer.map(p => p[0]), zs = outer.map(p => p[1]);
      colliders.push({kind: 'polyShell', groupId: 'N', label: 'North angled fin',
        outer, voids: [], minX: Math.min(...xs), maxX: Math.max(...xs),
        minZ: Math.min(...zs), maxZ: Math.max(...zs)});
    }

    const pRoot = state.rootById.get('P');
    if (pRoot) {
      pRoot.updateMatrixWorld(true);
      const pLbl = labelFor('P', 'Central portico');
      for (const [lz, tag] of [
        [P_INNER_COLS_LOCAL_Z[0], 'inner column (north)'],
        [P_INNER_COLS_LOCAL_Z[1], 'inner column (south)'],
      ] as const) {
        colliders.push(
          makeBoxCollider(
            'P',
            `${pLbl} ${tag}`,
            localToWorldXZ(pRoot, P_INNER_COL_LOCAL_X - P_INNER_COL_HALF, lz - P_INNER_COL_HALF),
            localToWorldXZ(pRoot, P_INNER_COL_LOCAL_X + P_INNER_COL_HALF, lz + P_INNER_COL_HALF)
          )
        );
      }
      for (let i = 0; i < P_PLANTER_LOCAL_Z_RANGES.length; i++) {
        const [z0, z1] = P_PLANTER_LOCAL_Z_RANGES[i];
        colliders.push(
          makeBoxCollider(
            'P',
            `${pLbl} planter (${i === 0 ? 'north' : 'south'})`,
            localToWorldXZ(pRoot, P_PLANTER_LOCAL_X_RANGE[0], z0),
            localToWorldXZ(pRoot, P_PLANTER_LOCAL_X_RANGE[1], z1)
          )
        );
      }
    }

    const cRoot = state.rootById.get('C');
    if (cRoot) {
      cRoot.updateMatrixWorld(true);
      const cLbl = labelFor('C', 'C Block');
      colliders.push(
        // Administrative Block door & frame surround (front face world X = -20.90; player stops >= -20.45)
        makeBoxCollider(
          'C',
          `${cLbl} admin entrance door`,
          localToWorldXZ(cRoot, C_EAST_WALL_LOCAL_X, C_ENTRANCE_LOCAL_Z - C_ADMIN_DOOR_HALF_Z),
          localToWorldXZ(cRoot, C_ADMIN_DOOR_LOCAL_X_MAX, C_ENTRANCE_LOCAL_Z + C_ADMIN_DOOR_HALF_Z)
        ),
        // Glazed bays including vertical frames at X=-21.035.
        makeBoxCollider(
          'C',
          `${cLbl} glazed bay (north)`,
          localToWorldXZ(cRoot, C_EAST_WALL_LOCAL_X, -6.5),
          localToWorldXZ(cRoot, C_GLASS_BAY_LOCAL_X_MAX, C_ENTRANCE_LOCAL_Z - C_ADMIN_DOOR_HALF_Z)
        ),
        makeBoxCollider(
          'C',
          `${cLbl} glazed bay (south)`,
          localToWorldXZ(cRoot, C_EAST_WALL_LOCAL_X, C_ENTRANCE_LOCAL_Z + C_ADMIN_DOOR_HALF_Z),
          localToWorldXZ(cRoot, C_GLASS_BAY_LOCAL_X_MAX, 8.5)
        ),
        // Include the full length of both projecting towers and their edging.
        makeBoxCollider(
          'C',
          `${cLbl} corner tower (north)`,
          localToWorldXZ(cRoot, C_EAST_WALL_LOCAL_X, -8.87),
          localToWorldXZ(cRoot, C_CORNER_TOWER_LOCAL_X_MAX, -5.8)
        ),
        makeBoxCollider(
          'C',
          `${cLbl} corner tower (south)`,
          localToWorldXZ(cRoot, C_EAST_WALL_LOCAL_X, 7.8),
          localToWorldXZ(cRoot, C_CORNER_TOWER_LOCAL_X_MAX, 10.87)
        )
      );
      for (let i = 0; i < C_ADMIN_COLS_LOCAL_Z.length; i++) {
        const lz = C_ADMIN_COLS_LOCAL_Z[i];
        colliders.push(
          makeBoxCollider(
            'C',
            `${cLbl} vestibule column (${i === 0 ? 'north' : 'south'})`,
            localToWorldXZ(cRoot, C_ADMIN_COL_LOCAL_X - C_ADMIN_COL_HALF, lz - C_ADMIN_COL_HALF),
            localToWorldXZ(cRoot, C_ADMIN_COL_LOCAL_X + C_ADMIN_COL_HALF, lz + C_ADMIN_COL_HALF)
          )
        );
      }
    }
  }

  // 7. Solid trunk footprints at walking height (crowns excluded). Transformed in parent-local space
  // so group overrides move and scale courtyard trunks together with their building.
  for (const [parentId, trunks] of Object.entries(R05_TRUNK_FOOTPRINTS)) {
    const root = state.rootById.get(parentId);
    if (!root) continue;
    root.updateMatrixWorld(true);
    const resolved = state.resolvedGroups.get(parentId);
    const scaleRadius = resolved
      ? Math.max(Math.abs(resolved.scaleX), Math.abs(resolved.scaleZ))
      : 1;
    const trunkLabel = `${labelFor(parentId, parentId)} trunk`;
    for (const [lx, lz, radiusM] of trunks) {
      const [cx, cz] = localToWorldXZ(root, lx, lz);
      colliders.push({
        kind: 'circle',
        groupId: parentId,
        label: trunkLabel,
        cx,
        cz,
        radius: Math.max(0.08, radiusM * scaleRadius),
      });
    }
  }

  // Note: L1 and L2 bridges are deliberately omitted at ground level
  // because their decks sit only on storeys 3 and 4 (Y >= 7.33 m).

  return { bounds, colliders, playerRadius };
}

function hitsBox(
  c: BoxCollider,
  x: number,
  z: number,
  r: number
): boolean {
  return (
    x > c.minX - r &&
    x < c.maxX + r &&
    z > c.minZ - r &&
    z < c.maxZ + r
  );
}

function hitsPolyShell(
  c: PolyShellCollider,
  x: number,
  z: number,
  r: number
): boolean {
  // Fast AABB reject
  if (
    x < c.minX - r ||
    x > c.maxX + r ||
    z < c.minZ - r ||
    z > c.maxZ + r
  ) {
    return false;
  }

  const rSq = r * r;
  const insideOuter = pointInPolygonXZ(x, z, c.outer);

  if (!insideOuter) {
    // Check player radius against outer wall edges
    for (let i = 0, j = c.outer.length - 1; i < c.outer.length; j = i++) {
      if (
        distToSegmentSq(x, z, c.outer[j][0], c.outer[j][1], c.outer[i][0], c.outer[i][1]) < rSq
      ) {
        return true;
      }
    }
    return false;
  }

  // If inside an open courtyard void (e.g., A Block or D Block), check distance from void walls
  for (const voidPoly of c.voids) {
    if (pointInPolygonXZ(x, z, voidPoly)) {
      for (let i = 0, j = voidPoly.length - 1; i < voidPoly.length; j = i++) {
        if (
          distToSegmentSq(x, z, voidPoly[j][0], voidPoly[j][1], voidPoly[i][0], voidPoly[i][1]) < rSq
        ) {
          return true;
        }
      }
      return false; // Safely inside courtyard open air
    }
  }

  return true;
}

function hitsCircle(
  c: CircleCollider,
  x: number,
  z: number,
  r: number
): boolean {
  const dx = x - c.cx;
  const dz = z - c.cz;
  const minDist = c.radius + r;
  return dx * dx + dz * dz < minDist * minDist;
}

export function isGroundStepValid(
  fromY: number | null,
  toY: number | null
): boolean {
  if (toY === null || !Number.isFinite(toY) || toY < MIN_WALK_GROUND_Y) {
    return false;
  }
  if (fromY !== null && Number.isFinite(fromY) && Math.abs(toY - fromY) > MAX_STEP_M) {
    return false;
  }
  return true;
}

export function isPointBlocked(
  world: CollisionWorld,
  x: number,
  z: number,
  radius = world.playerRadius
): Collider | null {
  for (const c of world.colliders) {
    if (c.kind === 'box') {
      if (hitsBox(c, x, z, radius)) return c;
    } else if (c.kind === 'circle') {
      if (hitsCircle(c, x, z, radius)) return c;
    } else if (hitsPolyShell(c, x, z, radius)) {
      return c;
    }
  }
  return null;
}

export function isPointInsideBounds(
  world: CollisionWorld,
  x: number,
  z: number,
  radius = world.playerRadius
): boolean {
  const b = world.bounds;
  return (
    x >= b.minX + radius &&
    x <= b.maxX - radius &&
    z >= b.minZ + radius &&
    z <= b.maxZ - radius
  );
}

export function isPositionWalkable(
  world: CollisionWorld,
  x: number,
  z: number,
  sampleGround?: GroundSampler,
  referenceY: number | null = null
): boolean {
  if (!isPointInsideBounds(world, x, z) || isPointBlocked(world, x, z) !== null) {
    return false;
  }
  if (sampleGround) {
    return isGroundStepValid(referenceY, sampleGround(x, z));
  }
  return true;
}

/**
 * Resolve a movement step from (x, z) by (dx, dz) using substepping, axis sliding,
 * and real ground-support + step-height validation on every candidate and slide.
 * Retains the last safe position when hitting a wall, trunk, plinth bevel, or void.
 */
export function resolveMove(
  world: CollisionWorld,
  startX: number,
  startZ: number,
  dx: number,
  dz: number,
  sampleGround?: GroundSampler
): { x: number; z: number; y: number | null; blocked: boolean } {
  let curY: number | null = sampleGround ? sampleGround(startX, startZ) : null;
  const dist = Math.hypot(dx, dz);
  if (dist < 1e-6) return { x: startX, z: startZ, y: curY, blocked: false };

  const maxStep = Math.max(0.15, world.playerRadius * 0.5);
  const steps = Math.max(1, Math.ceil(dist / maxStep));
  const sx = dx / steps;
  const sz = dz / steps;

  let x = startX;
  let z = startZ;
  let blocked = false;

  const tryAccept = (candX: number, candZ: number): boolean => {
    if (!isPointInsideBounds(world, candX, candZ) || isPointBlocked(world, candX, candZ) !== null) {
      return false;
    }
    if (!sampleGround) {
      x = candX;
      z = candZ;
      return true;
    }
    const nextY = sampleGround(candX, candZ);
    if (!isGroundStepValid(curY, nextY)) {
      return false;
    }
    x = candX;
    z = candZ;
    curY = nextY;
    return true;
  };

  for (let i = 0; i < steps; i++) {
    const nx = x + sx;
    const nz = z + sz;
    if (tryAccept(nx, nz)) continue;

    blocked = true;
    // Try sliding along X only, then Z only, requiring real support and valid step height.
    if (Math.abs(sx) > 1e-6 && tryAccept(nx, z)) continue;
    if (Math.abs(sz) > 1e-6 && tryAccept(x, nz)) continue;
    break;
  }

  return { x, z, y: curY, blocked };
}

/**
 * Search concentric rings around (targetX, targetZ) for the closest walkable, ground-supported
 * position. Used for safe pose recovery after layout overrides.
 */
export function findNearestSafePosition(
  world: CollisionWorld,
  targetX: number,
  targetZ: number,
  sampleGround?: GroundSampler,
  maxRadius = 8.0
): { x: number; z: number; y: number | null } | null {
  if (isPositionWalkable(world, targetX, targetZ, sampleGround)) {
    return { x: targetX, z: targetZ, y: sampleGround ? sampleGround(targetX, targetZ) : null };
  }
  const radialStep = 0.5;
  const rings = Math.ceil(maxRadius / radialStep);
  for (let ring = 1; ring <= rings; ring++) {
    const radius = ring * radialStep;
    const samples = Math.max(12, Math.round(radius * 8));
    for (let i = 0; i < samples; i++) {
      const angle = (i / samples) * Math.PI * 2;
      const cx = targetX + Math.cos(angle) * radius;
      const cz = targetZ + Math.sin(angle) * radius;
      if (!isPointInsideBounds(world, cx, cz) || isPointBlocked(world, cx, cz) !== null) {
        continue;
      }
      if (!sampleGround) return { x: cx, z: cz, y: null };
      const gy = sampleGround(cx, cz);
      if (isGroundStepValid(null, gy)) {
        return { x: cx, z: cz, y: gy };
      }
    }
  }
  return null;
}

export interface SafePoseRecoveryResult {
  status: 'unchanged' | 'nearest' | 'spawn' | 'failed';
  x: number;
  z: number;
  yaw: number;
  pitch: number;
}

/**
 * Validate a player pose after a collision-world change (such as toggling 07-BOOTH).
 * Keeps ordinary valid positions unchanged; recovers to nearest supported ground preserving
 * yaw/pitch first; falls back to a verified spawn pose only when nearest search fails;
 * reports 'failed' so the caller can safely revert the collision change.
 */
export function recoverSafePose(
  world: CollisionWorld,
  x: number,
  z: number,
  yaw: number,
  pitch: number,
  sampleGround?: GroundSampler,
  fallbackSpawn?: { x: number; z: number; yaw: number; pitch: number; valid: boolean }
): SafePoseRecoveryResult {
  if (isPositionWalkable(world, x, z, sampleGround)) {
    return { status: 'unchanged', x, z, yaw, pitch };
  }
  const nearest = findNearestSafePosition(world, x, z, sampleGround);
  if (nearest) {
    return { status: 'nearest', x: nearest.x, z: nearest.z, yaw, pitch };
  }
  if (
    fallbackSpawn &&
    fallbackSpawn.valid &&
    isPositionWalkable(world, fallbackSpawn.x, fallbackSpawn.z, sampleGround)
  ) {
    return {
      status: 'spawn',
      x: fallbackSpawn.x,
      z: fallbackSpawn.z,
      yaw: fallbackSpawn.yaw,
      pitch: fallbackSpawn.pitch,
    };
  }
  return { status: 'failed', x, z, yaw, pitch };
}

/** Build a toggleable wireframe debug overlay showing every active collider outline at Y = 0.25m. */
export function buildColliderDebugGroup(world: CollisionWorld): THREE.Group {
  const group = new THREE.Group();
  group.name = 'ColliderDebugOverlay';
  const y = 0.25;

  const boxMat = new THREE.LineBasicMaterial({ color: 0xe11d48 });
  const polyMat = new THREE.LineBasicMaterial({ color: 0x2563eb });
  const voidMat = new THREE.LineBasicMaterial({ color: 0x16a34a });
  const boundsMat = new THREE.LineBasicMaterial({ color: 0xf59e0b });
  const trunkMat = new THREE.LineBasicMaterial({ color: 0x7c3aed });

  // Bounds loop
  const b = world.bounds;
  const bPts = [
    new THREE.Vector3(b.minX, y, b.minZ),
    new THREE.Vector3(b.maxX, y, b.minZ),
    new THREE.Vector3(b.maxX, y, b.maxZ),
    new THREE.Vector3(b.minX, y, b.maxZ),
  ];
  group.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(bPts), boundsMat));

  for (const c of world.colliders) {
    if (c.kind === 'box') {
      const pts = [
        new THREE.Vector3(c.minX, y, c.minZ),
        new THREE.Vector3(c.maxX, y, c.minZ),
        new THREE.Vector3(c.maxX, y, c.maxZ),
        new THREE.Vector3(c.minX, y, c.maxZ),
      ];
      group.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), boxMat));
    } else if (c.kind === 'circle') {
      const segs = 12;
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        pts.push(new THREE.Vector3(c.cx + Math.cos(a) * c.radius, y, c.cz + Math.sin(a) * c.radius));
      }
      group.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), trunkMat));
    } else {
      const pts = c.outer.map(([px, pz]) => new THREE.Vector3(px, y, pz));
      group.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), polyMat));
      for (const ring of c.voids) {
        const vPts = ring.map(([px, pz]) => new THREE.Vector3(px, y, pz));
        group.add(
          new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(vPts), voidMat)
        );
      }
    }
  }

  return group;
}
