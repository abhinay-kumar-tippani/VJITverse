import * as THREE from 'three';
import { CampusState } from './campus';

/**
 * Reversible Stage 08a.1 Pilot Module (`08-BKT` | `VJIT-R05-FIELD-02`).
 * - Scoped strictly to B Block (`R7`), Canteen (`K`), and Basketball Court (`T`).
 * - Leaves `Q2` (Kabaddi), `G0` (Main Gate), `A` (`R8`), `TREES`, and all protected assets untouched.
 * - Zero external downloads; all signage, mesh, grille, and variant textures are tiny procedural CanvasTextures.
 * - Unsurveyed paint variants (`kTealMint`, `courtPaintVariant`) default to `false` and stay strictly
 *   isolated/disabled whenever Pilot is OFF (matching Stage 07.1 Fix 2).
 * - Engineering Workshop frontage sits on R7's lane-facing north wall (world Z ≈ -102.0..-103.6,
 *   centered at world X = -0.25 -> local X = +2.25) matching V01 01:00.7–01:16.5 and V03-S005,
 *   while leaving the original east avenue-facing B BLOCK canopy free of workshop signage or floating rails.
 */
export interface BktVariantState {
  kTealMint: boolean;
  courtPaintVariant: boolean;
}

export interface BktPilotStats {
  enabled: boolean;
  built: boolean;
  kTrussBayCount: number;
  kTrussDetailBars: number;
  kClerestoryScreens: number;
  kWindowGrilles: number;
  kShutterHousings: number;
  kCeilingFans: number;
  r7WorkshopSign: boolean;
  r7WorkshopSide: 'north-lane';
  r7RecessRailings: number;
  tEdgeTrimPieces: number;
  allocatedTriangles: number;
  activeTriangles: number;
  variantsOffTriangles: number;
  variantsOnTriangles: number;
  /** Backwards-compatible alias for total allocated Stage 08a triangles. */
  addedTriangles: number;
  materialSwaps: number;
  externalBytesTransferred: number;
  variants: BktVariantState;
}

export interface BktPilotController {
  isEnabled: () => boolean;
  setEnabled: (enabled: boolean) => void;
  getVariants: () => BktVariantState;
  setVariants: (patch: Partial<BktVariantState>) => BktVariantState;
  getWalkableSurfaces: () => THREE.Object3D[];
  getStats: () => BktPilotStats;
  dispose: () => void;
}

// Verified R05 Canteen (`K`, pivot [-11, 0, -131]) model-bay rhythm (NOT a surveyed pitch; truss_pitch_m stays null).
export const K_TRUSS_LOCAL_Z: readonly number[] = [
  -22, -18, -14, -10, -6, -2, 2, 6, 10, 14, 18, 22,
];
export const K_EAST_DOOR_LOCAL_Z: readonly number[] = [-18, -2, 18];
export const K_EAST_WINDOW_LOCAL_Z: readonly number[] = [-22, -14, -10, -6, 2, 6, 10, 14, 22];

// R7 north-wall Engineering Workshop trial anchors (pivot [-2.5, 0, -96.5]; local Z = -5.5 is world Z = -102.0).
// Shared with collision.ts so visual piers, side linings, interior stairs, and closed rear boundary stay in lockstep.
export const R7_WORKSHOP_LOCAL_CENTER_X = 2.25; // world X = -0.25 (straight on the K-T lane axis)
export const R7_WORKSHOP_BACK_Z = -5.92; // world Z = -102.42 (0.048 m proud of R05 north sills at -102.372)
export const R7_WORKSHOP_FRONT_Z = -7.02; // world Z = -103.52 (1.03 m clear of canteen-junction centreline -104.55)
export const R7_WORKSHOP_STAIR_FRONT_Z = -6.5; // world Z = -103.00 (front of ascending interior stair & rear collider)
export const R7_WORKSHOP_BAY_HALF_W = 2.4; // 4.80 m inner bay (world X [-2.65, +2.15])
export const R7_WORKSHOP_PIER_THICKNESS = 0.3; // west [-2.95, -2.65], east [2.15, 2.45]
export const R7_WORKSHOP_LINING_THICKNESS = 0.04; // inner side linings
export const R7_WORKSHOP_SIGN_WORLD_POS: readonly [number, number, number] = [-0.25, 3.5, -103.61];

// Exact R05 south-face Ivory parapet ledge tops (local Z = 6.34 lies inside [6.23, 6.41]).
export const R7_SOUTH_LEDGE_YS: readonly number[] = [4.985, 8.735, 12.485, 16.235];
export const R7_WORKSHOP_UPPER_SLAB_YS: readonly [number, number][] = [
  [3.88, 7.35], // G+1 balcony above canopy slab (3.88 top)
  [7.65, 11.1], // G+2 stacked recess
  [11.4, 14.85], // G+3 stacked recess
  [15.15, 18.6], // G+4 stacked recess
];

function createWorkshopSignTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 144;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#185bb4';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = '#e7effa';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, c.width - 8, c.height - 8);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 64px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ENGINEERING WORKSHOP', c.width / 2, c.height / 2 + 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createCafeteriaSignTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 112;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#1b4f9c';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = '#e8f0fa';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, c.width - 6, c.height - 6);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 68px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('CAFETERIA', c.width / 2, c.height / 2 + 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createLandingWindowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 192;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, c.height);
  grad.addColorStop(0, '#f4f8fc');
  grad.addColorStop(1, '#dce7f0');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = '#2d353b';
  ctx.lineWidth = 4;
  const step = 32;
  for (let x = step; x < c.width; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, c.height);
    ctx.stroke();
  }
  for (let y = step; y < c.height; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(c.width, y);
    ctx.stroke();
  }
  ctx.strokeStyle = '#232a2f';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, c.width - 10, c.height - 10);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createWireScreenTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#9aa8ab';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = '#1e2529';
  ctx.lineWidth = 3;
  for (let x = 0; x <= c.width; x += 16) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, c.height);
    ctx.stroke();
  }
  for (let y = 0; y <= c.height; y += 16) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(c.width, y);
    ctx.stroke();
  }
  ctx.strokeStyle = '#313a40';
  ctx.lineWidth = 5;
  ctx.strokeRect(0, 0, c.width, c.height);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createShutterSlatTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  for (let y = 0; y < c.height; y += 8) {
    ctx.fillStyle = '#a2adb3';
    ctx.fillRect(0, y, c.width, 5);
    ctx.fillStyle = '#626d74';
    ctx.fillRect(0, y + 5, c.width, 3);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHorizontalGrilleTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.fillStyle = 'rgba(22, 28, 32, 0.92)';
  for (let y = 4; y < c.height; y += 12) {
    ctx.fillRect(0, y, c.width, 5);
  }
  ctx.fillRect(0, 0, 6, c.height);
  ctx.fillRect(c.width / 2 - 3, 0, 6, c.height);
  ctx.fillRect(c.width - 6, 0, 6, c.height);
  ctx.fillRect(0, 0, c.width, 6);
  ctx.fillRect(0, c.height - 6, c.width, 6);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createCourtVariantTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 960;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#b45848';
  ctx.fillRect(0, 0, w, h);

  const padX = 32;
  const padY = 34;
  const cw = w - padX * 2;
  const ch = h - padY * 2;
  ctx.fillStyle = '#689d8b';
  ctx.fillRect(padX, padY, cw, ch);

  const midX = w / 2;
  const midY = h / 2;
  const keyW = 166;
  const keyH = 190;
  const ftR = 62;
  const threeR = 200;

  ctx.fillStyle = '#3375b8';
  for (const dir of [1, -1]) {
    const baseY = dir === 1 ? padY : h - padY;
    ctx.fillRect(midX - keyW / 2, dir === 1 ? baseY : baseY - keyH, keyW, keyH);
    ctx.beginPath();
    ctx.arc(midX, baseY + dir * keyH, ftR, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#3375b8';
  ctx.beginPath();
  ctx.arc(midX, midY, 68, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#b45848';
  ctx.beginPath();
  ctx.arc(midX, midY, 50, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#b45848';
  for (const dir of [1, -1]) {
    const hoopY = dir === 1 ? padY + 46 : h - padY - 46;
    ctx.beginPath();
    ctx.arc(midX, hoopY, 44, dir === 1 ? 0 : Math.PI, dir === 1 ? Math.PI : Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = '#f5f7f6';
  ctx.lineWidth = 6;
  ctx.strokeRect(padX, padY, cw, ch);

  ctx.beginPath();
  ctx.moveTo(padX, midY);
  ctx.lineTo(w - padX, midY);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(midX, midY, 68, 0, Math.PI * 2);
  ctx.stroke();

  for (const dir of [1, -1]) {
    const baseY = dir === 1 ? padY : h - padY;
    const ftY = baseY + dir * keyH;
    ctx.strokeRect(midX - keyW / 2, dir === 1 ? baseY : ftY, keyW, keyH);
    ctx.beginPath();
    ctx.arc(midX, ftY, ftR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(
      midX,
      baseY + dir * 46,
      threeR,
      dir === 1 ? 0.14 : Math.PI + 0.14,
      dir === 1 ? Math.PI - 0.14 : Math.PI * 2 - 0.14
    );
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function addBarMatrix(
  target: THREE.Matrix4[],
  a: THREE.Vector3,
  b: THREE.Vector3,
  thickness: number
) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  if (len < 1e-4) return;
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  const quat = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    dir.normalize()
  );
  const scale = new THREE.Vector3(thickness, len, thickness);
  target.push(new THREE.Matrix4().compose(mid, quat, scale));
}

function addBoxAtBounds(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  minZ: number,
  maxZ: number,
  name: string
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set((minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5);
  m.scale.set(maxX - minX, maxY - minY, maxZ - minZ);
  m.name = name;
  parent.add(m);
  return m;
}

export function createBktPilot(
  scene: THREE.Scene,
  campus: CampusState
): BktPilotController {
  void scene;
  let enabled = false;
  let built = false;
  let variants: BktVariantState = { kTealMint: false, courtPaintVariant: false };

  let r7Group: THREE.Group | null = null;
  let kStructGroup: THREE.Group | null = null;
  let kVariantGroup: THREE.Group | null = null;
  let tStructGroup: THREE.Group | null = null;
  let tVariantGroup: THREE.Group | null = null;
  const walkableSurfaces: THREE.Object3D[] = [];

  const materialSwaps: { mesh: THREE.Mesh; original: THREE.Material; pilot: THREE.Material }[] = [];
  const createdMaterials: THREE.Material[] = [];
  const createdGeometries: THREE.BufferGeometry[] = [];
  const createdTextures: THREE.Texture[] = [];

  let kTrussDetailBars = 0;
  let kClerestoryScreens = 0;
  let kWindowGrilles = 0;
  let kShutterHousings = 0;
  let kCeilingFans = 0;
  let r7WorkshopSign = false;
  let r7RecessRailings = 0;
  let tEdgeTrimPieces = 0;
  let r7Tris = 0;
  let kStructTris = 0;
  let kVariantTris = 0;
  let tStructTris = 0;
  let tVariantTris = 0;

  function trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    createdGeometries.push(g);
    return g;
  }
  function trackMat<T extends THREE.Material>(m: T): T {
    createdMaterials.push(m);
    return m;
  }
  function trackTex<T extends THREE.Texture>(t: T): T {
    createdTextures.push(t);
    return t;
  }
  function countMeshTris(obj: THREE.Object3D): number {
    let total = 0;
    obj.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) {
        const idx = o.geometry.index;
        const pos = o.geometry.attributes.position;
        const per = idx ? idx.count / 3 : pos ? pos.count / 3 : 0;
        total += per * o.count;
      } else if (o instanceof THREE.Mesh) {
        const idx = o.geometry.index;
        const pos = o.geometry.attributes.position;
        total += idx ? idx.count / 3 : pos ? pos.count / 3 : 0;
      }
    });
    return Math.round(total);
  }

  function buildOnce() {
    if (built) return;
    built = true;

    const unitBox = trackGeo(new THREE.BoxGeometry(1, 1, 1));
    const unitCyl = trackGeo(new THREE.CylinderGeometry(0.5, 0.5, 1, 6));

    // --- 1. B BLOCK (R7, pivot [-2.5, 0, -96.5], 5 storeys preserved) ---
    const r7Root = campus.rootById.get('R7');
    if (r7Root) {
      r7Group = new THREE.Group();
      r7Group.name = 'vj_stage08a_r7';
      r7Group.visible = false;

      // Subtle matte stucco refinement on R7 Ivory/Pearl walls to remove diagonal wall-base Z-ticks.
      const stuccoCache = new Map<string, THREE.Material>();
      r7Root.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh) || !(obj.material instanceof THREE.MeshStandardMaterial)) return;
        const mn = obj.material.name || '';
        if (mn.includes('Ivory') || mn.includes('Pearl')) {
          let pilotMat = stuccoCache.get(obj.material.uuid);
          if (!pilotMat) {
            const cloned = obj.material.clone();
            cloned.roughness = 0.9;
            cloned.metalness = 0.0;
            cloned.polygonOffset = true;
            cloned.polygonOffsetFactor = 1;
            cloned.polygonOffsetUnits = 1;
            cloned.name = `vj_08a_r7_${mn}`;
            pilotMat = trackMat(cloned);
            stuccoCache.set(obj.material.uuid, pilotMat);
          }
          materialSwaps.push({ mesh: obj, original: obj.material, pilot: pilotMat });
        }
      });

      // Lane-facing NORTH Engineering Workshop entrance trial (V01 01:00.7-01:16.5, V03-S005).
      // Avenue-facing east B BLOCK canopy stays clean with zero workshop signage or floating rails.
      const stuccoMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0xeae8de, roughness: 0.9, metalness: 0.0 })
      );
      const recessBackMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0x7e8589, roughness: 0.94, metalness: 0.02 })
      );
      const recessSideMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0xd0d2cc, roughness: 0.9, metalness: 0.0 })
      );
      const stairConcreteMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0xb9bcba, roughness: 0.86, metalness: 0.02 })
      );
      const doorWoodMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0x6e4128, roughness: 0.72, metalness: 0.04 })
      );
      const railMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0x6f7d89, roughness: 0.48, metalness: 0.4 })
      );

      const cx = R7_WORKSHOP_LOCAL_CENTER_X;
      const halfW = R7_WORKSHOP_BAY_HALF_W; // 2.40 -> inner [-0.15, +4.65] (world [-2.65, +2.15])
      const xL = cx - halfW; // west edge (viewer's RIGHT when facing +Z from K-T lane)
      const xR = cx + halfW; // east edge (viewer's LEFT when facing +Z from K-T lane)
      const pierT = R7_WORKSHOP_PIER_THICKNESS;
      const liningT = R7_WORKSHOP_LINING_THICKNESS;
      const zBack = R7_WORKSHOP_BACK_Z; // -5.92 (world -102.42, proud of -102.372 north sills)
      const zFront = R7_WORKSHOP_FRONT_Z; // -7.02 (world -103.52, clears -104.55 junction)
      const zStairFront = R7_WORKSHOP_STAIR_FRONT_Z; // -6.50 (world -103.00)

      const lobbyShadowMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0x353c42, roughness: 0.96, metalness: 0.0 })
      );
      const soffitMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0x5c6368, roughness: 0.92, metalness: 0.0 })
      );
      const nosingDarkMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0x454e55, roughness: 0.72, metalness: 0.14 })
      );
      const handleMetalMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0xcbd2d9, roughness: 0.35, metalness: 0.72 })
      );
      const doorTransomMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0x4d2c19, roughness: 0.76, metalness: 0.04 })
      );

      // Opaque recessed bay back wall spanning Ground..G+4 (zero R05 window bleed-through / z-fighting)
      addBoxAtBounds(r7Group, unitBox, recessBackMat, xL, xR, 0.0, 18.75, zBack, zBack + 0.14, 'vj_08a_r7_ws_back');
      // Continuous vertical flanking stucco cheeks (pier walls) enclosing all 5 storeys cleanly.
      // Facing +Z from K-T lane: west pier (-X) is viewer's right; east pier (+X) is viewer's left.
      addBoxAtBounds(r7Group, unitBox, stuccoMat, xL - pierT, xL, 0.0, 18.75, zFront, zBack + 0.42, 'vj_08a_r7_ws_pier_w');
      addBoxAtBounds(r7Group, unitBox, stuccoMat, xR, xR + pierT, 0.0, 18.75, zFront, zBack + 0.42, 'vj_08a_r7_ws_pier_e');
      // Inner side linings for crisp recessed shadows
      addBoxAtBounds(r7Group, unitBox, recessSideMat, xL, xL + liningT, 0.0, 18.6, zFront + 0.06, zBack + 0.12, 'vj_08a_r7_ws_lining_w');
      addBoxAtBounds(r7Group, unitBox, recessSideMat, xR - liningT, xR, 0.0, 18.6, zFront + 0.06, zBack + 0.12, 'vj_08a_r7_ws_lining_e');
      // Shaded ground-vestibule ceiling soffit & deeper lower-lobby back recess for visible depth
      addBoxAtBounds(r7Group, unitBox, soffitMat, xL + liningT, xR - liningT, 3.02, 3.12, zFront + 0.04, zBack, 'vj_08a_r7_ws_soffit');
      addBoxAtBounds(r7Group, unitBox, lobbyShadowMat, xL + liningT, cx + 0.12, 0.56, 3.02, zBack - 0.02, zBack, 'vj_08a_r7_ws_lobby_shadow');
      // Roof coping slab capping the stacked workshop recess flush with R7 parapet
      addBoxAtBounds(r7Group, unitBox, stuccoMat, xL - pierT - 0.08, xR + pierT + 0.08, 18.6, 18.88, zFront - 0.06, zBack + 0.42, 'vj_08a_r7_ws_coping');

      // Projecting entrance canopy & fascia beam (Y = 3.12..3.88; top at 3.88 supports G+1 balcony railing!)
      addBoxAtBounds(
        r7Group,
        unitBox,
        stuccoMat,
        xL - pierT - 0.08,
        xR + pierT + 0.08,
        3.12,
        3.88,
        zFront - 0.06,
        zBack + 0.14,
        'vj_08a_r7_ws_canopy_beam'
      );

      // Spandrel slabs separating G+1..G+4 stacked recesses (aligned vertically above entrance steps)
      for (const [, topY] of R7_WORKSHOP_UPPER_SLAB_YS.slice(0, 3)) {
        addBoxAtBounds(
          r7Group,
          unitBox,
          stuccoMat,
          xL - 0.02,
          xR + 0.02,
          topY,
          topY + 0.3,
          zFront,
          zBack + 0.14,
          `vj_08a_r7_ws_slab_${Math.round(topY * 10)}`
        );
      }

      // Ground-level workshop vestibule landing and 4 exterior steps (grounded at Y = 0.00, clearing Z = -104.55).
      const wsStepsGroup = new THREE.Group();
      wsStepsGroup.name = 'vj_08a_r7_ws_steps';
      addBoxAtBounds(wsStepsGroup, unitBox, stairConcreteMat, xL, xR, 0.0, 0.56, zFront + 0.38, zBack + 0.12, 'vj_08a_r7_ws_landing');
      const stepCount = 4;
      for (let i = 0; i < stepCount; i++) {
        const yTop = ((i + 1) / stepCount) * 0.56;
        const zOuter = zFront - 0.44 + i * 0.21;
        addBoxAtBounds(wsStepsGroup, unitBox, stairConcreteMat, xL, xR, 0.0, yTop, zOuter, zOuter + 0.22, `vj_08a_r7_ws_step_${i}`);
      }
      r7Group.add(wsStepsGroup);
      walkableSurfaces.push(wsStepsGroup);

      // Visible recessed ground vestibule (all placed NORTH of zBack = -5.92; matches V01-S017 / V03-S005).
      // Facing +Z from K-T lane:
      // - Viewer's LEFT (+X, [cx+0.18, xR-liningT]): ascending concrete stair flight + illuminated gridded landing window.
      // - Viewer's RIGHT (-X, xL+liningT): shaded lobby recess + brown framed wooden door with transom & pull bars.
      const stairX0 = cx + 0.18;
      const stairX1 = xR - liningT;
      for (let i = 0; i < 6; i++) {
        const yTop = 0.56 + (i + 1) * 0.23;
        const sz0 = zStairFront + i * 0.09;
        addBoxAtBounds(
          r7Group,
          unitBox,
          stairConcreteMat,
          stairX0,
          stairX1,
          0.56,
          yTop,
          sz0,
          zBack - 0.005,
          `vj_08a_r7_ws_istep_${i}`
        );
        // Dark tread nosing accent along front edge so each ascending riser reads clearly from the K-T lane.
        addBoxAtBounds(
          r7Group,
          unitBox,
          nosingDarkMat,
          stairX0,
          stairX1,
          yTop - 0.03,
          yTop + 0.005,
          sz0 - 0.006,
          sz0 + 0.03,
          `vj_08a_r7_ws_istep_nose_${i}`
        );
      }
      // Divider cheek & diagonal steel handrail separating the left stair flight from the shaded right lobby.
      addBoxAtBounds(
        r7Group,
        unitBox,
        recessSideMat,
        cx + 0.1,
        stairX0,
        0.56,
        1.12,
        zStairFront - 0.02,
        zBack - 0.005,
        'vj_08a_r7_ws_stair_stringer'
      );
      const stairRailMatrices: THREE.Matrix4[] = [];
      const railX = cx + 0.14;
      addBarMatrix(
        stairRailMatrices,
        new THREE.Vector3(railX, 1.38, zStairFront),
        new THREE.Vector3(railX, 2.52, zBack - 0.06),
        0.032
      );
      addBarMatrix(
        stairRailMatrices,
        new THREE.Vector3(railX, 0.56, zStairFront),
        new THREE.Vector3(railX, 1.38, zStairFront),
        0.026
      );
      addBarMatrix(
        stairRailMatrices,
        new THREE.Vector3(railX, 0.56, zBack - 0.06),
        new THREE.Vector3(railX, 2.52, zBack - 0.06),
        0.026
      );
      const stairRailInst = new THREE.InstancedMesh(unitBox, railMat, stairRailMatrices.length);
      stairRailInst.name = 'vj_08a_r7_ws_stair_rail';
      stairRailMatrices.forEach((m, i) => stairRailInst.setMatrixAt(i, m));
      stairRailInst.instanceMatrix.needsUpdate = true;
      r7Group.add(stairRailInst);

      // Illuminated square gridded stairwell landing window proud of ws_back (viewer's LEFT above stair flight).
      const winTex = trackTex(createLandingWindowTexture());
      const winMat = trackMat(
        new THREE.MeshStandardMaterial({
          map: winTex,
          color: 0xffffff,
          emissive: 0xdce8f2,
          emissiveIntensity: 0.65,
          roughness: 0.35,
          metalness: 0.05,
        })
      );
      addBoxAtBounds(
        r7Group,
        unitBox,
        winMat,
        cx + 0.56,
        xR - 0.58,
        1.96,
        2.92,
        zBack - 0.05,
        zBack - 0.005,
        'vj_08a_r7_ws_landing_win'
      );

      // Brown framed wooden doorway on west inner lining (viewer's RIGHT when facing +Z from K-T lane).
      addBoxAtBounds(
        r7Group,
        unitBox,
        doorWoodMat,
        xL + liningT,
        xL + liningT + 0.05,
        0.56,
        2.48,
        zFront + 0.14,
        zBack - 0.04,
        'vj_08a_r7_ws_door'
      );
      addBoxAtBounds(
        r7Group,
        unitBox,
        doorTransomMat,
        xL + liningT,
        xL + liningT + 0.06,
        2.48,
        2.86,
        zFront + 0.12,
        zBack - 0.03,
        'vj_08a_r7_ws_door_transom'
      );
      addBoxAtBounds(
        r7Group,
        unitBox,
        handleMetalMat,
        xL + liningT + 0.05,
        xL + liningT + 0.075,
        1.22,
        1.56,
        zFront + 0.56,
        zFront + 0.61,
        'vj_08a_r7_ws_door_handle'
      );

      // Crisp blue ENGINEERING WORKSHOP sign mounted flush on the north-facing entrance canopy beam
      // (world [-0.25, 3.50, -103.61], directly facing the K-T lane with zero glass occlusion).
      const signTex = trackTex(createWorkshopSignTexture());
      const signMat = trackMat(
        new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.45, metalness: 0.05 })
      );
      const signMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.95, 0.42, 0.05)), signMat);
      signMesh.position.set(cx, 3.5, zFront - 0.09);
      signMesh.name = 'vj_08a_r7_workshop_sign';
      r7Group.add(signMesh);
      r7WorkshopSign = true;

      // Grounded vertical steel railings:
      // 1) G+1 north workshop balcony rail (front + east/west returns, seated directly at Y = 3.88 on canopy slab)
      // 2) G+2, G+3, G+4 north workshop recess rails (seated directly at Y = 7.65, 11.40, 15.15 on slabs)
      // 3) 8 original R7 south-face recess guardrails (seated directly on Ivory parapet tops 4.985..16.235)
      const railMatrices: THREE.Matrix4[] = [];
      const railZFront = zFront + 0.06; // directly over canopy slab [-7.08, -5.78]

      for (let i = 0; i < R7_WORKSHOP_UPPER_SLAB_YS.length; i++) {
        const [slabTopY] = R7_WORKSHOP_UPPER_SLAB_YS[i];
        const railH = i === 0 ? 0.94 : 0.84;
        const topY = slabTopY + railH;
        // Front rail
        addBarMatrix(railMatrices, new THREE.Vector3(xL + 0.04, topY, railZFront), new THREE.Vector3(xR - 0.04, topY, railZFront), 0.045);
        addBarMatrix(railMatrices, new THREE.Vector3(xL + 0.04, slabTopY + 0.04, railZFront), new THREE.Vector3(xR - 0.04, slabTopY + 0.04, railZFront), 0.032);
        for (let x = xL + 0.04; x <= xR - 0.03; x += 0.28) {
          addBarMatrix(railMatrices, new THREE.Vector3(x, slabTopY, railZFront), new THREE.Vector3(x, topY, railZFront), 0.022);
        }
        // Return rails on G+1 open balcony seated directly on canopy slab top (3.88)
        if (i === 0) {
          for (const sideX of [xL + 0.04, xR - 0.04]) {
            addBarMatrix(railMatrices, new THREE.Vector3(sideX, topY, railZFront), new THREE.Vector3(sideX, topY, zBack + 0.14), 0.045);
            addBarMatrix(railMatrices, new THREE.Vector3(sideX, slabTopY + 0.04, railZFront), new THREE.Vector3(sideX, slabTopY + 0.04, zBack + 0.14), 0.032);
            for (let z = railZFront; z <= zBack + 0.141; z += 0.28) {
              addBarMatrix(railMatrices, new THREE.Vector3(sideX, slabTopY, z), new THREE.Vector3(sideX, topY, z), 0.022);
            }
          }
        }
        r7RecessRailings += 1;
      }

      // 8 stacked south-face recess guardrails seated flush on exact R05 Ivory parapet tops
      const southBays: readonly [number, number][] = [
        [-19.35, -15.75],
        [15.75, 19.35],
      ];
      for (const ledgeY of R7_SOUTH_LEDGE_YS) {
        for (const [x0, x1] of southBays) {
          const rz = 6.34; // world Z = -90.16, centered on Ivory ledge [-90.27, -90.09]
          addBarMatrix(railMatrices, new THREE.Vector3(x0, ledgeY + 0.8, rz), new THREE.Vector3(x1, ledgeY + 0.8, rz), 0.045);
          for (let x = x0; x <= x1 + 0.001; x += 0.36) {
            addBarMatrix(railMatrices, new THREE.Vector3(x, ledgeY, rz), new THREE.Vector3(x, ledgeY + 0.8, rz), 0.022);
          }
          r7RecessRailings += 1;
        }
      }

      const railInst = new THREE.InstancedMesh(unitBox, railMat, railMatrices.length);
      railInst.name = 'vj_08a_r7_railings';
      railMatrices.forEach((m, i) => railInst.setMatrixAt(i, m));
      railInst.instanceMatrix.needsUpdate = true;
      r7Group.add(railInst);

      // Flush stair-edge nosings seated directly on R05 east B BLOCK step tops (0.165, 0.295, 0.425, 0.555).
      const nosingMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0x39434b, roughness: 0.72, metalness: 0.15 })
      );
      const stepDefs: readonly [number, number][] = [
        [20.69, 0.165 + 0.0075],
        [20.35, 0.295 + 0.0075],
        [20.01, 0.425 + 0.0075],
        [19.67, 0.555 + 0.0075],
      ];
      const nosingMatrices = stepDefs.map(([lx, ly]) =>
        new THREE.Matrix4().compose(
          new THREE.Vector3(lx, ly, 0),
          new THREE.Quaternion(),
          new THREE.Vector3(0.06, 0.015, 4.9)
        )
      );
      const nosingInst = new THREE.InstancedMesh(unitBox, nosingMat, nosingMatrices.length);
      nosingInst.name = 'vj_08a_r7_step_nosings';
      nosingMatrices.forEach((m, i) => nosingInst.setMatrixAt(i, m));
      nosingInst.instanceMatrix.needsUpdate = true;
      r7Group.add(nosingInst);

      r7Root.add(r7Group);
      r7Tris = countMeshTris(r7Group);
    }

    // --- 2. CANTEEN (K, pivot [-11, 0, -131], ridge parallel to T along Z) ---
    const kRoot = campus.rootById.get('K');
    if (kRoot) {
      kStructGroup = new THREE.Group();
      kStructGroup.name = 'vj_stage08a_k_struct';
      kStructGroup.visible = false;

      kVariantGroup = new THREE.Group();
      kVariantGroup.name = 'vj_stage08a_k_teal_variant';
      kVariantGroup.visible = false;

      const steelMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0x5c666d, roughness: 0.52, metalness: 0.65 })
      );

      // Straight repeated roof truss webs + purlins matching P06_canteen.jpg across all 12 R05 bay planes.
      const trussMatrices: THREE.Matrix4[] = [];
      for (const lz of K_TRUSS_LOCAL_Z) {
        const apex = new THREE.Vector3(0, 5.76, lz);
        const tieMid = new THREE.Vector3(0, 4.22, lz);
        const tieL = new THREE.Vector3(-3.0, 4.22, lz);
        const tieR = new THREE.Vector3(3.0, 4.22, lz);
        const rafL = new THREE.Vector3(-3.0, 5.01, lz);
        const rafR = new THREE.Vector3(3.0, 5.01, lz);
        const eaveL = new THREE.Vector3(-5.75, 4.26, lz);
        const eaveR = new THREE.Vector3(5.75, 4.26, lz);

        addBarMatrix(trussMatrices, tieMid, apex, 0.055);
        addBarMatrix(trussMatrices, tieL, rafL, 0.048);
        addBarMatrix(trussMatrices, tieR, rafR, 0.048);
        addBarMatrix(trussMatrices, tieMid, rafL, 0.042);
        addBarMatrix(trussMatrices, tieMid, rafR, 0.042);
        addBarMatrix(trussMatrices, tieL, eaveL, 0.042);
        addBarMatrix(trussMatrices, tieR, eaveR, 0.042);
      }
      kTrussDetailBars = trussMatrices.length;

      for (const px of [-5.1, -3.3, -1.5, 1.5, 3.3, 5.1]) {
        const py = 5.75 - Math.abs(px) * 0.26;
        addBarMatrix(trussMatrices, new THREE.Vector3(px, py, -22.6), new THREE.Vector3(px, py, 22.6), 0.05);
      }

      const trussInst = new THREE.InstancedMesh(unitBox, steelMat, trussMatrices.length);
      trussInst.name = 'vj_08a_k_truss_webs';
      trussMatrices.forEach((m, i) => trussInst.setMatrixAt(i, m));
      trussInst.instanceMatrix.needsUpdate = true;
      kStructGroup.add(trussInst);

      // 10 static suspended ceiling fans anchored cleanly to tie chords at Y = 4.22 (0.000 m gap)
      const fanMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0xdce2e6, roughness: 0.45, metalness: 0.2 })
      );
      const fanRodMatrices: THREE.Matrix4[] = [];
      const fanBladeMatrices: THREE.Matrix4[] = [];
      for (const fz of [-18, -10, -2, 6, 14]) {
        for (const fx of [-2.2, 2.2]) {
          addBarMatrix(fanRodMatrices, new THREE.Vector3(fx, 4.22, fz), new THREE.Vector3(fx, 3.55, fz), 0.032);
          fanRodMatrices.push(
            new THREE.Matrix4().compose(
              new THREE.Vector3(fx, 3.54, fz),
              new THREE.Quaternion(),
              new THREE.Vector3(0.24, 0.07, 0.24)
            )
          );
          for (let bi = 0; bi < 3; bi++) {
            const ang = (bi * Math.PI * 2) / 3 + 0.35;
            const bx = fx + Math.cos(ang) * 0.36;
            const bz = fz + Math.sin(ang) * 0.36;
            const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -ang);
            fanBladeMatrices.push(
              new THREE.Matrix4().compose(new THREE.Vector3(bx, 3.54, bz), q, new THREE.Vector3(0.56, 0.018, 0.11))
            );
          }
          kCeilingFans += 1;
        }
      }
      const fanHubInst = new THREE.InstancedMesh(unitCyl, fanMat, fanRodMatrices.length);
      fanHubInst.name = 'vj_08a_k_fan_rods';
      fanRodMatrices.forEach((m, i) => fanHubInst.setMatrixAt(i, m));
      fanHubInst.instanceMatrix.needsUpdate = true;
      kStructGroup.add(fanHubInst);

      const fanBladeInst = new THREE.InstancedMesh(unitBox, fanMat, fanBladeMatrices.length);
      fanBladeInst.name = 'vj_08a_k_fan_blades';
      fanBladeMatrices.forEach((m, i) => fanBladeInst.setMatrixAt(i, m));
      fanBladeInst.instanceMatrix.needsUpdate = true;
      kStructGroup.add(fanBladeInst);

      // Screened wire-mesh clerestory strips along both east & west eaves (12 bays × 2 sides).
      const screenTex = trackTex(createWireScreenTexture());
      const screenMat = trackMat(
        new THREE.MeshStandardMaterial({
          map: screenTex,
          roughness: 0.65,
          metalness: 0.35,
          side: THREE.DoubleSide,
        })
      );
      const screenGeo = trackGeo(new THREE.PlaneGeometry(3.76, 0.52));
      const screenMatrices: THREE.Matrix4[] = [];
      const rotPosX = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
      const rotNegX = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2);
      for (const lz of K_TRUSS_LOCAL_Z) {
        screenMatrices.push(new THREE.Matrix4().compose(new THREE.Vector3(6.05, 4.05, lz), rotPosX, new THREE.Vector3(1, 1, 1)));
        screenMatrices.push(new THREE.Matrix4().compose(new THREE.Vector3(5.84, 4.05, lz), rotNegX, new THREE.Vector3(1, 1, 1)));
        screenMatrices.push(new THREE.Matrix4().compose(new THREE.Vector3(-6.05, 4.05, lz), rotNegX, new THREE.Vector3(1, 1, 1)));
        screenMatrices.push(new THREE.Matrix4().compose(new THREE.Vector3(-5.84, 4.05, lz), rotPosX, new THREE.Vector3(1, 1, 1)));
        kClerestoryScreens += 2;
      }
      const screenInst = new THREE.InstancedMesh(screenGeo, screenMat, screenMatrices.length);
      screenInst.name = 'vj_08a_k_clerestory_screens';
      screenMatrices.forEach((m, i) => screenInst.setMatrixAt(i, m));
      screenInst.instanceMatrix.needsUpdate = true;
      kStructGroup.add(screenInst);

      // Rolled-up steel shutter housings flush to east wall lintel above all 3 east doorways.
      const shutterTex = trackTex(createShutterSlatTexture());
      const shutterMat = trackMat(
        new THREE.MeshStandardMaterial({ map: shutterTex, roughness: 0.5, metalness: 0.55 })
      );
      const shutterMatrices = K_EAST_DOOR_LOCAL_Z.map((lz) =>
        new THREE.Matrix4().compose(
          new THREE.Vector3(6.09, 3.24, lz),
          new THREE.Quaternion(),
          new THREE.Vector3(0.24, 0.24, 3.6)
        )
      );
      kShutterHousings = shutterMatrices.length;
      const shutterInst = new THREE.InstancedMesh(unitBox, shutterMat, shutterMatrices.length);
      shutterInst.name = 'vj_08a_k_shutters';
      shutterMatrices.forEach((m, i) => shutterInst.setMatrixAt(i, m));
      shutterInst.instanceMatrix.needsUpdate = true;
      kStructGroup.add(shutterInst);

      // Horizontal security grille overlays on all 9 east window bays matching V04-S014.jpg
      const grilleTex = trackTex(createHorizontalGrilleTexture());
      const grilleMat = trackMat(
        new THREE.MeshStandardMaterial({
          map: grilleTex,
          transparent: true,
          alphaTest: 0.15,
          roughness: 0.58,
          metalness: 0.5,
          side: THREE.DoubleSide,
        })
      );
      const grilleGeo = trackGeo(new THREE.PlaneGeometry(2.42, 1.53));
      const grilleMatrices = K_EAST_WINDOW_LOCAL_Z.map((lz) =>
        new THREE.Matrix4().compose(new THREE.Vector3(6.21, 2.015, lz), rotPosX, new THREE.Vector3(1, 1, 1))
      );
      kWindowGrilles = grilleMatrices.length;
      const grilleInst = new THREE.InstancedMesh(grilleGeo, grilleMat, grilleMatrices.length);
      grilleInst.name = 'vj_08a_k_window_grilles';
      grilleMatrices.forEach((m, i) => grilleInst.setMatrixAt(i, m));
      grilleInst.instanceMatrix.needsUpdate = true;
      kStructGroup.add(grilleInst);

      // Reversible teal/mint variant overlay (V04-S014 / V01-S007, OFF by default, zero vendor signs).
      const tealMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0d6e84, roughness: 0.78, metalness: 0.04 }));
      const mintMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2fa170, roughness: 0.8, metalness: 0.02 }));
      const tealMatrices: THREE.Matrix4[] = [];
      const mintMatrices: THREE.Matrix4[] = [];
      for (const lz of K_EAST_WINDOW_LOCAL_Z) {
        tealMatrices.push(
          new THREE.Matrix4().compose(new THREE.Vector3(6.055, 3.31, lz), new THREE.Quaternion(), new THREE.Vector3(0.03, 0.9, 3.62))
        );
        mintMatrices.push(
          new THREE.Matrix4().compose(new THREE.Vector3(6.055, 0.82, lz), new THREE.Quaternion(), new THREE.Vector3(0.03, 0.76, 3.62))
        );
        for (const dz of [-1.52, 1.52]) {
          mintMatrices.push(
            new THREE.Matrix4().compose(new THREE.Vector3(6.055, 2.02, lz + dz), new THREE.Quaternion(), new THREE.Vector3(0.03, 1.66, 0.58))
          );
        }
      }
      tealMatrices.push(
        new THREE.Matrix4().compose(new THREE.Vector3(-6.055, 3.31, 0), new THREE.Quaternion(), new THREE.Vector3(0.03, 0.9, 47.6))
      );
      mintMatrices.push(
        new THREE.Matrix4().compose(new THREE.Vector3(-6.055, 1.65, 0), new THREE.Quaternion(), new THREE.Vector3(0.03, 2.42, 47.6))
      );

      const tealInst = new THREE.InstancedMesh(unitBox, tealMat, tealMatrices.length);
      tealMatrices.forEach((m, i) => tealInst.setMatrixAt(i, m));
      tealInst.instanceMatrix.needsUpdate = true;
      kVariantGroup.add(tealInst);

      const mintInst = new THREE.InstancedMesh(unitBox, mintMat, mintMatrices.length);
      mintMatrices.forEach((m, i) => mintInst.setMatrixAt(i, m));
      mintInst.instanceMatrix.needsUpdate = true;
      kVariantGroup.add(mintInst);

      const cafTex = trackTex(createCafeteriaSignTexture());
      const cafMat = trackMat(new THREE.MeshStandardMaterial({ map: cafTex, roughness: 0.48, metalness: 0.05 }));
      const cafSign = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.44, 2.4)), cafMat);
      cafSign.position.set(6.14, 3.28, 6.0);
      cafSign.name = 'vj_08a_k_cafeteria_sign';
      kVariantGroup.add(cafSign);

      kRoot.add(kStructGroup);
      kRoot.add(kVariantGroup);
      kStructTris = countMeshTris(kStructGroup);
      kVariantTris = countMeshTris(kVariantGroup);
    }

    // --- 3. BASKETBALL COURT (T, pivot [14, 0, -132.5]; Q2 untouched) ---
    const tRoot = campus.rootById.get('T');
    if (tRoot) {
      tStructGroup = new THREE.Group();
      tStructGroup.name = 'vj_stage08a_t_struct';
      tStructGroup.visible = false;

      tVariantGroup = new THREE.Group();
      tVariantGroup.name = 'vj_stage08a_t_paint_variant';
      tVariantGroup.visible = false;

      tRoot.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh) || !(obj.material instanceof THREE.MeshStandardMaterial)) return;
        const mn = obj.material.name || '';
        if (mn.includes('Gold')) {
          const pilotMat = trackMat(obj.material.clone());
          pilotMat.color.setHex(0xdda117);
          pilotMat.roughness = 0.42;
          pilotMat.metalness = 0.25;
          pilotMat.name = `vj_08a_t_${mn}`;
          materialSwaps.push({ mesh: obj, original: obj.material, pilot: pilotMat });
        }
      });

      const copingMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0xa29d94, roughness: 0.86, metalness: 0.02 })
      );
      const stepMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0x76736d, roughness: 0.88, metalness: 0.02 })
      );
      const copingMatrices: THREE.Matrix4[] = [
        new THREE.Matrix4().compose(new THREE.Vector3(-8.91, 0.23, 0), new THREE.Quaternion(), new THREE.Vector3(0.18, 0.04, 30.96)),
        new THREE.Matrix4().compose(new THREE.Vector3(8.91, 0.23, 0), new THREE.Quaternion(), new THREE.Vector3(0.18, 0.04, 30.96)),
        new THREE.Matrix4().compose(new THREE.Vector3(0, 0.23, -15.41), new THREE.Quaternion(), new THREE.Vector3(17.96, 0.04, 0.18)),
        new THREE.Matrix4().compose(new THREE.Vector3(0, 0.23, 15.41), new THREE.Quaternion(), new THREE.Vector3(17.96, 0.04, 0.18)),
      ];
      const copingInst = new THREE.InstancedMesh(unitBox, copingMat, copingMatrices.length);
      copingInst.name = 'vj_08a_t_coping';
      copingMatrices.forEach((m, i) => copingInst.setMatrixAt(i, m));
      copingInst.instanceMatrix.needsUpdate = true;
      tStructGroup.add(copingInst);

      const stepMatrices: THREE.Matrix4[] = [
        new THREE.Matrix4().compose(new THREE.Vector3(-8.82, 0.135, 0), new THREE.Quaternion(), new THREE.Vector3(0.36, 0.14, 30.8)),
        new THREE.Matrix4().compose(new THREE.Vector3(-8.5, 0.228, 0), new THREE.Quaternion(), new THREE.Vector3(0.38, 0.036, 30.4)),
      ];
      const stepInst = new THREE.InstancedMesh(unitBox, stepMat, stepMatrices.length);
      stepInst.name = 'vj_08a_t_steps';
      stepMatrices.forEach((m, i) => stepInst.setMatrixAt(i, m));
      stepInst.instanceMatrix.needsUpdate = true;
      tStructGroup.add(stepInst);
      tEdgeTrimPieces = copingMatrices.length + stepMatrices.length;

      // Reversible video-reference court paint overlay (tagged walkable ONLY when visible!).
      const courtTex = trackTex(createCourtVariantTexture());
      const courtMat = trackMat(
        new THREE.MeshStandardMaterial({
          map: courtTex,
          roughness: 0.78,
          metalness: 0.02,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        })
      );
      const courtGeo = trackGeo(new THREE.PlaneGeometry(15.28, 28.28));
      const courtMesh = new THREE.Mesh(courtGeo, courtMat);
      courtMesh.rotation.x = -Math.PI / 2;
      courtMesh.position.set(0, 0.345, 0);
      courtMesh.name = 'vj_08a_t_court_variant';
      tVariantGroup.add(courtMesh);
      walkableSurfaces.push(courtMesh);

      tRoot.add(tStructGroup);
      tRoot.add(tVariantGroup);
      tStructTris = countMeshTris(tStructGroup);
      tVariantTris = countMeshTris(tVariantGroup);
    }
  }

  function applyVisibility() {
    if (r7Group) r7Group.visible = enabled;
    if (kStructGroup) kStructGroup.visible = enabled;
    if (kVariantGroup) kVariantGroup.visible = enabled && variants.kTealMint;
    if (tStructGroup) tStructGroup.visible = enabled;
    if (tVariantGroup) tVariantGroup.visible = enabled && variants.courtPaintVariant;
    for (const s of materialSwaps) {
      s.mesh.material = enabled ? s.pilot : s.original;
    }
  }

  function computeActiveTriangles(): number {
    if (!enabled) return 0;
    return (
      r7Tris +
      kStructTris +
      tStructTris +
      (variants.kTealMint ? kVariantTris : 0) +
      (variants.courtPaintVariant ? tVariantTris : 0)
    );
  }

  return {
    isEnabled: () => enabled,
    setEnabled: (flag: boolean) => {
      if (flag && !built) buildOnce();
      if (!flag) {
        variants = { kTealMint: false, courtPaintVariant: false };
      }
      enabled = flag;
      applyVisibility();
    },
    getVariants: () => ({ ...variants }),
    setVariants: (patch: Partial<BktVariantState>) => {
      if (!enabled) {
        variants = { kTealMint: false, courtPaintVariant: false };
        return { ...variants };
      }
      variants = {
        kTealMint: patch.kTealMint ?? variants.kTealMint,
        courtPaintVariant: patch.courtPaintVariant ?? variants.courtPaintVariant,
      };
      applyVisibility();
      return { ...variants };
    },
    getWalkableSurfaces: () => {
      if (!enabled) return [];
      // Exclude hidden variant overlays cleanly — caller also checks visibility ancestors.
      return walkableSurfaces.filter((obj) => {
        let p: THREE.Object3D | null = obj;
        while (p) {
          if (!p.visible) return false;
          p = p.parent;
        }
        return true;
      });
    },
    getStats: () => {
      const base = r7Tris + kStructTris + tStructTris;
      const alloc = base + kVariantTris + tVariantTris;
      return {
        enabled,
        built,
        kTrussBayCount: K_TRUSS_LOCAL_Z.length,
        kTrussDetailBars,
        kClerestoryScreens,
        kWindowGrilles,
        kShutterHousings,
        kCeilingFans,
        r7WorkshopSign,
        r7WorkshopSide: 'north-lane',
        r7RecessRailings,
        tEdgeTrimPieces,
        allocatedTriangles: alloc,
        activeTriangles: computeActiveTriangles(),
        variantsOffTriangles: base,
        variantsOnTriangles: alloc,
        addedTriangles: alloc,
        materialSwaps: materialSwaps.length,
        externalBytesTransferred: 0,
        variants: { ...variants },
      };
    },
    dispose: () => {
      enabled = false;
      variants = { kTealMint: false, courtPaintVariant: false };
      for (const s of materialSwaps) {
        s.mesh.material = s.original;
      }
      for (const g of [r7Group, kStructGroup, kVariantGroup, tStructGroup, tVariantGroup]) {
        g?.parent?.remove(g);
      }
      walkableSurfaces.length = 0;
      createdGeometries.forEach((g) => g.dispose());
      createdMaterials.forEach((m) => m.dispose());
      createdTextures.forEach((t) => t.dispose());
    },
  };
}
