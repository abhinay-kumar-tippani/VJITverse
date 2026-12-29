import * as T from 'three';
import { appendTaperedTube, buildSprigClusterGeometry, nearTrunks } from '../arrival-v1/planting';
import { random } from '../arrival-v1/surfaces';

const hedges = [
  [39.48, -18, 39.48, -101],
  [26.81, -34, 27.08, -51],
  [27.26, -65, 27.52, -92],
];

/**
 * Richer natural olive-neem foliage atlas matching V02-S002.jpg & V04-S004.jpg:
 * deeper shaded interior pockets, restrained olive-green midtones (never neon chartreuse!),
 * crisp fine sunlit outer leaflets, and full RGB bleed into transparent pixels to prevent aliasing halos.
 */
export function buildNaturalFoliageMaterial() {
  const S = 384;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const c = canvas.getContext('2d')!;
  const rand = random(821);
  c.scale(S / size, S / size);

  // Compound leaves on small stems. Branch fans leave a broken silhouette
  // when three bent sprays cross, even in a close view of a low bough.
  for (let i = 0; i < 25; i++) {
    const theta = i * 2.39996 + rand() * 0.28;
    const reach = 67 + rand() * 45;
    const base = (rand() - 0.5) * 42;
    const hue = 70 + rand() * 21;
    const light = 23 + rand() * 25;
    c.save();
    c.translate(128, 128);
    c.rotate(theta);
    c.beginPath();
    c.moveTo(-4, 0);
    c.quadraticCurveTo(reach * 0.46, base, reach, base * 0.3);
    c.strokeStyle = '#524127';
    c.lineWidth = 1.1;
    c.stroke();
    for (let k = 0; k < 11; k++) {
      const t = 0.12 + 0.081 * k;
      const u = t * reach;
      const v = 2 * (1 - t) * t * base + t * t * base * 0.3;
      for (const sign of [-1, 1]) {
        const len = 8 + rand() * 13 - 3 * t;
        const w = len * (0.16 + rand() * 0.119);
        const y = light + rand() * 10 + 9 * t;
        c.save();
        c.translate(u, v);
        c.rotate(sign * (0.44 + rand() * 0.95) + base / 140);
        c.fillStyle = 'hsl(' + hue + ', ' + (29 + rand() * 18) + '%, ' + y + '%)';
        c.beginPath();
        c.moveTo(0, 0);
        c.quadraticCurveTo(len * 0.34, -w * 1.65, len, -w * 0.34);
        c.quadraticCurveTo(len * 0.5, w * 1.6, 0, 0);
        c.fill();
        c.fillStyle = 'rgba(46,50,15,.22)';
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo(len, -w * 0.34);
        c.quadraticCurveTo(len * 0.5, w * 1.6, 0, 0);
        c.fill();
        c.restore();
      }
    }
    c.restore();
  }

  const img = c.getImageData(0, 0, S, S);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 40) {
      d[i] = 36;
      d[i + 1] = 56;
      d[i + 2] = 28;
    }
  }
  c.putImageData(img, 0, 0);

  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = true;

  const mat = new T.MeshLambertMaterial({
    map,
    side: T.DoubleSide,
    alphaTest: 0.38,
    emissive: 0x0c1407,
  });
  mat.customProgramCacheKey = () => 'vj-sprays-4';
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      [
        '#include <lights_fragment_end>',
        'vec3 vjFView = normalize(vViewPosition);',
        '#if NUM_DIR_LIGHTS > 0',
        'vec3 vjFSunV = directionalLights[0].direction;',
        'float vjTrans = pow(clamp(dot(-vjFView, vjFSunV), 0.0, 1.0), 2.8) * 0.3;',
        'reflectedLight.indirectDiffuse += diffuseColor.rgb * (vec3(0.12, 0.13, 0.07) + vec3(1.45, 1.25, 0.62) * vjTrans);',
        '#endif',
      ].join('\n'),
    );
  };
  return mat;
}

/**
 * Rebuild ONLY the 23 arrival-avenue trees (exact registered trunk positions) with:
 * - Natural dark furrowed bark (minimal subtle weathered base wash matching V04-S004 / V04-S005)
 * - Strongly varied fork heights (`0.26..0.56`), asymmetrical arching limbs & irregular crowns
 * - Distinct dark crown interiors + warm sunlit olive tips + genuine sky gaps (no repetitive umbrellas!)
 * - Varied, grounded hedge silhouette keeping both Library approach breaks intact.
 */
export function buildRefinedArrivalTrees(barkSource: T.MeshStandardMaterial) {
  const rand = random(9091);
  const group = new T.Group();
  group.name = 'ArrivalStudy07 / natural avenue trees';

  const barkMat = barkSource.clone();
  barkMat.vertexColors = true;
  barkMat.color.setHex(0x968270);
  barkMat.roughness = 0.94;
  barkMat.name = 'ArrivalStudy07 / natural dark bark';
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
          'vec3 limeCol = vec3(0.64, 0.61, 0.54) * (0.76 + clamp(bLum * 2.0, 0.0, 0.35));',
          'diffuseColor.rgb = mix(diffuseColor.rgb, limeCol, clamp(vVjWash * 0.48, 0.0, 0.48));',
        ].join('\n'),
      );
  };

  const leafMat = buildNaturalFoliageMaterial();
  const clusterGeo = buildSprigClusterGeometry();

  const wPos: number[] = [];
  const wNorm: number[] = [];
  const wUv: number[] = [];
  const wCol: number[] = [];
  const wWash: number[] = [];
  const wIdx: number[] = [];

  type Entry = { matrix: T.Matrix4; tint: T.Color };
  const foliage: Entry[][] = [[], [], [], []];
  const dummy = new T.Object3D();

  const pushLeaf = (pos: T.Vector3, w: number, h: number, light: number, hueHex: number) => {
    dummy.position.copy(pos);
    dummy.rotation.set((rand() - 0.5) * 1.1, rand() * Math.PI * 2, (rand() - 0.5) * 1.1);
    dummy.scale.set(w, h, w * (0.9 + rand() * 0.22));
    dummy.updateMatrix();
    const bucket = Math.max(0, Math.min(3, Math.floor(-pos.z / 27)));
    foliage[bucket].push({
      matrix: dummy.matrix.clone(),
      tint: new T.Color(hueHex).multiplyScalar(light * 0.76),
    });
  };

  // Authentic subdued tropical avenue hues (olive, deep neem, sage, warm sunlit leaf).
  const palette = [0xd1ce93, 0xb2c786, 0xe5e5bb, 0xcad79f, 0xe7d69d, 0xb6cd97];

  const forks = new Map<number, T.Vector3>();
  nearTrunks.forEach(({ lx, lz, r }, idx) => {
    const isBehindGate = lz > -6;
    const isNearASign = lx < 27 && lz < -50 && lz > -66;
    const treeHue = palette[Math.floor(rand() * palette.length)];

    // Much stronger per-tree height & crown-shape diversity (breaks uniform row look!).
    const heightArchetype = idx % 3 === 0 ? 1.16 : idx % 3 === 1 ? 0.92 : 1.04;
    const atPier = lx > 39 && lz > -12;
    const H = atPier ? 11.9 : (5.65 + 17.0 * r + rand() * 2.4) * heightArchetype;
    const crownRadius = (4.2 + 8.5 * r) * (0.87 + rand() * 0.29);
    const towardCentre = lx > 34 ? -1 : 1;
    const leanX = towardCentre * (0.35 + rand() * 1.05);
    const leanZ = (rand() - 0.5) * 1.1;
    // Restrained very-low weathered wash only on alternating older trunks (matches V04-S004/S005).
    const washH = idx % 4 === 0 ? 0.72 + rand() * 0.18 : 0.28 + rand() * 0.14;

    const p0 = new T.Vector3(lx, 0.0, lz);
    const p1 = new T.Vector3(lx + leanX * 0.12, 1.1 + rand() * 0.5, lz + leanZ * 0.12);
    const p2 = new T.Vector3(lx + leanX * 0.45, H * (0.3 + rand() * 0.12), lz + leanZ * 0.48);
    forks.set(lz, p2);
    const p3 = new T.Vector3(lx + leanX * 0.85, H * 0.62, lz + leanZ * 0.78);
    const p4 = new T.Vector3(lx + leanX * 1.04, H * 0.82, lz + leanZ * 0.95);
    const barkTint = 0.72 + rand() * 0.34;
    appendTaperedTube(
      wPos,
      wNorm,
      wUv,
      wCol,
      wWash,
      wIdx,
      [p0, p1, p2, p3, p4],
      r * 1.1,
      r * 0.14,
      8,
      10,
      washH,
      true,
      rand() * Math.PI * 2,
      barkTint,
    );

    const boughCount = atPier ? 12 : 8 + (idx % 2);
    const phase = rand() * Math.PI * 2;
    // Varied fork heights per tree (0.28..0.52) so neighbouring trees never fork on one flat horizon line!
    const forkBase = isNearASign ? 0.52 : 0.28 + (idx % 4) * 0.068;

    for (let i = 0; i < boughCount; i++) {
      const theta = i * 2.39996 + phase + (rand() - 0.5) * 0.5;
      const dirX = Math.cos(theta);
      const dirZ = Math.sin(theta);
      let spread = crownRadius * (0.58 + rand() * 0.58);
      // Encourage overarching rain-tree canopy across avenue while keeping gaps!
      if (dirX * towardCentre > 0.25) spread *= 1.18 + rand() * 0.15;
      if (isBehindGate && dirZ > 0.35) spread *= 0.64;

      const tStart = forkBase + (i / boughCount) * 0.48;
      const start = new T.CatmullRomCurve3([p0, p1, p2, p3, p4]).getPoint(0.25 + 0.48 * tStart);
      const archLift = H * (0.14 + rand() * 0.16);
      const mid = new T.Vector3(
        start.x + dirX * spread * 0.41 - dirZ * 0.41,
        start.y + archLift + (isBehindGate ? 0.35 : 0),
        start.z + dirZ * spread * 0.41 + dirX * 0.41,
      );
      const tip = new T.Vector3(
        start.x + dirX * spread,
        H * (0.64 + (i / boughCount) * 0.22 + (rand() - 0.4) * 0.16) + (isBehindGate ? 0.75 : 0),
        start.z + dirZ * spread,
      );
      // The right-hand crown frames the top of the pier and clears its sign.
      if (atPier) {
        tip.z = Math.min(tip.z, -1.9);
        if (tip.x < 38 && tip.z > -9) {
          tip.y = Math.max(tip.y, 11.7);
          mid.y = Math.max(mid.y, 9.2);
        }
      }
      if (isNearASign && tip.y < 4.55) tip.y = 4.55 + rand() * 0.9;

      appendTaperedTube(
        wPos,
        wNorm,
        wUv,
        wCol,
        wWash,
        wIdx,
        [start, mid, tip],
        r * 0.56,
        r * 0.105,
        5,
        5,
        0,
        false,
        0,
        barkTint * 0.9,
      );

      // Dark shaded interior pocket along inner limb (gives real canopy depth & contrast!).
      if (i % 3 !== 2) {
        const innerPos = start
          .clone()
          .lerp(mid, 0.72)
          .add(new T.Vector3((rand() - 0.5) * 0.8, 0.25, (rand() - 0.5) * 0.8));
        pushLeaf(innerPos, 3.25 + rand() * 0.9, 2.0 + rand() * 0.5, 0.54 + rand() * 0.14, treeHue);
      }

      const curve = new T.CatmullRomCurve3([start, mid, tip]);
      const bend = curve.getPoint(0.54);
      pushLeaf(bend.clone().add(new T.Vector3(0.24, 0.53, -0.18)), 3.3, 2.3, 0.79, treeHue);
      for (let j = 0; j < 2; j++) {
        const subOff = new T.Vector3((rand() - 0.5) * 1.45, 0.15 + rand() * 0.85, (rand() - 0.5) * 1.45);
        const subMid = curve.getPoint(0.59 + j * 0.25);
        const subEnd = tip.clone().add(subOff);
        subEnd.x += dirZ * (j === 0 ? 0.94 : -0.78);
        subEnd.z -= dirX * (j === 0 ? 0.94 : -0.78);
        if (atPier) subEnd.z = Math.min(subEnd.z, -1.7);
        if (isNearASign && subEnd.y < 4.35) subEnd.y = 4.35 + rand() * 0.8;
        appendTaperedTube(
          wPos,
          wNorm,
          wUv,
          wCol,
          wWash,
          wIdx,
          [subMid, subEnd],
          r * 0.13,
          r * 0.045,
          4,
          2,
          0,
          false,
          0,
          barkTint * 0.82,
        );

        const sunBias = Math.max(0.68, Math.min(1.38, (subEnd.y / H) * 1.17 + dirX * 0.17));
        for (let k = 0; k < 3; k++) {
          const anchor = k === 2 ? subMid.clone().lerp(subEnd, 0.42) : subEnd;
          const cPos = anchor
            .clone()
            .add(new T.Vector3((rand() - 0.5) * 1.15, (rand() - 0.38) * 0.82, (rand() - 0.5) * 1.15));
          // Keep clean opening directly behind red G0 lettering.
          if (isBehindGate && cPos.z > -1.5 && cPos.x > 27.4 && cPos.x < 39.8 && cPos.y < 8.4) continue;
          const sc = (2.25 + rand() * 1.65) * (k === 0 ? 1.12 : 0.88);
          // Random darker inner / brighter outer leaf shade variation.
          const layerShade = k === 2 ? 0.78 : 0.96;
          pushLeaf(
            cPos,
            sc,
            sc * (0.54 + rand() * 0.36),
            sunBias * layerShade * (0.86 + rand() * 0.28),
            treeHue,
          );
        }
      }
    }

    // Irregular crown apex clusters leaving real dappled sky openings & keeping G0 title crisp.
    for (let k = 0; k < 2 + (idx % 2); k++) {
      const topPos = p4
        .clone()
        .add(new T.Vector3((rand() - 0.5) * 2.8, 0.6 + rand() * 1.5, (rand() - 0.5) * 2.8));
      if (isBehindGate && topPos.x > 33.5 && topPos.x < 40.5 && topPos.z > -1.8)
        topPos.x = 41.2 + rand() * 1.4;
      const sc = 3.5 + rand() * 1.6;
      pushLeaf(topPos, sc, sc * 0.74, 0.96 + rand() * 0.22, treeHue);
    }
  });

  // Interlocking high branches from the existing trees on either side.
  // Leave a gap toward the sun so the open roof casts its own pattern.
  const fronds = random(781);
  const crowns = [
    [
      [43.06, 4.5, -5.31],
      [40.4, 8.56, -3.9],
      [37.9, 10.42, -2.4],
      [33.0, 12.3, -2.6],
      [30.5, 13.4, -1.55],
    ],
    [
      [43.06, 4.5, -5.31],
      [41.15, 8.8, -4.04],
      [41.7, 10.6, -2.7],
      [42.7, 11.57, 0.16],
    ],
    [
      [43.06, 4.5, -5.31],
      [44.8, 5.91, -3.02],
      [46.8, 6.69, -1.75],
      [45.06, 7.62, 0.54],
    ],
    [
      [26.62, 3.6, -15],
      [27.5, 7.2, -11.35],
      [28.7, 9.4, -7.39],
      [27.16, 11.8, -4.86],
      [25.61, 12.4, -1.05],
    ],
    [
      [26.62, 3.6, -15],
      [28.3, 6.3, -12.35],
      [30.7, 8.97, -9.76],
      [33.75, 10.7, -8.56],
      [35.36, 11.85, -6.75],
    ],
    [
      [26.62, 3.6, -15],
      [28.32, 8.16, -9.24],
      [30.49, 10.83, -5.99],
      [32.5, 11.1, -4.0],
      [36.2, 10.56, -3.98],
    ],
    [
      [26.62, 3.6, -15],
      [27.1, 7.54, -10.22],
      [28.3, 9.1, -7.5],
      [28.4, 10.83, -0.6],
      [30.8, 11.04, 1.76],
    ],
  ];
  for (const path of crowns) {
    const points = path.map(([x, y, z]) => new T.Vector3(x, y, z));
    const fork = forks.get(points[0].z);
    if (!fork) continue;
    points[0].copy(fork);
    appendTaperedTube(wPos, wNorm, wUv, wCol, wWash, wIdx, points, 0.131, 0.024, 7, 14, 0, false, 0, 0.89);
    const curve = new T.CatmullRomCurve3(points);
    for (let k = 0; k < 9; k++) {
      const p = curve.getPoint(0.46 + 0.066 * k);
      const end = p
        .clone()
        .add(
          new T.Vector3(
            (fronds() - 0.5) * 3.3,
            0.66 + fronds() * 1.1,
            (k % 2 ? 1 : -1) * (0.75 + fronds() * 1.28),
          ),
        );
      const mid = p.clone().lerp(end, 0.53);
      mid.y += 0.34;
      appendTaperedTube(
        wPos,
        wNorm,
        wUv,
        wCol,
        wWash,
        wIdx,
        [p, mid, end],
        0.069,
        0.01,
        5,
        5,
        0,
        false,
        0,
        0.76,
      );
      for (let j = 0; j < 5; j++) {
        const tip = end
          .clone()
          .lerp(mid, fronds())
          .add(new T.Vector3((fronds() - 0.5) * 2.25, fronds() - 0.52, (fronds() - 0.5) * 1.38));
        if (tip.y < 9.5 && tip.z > -7.2 && tip.x < 43.4) continue;
        pushLeaf(
          tip,
          2.12 + fronds() * 1.68,
          1.61 + fronds(),
          0.43 + fronds() * 0.53,
          palette[k % palette.length],
        );
      }
    }
  }

  // Grounded irregular hedges (varied heights/depths; exact breaks at A Block library preserved!).
  for (const [x, z, X, Z] of hedges) {
    for (let d = 0.28; d < z - Z - 0.2; d += 0.34) {
      const u = x + ((X - x) * d) / (z - Z);
      const waveH = 0.76 + Math.sin((z - d) * 0.45) * 0.14 + rand() * 0.18;
      pushLeaf(
        new T.Vector3(u + (rand() - 0.5) * 0.26, waveH, z - d),
        1.0 + rand() * 0.28,
        0.78 + rand() * 0.26,
        0.76 + rand() * 0.3,
        palette[(Math.floor(d * 3) + 1) % palette.length],
      );
      pushLeaf(
        new T.Vector3(u + (rand() < 0.5 ? -0.34 : 0.34), 0.44 + rand() * 0.12, z - d),
        0.92,
        0.76,
        0.58 + rand() * 0.2,
        0x799660,
      );
    }
  }

  // Layered leaf sprays between the wall and the existing right-hand tree.
  for (let i = 0; i < 35; i++) {
    const y = 0.75 + fronds() * 3.27;
    pushLeaf(
      new T.Vector3(43.35 + fronds() * 1.4, y, -0.97 - fronds() * 3),
      1.85 + fronds(),
      1.79 + fronds(),
      0.68 + fronds() * 0.33,
      palette[i % palette.length],
    );
  }
  // Clipped foliage beside the east end of the low boundary wall.
  for (let i = 0; i < 36; i++) {
    const y = 0.52 + fronds() * 2.86;
    pushLeaf(
      new T.Vector3(44.5 + fronds() * 2.65, y, -1.41 - fronds() * 2.57),
      1.69 + fronds(),
      1.94 + fronds(),
      0.76 + fronds() * 0.37,
      palette[i % palette.length],
    );
  }
  // A low border along the two grass strips, stopping at the first opening.
  for (let d = 8.8; d < 21.9; d += 0.48) {
    for (const x of [27.1, 39.38]) {
      const y = 0.32 + fronds() * 0.27;
      pushLeaf(
        new T.Vector3(x + fronds() * 0.15, y, -d),
        1.2 + fronds() * 0.44,
        2 * y + 0.31,
        0.67 + fronds() * 0.41,
        0xb9c886,
      );
    }
  }

  // Softer grounded wall shrubs replacing the 3 sparse shrubs behind west wall in 08-gate-closer.png.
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
      dummy.position.set(sx + (rand() - 0.5) * 1.35, 0.72 + rand() * 0.65, sz + (rand() - 0.5) * 0.9);
      dummy.rotation.set((rand() - 0.5) * 0.6, rand() * Math.PI * 2, (rand() - 0.5) * 0.5);
      const sc = 1.05 + rand() * 0.38;
      dummy.scale.set(sc, sc * 0.85, sc);
      dummy.updateMatrix();
      wallShrubs.push({
        matrix: dummy.matrix.clone(),
        tint: new T.Color(0x9ab57c).multiplyScalar(0.7 + rand() * 0.32),
      });
    }
  }

  const barkGeo = new T.BufferGeometry();
  barkGeo.setAttribute('position', new T.Float32BufferAttribute(wPos, 3));
  barkGeo.setAttribute('normal', new T.Float32BufferAttribute(wNorm, 3));
  barkGeo.setAttribute('uv', new T.Float32BufferAttribute(wUv, 2));
  barkGeo.setAttribute('color', new T.Float32BufferAttribute(wCol, 3));
  barkGeo.setAttribute('aWash', new T.Float32BufferAttribute(wWash, 1));
  barkGeo.setIndex(wIdx);
  barkGeo.computeBoundingSphere();

  const barkMesh = new T.Mesh(barkGeo, barkMat);
  barkMesh.name = 'ArrivalStudy07 / avenue bark';
  barkMesh.castShadow = barkMesh.receiveShadow = true;
  group.add(barkMesh);

  const batches: T.InstancedMesh[] = [];
  const mkBatch = (name: string, list: Entry[]) => {
    if (!list.length) return;
    const inst = new T.InstancedMesh(clusterGeo, leafMat, list.length);
    inst.name = 'ArrivalStudy07 / ' + name;
    list.forEach(({ matrix, tint }, i) => {
      inst.setMatrixAt(i, matrix);
      inst.setColorAt(i, tint);
    });
    inst.castShadow = inst.receiveShadow = true;
    inst.computeBoundingSphere();
    group.add(inst);
    batches.push(inst);
  };
  mkBatch('wall shrubs', wallShrubs);
  foliage.forEach((list, i) => mkBatch('leaves ' + i, list));

  return {
    group,
    leafMat,
    clusterGeo,
    dispose() {
      batches.forEach((b) => b.dispose());
      barkGeo.dispose();
      barkMat.dispose();
      clusterGeo.dispose();
      leafMat.map?.dispose();
      leafMat.dispose();
    },
  };
}
