import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { describe, expect, it } from 'vitest';
import { splitAvenueMeshTriangles } from '../src/pilot';
import { R05_TRUNK_FOOTPRINTS } from '../src/trunks';

const glbPath = path.resolve(__dirname, '../../assets/r05/VJITverse-Miniature.glb');

const PILOT_CENTERS = [
  { lx: 39.92, lz: -11.0 },
  { lx: 26.62, lz: -15.0 },
  { lx: 39.92, lz: -20.18 },
  { lx: 26.71, lz: -25.0 },
  { lx: 39.92, lz: -29.36 },
  { lx: 26.83, lz: -37.0 },
  { lx: 39.92, lz: -38.54 },
  { lx: 39.92, lz: -47.72 },
];

describe('Phase 4 Entrance Pilot checks', () => {
  it('aligns all 8 pilot broadleaf placements with R05 trunk collision footprints', () => {
    const trees = R05_TRUNK_FOOTPRINTS['TREES'];
    expect(trees.length).toBe(232);
    for (const p of PILOT_CENTERS) {
      const hit = trees.find(([lx, lz]) => Math.hypot(lx - p.lx, lz - p.lz) < 0.05);
      expect(hit, `Pilot tree (${p.lx}, ${p.lz}) must match a trunk collider`).toBeTruthy();
    }
  });

  it('splits TREES / Avenue losslessly while preserving hedges and distant trees', async () => {
    const g = globalThis as Record<string, unknown>;
    if (!g.self) g.self = globalThis;
    if (!g.window) g.window = globalThis;
    if (!g.DOMParser) g.DOMParser = class { parseFromString() { return {}; } };
    if (!g.createImageBitmap) g.createImageBitmap = async () => ({ width: 1, height: 1, close() {} });

    const buf = fs.readFileSync(glbPath);
    const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
      new GLTFLoader().parse(
        buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
        '',
        resolve,
        reject
      );
    });
    gltf.scene.updateMatrixWorld(true);
    const treesRoot = gltf.scene.children.find((c) => c.userData?.['Map ID'] === 'TREES')!;
    const aveObj = treesRoot.children.find((c) => (c.userData?.name || c.name).includes('Avenue'))!;
    const treesInv = treesRoot.matrixWorld.clone().invert();

    let totalOriginal = 0;
    let totalKept = 0;
    let totalRemoved = 0;
    let hedgeKept = 0;
    let hedgeRemoved = 0;

    aveObj.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        const idx = o.geometry.index;
        const tris = idx ? Math.floor(idx.count / 3) : Math.floor(o.geometry.attributes.position.count / 3);
        totalOriginal += tris;
        const res = splitAvenueMeshTriangles(o, treesInv, PILOT_CENTERS);
        expect(res.keptTris + res.removedTris).toBe(tris);
        totalKept += res.keptTris;
        totalRemoved += res.removedTris;
        const matName = Array.isArray(o.material) ? o.material[0]?.name : o.material?.name;
        if (/hedge/i.test(matName ?? '')) {
          hedgeKept += res.keptTris;
          hedgeRemoved += res.removedTris;
        }
      }
    });

    expect(totalKept + totalRemoved).toBe(totalOriginal);
    expect(totalRemoved).toBeGreaterThan(1000); // First 8 trees removed cleanly
    expect(totalKept).toBeGreaterThan(totalOriginal * 0.7); // Remaining 52 avenue trees preserved
    expect(hedgeRemoved).toBe(0);
    expect(hedgeKept).toBeGreaterThan(0);
  });
});
