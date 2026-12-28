import * as T from 'three';

// Original, deterministic metric fallback materials (no photos, no external downloads).
// Each tuple: [repeatMetres, baseHex, baseRoughness, normalStrength, metalness, resolution]
const recipes = {
  granite: [2.4, 0xa8abae, 0.56, 0.28, 0.08, 256],
  graniteDark: [2.4, 0x92969a, 0.52, 0.26, 0.1, 256],
  limewash: [3.2, 0xeae8df, 0.9, 0.14, 0.0, 256],
  asphalt: [4.2, 0x61605d, 0.9, 0.4, 0.0, 256],
  pavers: [3.6, 0xc3b9a7, 0.88, 0.36, 0.0, 256],
  sidewalk: [1.8, 0xa8a7a1, 0.84, 0.3, 0.0, 256],
  soil: [4.5, 0xc5a787, 0.96, 0.22, 0.0, 256],
  steel: [1.2, 0x6a7074, 0.46, 0.16, 0.52, 256],
  grass: [4.8, 0x739140, 0.95, 0.3, 0.0, 256],
  bark: [1.5, 0x644c3a, 0.94, 0.56, 0.0, 256],
  paint: [2.0, 0xefeadc, 0.5, 0.09, 0.18, 256],
  roof: [2.2, 0x98af9b, 0.56, 0.44, 0.14, 256],
  kerbYellow: [2.0, 0xd4a428, 0.86, 0.22, 0.0, 128],
  kerbBlack: [2.0, 0x36393c, 0.88, 0.22, 0.0, 128],
} as const;
export type Finish = keyof typeof recipes;

export function random(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}

export function field(n: number, rand: () => number) {
  const values = Float32Array.from({ length: n * n }, () => rand() - 0.5);
  return (u: number, v: number) => {
    const fu = u * n;
    const fv = v * n;
    const ix = Math.floor(fu);
    const iy = Math.floor(fv);
    let a = fu - ix;
    let b = fv - iy;
    a = a * a * (3 - 2 * a);
    b = b * b * (3 - 2 * b);
    const x0 = ((ix % n) + n) % n;
    const x1 = x0 + 1 === n ? 0 : x0 + 1;
    const y0 = (((iy % n) + n) % n) * n;
    const y1 = y0 + n === n * n ? 0 : y0 + n;
    const v0 = values[x0 + y0] + (values[x1 + y0] - values[x0 + y0]) * a;
    const v1 = values[x0 + y1] + (values[x1 + y1] - values[x0 + y1]) * a;
    return v0 + (v1 - v0) * b;
  };
}

/** Fast periodic grid sampler writing straight into a Float32Array (avoids closure overhead). */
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
      const lx0 = x0Arr[x];
      const lx1 = x1Arr[x];
      const v0 = lat[lx0 + y0] + (lat[lx1 + y0] - lat[lx0 + y0]) * a;
      const v1 = lat[lx0 + y1] + (lat[lx1 + y1] - lat[lx0 + y1]) * a;
      out[row + x] += (v0 + (v1 - v0) * b) * weight;
    }
  }
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

/**
 * Single shared macro shader program across ALL architectural & ground materials
 * (1 ANGLE D3D11 compile instead of 8!) driven by a uniform mode index.
 * Kills tiling down the avenue, adds tire-track polish/gutter dust & base-of-wall AO.
 */
function attachMacroShader(mat: T.MeshStandardMaterial, kind: Finish) {
  const mode =
    kind === 'asphalt'
      ? 1
      : kind === 'limewash'
        ? 2
        : kind === 'grass'
          ? 3
          : kind === 'soil'
            ? 4
            : kind === 'pavers' || kind === 'sidewalk'
              ? 5
              : kind === 'granite' || kind === 'graniteDark'
                ? 6
                : 0;
  if (mode === 0) return;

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
            '  float wMacro = sin(vVjWp.x * 0.37 + vVjWp.z * 0.14) * 0.5 + sin(vVjWp.z * 0.085 - vVjWp.x * 0.19) * 0.5;',
            '  float dLane = abs(vVjWp.x - 34.6);',
            '  float track = clamp((exp(-pow((dLane - 1.55) / 0.72, 2.0)) + exp(-pow((dLane - 3.35) / 0.85, 2.0)) * 0.45) * smoothstep(28.0, 30.0, vVjWp.x) * (1.0 - smoothstep(39.4, 40.6, vVjWp.x)), 0.0, 1.0);',
            '  float gutter = smoothstep(3.8, 5.25, dLane) * (1.0 - smoothstep(5.4, 6.2, dLane));',
            '  diffuseColor.rgb *= (0.95 + wMacro * 0.085);',
            '  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.84, track * 0.6);',
            '  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.47, 0.42, 0.35), gutter * 0.3);',
            '} else if (uMacroMode < 2.5) {',
            '  float wB = sin(vVjWp.x * 0.21 + vVjWp.z * 0.17) * sin(vVjWp.y * 0.33 + vVjWp.z * 0.09);',
            '  float baseAo = mix(0.8, 1.0, smoothstep(0.0, 0.78, vVjWp.y));',
            '  float eaveAo = mix(1.0, 0.91, smoothstep(10.4, 11.4, vVjWp.y) * step(vVjWp.y, 12.0));',
            '  diffuseColor.rgb *= (0.97 + wB * 0.036) * baseAo * eaveAo;',
            '} else if (uMacroMode < 3.5) {',
            '  float g1 = sin(vVjWp.x * 0.23 + vVjWp.z * 0.18) * 0.5 + 0.5;',
            '  float g2 = sin(vVjWp.x * 0.67 - vVjWp.z * 0.52 + 1.7) * 0.5 + 0.5;',
            '  diffuseColor.rgb *= mix(vec3(0.86, 0.95, 0.86), vec3(1.08, 1.04, 0.84), g1 * 0.65 + g2 * 0.35);',
            '} else if (uMacroMode < 4.5) {',
            '  float s1 = sin(vVjWp.x * 0.28 + vVjWp.z * 0.22) * 0.5 + sin(vVjWp.z * 0.13 - vVjWp.x * 0.31) * 0.5;',
            '  float rut = exp(-pow((abs(vVjWp.x - 33.2) - 1.6) / 1.1, 2.0));',
            '  diffuseColor.rgb *= (0.95 + s1 * 0.08) * (1.0 - rut * 0.06);',
            '} else if (uMacroMode < 5.5) {',
            '  float s1 = sin(vVjWp.x * 0.28 + vVjWp.z * 0.22) * 0.5 + sin(vVjWp.z * 0.13 - vVjWp.x * 0.31) * 0.5;',
            '  float rut = exp(-pow((abs(vVjWp.x - 33.2) - 1.45) / 0.85, 2.0)) * smoothstep(-10.0, 4.0, vVjWp.z);',
            '  diffuseColor.rgb *= (0.96 + s1 * 0.05) * (1.0 - rut * 0.08);',
            '} else {',
            '  float wG = sin(vVjWp.x * 0.85 + vVjWp.y * 0.42) * cos(vVjWp.z * 0.7 + vVjWp.y * 0.6);',
            '  diffuseColor.rgb *= (0.97 + wG * 0.04) * mix(0.88, 1.0, smoothstep(0.0, 0.55, vVjWp.y));',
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
            '  roughnessFactor = clamp(roughnessFactor - tR * 0.18, 0.56, 0.98);',
            '}',
          ].join('\n'),
        );
  };
}

export function tile(kind: Finish) {
  const [size, hex, roughness, amplitude, metalness, N] = recipes[kind];
  const rand = random(37 + hex + N);
  const count = N * N;
  const coarse = new Float32Array(count);
  const med = new Float32Array(count);
  const grit = new Float32Array(count);
  bakeOctave(N, 6, rand, coarse, 1.0);
  bakeOctave(N, 20, rand, med, 1.0);
  bakeOctave(N, N >= 256 ? 64 : 32, rand, grit, 1.0);

  const height = new Float32Array(count);
  const rgb = new Uint8ClampedArray(count * 4);
  const normal = new Uint8ClampedArray(count * 4);
  const rough = new Uint8ClampedArray(count * 4);

  const rBase = (hex >> 16) & 255;
  const gBase = (hex >> 8) & 255;
  const bBase = hex & 255;

  for (let y = 0; y < N; y++) {
    const v = y / N;
    const row = y * N;
    for (let x = 0; x < N; x++) {
      const i = row + x;
      const u = x / N;
      const broad = coarse[i];
      const small = med[i];
      const fine = grit[i];
      const grain = rand() - 0.5;

      let dr = broad * 8 + small * 6 + fine * 5 + grain * 8;
      let dg = dr;
      let db = dr * 0.94;
      let h = fine * 0.35 + grain * 0.55;
      let rf = roughness - 0.055 * small - 0.045 * grain;

      if (kind === 'granite' || kind === 'graniteDark') {
        // Flamed/honed architectural granite cladding courses (1.2 m x 0.6 m panels like Main-gate.webp).
        const py = v * 4.0;
        const pRow = Math.floor(py);
        const px = u * 2.0 + (pRow % 2) * 0.5;
        const fx = Math.abs(px - Math.round(px));
        const fy = Math.abs(py - Math.round(py));
        const seam = Math.min(fx * 2.0, fy);
        const joint = seam < 0.016 ? 1.0 - seam / 0.016 : 0.0;
        // Subtle per-panel tone shift & hairline architectural cladding joints (not cinderblock!).
        const pHash = Math.sin((Math.floor(px) * 12.9898 + pRow * 78.233) * 1.13) * 43758.5453;
        const pTone = ((pHash - Math.floor(pHash)) - 0.5) * 12;
        const fleck = rand() < 0.08 ? (rand() < 0.5 ? 24 : -26) : 0;
        const d = pTone + broad * 10 + small * 8 + fine * 11 + grain * 19 + fleck - joint * 24;
        dr = d;
        dg = d;
        db = d * 1.01;
        h = fine * 0.2 + grain * 0.24 - joint * 1.5;
        rf = roughness + joint * 0.22 - (fleck > 0 ? 0.07 : 0) - small * 0.06;
      } else if (kind === 'asphalt') {
        const spark = rand() < 0.09 ? (rand() < 0.55 ? 22 : -24) : 0;
        const d = broad * 11 + small * 8 + fine * 14 + grain * 36 + spark;
        dr = d;
        dg = d * 0.99;
        db = d * 0.96;
        h = fine * 0.4 + grain * 0.95;
        rf = roughness + grain * 0.08 - (spark > 0 ? 0.09 : 0);
      } else if (kind === 'soil') {
        // Smooth compacted Hyderabad sandy-earth with occasional small gravel grit (no tile grid!).
        const pebble = rand() < 0.025 ? (rand() < 0.5 ? 26 : -22) : 0;
        const d = broad * 22 + small * 14 + fine * 10 + grain * 18 + pebble;
        dr = d * 1.08;
        dg = d * 0.96;
        db = d * 0.8;
        h = small * 0.45 + fine * 0.3 + grain * 0.35 + (pebble > 0 ? 0.9 : 0);
      } else if (kind === 'pavers') {
        // Running-bond concrete threshold pavers with subtle per-brick colour shift & sandy mortar.
        const rCount = 12;
        const cCount = 6;
        const py = v * rCount;
        const pRow = Math.floor(py);
        const px = u * cCount + (pRow % 2) * 0.5;
        const pCol = Math.floor(px);
        const fx = Math.abs(px - Math.round(px)) * 2.0;
        const fy = Math.abs(py - Math.round(py));
        const seam = Math.min(fx, fy);
        const joint = seam < 0.055 ? 1.0 - seam / 0.055 : 0.0;
        const bHash = Math.sin((pCol * 19.31 + pRow * 47.77) * 1.7) * 43758.5453;
        const bTone = ((bHash - Math.floor(bHash)) - 0.5) * 28;
        const warmShift = Math.sin(pCol * 3.1 + pRow * 1.7) * 6;
        const d = bTone + broad * 10 + small * 7 + fine * 9 + grain * 12 - joint * 48;
        dr = d + warmShift;
        dg = d + warmShift * 0.35;
        db = d - warmShift * 0.55;
        h = fine * 0.25 + grain * 0.35 - joint * 2.4;
        rf = roughness + joint * 0.14 - bTone * 0.002;
      } else if (kind === 'sidewalk') {
        // Iconic VJIT A-Block alternating light-grey & charcoal-slate square sidewalk tiles (V03-S002 & V04-S004).
        const tiles = 4;
        const tx = Math.floor(u * tiles);
        const ty = Math.floor(v * tiles);
        const dark = (tx + ty) % 2 === 1;
        const fx = Math.abs(u * tiles - Math.round(u * tiles));
        const fy = Math.abs(v * tiles - Math.round(v * tiles));
        const seam = Math.min(fx, fy);
        const joint = seam < 0.036 ? 1.0 - seam / 0.036 : 0.0;
        const tHash = Math.sin((tx * 31.17 + ty * 61.93) * 1.1) * 43758.5453;
        const tTone = ((tHash - Math.floor(tHash)) - 0.5) * 14;
        const baseShift = dark ? -52 : 30;
        const d = baseShift + tTone + broad * 9 + small * 7 + fine * 8 + grain * 11 - joint * 38;
        dr = d;
        dg = d * 1.01;
        db = d * 1.02 + (dark ? 4 : -2);
        h = fine * 0.2 + grain * 0.25 - joint * 2.3;
        rf = (dark ? 0.72 : 0.84) + joint * 0.22 - small * 0.06;
      } else if (kind === 'grass') {
        // Natural velvety tropical turf tufts (avoid harsh noisy stippling).
        const blade = Math.sin((u * 110 + small * 4.5) * Math.PI) * Math.cos((v * 95 + fine * 3.8) * Math.PI);
        const d = broad * 34 + small * 22 + fine * 14 + blade * 9 + grain * 16;
        dr = d * 0.86;
        dg = d * 1.08;
        db = d * 0.56;
        h = small * 0.4 + fine * 0.45 + blade * 0.3;
      } else if (kind === 'bark') {
        // Deep vertical tropical rain-tree bark furrows with warm ridge highlights & subtle moss crevices.
        const warp = coarse[i] * 0.14 + med[i] * 0.06;
        const ridge = Math.sin((u * 14 + warp * 12) * Math.PI * 2);
        const fissure = Math.abs(Math.sin((u * 7 + warp * 6) * Math.PI));
        const groove = ridge * 0.42 + (fissure - 0.5) * 0.9 + grit[i] * 0.5;
        h = groove * 2.4 + grain * 0.3;
        const d = groove * 44 + broad * 12 + grain * 14;
        dr = d * 1.08;
        dg = d * 0.96;
        db = d * 0.82;
        if (groove < -0.55) {
          dg += 6;
        }
      } else if (kind === 'roof') {
        // Corrugated GI painted roofing sheet ribs running cleanly along V.
        const rib = Math.sin(u * Math.PI * 2 * 18);
        h = rib * 1.45 + fine * 0.08;
        const d = rib * 14 + broad * 9 + small * 5 + grain * 6;
        dr = d * 0.94;
        dg = d * 1.02;
        db = d * 0.96;
        rf = roughness - rib * 0.05 + broad * 0.08;
      } else if (kind === 'steel') {
        // Directional brushed painted wrought iron.
        const brush = Math.sin(v * Math.PI * 2 * 40 + small * 2.0) * 0.5 + small * 0.5;
        const d = broad * 8 + brush * 10 + grain * 9;
        dr = dg = db = d;
        h = brush * 0.28 + grain * 0.15;
        rf = roughness - brush * 0.06 + grain * 0.04;
      } else if (kind === 'limewash') {
        // Clean warm architectural off-white plaster with restrained trowel grain.
        const d = broad * 8 + small * 5 + fine * 4 + grain * 6;
        dr = d * 1.02;
        dg = d;
        db = d * 0.95;
        h = small * 0.2 + fine * 0.18 + grain * 0.22;
      } else if (kind === 'kerbYellow' || kind === 'kerbBlack') {
        // Slightly weathered matte kerb paint with subtle ground splash & concrete pores.
        const wear = rand() < 0.04 ? (kind === 'kerbYellow' ? -28 : 26) : 0;
        const d = broad * 12 + small * 8 + fine * 10 + grain * 14 + wear;
        dr = d;
        dg = d * (kind === 'kerbYellow' ? 0.9 : 1.0);
        db = d * 0.92;
        h = fine * 0.35 + grain * 0.45;
      }

      height[i] = h;
      const o = i * 4;
      rgb[o] = clampByte(rBase + dr);
      rgb[o + 1] = clampByte(gBase + dg);
      rgb[o + 2] = clampByte(bBase + db);
      rgb[o + 3] = 255;
      const rByte = clampByte(rf * 255);
      rough[o] = 255;
      rough[o + 1] = rByte;
      rough[o + 2] = 255;
      rough[o + 3] = 255;
    }
  }

  const nStrength = kind === 'roof' ? 64 : 84;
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
      normal[o] = clampByte(128 + nStrength * dx);
      normal[o + 1] = clampByte(128 + nStrength * dy);
      normal[o + 2] = 255;
      normal[o + 3] = 255;
    }
  }

  const makeTex = (pixels: Uint8ClampedArray) => {
    const t = new T.DataTexture(new Uint8Array(pixels.buffer), N, N);
    t.magFilter = T.LinearFilter;
    t.minFilter = T.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.needsUpdate = true;
    return t;
  };
  const map = makeTex(rgb);
  map.colorSpace = T.SRGBColorSpace;
  const material = new T.MeshStandardMaterial({
    name: 'Arrival / ' + kind,
    map,
    normalMap: makeTex(normal),
    roughnessMap: makeTex(rough),
    roughness: 1,
    normalScale: new T.Vector2(amplitude, amplitude),
    metalness,
  });
  attachMacroShader(material, kind);
  return { size, material };
}

// Copy split-normal R05 faces. Original UVs, labels, baked colours and pick meshes stay untouched.
export function project(mesh: T.Mesh, size: number) {
  const geometry = mesh.geometry.clone();
  const p = geometry.getAttribute('position');
  const n = geometry.getAttribute('normal');
  const uv = new Float32Array(p.count * 2);
  const v = new T.Vector3();
  const axis = new T.Vector3();
  const norm = new T.Matrix3().getNormalMatrix(mesh.matrixWorld);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
    axis.fromBufferAttribute(n, i).applyNormalMatrix(norm);
    const horizontal = Math.abs(axis.y) > 0.65;
    uv[2 * i] = (horizontal || Math.abs(axis.z) > Math.abs(axis.x) ? v.x : v.z) / size;
    uv[2 * i + 1] = (horizontal ? v.z : v.y) / size;
  }
  geometry.setAttribute('uv', new T.BufferAttribute(uv, 2));
  return geometry;
}

export function finishFor(name: string, source: string): Finish | undefined {
  const mat = source.split('_pilot_')[0];
  if (/^G0____Granite/.test(name)) {
    if (mat === 'Metal') return 'steel';
    return name.endsWith('_3') ? 'graniteDark' : 'granite';
  }
  if (/^G0____Open_diamond/.test(name)) return 'paint';
  if (/^G0____Open_steel/.test(name)) return 'steel';
  if (/^G0____(Left_gatehouse|Boundary_wall)/.test(name)) {
    if (/^(Stone|Shade)$/.test(mat)) return 'granite';
    if (/^(Ivory|Pearl|Foam)$/.test(mat)) return 'limewash';
  }
  if (/^R8____(Facade|Structure)/.test(name) && /^(Pearl|Ivory|Shade)$/.test(mat)) return 'limewash';
  if (/^R8____Corrugated_sheet_roof/.test(name) && /^(Sheet light|Sheet green)$/.test(mat)) return 'roof';
  if (/^PATH____East_avenue_2$/.test(name)) return 'asphalt';
  if (/^PATH____East_avenue_1$/.test(name)) return 'sidewalk';
  if (/^PATH____G0/.test(name)) return mat === 'Sand' ? 'soil' : 'pavers';
  if (/^PATH____A_and_B/.test(name)) return mat === 'Turf' ? 'grass' : 'sidewalk';
  if (name === 'PATH____Avenue_kerbs_and_crossings_1') return 'kerbYellow';
  if (name === 'PATH____Avenue_kerbs_and_crossings_2') return 'kerbBlack';
  return undefined;
}
