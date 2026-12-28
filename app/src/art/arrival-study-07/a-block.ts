import * as T from 'three';

/**
 * Supported A Block (R8) east-frontage architectural finishes derived from V04-S005.jpg & V04-S009.jpg:
 * - Warm painted ochre horizontal bands below G+1 / G+2 sills and roof cornice (clear of windows & sign)
 * - Slate blue-grey vertical uprights along structural bays (skipping Library entrance & directory)
 * - Dark vertical rainwater downpipes with brackets
 * - Unlabelled wall-mounted AC condenser units beside upper-bay piers
 * - Subtle earthy ochre-tan damp/dust staining near the ground (strictly outside Library opening)
 * Never copies "MECHANICAL ENGINEERING" lettering onto the Library bay!
 */
export function buildABlockDetail() {
  const group = new T.Group();
  group.name = 'ArrivalStudy07 / A Block detail';

  const boxGeo = new T.BoxGeometry();
  const pipeGeo = new T.CylinderGeometry(0.036, 0.036, 10.6, 8);
  const fanGeo = new T.CircleGeometry(0.18, 12);
  fanGeo.rotateY(Math.PI / 2);

  const ochreMat = new T.MeshStandardMaterial({ color: 0xc88a36, roughness: 0.84, metalness: 0.0 });
  const slateMat = new T.MeshStandardMaterial({ color: 0x3b4d60, roughness: 0.78, metalness: 0.08 });
  const pipeMat = new T.MeshStandardMaterial({ color: 0x2f373f, roughness: 0.56, metalness: 0.35 });
  const acMat = new T.MeshStandardMaterial({ color: 0xd9d8d1, roughness: 0.68, metalness: 0.14 });
  const fanMat = new T.MeshStandardMaterial({ color: 0x252a2e, roughness: 0.86, metalness: 0.1 });

  // R8 local coords: east facade outer wall sits at x = 18.50, z ∈ [-29.50, +29.50], y ∈ [0.05, 11.25].
  const wallX = 18.5;
  const bands: { y: number; h: number }[] = [
    { y: 3.24, h: 0.34 }, // Below G+1 sill & below "A BLOCK" sign (y=3.62)
    { y: 7.03, h: 0.34 }, // Below G+2 sill
    { y: 10.82, h: 0.28 }, // Beneath roof cornice
  ];
  const bandInst = new T.InstancedMesh(boxGeo, ochreMat, bands.length * 2);
  bandInst.name = 'ArrivalStudy07 / R8 ochre bands';
  const dm = new T.Matrix4();
  let bi = 0;
  for (const b of bands) {
    // Split gently around the projecting entrance canopy z ∈ [-5.4, +1.8] on the lower band only.
    if (b.y < 4) {
      dm.makeScale(0.08, b.h, 27.6).setPosition(wallX + 0.035, b.y, 15.6);
      bandInst.setMatrixAt(bi++, dm);
      dm.makeScale(0.08, b.h, 24.0).setPosition(wallX + 0.035, b.y, -17.4);
      bandInst.setMatrixAt(bi++, dm);
    } else {
      dm.makeScale(0.08, b.h, 29.4).setPosition(wallX + 0.035, b.y, 14.7);
      bandInst.setMatrixAt(bi++, dm);
      dm.makeScale(0.08, b.h, 29.4).setPosition(wallX + 0.035, b.y, -14.7);
      bandInst.setMatrixAt(bi++, dm);
    }
  }
  bandInst.castShadow = bandInst.receiveShadow = true;
  group.add(bandInst);

  // Slate blue-grey structural bay uprights matching V04-S005.jpg (strictly clear of windows & Library bay).
  const pierZs = [25.28, 21.07, 16.86, 12.64, 8.43, 4.21, -8.43, -12.64, -16.86, -21.07, -25.28];
  const pierInst = new T.InstancedMesh(boxGeo, slateMat, pierZs.length);
  pierInst.name = 'ArrivalStudy07 / R8 slate uprights';
  pierZs.forEach((z, i) => {
    dm.makeScale(0.11, 10.95, 0.28).setPosition(wallX + 0.05, 5.65, z);
    pierInst.setMatrixAt(i, dm);
  });
  pierInst.castShadow = pierInst.receiveShadow = true;
  group.add(pierInst);

  // Vertical rainwater downpipes + mounting collars at selected bays.
  const pipeZs = [21.07, 12.64, 4.21, -12.64, -21.07];
  const pipeInst = new T.InstancedMesh(pipeGeo, pipeMat, pipeZs.length);
  pipeInst.name = 'ArrivalStudy07 / R8 downpipes';
  pipeZs.forEach((z, i) => {
    dm.makeTranslation(wallX + 0.14, 5.5, z + 0.2);
    pipeInst.setMatrixAt(i, dm);
  });
  pipeInst.castShadow = pipeInst.receiveShadow = true;
  group.add(pipeInst);

  // Wall-mounted AC outdoor condensers on L-brackets tucked on blank plaster beside piers
  // (offset ±0.64 m off slate uprights so condensers never bisect vertical structural bands!).
  const acSpots: [number, number][] = [
    [24.64, 5.25],
    [16.22, 5.25],
    [7.79, 5.25],
    [20.43, 8.95],
    [12.0, 8.95],
    [-12.0, 5.25],
    [-20.43, 5.25],
    [-16.22, 8.95],
  ];
  const acInst = new T.InstancedMesh(boxGeo, acMat, acSpots.length);
  const fanInst = new T.InstancedMesh(fanGeo, fanMat, acSpots.length);
  const brkInst = new T.InstancedMesh(boxGeo, pipeMat, acSpots.length * 2);
  acInst.name = 'ArrivalStudy07 / R8 AC units';
  acSpots.forEach(([z, y], i) => {
    dm.makeScale(0.32, 0.56, 0.78).setPosition(wallX + 0.24, y, z);
    acInst.setMatrixAt(i, dm);
    dm.makeTranslation(wallX + 0.405, y, z - 0.12);
    fanInst.setMatrixAt(i, dm);
    for (let k = 0; k < 2; k++) {
      dm.makeScale(0.36, 0.04, 0.04).setPosition(wallX + 0.19, y - 0.3, z + (k === 0 ? -0.24 : 0.24));
      brkInst.setMatrixAt(i * 2 + k, dm);
    }
  });
  acInst.castShadow = acInst.receiveShadow = true;
  group.add(acInst, fanInst, brkInst);

  // Restrained warm ochre-dust base staining along lower 0.62 m of plaster wall (skips Library bay).
  const stainData = new Uint8Array(64 * 4);
  for (let y = 0; y < 64; y++) {
    const t = y / 63; // 0 bottom -> 1 top
    const a = t < 0.5 ? 0.44 - (0.44 - 0.18) * (t / 0.5) : 0.18 * (1 - (t - 0.5) / 0.5);
    const o = y * 4;
    stainData[o] = Math.round(138 + 18 * t);
    stainData[o + 1] = Math.round(104 + 16 * t);
    stainData[o + 2] = Math.round(70 + 12 * t);
    stainData[o + 3] = Math.round(Math.max(0, a) * 255);
  }
  const stainTex = new T.DataTexture(stainData, 1, 64);
  stainTex.colorSpace = T.SRGBColorSpace;
  stainTex.magFilter = T.LinearFilter;
  stainTex.minFilter = T.LinearFilter;
  stainTex.needsUpdate = true;
  const stainMat = new T.MeshBasicMaterial({
    map: stainTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const stainGeo = new T.PlaneGeometry(1, 0.72);
  stainGeo.rotateY(Math.PI / 2);
  const stainLeft = new T.Mesh(stainGeo, stainMat);
  stainLeft.scale.set(27.0, 1, 1);
  stainLeft.position.set(wallX + 0.015, 0.44, 15.8);
  const stainRight = new T.Mesh(stainGeo, stainMat);
  stainRight.scale.set(23.5, 1, 1);
  stainRight.position.set(wallX + 0.015, 0.44, -17.6);
  group.add(stainLeft, stainRight);

  return {
    group,
    dispose() {
      boxGeo.dispose();
      pipeGeo.dispose();
      fanGeo.dispose();
      stainGeo.dispose();
      ochreMat.dispose();
      slateMat.dispose();
      pipeMat.dispose();
      acMat.dispose();
      fanMat.dispose();
      stainTex.dispose();
      stainMat.dispose();
      bandInst.dispose();
      pierInst.dispose();
      pipeInst.dispose();
      acInst.dispose();
      fanInst.dispose();
      brkInst.dispose();
    },
  };
}
