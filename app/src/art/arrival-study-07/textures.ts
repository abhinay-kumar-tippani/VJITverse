import * as T from 'three';
import { random } from '../arrival-v1/surfaces';

export type StudyTile = {
  size: number;
  material: T.MeshStandardMaterial;
  dispose: () => void;
};

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

function bakeOctave(N: number, freq: number, rand: () => number, out: Float32Array, weight: number) {
  const lat = Float32Array.from({ length: freq * freq }, () => rand() - 0.5);
  const invN = freq / N;
  const x0Arr = new Int32Array(N);
  const x1Arr = new Int32Array(N);
  const axArr = new Float32Array(N);
  for (let x = 0; x < N; x++) {
    const fx = x * invN;
    const ix = fx | 0;
    const f = fx - ix;
    x0Arr[x] = ix % freq;
    x1Arr[x] = (ix + 1) % freq;
    axArr[x] = f * f * (3 - 2 * f);
  }
  for (let y = 0; y < N; y++) {
    const fy = y * invN;
    const iy = fy | 0;
    const fb = fy - iy;
    const b = fb * fb * (3 - 2 * fb);
    const y0 = (iy % freq) * freq;
    const y1 = ((iy + 1) % freq) * freq;
    const row = y * N;
    for (let x = 0; x < N; x++) {
      const a = axArr[x];
      const v0 = lat[x0Arr[x] + y0] + (lat[x1Arr[x] + y0] - lat[x0Arr[x] + y0]) * a;
      const v1 = lat[x0Arr[x] + y1] + (lat[x1Arr[x] + y1] - lat[x0Arr[x] + y1]) * a;
      out[row + x] += (v0 + (v1 - v0) * b) * weight;
    }
  }
}

/**
 * Reuse arrival-v1's single macro shader key (`vj-arrival-macro-v3`) with subtle warm-dry
 * Hyderabad daylight tuning — zero extra ANGLE D3D11 shader compiles!
 */
function attachMacro(mat: T.MeshStandardMaterial, mode: number) {
  if (mode <= 0) return;
  mat.customProgramCacheKey = () => 'vj-arrival-macro-v3';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uMacroMode = { value: mode };
    shader.vertexShader =
      'varying vec3 vVjWp;\n' +
      shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        [
          '#include <worldpos_vertex>',
          'vec4 vjWp = vec4( transformed, 1.0 );',
          '#ifdef USE_INSTANCING',
          '  vjWp = instanceMatrix * vjWp;',
          '#endif',
          'vjWp = modelMatrix * vjWp;',
          'vVjWp = vjWp.xyz;',
        ].join('\n'),
      );
    shader.fragmentShader =
      'uniform float uMacroMode;\nvarying vec3 vVjWp;\n' +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          [
            '#include <map_fragment>',
            'if (uMacroMode > 0.5 && uMacroMode < 1.5) {',
            '  float wMacro = sin(vVjWp.x * 0.31 + vVjWp.z * 0.13) * 0.5 + sin(vVjWp.z * 0.075 - vVjWp.x * 0.17) * 0.5;',
            '  float dLane = abs(vVjWp.x - 34.6);',
            '  float track = clamp((exp(-pow((dLane - 1.55) / 0.78, 2.0)) + exp(-pow((dLane - 3.35) / 0.9, 2.0)) * 0.42) * smoothstep(28.0, 30.0, vVjWp.x) * (1.0 - smoothstep(39.4, 40.6, vVjWp.x)), 0.0, 1.0);',
            '  float gutter = smoothstep(3.9, 5.2, dLane) * (1.0 - smoothstep(5.4, 6.2, dLane));',
            '  diffuseColor.rgb *= (0.97 + wMacro * 0.075);',
            '  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.88, track * 0.42);',
            '  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.56, 0.50, 0.41), gutter * 0.42);',
            '} else if (uMacroMode < 2.5) {',
            '  float wB = sin(vVjWp.x * 0.21 + vVjWp.z * 0.17) * sin(vVjWp.y * 0.33 + vVjWp.z * 0.09);',
            '  float baseAo = mix(0.84, 1.0, smoothstep(0.0, 0.72, vVjWp.y));',
            '  float eaveAo = mix(1.0, 0.92, smoothstep(10.5, 11.4, vVjWp.y) * step(vVjWp.y, 12.0));',
            '  diffuseColor.rgb *= (0.98 + wB * 0.032) * baseAo * eaveAo;',
            '} else if (uMacroMode < 3.5) {',
            '  float g1 = sin(vVjWp.x * 0.23 + vVjWp.z * 0.18) * 0.5 + 0.5;',
            '  float g2 = sin(vVjWp.x * 0.67 - vVjWp.z * 0.52 + 1.7) * 0.5 + 0.5;',
            '  diffuseColor.rgb *= mix(vec3(0.84, 0.93, 0.83), vec3(1.04, 1.02, 0.82), g1 * 0.65 + g2 * 0.35);',
            '} else if (uMacroMode < 4.5) {',
            '  float s1 = sin(vVjWp.x * 0.28 + vVjWp.z * 0.22) * 0.5 + sin(vVjWp.z * 0.13 - vVjWp.x * 0.31) * 0.5;',
            '  float rut = exp(-pow((abs(vVjWp.x - 33.2) - 1.6) / 1.1, 2.0));',
            '  diffuseColor.rgb *= (0.96 + s1 * 0.075) * (1.0 - rut * 0.05);',
            '} else if (uMacroMode < 5.5) {',
            '  float s1 = sin(vVjWp.x * 0.28 + vVjWp.z * 0.22) * 0.5 + sin(vVjWp.z * 0.13 - vVjWp.x * 0.31) * 0.5;',
            '  diffuseColor.rgb *= (0.97 + s1 * 0.045);',
            '} else {',
            '  float wG = sin(vVjWp.x * 0.72 + vVjWp.y * 0.36) * cos(vVjWp.z * 0.64 + vVjWp.y * 0.52);',
            '  diffuseColor.rgb *= (0.98 + wG * 0.032) * mix(0.92, 1.0, smoothstep(0.0, 0.52, vVjWp.y));',
            '}',
          ].join('\n'),
        )
        .replace(
          '#include <roughnessmap_fragment>',
          [
            '#include <roughnessmap_fragment>',
            'if (uMacroMode > 0.5 && uMacroMode < 1.5) {',
            '  float dR = abs(vVjWp.x - 34.6);',
            '  float tR = exp(-pow((dR - 1.55) / 0.78, 2.0)) * smoothstep(28.0, 30.0, vVjWp.x) * (1.0 - smoothstep(39.4, 40.6, vVjWp.x));',
            '  roughnessFactor = clamp(roughnessFactor - tR * 0.12, 0.68, 0.99);',
            '}',
          ].join('\n'),
        );
  };
}

export type StudyKind =
  | 'granitePale'
  | 'graniteTrim'
  | 'steelPainted'
  | 'asphaltDry'
  | 'vergeStone'
  | 'footpathSoft'
  | 'paversWarm'
  | 'kerbYellowWorn'
  | 'kerbBlackWorn'
  | 'plasterWarm'
  | 'latticeCream'
  | 'soilApron';

const SPECS: Record<StudyKind, [size: number, hex: number, rough: number, normAmp: number, metal: number, mode: number, N: number]> = {
  // Bright pale silver-grey speckled granite matching V04-S003.jpg (whisper-subtle hairline joints).
  granitePale: [2.6, 0xc3c6c9, 0.62, 0.22, 0.05, 6, 256],
  graniteTrim: [2.6, 0xb0b5ba, 0.56, 0.22, 0.06, 6, 256],
  // Cool matte-satin painted steel bars matching V04-S003.jpg (not heavy dark black!).
  steelPainted: [1.4, 0x8a959f, 0.5, 0.12, 0.34, 0, 128],
  // Sun-baked dry dusty warm-grey tarmac matching V04-S004.jpg / V03-S001.jpg.
  asphaltDry: [4.6, 0x878177, 0.94, 0.38, 0.0, 1, 256],
  // Clean pale warm-concrete road verge border (eliminates harsh black/white checkerboard!).
  vergeStone: [2.4, 0xbeb9af, 0.9, 0.24, 0.0, 5, 128],
  // Softer weathered alternating square footpath tiles matching V04-S004.jpg.
  footpathSoft: [2.0, 0xbab6ad, 0.88, 0.24, 0.0, 5, 256],
  // Sunlit cream-tan running-bond entrance threshold pavers.
  paversWarm: [3.2, 0xcfc1aa, 0.88, 0.3, 0.0, 5, 256],
  // Weathered matte yellow & charcoal kerb paint matching V04-S004.jpg.
  kerbYellowWorn: [2.2, 0xd4a93a, 0.9, 0.26, 0.0, 0, 128],
  kerbBlackWorn: [2.2, 0x454648, 0.92, 0.26, 0.0, 0, 128],
  // Clean warm limewash plaster for A Block & gatehouse.
  plasterWarm: [3.4, 0xf2ede3, 0.91, 0.13, 0.0, 2, 256],
  // Warm cream open-lattice steel matching V04-S003.jpg.
  latticeCream: [2.0, 0xf0e6ce, 0.48, 0.08, 0.14, 0, 128],
  // Dusty sandy apron around gate base.
  soilApron: [4.2, 0xcbb092, 0.96, 0.22, 0.0, 4, 256],
};

export function createStudyTile(kind: StudyKind): StudyTile {
  const [size, hex, roughness, normalAmp, metalness, mode, N] = SPECS[kind];
  const rand = random(911 + hex + N);
  const count = N * N;
  const coarse = new Float32Array(count);
  const med = new Float32Array(count);
  const grit = new Float32Array(count);
  bakeOctave(N, 6, rand, coarse, 1.0);
  bakeOctave(N, 18, rand, med, 1.0);
  bakeOctave(N, N >= 256 ? 64 : 32, rand, grit, 1.0);

  const height = new Float32Array(count);
  const rgb = new Uint8ClampedArray(count * 4);
  const norm = new Uint8ClampedArray(count * 4);
  const rough = new Uint8ClampedArray(count * 4);
  const rb = (hex >> 16) & 255;
  const gb = (hex >> 8) & 255;
  const bb = hex & 255;

  for (let y = 0; y < N; y++) {
    const v = y / N;
    const row = y * N;
    for (let x = 0; x < N; x++) {
      const i = row + x;
      const u = x / N;
      const b = coarse[i];
      const m = med[i];
      const f = grit[i];
      const g = rand() - 0.5;
      let dr = b * 8 + m * 6 + f * 5 + g * 8;
      let dg = dr;
      let db = dr * 0.95;
      let h = f * 0.3 + g * 0.5;
      let rf = roughness - 0.04 * m - 0.03 * g;

      if (kind === 'granitePale' || kind === 'graniteTrim') {
        const py = v * 4.0;
        const pRow = Math.floor(py);
        const px = u * 2.0 + (pRow % 2) * 0.5;
        const fx = Math.abs(px - Math.round(px));
        const fy = Math.abs(py - Math.round(py));
        const seam = Math.min(fx * 2.0, fy);
        // Whisper-subtle hairline joint (real granite cladding, not heavy dark mortar blocks!).
        const joint = seam < 0.011 ? 1.0 - seam / 0.011 : 0.0;
        const pHash = Math.sin((Math.floor(px) * 12.9898 + pRow * 78.233) * 1.13) * 43758.5453;
        const pTone = ((pHash - Math.floor(pHash)) - 0.5) * 9;
        const fleck = rand() < 0.11 ? (rand() < 0.52 ? 18 : -22) : 0;
        const d = pTone + b * 7 + m * 6 + f * 10 + g * 18 + fleck - joint * 11;
        dr = d;
        dg = d;
        db = d * 1.01;
        h = f * 0.18 + g * 0.24 - joint * 0.85;
        rf = roughness + joint * 0.16 - (fleck > 0 ? 0.05 : 0);
      } else if (kind === 'asphaltDry') {
        // Dry sun-baked aggregate tarmac with soft dust blotches (no artificial wet gloss).
        const dust = Math.max(0, b + 0.15) * 26;
        const spark = rand() < 0.08 ? (rand() < 0.58 ? 20 : -22) : 0;
        const d = b * 12 + m * 9 + f * 15 + g * 34 + spark;
        dr = d + dust * 0.85;
        dg = d + dust * 0.65;
        db = d + dust * 0.32;
        h = f * 0.36 + g * 0.92;
        rf = Math.min(0.99, roughness + g * 0.06 + (dust > 0 ? 0.04 : 0));
      } else if (kind === 'vergeStone') {
        // Soft weathered concrete kerb apron with gentle joints every ~1.2m (NO checkerboard!).
        const fy = Math.abs(v * 2.0 - Math.round(v * 2.0));
        const joint = fy < 0.025 ? 1.0 - fy / 0.025 : 0.0;
        const d = b * 11 + m * 8 + f * 8 + g * 11 - joint * 18;
        dr = d * 1.02;
        dg = d;
        db = d * 0.94;
        h = f * 0.22 + g * 0.28 - joint * 1.2;
        rf = roughness + joint * 0.08;
      } else if (kind === 'footpathSoft') {
        // V04-S004 softer weathered alternating pale-grey & muted-slate square tiles.
        const tiles = 4;
        const tx = Math.floor(u * tiles);
        const ty = Math.floor(v * tiles);
        const dark = (tx + ty) % 2 === 1;
        const fx = Math.abs(u * tiles - Math.round(u * tiles));
        const fy = Math.abs(v * tiles - Math.round(v * tiles));
        const seam = Math.min(fx, fy);
        const joint = seam < 0.03 ? 1.0 - seam / 0.03 : 0.0;
        const tHash = Math.sin((tx * 31.17 + ty * 61.93) * 1.1) * 43758.5453;
        const tTone = ((tHash - Math.floor(tHash)) - 0.5) * 11;
        const baseShift = dark ? -26 : 16; // gentler real-world contrast matching V04-S004!
        const d = baseShift + tTone + b * 9 + m * 7 + f * 7 + g * 10 - joint * 24;
        dr = d;
        dg = d * 1.01;
        db = d * 1.02;
        h = f * 0.18 + g * 0.24 - joint * 1.8;
        rf = roughness + joint * 0.12 - (dark ? 0.05 : 0);
      } else if (kind === 'paversWarm') {
        const py = v * 10;
        const pRow = Math.floor(py);
        const px = u * 5 + (pRow % 2) * 0.5;
        const pCol = Math.floor(px);
        const seam = Math.min(Math.abs(px - Math.round(px)) * 2.0, Math.abs(py - Math.round(py)));
        const joint = seam < 0.048 ? 1.0 - seam / 0.048 : 0.0;
        const bHash = Math.sin((pCol * 19.31 + pRow * 47.77) * 1.7) * 43758.5453;
        const bTone = ((bHash - Math.floor(bHash)) - 0.5) * 20;
        const d = bTone + b * 10 + m * 6 + f * 8 + g * 11 - joint * 34;
        dr = d + 4;
        dg = d + 1;
        db = d - 4;
        h = f * 0.22 + g * 0.3 - joint * 2.0;
        rf = roughness + joint * 0.12;
      } else if (kind === 'kerbYellowWorn' || kind === 'kerbBlackWorn') {
        // Real Hyderabad worn kerb paint: subtle dusty grit splash & faded scuffing (not dark blotches).
        const chip = m < -0.24 || (rand() < 0.05 && f < -0.08) ? 0.65 : 0.0;
        const dust = Math.max(0, 1.0 - v * 1.75) * 0.34;
        const d = b * 11 + m * 8 + f * 9 + g * 12;
        if (kind === 'kerbYellowWorn') {
          dr = d + (175 - rb) * dust - chip * 22;
          dg = d * 0.92 + (165 - gb) * dust - chip * 24;
          db = d * 0.85 + (145 - bb) * dust + chip * 14;
        } else {
          dr = d + (160 - rb) * dust + chip * 24;
          dg = d + (152 - gb) * dust + chip * 22;
          db = d + (135 - bb) * dust + chip * 18;
        }
        h = f * 0.3 + g * 0.42 - chip * 0.4;
        rf = Math.min(0.99, roughness + chip * 0.06);
      } else if (kind === 'plasterWarm') {
        const d = b * 7 + m * 5 + f * 4 + g * 6;
        dr = d * 1.02;
        dg = d;
        db = d * 0.95;
        h = m * 0.18 + f * 0.16 + g * 0.2;
      } else if (kind === 'soilApron') {
        const pebble = rand() < 0.03 ? (rand() < 0.5 ? 24 : -18) : 0;
        const d = b * 20 + m * 13 + f * 9 + g * 16 + pebble;
        dr = d * 1.08;
        dg = d * 0.96;
        db = d * 0.8;
        h = m * 0.4 + f * 0.26 + g * 0.32;
      } else if (kind === 'steelPainted') {
        const brush = Math.sin(v * Math.PI * 2 * 32 + m * 1.5) * 0.5 + m * 0.5;
        const d = b * 6 + brush * 7 + g * 7;
        dr = dg = db = d;
        h = brush * 0.2 + g * 0.12;
      }

      height[i] = h;
      const o = i * 4;
      rgb[o] = clampByte(rb + dr);
      rgb[o + 1] = clampByte(gb + dg);
      rgb[o + 2] = clampByte(bb + db);
      rgb[o + 3] = 255;
      rough[o] = 255;
      rough[o + 1] = clampByte(rf * 255);
      rough[o + 2] = 255;
      rough[o + 3] = 255;
    }
  }

  const nStrength = 76;
  for (let y = 0; y < N; y++) {
    const ym = (y === 0 ? N - 1 : y - 1) * N;
    const yp = (y === N - 1 ? 0 : y + 1) * N;
    const row = y * N;
    for (let x = 0; x < N; x++) {
      const xm = x === 0 ? N - 1 : x - 1;
      const xp = x === N - 1 ? 0 : x + 1;
      const dx = height[row + xm] - height[row + xp];
      const dy = height[ym + x] - height[yp + x];
      const o = (row + x) * 4;
      norm[o] = clampByte(128 + nStrength * dx);
      norm[o + 1] = clampByte(128 + nStrength * dy);
      norm[o + 2] = 255;
      norm[o + 3] = 255;
    }
  }

  const mkTex = (pixels: Uint8ClampedArray) => {
    const t = new T.DataTexture(new Uint8Array(pixels.buffer), N, N);
    t.magFilter = T.LinearFilter;
    t.minFilter = T.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.needsUpdate = true;
    return t;
  };
  const map = mkTex(rgb);
  map.colorSpace = T.SRGBColorSpace;
  const normalMap = mkTex(norm);
  const roughnessMap = mkTex(rough);
  const material = new T.MeshStandardMaterial({
    name: 'ArrivalStudy07 / ' + kind,
    map,
    normalMap,
    roughnessMap,
    roughness: 1,
    normalScale: new T.Vector2(normalAmp, normalAmp),
    metalness,
  });
  attachMacro(material, mode);

  return {
    size,
    material,
    dispose() {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
      material.dispose();
    },
  };
}
