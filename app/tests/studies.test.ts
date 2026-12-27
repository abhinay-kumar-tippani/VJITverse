import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { buildStudy, enabledStudies, studies } from '../src/studies';
import { PLACES_CATALOG } from '../src/places';

describe('09 detached space previews', () => {
  it('gives each scene its own switch, without a directory destination', () => {
    expect(new Set(studies.map(([id]) => id)).size).toBe(13);
    expect(Object.keys(enabledStudies).sort()).toEqual(studies.map(([id]) => id).sort());
    expect(Object.keys(PLACES_CATALOG)).toHaveLength(23);
    for (const [id] of studies) expect(Object.hasOwn(PLACES_CATALOG, id)).toBe(false);
  });

  it('keeps the drafting room unnumbered in the menu, directory and rendered scene', () => {
    const entry = studies.find(([id]) => id === 'workshop')!;
    expect(entry[1]).toBe('B Block · Drafting study');
    expect(JSON.stringify([entry, PLACES_CATALOG])).not.toMatch(/\bB[\s-]*402\b/i);

    // Signs use a canvas and are otherwise skipped under Node.
    const fillText = vi.fn();
    const canvas = { getContext: () => ({ fillRect() {}, strokeRect() {}, fillText }) };
    vi.stubGlobal('document', { createElement: () => canvas });
    try {
      const control = buildStudy('library');
      control.dispose();
      expect(fillText).toHaveBeenCalled();
      fillText.mockClear();
      const draft = buildStudy('workshop');
      draft.dispose();
      expect(fillText).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  for (const [id, , , start, end] of studies) {
    it(id + ' has a clear inspection path in both directions and a bounded resource lifetime', () => {
      const { scene, dispose } = buildStudy(id);
      scene.updateMatrixWorld(true);
      const objects = scene.children.filter(
        (m): m is THREE.InstancedMesh => m instanceof THREE.InstancedMesh,
      );
      expect(objects.length).toBeGreaterThan(0);
      expect(objects.length).toBeLessThanOrEqual(3);
      let freed = 0;
      for (const mesh of objects) {
        mesh.geometry.addEventListener('dispose', () => freed++);
        expect(mesh.instanceMatrix.array.every(Number.isFinite)).toBe(true);
      }
      const y = id === 'palms' ? 6.6 : 1.57;
      for (const x of [-0.34, 0, 0.34])
        for (const sign of [-1, 1]) {
          const ray = new THREE.Raycaster(
            new THREE.Vector3(x, y, sign > 0 ? -end : -start),
            new THREE.Vector3(0, 0, sign),
            0,
            end - start + 0.18,
          );
          expect(ray.intersectObjects(objects, false)).toHaveLength(0);
        }
      dispose();
      expect(freed).toBe(objects.length);
      expect(scene.children).toHaveLength(0);
    });
  }
  it('keeps the two table plans distinct with the filmed bank widths, depths and five preview rows', () => {
    for (const id of ['workshop', 'classroom'] as const) {
      const { scene, dispose } = buildStudy(id);
      const mesh = scene.getObjectByName('block') as THREE.InstancedMesh;
      const work = id === 'workshop';
      const centers = work ? [0.2, 0.37, 0.54, 0.71, 0.88] : [0.12, 0.26, 0.4, 0.54, 0.68];
      const sides: number[] = [];
      const matrix = new THREE.Matrix4();
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix);
        const m = matrix.elements;
        const [w, h, d] = [m[0], m[5], m[10]];
        const [x, y, z] = [m[12], m[13], m[14]];
        if (Math.abs(y - 0.8) > 0.001 || Math.abs(h - 0.075) > 0.001) continue;
        expect(w / 9).toBeCloseTo(work ? 0.3 : 0.36, 4);
        expect(Math.abs(x) / 9).toBeCloseTo(work ? 0.27 : 0.26, 4);
        if (work) expect(d / 12).toBeCloseTo(0.09, 4);
        sides.push(Number((-z / 12).toFixed(2)));
      }
      expect(sides).toEqual([...centers, ...centers]);
      dispose();
    }
  });
});
