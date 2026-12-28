import * as T from 'three';
import { partitionAvenueMeshes } from '../../pilot';
import { R05_TRUNK_FOOTPRINTS } from '../../trunks';
import { random } from './surfaces';

// Preserve the exact registered trunk centres & radii, excluding palms (z = -24.5).
export const nearTrunks = R05_TRUNK_FOOTPRINTS.TREES.filter(
  ([x, z]) => x >= 11 && x < 44 && z >= -96 && z < 0 && z !== -24.5,
).map(([lx, lz, r]) => ({ lx, lz, r }));

// R05 hedge top faces in the TREES pivot frame. Preserves both breaks at the library approach.
const hedges = [
  [39.48, -18, 39.48, -101],
  [26.81, -34, 27.08, -51],
  [27.26, -65, 27.52, -92],
];

/**
 * Draw lush, high-coverage botanical compound-leaf sprays (neem/rain-tree style).
 * Bleeds opaque dark-green colour into transparent margins so mipmaps never produce
 * grey/white halos or stippled aliasing sparkles down the avenue.
 */
export function sprays() {
  const S = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const c = canvas.getContext('2d')!;
  const rand = random(512);

  // Soft radial botanical cluster: larger overlapping ovate leaflets with shaded inner pocket.
  c.clearRect(0, 0, S, S);
  const drawCluster = (pass: 'shadow' | 'mid' | 'sun') => {
    const count = pass === 'shadow' ? 42 : pass === 'mid' ? 58 : 34;
    for (let i = 0; i < count; i++) {
      const ang = i * 2.39996 + rand() * 0.55;
      const radMax = pass === 'shadow' ? 68 : pass === 'mid' ? 92 : 98;
      const rad = (pass === 'shadow' ? 6 : 16) + Math.pow(rand(), 0.72) * radMax;
      const cx = S * 0.5 + Math.cos(ang) * rad;
      const cy = S * 0.5 + Math.sin(ang) * rad * 0.96;
      const lw = (pass === 'shadow' ? 11 : pass === 'mid' ? 9.5 : 8) + rand() * 6.5;
      const lh = lw * (0.44 + rand() * 0.22);
      const rot = ang + (rand() - 0.5) * 1.1;
      const hue = 78 + rand() * 28; // warm neem-olive to rich tropical green
      const sat = pass === 'shadow' ? 34 : pass === 'mid' ? 40 : 45;
      const lum =
        pass === 'shadow'
          ? 28 + rand() * 8
          : pass === 'mid'
            ? 38 + rand() * 12
            : 50 + rand() * 14;
      c.save();
      c.translate(cx, cy);
      c.rotate(rot);
      c.fillStyle = `hsl(${hue.toFixed(0)} ${sat}% ${lum.toFixed(0)}%)`;
      c.beginPath();
      c.moveTo(-lw, 0);
      c.quadraticCurveTo(-lw * 0.2, -lh, lw, 0);
      c.quadraticCurveTo(-lw * 0.2, lh, -lw, 0);
      c.fill();
      if (pass !== 'shadow') {
        c.strokeStyle = `hsla(${(hue - 6).toFixed(0)} ${sat}% ${(lum + 10).toFixed(0)}% / 0.45)`;
        c.lineWidth = 0.85;
        c.beginPath();
        c.moveTo(-lw * 0.75, 0);
        c.lineTo(lw * 0.7, 0);
        c.stroke();
      }
      c.restore();
    }
  };
  // Tiny dark twig lines strictly buried behind leaves so no bare starburst shows.
  c.strokeStyle = '#3b3024';
  c.lineWidth = 2.0;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + rand() * 0.4;
    c.beginPath();
    c.moveTo(S * 0.5, S * 0.5);
    c.lineTo(S * 0.5 + Math.cos(a) * 58, S * 0.5 + Math.sin(a) * 58);
    c.stroke();
  }
  drawCluster('shadow');
  drawCluster('mid');
  drawCluster('sun');

  // Bleed dark-green RGB into zero-alpha pixels so hardware bilinear/mipmap filters stay rich & clean.
  const img = c.getImageData(0, 0, S, S);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 40) {
      d[i] = 48;
      d[i + 1] = 74;
      d[i + 2] = 36;
    }
  }
  c.putImageData(img, 0, 0);

  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = true;

  // MeshLambertMaterial with gentle ambient bounce & warm backlit sun translucency.
  const mat = new T.MeshLambertMaterial({
    map,
    side: T.DoubleSide,
    alphaTest: 0.28,
    emissive: 0x15220a,
  });
  mat.customProgramCacheKey = () => 'vj-arrival-foliage-v3';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.vjSunDir = { value: new T.Vector3(0.68, 0.54, 0.23).normalize() };
    shader.fragmentShader =
      'uniform vec3 vjSunDir;\n' +
      shader.fragmentShader.replace(
        '#include <lights_fragment_end>',
        [
          '#include <lights_fragment_end>',
          'vec3 vjFView = normalize(vViewPosition);',
          'vec3 vjFSunV = normalize((viewMatrix * vec4(vjSunDir, 0.0)).xyz);',
          'float vjTrans = pow(clamp(dot(-vjFView, vjFSunV), 0.0, 1.0), 2.4) * 0.34;',
          'reflectedLight.indirectDiffuse += diffuseColor.rgb * (vec3(0.18, 0.24, 0.14) + vec3(1.1, 1.2, 0.65) * vjTrans);',
        ].join('\n'),
      );
  };
  return mat;
}

/**
 * 3 intersecting gently cupped botanical sprig cards = volumetric cluster (18 tris).
 * Pre-bent upward/outward dome normals make each crown read like soft sunlit foliage pillows
 * instead of harsh flat intersecting billboards!
 */
export function buildSprigClusterGeometry(): T.BufferGeometry {
  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const planes = [
    new T.Euler(0.18, 0, 0),
    new T.Euler(-0.32, Math.PI * 0.58, 0.22),
    new T.Euler(0.45, Math.PI * 1.16, -0.25),
  ];
  const m = new T.Matrix4();
  const v = new T.Vector3();
  const n = new T.Vector3();
  let offset = 0;

  for (const e of planes) {
    m.makeRotationFromEuler(e);
    const p = new T.PlaneGeometry(1, 1, 2, 2);
    const pa = p.getAttribute('position');
    const ua = p.getAttribute('uv');
    for (let i = 0; i < pa.count; i++) {
      const lx = pa.getX(i);
      const ly = pa.getY(i);
      // Cupped arch curve so cluster never slices flatly edge-on.
      const lz = 0.14 - (lx * lx + ly * ly) * 0.42;
      v.set(lx, ly, lz).applyMatrix4(m);
      pos.push(v.x, v.y, v.z);
      // Soft radial dome normal biased slightly upward so crowns catch warm morning top-light.
      n.set(v.x, v.y + 0.55, v.z).normalize();
      norm.push(n.x, n.y, n.z);
      uv.push(ua.getX(i), ua.getY(i));
    }
    const ia = p.index!;
    for (let i = 0; i < ia.count; i++) idx.push(ia.getX(i) + offset);
    offset += pa.count;
    p.dispose();
  }

  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(norm, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

/**
 * Append a smooth, tapered, curved bark tube directly into merged arrays.
 * Adds organic root flare on base trunks and vertex-coloured weathered whitewash below y = ~1.25 m.
 */
export function appendTaperedTube(
  outPos: number[],
  outNorm: number[],
  outUv: number[],
  outCol: number[],
  outWash: number[],
  outIdx: number[],
  pts: T.Vector3[],
  rStart: number,
  rEnd: number,
  radialSegs: number,
  tubularSegs: number,
  washHeight: number,
  rootFlare: boolean,
  washPhase: number,
  barkTint: number,
) {
  const curve = new T.CatmullRomCurve3(pts);
  const frames = curve.computeFrenetFrames(tubularSegs, false);
  const baseIndex = outPos.length / 3;
  const p = new T.Vector3();
  const n = new T.Vector3();
  const vColor = new T.Color();
  const colBark = new T.Color(0xffffff).multiplyScalar(barkTint);
  const colSoil = new T.Color(0x9b8971);
  const length = curve.getLength();

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    curve.getPointAt(t, p);
    const flare = rootFlare ? Math.pow(Math.max(0, 1 - t * 4.2), 2.0) * 0.34 : 0;
    const rad = (rStart + (rEnd - rStart) * Math.pow(t, 0.85)) * (1 + flare);
    const Nv = frames.normals[i];
    const Bv = frames.binormals[i];
    const vCoord = (t * length) / 1.5;

    for (let j = 0; j <= radialSegs; j++) {
      const ang = (j / radialSegs) * Math.PI * 2;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      n.set(
        cos * Nv.x + sin * Bv.x,
        cos * Nv.y + sin * Bv.y,
        cos * Nv.z + sin * Bv.z,
      ).normalize();
      const vx = p.x + n.x * rad;
      const vy = p.y + n.y * rad;
      const vz = p.z + n.z * rad;
      outPos.push(vx, vy, vz);
      outNorm.push(n.x, n.y, n.z);
      outUv.push(j / radialSegs, vCoord);

      if (washHeight > 0) {
        // Irregular hand-brushed limewash edge + slight earthy splash right at soil contact.
        const wavy = washHeight + Math.sin(ang * 3 + washPhase) * 0.055 + Math.cos(ang * 7 - washPhase) * 0.025;
        const wMask = 1 - T.MathUtils.smoothstep(vy, wavy - 0.08, wavy + 0.05);
        const sMask = 1 - T.MathUtils.smoothstep(vy, 0.0, 0.24);
        vColor.copy(colBark);
        if (sMask > 0.02) {
          vColor.lerp(colSoil, sMask * 0.45);
        }
        outCol.push(vColor.r, vColor.g, vColor.b);
        outWash.push(wMask * (1 - sMask * 0.55));
      } else {
        // Slight darkening near base of limb fork.
        const forkShade = t < 0.2 ? 0.78 + t * 1.1 : 1.0;
        outCol.push(colBark.r * forkShade, colBark.g * forkShade, colBark.b * forkShade);
        outWash.push(0);
      }
    }
  }
  const stride = radialSegs + 1;
  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = baseIndex + i * stride + j;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      outIdx.push(a, b, d, b, c, d);
    }
  }
}

type Entry = { matrix: T.Matrix4; tint: T.Color };
export function planting(root: T.Object3D, barkSource: T.MeshStandardMaterial) {
  const rand = random(117);
  const group = new T.Group();
  group.name = 'Arrival / tree line';

  const barkMat = barkSource.clone();
  barkMat.vertexColors = true;
  barkMat.name = 'Arrival / weathered bark';
  barkMat.customProgramCacheKey = () => 'vj-arrival-bark-wash-v2';
  barkMat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'attribute float aWash;\nvarying float vVjWash;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvVjWash = aWash;');
    shader.fragmentShader =
      'varying float vVjWash;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        [
          '#include <map_fragment>',
          'float bLum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));',
          'vec3 limeCol = vec3(0.76, 0.74, 0.67) * (0.72 + clamp(bLum * 2.4, 0.0, 0.42));',
          'diffuseColor.rgb = mix(diffuseColor.rgb, limeCol, clamp(vVjWash, 0.0, 1.0));',
        ].join('\n'),
      );
  };

  const leaf = sprays();
  const clusterGeo = buildSprigClusterGeometry();

  const wPos: number[] = [];
  const wNorm: number[] = [];
  const wUv: number[] = [];
  const wCol: number[] = [];
  const wWash: number[] = [];
  const wIdx: number[] = [];

  const foliage: Entry[][] = [[], [], [], []];
  const dummy = new T.Object3D();

  function tuft(pos: T.Vector3, w: number, h: number, depth: number, light: number, hue: number) {
    dummy.position.copy(pos);
    dummy.rotation.set(
      (rand() - 0.5) * 0.9,
      rand() * Math.PI * 2,
      (rand() - 0.5) * 0.9,
    );
    dummy.scale.set(w, h, depth);
    dummy.updateMatrix();
    const tint = new T.Color(hue).multiplyScalar(light);
    foliage[Math.max(0, Math.min(3, Math.floor(-pos.z / 27)))].push({
      matrix: dummy.matrix.clone(),
      tint,
    });
  }

  // Bright neutral-warm foliage tints so multiplying against leaf atlas stays lush & vibrant (never muddy black).
  const palette = [0xd4e6ba, 0xc3dfa8, 0xdcedc3, 0xb7d9a3, 0xe8ebb6];

  for (const { lx, lz, r } of nearTrunks) {
    const isBehindGate = lz > -6;
    const isNearASign = lx < 27 && lz < -50 && lz > -66;
    const treeHue = palette[Math.floor(rand() * palette.length)];
    // Slightly varied organic heights matching V02-S002 lush overarching avenue tunnel.
    const H = (5.0 + 19.5 * r + rand() * 1.9) * (isBehindGate ? 0.92 : 1.0);
    const crownRadius = (3.3 + 8.6 * r) * (0.9 + rand() * 0.24);
    const leanX = (lx > 34 ? -0.45 : 0.45) * (0.6 + rand() * 0.6); // gentle overarching lean toward avenue centre
    const leanZ = (rand() - 0.5) * 0.8;
    const washH = 1.18 + rand() * 0.22;

    const p0 = new T.Vector3(lx, 0.0, lz);
    const p1 = new T.Vector3(lx + leanX * 0.14, 1.35 + rand() * 0.25, lz + leanZ * 0.14);
    const p2 = new T.Vector3(lx + leanX * 0.52, H * (0.36 + rand() * 0.08), lz + leanZ * 0.45);
    const p3 = new T.Vector3(lx + leanX * 0.92, H * 0.66, lz + leanZ * 0.72);
    const barkTint = 0.88 + rand() * 0.26;
    appendTaperedTube(
      wPos, wNorm, wUv, wCol, wWash, wIdx,
      [p0, p1, p2, p3],
      r * 1.05, r * 0.52,
      8, 9,
      washH, true, rand() * Math.PI * 2, barkTint,
    );

    const boughCount = isBehindGate ? 6 : 8;
    const phase = rand() * Math.PI * 2;
    const forkBase = isNearASign ? 0.54 : 0.42;

    for (let i = 0; i < boughCount; i++) {
      const theta = i * 2.39996 + phase + (rand() - 0.5) * 0.35;
      const dirX = Math.cos(theta);
      const dirZ = Math.sin(theta);
      // Keep southern crown behind G0 red lettering slightly higher/wider to preserve clean sky silhouette.
      let spread = crownRadius * (0.65 + rand() * 0.45);
      if (dirX * (lx > 34 ? -1 : 1) > 0.3) spread *= 1.12;
      if (isBehindGate && dirZ > 0.35) spread *= 0.68;

      const tStart = forkBase + (i / boughCount) * 0.42;
      const start = p1.clone().lerp(p3, Math.min(0.95, tStart));
      const mid = new T.Vector3(
        start.x + dirX * spread * 0.48,
        start.y + (H * 0.22 + rand() * 0.9) * (isBehindGate ? 1.12 : 1.0),
        start.z + dirZ * spread * 0.48,
      );
      const tip = new T.Vector3(
        start.x + dirX * spread,
        H * (0.72 + (i / boughCount) * 0.18 + rand() * 0.12) + (isBehindGate ? 0.85 : 0),
        start.z + dirZ * spread,
      );
      // Protect A Block Library & signage visibility.
      if (isNearASign && tip.y < 4.5) tip.y = 4.5 + rand() * 1.1;

      appendTaperedTube(
        wPos, wNorm, wUv, wCol, wWash, wIdx,
        [start, mid, tip],
        r * 0.42, r * 0.14,
        5, 5,
        0, false, 0, barkTint * 0.92,
      );

      // 2 secondary arching twigs + volumetric 3D leaf clusters seated along bough (no bare stick tips).
      for (let j = 0; j < 2; j++) {
        const subOff = new T.Vector3((rand() - 0.5) * 1.4, 0.25 + rand() * 0.9, (rand() - 0.5) * 1.4);
        const subMid = mid.clone().lerp(tip, 0.45 + j * 0.3);
        const subEnd = tip.clone().add(subOff);
        if (isNearASign && subEnd.y < 4.2) subEnd.y = 4.2 + rand() * 0.9;
        appendTaperedTube(
          wPos, wNorm, wUv, wCol, wWash, wIdx,
          [subMid, subEnd],
          r * 0.14, r * 0.055,
          4, 2,
          0, false, 0, barkTint * 0.85,
        );
        // Sunlit top-east gradient with luminous open-shade undersides matching Visual-Target.webp.
        const sunBias = Math.max(0.68, Math.min(1.22, (subEnd.y / H - 0.2) * 1.05 + dirX * 0.16));
        const clusterCount = 3;
        for (let k = 0; k < clusterCount; k++) {
          const anchor = k === 2 ? subMid.clone().lerp(subEnd, 0.45) : subEnd;
          const cPos = anchor.clone().add(
            new T.Vector3((rand() - 0.5) * 1.25, (rand() - 0.35) * 0.9, (rand() - 0.5) * 1.25),
          );
          if (isBehindGate && cPos.y < 7.45 && cPos.z > -1.0 && cPos.x > 27.5 && cPos.x < 39.5) continue;
          const sc = (2.25 + rand() * 1.15) * (k === 0 ? 1.15 : 0.95);
          tuft(cPos, sc, sc * (0.78 + rand() * 0.28), sc, sunBias * (0.84 + rand() * 0.34), treeHue);
        }
      }
    }
    // Crown apex pillow to close bare top gaps in elevated view.
    for (let k = 0; k < 3; k++) {
      const topPos = p3.clone().add(new T.Vector3((rand() - 0.5) * 2.2, 1.5 + rand() * 1.6, (rand() - 0.5) * 2.2));
      const sc = 2.6 + rand() * 1.2;
      tuft(topPos, sc, sc * 0.82, sc, 0.98 + rand() * 0.24, treeHue);
    }
  }

  // Dense, grounded organic hedges with clean path breaks.
  for (const [x, z, X, Z] of hedges) {
    for (let d = 0.28; d < z - Z - 0.2; d += 0.34) {
      const u = x + ((X - x) * d) / (z - Z);
      const tint = 0xcfe2a2;
      tuft(
        new T.Vector3(u + (rand() - 0.5) * 0.22, 0.88 + rand() * 0.14, z - d),
        1.08 + rand() * 0.22,
        0.92 + rand() * 0.18,
        1.08,
        0.82 + rand() * 0.32,
        tint,
      );
      tuft(
        new T.Vector3(u + (rand() < 0.5 ? -0.34 : 0.34), 0.46 + rand() * 0.1, z - d),
        0.96,
        0.82,
        0.96,
        0.64 + rand() * 0.24,
        0xaed08a,
      );
    }
  }

  // Grounded lush planter beds beside G0 right logo pier (replaces poking faceted green icosahedron!).
  const gatePlants: Entry[] = [];
  for (let i = 0; i < 24; i++) {
    dummy.position.set(5.15 + rand() * 3.85, 0.48 + rand() * 0.36, 1.38 + rand() * 0.48);
    dummy.rotation.set((rand() - 0.5) * 0.6, rand() * Math.PI * 2, (rand() - 0.5) * 0.5);
    const sc = 0.82 + rand() * 0.36;
    dummy.scale.set(sc, sc * 0.9, sc);
    dummy.updateMatrix();
    gatePlants.push({
      matrix: dummy.matrix.clone(),
      tint: new T.Color(0xcde29c).multiplyScalar(0.76 + rand() * 0.34),
    });
  }
  // Lush natural shrubs replacing the faceted green footballs behind left boundary wall & left booth corner.
  const wallShrubs: Entry[] = [];
  for (const [sx, sz] of [
    [11.4, -1.6],
    [14.2, -1.6],
    [16.8, -1.55],
    [19.6, -1.55],
    [22.3, -1.55],
    [21.9, 1.15],
  ]) {
    for (let k = 0; k < 5; k++) {
      dummy.position.set(
        sx + (rand() - 0.5) * 1.35,
        0.78 + rand() * 0.72,
        sz + (rand() - 0.5) * 0.95,
      );
      dummy.rotation.set((rand() - 0.5) * 0.6, rand() * Math.PI * 2, (rand() - 0.5) * 0.5);
      const sc = 1.08 + rand() * 0.42;
      dummy.scale.set(sc, sc * 0.88, sc);
      dummy.updateMatrix();
      wallShrubs.push({
        matrix: dummy.matrix.clone(),
        tint: new T.Color(0xc4de9a).multiplyScalar(0.74 + rand() * 0.36),
      });
    }
  }

  // Build single merged curved-bark geometry (1 draw call for all 23 trees!).
  const barkGeo = new T.BufferGeometry();
  barkGeo.setAttribute('position', new T.Float32BufferAttribute(wPos, 3));
  barkGeo.setAttribute('normal', new T.Float32BufferAttribute(wNorm, 3));
  barkGeo.setAttribute('uv', new T.Float32BufferAttribute(wUv, 2));
  barkGeo.setAttribute('color', new T.Float32BufferAttribute(wCol, 3));
  barkGeo.setAttribute('aWash', new T.Float32BufferAttribute(wWash, 1));
  barkGeo.setIndex(wIdx);
  barkGeo.computeBoundingSphere();
  const barkMesh = new T.Mesh(barkGeo, barkMat);
  barkMesh.name = 'Arrival / bark';
  barkMesh.castShadow = true;
  barkMesh.receiveShadow = true;
  group.add(barkMesh);

  // Mottled dark-leaf texture wrapping existing solid hedge cores so gaps never show flat grey/green.
  const backdrop = document.createElement('canvas');
  backdrop.width = backdrop.height = 256;
  const brush = backdrop.getContext('2d')!;
  brush.fillStyle = '#2d3f22';
  brush.fillRect(0, 0, 256, 256);
  for (let j = -1; j <= 2; j++) {
    for (let i = -1; i <= 2; i++) {
      brush.drawImage(leaf.map!.image, i * 116 - 50, j * 116 - 50, 224, 224);
    }
  }
  const matMap = new T.CanvasTexture(backdrop);
  matMap.colorSpace = T.SRGBColorSpace;
  matMap.wrapS = matMap.wrapT = T.RepeatWrapping;
  const core = new T.MeshStandardMaterial({ map: matMap, color: 0x76955a, roughness: 0.94 });

  const hedgeCopies = new Map<T.Mesh, T.BufferGeometry>();
  const clipped = new Map<T.Mesh, T.BufferGeometry>();
  root.updateWorldMatrix(true, true);
  const inv = root.matrixWorld.clone().invert();

  function trimHedges(m: T.Mesh) {
    if (clipped.has(m)) return clipped.get(m);
    const g = m.geometry;
    const p = g.getAttribute('position');
    const idx = g.index;
    if (!idx || Array.isArray(m.material) || !/^(Rain|Neem|Oak|Forest|Leaf|Olive|Hedge|Lime)$/.test(m.material.name))
      return;
    const isLawn = m.name.startsWith('TREES____Lawn_and_palms');
    const toLocal = inv.clone().multiply(m.matrixWorld);
    const point = new T.Vector3();
    const keep: number[] = [];
    for (let i = 0; i < idx.count; i += 3) {
      const a = idx.getX(i);
      const b = idx.getX(i + 1);
      const c = idx.getX(i + 2);
      point.fromBufferAttribute(p, a).applyMatrix4(toLocal);
      const { x, y, z } = point;
      // Clip avenue low decorative tufts replaced by our lush instanced hedges.
      if (!isLawn && y < 1.85 && z > -103 && ((x > 38 && x < 41 && z < -16) || (x > 25 && x < 29 && z < -32)))
        continue;
      // Clip faceted R05 icosahedron shrubs right in front of G0 pier, left booth corner & left boundary wall.
      if (isLawn && y < 2.6 && ((z > 0.2 && x > 36 && x < 44) || (z > -4.6 && z < 2.5 && x > 6 && x < 27)))
        continue;
      if (m.name.startsWith('TREES____Gate_grove') && y < 2.6 && z > -4.6 && x > 6 && x < 27.5)
        continue;
      keep.push(a, b, c);
    }
    if (keep.length === idx.count) return;
    const copy = g.clone();
    copy.setIndex(keep);
    clipped.set(m, copy);
    return copy;
  }

  const batches: T.InstancedMesh[] = [];
  function batch(name: string, list: Entry[], geo: T.BufferGeometry, mat: T.Material, reduce = false) {
    if (!list.length) return;
    const inst = new T.InstancedMesh(geo, mat, list.length);
    inst.name = 'Arrival / ' + name;
    const order = reduce ? [0, 2, 1, 3].flatMap((k) => list.filter((_, i) => i % 4 === k)) : list;
    order.forEach(({ matrix, tint }, i) => {
      inst.setMatrixAt(i, matrix);
      inst.setColorAt(i, tint);
    });
    inst.computeBoundingSphere();
    inst.castShadow = inst.receiveShadow = true;
    if (reduce) {
      const worldCenter = new T.Vector3();
      inst.onBeforeRender = (_renderer, _scene, camera) => {
        worldCenter.copy(inst.boundingSphere!.center).applyMatrix4(inst.matrixWorld);
        const d = camera.position.distanceTo(worldCenter);
        inst.count = Math.ceil(list.length / (d > 135 ? 2 : 1));
      };
    }
    group.add(inst);
    batches.push(inst);
  }

  batch('pier foliage', gatePlants, clusterGeo, leaf);
  const pier = batches[0];
  group.remove(pier);
  batch('wall shrubs', wallShrubs, clusterGeo, leaf);
  foliage.forEach((list, i) => batch('leaves ' + i, list, clusterGeo, leaf, true));

  const swaps = new Map<T.Mesh, T.BufferGeometry>();
  for (const child of root.children) {
    if (!/^TREES____(Avenue|Gate_grove|Lawn_and_palms)/.test(child.name)) continue;
    const candidates = child.name.includes('Avenue')
      ? nearTrunks.filter((t) => t.lz <= -11 && t.lx > 25)
      : child.name.includes('Gate_grove')
        ? nearTrunks.filter((t) => t.lx <= 23 && t.lz <= -6)
        : nearTrunks.filter((t) => t.lz > -6);
    const partition = partitionAvenueMeshes(child, inv, candidates, candidates);
    for (const [m, keep] of partition.perMeshKeepIndices) {
      if (!keep || m.name.endsWith('_pilot_kept')) continue;
      const replacement = m.geometry.clone();
      replacement.setIndex(keep);
      swaps.set(m, replacement);
    }
  }

  return {
    group,
    pier,
    swaps,
    core,
    hedgeCopies,
    trimHedges,
    dispose() {
      swaps.forEach((g) => g.dispose());
      hedgeCopies.forEach((g) => g.dispose());
      clipped.forEach((g) => g.dispose());
      matMap.dispose();
      core.dispose();
      batches.forEach((b) => b.dispose());
      barkGeo.dispose();
      barkMat.dispose();
      clusterGeo.dispose();
      leaf.map?.dispose();
      leaf.dispose();
    },
  };
}

// Preserve far instances of the optional pilot without mutating shared source buffers.
export function distantInstances(source: T.InstancedMesh) {
  const attr = new T.InstancedBufferAttribute(new Float32Array(source.instanceMatrix.array), 16);
  const matrix = new T.Matrix4();
  for (let i = 0; i < attr.count; i++) {
    matrix.fromArray(attr.array, i * 16);
    if (matrix.elements[14] > -98) matrix.makeScale(0, 0, 0).toArray(attr.array, i * 16);
  }
  return attr;
}
