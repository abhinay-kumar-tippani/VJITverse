/// <reference types="vite/client" />
import * as T from 'three';
import markUrl from './pier-mark.webp?url';
import badgeUrl from './silver-badge.webp?url';
import { project } from '../arrival-v1/surfaces';

// Only the two insignia are texture samples. The threshold, fins, columns,
// roof, lettering, plants and avenue remain independent pieces in world space.
let insignia: HTMLImageElement[] | undefined;
export async function loadInsignia() {
  if (insignia) return;
  try {
    insignia = await Promise.all(
      [markUrl, badgeUrl].map(async (src) => {
        const img = new Image();
        img.src = src;
        await img.decode();
        return img;
      }),
    );
  } catch {
    // Browsers without WebP keep the existing embossed GLB lettering.
  }
}

export function entranceFraming(x: number, z: number, heading: number, aspect: number) {
  const near = T.MathUtils.smoothstep(z, 0, 8.45);
  const front = T.MathUtils.smoothstep(heading, 0.28, 0.94);
  const centre = 1 - T.MathUtils.smoothstep(Math.abs(x), 2, 6);
  return near * front * centre * T.MathUtils.smoothstep(aspect, 0.95, 1.3);
}

// Fit the name between the two side walls. On short canvases leave room
// below the planters for the touch controls and above the sign for the sky.
export function applyEntranceLens(view: T.PerspectiveCamera, gateY: number, height: number, framing: number) {
  const { aspect } = view;
  const short = 1 - T.MathUtils.smoothstep(height, 360, 565);
  const scale = 1 - short * Math.min(0.33, 56 / Math.max(1, height));
  const halfAngle = Math.max(1.225 / aspect, Math.tan(T.MathUtils.degToRad(70.4 / 2)) / scale);
  // The top letter is 0.635 frame heights above the original horizon.
  const shift = 0.163 + 0.035 * short - 0.635 * (1 - scale);
  view.rotateY(-0.057 * framing);
  view.position.y += (2.55 - gateY) * framing;
  view.fov += Math.max(0, T.MathUtils.radToDeg(2 * Math.atan(halfAngle)) - view.fov) * framing;
  view.setViewOffset(aspect, 1, -0.059 * aspect * framing, -shift * framing, aspect, 1);
}

export function detailedEntrance(root: T.Object3D, stone: T.MeshStandardMaterial, glass: T.Material) {
  const group = new T.Group();
  group.name = 'Entrance / architectural details';
  const materials = new Set<T.Material>();
  const textures = new Set<T.Texture>();
  const original = new Set<T.Object3D>();
  const box = new T.BoxGeometry();
  const blocks: { matrix: T.Matrix4; color: number }[] = [];
  const up = new T.Vector3(1, 0, 0);
  const matte = (color: number) => {
    const mat = new T.MeshStandardMaterial({ color, roughness: 0.82 });
    materials.add(mat);
    return mat;
  };

  function beam(color: number, x: number, y: number, z: number, w: number, h: number, d: number, angle = 0) {
    const m = new T.Matrix4()
      .makeRotationY(angle)
      .scale(new T.Vector3(w, h, d))
      .setPosition(x, y, z);
    blocks.push({ matrix: m, color });
  }
  function diagonal(color: number, a: T.Vector3, b: T.Vector3, h: number, d: number) {
    const dir = b.clone().sub(a);
    const rot = new T.Quaternion().setFromUnitVectors(up, dir.clone().normalize());
    const matrix = new T.Matrix4().compose(a.clone().lerp(b, 0.5), rot, new T.Vector3(dir.length(), h, d));
    blocks.push({ matrix, color });
  }
  function finish(x: number, y: number, z: number, w: number, h: number, d: number, mat: T.Material) {
    const obj = new T.Mesh(new T.BoxGeometry(w, h, d), mat);
    obj.position.set(x, y, z);
    obj.updateMatrixWorld();
    if (mat === stone) {
      const unwrapped = project(obj, 4.55);
      obj.geometry.dispose();
      const slab = new T.Mesh(unwrapped, mat);
      slab.position.copy(obj.position);
      slab.castShadow = slab.receiveShadow = true;
      group.add(slab);
    } else {
      obj.castShadow = obj.receiveShadow = true;
      group.add(obj);
    }
  }

  root.updateWorldMatrix(true, true);
  const inv = root.matrixWorld.clone().invert();
  root.traverse((m) => {
    if (m.name === 'Booth trim') original.add(m);
    if (!(m instanceof T.Mesh)) return;
    if (/^G0____(Open_diamond|Left_gatehouse_and_viewing_window_7$)/.test(m.name)) original.add(m);
    if (
      insignia &&
      /^(G0____School_name_and_pier_emblem|G0____VIDYA_JYOTHI__type001|G0____INSTITUTE_OF_TECHNOLOGY__type001|G0____AN_AUTONOMOUS)/.test(
        m.name,
      )
    ) {
      original.add(m);
    }
    if (!m.name.startsWith('G0____VIDYA_JYOTHI_INSTITUTE_OF_TECHNOLOGY__type')) return;
    // Refit the original extruded lettering without changing the source geometry.
    const g = m.geometry.clone().applyMatrix4(inv.clone().multiply(m.matrixWorld));
    g.computeBoundingBox();
    const bounds = g.boundingBox!;
    const size = bounds.getSize(new T.Vector3());
    const mid = bounds.getCenter(new T.Vector3());
    g.translate(-mid.x, -mid.y, -mid.z);
    g.scale(13.46 / size.x, 0.595 / size.y, 0.06 / size.z);
    const paint = matte(0xc30b1c);
    paint.emissive.setHex(0x350008);
    const letters = new T.Mesh(g, paint);
    letters.name = 'Entrance / original raised college name';
    letters.position.set(1.24, 8.62, 1.145);
    letters.castShadow = letters.receiveShadow = true;
    group.add(letters);
    original.add(m);
  });

  // The roof is open on all sides. Slim steel subframes cast the diamond
  // pattern through the canopy onto the walkable asphalt below.
  const cream = 0xffe6be;
  const pale = 0xfff0c9;
  const height = 8.145;
  const start = -6.98,
    end = 8.39;
  const dz = 8.02 / 4,
    dx = (end - start) / 5;
  for (let j = 0; j <= 4; j++) {
    const z = 1.07 - j * dz;
    beam(
      j ? cream : pale,
      (start + end) * 0.5,
      height,
      z,
      end - start + 0.118,
      j === 0 ? 0.235 : 0.16,
      j === 0 ? 0.21 : 0.118,
    );
    if (!j) continue;
    for (let i = 0; i < 5; i++) {
      const x = start + (i + 0.5) * dx;
      for (const flip of [-1, 1])
        diagonal(
          cream,
          new T.Vector3(x - dx / 2, height, z + dz * (0.5 - flip * 0.5)),
          new T.Vector3(x + dx / 2, height, z + dz * (0.5 + flip * 0.5)),
          0.123,
          0.102,
        );
    }
  }
  for (let i = 0; i <= 5; i++) {
    beam(cream, start + dx * i, height, -2.94, 0.118, 0.153, 8.04);
  }
  // A second row of slender ties below the top chord.
  for (let i = 0; i <= 4; i++) {
    const z = 1.07 - i * dz;
    beam(cream, (start + end) * 0.5, height - 0.102, z, end - start, 0.041, 0.096);
  }
  beam(0x5a5343, 1.24, 8.286, 1.105, 13.55, 0.046, 0.112);
  for (let s = -6; s <= 6; s++) beam(0x74695a, s + 1.24, 8.3, 1.145, 0.035, 0.1, 0.08);
  for (const side of [-1, 1]) {
    for (const z of [0.34, -6.45]) {
      const x = side * (z > 0 ? 5.68 : 5.53);
      beam(cream, x, 7.145, z, 0.285, 1.91, 0.29);
      beam(0xb49a76, x, 6.4, z, 0.41, 0.12, 0.43);
      beam(cream, x, 8.019, z, 0.52, 0.105, 0.48);
    }
    beam(cream, side * 5.6, 8.025, -2.94, 0.172, 0.19, 8.04);
  }

  // A recessed gatehouse window with stone reveals, sill and dark glazing.
  finish(-7.77, 3.86, 1.46, 5.74, 7.37, 0.14, stone);
  finish(-5.12, 3.86, 1.285, 0.44, 7.37, 0.24, stone);
  finish(-7.98, 6.805, -2.33, 5.3, 1.41, 7.58, stone);
  finish(-6.13, 2.99, 1.55, 1.85, 2.88, 0.04, glass);
  for (const x of [-7.06, -5.2]) beam(0x4e4d46, x, 2.99, 1.62, 0.067, 3.03, 0.16);
  beam(0x323633, -6.315, 2.99, 1.58, 0.031, 2.89, 0.044);
  for (const y of [1.52, 4.455]) beam(0x393b37, -6.13, y, 1.62, 1.93, 0.076, 0.16);
  finish(-6.13, 1.448, 1.64, 2.13, 0.094, 0.38, stone);
  // The return beside the entrance follows the existing gatehouse footprint.
  beam(0xece4d5, -5.292, 3.44, -2.44, 0.11, 6.08, 6.68);
  beam(0xfbf3e4, -5.025, 5.035, -2.284, 0.59, 4.89, 6.84);
  for (const z of [0.44, -1.2, -2.86, -4.58]) {
    beam(0xebe0ca, -4.686, 4.98, z, 0.106, 4.77, 0.152);
    beam(0x403e36, -4.695, 5.29, z - 0.152, 0.076, 4.13, 0.048);
    beam(0x544f45, -4.7, 6.12, z - 0.81, 0.087, 1.67, 1.01);
    beam(0x272d2e, -4.653, 6.12, z - 0.81, 0.018, 1.58, 0.923);
    for (let n = -3; n <= 3; n++) beam(0x7c807f, -4.625, 6.12 + n * 0.22, z - 0.81, 0.028, 0.021, 0.93);
  }
  for (const z of [-2.23, -3.62, -5.63]) {
    beam(0x393e40, -5.227, 1.72, z, 0.033, 2.11, 0.82);
    for (let i = -3; i <= 3; i++) beam(0x767c72, -5.193, 1.72 + i * 0.265, z, 0.025, 0.019, 0.81);
    beam(0xe8decb, -5.156, 0.65, z, 0.203, 0.094, 0.947);
    beam(0x49504b, -5.18, 3.61, z + 0.51, 0.115, 5.46, 0.069);
  }
  for (const y of [3.98, 4.92]) beam(0xd89328, -4.621, y, -2.28, 0.068, 0.237, 6.83);
  for (const [z, level] of [
    [-0.35, 3.41],
    [-2.35, 5.55],
    [-4.63, 3.29],
  ]) {
    beam(0xeee7d9, -4.534, level, z, 0.3, 0.65, 0.85);
    beam(0x363737, -4.369, level, z, 0.036, 0.53, 0.678);
    for (let i = -3; i <= 3; i++) beam(0xb0ab9c, -4.343, level + i * 0.069, z, 0.023, 0.017, 0.695);
    beam(0xcfcbc0, -4.331, level, z, 0.028, 0.536, 0.036);
    beam(0x544e46, -4.522, level - 0.36, z, 0.46, 0.048, 0.91);
  }

  if (insignia) {
    // A weathered granite face with its own emblem and ceramic anniversary disc.
    finish(7.036, 3.37, 1.18, 4.435, 6.265, 0.128, stone);
    finish(4.83, 3.37, 0.095, 0.11, 6.265, 2.18, stone);
    const silver = matte(0xc1b9a7);
    const rim = new T.Mesh(new T.CylinderGeometry(0.284, 0.284, 0.053, 48), silver);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(5.22, 6.12, 1.274);
    rim.castShadow = rim.receiveShadow = true;
    group.add(rim);
    for (const [i, img] of insignia.entries()) {
      const map = new T.Texture(img);
      map.colorSpace = T.SRGBColorSpace;
      map.needsUpdate = true;
      map.anisotropy = 4;
      textures.add(map);
      const face = new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false });
      if (i === 0) {
        face.customProgramCacheKey = () => 'vj-pier-emblem';
        face.onBeforeCompile = (shader) => {
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <map_fragment>',
            `
            #include <map_fragment>
            float chroma = max(diffuseColor.b,diffuseColor.r) - diffuseColor.g;
            float ink = 1.-smoothstep(.088,.346,dot(diffuseColor.rgb,vec3(.26,.57,.17)));
            diffuseColor.a *= max(smoothstep(.033,.12,chroma),ink);
          `,
          );
        };
      }
      materials.add(face);
      const mesh = new T.Mesh(i ? new T.CircleGeometry(0.257, 48) : new T.PlaneGeometry(3.735, 2.1), face);
      if (i) mesh.position.set(5.22, 6.12, 1.306);
      else mesh.position.set(7.04, 4.314, 1.273);
      group.add(mesh);
    }
  }
  // Thin reinforcing rails and an end post on each sliding grille.
  for (const side of [-1, 1]) {
    beam(0x949597, side * 4.805, 1.251, -1.46, 0.07, 0.064, 4.44);
    beam(0x949597, side * 4.805, 2.543, -1.47, 0.105, 0.078, 4.61);
    beam(0x747b81, side * 4.785, 1.41, 0.845, 0.154, 2.41, 0.148);
    beam(0xb5b4ab, side * 4.788, 2.613, 0.845, 0.171, 0.045, 0.158);
  }
  // All painted beams, grilles and metal work share a single draw.
  const batch = new T.InstancedMesh(box, matte(0xffffff), blocks.length);
  blocks.forEach(({ matrix, color }, i) => {
    batch.setMatrixAt(i, matrix);
    batch.setColorAt(i, new T.Color(color));
  });
  batch.castShadow = batch.receiveShadow = true;
  group.add(batch);
  group.traverse((m) => {
    if (m instanceof T.Mesh) m.raycast = () => {};
  });
  return {
    original,
    group,
    dispose() {
      group.traverse((m) => {
        if (m instanceof T.InstancedMesh) m.dispose();
        if (m instanceof T.Mesh && m.geometry !== box) m.geometry.dispose();
      });
      box.dispose();
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
