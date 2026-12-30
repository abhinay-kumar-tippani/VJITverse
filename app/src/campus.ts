import * as THREE from 'three';

export interface FacilityInfo {
  name: string;
  floorIndex: number;
  roomId: string | null;
}

export interface GroupDefinition {
  label: string;
  category: string;
  nodeName: string;
  originXYZm: [number, number, number];
  meshChildren: number;
  floorsIncludingGround?: number;
  assumedStoreyHeightM?: number;
  draftWidthM?: number;
  draftDepthM?: number;
  approxOutlineLocalXZm?: [number, number][];
  approxVoidsLocalXZm?: [number, number][][];
  deckFloorIndices?: number[];
  facilities?: FacilityInfo[];
  splitAtZMetres?: number;
  openingsXZm?: Record<string, [number, number]>;
  endpointsXZm?: [[number, number], [number, number]];
  notes?: string;
}

export interface RoadDefinition {
  nodeName: string;
  draftWidthM: number;
  lineWorldXZm: [number, number][];
}

export interface CampusRegister {
  revision: string;
  glbSHA256: string;
  metrics: {
    rootGroups: number;
    nodes: number;
    meshes: number;
    materials: number;
    primitives: number;
    triangles: number;
    roadSections: number;
  };
  units: string;
  axes: {
    x: string;
    y: string;
    z: string;
    north: [number, number, number];
    blenderToGltf: string;
  };
  groups: Record<string, GroupDefinition>;
  roads: Record<string, RoadDefinition>;
  excludedFromCampus: string[];
}

export interface GroupOverride {
  label?: string;
  originXYZm?: [number, number, number];
  widthM?: number;
  depthM?: number;
  source?: string;
}

export interface CampusOverrides {
  baseRevision: string;
  /** Horizontal layout factor around G0. Absolute measurements in groups take precedence. */
  planScaleXZ?: number;
  groups: Record<string, GroupOverride>;
}

export interface BaselineTransform {
  position: THREE.Vector3;
  scale: THREE.Vector3;
  quaternion: THREE.Quaternion;
  matrixWorldInverse: THREE.Matrix4;
}

export interface ResolvedGroupState {
  id: string;
  label: string;
  category: string;
  origin: [number, number, number];
  scaleX: number;
  scaleZ: number;
  widthM?: number;
  depthM?: number;
  source?: string;
  floorsIncludingGround?: number;
  deckFloorIndices?: number[];
  facilities: FacilityInfo[];
  notes?: string;
  openingsWorldXZ?: Record<string, [number, number]>;
  endpointsWorldXZ?: [[number, number], [number, number]];
}

export interface CampusState {
  register: CampusRegister;
  rootById: Map<string, THREE.Object3D>;
  baselineById: Map<string, BaselineTransform>;
  resolvedGroups: Map<string, ResolvedGroupState>;
  appliedOverrides: CampusOverrides;
}

const SUPPORTED_OVERRIDE_FIELDS = new Set([
  'label',
  'originXYZm',
  'widthM',
  'depthM',
  'source',
]);

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/**
 * Validate an overrides document against the loaded campus register
 * BEFORE mutating any scene objects or state.
 */
export function validateOverrides(
  register: CampusRegister,
  raw: unknown
): CampusOverrides {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Overrides file must be a JSON object.');
  }
  const obj = raw as Record<string, unknown>;

  if (obj.baseRevision !== register.revision) {
    throw new Error(
      `Overrides baseRevision "${String(obj.baseRevision)}" does not match loaded revision "${register.revision}".`
    );
  }

  if (obj.groups === undefined || obj.groups === null) {
    throw new Error('Overrides file is missing a "groups" object.');
  }
  if (typeof obj.groups !== 'object' || Array.isArray(obj.groups)) {
    throw new Error('Overrides "groups" field must be an object keyed by Map ID.');
  }

  const { planScaleXZ } = obj;
  if (planScaleXZ !== undefined && (!isFiniteNumber(planScaleXZ) || planScaleXZ <= 0)) {
    throw new Error('planScaleXZ must be a positive finite number.');
  }
  const groups: Record<string, GroupOverride> = {};
  for (const [id, entryRaw] of Object.entries(obj.groups as Record<string, unknown>)) {
    const def = register.groups[id];
    if (!def) {
      throw new Error(`Unsupported or unknown Map ID "${id}" in overrides.`);
    }
    if (!entryRaw || typeof entryRaw !== 'object' || Array.isArray(entryRaw)) {
      throw new Error(`Override for "${id}" must be an object.`);
    }
    const entry = entryRaw as Record<string, unknown>;

    for (const key of Object.keys(entry)) {
      if (!SUPPORTED_OVERRIDE_FIELDS.has(key)) {
        throw new Error(`Unsupported override field "${key}" on group "${id}".`);
      }
    }

    const clean: GroupOverride = {};

    if (entry.label !== undefined) {
      if (typeof entry.label !== 'string' || entry.label.trim().length === 0) {
        throw new Error(`Override "label" for "${id}" must be a non-empty string.`);
      }
      clean.label = entry.label.trim();
    }

    if (entry.source !== undefined) {
      if (typeof entry.source !== 'string' || entry.source.trim().length === 0) {
        throw new Error(`Override "source" for "${id}" must be a non-empty string.`);
      }
      clean.source = entry.source.trim();
    }

    if (entry.originXYZm !== undefined) {
      if (
        !Array.isArray(entry.originXYZm) ||
        entry.originXYZm.length !== 3 ||
        !entry.originXYZm.every(isFiniteNumber)
      ) {
        throw new Error(
          `Override "originXYZm" for "${id}" must be a triple of finite numbers [x, y, z].`
        );
      }
      clean.originXYZm = [
        entry.originXYZm[0],
        entry.originXYZm[1],
        entry.originXYZm[2],
      ];
    }

    if (entry.widthM !== undefined) {
      if (!isFiniteNumber(entry.widthM) || entry.widthM <= 0) {
        throw new Error(`Override "widthM" for "${id}" must be a positive finite number.`);
      }
      if (!isFiniteNumber(def.draftWidthM) || def.draftWidthM <= 0) {
        throw new Error(
          `Override "widthM" is not allowed for "${id}" because baseline draftWidthM is missing or zero.`
        );
      }
      clean.widthM = entry.widthM;
    }

    if (entry.depthM !== undefined) {
      if (!isFiniteNumber(entry.depthM) || entry.depthM <= 0) {
        throw new Error(`Override "depthM" for "${id}" must be a positive finite number.`);
      }
      if (!isFiniteNumber(def.draftDepthM) || def.draftDepthM <= 0) {
        throw new Error(
          `Override "depthM" is not allowed for "${id}" because baseline draftDepthM is missing or zero.`
        );
      }
      clean.depthM = entry.depthM;
    }

    groups[id] = clean;
  }

  return {
    baseRevision: register.revision,
    ...(planScaleXZ !== undefined ? { planScaleXZ } : {}),
    groups,
  };
}

/**
 * Index the 26 root campus groups by userData["Map ID"], falling back to exact
 * nodeName match against the register before sanitisation. Rejects missing or duplicate IDs.
 */
export function indexCampusRoots(
  sceneRoot: THREE.Object3D,
  register: CampusRegister
): { rootById: Map<string, THREE.Object3D>; baselineById: Map<string, BaselineTransform> } {
  sceneRoot.updateMatrixWorld(true);

  const expectedIds = new Set(Object.keys(register.groups));
  const idByExactName = new Map<string, string>();
  for (const [id, def] of Object.entries(register.groups)) {
    idByExactName.set(def.nodeName, id);
  }

  const rootById = new Map<string, THREE.Object3D>();
  const baselineById = new Map<string, BaselineTransform>();

  for (const child of sceneRoot.children) {
    const rawMapId = child.userData?.['Map ID'];
    const rawName =
      typeof child.userData?.name === 'string' && child.userData.name.length > 0
        ? child.userData.name
        : child.name;
    let id: string | undefined;

    if (typeof rawMapId === 'string' && rawMapId.length > 0) {
      id = rawMapId;
    } else if (idByExactName.has(rawName)) {
      id = idByExactName.get(rawName);
    }

    if (!id) {
      throw new Error(`GLB root node "${rawName}" is missing a recognised Map ID.`);
    }
    if (!expectedIds.has(id)) {
      throw new Error(`GLB contains unexpected Map ID "${id}" on node "${rawName}".`);
    }
    if (rootById.has(id)) {
      throw new Error(`Duplicate Map ID "${id}" found in GLB root nodes.`);
    }

    rootById.set(id, child);
    baselineById.set(id, {
      position: child.position.clone(),
      scale: child.scale.clone(),
      quaternion: child.quaternion.clone(),
      matrixWorldInverse: child.matrixWorld.clone().invert(),
    });
  }

  const missing: string[] = [];
  for (const id of expectedIds) {
    if (!rootById.has(id)) missing.push(id);
  }
  if (missing.length > 0) {
    throw new Error(`GLB is missing expected Map ID(s): ${missing.join(', ')}`);
  }

  return { rootById, baselineById };
}

/**
 * Compute resolved group metadata and apply validated overrides from the immutable baseline.
 * Calling this repeatedly with the same overrides always produces identical transforms.
 */
export function applyCampusOverrides(
  state: CampusState,
  rawOverrides: unknown
): CampusState {
  const validated = validateOverrides(state.register, rawOverrides);
  const resolvedGroups = new Map<string, ResolvedGroupState>();
  const spacing = validated.planScaleXZ ?? 1;
  const gate = state.baselineById.get('G0')?.position ?? new THREE.Vector3();

  for (const [id, def] of Object.entries(state.register.groups)) {
    const root = state.rootById.get(id);
    const base = state.baselineById.get(id);
    if (!root || !base) {
      throw new Error(`Internal error: missing root/baseline for "${id}".`);
    }

    const ov = validated.groups[id] ?? {};
    // Give the larger shells clearance by spacing the *pivots* too. Road beds,
    // courtyards, bridges and their supports share the same horizontal transform.
    // Keep the landmark gate, sports courts and parked vehicles at their own sizes.
    const footprint = id === 'G0' || id === 'F' || def.category === 'court' ? 1 : spacing;
    const targetOrigin: [number, number, number] = ov.originXYZm
      ? [ov.originXYZm[0], ov.originXYZm[1], ov.originXYZm[2]]
      : [
          base.position.x + (base.position.x - gate.x) * (spacing - 1),
          base.position.y,
          base.position.z + (base.position.z - gate.z) * (spacing - 1),
        ];

    const scaleX =
      ov.widthM !== undefined && def.draftWidthM ? ov.widthM / def.draftWidthM : footprint;
    const scaleZ =
      ov.depthM !== undefined && def.draftDepthM ? ov.depthM / def.draftDepthM : footprint;

    // Always rebuild from the immutable baseline transform (idempotent, never compounds).
    root.position.set(targetOrigin[0], targetOrigin[1], targetOrigin[2]);
    root.quaternion.copy(base.quaternion);
    root.scale.set(
      base.scale.x * scaleX,
      base.scale.y, // Retain Y scale as required by docs/EDITS.md
      base.scale.z * scaleZ
    );
    root.updateMatrixWorld(true);

    // Transform world-XZ openings (HG) and endpoints (HS) through baseline inverse -> current world.
    let openingsWorldXZ: Record<string, [number, number]> | undefined;
    if (def.openingsXZm) {
      openingsWorldXZ = {};
      for (const [key, pt] of Object.entries(def.openingsXZm)) {
        const local = new THREE.Vector3(pt[0], 0, pt[1]).applyMatrix4(
          base.matrixWorldInverse
        );
        const world = local.applyMatrix4(root.matrixWorld);
        openingsWorldXZ[key] = [world.x, world.z];
      }
    }

    let endpointsWorldXZ: [[number, number], [number, number]] | undefined;
    if (def.endpointsXZm) {
      const p0 = new THREE.Vector3(def.endpointsXZm[0][0], 0, def.endpointsXZm[0][1])
        .applyMatrix4(base.matrixWorldInverse)
        .applyMatrix4(root.matrixWorld);
      const p1 = new THREE.Vector3(def.endpointsXZm[1][0], 0, def.endpointsXZm[1][1])
        .applyMatrix4(base.matrixWorldInverse)
        .applyMatrix4(root.matrixWorld);
      endpointsWorldXZ = [
        [p0.x, p0.z],
        [p1.x, p1.z],
      ];
    }

    resolvedGroups.set(id, {
      id,
      label: ov.label ?? def.label,
      category: def.category,
      origin: targetOrigin,
      scaleX,
      scaleZ,
      widthM: ov.widthM ?? (def.draftWidthM === undefined ? undefined : def.draftWidthM * scaleX),
      depthM: ov.depthM ?? (def.draftDepthM === undefined ? undefined : def.draftDepthM * scaleZ),
      source: ov.source,
      floorsIncludingGround: def.floorsIncludingGround,
      deckFloorIndices: def.deckFloorIndices,
      facilities: def.facilities ?? [],
      notes: def.notes,
      openingsWorldXZ,
      endpointsWorldXZ,
    });
  }

  state.resolvedGroups = resolvedGroups;
  state.appliedOverrides = validated;
  return state;
}

/** Convert a local XZ point defined relative to a group's baseline origin into current world XZ. */
export function localToWorldXZ(
  group: THREE.Object3D,
  lx: number,
  lz: number
): [number, number] {
  const v = new THREE.Vector3(lx, 0, lz).applyMatrix4(group.matrixWorld);
  return [v.x, v.z];
}

/** Convert a world XZ point using the group's baseline inverse into its current world XZ. */
export function remapWorldPointWithGroup(
  baseInverse: THREE.Matrix4,
  group: THREE.Object3D,
  wx: number,
  wz: number
): [number, number] {
  const local = new THREE.Vector3(wx, 0, wz).applyMatrix4(baseInverse);
  const world = local.applyMatrix4(group.matrixWorld);
  return [world.x, world.z];
}

/** Check whether two axis-aligned intervals or points stay connected within tolerance after edits. */
export function checkJoinWarnings(state: CampusState): string[] {
  const warnings: string[] = [];
  const g0 = state.resolvedGroups.get('G0');
  if (g0) {
    const dx = Math.abs(g0.origin[0] - 33.2);
    if (dx > 1.5) {
      warnings.push(
        `G0 origin X (${g0.origin[0].toFixed(1)}m) shifted from east avenue centreline (33.2m); recheck spawn and avenue.`
      );
    }
  }
  const c = state.resolvedGroups.get('C');
  const p = state.resolvedGroups.get('P');
  if (c && p) {
    const baseC = state.register.groups['C'].originXYZm;
    const baseP = state.register.groups['P'].originXYZm;
    const expectedDx = (baseP[0] - baseC[0]) * (state.appliedOverrides.planScaleXZ ?? 1);
    const actualDx = p.origin[0] - c.origin[0];
    if (Math.abs(actualDx - expectedDx) > 2.0) {
      warnings.push(
        'Central block (C) and portico (P) offset changed; recheck join with L1 and L2.'
      );
    }
  }
  const r3 = state.resolvedGroups.get('R3');
  const hs = state.resolvedGroups.get('HS');
  if (r3 && hs && hs.endpointsWorldXZ) {
    const westEndZ = hs.endpointsWorldXZ[1][1];
    if (Math.abs(westEndZ - r3.origin[2]) > 2.0) {
      warnings.push(
        `Hostel divider HS west end (Z ${westEndZ.toFixed(1)}) no longer aligns with R3 midpoint (Z ${r3.origin[2].toFixed(1)}).`
      );
    }
  }
  return warnings;
}
