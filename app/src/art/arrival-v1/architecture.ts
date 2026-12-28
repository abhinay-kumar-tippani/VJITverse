import * as T from 'three';
import { facadeBoxes } from '../../pilot-plaza';
import { random } from './surfaces';

// Derive slim window surrounds from the shipped R8 pane boxes above walking level.
// Keeps exactly 5 instanced frame pieces per window (left, right, head, soffit, projecting sill).
export function windowReturns(root: T.Object3D) {
  const panes = facadeBoxes(root, /^R8____Facade____(Ground_[356]|G_\+_1_[356]|G_\+_2_[467])$/);
  const pieces: T.Matrix4[] = [];
  const add = (x: number, y: number, z: number, w: number, h: number, d: number) =>
    pieces.push(new T.Matrix4().makeScale(w, h, d).setPosition(x, y, z));
  for (const box of panes) {
    const p = box.getCenter(new T.Vector3());
    const size = box.getSize(new T.Vector3());
    if (size.y < 1.4 || size.y > 1.8 || Math.min(size.x, size.z) > 0.1) continue;
    const alongX = size.x > size.z;
    const width = Math.max(size.x, size.z);
    if (width < 1.8 || width > 2.1) continue;
    const face = Math.sign(alongX ? p.z : p.x);
    const frame = (u: number, v: number, w: number, h: number, d: number, offset: number) => {
      if (alongX) add(p.x + u, p.y + v, p.z + face * offset, w, h, d);
      else add(p.x + face * offset, p.y + v, p.z + u, d, h, w);
    };
    for (const side of [-1, 1]) {
      // Slightly deeper jamb & head reveal for authentic architectural shadow line.
      frame(side * (width / 2 + 0.025), 0, 0.06, size.y + 0.12, 0.21, 0.095);
      frame(0, side * (size.y / 2 + 0.026), width + 0.02, 0.065, 0.215, 0.095);
    }
    // Dripping sill lip extending slightly beyond jambs.
    frame(0, -size.y / 2 - 0.072, width + 0.24, 0.058, 0.26, 0.115);
  }
  const frames = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshStandardMaterial({
      color: 0xe3e1d6,
      roughness: 0.72,
      metalness: 0.05,
    }),
    pieces.length,
  );
  pieces.forEach((matrix, i) => frames.setMatrixAt(i, matrix));
  frames.castShadow = frames.receiveShadow = true;
  frames.name = 'Arrival / recessed trim';
  return frames;
}

// Slim painted-aluminum mullions & subtle security grille bars matching V03-S002.jpg.
export function windowMullions(root: T.Object3D) {
  const panes = facadeBoxes(root, /^R8____Facade____(Ground_[356]|G_\+_1_[356]|G_\+_2_[467])$/);
  const pieces: T.Matrix4[] = [];
  const add = (x: number, y: number, z: number, w: number, h: number, d: number) =>
    pieces.push(new T.Matrix4().makeScale(w, h, d).setPosition(x, y, z));
  for (const box of panes) {
    const p = box.getCenter(new T.Vector3());
    const size = box.getSize(new T.Vector3());
    if (size.y < 1.4 || size.y > 1.8 || Math.min(size.x, size.z) > 0.1) continue;
    const alongX = size.x > size.z;
    const width = Math.max(size.x, size.z);
    if (width < 1.8 || width > 2.1) continue;
    const face = Math.sign(alongX ? p.z : p.x);
    const bar = (u: number, v: number, w: number, h: number, d: number, offset: number) => {
      if (alongX) add(p.x + u, p.y + v, p.z + face * offset, w, h, d);
      else add(p.x + face * offset, p.y + v, p.z + u, d, h, w);
    };
    // Centre vertical divider + transom bar.
    bar(0, 0, 0.042, size.y, 0.055, 0.045);
    bar(0, size.y * 0.16, width, 0.036, 0.048, 0.042);
    // Subtle dark-painted security grille horizontals (authentic Hyderabad college detail).
    for (const frac of [-0.34, -0.14, 0.36]) {
      bar(0, size.y * frac, width, 0.014, 0.018, 0.024);
    }
  }
  const mesh = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshStandardMaterial({
      color: 0xd0d2cb,
      roughness: 0.44,
      metalness: 0.32,
    }),
    pieces.length,
  );
  pieces.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.name = 'Arrival / window mullions';
  return mesh;
}

// Smooth architectural glazing: positive mip bias removes pixel staircases completely,
// adds realistic Schlick Fresnel sky/tree bounce + subtle cool recessed interior depth.
export function glazing(target: T.WebGLCubeRenderTarget) {
  const mat = new T.MeshStandardMaterial({
    color: 0x1a282e,
    roughness: 0.2,
    metalness: 0.12,
  });
  mat.name = 'Arrival / shaded glazing';
  mat.customProgramCacheKey = () => 'vj-arrival-glass-v2';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.arrivalView = { value: target.texture };
    shader.vertexShader =
      'varying vec3 vVjGPos;\n' +
      shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        [
          '#include <worldpos_vertex>',
          'vec4 vjGp = modelMatrix * vec4( transformed, 1.0 );',
          'vVjGPos = vjGp.xyz;',
        ].join('\n'),
      );
    shader.fragmentShader =
      'uniform samplerCube arrivalView;\nvarying vec3 vVjGPos;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        [
          'vec3 vjRay = normalize(vViewPosition);',
          'vec3 vjN = normalize(normal);',
          'vec3 vjRefl = inverseTransformDirection(reflect(-vjRay, vjN), viewMatrix);',
          'float vjNdv = max(0.0, dot(vjRay, vjN));',
          'float vjFres = 0.06 + 0.62 * pow(1.0 - vjNdv, 3.6);',
          // Positive mip LOD (+2.1) blends smoothly across the cube face for realistic architectural glass sheen.
          'vec3 vjEnvA = textureCube(arrivalView, vjRefl, 2.0).rgb;',
          'vec3 vjEnvB = textureCube(arrivalView, vjRefl, 3.2).rgb;',
          'vec3 vjEnv = mix(vjEnvA, vjEnvB, 0.45);',
          // Subtle recessed interior blind/ceiling tone variation keyed to height (no flat dead black panes).
          'float vjLocalY = fract((vVjGPos.y - 1.25) / 3.7);',
          'float vjBlind = 0.045 * smoothstep(0.42, 0.72, vjLocalY) * (0.65 + 0.35 * sin(vVjGPos.y * 28.0));',
          'vec3 vjInterior = vec3(0.055, 0.075, 0.085) + vec3(0.11, 0.13, 0.14) * vjBlind;',
          'vec3 vjSkyHint = vec3(0.58, 0.74, 0.88) * smoothstep(-0.1, 0.65, vjRefl.y) * 0.24;',
          'outgoingLight = mix(outgoingLight * 0.45 + vjInterior, (vjEnv * 0.85 + vjSkyHint) * vec3(0.84, 0.93, 1.0), vjFres * 0.92 + 0.14);',
          '#include <opaque_fragment>',
        ].join('\n'),
      );
  };
  return mat;
}

// Crisp Hyderabad morning sky dome (512x256, ~5x faster than Codex's 1024x384 loop)
// with sunlit wispy clouds, solar glow matching sun direction, and grounded warm horizon haze.
export function daylightSky(sunDir = new T.Vector3(0.68, 0.63, 0.36).normalize()) {
  const W = 512;
  const H = 256;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const pixels = ctx.createImageData(W, H);
  const rand = random(214);
  const mkGrid = (n: number) => Float32Array.from({ length: n * n }, () => rand() - 0.5);
  const g1 = mkGrid(10);
  const g2 = mkGrid(28);
  const g3 = mkGrid(64);
  const sample = (grid: Float32Array, n: number, u: number, v: number) => {
    const fu = u * n;
    const fv = v * n;
    const ix = Math.floor(fu);
    const iy = Math.floor(fv);
    let a = fu - ix;
    let b = fv - iy;
    a = a * a * (3 - 2 * a);
    b = b * b * (3 - 2 * b);
    const x0 = ((ix % n) + n) % n;
    const x1 = (x0 + 1) % n;
    const y0 = (((iy % n) + n) % n) * n;
    const y1 = (((iy + 1) % n + n) % n) * n;
    const v0 = grid[x0 + y0] + (grid[x1 + y0] - grid[x0 + y0]) * a;
    const v1 = grid[x0 + y1] + (grid[x1 + y1] - grid[x0 + y1]) * a;
    return v0 + (v1 - v0) * b;
  };

  for (let y = 0; y < H; y++) {
    const phi = (y / (H - 1)) * Math.PI;
    const sinP = Math.sin(phi);
    const cosP = Math.cos(phi); // +1 zenith, 0 horizon, -1 nadir
    const vUp = Math.max(0, cosP);
    const t = Math.pow(vUp, 0.58);
    // Zenith cerulean -> mid sky bright blue -> soft luminous pale horizon
    const skyR = 222 - 144 * t;
    const skyG = 232 - 80 * t;
    const skyB = 238 - 18 * t;
    // Below horizon: soft muted Hyderabad sage-earth haze (prevents glaring white drop-off).
    const downT = Math.min(1, Math.max(0, -cosP) * 5.0);
    const hR = skyR + (186 - skyR) * downT;
    const hG = skyG + (188 - skyG) * downT;
    const hB = skyB + (172 - skyB) * downT;

    for (let x = 0; x < W; x++) {
      const u = x / W;
      const theta = u * Math.PI * 2;
      // Match Three.js SphereGeometry BackSide equirectangular direction.
      const dx = -Math.cos(theta) * sinP;
      const dy = cosP;
      const dz = Math.sin(theta) * sinP;
      const sDot = Math.max(0, dx * sunDir.x + dy * sunDir.y + dz * sunDir.z);
      const sunHalo = Math.pow(sDot, 12) * 32 + Math.pow(sDot, 140) * 95;

      let r = hR + sunHalo * 1.0;
      let g = hG + sunHalo * 0.9;
      let b = hB + sunHalo * 0.68;

      if (vUp > 0.015) {
        const w = vUp * 1.2;
        // Integer horizontal frequencies (1, 2, 4) eliminate any u=0/u=1 vertical seam on the sky dome!
        const c =
          sample(g1, 10, u, w) +
          0.5 * sample(g2, 28, u * 2.0, w * 1.3) +
          0.25 * sample(g3, 64, u * 4.0, w * 2.0);
        const mask = Math.min(1, Math.max(0, c - 0.09) * 2.05) * Math.min(1, vUp * 5.2) * (1 - Math.pow(vUp, 4.0) * 0.55);
        // Warm sunlit tops, slightly cooler underside.
        const sunSide = 0.68 + 0.32 * sDot;
        const cR = 236 + 19 * sunSide;
        const cG = 238 + 14 * sunSide;
        const cB = 242 + 6 * sunSide;
        r += (cR - r) * mask * 0.82;
        g += (cG - g) * mask * 0.82;
        b += (cB - b) * mask * 0.82;
      }

      const o = 4 * (x + y * W);
      pixels.data[o] = r < 0 ? 0 : r > 255 ? 255 : r;
      pixels.data[o + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
      pixels.data[o + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
      pixels.data[o + 3] = 255;
    }
  }
  ctx.putImageData(pixels, 0, 0);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.wrapS = T.RepeatWrapping;
  texture.wrapT = T.ClampToEdgeWrapping;
  texture.mapping = T.EquirectangularReflectionMapping;
  const sky = new T.Mesh(
    new T.SphereGeometry(570, 40, 24),
    new T.MeshBasicMaterial({
      side: T.BackSide,
      map: texture,
      toneMapped: false,
      depthWrite: false,
      fog: false,
    }),
  );
  sky.name = 'Arrival / morning sky';
  sky.renderOrder = -20;
  return sky;
}

// Continuous neutral earth/horizon skirt strictly OUTSIDE the display plinth edge
// (non-colliding, never added to groundMeshes) so reverse/avenue/approach views
// dissolve naturally into distant haze without inventing off-campus roads or buildings.
export function horizonSkirt() {
  const N = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = N;
  const ctx = canvas.getContext('2d')!;
  const rand = random(909);
  ctx.fillStyle = '#c4cab6';
  ctx.fillRect(0, 0, N, N);
  for (let i = 0; i < 160; i++) {
    const x = rand() * N;
    const y = rand() * N;
    const r = 10 + rand() * 26;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, i % 3 === 0 ? 'rgba(212,202,182,0.22)' : 'rgba(156,170,136,0.18)');
    g.addColorStop(1, 'rgba(196,202,182,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.repeat.set(32, 32);

  const geo = new T.CircleGeometry(565, 48);
  geo.rotateX(-Math.PI / 2);
  const mat = new T.MeshBasicMaterial({
    map,
    color: 0xd5dac8,
    fog: true,
    depthWrite: true,
  });
  const mesh = new T.Mesh(geo, mat);
  // Sit just below BASE sage ground (-0.08..-0.12) and outside plinth clipping so BASE curbs stay crisp.
  mesh.position.set(28, -0.14, -140);
  mesh.receiveShadow = false;
  mesh.castShadow = false;
  mesh.name = 'Arrival / horizon skirt';
  return mesh;
}
