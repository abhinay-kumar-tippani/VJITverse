import * as T from 'three';
import { field, random } from '../arrival-v1/surfaces';

export const settings = {
  day: {
    direction: [47, 110, -21],
    sun: 0xffe4b9,
    strength: 5.85,
    sky: 0xc6deff,
    ground: 0xb6a083,
    ambient: 1.28,
    fill: 0xfff1db,
    bounce: 1.48,
    exposure: 1.075,
    high: 0x327acc,
    haze: 0xf3e6cf,
    fog: 0xdcded6,
    density: 0.0049,
    clouds: 0.52,
  },
  gold: {
    direction: [57, 38, -91],
    sun: 0xffb267,
    strength: 5.2,
    sky: 0xb3ceef,
    ground: 0xcf9779,
    ambient: 1.04,
    fill: 0xffc197,
    bounce: 0.72,
    exposure: 1.08,
    high: 0x506ea2,
    haze: 0xffbf82,
    fog: 0xf4b481,
    density: 0.0073,
    clouds: 0.47,
  },
  rain: {
    direction: [64, 79, -72],
    sun: 0xfff0d5,
    strength: 1.75,
    sky: 0xc9e1fc,
    ground: 0x8e9aa0,
    ambient: 1.7,
    fill: 0xe1f1ff,
    bounce: 0.65,
    exposure: 0.99,
    high: 0x486a87,
    haze: 0xe8ece9,
    fog: 0xc2d2d7,
    density: 0.008,
    clouds: 0.3,
  },
} as const;
export type Weather = keyof typeof settings;

export function readWeather(value: string | null): Weather {
  return value === 'gold' || value === 'rain' ? value : 'day';
}

export function sunOffset(weather: Weather) {
  return new T.Vector3(...settings[weather].direction).normalize().multiplyScalar(142);
}

// One repeatable field, with unrelated octaves in the channels. Also used for road wear.
export function surfaceNoise() {
  const n = 256;
  const rand = random(5273);
  const layers = [4, 9, 19, 41, 77, 113].map((k) => field(k, rand));
  const pixels = new Uint8ClampedArray(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    const x = (i % n) / n,
      y = Math.floor(i / n) / n;
    const [a, b, c, d, e, f] = layers.map((fn) => fn(x, y));
    pixels[i * 4] = 128 + 255 * (a * 0.67 + b * 0.35 + c * 0.2 + d * 0.1 + e * 0.06 + f * 0.04);
    pixels[i * 4 + 1] = 128 + 240 * (c * 0.57 + d * 0.34 + e * 0.23 + f * 0.16);
    pixels[i * 4 + 2] = rand() * 255;
    pixels[i * 4 + 3] = 255;
  }
  const tex = new T.DataTexture(new Uint8Array(pixels.buffer), n, n);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.magFilter = T.LinearFilter;
  tex.minFilter = T.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

export function makeSky(noise: T.Texture) {
  const uniforms = {
    noiseMap: { value: noise },
    zenith: { value: new T.Color() },
    horizon: { value: new T.Color() },
    sunTint: { value: new T.Color() },
    sunDir: { value: new T.Vector3() },
    cover: { value: 0.5 },
    moisture: { value: 0 },
  };
  // Remove camera translation from the sky in all views, including cube cameras.
  const material = new T.ShaderMaterial({
    uniforms,
    side: T.BackSide,
    depthWrite: false,
    vertexShader: `
      varying vec3 ray;
      void main(){
        ray = position;
        gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.)).xyww;
      }`,
    fragmentShader: `
      varying vec3 ray;
      uniform vec3 zenith, horizon, sunTint, sunDir;
      uniform sampler2D noiseMap;
      uniform float cover, moisture;
      void main(){
        vec3 v = normalize(ray);
        float h = max(0., v.y);
        float mu = max(0., dot(v, sunDir));
        vec3 col = mix(horizon, zenith, 1. - exp(-3.55*h));
        vec2 uv = v.xz / (h + .085) * vec2(.235,.286) + vec2(.64,.28);
        vec2 warp = texture2D(noiseMap, uv * .48).rg - .5;
        uv += warp * .052;
        vec2 cloud = texture2D(noiseMap, uv).rg;
        vec2 detail = texture2D(noiseMap, uv.yx * 5.15).rg;
        float body = cloud.r + (cloud.g-.5)*.32 + (detail.x-.5)*.35 + (detail.y-.5)*.28;
        float density = smoothstep(cover, cover+.33, body) * smoothstep(.02,.23,h);
        float toSun = texture2D(noiseMap, uv + sunDir.xz * .026).r;
        float edge = clamp((body - toSun) * 2. + .48, 0., 1.);
        vec3 base = mix(vec3(.60,.70,.80), vec3(.15,.19,.26), moisture);
        vec3 cloudLight = mix(base * horizon, sunTint * (1.35 - moisture * .49), edge);
        col = mix(col, cloudLight, density * .86);
        float transmittance = 1. - density * .79;
        col += sunTint * (.22*pow(mu,7.) + .52*pow(mu,49.) + 1.65*pow(mu,680.)
               + 5.*smoothstep(.99989,.99997,mu)) * transmittance * (1.-moisture*.78);
        gl_FragColor = vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const dome = new T.Mesh(new T.SphereGeometry(1, 32, 18), material);
  dome.name = 'Campus / atmosphere';
  dome.frustumCulled = false;
  dome.renderOrder = 1000;
  return {
    dome,
    update(weather: Weather) {
      const profile = settings[weather];
      uniforms.sunDir.value.copy(sunOffset(weather)).normalize();
      uniforms.sunTint.value.setHex(profile.sun);
      uniforms.zenith.value.setHex(profile.high);
      uniforms.horizon.value.setHex(profile.haze);
      uniforms.cover.value = profile.clouds;
      uniforms.moisture.value = weather === 'rain' ? 1 : 0;
    },
    dispose() {
      material.dispose();
      dome.geometry.dispose();
    },
  };
}

// Layered, non-walkable scenery beyond the presentation slab. The irregular silhouette
// and changes of parallax hide the artificial edge without adding map destinations.
export function makeHorizon() {
  const canvas = document.createElement('canvas');
  const width = (canvas.width = 2048),
    height = (canvas.height = 384);
  const ctx = canvas.getContext('2d')!;
  const rand = random(79);
  ctx.fillStyle = '#666d51';
  ctx.fillRect(0, height * 0.8, width, height);
  for (let layer = 0; layer < 3; layer++) {
    for (let i = 0; i < 90; i++) {
      const x = rand() * width,
        y = 138 + 40 * layer + rand() * 65 + Math.sin(x * 0.015) * 35;
      const radius = 30 + rand() * 48;
      for (let j = 0; j < 16; j++) {
        const dx = (rand() - 0.5) * radius * 1.7,
          dy = (rand() - 0.46) * radius;
        const r = radius * (0.2 + 0.36 * rand());
        ctx.fillStyle =
          'hsl(' + (68 + 35 * rand()) + ', 20%, ' + (36 - layer * 6 + 8 * rand() - dy * 0.13) + '%)';
        for (const off of [-width, 0, width]) {
          const u = x + dx + off;
          if (u < -r * 1.3 || u > width + r * 1.3) continue;
          ctx.beginPath();
          ctx.arc(u, y + dy, r, 0, Math.PI * 2);
          ctx.fill();
          if (j === 0) ctx.fillRect(u - 4, y + dy, 8, height);
          for (let k = 0; k < 48; k++) {
            const a = k * 0.131,
              rr = r * (0.91 + rand() * 0.19);
            ctx.beginPath();
            ctx.arc(u + rr * Math.cos(a), y + dy + rr * Math.sin(a), 1 + rand() * 2.7, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = T.RepeatWrapping;
  const points: number[] = [],
    uvs: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const bands = [
    [77, 15, 0xb7bda4],
    [140, 36, 0xd1d8dd],
    [210, 67, 0xe0ded3],
  ];
  for (const [gap, tall, tint] of bands) {
    const x0 = -163 - gap,
      x1 = 49 + gap,
      z0 = -391 - gap,
      z1 = 11 + gap;
    const corners = [
      [x0, z0],
      [x1, z0],
      [x1, z1],
      [x0, z1],
      [x0, z0],
    ];
    const rgb = new T.Color(tint);
    for (let i = 1; i < corners.length; i++) {
      const [x, z] = corners[i - 1],
        [xx, zz] = corners[i];
      const start = points.length / 3;
      const repeat = Math.ceil(Math.hypot(xx - x, zz - z) / (tall * 5));
      const offset = rand();
      points.push(x, -1, z, xx, -1, zz, xx, tall, zz, x, tall, z);
      uvs.push(offset, 0, offset + repeat, 0, offset + repeat, 1, offset, 1);
      for (let j = 0; j < 4; j++) colors.push(rgb.r, rgb.g, rgb.b);
      indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  const mat = new T.MeshBasicMaterial({ map, side: T.DoubleSide, alphaTest: 0.35, vertexColors: true });
  const mesh = new T.Mesh(geo, mat);
  mesh.name = 'Campus / distant treeline';
  return {
    mesh,
    dispose() {
      geo.dispose();
      mat.dispose();
      map.dispose();
    },
  };
}
