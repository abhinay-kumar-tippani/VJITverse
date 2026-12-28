import { describe, expect, it } from 'vitest';
import * as T from 'three';
import { buildMaskedCentreDashesGeometry } from '../src/art/arrival-study-07/gate-and-avenue';
import { buildABlockDetail } from '../src/art/arrival-study-07/a-block';
import { STUDY_ARRIVAL_SHADOW } from '../src/art/arrival-study-07';

describe('Phase 7 arrival-study-07 regressions', () => {
  it('masks white centre dashes strictly over the photographed entrance stretch without mutating source geometry', () => {
    const g = new T.BufferGeometry();
    // 2 triangles inside z ∈ [-96.5, 5.5], 2 triangles beyond z < -96.5
    const pos = new Float32Array([
      // tri 0 at z = -10
      34.5, 0.22, -10.5, 34.7, 0.22, -10.5, 34.6, 0.22, -9.5,
      // tri 1 at z = -88
      34.5, 0.22, -88.5, 34.7, 0.22, -88.5, 34.6, 0.22, -87.5,
      // tri 2 at z = -120 (must stay!)
      34.5, 0.22, -120.5, 34.7, 0.22, -120.5, 34.6, 0.22, -119.5,
      // tri 3 at z = -200 (must stay!)
      34.5, 0.22, -200.5, 34.7, 0.22, -200.5, 34.6, 0.22, -199.5,
    ]);
    g.setAttribute('position', new T.BufferAttribute(pos, 3));
    g.setIndex([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    const mesh = new T.Mesh(g);
    mesh.updateMatrixWorld(true);

    const masked = buildMaskedCentreDashesGeometry(mesh);
    expect(masked).not.toBeNull();
    expect(g.index!.count).toBe(12); // Original untouched
    expect(masked!.index!.count).toBe(6); // Only z < -96.5 dashes preserved
    masked!.dispose();
    g.dispose();
  });

  it('keeps A Block ochre lower band strictly below the A BLOCK sign and slate uprights clear of the Library opening', () => {
    const detail = buildABlockDetail();
    const bands = detail.group.getObjectByName('ArrivalStudy07 / R8 ochre bands') as T.InstancedMesh;
    const piers = detail.group.getObjectByName('ArrivalStudy07 / R8 slate uprights') as T.InstancedMesh;
    expect(bands).toBeTruthy();
    expect(piers).toBeTruthy();

    const m = new T.Matrix4();
    const pos = new T.Vector3();
    const quat = new T.Quaternion();
    const scale = new T.Vector3();

    // Lower bands (indices 0, 1) must stay below A BLOCK sign (y = 3.62)
    for (let i = 0; i < 2; i++) {
      bands.getMatrixAt(i, m);
      m.decompose(pos, quat, scale);
      expect(pos.y + scale.y / 2).toBeLessThan(3.5);
    }

    // All slate uprights must stay strictly outside Library opening z ∈ [-6.5, +3.5]
    for (let i = 0; i < piers.count; i++) {
      piers.getMatrixAt(i, m);
      m.decompose(pos, quat, scale);
      expect(pos.z > 3.5 || pos.z < -6.5).toBe(true);
    }
    detail.dispose();
  });

  it('uses an arrival shadow frustum covering G0 (z=+8) through A Block frontage (z=-87)', () => {
    expect(STUDY_ARRIVAL_SHADOW.cz + STUDY_ARRIVAL_SHADOW.half).toBeGreaterThanOrEqual(8.5);
    expect(STUDY_ARRIVAL_SHADOW.cz - STUDY_ARRIVAL_SHADOW.half).toBeLessThanOrEqual(-87);
  });
});
