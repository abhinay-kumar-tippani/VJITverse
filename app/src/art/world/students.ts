import * as T from 'three';
import { localToWorldXZ } from '../../campus';
import type { GroundSampler } from '../../collision';

// Closed paths on the paved strips. The small arcs at the ends let a person
// turn without reversing velocity in one frame. No new destinations or colliders.
export const promenades = [
  [28.47, -10, -50, 0.23],
  [30.1, -2, -93, 0.37],
  [36.15, -3, -90, 0.36],
  [-0.2, -111, -150, 0.44],
  [-12.62, -201, -227, 0.34],
  [15.88, -281, -290, 0.36],
] as const;

export function promenadePose(route: readonly number[], distance: number) {
  const [x, z, end, r] = route;
  const length = z - end;
  const arc = Math.PI * r;
  const period = 2 * (length + arc);
  const t = ((distance % period) + period) % period;
  if (t < length) return { x: x - r, z: z - t, angle: Math.PI };
  if (t < length + arc) {
    const a = (t - length) / r;
    return { x: x - r * Math.cos(a), z: end - r * Math.sin(a), angle: Math.PI - a };
  }
  if (t < length * 2 + arc) return { x: x + r, z: end + t - length - arc, angle: 0 };
  const a = (t - length * 2 - arc) / r;
  return { x: x + r * Math.cos(a), z: z + r * Math.sin(a), angle: -a };
}

// One mesh per moving part, instanced over the whole group. The geometry is
// assembled from elliptical cross sections with independent fabric/skin colours.
type Ring = [y: number, halfWidth: number, depth: number, centreZ?: number];
function part(build: (shape: (color: number, rings: Ring[], x?: number) => void) => void) {
  const pos: number[] = [],
    rgb: number[] = [],
    idx: number[] = [];
  const n = 10;
  build((hex, rings, x = 0) => {
    const base = pos.length / 3,
      color = new T.Color(hex);
    for (let row = 0; row < rings.length; row++) {
      const [y, w, d, z = 0] = rings[row];
      for (let j = 0; j < n; j++) {
        const a = (j * 2 * Math.PI) / n;
        pos.push(x + Math.sin(a) * w, y, z + Math.cos(a) * d);
        const shade = row === 0 ? 0.62 : 1;
        rgb.push(color.r * shade, color.g * shade, color.b * shade);
        if (row) {
          const k = base + (row - 1) * n + j,
            l = base + (row - 1) * n + ((j + 1) % n);
          idx.push(k, l, k + n, l, l + n, k + n);
        }
      }
    }
    for (let j = 1; j < n - 1; j++) {
      const top = base + (rings.length - 1) * n;
      idx.push(base, base + j + 1, base + j, top, top + j, top + j + 1);
    }
  });
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

const visitors = [
  // route, distance along loop, scale, metres per second, shirt
  [0, 2.1, 0.99, 1.27, 0xf2f0ed],
  [1, 10.36, 0.98, 1.28, 0x52192a],
  [0, 31.5, 1.03, 1.34, 0x355971],
  [2, 120.4, 0.96, 1.15, 0xf0ebdb],
  [1, 59.7, 1.01, 1.18, 0x366c72],
  [2, 31.2, 1, 1.32, 0x847051],
  [3, 5.8, 1.04, 1.21, 0x672d36],
  [3, 43.4, 0.95, 1.16, 0xa3bad4],
  [4, 16.7, 1, 1.25, 0x909a71],
  [4, 35, 0.96, 1.09, 0xe4d7c6],
  [5, 3.5, 0.97, 1.14, 0xa7513b],
] as const;

// Transform the paths, never the people. Walking speed and stride stay in metres.
export function campusPromenades(path: T.Object3D) {
  return promenades.map(([x, z, end, r]) => {
    const [wx, wz] = localToWorldXZ(path, x, z);
    return [wx, wz, localToWorldXZ(path, x, end)[1], r * path.scale.x] as const;
  });
}

export function makeStudents(ground: GroundSampler, pathRoot?: T.Object3D) {
  const routes = pathRoot ? campusPromenades(pathRoot) : promenades;
  const group = new T.Group();
  group.name = 'Campus / pedestrians';
  const cloth = new T.MeshLambertMaterial({ vertexColors: true });
  const meshes: T.InstancedMesh[] = [];
  function batch(geo: T.BufferGeometry, count = 1, mat: T.Material = cloth) {
    const mesh = new T.InstancedMesh(geo, mat, count * visitors.length);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.raycast = () => {};
    group.add(mesh);
    meshes.push(mesh);
    return mesh;
  }
  const shirt = batch(
    part((draw) => {
      draw(0xffffff, [
        [-0.04, 0.169, 0.116],
        [0.04, 0.16, 0.115],
        [0.16, 0.15, 0.102, 0.012],
        [0.33, 0.189, 0.118, 0.02],
        [0.443, 0.202, 0.1, 0.024],
        [0.505, 0.085, 0.084, 0.025],
      ]);
      draw(0xd8d7d2, [
        [0.47, 0.105, 0.085, 0.02],
        [0.52, 0.08, 0.078, 0.02],
      ]);
      for (const s of [-1, 1])
        draw(
          0x242b33,
          [
            [0.048, 0.02, 0.016, 0.06],
            [0.26, 0.023, 0.021, 0.107],
            [0.455, 0.025, 0.026, 0.091],
            [0.493, 0.024, 0.025, 0.01],
          ],
          s * 0.112,
        );
    }),
  );
  const bag = batch(
    part((draw) => {
      draw(0x272b30, [
        [0.026, 0.109, 0.058, -0.16],
        [0.065, 0.155, 0.08, -0.16],
        [0.366, 0.15, 0.082, -0.142],
        [0.452, 0.102, 0.073, -0.12],
        [0.478, 0.06, 0.037, -0.115],
      ]);
      draw(0x394254, [
        [0.063, 0.108, 0.039, -0.225],
        [0.19, 0.125, 0.047, -0.227],
        [0.222, 0.094, 0.035, -0.222],
      ]);
      draw(0xb89c79, [
        [0.189, 0.036, 0.005, -0.272],
        [0.202, 0.036, 0.005, -0.272],
      ]);
    }),
  );
  const head = batch(
    part((draw) => {
      const skin = 0x9e6547;
      draw(skin, [
        [0.46, 0.063, 0.063, 0.025],
        [0.602, 0.061, 0.053, 0.03],
      ]);
      draw(skin, [
        [0.548, 0.036, 0.06, 0.067],
        [0.59, 0.075, 0.088, 0.056],
        [0.694, 0.093, 0.103, 0.041],
        [0.755, 0.076, 0.086, 0.035],
        [0.782, 0.04, 0.047, 0.03],
      ]);
      draw(0x201c19, [
        [0.641, 0.092, 0.065, 0.003],
        [0.706, 0.104, 0.115, 0.024],
        [0.768, 0.093, 0.1, 0.028],
        [0.8, 0.054, 0.06, 0.032],
        [0.807, 0.02, 0.022, 0.028],
      ]);
      for (const s of [-1, 1]) {
        draw(
          0x2e2019,
          [
            [0.648, 0.013, 0.004, 0.141],
            [0.656, 0.014, 0.004, 0.141],
          ],
          s * 0.032,
        );
        draw(
          skin,
          [
            [0.606, 0.008, 0.011, 0.034],
            [0.657, 0.014, 0.02, 0.036],
          ],
          s * 0.088,
        );
      }
      draw(skin, [
        [0.61, 0.015, 0.012, 0.144],
        [0.622, 0.014, 0.021, 0.143],
        [0.652, 0.007, 0.006, 0.142],
      ]);
    }),
  );
  const sleeve = batch(
    part((draw) =>
      draw(0xffffff, [
        [-0.238, 0.064, 0.067],
        [-0.095, 0.068, 0.08],
        [0.007, 0.064, 0.063],
        [0.041, 0.031, 0.034],
      ]),
    ),
    2,
  );
  const arm = batch(
    part((draw) => {
      draw(0x9d5c3c, [
        [-0.325, 0.026, 0.018, 0.071],
        [-0.286, 0.035, 0.046, 0.068],
        [-0.216, 0.027, 0.029, 0.055],
        [-0.05, 0.043, 0.046, 0.012],
        [0.087, 0.052, 0.054, 0],
      ]);
    }),
    2,
  );
  const thigh = batch(
    part((draw) =>
      draw(0xffffff, [
        [-0.459, 0.063, 0.064],
        [-0.29, 0.08, 0.078],
        [0, 0.094, 0.111],
        [0.049, 0.085, 0.106],
      ]),
    ),
    2,
  );
  const shin = batch(
    part((draw) =>
      draw(0xffffff, [
        [-0.424, 0.067, 0.068],
        [-0.352, 0.057, 0.065],
        [-0.157, 0.07, 0.077, -0.014],
        [0.028, 0.067, 0.072],
      ]),
    ),
    2,
  );
  const shoes = batch(
    part((draw) => {
      draw(0xddd8cb, [
        [-0.083, 0.068, 0.137, 0.05],
        [-0.058, 0.069, 0.14, 0.05],
      ]);
      draw(0x363537, [
        [-0.057, 0.071, 0.14, 0.05],
        [-0.015, 0.064, 0.123, 0.041],
        [0.029, 0.052, 0.061, 0],
      ]);
    }),
    2,
  );
  const shadowMat = new T.MeshBasicMaterial({
    transparent: true,
    depthWrite: false,
    color: 0x181311,
    opacity: 0.42,
  });
  const shadowGeo = new T.PlaneGeometry(1, 1);
  shadowGeo.rotateX(-Math.PI / 2);
  shadowMat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec2 localUv;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nlocalUv=uv;');
    shader.fragmentShader =
      'varying vec2 localUv;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        'diffuseColor.a*=1.-smoothstep(.08,.5,length(localUv-.5));\n#include <opaque_fragment>',
      );
  };
  const shade = batch(shadowGeo, 1, shadowMat);
  const transform = new T.Object3D(),
    local = new T.Object3D();
  const colour = new T.Color();
  const worldMatrix = new T.Matrix4();
  // Sample both directions of each loop, including its end caps, once.
  // The two sides of a kerb can have different heights.
  const heightProfiles = routes.map((route) => {
    const length = 2 * (route[1] - route[2] + Math.PI * route[3]);
    const count = Math.ceil(length / 0.75);
    const heights = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const { x, z } = promenadePose(route, (length * i) / count);
      heights[i] = ground(x, z) ?? 0;
    }
    return (distance: number) => {
      const index = ((distance % length) / length) * count;
      const i = Math.floor(index);
      return T.MathUtils.lerp(heights[i], heights[(i + 1) % count], index - i);
    };
  });
  const point = new T.Vector3();
  function update(seconds: number, camera: T.PerspectiveCamera) {
    let count = 0;
    for (let i = 0; i < visitors.length; i++) {
      const [path, initial, scale, speed, tint] = visitors[i];
      const dist = initial + seconds * speed;
      const route = routes[path];
      const { x, z, angle } = promenadePose(route, dist);
      point.set(x, 1, z);
      if (camera.position.distanceToSquared(point) > 115 * 115) continue;
      point.applyMatrix4(camera.matrixWorldInverse);
      if (point.z > 0 || Math.abs(point.x) > 2 - Math.tan((camera.fov * Math.PI) / 360) * camera.aspect * point.z)
        continue;
      const floor = heightProfiles[path](dist);
      if (floor > 0.4) continue;
      transform.position.set(x, floor, z);
      transform.rotation.y = angle;
      transform.scale.setScalar(scale);
      transform.updateMatrix();
      const phase = dist / (1.32 * scale) + i * 0.367;
      const pelvis = 0.92 - 0.023 * Math.cos(phase * Math.PI * 4);
      const yaw = 0.087 * Math.sin(phase * Math.PI * 2);
      const set = (mesh: T.InstancedMesh, slot: number, x: number, y: number, z: number, pitch = 0, turn = 0) => {
        local.position.set(x, y, z);
        local.rotation.set(pitch, turn, 0, 'YXZ');
        local.updateMatrix();
        mesh.setMatrixAt(slot, worldMatrix.multiplyMatrices(transform.matrix, local.matrix));
      };
      set(shirt, count, 0, pelvis, 0, 0.04, yaw);
      set(bag, count, 0, pelvis, 0, 0.04, yaw);
      set(head, count, 0, pelvis, 0.022, 0, -yaw * 0.6);
      shirt.setColorAt(count, colour.setHex(tint));
      shade.setMatrixAt(count, matrixFloor(x, floor + 0.011, z, angle));
      for (let side = 0; side < 2; side++) {
        const sign = side ? 1 : -1,
          slot = 2 * count + side;
        const cycle = (phase + 0.5 * side) % 1,
          u = (cycle - 0.5) * 2;
        const swing = Math.cos(cycle * Math.PI * 2);
        // Feet stay planted through the support phase, then clear the ground
        // on the return. Two equal-length bones solve hip, knee and ankle.
        const forward = cycle < 0.5 ? 0.33 - 1.32 * cycle : -0.33 + 0.66 * u * u * (3 - 2 * u);
        const lift = cycle < 0.5 ? 0 : 0.116 * Math.sin(u * Math.PI);
        const drop = pelvis - 0.083 - lift;
        const bend = Math.acos(Math.min(1, Math.hypot(drop, forward) / 0.89));
        const upper = Math.atan2(forward, drop) + bend;
        const knee = 0.445 * Math.sin(upper),
          kneeY = pelvis - 0.445 * Math.cos(upper);
        set(thigh, slot, sign * 0.082, pelvis, 0, -upper);
        set(shin, slot, sign * 0.082, kneeY, knee, Math.atan2(knee - forward, kneeY - 0.083 - lift));
        set(shoes, slot, sign * 0.082, 0.083 + lift, forward, lift * 0.92);
        const jeans = i === 1 ? 0xe5dccc : i % 3 === 0 ? 0x232e40 : i % 3 === 1 ? 0x333233 : 0x43556a;
        thigh.setColorAt(slot, colour.setHex(jeans));
        shin.setColorAt(slot, colour);
        const a = swing * 0.31;
        set(sleeve, slot, sign * 0.207, pelvis + 0.404, 0.035, a);
        sleeve.setColorAt(slot, colour.setHex(tint));
        set(arm, slot, sign * 0.22, pelvis + 0.404 - 0.29 * Math.cos(a), 0.035 - 0.29 * Math.sin(a), a - 0.19);
      }
      count++;
    }
    for (const batch of meshes) {
      batch.count = (batch.instanceMatrix.count / visitors.length) * count;
      batch.instanceMatrix.needsUpdate = true;
      if (batch.instanceColor) batch.instanceColor.needsUpdate = true;
    }
    return count;
  }
  const base = new T.Matrix4(),
    scale = new T.Matrix4().makeScale(0.88, 1, 1.34);
  function matrixFloor(x: number, y: number, z: number, angle: number) {
    return base.makeRotationY(angle).multiply(scale).setPosition(x, y, z);
  }
  return {
    group,
    update,
    dispose() {
      for (const mesh of meshes) {
        mesh.geometry.dispose();
        mesh.dispose();
      }
      cloth.dispose();
      shadowMat.dispose();
    },
  };
}
