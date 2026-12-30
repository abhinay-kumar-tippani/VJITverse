import * as THREE from 'three';
import { shedWall } from './entrances';
import type { CampusState } from './campus';
import { facadeBoxes } from './pilot-plaza';
import { R05_TRUNK_FOOTPRINTS } from './trunks';

// Local presentation offsets, not survey points. The side gate follows
// the cross-road axis, with neither a routing target nor a passage.
type Prop = [host: string, label: string, x: number, z: number, width: number, depth: number];
export function siteProps(campus: CampusState): Prop[] {
  const axis = campus.register.roads['lawn-north'].lineWorldXZm[0][1];
  // Only the outer wall runs need to reach the new site edges. The opening,
  // booth, sign and pier retain their original dimensions.
  const extra = Math.max(0, (campus.appliedOverrides.planScaleXZ ?? 1) - 1);
  const extensions: Prop[] = extra ? [-60, 11.28].map(end => [
    'G0', 'Entrance wall extension', end * (1 + extra / 2), -0.145, Math.abs(end) * extra, 0.39,
  ]) : [];
  return [
    ['TREES', 'East boundary wall', 42.45, -131, 0.36, 36],
    ['TREES', 'Closed side gate', 43.38, axis, 0.52, 13.6],
    ['TREES', 'Shed boundary wall', shedWall.face + shedWall.thickness / 2,
      (shedWall.start + shedWall.end) / 2, shedWall.thickness, shedWall.start - shedWall.end],
    ['R8', 'Services directory', 21.4, 4.58, 0.34, 2.36],
    ['G', 'Green bin', 9.95, -11, 0.61, 0.62],
    ['K', 'Blue bin', 7.15, 8, 0.61, 0.62],
    ['R6', 'Health Center surround', -10.12, 8.95, 0.32, 2.18],
    ['R4', 'Entrance handrail', 26.56, 17.62, 0.12, 1.42],
    ...[-7.5, 7.6].flatMap((x) => [-11, 11].map((z) => ['G', 'Lawn bench', x, z, 2.22, 0.76] as Prop)),
    ...extensions,
  ];
}
type Box = (color: number, x: number, y: number, z: number, w: number, h: number, d: number) => void;
type Board = (
  root: THREE.Object3D,
  name: string,
  lines: readonly string[],
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  yaw?: number,
  bg?: string
) => THREE.Mesh;
const ivory = 0xeee9dd,
  navy = 0x19374c,
  trim = 0x56636b;
export function addSiteFinishes(
  campus: CampusState,
  group: (host: THREE.Object3D, name: string) => THREE.Group,
  parts: (g: THREE.Object3D) => {
    box: Box;
    finish: (name: string) => THREE.InstancedMesh;
    put: (c: number, m: THREE.Matrix4) => void;
  },
  board: Board,
  cleanup: (() => void)[]
) {
  const roots = campus.rootById;
  const host = (id: string) => roots.get(id)!;
  const props = siteProps(campus);
  function batch(
    id: string,
    name: string,
    build: (
      b: Box,
      g: THREE.Group,
      rot: (c: number, x: number, y: number, z: number, w: number, h: number, d: number, a: number) => void
    ) => void
  ) {
    const g = group(host(id), name);
    const { box, finish, put } = parts(g);
    build(box, g, (c, x, y, z, w, h, d, a) =>
      put(
        c,
        new THREE.Matrix4()
          .makeRotationY(a)
          .scale(new THREE.Vector3(w, h, d))
          .setPosition(x, y, z)
      )
    );
    finish(name + ' details');
  }
  // Replace only the targeted primitive and restore it on scene disposal.
  function hide(m: THREE.Mesh) {
    const prev = m.visible;
    m.visible = false;
    cleanup.push(() => {
      m.visible = prev;
    });
  }
  function tint(m: THREE.Mesh, color: number) {
    if (!(m.material instanceof THREE.MeshStandardMaterial)) return;
    const old = m.material,
      next = old.clone();
    next.color.setHex(color);
    m.material = next;
    cleanup.push(() => {
      m.material = old;
      next.dispose();
    });
  }
  const canteen = host('K');
  canteen.updateWorldMatrix(true, true);
  const inv = canteen.matrixWorld.clone().invert();
  canteen.traverse((m) => {
    if (!(m instanceof THREE.Mesh)) return;
    const panel = m.name === 'K____Removable_sheet_roof_4' && m.material.name === 'Rust';
    const letters = m.name === 'K____VJIT___CANTEEN__type' && m.material.name === 'Ivory';
    if (panel || letters) {
      const bounds = new THREE.Box3()
        .setFromBufferAttribute(m.geometry.attributes.position)
        .applyMatrix4(inv.clone().multiply(m.matrixWorld));
      if (
        bounds.min.x > 7 &&
        bounds.max.x < 7.25 &&
        bounds.min.z > -6.1 &&
        bounds.max.z < 2.1 &&
        bounds.min.y > 3.33 &&
        bounds.max.y < 4.25
      )
        hide(m);
    }
    if (m.name === 'K____Removable_sheet_roof_1') tint(m, 0x627e74);
    if (m.name === 'K____Removable_sheet_roof_2') tint(m, 0x82988a);
  });
  const walls = props.filter(([, name]) => name === 'Entrance wall extension');
  if (walls.length) batch('G0', 'Front boundary', (b) => {
    for (const [, , x, z, w, d] of walls) {
      b(0xe7e0d1, x, 0.99, z, w, 1.92, d);
      b(0x94897a, x, 0.22, z, w, 0.36, d + 0.06);
      b(0xcebfaa, x, 2.04, z, w, 0.18, d + 0.14);
    }
  });
  batch('G0', 'Booth trim', (b) => {
    for (const x of [-9.27, -6.87]) b(0xd7d2ca, x, 1.71, 1.43, 0.14, 1.41, 0.28);
    b(ivory, -8.07, 2.45, 1.44, 2.66, 0.14, 0.38);
    b(navy, -8.07, 2.36, 1.46, 2.49, 0.053, 0.24);
    b(0x7b8486, -8.07, 1.02, 1.638, 2.77, 0.08, 0.09);
    for (const x of [-8.46, -7.67]) b(0x424e54, x, 1.71, 1.406, 0.044, 1.27, 0.05);
    b(0xb6bdc1, -8.11, 6.58, 1.24, 5.18, 0.075, 0.36);
  });
  batch('R8', 'Entrance directory', (b, g) => {
    for (const dz of [-1, 1]) {
      b(navy, 21.4, 1.24, 4.58 + dz * 1.06, 0.1, 2.39, 0.1);
      b(0x707c84, 21.4, 0.16, 4.58 + dz * 1.06, 0.34, 0.24, 0.21);
    }
    b(navy, 21.4, 1.65, 4.58, 0.14, 1.53, 2.34);
    board(
      g,
      'A services',
      ['A BLOCK', 'Library', 'Examination Section'],
      21.48,
      1.65,
      4.58,
      2.29,
      1.47,
      Math.PI / 2
    );
    b(0xb8b7ae, 18.57, 1.42, -4.5, 0.19, 2.55, 2.8);
    for (let i = 0; i < 22; i++) b(0x828d90, 18.681, 0.29 + i * 0.111, -4.5, 0.05, 0.023, 2.78);
    b(0x545c63, 18.75, 2.8, -4.5, 0.46, 0.23, 3.06);
  });
  batch('R7', 'Workshop grille returns', (b) => {
    for (const side of [-1, 1])
      for (let j = 0; j < 9; j++) b(trim, 2.25 + side * (3.16 + j * 0.18), 1.84, -5.89, 0.032, 1.53, 0.035);
    for (const side of [-1, 1])
      for (const y of [1.09, 1.87, 2.59]) b(trim, 2.25 + side * 3.88, y, -5.91, 1.6, 0.04, 0.06);
  });
  batch('R5', 'Filmed departments', (b, g) => {
    // Preserve the existing Civil lettering and D Block identity.
    b(navy, -1.38, 7.19, -22.04, 4.88, 0.85, 0.22);
    board(g, 'MBA directory', ['MBA  ·  filmed directory'], -1.38, 7.19, -22.16, 4.73, 0.73, Math.PI);
    for (const x of [-4.12, 1.36]) b(0x647282, x, 6.5, -22.03, 0.11, 6.1, 0.25);
  });
  batch('R6', 'Readers and Sports', (b, g, rot) => {
    for (const side of [-1, 1]) {
      const x = 4.86 * side;
      b(0x1b3337, x, 1.91, 12.01, 5.95, 2.31, 0.07);
      b(0xe6ded0, x, 0.71, 12.13, 6.14, 0.59, 0.23);
      b(0x98704b, x, 1.061, 12.25, 6.2, 0.118, 0.52);
      for (let i = -2; i <= 2; i++) {
        const xx = x + i * 1.12;
        b(0x46656b, xx, 2.1, 12.062, 1.05, 1.85, 0.045);
        b(0x26393e, xx + 0.544, 2.05, 12.15, 0.062, 2.05, 0.14);
        if (i === side * 2 || i === -side) {
          b(i === -side ? 0xc24936 : 0xf7edda, xx, 2.17, 12.15, 0.75, 1.12, 0.018);
          for (let j = 0; j < 5; j++)
            b(i === -side ? ivory : navy, xx, 2.48 - j * 0.148, 12.165, 0.53 - (j % 2) * 0.16, 0.037, 0.015);
        } else
          for (let j = 0; j < 6; j++)
            b([ivory, 0xb4734e, 0x416171][j % 3], xx, 1.2 + j * 0.08, 12.15, 0.85, 0.065, 0.13);
      }
      b(0x315881, side * 5.06, 4.12, -11.99, 5.91, 0.7, 0.17);
      for (let j = 0; j < 9; j++) b(0x30424b, side * (2.48 + j * 0.77), 2.62, -11.63, 0.045, 2.26, 0.08);
    }
    b(0xf1e9d9, 0, 3.67, -12.47, 6.42, 0.19, 1.89);
    b(0x42566b, 0, 3.55, -13.37, 6.48, 0.085, 0.12);
    b(0x215395, 0, 4.25, -12.08, 4.13, 0.74, 0.113);
    // The west return is the visitor's left when facing Readers.
    const z = 8.95;
    b(0x232e35, -10.022, 1.41, z, 0.046, 2.72, 1.93);
    b(0x865943, -10.056, 1.34, z - 0.54, 0.052, 2.58, 0.69);
    for (const side of [-1, 1]) {
      b(ivory, -10.13, 1.42, z + side * 0.97, 0.27, 2.83, 0.15);
      b(0x447689, -10.046, 1.83, z + side * 1.65, 0.07, 0.9, 0.61);
      for (let j = 0; j < 5; j++) b(ivory, -10.09, 2.07 - j * 0.114, z + side * 1.65, 0.025, 0.038, 0.44);
    }
    b(ivory, -10.15, 2.84, z, 0.31, 0.18, 2.22);
    board(g, 'Health doorway', ['Health Center'], -10.17, 3.21, z, 2.41, 0.51, -Math.PI / 2, '#00644c');
    // Half rings of red pavers stop at the edge of the side lane.
    for (let n = 0; n < 6; n++) {
      const radius = 0.15 + n * 0.16,
        count = 5 + n * 4;
      for (let k = 0; k < count; k++) {
        const angle = ((k + 0.5) / count - 0.5) * Math.PI;
        rot(
          k % 2 ? 0xb36350 : 0x9c5044,
          -10.12 - radius * Math.cos(angle),
          0.063,
          z + radius * Math.sin(angle),
          0.151,
          0.012,
          ((Math.PI * radius) / count) * 0.93,
          angle
        );
      }
    }
  });
  batch('R4', 'Grille reveals', (b, g) => {
    for (const x of [23.45, 26.85]) {
      b(0x6d7778, x, 1.74, 17.46, 0.24, 2.9, 0.38);
      b(ivory, x, 1.71, 17.73, 0.18, 2.98, 0.24);
    }
    for (const z of [17.02, 17.56, 18.22]) b(trim, 26.56, 0.68, z, 0.06, 1.04, 0.062);
    for (let i = 0; i < 11; i++) b(trim, 26.56, 1.52 - i * 0.034, 17 + i * 0.122, 0.08, 0.083, 0.144);
    board(g, 'Auditorium wayfinding', ['Inside  →'], 30.28, 3.63, 18.51, 1.59, 0.49, 0, '#163457');
  });
  for (const [id, x] of [
    ['N', 22],
    ['S', 21.5],
  ] as const) {
    batch(id, 'Window reveals', (b) => {
      for (const rect of facadeBoxes(host(id), /Blue_fins_and_side_windows_2$/)) {
        const c = rect.getCenter(new THREE.Vector3()),
          size = rect.getSize(new THREE.Vector3());
        if (size.y < 0.9) continue;
        const long = size.x > size.z;
        b(
          0x596878,
          c.x,
          rect.min.y - 0.065,
          c.z,
          long ? size.x + 0.1 : 0.48,
          0.11,
          long ? 0.48 : size.z + 0.1
        );
        b(
          ivory,
          c.x,
          rect.max.y + 0.052,
          c.z,
          long ? size.x + 0.21 : 0.59,
          0.095,
          long ? 0.59 : size.z + 0.21
        );
      }
      if (id === 'S')
        for (const z of [-6.54, 6.54]) {
          b(ivory, x + 0.26, 6.92, z, 0.44, 0.57, 0.88);
          for (let i = 0; i < 6; i++) b(0x68757c, x + 0.49, 6.72 + 0.073 * i, z, 0.034, 0.026, 0.67);
        }
    });
  }
  batch('P', 'Shaded portico', (b) => {
    b(0x67665b, -0.3, 6.816, 0, 5.22, 0.056, 12.58);
    for (let i = -5; i <= 5; i++) b(0xd4c4a5, -0.3, 6.75, i, 5.23, 0.13, 0.095);
    for (const side of [-1, 1])
      for (let j = 0; j < 5; j++) {
        b(0xb3ab96, 0.84 - j * 0.38, 0.55 + 0.135 * j, side * 5.45, 0.4, 0.16, 1.43);
        b(ivory, 0.99 - j * 0.38, 0.638 + 0.135 * j, side * 5.45, 0.09, 0.033, 1.43);
      }
  });
  const hedge = host('G').getObjectByName('G____Structure_9');
  if (hedge instanceof THREE.Mesh) {
    const old = hedge.geometry;
    const copy = old.clone();
    const toHost = host('G').matrixWorld.clone().invert().multiply(hedge.matrixWorld);
    const back = toHost.clone().invert();
    copy.applyMatrix4(toHost);
    const p = copy.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, 0.79 + (p.getY(i) - 0.79) * 0.45);
    copy.applyMatrix4(back);
    hedge.geometry = copy;
    cleanup.push(() => {
      hedge.geometry = old;
      copy.dispose();
    });
  }
  batch('G', 'Lawn seating', (b) => {
    for (const x of [-7.5, 7.6])
      for (const z of [-11, 11]) {
        for (const s of [-1, 1]) {
          b(navy, x + s * 0.88, 0.54, z, 0.082, 0.99, 0.086);
          b(navy, x + s * 0.88, 0.89, z, 0.09, 0.085, 0.69);
          b(navy, x + s * 0.88, 0.18, z, 0.09, 0.15, 0.71);
        }
        for (let i = 0; i < 3; i++) b(0x8a583c, x, 0.76 + i * 0.18, z + Math.sign(z) * 0.3, 2.19, 0.115, 0.1);
      }
    for (const side of [-1, 1])
      for (let j = 0; j < 3; j++) b(0xb3a593, -13.1 + j * 0.8, 0.153, 1 + side * 0.44, 0.768, 0.021, 0.85);
  });
  for (const [id, name, x, z] of props.filter((p) => p[1].includes('bin'))) {
    batch(id, name, (b) => {
      const col = id === 'G' ? 0x327653 : 0x2e6597;
      b(col, x, 0.56, z, 0.52, 0.8, 0.5);
      b(col, x, 0.99, z, 0.61, 0.11, 0.62);
      b(navy, x, 1.03, z, 0.43, 0.053, 0.26);
      for (const side of [-1, 1]) b(navy, x + side * 0.246, 0.16, z + 0.19, 0.11, 0.22, 0.2);
    });
  }
  batch('TREES', 'Boundary and plaza', (b) => {
    const [, , x, z, , depth] = props[0];
    b(0xb7b5a9, x, 1.04, z, 0.21, 2.04, depth);
    b(0x717870, x - 0.035, 0.31, z, 0.28, 0.57, depth);
    b(0xe1ded1, x, 2.1, z, 0.34, 0.14, depth);
    for (let j = -5; j <= 5; j++) b(0xd3cfc2, x - 0.04, 1.05, z + j * 3.5, 0.32, 2.1, 0.34);
    const [, , wx, wz, width, length] = props[2];
    b(0xb7b5a9, wx, 1.04, wz, width, 2.04, length);
    b(0xe1ded1, wx, 2.1, wz, width, 0.14, length);
    const [, , gx, gz] = props[1];
    for (const s of [-1, 1]) {
      b(0xd3d4cb, gx, 1.21, gz + s * 4.98, 0.32, 2.39, 3.64);
      b(0x526571, gx - 0.05, 0.34, gz + s * 4.98, 0.4, 0.62, 3.64);
      b(ivory, gx, 1.44, gz + s * 3.09, 0.52, 2.86, 0.49);
      b(0x75838a, gx, 1.19, gz + s * 1.46, 0.16, 2.27, 2.88);
      for (const y of [0.21, 1.71, 2.28]) b(trim, gx - 0.12, y, gz + s * 1.46, 0.09, 0.092, 2.94);
      for (let j = 0; j < 16; j++)
        b(0x53626a, gx - 0.1, 1.18, gz + s * (0.055 + j * 0.18), 0.045, 2.23, 0.026);
    }
    for (const x of [9.13, 19.02, 28.94])
      for (const side of [-1, 1]) {
        for (let i = -4; i <= 4; i++) {
          b(i % 2 ? 0xad5c4a : 0xbf735c, x + side * 1.37, 0.199, -335.25 + i * 0.29, 0.33, 0.016, 0.278);
          b(i % 2 ? 0xbf735c : 0xad5c4a, x + i * 0.29, 0.199, -335.25 + side * 1.37, 0.278, 0.016, 0.33);
        }
      }
  });
  batch('Q1', 'Volleyball edging', (b) => {
    for (const side of [-1, 1]) b(0xb3aa8c, side * 13.34, 0.24, 0, 0.22, 0.09, 23.89);
  });
  // Low painted bases and terracotta palm collars follow registered centres.
  // Decorative rings never participate in collision or ground sampling.
  const trees = host('TREES');
  const hardware = group(trees, 'Lawn and court collars');
  const rings: [THREE.Matrix4, THREE.Color][] = [];
  for (const [x, z, r] of R05_TRUNK_FOOTPRINTS.TREES) {
    const lawn = x >= -17 && x < 24 && z >= -235 && z <= -194;
    const court = x >= -2.1 && x < 26 && z > -277 && z <= -244;
    if (!lawn && !court) continue;
    rings.push([
      new THREE.Matrix4().makeScale(r + 0.018, 1.12, r + 0.018).setPosition(x, 0.66, z),
      new THREE.Color(0xe6e2cf),
    ]);
    if (lawn)
      rings.push([
        new THREE.Matrix4().makeScale(r + 0.12, 0.19, r + 0.12).setPosition(x, 0.205, z),
        new THREE.Color(0xab5131),
      ]);
  }
  const cyl = new THREE.CylinderGeometry(1, 1, 1, 12);
  const paint = new THREE.MeshStandardMaterial({ roughness: 0.93 });
  const bases = new THREE.InstancedMesh(cyl, paint, rings.length);
  rings.forEach(([matrix, color], i) => {
    bases.setMatrixAt(i, matrix);
    bases.setColorAt(i, color);
  });
  hardware.add(bases);
  cleanup.push(() => {
    cyl.dispose();
    paint.dispose();
  });
  // Radial contact patches on ground receivers only. Skip the gate trees
  // with their own pilot decals and avoid raised street furniture.
  const stamp = document.createElement('canvas');
  stamp.width = stamp.height = 96;
  const brush = stamp.getContext('2d');
  if (brush?.createRadialGradient) {
    const grad = brush.createRadialGradient(48, 48, 0, 48, 48, 48);
    grad.addColorStop(0, 'rgba(30,34,36,.48)');
    grad.addColorStop(0.4, 'rgba(41,43,39,.23)');
    grad.addColorStop(1, 'rgba(50,48,43,0)');
    brush.fillStyle = grad;
    brush.fillRect(0, 0, 96, 96);
    const texture = new THREE.CanvasTexture(stamp);
    texture.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const quad = new THREE.PlaneGeometry(1, 1);
    quad.rotateX(-Math.PI / 2);
    const ray = new THREE.Raycaster();
    const receivers = [host('BASE'), host('PATH')];
    const patches: THREE.Matrix4[] = [];
    function shade(x: number, z: number, w: number, d: number) {
      ray.set(new THREE.Vector3(x, 9, z), new THREE.Vector3(0, -1, 0));
      const y = ray.intersectObjects(receivers, true)[0]?.point.y;
      if (y === undefined || y > 0.35) return;
      patches.push(new THREE.Matrix4().makeScale(w, 1, d).setPosition(x, y + 0.008, z));
    }
    for (const [x, z, r] of R05_TRUNK_FOOTPRINTS.TREES.slice(8, 60)) shade(x, z, 12 * r, 13 * r);
    for (const z of [-32, -46, -66, -73, -88, -100]) shade(18.36, z, 3.1, 10);
    for (const z of [-114, -127, -139, -150]) shade(-4.5, z, 3.25, 12);
    for (const x of [8, 14, 20, 24]) shade(x, -293.6, 6, 3.8);
    for (const x of [8, 13, 18, 23, 28]) shade(x, -317.5, 6.2, 3.12);
    const decals = new THREE.InstancedMesh(quad, mat, patches.length);
    decals.name = 'Fixed contact shade';
    patches.forEach((m, i) => decals.setMatrixAt(i, m));
    hardware.add(decals);
    cleanup.push(() => {
      quad.dispose();
      mat.dispose();
      texture.dispose();
    });
  }
  for (const id of ['Q1', 'Q2', 'F', 'PATH']) {
    host(id).traverse((m) => {
      if (!(m instanceof THREE.Mesh)) return;
      if (/^Q2____Structure_[34]$/.test(m.name)) tint(m, 0xcd946d);
      if (m.name === 'PATH____Avenue_kerbs_and_crossings_2') tint(m, 0x282d30);
      const soil = /^(Q1____Structure_1|Q2____Structure_[12]|F____Structure_1)$/.test(m.name);
      const lane = m.name === 'PATH____East_avenue_2';
      const paved = /PATH____(East_avenue_1|Paved_walks_and_thresholds_1|North_plaza_paving_2)/.test(m.name);
      if (!soil && !lane && !paved) return;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 512;
      const ctx = canvas.getContext('2d');
      if (!ctx?.createRadialGradient) return;
      ctx.fillStyle = paved
        ? '#d4cbb9'
        : lane
          ? '#797978'
          : id === 'F'
            ? '#c59f77'
            : id === 'Q1'
              ? '#bd7959'
              : '#c18360';
      ctx.fillRect(0, 0, 512, 512);
      let seed = 289;
      const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
      if (soil) {
        for (let n = 0; n < 180; n++) {
          const x = random() * 512,
            y = random() * 512,
            r = 20 + random() * 60;
          const fade = ctx.createRadialGradient(x, y, 0, x, y, r);
          fade.addColorStop(0, n % 2 ? '#66433217' : '#ffe9b618');
          fade.addColorStop(1, '#a6896400');
          ctx.fillStyle = fade;
          ctx.fillRect(x - r, y - r, r * 2, r * 2);
        }
        if (id === 'F') {
          ctx.strokeStyle = '#5f45251a';
          ctx.lineWidth = 3;
          for (const r of [170, 179, 189, 198]) {
            ctx.beginPath();
            ctx.arc(300, 12, r, 0, Math.PI);
            ctx.stroke();
          }
        }
      }
      if (paved) {
        ctx.fillStyle = '#9a958b';
        for (let i = 0; i < 512; i += 64) {
          ctx.fillRect(i, 0, 1.7, 512);
          ctx.fillRect(0, i, 512, 1.7);
        }
      }
      for (let j = 0; j < 14500; j++) {
        ctx.fillStyle = j % 2 ? '#ffefd727' : '#3a2b1e24';
        ctx.fillRect(random() * 512, random() * 512, random() * 2.5, 1.7);
      }
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = 4;
      const geo = m.geometry,
        mat = m.material;
      const next = geo.clone(),
        p = next.attributes.position;
      const toRoot = host(id).matrixWorld.clone().invert().multiply(m.matrixWorld);
      const v = new THREE.Vector3(),
        uv = [];
      const scale = soil ? (id === 'F' ? 36 : 16) : 6;
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(toRoot);
        uv.push(v.x / scale, v.z / scale);
      }
      next.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      m.geometry = next;
      m.material = mat.clone();
      m.material.color.setHex(0xffffff);
      m.material.map = tex;
      const clone = m.material;
      cleanup.push(() => {
        m.geometry = geo;
        m.material = mat;
        clone.dispose();
        next.dispose();
        tex.dispose();
      });
    });
  }
}
