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
  const S = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const c = canvas.getContext('2d')!;
  const rand = random(821);
  c.clearRect(0, 0, S, S);

  c.strokeStyle = '#33281d';
  c.lineWidth = 1.8;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + rand() * 0.4;
    c.beginPath();
    c.moveTo(S * 0.5, S * 0.5);
    c.lineTo(S * 0.5 + Math.cos(a) * 56, S * 0.5 + Math.sin(a) * 56);
    c.stroke();
  }

  const drawPass = (pass: 'deep' | 'mid' | 'tip') => {
    const count = pass === 'deep' ? 46 : pass === 'mid' ? 62 : 36;
    for (let i = 0; i < count; i++) {
      const ang = i * 2.39996 + rand() * 0.6;
      const maxR = pass === 'deep' ? 66 : pass === 'mid' ? 94 : 102;
      const rad = (pass === 'deep' ? 4 : 14) + Math.pow(rand(), 0.72) * maxR;
      const cx = S * 0.5 + Math.cos(ang) * rad;
      const cy = S * 0.5 + Math.sin(ang) * rad * 0.95;
      const lw = (pass === 'deep' ? 10.5 : pass === 'mid' ? 8.6 : 6.8) + rand() * 5.2;
      const lh = lw * (0.42 + rand() * 0.22);
      const rot = ang + (rand() - 0.5) * 1.15;
      // Rich Hyderabad rain-tree/neem hues: slightly cooler deeper shadows, muted warm-olive sun tips.
      const hue = 84 + rand() * 24;
      const sat = pass === 'deep' ? 28 : pass === 'mid' ? 32 : 36;
      const lum = pass === 'deep' ? 20 + rand() * 8 : pass === 'mid' ? 31 + rand() * 11 : 44 + rand() * 12;
      c.save();
      c.translate(cx, cy);
      c.rotate(rot);
      c.fillStyle = `hsl(${hue.toFixed(0)} ${sat}% ${lum.toFixed(0)}%)`;
      c.beginPath();
      c.moveTo(-lw, 0);
      c.quadraticCurveTo(-lw * 0.2, -lh, lw, 0);
      c.quadraticCurveTo(-lw * 0.2, lh, -lw, 0);
      c.fill();
      if (pass !== 'deep') {
        c.strokeStyle = `hsla(${(hue - 8).toFixed(0)} ${sat}% ${(lum + 9).toFixed(0)}% / 0.38)`;
        c.lineWidth = 0.75;
        c.beginPath();
        c.moveTo(-lw * 0.7, 0);
        c.lineTo(lw * 0.65, 0);
        c.stroke();
      }
      c.restore();
    }
  };
  drawPass('deep');
  drawPass('mid');
  drawPass('tip');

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
    alphaTest: 0.32,
    emissive: 0x0e1808,
  });
  mat.customProgramCacheKey = () => 'vj-arrival-foliage-v3';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.vjSunDir = { value: new T.Vector3(0.62, 0.65, 0.44).normalize() };
    shader.fragmentShader =
      'uniform vec3 vjSunDir;\n' +
      shader.fragmentShader.replace(
        '#include <lights_fragment_end>',
        [
          '#include <lights_fragment_end>',
          'vec3 vjFView = normalize(vViewPosition);',
          'vec3 vjFSunV = normalize((viewMatrix * vec4(vjSunDir, 0.0)).xyz);',
          'float vjTrans = pow(clamp(dot(-vjFView, vjFSunV), 0.0, 1.0), 2.8) * 0.3;',
          'reflectedLight.indirectDiffuse += diffuseColor.rgb * (vec3(0.14, 0.19, 0.12) + vec3(0.95, 1.05, 0.58) * vjTrans);',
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
    foliage[bucket].push({ matrix: dummy.matrix.clone(), tint: new T.Color(hueHex).multiplyScalar(light) });
  };

  // Authentic subdued tropical avenue hues (olive, deep neem, sage, warm sunlit leaf).
  const palette = [0x9fb886, 0x8ea979, 0xadc392, 0x849c6e, 0xbec98e, 0x779065];

  nearTrunks.forEach(({ lx, lz, r }, idx) => {
    const isBehindGate = lz > -6;
    const isNearASign = lx < 27 && lz < -50 && lz > -66;
    const treeHue = palette[Math.floor(rand() * palette.length)];

    // Much stronger per-tree height & crown-shape diversity (breaks uniform row look!).
    const heightArchetype = idx % 3 === 0 ? 1.16 : idx % 3 === 1 ? 0.92 : 1.04;
    const H = (5.2 + 19.0 * r + rand() * 2.4) * heightArchetype * (isBehindGate ? 0.96 : 1.0);
    const crownRadius = (3.1 + 9.2 * r) * (0.86 + rand() * 0.34);
    const towardCentre = lx > 34 ? -1 : 1;
    const leanX = towardCentre * (0.35 + rand() * 1.05);
    const leanZ = (rand() - 0.5) * 1.1;
    // Restrained very-low weathered wash only on alternating older trunks (matches V04-S004/S005).
    const washH = idx % 4 === 0 ? 0.72 + rand() * 0.18 : 0.28 + rand() * 0.14;

    const p0 = new T.Vector3(lx, 0.0, lz);
    const p1 = new T.Vector3(lx + leanX * 0.12, 1.1 + rand() * 0.5, lz + leanZ * 0.12);
    const p2 = new T.Vector3(lx + leanX * 0.45, H * (0.3 + rand() * 0.12), lz + leanZ * 0.48);
    const p3 = new T.Vector3(lx + leanX * 0.85, H * 0.62, lz + leanZ * 0.78);
    const p4 = new T.Vector3(lx + leanX * 1.04, H * 0.82, lz + leanZ * 0.95);
    const barkTint = 0.72 + rand() * 0.34;
    appendTaperedTube(
      wPos, wNorm, wUv, wCol, wWash, wIdx,
      [p0, p1, p2, p3, p4],
      r * 1.1, r * 0.14,
      8, 10,
      washH, true, rand() * Math.PI * 2, barkTint,
    );

    const boughCount = isBehindGate ? 7 : 8 + (idx % 2);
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
      const start = p1.clone().lerp(p3, Math.min(0.95, tStart));
      const archLift = H * (0.14 + rand() * 0.16);
      const mid = new T.Vector3(
        start.x + dirX * spread * 0.52,
        start.y + archLift + (isBehindGate ? 0.35 : 0),
        start.z + dirZ * spread * 0.52,
      );
      const tip = new T.Vector3(
        start.x + dirX * spread,
        H * (0.64 + (i / boughCount) * 0.22 + (rand() - 0.4) * 0.16) + (isBehindGate ? 0.75 : 0),
        start.z + dirZ * spread,
      );
      if (isNearASign && tip.y < 4.55) tip.y = 4.55 + rand() * 0.9;

      appendTaperedTube(
        wPos, wNorm, wUv, wCol, wWash, wIdx,
        [start, mid, tip],
        r * 0.4, r * 0.11,
        5, 5,
        0, false, 0, barkTint * 0.9,
      );

      // Dark shaded interior pocket along inner limb (gives real canopy depth & contrast!).
      if (!isBehindGate && i % 2 === 0) {
        const innerPos = start.clone().lerp(mid, 0.72).add(new T.Vector3((rand() - 0.5) * 0.8, 0.25, (rand() - 0.5) * 0.8));
        pushLeaf(innerPos, 1.9 + rand() * 0.7, 1.45 + rand() * 0.4, 0.54 + rand() * 0.14, treeHue);
      }

      for (let j = 0; j < 2; j++) {
        const subOff = new T.Vector3((rand() - 0.5) * 1.45, 0.15 + rand() * 0.85, (rand() - 0.5) * 1.45);
        const subMid = mid.clone().lerp(tip, 0.4 + j * 0.32);
        const subEnd = tip.clone().add(subOff);
        if (isNearASign && subEnd.y < 4.35) subEnd.y = 4.35 + rand() * 0.8;
        appendTaperedTube(
          wPos, wNorm, wUv, wCol, wWash, wIdx,
          [subMid, subEnd],
          r * 0.13, r * 0.045,
          4, 2,
          0, false, 0, barkTint * 0.82,
        );

        const sunBias = Math.max(0.58, Math.min(1.18, (subEnd.y / H - 0.18) * 1.0 + dirX * 0.16));
        for (let k = 0; k < 3; k++) {
          const anchor = k === 2 ? subMid.clone().lerp(subEnd, 0.42) : subEnd;
          const cPos = anchor.clone().add(new T.Vector3((rand() - 0.5) * 1.15, (rand() - 0.38) * 0.82, (rand() - 0.5) * 1.15));
          // Keep clean opening directly behind red G0 lettering.
          if (isBehindGate && cPos.z > -1.5 && cPos.x > 27.4 && cPos.x < 39.8 && cPos.y < 8.4) continue;
          const sc = (1.85 + rand() * 1.25) * (k === 0 ? 1.12 : 0.88);
          // Random darker inner / brighter outer leaf shade variation.
          const layerShade = k === 2 ? 0.78 : 0.96;
          pushLeaf(cPos, sc, sc * (0.72 + rand() * 0.28), sunBias * layerShade * (0.86 + rand() * 0.28), treeHue);
        }
      }
    }

    // Irregular crown apex clusters leaving real dappled sky openings & keeping G0 title crisp.
    for (let k = 0; k < 2 + (idx % 2); k++) {
      const topPos = p4.clone().add(new T.Vector3((rand() - 0.5) * 2.8, 0.6 + rand() * 1.5, (rand() - 0.5) * 2.8));
      if (isBehindGate && topPos.x > 33.5 && topPos.x < 40.5 && topPos.z > -1.8) topPos.x = 41.2 + rand() * 1.4;
      const sc = 2.2 + rand() * 1.25;
      pushLeaf(topPos, sc, sc * 0.74, 0.96 + rand() * 0.22, treeHue);
    }
  });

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
      wallShrubs.push({ matrix: dummy.matrix.clone(), tint: new T.Color(0x9ab57c).multiplyScalar(0.7 + rand() * 0.32) });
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
