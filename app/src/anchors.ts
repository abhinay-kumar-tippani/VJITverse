import * as THREE from 'three';
import { CampusState, localToWorldXZ, remapWorldPointWithGroup } from './campus';

export interface AnchorDef {
  id: string;
  /** Group-local label offset [x, z] relative to the group pivot. */
  labelLocalXZ: [number, number];
  /** Optional group-local exterior approach [x, z] for safe Visit landing. */
  approachLocalXZ?: [number, number];
  /** Optional yaw in radians (0 = looking down -Z north). */
  approachYaw?: number;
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
  floorsIncludingGround?: number;
  deckFloorIndices?: number[];
  facilitiesText: string;
  notes?: string;
  featured: boolean;
}

/**
 * Default eye-level spawn outside Main Gate G0 looking straight down -Z
 * along the single east avenue past A (left) and B (beyond).
 */
export const DEFAULT_SPAWN_LOCAL = {
  groupId: 'G0',
  offsetXZ: [0, 8.0] as [number, number],
  eyeHeightM: 1.6,
  yaw: 0, // Looking straight north (-Z)
  pitch: 0.08,
};

/**
 * Group-local label and safe exterior approach coordinates.
 * Derived against the R05 layout so moving/scaling a group moves its label and approach together.
 */
export const ANCHOR_DEFS: AnchorDef[] = [
  {
    id: 'G0',
    labelLocalXZ: [0, 0],
    approachLocalXZ: [0, 4.2],
    approachYaw: 0,
    featured: true,
  },
  {
    id: 'R8',
    labelLocalXZ: [0, 0],
    // East avenue outside A Block, looking west (-X) toward A's frontage
    approachLocalXZ: [33.7, 0],
    approachYaw: Math.PI / 2,
    featured: true,
  },
  {
    id: 'R7',
    labelLocalXZ: [0, 0],
    // East avenue opposite B Block, looking west toward B
    approachLocalXZ: [35.7, 0],
    approachYaw: Math.PI / 2,
    featured: true,
  },
  {
    id: 'K',
    labelLocalXZ: [0, 0],
    // Canteen drive east of K, looking west toward K
    approachLocalXZ: [10.75, 0],
    approachYaw: Math.PI / 2,
    featured: true,
  },
  {
    id: 'G',
    labelLocalXZ: [0, 0],
    // South-east edge of central lawn stone loop facing C portico
    approachLocalXZ: [18.5, 0],
    approachYaw: Math.PI / 2,
    featured: true,
  },
  {
    id: 'C',
    labelLocalXZ: [0, 0],
    // Facing C portico from the lawn road
    approachLocalXZ: [27.0, 0],
    approachYaw: Math.PI / 2,
    featured: true,
  },
  {
    id: 'S',
    labelLocalXZ: [0, 0],
    approachLocalXZ: [27.0, -16.5],
    approachYaw: Math.PI * 0.65,
    featured: false,
  },
  {
    id: 'N',
    labelLocalXZ: [0, 0],
    approachLocalXZ: [27.5, 18.5],
    approachYaw: Math.PI * 0.35,
    featured: false,
  },
  {
    id: 'P',
    labelLocalXZ: [2, 0],
    approachLocalXZ: [7.5, 0],
    approachYaw: Math.PI / 2,
    featured: false,
  },
  {
    id: 'L1',
    labelLocalXZ: [0, 0],
    approachLocalXZ: [31.5, 0],
    approachYaw: Math.PI / 2,
    featured: false,
  },
  {
    id: 'L2',
    labelLocalXZ: [0, 0],
    approachLocalXZ: [31.5, 0],
    approachYaw: Math.PI / 2,
    featured: false,
  },
  {
    id: 'R5',
    labelLocalXZ: [0, 0],
    // South-east road side of D Block
    approachLocalXZ: [24.5, 29.0],
    approachYaw: Math.PI * 0.25,
    featured: true,
  },
  {
    id: 'R6',
    labelLocalXZ: [0, 0],
    // Readers forecourt south of R6
    approachLocalXZ: [0, 18.5],
    approachYaw: 0,
    featured: true,
  },
  {
    id: 'R4',
    labelLocalXZ: [0, 0],
    // South perimeter road facing E Block & auditorium facade
    approachLocalXZ: [20.0, 20.0],
    approachYaw: 0.22,
    featured: true,
  },
  {
    id: 'F',
    labelLocalXZ: [0, 0],
    approachLocalXZ: [46.0, 0],
    approachYaw: Math.PI / 2,
    featured: true,
  },
  {
    id: 'HG',
    labelLocalXZ: [0, 0],
    // Outside hostel wall on street facing both gates
    approachLocalXZ: [4.2, 0],
    approachYaw: Math.PI / 2,
    featured: true,
  },
  {
    id: 'HS',
    labelLocalXZ: [0, 0],
    featured: false,
  },
  {
    id: 'R1',
    labelLocalXZ: [0, 0],
    featured: true,
  },
  {
    id: 'R2',
    labelLocalXZ: [0, 0],
    featured: true,
  },
  {
    id: 'R3',
    labelLocalXZ: [0, 0],
    featured: false,
  },
  {
    id: 'T',
    labelLocalXZ: [0, 0],
    approachLocalXZ: [-14.25, 0],
    approachYaw: -Math.PI / 2,
    featured: false,
  },
  {
    id: 'Q1',
    labelLocalXZ: [0, 0],
    approachLocalXZ: [0, 21.0],
    approachYaw: 0,
    featured: false,
  },
  {
    id: 'Q2',
    labelLocalXZ: [0, 0],
    approachLocalXZ: [0, -20.7],
    approachYaw: Math.PI,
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

export function resolveSpawnPose(state: CampusState): {
  x: number;
  z: number;
  yaw: number;
  pitch: number;
} {
  const g0 = state.rootById.get(DEFAULT_SPAWN_LOCAL.groupId);
  if (!g0) {
    return { x: 33.2, z: 4.2, yaw: 0, pitch: 0.02 };
  }
  const [x, z] = localToWorldXZ(
    g0,
    DEFAULT_SPAWN_LOCAL.offsetXZ[0],
    DEFAULT_SPAWN_LOCAL.offsetXZ[1]
  );
  return { x, z, yaw: DEFAULT_SPAWN_LOCAL.yaw, pitch: DEFAULT_SPAWN_LOCAL.pitch };
}

export function resolveAnchors(state: CampusState): ResolvedAnchor[] {
  const out: ResolvedAnchor[] = [];

  for (const def of ANCHOR_DEFS) {
    const grp = state.resolvedGroups.get(def.id);
    const root = state.rootById.get(def.id);
    if (!grp || !root) continue;

    const labelWorldXZ = localToWorldXZ(root, def.labelLocalXZ[0], def.labelLocalXZ[1]);
    let approachWorldXZ: [number, number] | undefined;

    if (def.approachLocalXZ) {
      approachWorldXZ = localToWorldXZ(
        root,
        def.approachLocalXZ[0],
        def.approachLocalXZ[1]
      );
    } else if (def.id === 'R1' || def.id === 'R2') {
      // Approach hostel wings from the street outside their respective gate opening.
      const hgBase = state.baselineById.get('HG');
      const hgRoot = state.rootById.get('HG');
      const hgDef = state.register.groups['HG'];
      const openingKey = def.id === 'R1' ? 'boys' : 'girls';
      const basePt = hgDef?.openingsXZm?.[openingKey];
      if (hgBase && hgRoot && basePt) {
        approachWorldXZ = remapWorldPointWithGroup(
          hgBase.matrixWorldInverse,
          hgRoot,
          basePt[0] + 4.2,
          basePt[1]
        );
      }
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

    out.push({
      id: grp.id,
      label: grp.label,
      category: grp.category,
      labelWorldXZ,
      approachWorldXZ,
      approachYaw: def.approachYaw ?? 0,
      floorsIncludingGround: grp.floorsIncludingGround,
      deckFloorIndices: grp.deckFloorIndices,
      facilitiesText,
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
