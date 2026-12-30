import * as T from 'three';
import { random } from '../arrival-v1/surfaces';

/**
 * Reversibly mask the unverified broken white centre dashes on `PATH____East_avenue_3`
 * strictly over the photographed entrance stretch (`z ∈ [-96.5, +5.5]`).
 * Crossings (`Avenue_kerbs_and_crossings_3`), the rest of the road (`z < -96.5`),
 * ground raycasting, map geometry, and every other road stay 100% untouched.
 */
export function buildMaskedCentreDashesGeometry(mesh: T.Mesh, pathRoot?: T.Object3D): T.BufferGeometry | null {
  const g = mesh.geometry;
  const pos = g.getAttribute('position');
  const idx = g.index;
  if (!pos || !idx) return null;
  const v = new T.Vector3();
  const toPlan = pathRoot
    ? pathRoot.matrixWorld.clone().invert().multiply(mesh.matrixWorld)
    : mesh.matrixWorld;
  const keep: number[] = [];
  for (let i = 0; i < idx.count; i += 3) {
    const a = idx.getX(i);
    const b = idx.getX(i + 1);
    const c = idx.getX(i + 2);
    let cz = 0;
    for (const k of [a, b, c]) {
      v.fromBufferAttribute(pos, k).applyMatrix4(toPlan);
      cz += v.z;
    }
    cz /= 3;
    if (cz >= -96.5 && cz <= 5.5) continue;
    keep.push(a, b, c);
  }
  if (keep.length === idx.count) return null;
  const copy = g.clone();
  copy.setIndex(keep);
  return copy;
}

/**
 * Build the three sculpted tapered terracotta planter pots seen along the right pier base
 * in V04-S003.jpg (placed strictly against `G0` local `z = 1.60` — clear of road & gates).
 */
export function buildRightPierPots(leafMat: T.Material) {
  const group = new T.Group();
  group.name = 'ArrivalStudy07 / terracotta pots';
  const rand = random(403);

  const potMat = new T.MeshStandardMaterial({
    color: 0xbe5d46,
    roughness: 0.86,
    metalness: 0.02,
  });
  const rimMat = new T.MeshStandardMaterial({
    color: 0xd77251,
    roughness: 0.82,
    metalness: 0.02,
  });
  const soilMat = new T.MeshStandardMaterial({
    color: 0x453528,
    roughness: 0.98,
    metalness: 0.0,
  });
  const frondMat = new T.MeshStandardMaterial({
    color: 0x5d8237,
    roughness: 0.72,
    side: T.DoubleSide,
  });

  // Tapered pot body + collar rim + recessed dark soil disc.
  const bodyGeo = new T.CylinderGeometry(0.268, 0.208, 0.44, 32);
  const rimGeo = new T.CylinderGeometry(0.292, 0.285, 0.061, 32);
  const soilGeo = new T.CircleGeometry(0.265, 14);
  soilGeo.rotateX(-Math.PI / 2);
  const bladeGeo = new T.PlaneGeometry(0.08, 0.46, 1, 3);
  const bp = bladeGeo.getAttribute('position');
  for (let i = 0; i < bp.count; i++) {
    const py = bp.getY(i) + 0.23;
    const t = py / 0.46;
    bp.setX(i, bp.getX(i) * (1 - t * 0.75));
    bp.setY(i, py);
    bp.setZ(i, t * t * 0.14);
  }
  bladeGeo.computeVertexNormals();

  const twigGeo = new T.CylinderGeometry(0.008, 0.021, 1, 7);
  const bark = new T.MeshStandardMaterial({ color: 0x67442c, roughness: 0.96 });
  const branches = new T.InstancedMesh(twigGeo, bark, 2 * 8);
  const up = new T.Vector3(0, 1, 0);
  let branchCount = 0;
  const stem = (a: T.Vector3, b: T.Vector3) => {
    const span = b.clone().sub(a);
    const q = new T.Quaternion().setFromUnitVectors(up, span.clone().normalize());
    branches.setMatrixAt(
      branchCount++,
      new T.Matrix4().compose(a.clone().lerp(b, 0.5), q, new T.Vector3(1, span.length(), 1)),
    );
  };
  const potted: T.InstancedMesh[] = [];
  const spots: [number, number, 'bush' | 'spiky' | 'ficus'][] = [
    [5.62, 1.6, 'bush'],
    [7.05, 1.6, 'spiky'],
    [8.48, 1.6, 'ficus'],
  ];
  const baseY = 0.235;
  const geometries: T.BufferGeometry[] = [bodyGeo, rimGeo, soilGeo, bladeGeo, twigGeo];
  const leafCluster = new T.PlaneGeometry(0.42, 0.42);
  geometries.push(leafCluster);

  spots.forEach(([x, z, style]) => {
    const unit = new T.Group();
    unit.position.set(x, baseY, z);
    unit.scale.set(1.3, 1.39, 1.3);

    const body = new T.Mesh(bodyGeo, potMat);
    body.position.y = 0.22;
    body.castShadow = body.receiveShadow = true;
    const rim = new T.Mesh(rimGeo, rimMat);
    rim.position.y = 0.46;
    rim.castShadow = rim.receiveShadow = true;
    const soil = new T.Mesh(soilGeo, soilMat);
    soil.position.y = 0.492;
    soil.receiveShadow = true;
    unit.add(body, rim, soil);

    if (style === 'spiky') {
      // Center agave/snake-plant rosette matching middle pot in V04-S003.jpg.
      const blades = new T.InstancedMesh(bladeGeo, frondMat, 11);
      const blade = new T.Object3D();
      for (let i = 0; i < blades.count; i++) {
        blade.position.y = 0.46;
        blade.rotation.y = (i / 11) * Math.PI * 2 + rand() * 0.25;
        blade.rotation.x = 0.25 + (i % 3) * 0.16;
        const sc = 0.78 + rand() * 0.38;
        blade.scale.set(sc, sc * (0.85 + rand() * 0.3), sc);
        blade.updateMatrix();
        blades.setMatrixAt(i, blade.matrix);
      }
      blades.castShadow = blades.receiveShadow = true;
      potted.push(blades);
      unit.add(blades);
    } else {
      // Airy clipped ornamental shrub in left/right pots (zero heavy sphere look).
      const root = new T.Vector3(x, baseY + 0.62, z);
      const fork = root.clone().add(new T.Vector3(0.015, style === 'ficus' ? 0.36 : 0.27, 0.02));
      stem(root, fork);
      for (let i = 0; i < 7; i++) {
        const angle = i * 2.4;
        stem(
          fork,
          fork
            .clone()
            .add(new T.Vector3(Math.sin(angle) * 0.177, 0.147 + 0.13 * (i % 2), Math.cos(angle) * 0.177)),
        );
      }
      const cards = style === 'ficus' ? 19 : 15;
      const leaves = new T.InstancedMesh(leafCluster, leafMat, cards);
      const card = new T.Object3D();
      for (let i = 0; i < cards; i++) {
        const ang = (i / cards) * Math.PI * 2 + rand() * 0.4;
        const r = 0.06 + rand() * 0.145;
        card.position.set(
          Math.cos(ang) * r,
          0.752 + (style === 'ficus' ? 0.09 : 0.02) + rand() * (style === 'ficus' ? 0.34 : 0.22),
          Math.sin(ang) * r,
        );
        card.rotation.set((rand() - 0.5) * 0.7, ang + rand() * 0.9, (rand() - 0.5) * 0.7);
        const sc = (style === 'ficus' ? 0.95 : 0.85) + rand() * 0.32;
        card.scale.set(sc, sc * 0.9, sc);
        card.updateMatrix();
        leaves.setMatrixAt(i, card.matrix);
        const color = style === 'ficus' ? (i % 4 ? 0xe9bd8d : 0xe28c4f) : 0xe6edab;
        leaves.setColorAt(i, new T.Color(color).multiplyScalar(0.79 + 0.16 * (i % 3)));
      }
      leaves.castShadow = leaves.receiveShadow = true;
      potted.push(leaves);
      unit.add(leaves);
    }
    group.add(unit);
  });

  branches.castShadow = branches.receiveShadow = true;
  group.add(branches);
  // Grounding contact stain right behind & beneath the three pots.
  const shadowC = document.createElement('canvas');
  shadowC.width = shadowC.height = 64;
  const ctx = shadowC.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(32,26,20,0.42)');
  grad.addColorStop(1, 'rgba(32,26,20,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const aoTex = new T.CanvasTexture(shadowC);
  const aoMat = new T.MeshBasicMaterial({
    map: aoTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const aoGeo = new T.PlaneGeometry(1.15, 0.92);
  aoGeo.rotateX(-Math.PI / 2);
  geometries.push(aoGeo);
  for (const [x, z] of spots) {
    const ao = new T.Mesh(aoGeo, aoMat);
    ao.position.set(x, baseY + 0.006, z);
    group.add(ao);
  }

  return {
    group,
    dispose() {
      geometries.forEach((g) => g.dispose());
      potMat.dispose();
      rimMat.dispose();
      soilMat.dispose();
      frondMat.dispose();
      branches.dispose();
      potted.forEach((mesh) => mesh.dispose());
      bark.dispose();
      aoTex.dispose();
      aoMat.dispose();
    },
  };
}

/**
 * Right-edge layered planting & unlettered blue directory silhouette matching V04-S004.jpg
 * (strictly behind x >= 40.3 so walkable road/kerb stay 100% clear; ZERO invented text).
 */
export function buildRightEdgeContext(clusterGeo: T.BufferGeometry, leafMat: T.Material) {
  const group = new T.Group();
  group.name = 'ArrivalStudy07 / right edge context';
  const rand = random(608);

  const postMat = new T.MeshStandardMaterial({ color: 0x3b4956, roughness: 0.55, metalness: 0.42 });
  const boardMat = new T.MeshStandardMaterial({ color: 0x184e8b, roughness: 0.52, metalness: 0.08 });
  const stripeMat = new T.MeshStandardMaterial({ color: 0xd9e4f0, roughness: 0.7 });
  const boxGeo = new T.BoxGeometry();

  // Tall unlettered blue directory frame silhouette (non-readable abstract lines — ZERO invented copy!).
  const dir = new T.Group();
  dir.position.set(41.15, 0.14, -18.5);
  dir.rotation.y = -0.18;
  const pL = new T.Mesh(boxGeo, postMat);
  pL.scale.set(0.08, 2.95, 0.08);
  pL.position.set(-0.62, 1.48, 0);
  const pR = new T.Mesh(boxGeo, postMat);
  pR.scale.set(0.08, 2.95, 0.08);
  pR.position.set(0.62, 1.48, 0);
  const panel = new T.Mesh(boxGeo, boardMat);
  panel.scale.set(1.22, 1.98, 0.07);
  panel.position.set(0, 1.95, 0);
  panel.castShadow = panel.receiveShadow = true;
  dir.add(pL, pR, panel);
  for (let i = 0; i < 9; i++) {
    const line = new T.Mesh(boxGeo, stripeMat);
    const w = i === 0 ? 0.65 : 0.72 + (i % 3) * 0.11;
    line.scale.set(w, i === 0 ? 0.055 : 0.025, 0.082);
    line.position.set(-0.46 + w / 2, 2.72 - i * 0.185, 0);
    dir.add(line);
  }
  group.add(dir);

  // Subtle layered evergreen background shrubs behind the right hedge (breaks the barren sage horizon!).
  const count = 64;
  const backShrubs = new T.InstancedMesh(clusterGeo, leafMat, count);
  backShrubs.name = 'ArrivalStudy07 / right planted backdrop';
  const dummy = new T.Object3D();
  const palette = [0x88a46c, 0x76945d, 0x9ab377, 0x678350];
  for (let i = 0; i < count; i++) {
    const z = -9.5 - (i / count) * 90 - (rand() - 0.5) * 1.4;
    const x = 40.9 + rand() * 3.8;
    const sc = 1.85 + rand() * 1.35;
    dummy.position.set(x, 0.92 + rand() * 1.05, z);
    dummy.rotation.set((rand() - 0.5) * 0.55, rand() * Math.PI * 2, (rand() - 0.5) * 0.55);
    dummy.scale.set(sc * 1.15, sc * 0.92, sc * 1.08);
    dummy.updateMatrix();
    backShrubs.setMatrixAt(i, dummy.matrix);
    backShrubs.setColorAt(
      i,
      new T.Color(palette[Math.floor(rand() * palette.length)]).multiplyScalar(0.82 + rand() * 0.24),
    );
  }
  backShrubs.castShadow = backShrubs.receiveShadow = true;
  backShrubs.computeBoundingSphere();
  group.add(backShrubs);

  return {
    group,
    dispose() {
      boxGeo.dispose();
      postMat.dispose();
      boardMat.dispose();
      stripeMat.dispose();
      backShrubs.dispose();
    },
  };
}
