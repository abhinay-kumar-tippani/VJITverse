import * as T from 'three';
import { random } from '../arrival-v1/surfaces';

// R05 model metres. These are visual dressing only. Each batch is attached to
// the same root as its support surface, never registered as collision geometry.
export function makeVerge() {
  const rand = random(716);
  const gate = new T.Group(),
    paths = new T.Group();
  gate.name = 'Entrance / planted bed';
  paths.name = 'Paths / leaf fall and planted borders';
  const box = new T.BoxGeometry();
  const matrix = new T.Matrix4();

  // A folded blade with a bright ridge and a darker root. Different radii,
  // droop angles and lengths on the same rosette avoid rigid fan shapes.
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  for (let i = 0; i < 17; i++) {
    const a = i * 2.39996 + 0.18 * rand(),
      reach = 0.16 + 0.29 * rand();
    const h = 0.48 + rand() * 0.37 - reach * 0.53;
    const w = 0.024 + 0.038 * rand();
    const base = new T.Color().setHSL(0.18 + 0.06 * rand(), 0.46 + rand() * 0.25, 0.36 + rand() * 0.11);
    const start = positions.length / 3;
    for (let j = 0; j < 5; j++) {
      const t = j / 4;
      const len = 0.035 + reach * t * t;
      for (const side of [-1, 0, 1]) {
        const sw = side * w * (0.34 + Math.sin(t * Math.PI) * 0.66) * (1 - t * t);
        positions.push(
          Math.cos(a) * len - Math.sin(a) * sw,
          h * Math.sin(t * 1.66) - t * t * t * reach * 0.62 + (side === 0 ? 0.008 : 0),
          Math.sin(a) * len + Math.cos(a) * sw,
        );
        const rgb = base.clone().multiplyScalar((0.17 + 0.97 * t) * (side === 0 ? 1.25 : 1));
        colors.push(rgb.r, rgb.g, rgb.b);
      }
      if (j > 0)
        for (let k = 0; k < 2; k++) {
          const u = start + (j - 1) * 3 + k;
          indices.push(u, u + 3, u + 1, u + 1, u + 3, u + 4);
        }
    }
  }
  const rosette = new T.BufferGeometry();
  rosette.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  rosette.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  rosette.setIndex(indices);
  rosette.computeVertexNormals();
  const leaf = new T.MeshLambertMaterial({ side: T.DoubleSide, vertexColors: true, emissive: 0x091100 });
  const plantFrames: T.Matrix4[] = [],
    entrance: T.Matrix4[] = [];
  const dummy = new T.Object3D();
  function plant(list: T.Matrix4[], x: number, y: number, z: number, s: number) {
    dummy.position.set(x, y, z);
    dummy.scale.set(s, s * (0.74 + rand() * 0.54), s);
    dummy.rotation.set(0, rand() * 6.28, 0);
    dummy.updateMatrix();
    list.push(dummy.matrix.clone());
  }
  // Footpath gaps at the library crossing are left open.
  for (let d = 9; d < 98; d += 0.45 + rand() * 0.4) {
    if (d < 51 || d > 65) plant(plantFrames, 38.46 + rand() * 0.64, 0.023, -d, 0.73 + rand() * 0.68);
    if ((d > 10 && d < 23) || (d > 34 && d < 51) || (d > 65 && d < 90))
      plant(plantFrames, 26.93 + rand() * 0.38, d < 23 ? 0.025 : 0.09, -d, 0.67 + rand() * 0.56);
  }
  // A shallow, stone-edged bed keeps the left-hand plants off the bare paving.
  const stone = new T.MeshStandardMaterial({ roughness: 0.89 });
  const planter = new T.InstancedMesh(box, stone, 5);
  const slabs = [
    [1.28, 0.22, 0.78, -5.94, 0.335, 1.72],
    [1.4, 0.28, 0.075, -5.94, 0.365, 2.14],
    [1.4, 0.28, 0.075, -5.94, 0.365, 1.3],
    [0.075, 0.28, 0.77, -6.6, 0.365, 1.72],
    [0.075, 0.28, 0.77, -5.28, 0.365, 1.72],
  ];
  slabs.forEach(([w, h, d, x, y, z], i) => {
    planter.setMatrixAt(i, matrix.makeScale(w, h, d).setPosition(x, y, z));
    planter.setColorAt(i, new T.Color(i === 0 ? 0x372923 : 0xa39885));
  });
  planter.castShadow = planter.receiveShadow = true;
  gate.add(planter);
  for (let i = 0; i < 11; i++)
    plant(entrance, -5.52 - rand() * 0.79, 0.438, 1.56 + rand() * 0.43, 1.12 + rand() * 0.69);
  plant(entrance, 7.05, 0.908, 1.6, 1.53);
  const bed = (list: T.Matrix4[], parent: T.Group) => {
    const obj = new T.InstancedMesh(rosette, leaf, list.length);
    list.forEach((m, i) => obj.setMatrixAt(i, m));
    obj.receiveShadow = obj.castShadow = true;
    parent.add(obj);
    return obj;
  };
  const verge = bed(plantFrames, paths),
    pots = bed(entrance, gate);

  const leafGeo = new T.BufferGeometry();
  leafGeo.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      [-0.5, 0, 0, -0.13, 0.047, 0.21, 0.5, 0.086, 0.017, -0.13, 0.018, -0.21, -0.035, 0.102, 0],
      3,
    ),
  );
  leafGeo.setIndex([0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4]);
  leafGeo.computeVertexNormals();
  const dry = new T.MeshLambertMaterial({ side: T.DoubleSide });
  const fall = new T.InstancedMesh(leafGeo, dry, 485);
  const palette = [0x98603a, 0x57381f, 0x947435, 0x836231, 0xb18435, 0xc19a4f];
  for (let i = 0; i < fall.count; i++) {
    const near = i < 140;
    const z = near ? 6.5 - rand() * 12.45 : -7.4 - rand() * 88;
    const side = rand() < 0.5 ? -1 : 1;
    const x = 33.2 + side * (3.77 - Math.pow(rand(), 4) * 3.6);
    dummy.position.set(x, near ? 0.248 : 0.184, z);
    dummy.rotation.set(0, rand() * 6.28, 0);
    dummy.scale.setScalar(0.046 + rand() * 0.112);
    dummy.updateMatrix();
    fall.setMatrixAt(i, dummy.matrix);
    fall.setColorAt(i, new T.Color(palette[i % palette.length]));
  }
  fall.receiveShadow = true;
  paths.add(fall);
  for (const mesh of [planter, verge, pots, fall]) mesh.raycast = () => {};
  return {
    gate,
    paths,
    dispose() {
      for (const res of [planter, stone, box, rosette, leaf, verge, pots, leafGeo, dry, fall]) res.dispose();
    },
  };
}
