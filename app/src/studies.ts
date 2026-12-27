import { recordedRooms, isRecorded, type ViewId } from './recorded-rooms';
import * as THREE from 'three';

// Standalone, illustrative scenes. Distances are internal drawing units, never
// campus transforms. Forward is -Z. One switch and one disposal scope per view.
export const studies = [
  [
    'passage',
    'A · Examination courtyard',
    'Walk through the covered passage. Turn right inside A Block for the library.',
    -4,
    15,
    0.08,
  ],
  [
    'library',
    'Library · Reference Section',
    'Turn right inside A Block on the ground floor. Explore the reference stacks and reading tables.',
    0.7,
    8,
    -0.06,
  ],
  [
    'workshop',
    'B-401 · Drafting room',
    'Fourth floor · First drafting room. B-402 has a mirrored layout.',
    -3.5,
    10.9,
    0.075,
  ],
  [
    'b402',
    'B-402 · Drafting room',
    'Fourth floor · Second drafting room. The tables mirror those in B-401.',
    -3.5,
    10.9,
    0.075,
  ],
  ['b001', 'B-001 · B Block', 'B Block · B-001. The furniture layout is illustrative.', 0.7, 9.6, -0.07],
  [
    'cLab',
    'C Block · Lab',
    'The room number is unconfirmed. This example shows a computer lab layout.',
    0.7,
    9.6,
    -0.08,
  ],
  [
    'classroom',
    'E · Classroom',
    'Turn around to inspect both window walls. The room number and door position are unknown.',
    0.6,
    9.6,
    -0.07,
  ],
  [
    'auditorium',
    'E · Auditorium entrance',
    'Enter E Block through the main grille and turn right for these ground-floor doors.',
    -5,
    -1.4,
    0.08,
  ],
  ['e410', 'E-410 · Doorway', 'The sign identifies this doorway only.', -4, -1.3, 0.09],
  ['e411', 'E-411 · Doorway', 'The sign identifies this doorway only.', -4, -1.3, 0.09],
  ['seating', 'E · Palm seating', 'An independent view of the stepped seats and palms.', 0.5, 3, 0.02],
  [
    'tree',
    'E · Outdoor tree bed',
    'A separate outdoor view. Its connection to the seating area is unknown.',
    0.5,
    3.2,
    0.02,
  ],
  [
    'admin',
    'Administration · Entrance',
    'Twin flights frame the entrance. The upper levels are outside this study.',
    0.5,
    6,
    0.09,
  ],
  ['palms', 'D · Palm court', 'Inspect the four palms and crossing paths from the gallery.', 0.5, 4.5, -0.52],
  [
    'sports',
    'Sports Complex · Hall',
    'Table tennis, storage and the return stair. The stair is closed for inspection.',
    0.5,
    3.8,
    -0.04,
  ],
  ['canteen', 'Canteen · Dining hall', 'Follow the service aisle under the roof trusses.', 0.6, 23.5, 0.01],
] as const;
export type StudyId = (typeof studies)[number][0];
export const enabledStudies: Record<StudyId, boolean> = {
  passage: true,
  library: true,
  workshop: true,
  b402: true,
  b001: true,
  cLab: true,
  classroom: true,
  auditorium: true,
  e410: true,
  e411: true,
  seating: true,
  tree: true,
  admin: true,
  palms: true,
  sports: true,
  canteen: true,
};

type Shape = 'block' | 'post' | 'crown';
const white = 0xf5f0e6,
  cream = 0xe4d3ae,
  dark = 0x344452,
  brass = 0xe2a540;
const floor = 0xbdbbb3,
  wood = 0x915334,
  blue = 0x20487b,
  glass = 0xcce5e6;
const half = Math.PI / 2;

export function buildStudy(id: ViewId) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xc3e0ed);
  const groups = new Map<Shape, { matrix: THREE.Matrix4; color: THREE.Color }[]>();
  const labels: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = [];
  const batches: THREE.InstancedMesh[] = [];
  const obj = new THREE.Object3D();
  function part(
    shape: Shape,
    color: number,
    x: number,
    y: number,
    d: number,
    w: number,
    h: number,
    l: number,
    yaw = 0,
    roll = 0,
    pitch = 0
  ) {
    obj.position.set(x, y, -d);
    obj.scale.set(w, h, l);
    obj.rotation.set(pitch, yaw, roll, 'YXZ');
    obj.updateMatrix();
    if (!groups.has(shape)) groups.set(shape, []);
    groups.get(shape)!.push({ matrix: obj.matrix.clone(), color: new THREE.Color(color) });
  }
  function block(
    color: number,
    x: number,
    y: number,
    d: number,
    w: number,
    h: number,
    l: number,
    yaw = 0,
    roll = 0,
    pitch = 0
  ) {
    part('block', color, x, y, d, w, h, l, yaw, roll, pitch);
  }
  function post(color: number, x: number, y: number, d: number, r: number, h: number) {
    part('post', color, x, y, d, r, h, r);
  }
  function sign(
    text: string,
    x: number,
    y: number,
    d: number,
    w: number,
    h: number,
    bg = blue,
    ink = 0xfff5d6,
    yaw = 0
  ) {
    if (typeof document === 'undefined') return;
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = Math.round((1024 * h) / w);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#' + bg.toString(16).padStart(6, '0');
    ctx.fillRect(0, 0, 1024, canvas.height);
    ctx.fillStyle = ctx.strokeStyle = '#' + ink.toString(16).padStart(6, '0');
    ctx.lineWidth = 3;
    ctx.strokeRect(7, 7, 1010, canvas.height - 14);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font =
      '700 ' +
      Math.min(canvas.height * 0.55, 1500 / text.length) +
      'px Arial, "Liberation Sans", "Open Sans", sans-serif';
    ctx.fillText(text, 512, canvas.height * 0.53, 958);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map }));
    mesh.position.set(x, y, -d);
    mesh.rotation.y = yaw;
    mesh.name = text;
    scene.add(mesh);
    labels.push(mesh);
  }

  function tiles(w: number, start: number, end: number, color = floor, step = 1) {
    block(color, 0, -0.07, (start + end) / 2, w, 0.14, end - start);
    for (let i = step; i < w; i += step)
      block(0x9e9c94, i - w / 2, 0.002, (start + end) / 2, 0.012, 0.004, end - start);
    for (let i = start + step; i < end; i += step) block(0x9e9c94, 0, 0.002, i, w, 0.004, 0.012);
  }
  function windowGrid(x: number, d: number, w: number, side = 0, y = 1.95) {
    const segment = (color: number, u: number, v: number, a: number, b: number, t: number) =>
      block(color, x + (side ? 0 : u), y + v, d + (side ? u : 0), side ? t : a, b, side ? a : t);
    segment(glass, 0, 0, w, 2.1, 0.055);
    segment(0xc2d7b9, 0, -0.71, w, 0.62, 0.062);
    segment(white, 0, -1.08, w + 0.15, 0.1, 0.31);
    for (let i = 0; i <= 10; i++)
      segment(dark, w * (i / 10 - 0.5), 0, i % 5 === 0 ? 0.057 : 0.019, 2.1, 0.085);
    for (let i = -3; i <= 3; i++) segment(dark, 0, i * 0.35, w, 0.026, 0.086);
  }
  function shell(
    w: number,
    l: number,
    h: number,
    windows: 'left' | 'right' | 'corner' | 'both' | 'none',
    open = false
  ) {
    tiles(w, 0, l);
    block(white, 0, h + 0.09, l / 2, w, 0.18, l);
    block(white, 0, h / 2, l + 0.1, w, h, 0.2);
    if (!open) block(white, 0, h / 2, -0.1, w, h, 0.2);
    for (const side of [-1, 1]) {
      block(white, side * (w / 2 + 0.1), h / 2, l / 2, 0.2, h, l);
      block(0x77797b, side * (w / 2 - 0.02), 0.09, l / 2, 0.04, 0.18, l);
      if (windows === 'both' || (windows !== 'none' && side === (windows === 'right' ? 1 : -1))) {
        for (let i = 1.8; i < l - 1; i += 3.3) windowGrid(side * (w / 2 - 0.09), i, 2.55, side);
      }
    }
    if (windows === 'corner') for (const x of [-2.15, 2.15]) windowGrid(x, 0.09, 3.35);
    for (let i = 2; i < l; i += 4) {
      block(0xddd9cf, 0, h - 0.14, i, w, 0.28, 0.36);
      for (const x of [-w * 0.28, w * 0.28]) {
        block(0xb9bec0, x, h - 0.31, i, 1.48, 0.08, 0.16);
        block(0xfffceb, x, h - 0.36, i, 1.39, 0.03, 0.12);
      }
    }
  }
  function table(x: number, d: number, w: number, depth: number, top: number, y = 0.8) {
    block(top, x, y, d, w, 0.075, depth);
    block(dark, x, y - 0.071, d, w - 0.1, 0.075, depth - 0.12);
    for (const i of [-1, 1])
      for (const k of [-1, 1]) {
        block(dark, x + i * (w / 2 - 0.09), y / 2, d + k * (depth / 2 - 0.09), 0.043, y, 0.043);
      }
  }
  function fan(x: number, d: number, angle: number) {
    post(0x544948, x, 3.47, d, 0.025, 0.65);
    post(0x5a4842, x, 3.15, d, 0.15, 0.14);
    for (let i = 0; i < 3; i++) {
      const a = angle + (i * 2 * Math.PI) / 3;
      block(0x725f54, x + 0.45 * Math.cos(a), 3.15, d + 0.45 * Math.sin(a), 0.76, 0.035, 0.14, a);
    }
  }
  function tree(x: number, d: number, palm: boolean, height: number) {
    post(0x87674d, x, height / 2, d, palm ? 0.143 : 0.31, height);
    if (palm) {
      post(0xf8f6e9, x, 0.5, d, 0.16, 1);
      for (let j = 1.12; j < height; j += 0.27) post(0x705139, x, j, d, 0.15, 0.032);
      for (let i = 0; i < 13; i++) {
        const a = i * 2.4,
          up = (i % 3) * 0.34;
        for (let j = 0; j < 3; j++) {
          const r = 0.38 + j * 0.56;
          part(
            'crown',
            [0x658e46, 0x356840, 0x759f48][i % 3],
            x + r * Math.cos(a),
            height + up + j * 0.16 - j * j * 0.16,
            d + r * Math.sin(a),
            0.69,
            0.1,
            0.27,
            a,
            0.28 - 0.48 * j
          );
        }
      }
    } else {
      for (let i = 0; i < 12; i++) {
        const a = i * 2.4,
          r = 0.65 + (i % 3) * 0.37;
        part(
          'crown',
          [0x386842, 0x648f47, 0x4a773d][i % 3],
          x + r * Math.cos(a),
          height + 0.4 + Math.sin(i) * 0.62,
          d + r * Math.sin(a),
          1.4,
          1.05,
          1.23,
          a
        );
      }
    }
  }
  function doors(d: number, w = 2.4, h = 2.58) {
    block(0x573524, 0, h / 2, d, w + 0.2, h + 0.12, 0.18);
    for (const side of [-1, 1]) {
      const x = (side * w) / 4;
      block(wood, x, h / 2, d - 0.1, w / 2 - 0.02, h, 0.09);
      for (let j = 0; j < 4; j++)
        block(0xa3633e, x, (h * (j + 0.5)) / 4, d - 0.155, w / 2 - 0.19, h / 4 - 0.075, 0.035);
      block(brass, side * 0.118, 1.2, d - 0.21, 0.04, 0.4, 0.065);
    }
  }

  function gallery(w: number, l: number, levels: number, clipped = false) {
    for (let i = 0; i < levels; i++) {
      const y = i * 3.45;
      // Three sides around the open court. Separate horizontal rails leave the gallery light.
      for (const [x, d, a, length] of [
        [0, l, 0, w],
        [-w / 2, l / 2, half, l],
        [w / 2, l / 2, half, l],
      ]) {
        const rail = (col: number, u: number, v: number, t: number, b: number, h: number, s: number) =>
          block(
            col,
            x + u * Math.cos(a) - t * Math.sin(a),
            y + v,
            d + u * Math.sin(a) + t * Math.cos(a),
            b,
            h,
            s,
            a
          );
        rail(cream, 0, 1.72, a === 0 ? 1.6 : x < 0 ? 1.6 : -1.6, length + 3.3, 3.45, 0.2);
        rail(white, 0, 3.34, 0, length + 0.3, 0.24, 3.2);
        for (let k = -length / 2; k <= length / 2; k += 4) rail(white, k, 1.64, 0, 0.24, 3.25, 0.24);
        if (i > 0) {
          rail(white, 0, 0.31, 0, length, 0.65, 0.14);
          for (let j = 0; j < 3; j++) rail(white, 0, 0.72 + j * 0.16, 0, length, 0.043, 0.055);
          for (let k = -length / 2; k < length / 2; k += 2) rail(dark, k, 0.83, 0, 0.035, 0.46, 0.04);
        }
      }
      if (clipped)
        for (const side of [-1, 1]) {
          block(white, side * (w / 2 - 1.35), y + 3.34, l - 1.35, 4, 0.25, 1.9, (side * Math.PI) / 4);
          if (i)
            block(white, side * (w / 2 - 1.35), y + 0.48, l - 1.35, 3.82, 0.94, 0.14, (side * Math.PI) / 4);
        }
    }
  }
  function stairs(x: number, start: number, n: number, width: number, color: number, dir = 1, base = 0) {
    for (let i = 0; i < n; i++) {
      const y = (i + 1) * 0.17;
      block(color, x, base + y / 2, start + dir * i * 0.29, width, y, 0.29);
      block(0xb4b4a6, x, base + y, start + dir * (i * 0.29 - 0.13), width, 0.015, 0.04);
    }
    for (const side of [-1, 1]) {
      const sx = x + side * (width / 2 - 0.07);
      for (let i = 0; i < n; i += 3)
        post(dark, sx, base + 0.63 + i * 0.17, start + dir * i * 0.29, 0.024, 0.93);
      block(
        dark,
        sx,
        base + 1.08 + (n - 1) * 0.085,
        start + dir * (n - 1) * 0.145,
        0.056,
        0.065,
        n * 0.336,
        0,
        0,
        dir * 0.53
      );
    }
  }
  function classroom(workshop: boolean) {
    const w = 9,
      l = 12;
    const mirrored = id === 'b402';
    shell(w, l, 3.8, workshop ? (mirrored ? 'right' : 'left') : 'corner', workshop);
    // FIELD-02 normalized floor plans. Row count and dimensions are illustrative.
    const rows = workshop ? [0.2, 0.37, 0.54, 0.71, 0.88] : [0.12, 0.26, 0.4, 0.54, 0.68];
    for (const side of [-1, 1]) {
      const x = side * w * (workshop ? 0.27 : 0.26);
      const width = w * (workshop ? 0.3 : 0.36);
      for (const center of rows) {
        const d = l * center;
        table(x, d, width, workshop ? 0.09 * l : 0.55, workshop ? 0xe0d2b6 : 0xd2ac7d);
        if (workshop) {
          // Pitched drawing boards, pale drawing sheets and metal parallel rulers.
          for (const seat of [-1, 1]) {
            const u = x + seat * 0.665;
            block(0x9e6a39, u, 0.936, d, 1.22, 0.045, 0.88, 0, 0, 0.16);
            block(0xfff7de, u, 0.964, d, 1.07, 0.008, 0.75, 0, 0, 0.16);
            block(0x657988, u, 0.948, d - 0.17, 1.21, 0.017, 0.042, 0, 0, 0.16);
            block(dark, u, 0.869, d - 0.44, 1.22, 0.048, 0.027);
            post(dark, u, 0.25, d - 0.82, 0.043, 0.47);
            post(wood, u, 0.49, d - 0.82, 0.21, 0.061);
            post(dark, u, 0.03, d - 0.82, 0.19, 0.05);
          }
        } else {
          table(x, d - 0.64, width, 0.35, 0xc79667, 0.455);
          block(0xa76b42, x, 0.777, d - 0.81, width, 0.36, 0.058);
          for (const k of [-1, 1])
            block(dark, x + k * (width / 2 - 0.1), 0.64, d - 0.815, 0.045, 0.64, 0.045);
        }
      }
      for (const d of [3.2, 7.2, 10.8]) fan(x, d, x + d);
    }
    if (workshop) {
      tiles(w, -4, 0);
      for (const s of [-1, 1]) {
        block(cream, s * 2.8, 1.9, 0, 3.4, 3.8, 0.2);
        block(wood, s * 1.1, 1.43, 0, 0.11, 2.86, 0.25);
      }
      block(white, 0, 3.3, 0, 2.2, 1, 0.2);
      block(wood, mirrored ? 1.03 : -1.03, 1.37, -0.49, 0.11, 2.74, 1.06);
      sign(mirrored ? 'B-402' : 'B-401', 0, 3.18, -0.13, 1.48, 0.49);
      block(0x204941, 0, 1.88, l - 0.07, 4.7, 1.55, 0.09);
    } else {
      block(0x523e33, 0, 1.92, l - 0.06, 4.86, 1.57, 0.11);
      block(0x1b5446, 0, 1.92, l - 0.134, 4.75, 1.45, 0.05);
      block(0xb6af99, 0, 1.13, l - 0.21, 4.88, 0.05, 0.2);
      block(0x5c392b, -2.95, 0.6, 10.4, 0.68, 1.2, 0.56);
      block(wood, -2.95, 1.25, 10.4, 0.93, 0.1, 0.73, 0, 0, 0.15);
    }
  }

  function apparatus(x: number, d: number, yellow = false) {
    const paint = yellow ? 0xe3ac29 : 0x266598;
    for (const side of [-1, 1]) {
      block(paint, x + side * 0.66, 0.47, d, 0.085, 0.94, 0.85);
      block(dark, x + side * 0.66, 0.06, d, 0.23, 0.11, 1.02);
      post(0x8999a1, x + side * 0.34, 1.17, d, 0.17, 0.58);
      block(paint, x + side * 0.34, 1.49, d, 0.39, 0.07, 0.43);
    }
    block(paint, x, 0.84, d, 1.78, 0.18, 1);
    block(0x586971, x, 1.14, d, 1.21, 0.32, 0.46);
    block(0xb8c1c4, x, 1.34, d, 0.12, 0.08, 0.71);
  }
  // Each plate belongs to a detached landing. The frame is open to one
  // equipment bay, so paired labels cannot accidentally create two rooms.
  if (isRecorded(id)) {
    const [, number, label, kind] = recordedRooms[id];
    tiles(14, -6, 9);
    block(cream, 0, 4.04, 1.7, 14, 0.18, 15.2);
    block(white, 0, 2, 9, 14, 4, 0.24);
    for (const side of [-1, 1]) {
      block(white, side * 4.08, 2, 0.05, 5.82, 4, 0.2);
      block(cream, side * 6.88, 2, 2, 0.21, 4, 14);
      block(0x514339, side * 1.17, 1.42, 0, 0.15, 2.85, 0.38);
      block(wood, side * 1.075, 1.38, 0.55, 0.1, 2.76, 1.14);
      block(glass, side * 1.01, 1.72, 0.51, 0.035, 1.08, 0.39);
      windowGrid(side * 3.96, -0.1, 3.42, 0, 1.72);
    }
    block(white, 0, 3.4, 0.05, 2.37, 1.24, 0.24);
    block(wood, 0, 2.79, 0, 2.48, 0.14, 0.32);
    sign(number, 0, 3.51, -0.12, 2.18, 0.45);
    if (id === 'b201') {
      sign('B-201 A', -0.61, 3.04, -0.145, 1.17, 0.32, 0x773831);
      sign('B-201 B', 0.61, 3.04, -0.145, 1.17, 0.32, 0x773831);
    } else sign(label, 0, 3.04, -0.12, Math.max(2.6, Math.min(5.5, label.length * 0.145)), 0.36, 0x773831);
    if (kind === 'machine') apparatus(0.08, 3, id === 'b101');
    if (kind === 'books') {
      for (let i = 0; i < 5; i++) {
        block(wood, 0, 0.2 + i * 0.48, 6, 3.65, 0.068, 0.68);
        for (let j = 0; j < 21; j++)
          block([blue, brass, 0x912931][j % 3], -1.65 + j * 0.16, 0.425 + i * 0.48, 6, 0.135, 0.38, 0.47);
      }
      table(-0.34, 2.8, 2.8, 1.14, wood);
    } else if (kind === 'staff') {
      for (const side of [-1, 1]) {
        table(0.91 * side, 3.65, 1.76, 0.92, cream);
        block(0x648b99, 0.96 * side, 1.29, 4.31, 1.8, 1.25, 0.06);
        block(dark, 1.85 * side, 1.05, 4.31, 0.07, 2.1, 0.07);
      }
    } else if (kind !== 'machine') {
      for (const d of [2.2, 4.5, 6.8]) {
        const isLab = kind === 'physics' || kind === 'equipment';
        const x = id === 'e410' ? -0.38 : id === 'e411' ? 0.38 : 0;
        table(x, d, 3.14, 0.91, kind === 'bench' ? wood : cream);
        if (isLab) {
          for (const u of [-0.6, 0.45]) {
            block(dark, x + u, 0.9, d, 0.38, 0.1, 0.32);
            post(0x646a70, x + u, 1.29, d, 0.025, 0.73);
            block(id === 'e411' ? 0x296573 : blue, x + u, 1.48, d, 0.31, 0.12, 0.14);
          }
        } else table(0, d - 0.7, 2.82, 0.36, wood, 0.46);
      }
    }
  } else
    switch (id) {
      case 'stairs':
        tiles(11, -4, 0.06);
        stairs(0, 0.2, 10, 2.3, 0xe2d8c5);
        block(0xd5cbbc, 0, 1.61, 4.15, 11, 0.18, 2.38);
        block(0x9c3932, 0, 3.4, 5.35, 11, 6.8, 0.17);
        block(dark, 2.68, 3.05, 5.19, 2.05, 2.7, 0.22);
        for (let j = 0; j < 14; j++) block(0xaeb6bb, 1.8 + j * 0.135, 3.02, 5.06, 0.116, 2.52, 0.08);
        sign('LIFT', 2.68, 4.72, 5.19, 1.53, 0.38);
        for (const side of [-1, 1]) {
          post(cream, side * 1.62, 3, 3.25, 0.24, 6);
          post(0x723632, side * 1.62, 1.35, 3.25, 0.25, 2.7);
          block(dark, side * 3.3, 2.72, 3, 4.2, 0.07, 0.08);
          for (let j = 0; j < 10; j++) post(dark, side * (1.24 + j * 0.45), 2.22, 3, 0.035, 1.04);
        }
        break;
      case 'landing':
        tiles(12, -6, 7);
        block(white, 0, 3.3, 6.4, 13, 6.6, 0.18);
        stairs(-1.8, 0.1, 11, 2.25, cream);
        stairs(0.55, 3, 11, 2.25, cream, -1, 1.87);
        block(cream, -0.62, 1.78, 4, 4.66, 0.18, 1.74);
        block(0x71828b, 0.63, 0.7, 0.68, 0.88, 1.4, 0.76);
        block(glass, 0.63, 1.16, 0.28, 0.68, 0.27, 0.07);
        sign('ENGINEERING WORKSHOP', -0.56, 4.7, 5.8, 4.34, 0.53);
        windowGrid(3.72, 6.21, 2.5);
        break;
      case 'exam':
        tiles(14, -5, 4);
        block(white, 0, 2, 0.2, 14, 4, 0.28);
        for (const x of [-2.5, 0, 2.5]) {
          windowGrid(x, -0.04, 2.08, 0, 1.62);
          block(wood, x, 0.92, -0.25, 2.19, 0.13, 0.61);
          for (let j = 0; j < 9; j++) block(0x65727a, x, 2.58 - j * 0.07, -0.14, 2.15, 0.06, 0.11);
        }
        sign('EXAMINATION SECTION', 0, 3.18, -0.05, 4.33, 0.53, 0x762a2a);
        break;
      case 'instruments':
        shell(9, 10, 3.8, 'left');
        for (const x of [-2, 2])
          for (const d of [2, 5, 8]) {
            table(x, d, 2.3, 1, cream);
            post(dark, x, 0.32, d - 0.94, 0.065, 0.64);
            post(wood, x, 0.64, d - 0.94, 0.29, 0.08);
            block(0x687b8d, x, 1.04, d, 0.74, 0.44, 0.49);
          }
        break;
      case 'firstYear':
        shell(10, 12, 3.8, 'both');
        for (const x of [-2.38, 2.38])
          for (let d = 1.6; d < 9; d += 1.48) {
            table(x, d, 3.42, 0.64, cream);
            table(x, d - 0.68, 3.42, 0.41, blue, 0.44);
          }
        block(0x19534b, 0, 1.77, 11.8, 5.7, 1.58, 0.1);
        break;
      case 'recreation':
        shell(14, 15, 4.4, 'both');
        for (const x of [-3.2, 3.2])
          for (const d of [4.5, 9]) {
            table(x, d, 2.35, 1.42, 0x326a83);
            block(white, x, 0.848, d, 2.35, 0.01, 0.024);
            block(dark, x, 0.96, d, 0.04, 0.24, 1.48);
          }
        for (let i = -6; i <= 6; i++) post(dark, i, 0.53, 12, 0.026, 1.06);
        block(dark, 0, 1.08, 12, 13, 0.06, 0.06);
        break;
      case 'workshop':
      case 'b402':
        classroom(true);
        break;
      case 'b001':
        shell(10, 12, 3.8, 'left');
        sign('B-001', 0, 3.1, 11.82, 1.57, 0.45);
        for (const d of [2, 4.7, 7.4, 10.1]) {
          apparatus(-2.31, d);
          table(2.43, d, 3.18, 0.77, 0xe2d8b9);
          table(2.43, d - 0.75, 3.1, 0.41, 0xb99c78, 0.46);
        }
        break;
      case 'classroom':
        classroom(false);
        table(-2.69, 10.58, 1.03, 0.67, wood, 1.11);
        block(0x805439, -2.69, 0.52, 10.58, 0.82, 1.04, 0.5);
        block(0xae7347, -2.69, 1.19, 10.58, 1.07, 0.1, 0.69, 0, 0, 0.18);
        for (let j = 0; j < 7; j++) block(white, -4.31, 1.1 + 0.3 * j, 9.95, 0.23, 0.033, 2.06);
        break;
      case 'cLab':
        shell(10, 12, 3.8, 'both');
        sign('C BLOCK  ·  LAB', 0, 2.98, 11.88, 2.78, 0.5);
        block(0x33564f, 0, 1.82, 11.9, 4.9, 1.55, 0.09);
        for (const side of [-1, 1]) {
          for (let row = 0; row < 4; row++) {
            const d = 2.4 + row * 2.3 + (side === 1 ? 0.48 : 0);
            const centre = side === 1 ? 2.36 : -2.82;
            table(centre, d, 3.44, 0.92, white);
            for (const end of [-1, 1]) {
              block(blue, centre + end * 1.72, 0.615, d, 0.065, 1.23, 0.96);
              block(white, centre + end * 0.57, 1.07, d, 0.04, 0.47, 0.9);
            }
            block(white, centre, 1.09, d + 0.43, 3.43, 0.49, 0.065);
            for (let j = 0; j < 7; j++)
              block(0xabc1c6, side * 4.8, 2.99 - 0.135 * j, 1.8 + row * 3.3, 0.065, 0.12, 2.56);
            for (const i of [-1, 0, 1]) {
              const x = centre + i * 1.1;
              block(dark, x, 0.86, d + 0.16, 0.37, 0.04, 0.21);
              block(dark, x, 1, d + 0.16, 0.05, 0.28, 0.06);
              block(0x232e37, x, 1.22, d + 0.16, 0.75, 0.44, 0.058);
              block(0x396785, x, 1.22, d + 0.125, 0.69, 0.38, 0.012);
              block(0x242e36, x, 0.854, d - 0.18, 0.52, 0.035, 0.18);
              block(0x75818a, x, 0.874, d - 0.18, 0.47, 0.009, 0.13);
              block(dark, x + 0.38, 0.86, d - 0.18, 0.09, 0.055, 0.13);
              table(x, d - 0.84, 0.48, 0.47, blue, 0.46);
              block(blue, x, 0.77, d - 1.04, 0.48, 0.58, 0.05);
            }
          }
        }
        break;
      case 'passage':
        tiles(24, -5, 21, 0xcbbea5, 1.5);
        gallery(20, 19, 3);
        block(cream, 0, 3.55, 3, 23, 1.05, 6.3);
        for (const s of [-1, 1]) {
          block(white, s * 6.6, 1.53, 3, 9.5, 3.06, 6);
          block(brass, s * 6.6, 3.05, -0.06, 9.55, 0.095, 0.16);
          block(dark, s * 1.82, 1.51, 0, 0.14, 3.02, 0.24);
          for (let d = 1; d < 6; d += 2) block(0xfff3cd, 0, 3, d, 1.15, 0.045, 0.26);
          block(0x729253, s * 6.48, 0.034, 12.45, 4.2, 0.066, 11);
          for (const d of [8.5, 12.4, 16.4]) {
            tree(s * 6.6, d, false, 3.9);
            table(s * 4.4, d, 0.45, 1.48, 0xe0d1ab, 0.49);
          }
        }
        sign('MECHANICAL ENGINEERING', 0, 3.53, -0.17, 5.5, 0.68);
        sign('EXAMINATION SECTION', 0, 2.72, 18.79, 5, 0.62, 0x70292a);
        for (const x of [-2.6, 0, 2.6]) windowGrid(x, 20.42, 2.21, 0, 1.65);
        break;
      case 'library':
        for (const side of [-1, 1]) {
          const x = side * 4.59;
          block(wood, x, 0.82, 0.99, 1.34, 1.65, 0.07);
          for (let j = 0; j < 5; j++)
            for (let k = 0; k < 4; k++)
              block(0xb67f50, x - 0.48 + k * 0.32, 0.19 + 0.32 * j, 0.91, 0.292, 0.28, 0.11);
          block(wood, side * 0.86, 1.21, 9.99, 0.08, 2.42, 0.69);
        }
        sign('2', 1.21, 1.93, 9.56, 0.52, 0.51);
        shell(11, 12, 3.9, 'left');
        for (const side of [-1, 1]) {
          for (const d of [1.6, 4.7, 7.8]) {
            table(side * 2.47, d, 2.54, 1.1, 0xc49b65);
            for (const k of [-1, 1])
              for (const i of [-1, 1]) table(side * 2.47 + i * 0.61, d + k * 0.77, 0.43, 0.43, wood, 0.46);
          }
          for (let j = 0; j < 5; j++) block(wood, side * (3.95 + j * 0.32), 0.76, 2, 0.05, 1.52, 1.9);
          for (let j = 0; j < 5; j++) block(wood, side * 4.59, j * 0.37, 2, 1.33, 0.065, 1.9);
          for (const d of [10.1, 11.48]) {
            block(dark, side * 2.6, 1.19, d + 0.24, 3.4, 2.38, 0.1);
            for (const k of [-1, 1]) block(dark, side * 2.6 + k * 1.71, 1.2, d, 0.08, 2.4, 0.6);
            for (let j = 0; j < 6; j++) {
              block(dark, side * 2.6, 0.11 + j * 0.43, d, 3.46, 0.056, 0.6);
              for (let i = 0; i < 32; i++) {
                const h = 0.29 + 0.075 * Math.sin(4 * i + j);
                block(
                  [0xa04236, 0x507383, 0xd6b774, 0x406455, 0xe2dbcd][(i + j * 3) % 5],
                  side * 2.6 - 1.61 + i * 0.104,
                  0.137 + j * 0.43 + h / 2,
                  d - 0.06,
                  0.093,
                  h,
                  0.35
                );
              }
            }
          }
          sign(side < 0 ? 'PERIODICALS' : 'REFERENCE', side * 2.6, 2.54, 9.65, 2.17, 0.38, 0x6f2d24);
        }
        sign('REFERENCE SECTION', 0, 3.17, 9.8, 3.75, 0.5, 0x70292a);
        break;
      case 'auditorium': {
        const width = 3.35;
        tiles(12, -6, 1);
        block(0xaa4235, 0, 2.5, 0.16, 14, 5, 0.3);
        doors(0, width);
        for (const k of [-1, 1]) block(0xa63b2e, k * 3.15, 1.4, -0.28, 2.72, 2.8, 0.62);
        block(0x9b372d, 0, 3.65, -0.28, 9, 1.96, 0.62);
        sign('AUDITORIUM', 0, 2.95, -0.61, 2.05, 0.31, 0x722526, 0xffdb7e);
        break;
      }
      case 'tree':
      case 'seating': {
        const palm = id === 'seating';
        tiles(24, -2, 13, palm ? 0xebe7de : 0xbcb4aa);
        block(palm ? white : 0xbab3a2, 0, 2.51, 12, 20, 5, 0.2);
        // Frame each independent court without inferring a connecting corridor.
        for (const s of [-1, 1]) {
          block(white, s * 10.8, 3.4, 5.5, 0.2, 6.8, 14);
          for (const d of [0, 4, 8, 12]) block(white, s * 9.8, 3.55, d, 0.38, 7.1, 0.38);
          for (const y of [1.8, 5.2]) {
            for (const d of [2, 6, 10]) {
              block(dark, s * 10.67, y, d, 0.08, 1.6, 2.2);
              for (const i of [-1, 1]) block(0x598297, s * 10.62, y, d + i * 0.52, 0.04, 1.45, 0.98);
            }
          }
          for (const y of [3.4, 6.8]) {
            block(white, s * 9.8, y, 5.5, 2.2, 0.23, 14);
            block(dark, s * 8.8, y + 0.91, 5.5, 0.05, 0.055, 14);
            for (let d = -1; d < 13; d += 0.7) block(dark, s * 8.8, y + 0.49, d, 0.045, 0.84, 0.045);
          }
        }
        for (const side of [-1, 1]) {
          for (const d of [1, 5, 9]) {
            post(cream, side * 8.59, 1.69, d, 0.24, 3.38);
            post(0x953f34, side * 8.59, 0.55, d, 0.249, 1.1);
          }
        }
        for (const x of palm ? [-2.25, 2.25] : [0]) {
          const width = palm ? 2.25 : 4.3;
          block(0x484341, x, 0.22, 6, width, 0.44, width);
          block(0x736858, x, 0.45, 6, width - 0.4, 0.035, width - 0.4);
          for (const side of [-1, 1]) {
            block(0x918778, x + side * (width / 2 - 0.08), 0.488, 6, 0.28, 0.105, width + 0.17);
            block(0x918778, x, 0.488, 6 + side * (width / 2 - 0.08), width - 0.45, 0.105, 0.28);
            if (palm)
              for (let j = 0; j < 3; j++)
                block(0x524f52, x + side * (1.83 - 0.33 * j), 0.084 + j * 0.16, 6, 0.35, 0.17, 2.62);
          }
          tree(x, 6, palm, palm ? 4.1 : 5.2);
          if (palm)
            for (let j = 0; j < 3; j++)
              block(0x29292c, x, 0.095 + j * 0.16, 4 + j * 0.34, width + 0.5, 0.19, 0.36);
          else
            for (let i = 0; i < 22; i++)
              part('crown', 0x487439, 1.52 * Math.cos(i), 0.54, 6 + 1.5 * Math.sin(i), 0.43, 0.28, 0.36);
        }
        break;
      }
      case 'admin':
        tiles(19, -1, 15);
        block(white, 0, 4, 11.5, 25, 8, 0.2);
        for (const s of [-1, 1]) {
          stairs(s * 4.67, 4.2, 20, 2.27, 0xd4c9a9);
          post(brass, s * 1.95, 1.71, 8, 0.17, 3.42);
          for (let j = 0; j < 3; j++) {
            const x = s * (1.76 + j * 0.56);
            table(x, 6.95, 0.55, 0.48, 0x45648a, 0.46);
            block(0x476486, x, 0.72, 7.18, 0.55, 0.47, 0.07);
          }
        }
        for (const side of [-1, 1]) {
          block(0x38627a, side * 2.08, 0.52, 9.81, 1.38, 1.04, 0.72);
          block(cream, side * 2.08, 1.09, 9.81, 1.57, 0.11, 0.84);
          windowGrid(side * 2.08, 10.17, 1.45);
          sign(side === 1 ? 'ENQUIRIES' : 'ADMINISTRATION', side * 2.08, 2.72, 9.65, 1.62, 0.26);
          block(0x8f6647, side * 3.03, 1.93, 9, 0.43, 1.01, 0.15);
        }
        doors(9, 2.66);
        block(brass, 0, 3.33, 9.63, 7.1, 0.36, 4.15);
        for (let j = 0; j < 4; j++) block(dark, 0, 3.7 + j * 0.21, 7.62, 7, 0.042, 0.04);
        for (let i = -3; i <= 3; i++) post(dark, i, 3.99, 7.62, 0.024, 1);
        sign('ADMINISTRATION', 0, 2.88, 7.82, 3.3, 0.46);
        break;
      case 'palms':
        block(0xb7a17e, 0, -0.1, 8, 20, 0.2, 20);
        gallery(16, 16, 3, true);
        for (const s of [-1, 1]) {
          block(dark, s * 0.94, 0.116, 8, 0.045, 0.035, 2.68, (s * Math.PI) / 4);
          block(0x316883, s * 3.2, 1.44, 15.5, 4.21, 2.87, 0.12);
          for (let i = -2; i < 3; i++) block(dark, s * 3.2 + i * 0.92, 1.42, 15.4, 0.074, 2.88, 0.08);
        }
        for (const a of [-Math.PI / 4, Math.PI / 4]) block(0x774530, 0, 0.12, 8, 0.037, 0.02, 2.76, a);
        for (const s of [-1, 1])
          for (const k of [-1, 1]) {
            tree(4.11 * s, 8 + k * 4.12, true, 6.7);
            for (let j = 0; j < 10; j++) {
              const offset = 1.7 + 0.59 * j;
              block(0xd59877, s * 0.31, 0.043, 8 + offset * k, 0.57, 0.086, 0.55);
              block(0xd59877, offset * k, 0.043, 8 + s * 0.31, 0.55, 0.086, 0.57);
            }
          }
        block(0x9f7456, 0, 0.041, 8, 2.63, 0.082, 2.63, Math.PI / 4);
        for (let j = -2; j <= 2; j++)
          for (let k = -2; k <= 2; k++)
            block(0xe2aa86, (j + k) * 0.35, 0.091, 8 + (j - k) * 0.35, 0.46, 0.02, 0.46, Math.PI / 4);
        break;
      case 'sports':
        shell(15, 15, 4.6, 'both');
        table(0, 6.55, 2.74, 1.525, 0x336596, 0.76);
        block(white, 0, 0.801, 6.55, 2.74, 0.006, 0.024);
        for (const s of [-1, 1]) block(white, 0, 0.802, 6.55 + s * 0.752, 2.74, 0.006, 0.02);
        block(dark, 0, 0.89, 6.55, 0.034, 0.18, 1.64);
        block(white, 0, 0.98, 6.55, 0.04, 0.018, 1.64);
        for (let i = 0; i < 5; i++) {
          block(0x6d5846, 6.93, 1.16, 3 + i * 1.32, 0.8, 2.32, 1.28);
          for (const k of [-1, 1]) {
            block(0x88a4ad, 6.51, 1.42, 3 + i * 1.32 + k * 0.29, 0.05, 1.54, 0.51);
            post(brass, 6.44, 1.18, 3 + i * 1.32 + k * 0.11, 0.026, 0.25);
          }
        }
        for (let i = 0; i < 6; i++) {
          const x = -4.45 + i * 0.62;
          block(wood, x, 1, 14.68, 0.61, 2, 0.55);
          block(0xb7ccd4, x, 1.34, 14.37, 0.51, 1.16, 0.05);
          post(brass, x, 1.4, 14.29, 0.13, 0.4 + (i % 3) * 0.08);
          block(dark, x, 1.11, 14.29, 0.3, 0.1, 0.12);
        }
        stairs(-5.2, 9.3, 10, 1.78, 0x403b39);
        stairs(-3.35, 11.91, 10, 1.78, 0x403b39, -1, 1.7);
        block(0x423f3c, -4.27, 1.61, 12.7, 3.68, 0.18, 1.37);
        break;
      case 'canteen':
        tiles(16, 0, 29, 0x858b87, 1.4);
        block(white, 0, 2.1, 29, 16, 4.2, 0.2);
        for (const s of [-1, 1]) {
          block(white, s * 8, 1.94, 14.5, 0.14, 3.88, 29);
          for (let k = 1; k < 29; k += 0.46) block(0x46645c, s * 4, 4.8, k, 8.34, 0.066, 0.04, 0, -s * 0.24);
          for (let k = 1; k < 28; k += 3) {
            for (let j = 0; j < 6; j++) block(0x516266, s * 7.78, 2.1 + j * 0.21, k + 1.45, 0.1, 0.036, 2.48);
            if (s === 1) {
              block(0x7b999b, 7.41, 1.91, k, 0.12, 1.56, 0.16);
              block(0x4e5f65, 7.41, 2.7, k + 1.45, 0.17, 0.11, 3);
            }
          }
          block(0x59796e, s * 4, 4.87, 14.5, 8.36, 0.14, 29, 0, -s * 0.24);
          for (let i = 1; i < 29; i += 3) {
            block(0x263536, s * 4, 4.72, i, 8.27, 0.12, 0.1, 0, -s * 0.24);
            block(dark, s * 4, 3.77, i, 8, 0.1, 0.11);
            post(dark, s * 7.87, 1.94, i, 0.074, 3.88);
            for (let j = 0; j < 6; j++) {
              const rise = 1.81 - j * 0.31;
              block(
                dark,
                s * (j + 0.5) * 1.32,
                3.79 + rise / 2,
                i,
                Math.hypot(1.32, rise),
                0.06,
                0.066,
                0,
                Math.atan2(rise, 1.32) * (j % 2 ? 1 : -1)
              );
            }
            windowGrid(s * 7.87, i + 1.45, 2.35, s, 2.52);
          }
          for (let d = 3; d < 27; d += 3) {
            for (const x of s === 1 ? [3.2] : [-2.65, -5.9]) {
              table(x, d, 2.32, 0.85, 0xdad3bb);
              for (const k of [-1, 1]) table(x, d + k * 0.71, 2.16, 0.33, 0x94623c, 0.47);
            }
          }
        }
        block(0x9da6a4, 7, 0.52, 14.5, 1.28, 1.04, 24);
        block(0xdadbd5, 7, 1.06, 14.5, 1.46, 0.08, 24);
        sign('SERVICE', 6.37, 2.47, 6.72, 2.26, 0.42, blue, white, -0.84);
        for (let i = 3; i < 28; i += 6) fan(0, i, 0.34 * i);
        break;
    }

  const material = new THREE.MeshLambertMaterial();
  for (const [kind, items] of groups) {
    const geometry =
      kind === 'block'
        ? new THREE.BoxGeometry()
        : kind === 'post'
          ? new THREE.CylinderGeometry(1, 1, 1, 12)
          : new THREE.IcosahedronGeometry(1, 1);
    const mesh = new THREE.InstancedMesh(geometry, material, items.length);
    mesh.name = kind;
    items.forEach(({ matrix, color }, i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, color);
    });
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    batches.push(mesh);
  }
  const sky = new THREE.HemisphereLight(0xfffaf0, 0xd5e2ee, 1.92);
  const sun = new THREE.DirectionalLight(0xfff5da, 1.67);
  sun.position.set(-9, 16, 3);
  sun.target.position.set(0, 0, -7);
  const bounce = new THREE.DirectionalLight(0xedf4ff, 0.82);
  bounce.position.set(6, 4, -4);
  const outdoor = ['passage', 'palms', 'seating', 'tree', 'admin'].includes(id);
  sun.castShadow = outdoor;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.normalBias = 0.036;
  Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14 });
  sun.shadow.camera.updateProjectionMatrix();
  scene.add(sky, sun, sun.target, bounce);
  return {
    scene,
    dispose() {
      batches.forEach((mesh) => {
        mesh.geometry.dispose();
        mesh.dispose();
      });
      labels.forEach((mesh) => {
        mesh.geometry.dispose();
        mesh.material.map?.dispose();
        mesh.material.dispose();
      });
      sun.shadow.dispose();
      scene.clear();
      material.dispose();
    },
  };
}
