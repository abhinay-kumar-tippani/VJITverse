import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { windowMullions, windowReturns } from '../src/art/arrival-v1/architecture';
import { nearTrunks, distantInstances } from '../src/art/arrival-v1/planting';
import { finishFor, project, tile } from '../src/art/arrival-v1/surfaces';
import { R05_TRUNK_FOOTPRINTS } from '../src/trunks';

describe('Gate and A Block daylight', () => {
  it('uses registered trunk centres and radii without including the palms', () => {
    expect(nearTrunks).toHaveLength(23);
    for (const { lx, lz, r } of nearTrunks) {
      expect(R05_TRUNK_FOOTPRINTS.TREES).toContainEqual([lx, lz, r]);
      expect(lz).not.toEqual(-24.5);
    }
    expect(new Set(nearTrunks.map(t => [t.lx, t.lz].join())).size).toBe(nearTrunks.length);
  });

  it('keeps the optional pilot matrix and far instances intact', () => {
    const mesh = new T.InstancedMesh(new T.PlaneGeometry(), new T.MeshBasicMaterial(), 2);
    mesh.setMatrixAt(0, new T.Matrix4().makeTranslation(26, 1, -15));
    mesh.setMatrixAt(1, new T.Matrix4().makeTranslation(28, 1, -234));
    const original = mesh.instanceMatrix.array.slice();
    const far = distantInstances(mesh);
    expect(far.getX(0)).toEqual(0);
    expect(far.array.slice(16)).toEqual(original.slice(16));
    expect(mesh.instanceMatrix.array).toEqual(original);
  });

  it('generates non-destructive world-scale UVs and leaves signs alone', () => {
    const mesh = new T.Mesh(new T.BoxGeometry(2, 3, 1));
    mesh.position.set(2, 1, -3);
    mesh.updateMatrixWorld();
    const old = mesh.geometry.getAttribute('uv').array.slice();
    const copy = project(mesh, 2);
    expect(copy.getAttribute('uv').array).not.toEqual(old);
    expect(copy.getAttribute('position').array).toEqual(mesh.geometry.getAttribute('position').array);
    expect(mesh.geometry.getAttribute('uv').array).toEqual(old);
    expect(finishFor('G0____School_name_and_pier_emblem_1', 'Red')).toBeUndefined();
    expect(finishFor('R8____A____BLOCK__type', 'Ivory')).toBeUndefined();
    expect(finishFor('PATH____East_avenue_2', 'Asphalt')).toBe('asphalt');
  });

  it('keeps colour textures in sRGB and physical data linear', () => {
    const { material } = tile('granite');
    expect(material.map?.colorSpace).toBe(T.SRGBColorSpace);
    for (const t of [material.normalMap, material.roughnessMap]) {
      expect(t?.colorSpace).toBe(T.NoColorSpace);
      expect(t?.wrapS).toBe(T.RepeatWrapping);
      expect(t?.wrapT).toBe(T.RepeatWrapping);
    }
  });

  it('derives the returns from shipped R8 boxes above walking level without editing the root', async () => {
    const bytes = fs.readFileSync(path.resolve(__dirname, '../../assets/r05/VJITverse-Miniature.glb'));
    const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer, '');
    const root = scene.children.find(n => n.name.startsWith('R8_'))!;
    const count = root.children.length;
    const frames = windowReturns(root);
    expect(root.children.length).toBe(count);
    expect(frames.count).toBeGreaterThan(200);
    expect(frames.count % 5).toBe(0);
    frames.computeBoundingBox();
    expect(frames.boundingBox!.min.y).toBeGreaterThan(1);
    expect(frames.boundingBox!.max.y).toBeLessThan(11.3);
    const mullions = windowMullions(root);
    expect(mullions.count).toBeGreaterThan(200);
    expect(mullions.count % 5).toBe(0);
    expect(root.children.length).toBe(count);
  });

  it('maps VJIT-authentic sidewalk, roof, kerb and granite finishes under one macro shader key', () => {
    expect(finishFor('PATH____East_avenue_1', 'Concrete')).toBe('sidewalk');
    expect(finishFor('PATH____Avenue_kerbs_and_crossings_1', 'Warm')).toBe('kerbYellow');
    expect(finishFor('PATH____Avenue_kerbs_and_crossings_2', 'Frame')).toBe('kerbBlack');
    expect(finishFor('R8____Corrugated_sheet_roof___|___four_hipped_runs_1', 'Sheet light')).toBe('roof');
    expect(finishFor('G0____Granite_pier_and_rear_columns_3', 'Stone')).toBe('graniteDark');
    expect(finishFor('G0____VIDYA_JYOTHI_INSTITUTE_OF_TECHNOLOGY__type', 'Red')).toBeUndefined();
    const asphalt = tile('asphalt').material;
    const lime = tile('limewash').material;
    const grass = tile('grass').material;
    expect(asphalt.customProgramCacheKey()).toBe('vj-arrival-macro-v3');
    expect(lime.customProgramCacheKey()).toBe(asphalt.customProgramCacheKey());
    expect(grass.customProgramCacheKey()).toBe(asphalt.customProgramCacheKey());
  });
});

