import * as THREE from 'three';
import type { CampusState } from './campus';

// R05 exports each architectural box as six quads with split normals. Read in
// root space so override translations and yaw also apply to the new reveals.
function facadeBoxes(root: THREE.Object3D, name: RegExp): THREE.Box3[] {
  const result: THREE.Box3[] = [];
  root.updateWorldMatrix(true, true);
  const inverse = root.matrixWorld.clone().invert();
  root.traverse((mesh) => {
    if (!(mesh instanceof THREE.Mesh) || !name.test(mesh.name)) return;
    const p = mesh.geometry.getAttribute('position');
    if (p.count % 24) return;
    const transform = inverse.clone().multiply(mesh.matrixWorld);
    const point = new THREE.Vector3();
    for (let i = 0; i < p.count; i += 24) {
      const box = new THREE.Box3();
      for (let j = 0; j < 24; j++)
        box.expandByPoint(point.fromBufferAttribute(p, i + j).applyMatrix4(transform));
      result.push(box);
    }
  });
  return result;
}

export function ePiers(root: THREE.Object3D) {
  return facadeBoxes(root, /Facade____(Ground_2|G_\+_5_8)$/).filter(
    (b) => b.min.y < 1 && b.max.x - b.min.x < 1,
  );
}

export function plazaTread(mesh: THREE.Mesh): boolean {
  return /^(R5____Facade____G_\+_2_1[12]|R6____North_hall_[78]|R6____Readers_shop_[12])$/.test(
    mesh.name,
  );
}

export function createPlazaPilot(campus: CampusState) {
  const additions: THREE.InstancedMesh[] = [];
  const swaps: { mesh: THREE.Mesh; original: THREE.Material; next: THREE.Material }[] = [];
  const box = new THREE.BoxGeometry();
  let built = false;

  function build() {
    const paint: Record<string, Record<string, number>> = {
      R5: { Denim: 0x465666, Ivory: 0xe1ae57, Glass: 0x41647a, Grid: 0x29394a },
      R6: { Denim: 0x536476, Grid: 0x26333a, Glacier: 0x75919d },
      R4: { Rust: 0xb03e34, Slate: 0xeae9e2, Ivory: 0xfffdf6, Foam: 0xf6f4ea, Shadow: 0x293a48 },
      PATH: { Asphalt: 0xb95e4a },
    };
    for (const [id, palette] of Object.entries(paint)) {
      const root = campus.rootById.get(id);
      if (!root) continue;
      const colors = new Map<THREE.Material, THREE.MeshStandardMaterial>();
      root.traverse((mesh) => {
        if (!(mesh instanceof THREE.Mesh) || !(mesh.material instanceof THREE.MeshStandardMaterial))
          return;
        if (
          id === 'PATH'
            ? !mesh.name.includes('D_and_R6')
            : id === 'R6'
              ? !mesh.name.includes('North_hall')
              : !mesh.name.includes('Facade')
        )
          return;
        const original = mesh.material;
        const color = palette[original.name];
        if (color === undefined) return;
        const next = colors.get(original) ?? original.clone();
        next.color.setHex(color);
        colors.set(original, next);
        swaps.push({ mesh, original, next });
      });
      const parts: { matrix: THREE.Matrix4; color: THREE.Color }[] = [];
      const piece = (
        color: number,
        x: number,
        y: number,
        z: number,
        w: number,
        h: number,
        d: number,
        tilt = 0,
      ) => {
        const matrix = new THREE.Matrix4()
          .makeRotationX(tilt)
          .scale(new THREE.Vector3(w, h, d))
          .setPosition(x, y, z);
        parts.push({ matrix, color: new THREE.Color(color) });
      };
      if (id === 'R5') {
        // Follow all returns of the stepped plan, including the short east bays.
        for (const b of facadeBoxes(root, /Facade____(Ground|G_\+_[12])_2$/)) {
          const c = b.getCenter(new THREE.Vector3());
          const s = b.getSize(new THREE.Vector3());
          if (Math.abs(s.y - 1.77) > 0.01) continue;
          const across = s.x > s.z;
          for (const sign of [-1, 1]) {
            const edge = (sign * (Math.max(s.x, s.z) - 0.09)) / 2;
            piece(
              0xc28f42,
              c.x + (across ? edge : 0),
              c.y,
              c.z + (across ? 0 : edge),
              across ? 0.09 : 0.47,
              s.y,
              across ? 0.47 : 0.09,
            );
          }
          piece(0xe7b75e, c.x, b.max.y - 0.05, c.z, across ? s.x : 0.47, 0.105, across ? 0.47 : s.z);
        }
      } else if (id === 'R6') {
        // A removable standing-seam cap clears the existing rooftop enclosure.
        const run = 7.95,
          rise = 3,
          length = Math.hypot(run, rise);
        for (const sign of [-1, 1]) {
          const tilt = sign * Math.atan2(rise, run);
          const z = -4.5 + (sign * run) / 2;
          piece(0xc96437, 0, 10.82, z, 20.84, 0.105, length, tilt);
          for (let i = -20; i <= 20; i++) piece(0xe68c53, i * 0.51, 10.9, z, 0.057, 0.08, length, tilt);
          piece(0x944226, 0, 9.26, -4.5 + sign * run, 20.9, 0.18, 0.13);
        }
        piece(0xed915a, 0, 12.36, -4.5, 20.93, 0.14, 0.29);
        for (let x = -7.8; x <= 7.81; x += 0.39) piece(0x35424b, x, 5.82, -11.77, 0.034, 2.41, 0.05);
        for (const y of [5.24, 6.36]) piece(0x35424b, 0, y, -11.78, 16, 0.04, 0.05);
      } else if (id === 'R4') {
        // Keep the lower opening clear. Place upper blades on the real slanted frontage.
        for (const pier of ePiers(root)) {
          const c = pier.getCenter(new THREE.Vector3());
          if (c.x < 18 || c.x > 33 || c.z < 14) continue;
          for (const dx of [-0.32, 0.32])
            piece(0xfffdf1, c.x + dx, 13.37, pier.max.z - 0.06, 0.14, 18.14, 0.94);
        }
      }
      if (parts.length) {
        const mesh = new THREE.InstancedMesh(
          box,
          new THREE.MeshStandardMaterial({ roughness: 0.84 }),
          parts.length,
        );
        mesh.name = id + ' plaza details';
        parts.forEach(({ matrix, color }, i) => {
          mesh.setMatrixAt(i, matrix);
          mesh.setColorAt(i, color);
        });
        mesh.castShadow = mesh.receiveShadow = true;
        root.add(mesh);
        additions.push(mesh);
      }
    }
    built = true;
  }

  function setEnabled(on: boolean) {
    if (on && !built) build();
    for (const mesh of additions) mesh.visible = on;
    for (const { mesh, original, next } of swaps) mesh.material = on ? next : original;
  }
  return {
    setEnabled,
    dispose() {
      setEnabled(false);
      for (const mesh of additions) {
        mesh.removeFromParent();
        mesh.dispose();
        (mesh.material as THREE.Material).dispose();
      }
      new Set(swaps.map((s) => s.next)).forEach((m) => m.dispose());
      box.dispose();
      additions.length = swaps.length = 0;
    },
  };
}
