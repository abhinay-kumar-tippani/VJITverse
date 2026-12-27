import { addSiteFinishes } from './site-finishes';
import * as THREE from 'three';
import type { CampusState } from './campus';
import { coverPlan, doorX, entrances, innerEnd, sideHalf, trimBox, turnDepth } from './entrances';
import {
  S_EAST_WALL_LOCAL_X,
  S_ENTRANCE_LOCAL_Z,
  WING_PLANTER_INNER_DZ,
  WING_PLANTER_OUTER_DZ,
} from './pilot-wings';

export const southDepartments = [
  ['ComputerScience and Engineering', '(Artificial Intelligence & Machine Learning)'],
  ['Information Technology'],
] as const;

const navy = 0x153858,
  brass = 0xe8ad4c,
  stone = 0xf0ece2,
  steel = 0x344857;
const bounds = (x: number, y: number, z: number, X: number, Y: number, Z: number) =>
  new THREE.Box3(new THREE.Vector3(x, y, z), new THREE.Vector3(X, Y, Z));

// Permanent details live outside the optional pilot and share the same
// transforms and walkable surfaces every time the pilot is toggled.
export function installCampusDetails(campus: CampusState) {
  const roots = campus.rootById;
  const ground: THREE.Object3D[] = [];
  const cleanup: (() => void)[] = [];
  const cube = new THREE.BoxGeometry();
  const matte = new THREE.MeshStandardMaterial({ roughness: 0.84 });
  const cover = new THREE.Group();
  cover.name = 'Sports Complex to E Block';
  function group(parent: THREE.Object3D, name: string) {
    const g = new THREE.Group();
    parent.add(g);
    g.name = name;
    cleanup.push(() => {
      g.traverse((m) => {
        if (m instanceof THREE.InstancedMesh) m.dispose();
      });
      g.removeFromParent();
    });
    return g;
  }
  function parts(parent: THREE.Object3D) {
    const list: [THREE.Matrix4, THREE.Color][] = [];
    function box(color: number, x: number, y: number, z: number, w: number, h: number, d: number) {
      list.push([new THREE.Matrix4().makeScale(w, h, d).setPosition(x, y, z), new THREE.Color(color)]);
    }
    function finish(name: string) {
      const inst = new THREE.InstancedMesh(cube, matte, list.length);
      inst.name = name;
      list.forEach(([m, c], i) => {
        inst.setMatrixAt(i, m);
        inst.setColorAt(i, c);
      });
      inst.castShadow = inst.receiveShadow = true;
      parent.add(inst);
      return inst;
    }
    function put(color: number, matrix: THREE.Matrix4) {
      list.push([matrix, new THREE.Color(color)]);
    }
    return { box, finish, put };
  }

  function board(
    parent: THREE.Object3D,
    name: string,
    lines: readonly string[],
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    yaw = 0,
    bg = '#12467d'
  ) {
    const c = document.createElement('canvas');
    c.width = 1536;
    c.height = Math.round((c.width * h) / w);
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.strokeStyle = '#d9e6ef';
    ctx.lineWidth = 5;
    ctx.strokeRect(6, 6, c.width - 12, c.height - 12);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    lines.forEach((line, i) => {
      const size = Math.min(c.height * (lines.length === 1 ? 0.56 : 0.33), 2700 / line.length);
      ctx.font = 'bold ' + size + 'px Arial, "Liberation Sans", "Open Sans", sans-serif';
      // Paint arrows directly so they also appear on systems with a basic Latin font.
      const dir = line.includes('←') ? -1 : line.includes('→') ? 1 : 0;
      const reserve = dir ? 235 : 0;
      ctx.fillText(
        line.replace(/[←→]/g, '').trim(),
        (c.width - dir * reserve) / 2,
        c.height * ((i + 0.52) / lines.length),
        c.width - 80 - reserve
      );
      if (dir) {
        const tip = dir === 1 ? c.width - 62 : 62;
        ctx.fillRect(tip - dir * 168, c.height / 2 - 10, dir * 158, 20);
        for (let d = 0; d < 64; d += 2) {
          for (const side of [-1, 1])
            ctx.fillRect(tip - dir * (d + 12) - 9, c.height / 2 + side * d - 9, 18, 18);
        }
      }
    });
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const mat = new THREE.MeshBasicMaterial({ map, toneMapped: false });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.name = name;
    mesh.userData.lines = lines;
    mesh.position.set(x, y, z);
    mesh.rotation.y = yaw;
    parent.add(mesh);
    cleanup.push(() => {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mat.dispose();
      map.dispose();
    });
    return mesh;
  }

  // Low planting and stone joints on the fixed granite pier, clear of
  // the moving gatehouse and the through road.
  const gate = group(roots.get('G0')!, 'Entrance planting');
  const pier = parts(gate);
  for (const y of [1.36, 2.72, 5.15]) pier.box(0x899196, 7.02, y, 1.083, 4.34, 0.019, 0.018);
  pier.box(0x826d55, 7.13, 0.17, 1.34, 4.04, 0.22, 0.42);
  for (let i = 0; i < 10; i++) {
    const x = 5.35 + 0.396 * i;
    for (const j of [-1, 0, 1]) {
      const h = 0.19 + 0.11 * Math.cos(i * 1.6 + j);
      pier.box(
        [0x50733d, 0x679448, 0x859b4f][j + 1],
        x + j * 0.102,
        0.27 + h / 2,
        1.36 + j * 0.045,
        0.165,
        h,
        0.24
      );
    }
  }
  pier.finish('Pier garden');

  const south = roots.get('S')!;
  // Leave a clear sightline past the projecting entrance canopy.
  const insideEdge = WING_PLANTER_INNER_DZ + 0.63;
  const dz = (insideEdge + WING_PLANTER_OUTER_DZ) / 2;
  // Looking west from the lawn, positive Z is on the left.
  southDepartments.forEach((lines, i) =>
    board(
      south,
      i ? 'south-right' : 'south-left',
      lines,
      S_EAST_WALL_LOCAL_X + 0.11,
      3.84,
      S_ENTRANCE_LOCAL_Z + (i ? -dz : dz),
      WING_PLANTER_OUTER_DZ - insideEdge,
      0.89,
      Math.PI / 2
    )
  );
  // Readers faces south (+Z). A directional sign makes no claim about the door offset.
  board(
    roots.get('R6')!,
    'health-center',
    ['←  Health Center'],
    -6.85,
    4.09,
    13.53,
    3.29,
    0.73,
    0,
    '#00644c'
  );

  roots.get('K')!.traverse((m) => {
    if (!(m instanceof THREE.Mesh) || !/^K____(Sides_and_clerestories|Gable_ends)_[12]$/.test(m.name)) return;
    const old = m.material;
    const white = old.clone();
    white.color.setHex(0xffffff);
    white.roughness = 0.93;
    m.material = white;
    cleanup.push(() => {
      m.material = old;
      white.dispose();
    });
  });

  // R05 intersections measured in PATH coordinates, limited to the solid
  // footprints. Leave adjacent steps, roof projections and all road guides alone.
  const path = roots.get('PATH')!;
  cleanup.push(trimBox(path, /K___.*Canteen_drive_[12]$/, bounds(-17, 0, -155, -5, 0.25, -107)));
  cleanup.push(trimBox(path, /E___.*North_perimeter_[12]$/, bounds(-137, 0, -379, -54, 0.25, -357)));

  for (const id of ['R8', 'R4'] as const) {
    const root = roots.get(id)!;
    const { x, z, yaw, half: w, floor: y, label } = entrances[id];
    const a = id === 'R8';
    const top = a ? 2.86 : 3.15;
    const opening = a
      ? bounds(x - 0.4, y - 0.04, -w, x + 0.5, top, w)
      : bounds(x - w, y - 0.04, z - 0.45, x + w, top, z + 0.8);
    cleanup.push(trimBox(root, /____(Facade____|Structure_)/, opening));
    const g = group(root, label + ' approach');
    g.position.set(x, 0, z);
    g.rotation.y = yaw;
    const t = turnDepth,
      l = innerEnd,
      f = t - sideHalf;
    const floors = parts(g);
    floors.box(0xc7beaa, 0, y - 0.055, (0.38 - l) / 2, w * 2, 0.11, l + 0.38);
    floors.box(0xc7beaa, (doorX + w) / 2, y - 0.055, -t, doorX - w, 0.11, 2 * sideHalf);
    if (!a) {
      floors.box(0xb2ae9f, 0, 0.17, 0.99, w * 2, 0.34, 0.72);
      floors.box(0xd6d0be, 0, 0.085, 1.48, w * 2, 0.17, 0.33);
      floors.box(0xc7beaa, 0, y - 0.055, 0.59, w * 2, 0.11, 0.42);
    }
    const slab = floors.finish(label + ' floor');
    ground.push(slab);
    if (a) {
      for (const suffix of [10, 11]) {
        const step = root.getObjectByName('R8____Facade____G_+_2_' + suffix);
        if (step) ground.push(step);
      }
    }
    const { box, finish } = parts(g);
    const mid = (y + top) / 2,
      height = top - y;
    box(stone, 0, top + 0.07, -l / 2, w * 2 + 0.35, 0.14, l + 1.1);
    box(stone, (doorX + w) / 2, top + 0.07, -t, doorX - w, 0.14, sideHalf * 2);
    box(stone, -w - 0.075, mid, (0.43 - l) / 2, 0.15, height, l + 0.43);
    box(stone, w + 0.075, mid, (0.43 - f) / 2, 0.15, height, f + 0.43);
    box(stone, (doorX - w) / 2, mid, -l - 0.075, doorX + w + 0.25, height, 0.15);
    box(stone, (doorX + w) / 2, mid, -f + 0.075, doorX - w, height, 0.15);
    box(a ? 0x39666b : 0xab3e30, doorX + 0.07, mid, -t, 0.14, height, sideHalf * 2);
    box(navy, (doorX - w) / 2, y + 0.16, -l + 0.01, doorX + w, 0.32, 0.03);
    for (const side of [-1, 1]) {
      box(steel, side * w, mid, 0.44, 0.1, height, 0.14);
      box(navy, side * (w - 0.15), y + 0.008, -l / 2, 0.07, 0.014, l);
      box(0x572f24, doorX - 0.032, y + 0.94, -t + side * 0.535, 0.09, 1.88, 1.055);
      for (const p of [0.5, 1.39]) box(0x9f5738, doorX - 0.09, y + p, -t + side * 0.535, 0.04, 0.76, 0.88);
      box(brass, doorX - 0.15, y + 1, -t + side * 0.13, 0.08, 0.42, 0.045);
    }
    for (const d of [1, 3.5]) box(0xfff9dd, 0, top - 0.026, -d, 1.05, 0.05, 0.23);
    for (let d = 0.1; d < l; d += 0.75) box(0xaba594, 0, y + 0.003, -d, w * 2, 0.005, 0.012);
    board(g, label + ' turn', [label + '  →'], 0, mid + 0.15, -l + 0.035, 2.35, 0.53);
    board(
      g,
      label + ' doors',
      [label],
      doorX - 0.12,
      y + 2.08,
      -t,
      1.67,
      0.35,
      -Math.PI / 2,
      a ? '#224f55' : '#742925'
    );
    if (!a) {
      // Folded grille leaves flank an open centre below the original host sign.
      for (const side of [-1, 1]) {
        for (let i = 0; i < 6; i++)
          box(steel, side * (w - 0.055 - i * 0.074), mid, 0.75, 0.034, height, 0.055);
        for (const h of [0.21, 1.24, height - 0.11])
          box(steel, side * (w - 0.24), y + h, 0.75, 0.5, 0.066, 0.07);
      }
      box(steel, 0, top - 0.04, 0.75, 2 * w, 0.1, 0.12);
    }
    finish(label + ' lobby');
  }

  addSiteFinishes(campus, group, parts, board, cleanup);
  const direction = board(cover, 'E Block approach', ['Main grille  →'], 0, 0, 0, 2.38, 0.54);
  let span: THREE.InstancedMesh | undefined;
  function refreshCover() {
    span?.removeFromParent();
    span?.dispose();
    span = undefined;
    const plan = coverPlan(campus);
    direction.visible = Boolean(plan);
    if (!plan) return;
    const { posts, centre, path } = plan;
    const { box, finish, put } = parts(cover);
    // Keep the sign attached to the crossbeam nearest the building.
    direction.visible = posts.length > 0;
    if (posts.length) {
      const beam = Math.min(...posts.map(([, pz]) => pz));
      const x = centre(beam);
      box(navy, x, 4.04, beam, 2.44, 0.58, 0.07);
      direction.position.set(x, 4.04, beam + 0.04);
    }
    // Shear each roof run along its slope in plan. End faces remain
    // transverse, giving a common seam at every station.
    for (let i = 1; i < path.length; i++) {
      const [x0, z0] = path[i - 1],
        [x1, z1] = path[i];
      const mid = (x0 + x1) / 2,
        z = (z0 + z1) / 2,
        len = z0 - z1;
      const run = (col: number, dx: number, y: number, w: number, h: number, slope = 0) => {
        const m = new THREE.Matrix4().set(
          w,
          0,
          x0 - x1,
          mid + dx,
          w * slope,
          h,
          0,
          y,
          0,
          0,
          len,
          z,
          0,
          0,
          0,
          1
        );
        put(col, m);
      };
      for (const side of [-1, 1]) {
        run(0x9d4136, side * 0.79, 4.69, 1.58, 0.1, -side * 0.23);
        run(0x642c29, side * 1.53, 4.44, 0.11, 0.18);
        for (let n = 1; n <= 6; n++) run(0xbc5946, side * n * 0.24, 4.947 - 0.23 * n * 0.24, 0.044, 0.06);
      }
      run(0x7a3129, 0, 4.93, 0.17, 0.095);
    }
    for (const [px, pz] of posts) {
      box(steel, px, 2.3, pz, 0.13, 4.6, 0.13);
      box(0xaaa692, px, 0.31, pz, 0.26, 0.62, 0.26);
      if (px < centre(pz)) box(steel, centre(pz), 4.41, pz, 3.03, 0.23, 0.14);
    }
    span = finish('Covered walkway');
    cover.updateMatrixWorld(true);
  }
  refreshCover();
  for (const mesh of ground) mesh.updateWorldMatrix(true, false);
  return {
    ground,
    cover,
    refreshCover,
    dispose() {
      cover.removeFromParent();
      span?.dispose();
      for (const fn of cleanup.reverse()) fn();
      cube.dispose();
      matte.dispose();
    },
  };
}
