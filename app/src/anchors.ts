import * as THREE from 'three';
import { CampusState, localToWorldXZ, remapWorldPointWithGroup } from './campus';
import { CollisionWorld, GroundSampler, isPositionWalkable } from './collision';

export interface AnchorValidationContext {
  collisionWorld: CollisionWorld;
  sampleGround?: GroundSampler;
}

export interface GateChoice {
  id: 'boys' | 'girls';
  label: string;
  approachWorldXZ: [number, number];
  approachYaw: number;
  approachPitch: number;
  approachValid: boolean;
  approachDisabledReason?: string;
  portraitPreviewFov?: number;
}

export interface AnchorDef {
  id: string;
  /** Group-local label offset [x, z] relative to the group pivot (preserves original 23 map pins). */
  labelLocalXZ: [number, number];
  /** Group whose transform owns the exterior approach (defaults to `id`). */
  approachParentId?: string;
  /** Optional group-local exterior approach [x, z] relative to `approachParentId` for safe Visit landing. */
  approachLocalXZ?: [number, number];
  /** Optional target [x, z] in `approachParentId` local space to derive heading dynamically. */
  aimLocalXZ?: [number, number];
  /** Optional fixed yaw (used only to lock G0 straight along the avenue). */
  lockYaw?: number;
  /** Optional fallback yaw in radians (0 = looking down -Z north). */
  approachYaw?: number;
  /** Vertical viewing angle in radians (Three.js YXZ X rotation, positive tilts up). */
  approachPitch?: number;
  /** Optional wider FOV used briefly for portrait arrival preview on wide signs. */
  portraitPreviewFov?: number;
  /** Optional related place ID for informational items without a direct Visit action (e.g. HS/R3 -> HG). */
  relatedPlaceId?: string;
  /** Short visitor-facing order / highlight flag. */
  featured?: boolean;
}

export interface ResolvedAnchor {
  id: string;
  label: string;
  category: string;
  labelWorldXZ: [number, number];
  approachWorldXZ?: [number, number];
  approachYaw: number;
  approachPitch: number;
  approachValid: boolean;
  approachUsedFallback?: boolean;
  approachDisabledReason?: string;
  portraitPreviewFov?: number;
  gateChoices?: GateChoice[];
  relatedPlaceId?: string;
  floorsIncludingGround?: number;
  deckFloorIndices?: number[];
  facilityNames: string[];
  facilities: { name: string; floorIndex: number; roomId: string | null }[];
  facilitiesText: string;
  baselineLabel: string;
  notes?: string;
  featured: boolean;
}

export interface ResolvedSpawnPose {
  x: number;
  z: number;
  yaw: number;
  pitch: number;
  portraitPreviewFov?: number;
  valid: boolean;
  usedFallback: boolean;
  reason?: string;
}

/**
 * Shared eye-level pose outside Main Gate G0 used by entry, Reset, and Visit G0.
 * Grounded on the flat display slab at Z = 8.0 facing straight north down -Z along
 * the single east avenue past A (left) and B (beyond).
 */
export const DEFAULT_SPAWN_LOCAL = {
  groupId: 'G0',
  offsetXZ: [0, 8.0] as [number, number],
  eyeHeightM: 1.6,
  yaw: 0, // Locked straight north (-Z)
  pitch: 0.31, // Verified from R05 trial to keep red gate title inside 1366x768 frame
  portraitPreviewFov: 112,
};

/** Compute camera yaw (Three.js YXZ, 0 = looking along -Z north) from camera XZ toward target XZ. */
export function yawLookingAt(
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number
): number {
  return Math.atan2(-(toX - fromX), -(toZ - fromZ));
}

/**
 * Group-local labels (preserving all 23 R05 map positions) and exterior approaches tuned from
 * the R05 geometry trials (per-parent local coordinates so edits move views and geometry together).
 */
export const ANCHOR_DEFS: AnchorDef[] = [
  {
    id: 'G0',
    labelLocalXZ: [0, 0],
    approachParentId: 'G0',
    approachLocalXZ: [...DEFAULT_SPAWN_LOCAL.offsetXZ] as [number, number],
    lockYaw: DEFAULT_SPAWN_LOCAL.yaw,
    approachPitch: DEFAULT_SPAWN_LOCAL.pitch,
    portraitPreviewFov: DEFAULT_SPAWN_LOCAL.portraitPreviewFov,
    featured: true,
  },
  {
    id: 'R8',
    labelLocalXZ: [0, 0],
    // East avenue outside A Block, aiming at "A BLOCK" sign (R05 trial pitch 0.075)
    approachParentId: 'R8',
    approachLocalXZ: [33.7, 0.0],
    aimLocalXZ: [21.71, -0.00205],
    approachPitch: 0.075,
    featured: true,
  },
  {
    id: 'R7',
    labelLocalXZ: [0, 0],
    // East avenue opposite B Block, aiming at "B BLOCK" sign (R05 trial pitch 0.07)
    approachParentId: 'R7',
    approachLocalXZ: [35.7, 0.0],
    aimLocalXZ: [22.71, -0.00933],
    approachPitch: 0.07,
    featured: true,
  },
  {
    id: 'K',
    labelLocalXZ: [0, 0],
    // Canteen drive east of K, stepped back to frame "VJIT CANTEEN" sign
    approachParentId: 'K',
    approachLocalXZ: [12.85, -2.0],
    aimLocalXZ: [7.21, -1.99098],
    approachPitch: 0.24,
    featured: true,
  },
  {
    id: 'G',
    labelLocalXZ: [0, 0],
    // Offset south-east of the foreground broadleaf tree (13.0, -214.5) to frame lawn & portico
    approachParentId: 'G',
    approachLocalXZ: [14.5, 6.0],
    aimLocalXZ: [-12.0, -1.0],
    approachPitch: 0.08,
    featured: true,
  },
  {
    id: 'C',
    labelLocalXZ: [0, 0],
    // Pulled back across the lawn to frame C Block frontage and "VIDYA JYOTHI" roof title
    approachParentId: 'C',
    approachLocalXZ: [49.5, 1.0],
    aimLocalXZ: [19.27, 1.01187],
    approachPitch: 0.24,
    featured: true,
  },
  {
    id: 'S',
    labelLocalXZ: [0, 0],
    // Facing S Block sign directly while keeping open passage toward C visible
    approachParentId: 'S',
    portraitPreviewFov: 112,
    approachLocalXZ: [30.4, 0.0],
    aimLocalXZ: [23.46, -0.00479],
    approachPitch: 0.21,
    featured: false,
  },
  {
    id: 'N',
    labelLocalXZ: [0, 0],
    // Matching South Block framing aimed squarely at N Block sign
    approachParentId: 'N',
    approachLocalXZ: [28.55, 0.8],
    aimLocalXZ: [23.96, 0.79252],
    approachPitch: 0.21,
    featured: false,
  },
  {
    id: 'P',
    labelLocalXZ: [2, 0],
    // Pulled back to frame both portico columns and "V J I T" lettering
    approachParentId: 'P',
    approachLocalXZ: [17.0, 0.0],
    aimLocalXZ: [3.21, -0.00401],
    approachPitch: 0.205,
    featured: false,
  },
  {
    id: 'L1',
    labelLocalXZ: [0, 0],
    approachParentId: 'L1',
    approachLocalXZ: [31.5, 0.0],
    aimLocalXZ: [0.0, 0.0],
    approachPitch: 0.14,
    featured: false,
  },
  {
    id: 'L2',
    labelLocalXZ: [0, 0],
    approachParentId: 'L2',
    approachLocalXZ: [31.5, 0.0],
    aimLocalXZ: [0.0, 0.0],
    approachPitch: 0.14,
    featured: false,
  },
  {
    id: 'R5',
    labelLocalXZ: [0, 0],
    // South perimeter road facing D Block sign
    approachParentId: 'R5',
    approachLocalXZ: [5.0, -25.6],
    aimLocalXZ: [-1.3934, -22.14001],
    approachPitch: 0.39,
    featured: true,
  },
  {
    id: 'R6',
    labelLocalXZ: [0, 0],
    // Readers forecourt stepped back so "READERS" lettering and doors sit cleanly in frame
    approachParentId: 'R6',
    portraitPreviewFov: 112,
    approachLocalXZ: [0.0, 24.5],
    aimLocalXZ: [0.01092, 13.526],
    approachPitch: 0.13,
    featured: true,
  },
  {
    id: 'R4',
    labelLocalXZ: [0, 0],
    // Paved forecourt facing E Block / Auditorium sign and walkable loop
    approachParentId: 'R4',
    approachLocalXZ: [29.5, 30.6],
    aimLocalXZ: [26.53885, 18.28855],
    approachPitch: 0.115,
    featured: true,
  },
  {
    id: 'F',
    labelLocalXZ: [0, 0],
    // Inside east edge of bus ground (clear of fence post at local X 46.2) showing multiple bays
    approachParentId: 'F',
    approachLocalXZ: [42.0, 18.0],
    aimLocalXZ: [0.0, -10.0],
    approachPitch: 0.05,
    featured: true,
  },
  {
    id: 'HG',
    labelLocalXZ: [0, 0],
    // Two-gate chooser: no center-wall jump. Choices derive from transformed boys/girls openings.
    featured: true,
  },
  {
    id: 'HS',
    labelLocalXZ: [0, 0],
    relatedPlaceId: 'HG',
    featured: false,
  },
  {
    id: 'R1',
    labelLocalXZ: [0, 0],
    // Dynamically anchored to HG boys opening in resolveAnchors()
    approachPitch: 0.37,
    portraitPreviewFov: 82,
    featured: true,
  },
  {
    id: 'R2',
    labelLocalXZ: [0, 0],
    // Dynamically anchored to HG girls opening in resolveAnchors()
    approachPitch: 0.37,
    portraitPreviewFov: 82,
    featured: true,
  },
  {
    id: 'R3',
    labelLocalXZ: [0, 0],
    relatedPlaceId: 'HG',
    featured: false,
  },
  {
    id: 'T',
    labelLocalXZ: [0, 0],
    // Angled from canteen drive to show court markings and north basketball hoop together
    approachParentId: 'T',
    approachLocalXZ: [-14.25, 8.0],
    aimLocalXZ: [0.0, -12.56],
    approachPitch: 0.08,
    featured: false,
  },
  {
    id: 'Q1',
    labelLocalXZ: [0, 0],
    approachParentId: 'Q1',
    approachLocalXZ: [0.0, 21.0],
    aimLocalXZ: [0.0, 0.0],
    approachPitch: 0.04,
    featured: false,
  },
  {
    id: 'Q2',
    labelLocalXZ: [0, 0],
    approachParentId: 'Q2',
    approachLocalXZ: [0.0, -20.7],
    aimLocalXZ: [0.0, 0.0],
    approachPitch: 0.02,
    featured: false,
  },
];

export function formatOrdinalStorey(floorIndex: number): string {
  const ordinal = floorIndex + 1;
  if (ordinal === 1) return 'Ground (storey 1, index 0)';
  const suffix =
    ordinal % 100 >= 11 && ordinal % 100 <= 13
      ? 'th'
      : ordinal % 10 === 1
        ? 'st'
        : ordinal % 10 === 2
          ? 'nd'
          : ordinal % 10 === 3
            ? 'rd'
            : 'th';
  return `${ordinal}${suffix} storey (index ${floorIndex})`;
}

/**
 * Validate a primary approach coordinate against collision world & real ground support.
 * If invalid (e.g. a layout edit scaled the local offset beyond the plinth edge),
 * test deterministic unscaled/offset fallback points on the same side before disabling Visit.
 */
function resolveValidatedApproach(
  primaryXZ: [number, number],
  aimWorldXZ: [number, number] | null,
  lockYaw: number | undefined,
  fallbackYaw: number,
  fallbackCandidates: [number, number][],
  validation?: AnchorValidationContext
): {
  x: number;
  z: number;
  yaw: number;
  valid: boolean;
  usedFallback: boolean;
  disabledReason?: string;
} {
  const computeYaw = (px: number, pz: number) =>
    lockYaw !== undefined
      ? lockYaw
      : aimWorldXZ
        ? yawLookingAt(px, pz, aimWorldXZ[0], aimWorldXZ[1])
        : fallbackYaw;

  if (!validation) {
    return {
      x: primaryXZ[0],
      z: primaryXZ[1],
      yaw: computeYaw(primaryXZ[0], primaryXZ[1]),
      valid: true,
      usedFallback: false,
    };
  }

  const check = (px: number, pz: number) =>
    isPositionWalkable(validation.collisionWorld, px, pz, validation.sampleGround);

  if (check(primaryXZ[0], primaryXZ[1])) {
    return {
      x: primaryXZ[0],
      z: primaryXZ[1],
      yaw: computeYaw(primaryXZ[0], primaryXZ[1]),
      valid: true,
      usedFallback: false,
    };
  }

  for (const [fx, fz] of fallbackCandidates) {
    if (check(fx, fz)) {
      return {
        x: fx,
        z: fz,
        yaw: computeYaw(fx, fz),
        valid: true,
        usedFallback: true,
      };
    }
  }

  return {
    x: primaryXZ[0],
    z: primaryXZ[1],
    yaw: computeYaw(primaryXZ[0], primaryXZ[1]),
    valid: false,
    usedFallback: false,
    disabledReason:
      'Exterior approach is blocked or outside walkable ground after the current layout edit.',
  };
}

function buildBaselineOffsetFallbacks(
  state: CampusState,
  parentId: string,
  offsetLocalXZ: [number, number],
  aimWorldXZ: [number, number] | null
): [number, number][] {
  const def = state.register.groups[parentId];
  const resolved = state.resolvedGroups.get(parentId);
  if (!def || !resolved) return [];

  const out: [number, number][] = [];
  // 1. Unscaled offset from current origin (keeps camera on the road when a building width/depth scales)
  const unscaledCurrent: [number, number] = [
    resolved.origin[0] + offsetLocalXZ[0],
    resolved.origin[2] + offsetLocalXZ[1],
  ];
  out.push(unscaledCurrent);

  // 2. Original baseline world approach (handles small origin shifts when the road itself didn't move)
  const path = state.rootById.get('PATH');
  const bx = def.originXYZm[0] + offsetLocalXZ[0];
  const bz = def.originXYZm[2] + offsetLocalXZ[1];
  const baselineWorld: [number, number] = path ? localToWorldXZ(path, bx, bz) : [bx, bz];
  out.push(baselineWorld);

  // 3. Stepped offsets along the line between the building edge and baseline/current approach
  const aim = aimWorldXZ ?? [resolved.origin[0], resolved.origin[2]];
  const vx = unscaledCurrent[0] - aim[0];
  const vz = unscaledCurrent[1] - aim[1];
  const len = Math.hypot(vx, vz);
  if (len > 0.1) {
    const ux = vx / len;
    const uz = vz / len;
    for (const d of [2, 4, 6, -2, -4]) {
      out.push([unscaledCurrent[0] + ux * d, unscaledCurrent[1] + uz * d]);
    }
  }
  return out;
}

function resolveHostelGateApproach(
  state: CampusState,
  openingKey: 'boys' | 'girls',
  pitch: number,
  portraitPreviewFov: number | undefined,
  validation?: AnchorValidationContext
): GateChoice | null {
  const hgBase = state.baselineById.get('HG');
  const hgRoot = state.rootById.get('HG');
  const hgDef = state.register.groups['HG'];
  const basePt = hgDef?.openingsXZm?.[openingKey];
  if (!hgBase || !hgRoot || !basePt) return null;

  const openingWorld = remapWorldPointWithGroup(
    hgBase.matrixWorldInverse,
    hgRoot,
    basePt[0],
    basePt[1]
  );
  const primary = remapWorldPointWithGroup(
    hgBase.matrixWorldInverse,
    hgRoot,
    basePt[0] + 4.2,
    basePt[1]
  );
  const fallbacks: [number, number][] = [
    [openingWorld[0] + 4.2, openingWorld[1]],
    [openingWorld[0] + 3.4, openingWorld[1]],
    [openingWorld[0] + 5.0, openingWorld[1]],
  ];

  const res = resolveValidatedApproach(
    primary,
    openingWorld,
    undefined,
    Math.PI / 2,
    fallbacks,
    validation
  );

  return {
    id: openingKey,
    label: openingKey === 'boys' ? 'Visit boys’ gate' : 'Visit girls’ gate',
    approachWorldXZ: [res.x, res.z],
    approachYaw: res.yaw,
    approachPitch: pitch,
    approachValid: res.valid,
    approachDisabledReason: res.disabledReason,
    portraitPreviewFov,
  };
}

export function resolveSpawnPose(
  state: CampusState,
  validation?: AnchorValidationContext
): ResolvedSpawnPose {
  const g0 = state.rootById.get(DEFAULT_SPAWN_LOCAL.groupId);
  const primary: [number, number] = g0
    ? localToWorldXZ(g0, DEFAULT_SPAWN_LOCAL.offsetXZ[0], DEFAULT_SPAWN_LOCAL.offsetXZ[1])
    : [33.2, 8.0];

  const fallbacks: [number, number][] = g0
    ? [
        localToWorldXZ(g0, 0, 6.5),
        localToWorldXZ(g0, 0, 5.0),
        localToWorldXZ(g0, 0, 3.0),
        [33.2, 8.0],
        [33.2, 6.0],
        [33.2, 0.0],
      ]
    : [[33.2, 6.0], [33.2, 0.0]];

  const res = resolveValidatedApproach(
    primary,
    null,
    DEFAULT_SPAWN_LOCAL.yaw,
    DEFAULT_SPAWN_LOCAL.yaw,
    fallbacks,
    validation
  );

  return {
    x: res.x,
    z: res.z,
    yaw: res.yaw,
    pitch: DEFAULT_SPAWN_LOCAL.pitch,
    portraitPreviewFov: DEFAULT_SPAWN_LOCAL.portraitPreviewFov,
    valid: res.valid,
    usedFallback: res.usedFallback,
    reason: res.disabledReason,
  };
}

export function resolveAnchors(
  state: CampusState,
  validation?: AnchorValidationContext
): ResolvedAnchor[] {
  const out: ResolvedAnchor[] = [];

  for (const def of ANCHOR_DEFS) {
    const grp = state.resolvedGroups.get(def.id);
    const root = state.rootById.get(def.id);
    if (!grp || !root) continue;

    const labelWorldXZ = localToWorldXZ(root, def.labelLocalXZ[0], def.labelLocalXZ[1]);
    let approachWorldXZ: [number, number] | undefined;
    let approachYaw = def.lockYaw ?? def.approachYaw ?? 0;
    let approachPitch = def.approachPitch ?? 0.08;
    let approachValid = false;
    let approachUsedFallback = false;
    let approachDisabledReason: string | undefined;
    let portraitPreviewFov = def.portraitPreviewFov;
    let gateChoices: GateChoice[] | undefined;

    if (def.id === 'HG') {
      const boys = resolveHostelGateApproach(state, 'boys', 0.37, 82, validation);
      const girls = resolveHostelGateApproach(state, 'girls', 0.37, 82, validation);
      gateChoices = [boys, girls].filter((g): g is GateChoice => g !== null);
      // HG uses a two-gate chooser rather than jumping onto the wall between gates.
      approachWorldXZ = undefined;
      approachValid = gateChoices.some((g) => g.approachValid);
      approachPitch = 0.37;
    } else if (def.id === 'R1' || def.id === 'R2') {
      const choice = resolveHostelGateApproach(
        state,
        def.id === 'R1' ? 'boys' : 'girls',
        def.approachPitch ?? 0.37,
        def.portraitPreviewFov ?? 82,
        validation
      );
      if (choice) {
        approachWorldXZ = choice.approachWorldXZ;
        approachYaw = choice.approachYaw;
        approachPitch = choice.approachPitch;
        approachValid = choice.approachValid;
        approachDisabledReason = choice.approachDisabledReason;
        portraitPreviewFov = choice.portraitPreviewFov;
      }
    } else if (def.approachLocalXZ) {
      const parentId = def.approachParentId ?? def.id;
      const parentRoot = state.rootById.get(parentId) ?? root;
      // Visits to fixed-size courts still start on the repositioned roads.
      const approachScale = grp.category === 'court' ? (state.appliedOverrides.planScaleXZ ?? 1) : 1;
      const primary = localToWorldXZ(
        parentRoot,
        def.approachLocalXZ[0] * approachScale,
        def.approachLocalXZ[1] * approachScale
      );
      const aimWorldXZ = def.aimLocalXZ
        ? localToWorldXZ(parentRoot, def.aimLocalXZ[0], def.aimLocalXZ[1])
        : null;
      const fallbacks =
        def.id === 'G0'
          ? [
              localToWorldXZ(parentRoot, 0, 6.5),
              localToWorldXZ(parentRoot, 0, 5.0),
              localToWorldXZ(parentRoot, 0, 3.0),
              [33.2, 8.0] as [number, number],
              [33.2, 6.0] as [number, number],
            ]
          : buildBaselineOffsetFallbacks(state, parentId, def.approachLocalXZ, aimWorldXZ);

      const res = resolveValidatedApproach(
        primary,
        aimWorldXZ,
        def.lockYaw,
        def.approachYaw ?? 0,
        fallbacks,
        validation
      );
      approachWorldXZ = [res.x, res.z];
      approachYaw = res.yaw;
      approachValid = res.valid;
      approachUsedFallback = res.usedFallback;
      approachDisabledReason = res.disabledReason;
    }

    const facilitiesText =
      grp.facilities.length > 0
        ? grp.facilities
            .map(
              (f) =>
                `${f.name} — ${formatOrdinalStorey(f.floorIndex)} (${
                  f.roomId ? `Room ${f.roomId}` : 'room pending'
                })`
            )
            .join('; ')
        : 'Interiors pending approved drawings';

    const baseDef = state.register.groups[def.id];
    out.push({
      id: grp.id,
      label: grp.label,
      category: grp.category,
      labelWorldXZ,
      approachWorldXZ,
      approachYaw,
      approachPitch,
      approachValid,
      approachUsedFallback,
      approachDisabledReason,
      portraitPreviewFov,
      gateChoices,
      relatedPlaceId: def.relatedPlaceId,
      floorsIncludingGround: grp.floorsIncludingGround,
      deckFloorIndices: grp.deckFloorIndices,
      facilityNames: grp.facilities.map((f) => f.name),
      facilities: grp.facilities,
      facilitiesText,
      baselineLabel: baseDef?.label ?? grp.label,
      notes: grp.notes,
      featured: Boolean(def.featured),
    });
  }

  return out;
}

/** Compute a bounding box of the campus display base in world space for overview framing. */
export function getCampusWorldBounds(state: CampusState): THREE.Box3 {
  const base = state.rootById.get('BASE');
  if (base) {
    const box = new THREE.Box3().setFromObject(base);
    if (!box.isEmpty()) return box;
  }
  return new THREE.Box3(
    new THREE.Vector3(-165, -5, -395),
    new THREE.Vector3(52, 1, 12)
  );
}
