import * as THREE from 'three';
import { CampusState } from './campus';

/**
 * Reversible Stage 08b Pilot Module (`08-WINGS` | `VJIT-R05-FIELD-02`).
 * - Scoped strictly to South Block (`S`), North Block (`N`), Central Block (`C`), and Portico (`P`).
 * - Leaves `G` (Lawn), `Q1` (Volleyball), `Q2` (Kabaddi), `L1`/`L2` (Upper bridges), `G0`, `R8`, `R7`, `K`, `T`,
 *   and all protected assets untouched.
 * - Zero external downloads; all signage, crests, and window grilles are procedural CanvasTextures.
 * - Excludes temporary posters, event standees, and unverified indoor links/rooms.
 * - Discrepancy note (`P22` vs filmed): `S` defaults to the filmed pair (Artificial Intelligence left,
 *   Information Technology right; V04-S017, V03-S007). `southP22Sign` reversibly switches `S`'s left sign
 *   to Computer Science and Engineering (AI & ML) matching P22_front_unknown.jpg. Neither sign schedule is
 *   claimed to be currently verified.
 */
export interface WingsVariantState {
  southP22Sign: boolean;
}

export interface WingsPilotStats {
  enabled: boolean;
  built: boolean;
  centreAxisRatio: number;
  porticoColumns: number;
  bayPitchM: null;
  sSignMode: 'filmed' | 'p22';
  wingPortholes: number;
  windowGrilles: number;
  planters: number;
  porticoCollars: number;
  porticoCrests: number;
  adminDoorCue: boolean;
  allocatedTriangles: number;
  activeTriangles: number;
  variantsOffTriangles: number;
  variantsOnTriangles: number;
  materialSwaps: number;
  externalBytesTransferred: number;
  variants: WingsVariantState;
}

export interface WingsPilotController {
  isEnabled: () => boolean;
  setEnabled: (enabled: boolean) => void;
  getVariants: () => WingsVariantState;
  setVariants: (patch: Partial<WingsVariantState>) => WingsVariantState;
  getWalkableSurfaces: () => THREE.Object3D[];
  getStats: () => WingsPilotStats;
  dispose: () => void;
}

// Shared immutable R05 baseline local geometry anchors exported to collision.ts so visuals,
// colliders, and parent transforms move together (never subtract root.position.x).
// S pivot [-32.5, 0, -174.5] -> east wall local X = +21.5 (world -11.00), entrance Z = -174.50 (local 0.0)
// N pivot [-33.0, 0, -256.5] -> east wall local X = +22.0 (world -11.00), entrance Z = -255.70 (local +0.80)
export const S_EAST_WALL_LOCAL_X = 21.5;
export const N_EAST_WALL_LOCAL_X = 22.0;
export const S_ENTRANCE_LOCAL_Z = 0.0;
export const N_ENTRANCE_LOCAL_Z = 0.8;
export const WING_PLANTER_DEPTH_M = 0.62;
export const WING_PLANTER_INNER_DZ = 2.25;
export const WING_PLANTER_OUTER_DZ = 7.25;
export const WING_DOOR_DEPTH_M = 0.64; // Gold panel starts at Y=1.805, ahead of the steel frame.
export const WING_DOOR_HALF_Z = 1.95;
export const WING_CHEEK_FIN_DEPTH_M = 0.64; // gold cheek fins at dz = +-1.75 (thickness 0.32 m)
export const WING_CHEEK_FIN_INNER_DZ = 1.59;
export const WING_CHEEK_FIN_OUTER_DZ = 1.91;
export const WING_FIN_DEPTH_M = 1.38; // Includes the projecting lip of each blue fin.
export const WING_FIN_INNER_DZ = 7.25;
export const WING_FIN_OUTER_DZ = 11.22;
export const WING_FIN_PORTHOLE_YS: readonly number[] = [2.0, 5.45, 8.95];

// Central portico P (pivot [-19.0, 0, -213.5]) exact R05 column shaft centers & low flanking cream planters
export const P_INNER_COL_LOCAL_X = 2.47; // world X = -16.530 (exact R05 column shaft center)
export const P_INNER_COLS_LOCAL_Z: readonly number[] = [-2.29, 2.29]; // world Z = -215.79, -211.21
export const P_ALL_COLS_LOCAL_Z: readonly number[] = [-5.98, -2.29, 2.29, 5.98];
export const P_INNER_COL_HALF = 0.36;
export const P_PLANTER_LOCAL_X_RANGE: readonly [number, number] = [0.8, 2.8]; // world [-18.2, -16.2]
export const P_PLANTER_LOCAL_Z_RANGES: readonly (readonly [number, number])[] = [
  [-8.3, -6.9], // north flanking planter (world [-221.8, -220.4])
  [6.9, 8.3], // south flanking planter (world [-206.6, -205.2])
];

// Central block C (pivot [-39.5, 0, -214.5]) recessed Administrative Block entrance vestibule & projections
export const C_EAST_WALL_LOCAL_X = 17.5; // baseline C collider east edge (world X = -22.00)
export const C_ENTRANCE_LOCAL_Z = 1.0; // world Z = -213.50 (aligned with P pivot)
export const C_ADMIN_DOOR_LOCAL_X_MAX = 18.6; // vj_08b_c_admin_door front face (world X = -20.90)
export const C_ADMIN_DOOR_HALF_Z = 2.25; // covers door + frame surround (world Z [-215.75, -211.25])
export const C_GLASS_BAY_LOCAL_X_MAX = 18.465; // Projecting mullions at world X = -21.035.
export const C_CORNER_TOWER_LOCAL_X_MAX = 18.88; // Covers the outer lip of the blue corner towers at X = -20.62.
export const C_ADMIN_COL_LOCAL_X = 19.2; // world X = -20.30
export const C_ADMIN_COLS_LOCAL_Z: readonly number[] = [-1.15, 3.15]; // world Z = -215.65, -211.35
export const C_ADMIN_COL_HALF = 0.22;

function createDeptSignTexture(lines: string[], fontPx = 54): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 152;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#1854a8';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = '#e7effa';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, c.width - 8, c.height - 8);
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `bold ${fontPx}px "Segoe UI", Arial, sans-serif`;
  if (lines.length === 1) {
    ctx.fillText(lines[0], c.width / 2, c.height / 2 + 2);
  } else {
    ctx.fillText(lines[0], c.width / 2, c.height * 0.36);
    ctx.font = `bold ${Math.round(fontPx * 0.9)}px "Segoe UI", Arial, sans-serif`;
    ctx.fillText(lines[1], c.width / 2, c.height * 0.72);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createCentralBannerTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f4f6f9';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = '#1c3554';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, c.width - 8, c.height - 8);
  // Subtle geometric flame emblem on left (matches P09 / V01-S036)
  ctx.fillStyle = '#b91c2e';
  ctx.beginPath();
  ctx.moveTo(96, 152);
  ctx.bezierCurveTo(56, 128, 52, 72, 92, 34);
  ctx.bezierCurveTo(106, 62, 134, 88, 126, 124);
  ctx.bezierCurveTo(122, 138, 110, 148, 96, 152);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#1c3554';
  ctx.beginPath();
  ctx.moveTo(96, 140);
  ctx.bezierCurveTo(78, 120, 82, 86, 100, 62);
  ctx.bezierCurveTo(114, 92, 114, 122, 96, 140);
  ctx.closePath();
  ctx.fill();
  // Text stack
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#b91c2e';
  ctx.font = 'bold 74px "Segoe UI", Arial, sans-serif';
  ctx.fillText('VIDYA JYOTHI', 564, 66);
  ctx.fillStyle = '#1c3554';
  ctx.font = 'bold 40px "Segoe UI", Arial, sans-serif';
  ctx.fillText('INSTITUTE OF TECHNOLOGY', 564, 124);
  ctx.fillStyle = '#334155';
  ctx.font = 'bold 21px "Segoe UI", Arial, sans-serif';
  ctx.fillText('AN AUTONOMOUS INSTITUTION', 564, 160);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createCrestTexture(kind: 'flame' | 'shield'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 160;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f8f8f5';
  ctx.fillRect(0, 0, c.width, c.height);
  if (kind === 'flame') {
    ctx.strokeStyle = '#9f1d2c';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(80, 80, 66, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#b91c2e';
    ctx.beginPath();
    ctx.moveTo(80, 130);
    ctx.bezierCurveTo(44, 108, 42, 62, 78, 28);
    ctx.bezierCurveTo(96, 54, 120, 74, 114, 108);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.strokeStyle = '#1c3554';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(80, 80, 66, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#c88d2c';
    ctx.beginPath();
    ctx.moveTo(80, 32);
    ctx.lineTo(118, 56);
    ctx.lineTo(108, 112);
    ctx.lineTo(80, 132);
    ctx.lineTo(52, 112);
    ctx.lineTo(42, 56);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#1c3554';
    ctx.fillRect(66, 62, 28, 38);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createWindowGrilleTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 192;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.strokeStyle = 'rgba(236, 240, 244, 0.90)';
  ctx.lineWidth = 5;
  for (let i = 1; i < 4; i++) {
    const p = (c.width / 4) * i;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, c.height);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(c.width, p);
    ctx.stroke();
  }
  ctx.lineWidth = 7;
  ctx.strokeRect(3, 3, c.width - 6, c.height - 6);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createAdminDoorTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 384;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#e8ecee';
  ctx.fillRect(0, 0, c.width, c.height);
  // Dark interior vestibule backdrop inside doorway
  ctx.fillStyle = '#252f37';
  ctx.fillRect(148, 108, 216, 276);
  // Glazed sidelights & transom panels matching V03-S009
  ctx.fillStyle = '#536f82';
  ctx.fillRect(28, 108, 96, 250);
  ctx.fillRect(388, 108, 96, 250);
  ctx.fillStyle = '#6f8ea2';
  ctx.fillRect(28, 24, 102, 62);
  ctx.fillRect(154, 24, 204, 62);
  ctx.fillRect(382, 24, 102, 62);
  // White aluminium mullions
  ctx.strokeStyle = '#f2f5f7';
  ctx.lineWidth = 10;
  ctx.strokeRect(16, 16, c.width - 32, c.height - 20);
  ctx.strokeRect(148, 108, 216, 276);
  ctx.beginPath();
  ctx.moveTo(256, 108);
  ctx.lineTo(256, 384);
  ctx.stroke();
  // Subtle warm interior light hint at back of lobby
  ctx.fillStyle = 'rgba(220, 198, 164, 0.35)';
  ctx.fillRect(204, 198, 104, 86);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function addBoxAtBounds(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material | THREE.Material[],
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

function makeEastFacingSignMats(
  frameMat: THREE.Material,
  faceMat: THREE.Material
): THREE.Material[] {
  // BoxGeometry material order: [+x, -x, +y, -y, +z, -z].
  // Viewing from the lawn/courts looking -X (west), +X is the front face and reads +Z (left) -> -Z (right).
  return [faceMat, frameMat, frameMat, frameMat, frameMat, frameMat];
}

export function createWingsPilot(
  scene: THREE.Scene,
  campus: CampusState
): WingsPilotController {
  void scene;
  let enabled = false;
  let built = false;
  let variants: WingsVariantState = { southP22Sign: false };

  let sGroup: THREE.Group | null = null;
  let sSignFilmedLeft: THREE.Mesh | null = null;
  let sSignP22Left: THREE.Mesh | null = null;
  let nGroup: THREE.Group | null = null;
  let cGroup: THREE.Group | null = null;
  let pGroup: THREE.Group | null = null;

  const materialSwaps: { mesh: THREE.Mesh; original: THREE.Material; pilot: THREE.Material }[] = [];
  const createdMaterials: THREE.Material[] = [];
  const createdGeometries: THREE.BufferGeometry[] = [];
  const createdTextures: THREE.Texture[] = [];
  const walkableSurfaces: THREE.Object3D[] = [];

  let wingPortholes = 0;
  let windowGrilles = 0;
  let planters = 0;
  let porticoCollars = 0;
  let porticoCrests = 0;
  let adminDoorCue = false;

  let baseTris = 0;
  let p22SignTris = 0;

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

  function applyMaterialTuning(root: THREE.Object3D, prefix: string, cache: Map<string, THREE.Material>) {
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || !(obj.material instanceof THREE.MeshStandardMaterial)) return;
      const mn = obj.material.name || '';
      if (
        !mn.includes('Ivory') &&
        !mn.includes('Pearl') &&
        !mn.includes('Foam') &&
        !mn.includes('Midnight') &&
        !mn.includes('Indigo') &&
        !mn.includes('Curry') &&
        !mn.includes('Gold') &&
        !mn.includes('Glass') &&
        !mn.includes('Reflection') &&
        !mn.includes('Glacier')
      ) {
        return;
      }
      let pilotMat = cache.get(obj.material.uuid);
      if (!pilotMat) {
        const cloned = obj.material.clone();
        if (mn.includes('Ivory') || mn.includes('Pearl') || mn.includes('Foam')) {
          cloned.roughness = 0.88;
          cloned.metalness = 0.0;
          cloned.polygonOffset = true;
          cloned.polygonOffsetFactor = 1;
          cloned.polygonOffsetUnits = 1;
        } else if (mn.includes('Midnight') || mn.includes('Indigo')) {
          cloned.color.lerp(new THREE.Color(0x162d4b), 0.35);
          cloned.roughness = 0.56;
          cloned.metalness = 0.08;
        } else if (mn.includes('Curry') || mn.includes('Gold')) {
          cloned.color.lerp(new THREE.Color(0xc88d2c), 0.25);
          cloned.roughness = 0.58;
          cloned.metalness = 0.06;
        } else if (mn.includes('Glass') || mn.includes('Reflection') || mn.includes('Glacier')) {
          cloned.roughness = 0.14;
          cloned.metalness = 0.28;
        }
        cloned.name = `${prefix}_${mn}`;
        pilotMat = trackMat(cloned);
        cache.set(obj.material.uuid, pilotMat);
      }
      materialSwaps.push({ mesh: obj, original: obj.material, pilot: pilotMat });
    });
  }

  function buildOnce() {
    if (built) return;
    built = true;

    const unitBox = trackGeo(new THREE.BoxGeometry(1, 1, 1));
    const unitCyl = trackGeo(new THREE.CylinderGeometry(0.5, 0.5, 1, 12));
    const portholeRingGeo = trackGeo(new THREE.TorusGeometry(0.22, 0.032, 6, 16));
    const portholeDiscGeo = trackGeo(new THREE.CircleGeometry(0.2, 16));

    const matCache = new Map<string, THREE.Material>();

    // Shared architectural materials (reused across S, N, C, P)
    const signFrameMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x163d73, roughness: 0.52, metalness: 0.18 })
    );
    const navyCurbMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x1a3352, roughness: 0.72, metalness: 0.08 })
    );
    const ochreTrimMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xc88d2c, roughness: 0.62, metalness: 0.06 })
    );
    const creamPlinthMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xe7e1cd, roughness: 0.88, metalness: 0.02 })
    );
    const hedgeMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x2f6132, roughness: 0.9, metalness: 0.0 })
    );
    const skyGlassMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x8eb8d0,
        emissive: 0x4d738d,
        emissiveIntensity: 0.25,
        roughness: 0.18,
        metalness: 0.35,
      })
    );
    const steelRailMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xb7c0c8, roughness: 0.38, metalness: 0.62 })
    );
    const rampTerraMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xb55e4a, roughness: 0.84, metalness: 0.02 })
    );
    const grilleTex = trackTex(createWindowGrilleTexture());
    const grilleMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: grilleTex,
        transparent: true,
        alphaTest: 0.2,
        roughness: 0.55,
        metalness: 0.12,
        depthWrite: false,
      })
    );

    // Helper: shared front bay module anchored strictly in each wing's immutable R05 local coordinates
    function buildWingFacade(
      root: THREE.Object3D,
      id: 'S' | 'N',
      localWallX: number,
      entranceLocalZ: number,
      leftFilmedLines: string[],
      leftP22Lines: string[] | null,
      rightLines: string[]
    ): { group: THREE.Group; filmedLeft: THREE.Mesh; p22Left: THREE.Mesh | null } {
      root.updateMatrixWorld(true);
      const g = new THREE.Group();
      g.name = `vj_stage08b_${id.toLowerCase()}`;
      g.visible = false;

      // 1. Department signage flanking the gold entrance (Y = 3.48..4.18, clear of G [1.3..3.25] & G+1 [5.0..6.8]).
      // Facing -X (west) from lawn/courts: +Z is viewer's LEFT, -Z is viewer's RIGHT.
      const leftFilmedTex = trackTex(createDeptSignTexture(leftFilmedLines, leftFilmedLines.length === 1 ? 52 : 46));
      const leftFilmedMat = trackMat(
        new THREE.MeshStandardMaterial({ map: leftFilmedTex, roughness: 0.44, metalness: 0.06 })
      );
      const filmedLeft = addBoxAtBounds(
        g,
        unitBox,
        makeEastFacingSignMats(signFrameMat, leftFilmedMat),
        localWallX + 0.03,
        localWallX + 0.1,
        3.48,
        4.18,
        entranceLocalZ + WING_PLANTER_INNER_DZ,
        entranceLocalZ + WING_PLANTER_OUTER_DZ,
        `vj_08b_${id.toLowerCase()}_sign_left_filmed`
      );

      let p22Left: THREE.Mesh | null = null;
      if (leftP22Lines) {
        const p22Tex = trackTex(createDeptSignTexture(leftP22Lines, 38));
        const p22Mat = trackMat(
          new THREE.MeshStandardMaterial({ map: p22Tex, roughness: 0.44, metalness: 0.06 })
        );
        p22Left = addBoxAtBounds(
          g,
          unitBox,
          makeEastFacingSignMats(signFrameMat, p22Mat),
          localWallX + 0.03,
          localWallX + 0.1,
          3.48,
          4.18,
          entranceLocalZ + WING_PLANTER_INNER_DZ,
          entranceLocalZ + WING_PLANTER_OUTER_DZ,
          `vj_08b_${id.toLowerCase()}_sign_left_p22`
        );
        p22Left.visible = false;
      }

      const rightTex = trackTex(createDeptSignTexture(rightLines, rightLines.length === 1 ? 52 : 46));
      const rightMat = trackMat(
        new THREE.MeshStandardMaterial({ map: rightTex, roughness: 0.44, metalness: 0.06 })
      );
      addBoxAtBounds(
        g,
        unitBox,
        makeEastFacingSignMats(signFrameMat, rightMat),
        localWallX + 0.03,
        localWallX + 0.1,
        3.48,
        4.18,
        entranceLocalZ - WING_PLANTER_OUTER_DZ,
        entranceLocalZ - WING_PLANTER_INNER_DZ,
        `vj_08b_${id.toLowerCase()}_sign_right`
      );

      // 2. Circular porthole cutouts along both projecting ochre entrance fins (dz = ±1.75; V03-S007, V04-S017, V04-S022).
      const portholeRingMatrices: THREE.Matrix4[] = [];
      const portholeDiscMatrices: THREE.Matrix4[] = [];
      const finX = localWallX + 0.34; // centered on projecting gold fin [wall, wall + 0.64]
      const qFace = new THREE.Quaternion();
      for (const side of [-1, 1]) {
        const finCenterZ = entranceLocalZ + side * 1.75;
        // Outward face on each cheek (facing +Z on south cheek, -Z on north cheek) + subtle inner echo
        for (const faceDir of [-1, 1]) {
          const pz = finCenterZ + faceDir * 0.16;
          if (faceDir < 0) qFace.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
          else qFace.identity();
          for (const py of WING_FIN_PORTHOLE_YS) {
            portholeRingMatrices.push(
              new THREE.Matrix4().compose(new THREE.Vector3(finX, py, pz), qFace.clone(), new THREE.Vector3(1, 1, 1))
            );
            portholeDiscMatrices.push(
              new THREE.Matrix4().compose(new THREE.Vector3(finX, py, pz - faceDir * 0.008), qFace.clone(), new THREE.Vector3(1, 1, 1))
            );
            wingPortholes += 1;
          }
        }
      }
      const ringInst = new THREE.InstancedMesh(portholeRingGeo, ochreTrimMat, portholeRingMatrices.length);
      ringInst.name = `vj_08b_${id.toLowerCase()}_porthole_rings`;
      portholeRingMatrices.forEach((m, i) => ringInst.setMatrixAt(i, m));
      ringInst.instanceMatrix.needsUpdate = true;
      g.add(ringInst);

      const discInst = new THREE.InstancedMesh(portholeDiscGeo, skyGlassMat, portholeDiscMatrices.length);
      discInst.name = `vj_08b_${id.toLowerCase()}_porthole_discs`;
      portholeDiscMatrices.forEach((m, i) => discInst.setMatrixAt(i, m));
      discInst.instanceMatrix.needsUpdate = true;
      g.add(discInst);

      // 3. Instanced window mullion/grille overlays for paired east bays (G, G+1, G+2; dz = ±4.50).
      const grilleMatrices: THREE.Matrix4[] = [];
      const winBands: readonly [number, number][] = [
        [1.32, 2.86],
        [5.04, 6.58],
        [8.78, 10.34],
      ];
      for (const side of [-1, 1]) {
        const wz = entranceLocalZ + side * 4.5;
        for (const [y0, y1] of winBands) {
          grilleMatrices.push(
            new THREE.Matrix4().compose(
              new THREE.Vector3(localWallX + 0.27, (y0 + y1) * 0.5, wz),
              new THREE.Quaternion(),
              new THREE.Vector3(0.02, y1 - y0, 2.18)
            )
          );
          windowGrilles += 1;
        }
      }
      const grilleInst = new THREE.InstancedMesh(unitBox, grilleMat, grilleMatrices.length);
      grilleInst.name = `vj_08b_${id.toLowerCase()}_window_grilles`;
      grilleMatrices.forEach((m, i) => grilleInst.setMatrixAt(i, m));
      grilleInst.instanceMatrix.needsUpdate = true;
      g.add(grilleInst);

      // 4. Low navy-and-ochre planter curb strips hugging the white wall (matching P22 / V04-S022).
      // Protected by matching transform-aware pilot BoxColliders in collision.ts.
      for (const side of [-1, 1]) {
        const z0 = entranceLocalZ + (side > 0 ? WING_PLANTER_INNER_DZ : -WING_PLANTER_OUTER_DZ);
        const z1 = entranceLocalZ + (side > 0 ? WING_PLANTER_OUTER_DZ : -WING_PLANTER_INNER_DZ);
        const tag = side > 0 ? 'south' : 'north';
        addBoxAtBounds(
          g,
          unitBox,
          navyCurbMat,
          localWallX,
          localWallX + WING_PLANTER_DEPTH_M,
          0.0,
          0.4,
          z0,
          z1,
          `vj_08b_${id.toLowerCase()}_planter_base_${tag}`
        );
        addBoxAtBounds(
          g,
          unitBox,
          ochreTrimMat,
          localWallX,
          localWallX + WING_PLANTER_DEPTH_M + 0.03,
          0.4,
          0.46,
          z0 - 0.02,
          z1 + 0.02,
          `vj_08b_${id.toLowerCase()}_planter_coping_${tag}`
        );
        addBoxAtBounds(
          g,
          unitBox,
          hedgeMat,
          localWallX + 0.08,
          localWallX + WING_PLANTER_DEPTH_M - 0.08,
          0.46,
          0.82,
          z0 + 0.14,
          z1 - 0.14,
          `vj_08b_${id.toLowerCase()}_planter_hedge_${tag}`
        );
        planters += 1;
      }

      root.add(g);
      return { group: g, filmedLeft, p22Left };
    }

    // --- 1. SOUTH BLOCK (S, pivot [-32.5, 0, -174.5]) ---
    const sRoot = campus.rootById.get('S');
    if (sRoot) {
      applyMaterialTuning(sRoot, 'vj_08b_s', matCache);
      const builtS = buildWingFacade(
        sRoot,
        'S',
        S_EAST_WALL_LOCAL_X,
        S_ENTRANCE_LOCAL_Z,
        ['ARTIFICIAL INTELLIGENCE'],
        ['COMPUTER SCIENCE AND ENGINEERING', '(AI & ML)'],
        ['INFORMATION TECHNOLOGY']
      );
      sGroup = builtS.group;
      sSignFilmedLeft = builtS.filmedLeft;
      sSignP22Left = builtS.p22Left;
    }

    // --- 2. NORTH BLOCK (N, pivot [-33.0, 0, -256.5], independent R05 footprint) ---
    const nRoot = campus.rootById.get('N');
    if (nRoot) {
      applyMaterialTuning(nRoot, 'vj_08b_n', matCache);
      const builtN = buildWingFacade(
        nRoot,
        'N',
        N_EAST_WALL_LOCAL_X,
        N_ENTRANCE_LOCAL_Z,
        ['COMPUTER SCIENCE AND', 'ENGINEERING'],
        null,
        ['ELECTRICAL AND', 'ELECTRONICS ENGINEERING']
      );
      nGroup = builtN.group;
    }

    // --- 3. CENTRAL BLOCK (C, pivot [-39.5, 0, -214.5]) ---
    const cRoot = campus.rootById.get('C');
    if (cRoot) {
      applyMaterialTuning(cRoot, 'vj_08b_c', matCache);
      cGroup = new THREE.Group();
      cGroup.name = 'vj_stage08b_c';
      cGroup.visible = false;

      // White roof banner board proud of C navy parapet (world X = -20.11, clear of R05 type at -20.22).
      const bannerTex = trackTex(createCentralBannerTexture());
      const bannerMat = trackMat(
        new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.48, metalness: 0.04 })
      );
      addBoxAtBounds(
        cGroup,
        unitBox,
        makeEastFacingSignMats(creamPlinthMat, bannerMat),
        19.35, // world -20.15
        19.44, // world -20.06
        15.62,
        17.16,
        C_ENTRANCE_LOCAL_Z - 5.6, // world -219.1
        C_ENTRANCE_LOCAL_Z + 5.6, // world -207.9
        'vj_08b_c_roof_banner'
      );

      // Distinct Administrative Block recessed doorway cue inside P (V03-S009, V04-S019; non-navigable).
      const adminSignTex = trackTex(createDeptSignTexture(['ADMINISTRATIVE BLOCK'], 44));
      const adminSignMat = trackMat(
        new THREE.MeshStandardMaterial({ map: adminSignTex, roughness: 0.42, metalness: 0.06 })
      );
      addBoxAtBounds(
        cGroup,
        unitBox,
        makeEastFacingSignMats(signFrameMat, adminSignMat),
        18.58, // world -20.92
        18.66, // world -20.84
        3.08,
        3.62,
        C_ENTRANCE_LOCAL_Z - 1.9,
        C_ENTRANCE_LOCAL_Z + 1.9,
        'vj_08b_c_admin_sign'
      );

      const adminDoorTex = trackTex(createAdminDoorTexture());
      const adminDoorMat = trackMat(
        new THREE.MeshStandardMaterial({ map: adminDoorTex, roughness: 0.36, metalness: 0.14 })
      );
      addBoxAtBounds(
        cGroup,
        unitBox,
        makeEastFacingSignMats(creamPlinthMat, adminDoorMat),
        18.52, // world -20.98
        18.6, // world -20.90
        0.525,
        2.98,
        C_ENTRANCE_LOCAL_Z - 2.0,
        C_ENTRANCE_LOCAL_Z + 2.0,
        'vj_08b_c_admin_door'
      );

      // Twin ochre round vestibule columns flanking the administrative doorway (colliders in collision.ts).
      const adminColMats: THREE.Matrix4[] = C_ADMIN_COLS_LOCAL_Z.map((lz) =>
        new THREE.Matrix4().compose(
          new THREE.Vector3(C_ADMIN_COL_LOCAL_X, 2.31, lz),
          new THREE.Quaternion(),
          new THREE.Vector3(0.32, 3.57, 0.32)
        )
      );
      const adminColInst = new THREE.InstancedMesh(unitCyl, ochreTrimMat, adminColMats.length);
      adminColInst.name = 'vj_08b_c_admin_columns';
      adminColMats.forEach((m, i) => adminColInst.setMatrixAt(i, m));
      adminColInst.instanceMatrix.needsUpdate = true;
      cGroup.add(adminColInst);

      // Split ochre stair landing fascia & slim steel rail cue above the admin doorway (V03-S009).
      addBoxAtBounds(
        cGroup,
        unitBox,
        ochreTrimMat,
        18.68, // world -20.82
        19.35, // world -20.15
        3.95,
        4.42,
        C_ENTRANCE_LOCAL_Z - 3.6,
        C_ENTRANCE_LOCAL_Z + 3.6,
        'vj_08b_c_admin_landing'
      );
      addBoxAtBounds(
        cGroup,
        unitBox,
        steelRailMat,
        19.28,
        19.34,
        5.12,
        5.18,
        C_ENTRANCE_LOCAL_Z - 3.55,
        C_ENTRANCE_LOCAL_Z + 3.55,
        'vj_08b_c_admin_rail_top'
      );
      const railPostMats: THREE.Matrix4[] = [];
      for (let dz = -3.5; dz <= 3.51; dz += 0.7) {
        railPostMats.push(
          new THREE.Matrix4().compose(
            new THREE.Vector3(19.31, 4.78, C_ENTRANCE_LOCAL_Z + dz),
            new THREE.Quaternion(),
            new THREE.Vector3(0.032, 0.72, 0.032)
          )
        );
      }
      const adminRailPosts = new THREE.InstancedMesh(unitBox, steelRailMat, railPostMats.length);
      adminRailPosts.name = 'vj_08b_c_admin_rail_posts';
      railPostMats.forEach((m, i) => adminRailPosts.setMatrixAt(i, m));
      adminRailPosts.instanceMatrix.needsUpdate = true;
      cGroup.add(adminRailPosts);

      // Subtle terracotta central entry ramp accent on P podium (flush on Y = 0.525, top Y = 0.560 walkable in Pilot ON).
      const adminRampMesh = addBoxAtBounds(
        cGroup,
        unitBox,
        rampTerraMat,
        18.65, // world -20.85
        20.25, // world -19.25
        0.525,
        0.56,
        C_ENTRANCE_LOCAL_Z - 0.85,
        C_ENTRANCE_LOCAL_Z + 0.85,
        'vj_08b_c_admin_ramp'
      );
      walkableSurfaces.push(adminRampMesh);
      adminDoorCue = true;

      cRoot.add(cGroup);
    }

    // --- 4. CENTRAL PORTICO (P, pivot [-19.0, 0, -213.5], 4 light columns preserved) ---
    const pRoot = campus.rootById.get('P');
    if (pRoot) {
      applyMaterialTuning(pRoot, 'vj_08b_p', matCache);
      pGroup = new THREE.Group();
      pGroup.name = 'vj_stage08b_p';
      pGroup.visible = false;

      // Flanking geometric emblems left (+Z flame) and right (-Z crest) of existing VJIT fascia lettering (P09 / V04-S076).
      const flameTex = trackTex(createCrestTexture('flame'));
      const flameMat = trackMat(
        new THREE.MeshStandardMaterial({ map: flameTex, roughness: 0.45, metalness: 0.05 })
      );
      const shieldTex = trackTex(createCrestTexture('shield'));
      const shieldMat = trackMat(
        new THREE.MeshStandardMaterial({ map: shieldTex, roughness: 0.45, metalness: 0.05 })
      );
      // Portico ochre fascia white circular medallions sit at P local Z = +4.00 (left) & -4.00 (right), X = 3.20 (world -15.80).
      addBoxAtBounds(
        pGroup,
        unitBox,
        makeEastFacingSignMats(creamPlinthMat, flameMat),
        3.18,
        3.24,
        7.66,
        8.4,
        3.62, // viewer's left of VJIT (replaces blank white medallion)
        4.38,
        'vj_08b_p_crest_flame'
      );
      addBoxAtBounds(
        pGroup,
        unitBox,
        makeEastFacingSignMats(creamPlinthMat, shieldMat),
        3.18,
        3.24,
        7.66,
        8.4,
        -4.38, // viewer's right of VJIT (replaces blank white medallion)
        -3.62,
        'vj_08b_p_crest_shield'
      );
      porticoCrests = 2;

      // Decorative dark-navy capital collars & plinth rings seated concentrically on all 4 R05 column shafts (Ø 0.56 m).
      const collarMats: THREE.Matrix4[] = [];
      for (const lz of P_ALL_COLS_LOCAL_Z) {
        // Capital collar under portico fascia beam
        collarMats.push(
          new THREE.Matrix4().compose(
            new THREE.Vector3(P_INNER_COL_LOCAL_X, 6.72, lz),
            new THREE.Quaternion(),
            new THREE.Vector3(0.64, 0.22, 0.64)
          )
        );
        // Base plinth ring seated flush on podium Y = 0.525
        collarMats.push(
          new THREE.Matrix4().compose(
            new THREE.Vector3(P_INNER_COL_LOCAL_X, 0.635, lz),
            new THREE.Quaternion(),
            new THREE.Vector3(0.68, 0.22, 0.68)
          )
        );
        porticoCollars += 1;
      }
      const collarInst = new THREE.InstancedMesh(unitCyl, navyCurbMat, collarMats.length);
      collarInst.name = 'vj_08b_p_column_collars';
      collarMats.forEach((m, i) => collarInst.setMatrixAt(i, m));
      collarInst.instanceMatrix.needsUpdate = true;
      pGroup.add(collarInst);

      // Low cream flanking planter walls beside P steps (P09 / V01-S036; matching colliders in collision.ts).
      for (let i = 0; i < P_PLANTER_LOCAL_Z_RANGES.length; i++) {
        const [z0, z1] = P_PLANTER_LOCAL_Z_RANGES[i];
        const tag = i === 0 ? 'north' : 'south';
        addBoxAtBounds(
          pGroup,
          unitBox,
          creamPlinthMat,
          P_PLANTER_LOCAL_X_RANGE[0],
          P_PLANTER_LOCAL_X_RANGE[1],
          0.0,
          0.86,
          z0,
          z1,
          `vj_08b_p_planter_${tag}`
        );
        addBoxAtBounds(
          pGroup,
          unitBox,
          hedgeMat,
          P_PLANTER_LOCAL_X_RANGE[0] + 0.14,
          P_PLANTER_LOCAL_X_RANGE[1] - 0.14,
          0.86,
          1.18,
          z0 + 0.14,
          z1 - 0.14,
          `vj_08b_p_planter_hedge_${tag}`
        );
        planters += 1;
      }

      pRoot.add(pGroup);
    }

    // Compute exact triangle counts separating optional P22 sign mesh from base Stage 08b detailing
    p22SignTris = sSignP22Left ? countMeshTris(sSignP22Left) : 0;
    const totalAll =
      (sGroup ? countMeshTris(sGroup) : 0) +
      (nGroup ? countMeshTris(nGroup) : 0) +
      (cGroup ? countMeshTris(cGroup) : 0) +
      (pGroup ? countMeshTris(pGroup) : 0);
    // Note: sSignFilmedLeft and sSignP22Left are mutually exclusive; baseTris counts everything except the inactive sign.
    baseTris = totalAll - p22SignTris;
  }

  function applyVisibilityAndSwaps() {
    if (!built) return;
    if (sGroup) sGroup.visible = enabled;
    if (nGroup) nGroup.visible = enabled;
    if (cGroup) cGroup.visible = enabled;
    if (pGroup) pGroup.visible = enabled;
    if (sSignFilmedLeft) sSignFilmedLeft.visible = enabled && !variants.southP22Sign;
    if (sSignP22Left) sSignP22Left.visible = enabled && variants.southP22Sign;

    for (const swap of materialSwaps) {
      swap.mesh.material = enabled ? swap.pilot : swap.original;
    }
  }

  function computeActiveTriangles(): number {
    if (!enabled || !built) return 0;
    return baseTris;
  }

  return {
    isEnabled: () => enabled,
    setEnabled: (next: boolean) => {
      if (next && !built) buildOnce();
      enabled = next;
      if (!enabled) {
        variants = { southP22Sign: false };
      }
      applyVisibilityAndSwaps();
    },
    getVariants: () => ({ ...variants }),
    setVariants: (patch: Partial<WingsVariantState>) => {
      if (!enabled) {
        variants = { southP22Sign: false };
        return { ...variants };
      }
      variants = {
        southP22Sign:
          patch.southP22Sign !== undefined ? Boolean(patch.southP22Sign) : variants.southP22Sign,
      };
      applyVisibilityAndSwaps();
      return { ...variants };
    },
    getWalkableSurfaces: () => (enabled ? [...walkableSurfaces] : []),
    getStats: (): WingsPilotStats => ({
      enabled,
      built,
      centreAxisRatio: 0.5,
      porticoColumns: 4,
      bayPitchM: null,
      sSignMode: variants.southP22Sign ? 'p22' : 'filmed',
      wingPortholes,
      windowGrilles,
      planters,
      porticoCollars,
      porticoCrests,
      adminDoorCue,
      allocatedTriangles: baseTris + p22SignTris,
      activeTriangles: computeActiveTriangles(),
      variantsOffTriangles: baseTris,
      variantsOnTriangles: baseTris,
      materialSwaps: materialSwaps.length,
      externalBytesTransferred: 0,
      variants: { ...variants },
    }),
    dispose: () => {
      for (const swap of materialSwaps) {
        swap.mesh.material = swap.original;
      }
      materialSwaps.length = 0;
      for (const g of [sGroup, nGroup, cGroup, pGroup]) {
        g?.removeFromParent();
      }
      sGroup = null;
      sSignFilmedLeft = null;
      sSignP22Left = null;
      nGroup = null;
      cGroup = null;
      pGroup = null;
      for (const geo of createdGeometries) geo.dispose();
      for (const mat of createdMaterials) mat.dispose();
      for (const tex of createdTextures) tex.dispose();
      createdGeometries.length = 0;
      createdMaterials.length = 0;
      createdTextures.length = 0;
      walkableSurfaces.length = 0;
      built = false;
      enabled = false;
    },
  };
}
