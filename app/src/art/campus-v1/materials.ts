import * as T from 'three';
import { tile, type Finish } from '../arrival-v1/surfaces';

export type MaterialPalette = {
  tiles: Map<Finish, ReturnType<typeof tile>>;
  surface: (kind: Finish) => ReturnType<typeof tile>;
  getTinted: (
    key: string,
    kind: Finish,
    hex: number,
    roughnessScale?: number,
    metalness?: number,
    normalAmp?: number,
  ) => { size: number; material: T.MeshStandardMaterial };
  tinted: Map<string, T.MeshStandardMaterial>;
  glassAcademic: T.MeshStandardMaterial;
  glassWing: T.MeshStandardMaterial;
  glassGate: T.MeshStandardMaterial;
  dispose: () => void;
};

/** Base sRGB hex baked into arrival-v1 tile textures (used to normalize tint ratios cleanly). */
const BASE_HEX: Record<Finish, number> = {
  granite: 0xa8abae,
  graniteDark: 0x92969a,
  limewash: 0xeae8df,
  asphalt: 0x61605d,
  pavers: 0xc3b9a7,
  sidewalk: 0xa8a7a1,
  soil: 0xc5a787,
  steel: 0x6a7074,
  grass: 0x739140,
  bark: 0x644c3a,
  paint: 0xefeadc,
  roof: 0x98af9b,
  kerbYellow: 0xd4a428,
  kerbBlack: 0x36393c,
};

/** Compute linear RGB multiplier turning `baseHex` into target `tintHex` (capped safe for ACES). */
export function normalizeTintRatio(baseHex: number, tintHex: number): T.Color {
  const b = new T.Color(baseHex);
  const t = new T.Color(tintHex);
  return new T.Color(
    Math.min(3.5, t.r / Math.max(0.04, b.r)),
    Math.min(3.5, t.g / Math.max(0.04, b.g)),
    Math.min(3.5, t.b / Math.max(0.04, b.b)),
  );
}

/** Build reusable campus-wide PBR surface cache sharing arrival-v1's single macro shader program. */
export function createCampusMaterials(
  makeGlass: (target: T.WebGLCubeRenderTarget, tint: number, baseDark: number, fresBoost: number) => T.MeshStandardMaterial,
  gateProbeTarget: T.WebGLCubeRenderTarget,
  campusProbeTarget: T.WebGLCubeRenderTarget,
): MaterialPalette {
  const tiles = new Map<Finish, ReturnType<typeof tile>>();
  const tinted = new Map<string, T.MeshStandardMaterial>();

  function surface(kind: Finish) {
    if (!tiles.has(kind)) tiles.set(kind, tile(kind));
    return tiles.get(kind)!;
  }

  function getTinted(
    key: string,
    kind: Finish,
    hex: number,
    roughnessScale = 1.0,
    metalness?: number,
    normalAmp?: number,
  ): { size: number; material: T.MeshStandardMaterial } {
    const base = surface(kind);
    let mat = tinted.get(key);
    if (!mat) {
      mat = base.material.clone();
      mat.name = 'Campus / ' + key;
      mat.color.copy(normalizeTintRatio(BASE_HEX[kind], hex));
      mat.roughness = base.material.roughness * roughnessScale;
      if (metalness !== undefined) mat.metalness = metalness;
      if (normalAmp !== undefined) mat.normalScale.set(normalAmp, normalAmp);
      mat.customProgramCacheKey = base.material.customProgramCacheKey;
      mat.onBeforeCompile = base.material.onBeforeCompile;
      tinted.set(key, mat);
    }
    return { size: base.size, material: mat };
  }

  const glassGate = makeGlass(gateProbeTarget, 0xd8ecfa, 0x1a282e, 0.92);
  const glassAcademic = makeGlass(campusProbeTarget, 0xd5e8f8, 0x18252c, 0.94);
  // Distinct cool cerulean-teal architectural tint matching S/C/N central campus reference frames (V01-S034, V01-S036).
  const glassWing = makeGlass(campusProbeTarget, 0x9fd0ea, 0x13384d, 1.08);

  return {
    tiles,
    surface,
    tinted,
    getTinted,
    glassAcademic,
    glassWing,
    glassGate,
    dispose() {
      tinted.forEach((m) => m.dispose());
      tinted.clear();
      for (const { material: m } of tiles.values()) {
        m.map?.dispose();
        m.roughnessMap?.dispose();
        m.normalMap?.dispose();
        m.dispose();
      }
      tiles.clear();
      glassGate.dispose();
      glassAcademic.dispose();
      glassWing.dispose();
    },
  };
}

/** Determine whether a mesh represents exterior glazing (never signs, text, frames, or solar panels). */
export function campusGlassKind(
  groupId: string,
  name: string,
  rawMatName: string,
): 'gate' | 'wing' | 'academic' | undefined {
  const mat = rawMatName.split('_pilot_')[0];
  if (/__type/.test(name) || /PV|Solar|sign|board|door|Lobby/i.test(name)) return undefined;
  if (!/^(Glass|Glacier|Reflection|Shadow)$/.test(mat)) return undefined;
  if (groupId === 'G0' && /^G0____Left_gatehouse/.test(name)) return 'gate';
  if (groupId === 'R8' && /^R8____Facade/.test(name)) return 'academic';
  if (groupId === 'R7' && /^R7____Facade/.test(name)) return 'academic';
  if (groupId === 'R5' && /^R5____Facade/.test(name)) return 'academic';
  if (groupId === 'R4' && /^R4____Facade/.test(name)) return 'academic';
  if (groupId === 'R6' && /^R6____(North_hall|Readers_shop)/.test(name)) return 'academic';
  if (groupId === 'K' && /^(K____Gable_ends|K____Sides_and_clerestories)/.test(name)) return 'academic';
  if ((groupId === 'R1' || groupId === 'R2' || groupId === 'R3') && mat === 'Glass') return 'academic';
  if ((groupId === 'S' || groupId === 'C' || groupId === 'N') && /Blue_fins|Gold_bay|Recessed_entrance|Facade/.test(name)) {
    return 'wing';
  }
  return undefined;
}

export type CampusFinishMatch = {
  kind: Finish;
  tintKey?: string;
  tintHex?: number;
  roughnessScale?: number;
  metalness?: number;
  normalAmp?: number;
};

/**
 * Map every supported campus group/mesh/material to our unified PBR material set.
 * Preserves ALL mandatory campus facts:
 * - Signs, emblems, lettering (`__type`, `School_name`, boards) are NEVER modified.
 * - Canteen (K) exterior stays crisp pure white (no CAFETERIA sign).
 * - Basketball (T) preserves bright blue/red/green Q17 paint untouched.
 * - Bus ground (F) stays bare compacted warm earth.
 * - Sports Complex plaza stays open and clear.
 */
export function campusFinishFor(
  groupId: string,
  name: string,
  rawMatName: string,
): CampusFinishMatch | undefined {
  // Never replace text, signs, emblems, custom runtime signboards, or solar arrays.
  if (
    /__type|School_name|south-left|south-right|health-center|A services|MBA directory|Auditorium wayfinding|Lobby|turn|doors|Reading|Exam/i.test(
      name,
    )
  ) {
    return undefined;
  }
  const mat = rawMatName.split('_pilot_')[0];
  if (mat === 'PV' || mat === 'Water' || mat === 'Red' || mat === 'Yellow' || mat === 'Rubber') return undefined;

  // --- Batch 0: Gate & A Block (approved pilot look preserved exactly) ---
  if (groupId === 'G0') {
    if (/^G0____Granite/.test(name)) {
      if (mat === 'Metal') return { kind: 'steel' };
      return { kind: name.endsWith('_3') ? 'graniteDark' : 'granite' };
    }
    if (/^G0____Open_diamond/.test(name)) return { kind: 'paint' };
    if (/^G0____Open_steel/.test(name)) return { kind: 'steel' };
    if (/^G0____(Left_gatehouse|Boundary_wall)/.test(name)) {
      if (/^(Stone|Shade)$/.test(mat)) return { kind: 'granite' };
      if (/^(Ivory|Pearl|Foam)$/.test(mat)) return { kind: 'limewash' };
    }
    return undefined;
  }
  if (groupId === 'R8') {
    if (/^R8____(Facade|Structure)/.test(name) && /^(Pearl|Ivory|Shade)$/.test(mat)) return { kind: 'limewash' };
    if (/^R8____Corrugated_sheet_roof/.test(name) && /^(Sheet light|Sheet green)$/.test(mat)) return { kind: 'roof' };
    if (/^R8____Courtyard_galleries/.test(name) && /^(Pearl|Ivory|Shade)$/.test(mat)) return { kind: 'limewash' };
    return undefined;
  }

  // --- Batch 1: B Block (R7), Canteen (K), Basketball (T) ---
  if (groupId === 'R7') {
    if (/^(Pearl|Ivory|Shade)$/.test(mat) && /Facade|Structure|Roof|Parapet|Wall/.test(name)) {
      return { kind: 'limewash' };
    }
    if (/^(Steel|Metal|Frame)$/.test(mat)) return { kind: 'steel' };
    return undefined;
  }
  if (groupId === 'K') {
    // Mandatory: canteen exterior stays bright white!
    if (/^K____(Sides_and_clerestories|Gable_ends)_[12]$/.test(name)) {
      return { kind: 'limewash', tintKey: 'k-white', tintHex: 0xfefefe, roughnessScale: 0.96, normalAmp: 0.08 };
    }
    if (name.startsWith('K____Removable_sheet_roof_') && /Rust|Sheet|Pale roof|Sage/.test(mat)) {
      return { kind: 'roof', tintKey: 'k-roof', tintHex: 0x739488, roughnessScale: 0.95, metalness: 0.22 };
    }
    if (/^(Steel|Metal)$/.test(mat) && !name.includes('Dining_tables')) {
      return { kind: 'steel' };
    }
    return undefined;
  }
  if (groupId === 'T') {
    // Mandatory Q17: preserve exact bright basketball paint colours — skip solid re-tinting!
    return undefined;
  }

  // --- Batch 2: Central Lawn (G), Portico (P), S/C/N Wings, Bridges (L1/L2) ---
  if (groupId === 'G') {
    if (mat === 'Grass') return { kind: 'grass' };
    if (/^(Stone|Slate)$/.test(mat)) return { kind: 'pavers' };
    return undefined;
  }
  if (groupId === 'P') {
    if (/^(Foam|Ivory|Pearl)$/.test(mat)) return { kind: 'limewash' };
    if (/^(Slate|Stone)$/.test(mat)) return { kind: 'granite' };
    if (mat === 'Metal') return { kind: 'steel' };
    return undefined;
  }
  if (groupId === 'S' || groupId === 'C' || groupId === 'N') {
    if (/^(Pearl|Ivory|Foam|Shade)$/.test(mat) && /Facade|Blue_fins|Gold_bay|Recessed|Courtyard|Structure|Roof/.test(name)) {
      return { kind: 'limewash' };
    }
    if (mat === 'Pale roof' || mat === 'Terrace') {
      return { kind: 'pavers', tintKey: 'wing-terrace', tintHex: 0xd8d6ce, roughnessScale: 1.0, normalAmp: 0.14 };
    }
    if (/^(Slate|Stone)$/.test(mat)) return { kind: 'granite' };
    if (/^(Steel|Metal)$/.test(mat)) return { kind: 'steel' };
    return undefined;
  }
  if (groupId === 'L1' || groupId === 'L2') {
    if (mat === 'Ivory') return { kind: 'limewash' };
    return undefined;
  }

  // --- Batch 3: D Block (R5), E Block (R4), Readers & Sports Complex (R6) ---
  if (groupId === 'R5') {
    if (/^(Pearl|Ivory|Shade|Foam)$/.test(mat) && /Facade|Courtyard_galleries|Structure/.test(name)) {
      return { kind: 'limewash' };
    }
    if (mat === 'Grass') return { kind: 'grass' };
    if (mat === 'Paver' || mat === 'Terrace') return { kind: 'pavers' };
    if (/^(Steel|Metal)$/.test(mat)) return { kind: 'steel' };
    return undefined;
  }
  if (groupId === 'R4') {
    if (/^(Pearl|Ivory|Shade|Foam|Slate)$/.test(mat) && /Facade|Structure/.test(name) && !name.includes('Auditorium_host_marker')) {
      return { kind: 'limewash' };
    }
    if (mat === 'Rust') {
      return { kind: 'limewash', tintKey: 'r4-crimson', tintHex: 0xbe483d, roughnessScale: 0.94, normalAmp: 0.1 };
    }
    if (/^(Metal|Steel)$/.test(mat)) return { kind: 'steel' };
    return undefined;
  }
  if (groupId === 'R6') {
    if (/^(Pearl|Ivory|Foam|Shade|Edging)$/.test(mat) && /North_hall|Readers_shop|Structure|Facade/.test(name)) {
      return { kind: 'limewash' };
    }
    if (mat === 'Pale roof') {
      return { kind: 'roof', tintKey: 'r6-roof', tintHex: 0xd97b4c, roughnessScale: 0.92, metalness: 0.16 };
    }
    if (/^(Steel|Metal)$/.test(mat)) return { kind: 'steel' };
    return undefined;
  }

  // --- Batch 4: Courts (Q1/Q2), Hostels (R1/R2/R3/HG/HS), Bus Ground (F) ---
  if (groupId === 'Q1') {
    if (mat === 'Court') return { kind: 'soil', tintKey: 'q1-clay', tintHex: 0xc88d68, roughnessScale: 1.0, normalAmp: 0.2 };
    return undefined;
  }
  if (groupId === 'Q2') {
    if (mat === 'Dirt' || mat === 'Clay') {
      return { kind: 'soil', tintKey: 'q2-clay', tintHex: 0xcb8f67, roughnessScale: 1.0, normalAmp: 0.2 };
    }
    return undefined;
  }
  if (groupId === 'F') {
    // Mandatory: bus parking remains bare compacted earth!
    if (mat === 'Gravel') return { kind: 'soil', tintKey: 'f-earth', tintHex: 0xcfa97d, roughnessScale: 1.0, normalAmp: 0.24 };
    return undefined;
  }
  if (groupId === 'R1' || groupId === 'R2' || groupId === 'R3') {
    if (/^(Pearl|Ivory|Foam|Shade)$/.test(mat) && /Four_floors|Boys|Girls|Crimson|Facade|Roof|Structure/.test(name)) {
      return { kind: 'limewash' };
    }
    if (mat === 'Rust') {
      return { kind: 'roof', tintKey: 'hostel-canopy', tintHex: 0xa23f35, roughnessScale: 0.88, metalness: 0.2 };
    }
    if (/^(Steel|Metal)$/.test(mat)) return { kind: 'steel' };
    return undefined;
  }
  if (groupId === 'HG') {
    if (/^(Ivory|Pearl|Shade|Foam)$/.test(mat)) return { kind: 'limewash' };
    if (mat === 'Slate') return { kind: 'granite' };
    // Preserve deep navy hostel gate sign beams (`Midnight`) — apply brushed steel to gate bars (`Metal`) only.
    if (mat === 'Metal' && /gate/i.test(name)) return { kind: 'steel' };
    return undefined;
  }
  if (groupId === 'HS') {
    if (/^(Partition|Screen seam|Slate)$/.test(mat)) {
      return { kind: 'roof', tintKey: 'hs-sheet', tintHex: 0x8ea0aa, roughnessScale: 0.86, metalness: 0.42 };
    }
    return undefined;
  }

  // --- Batch 5: Campus-Wide Roads, Walks, Plazas & Ground (PATH + BASE) ---
  if (groupId === 'PATH') {
    if (name === 'PATH____East_avenue_2') return { kind: 'asphalt' };
    if (name === 'PATH____East_avenue_1') return { kind: 'sidewalk' };
    if (/^PATH____G0/.test(name)) return { kind: mat === 'Sand' ? 'soil' : 'pavers' };
    if (/^PATH____A_and_B/.test(name)) return { kind: mat === 'Turf' ? 'grass' : 'sidewalk' };
    if (name === 'PATH____Avenue_kerbs_and_crossings_1') return { kind: 'kerbYellow' };
    if (name === 'PATH____Avenue_kerbs_and_crossings_2') return { kind: 'kerbBlack' };
    if (mat === 'Asphalt') return { kind: 'asphalt' };
    if (mat === 'Turf' || mat === 'Grass') return { kind: 'grass' };
    if (mat === 'Gravel') return { kind: 'soil' };
    if (/^(Stone|Paver|Path)$/.test(mat) && !/kerbs_and_crossings/.test(name)) return { kind: 'pavers' };
    return undefined;
  }
  if (groupId === 'BASE') {
    if (name === 'BASE____Birch_slab_4' && mat === 'Sage') {
      return { kind: 'grass', tintKey: 'base-sage', tintHex: 0xc2cda4, roughnessScale: 1.0, normalAmp: 0.16 };
    }
    return undefined;
  }
  return undefined;
}
