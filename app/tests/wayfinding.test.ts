import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ANCHOR_DEFS } from '../src/anchors';
import { CampusRegister } from '../src/campus';
import { layoutMarkers } from '../src/layout-markers';
import { createOverviewController } from '../src/overview';
import {
  FALLBACK_DIRECTORY_RECORDS,
  PLACES_CATALOG,
  scorePlaceMatch,
} from '../src/places';
// @ts-expect-error ESM helper script without .d.ts
import { sanitizeRuntimeOverrides } from '../scripts/stage.mjs';

const registerPath = path.resolve(__dirname, '../../campus/r05.json');
const register = JSON.parse(fs.readFileSync(registerPath, 'utf8')) as CampusRegister;

describe('Prompt 02 wayfinding directory & search', () => {
  it('keeps all 23 directory IDs aligned across catalog, anchors, fallback, and register', () => {
    const anchorIds = ANCHOR_DEFS.map((a) => a.id).sort();
    const catalogIds = Object.keys(PLACES_CATALOG).sort();
    const fallbackIds = FALLBACK_DIRECTORY_RECORDS.map((r) => r.id).sort();

    expect(anchorIds.length).toBe(23);
    expect(catalogIds).toEqual(anchorIds);
    expect(fallbackIds).toEqual(anchorIds);
    for (const id of anchorIds) {
      expect(register.groups[id], `register missing ${id}`).toBeTruthy();
    }
  });

  it('finds Library, Auditorium, Readers, Sports Complex, aliases, curly apostrophes, and raw IDs', () => {
    const items = FALLBACK_DIRECTORY_RECORDS.map((r) => ({
      id: r.id,
      displayName: PLACES_CATALOG[r.id].displayName,
      baselineLabel: register.groups[r.id].label,
      group: PLACES_CATALOG[r.id].group,
      facilityNames: r.facilities.map((f) => f.name),
      summary: PLACES_CATALOG[r.id].summary,
    }));

    const topIds = (q: string) =>
      items
        .map((it) => ({ id: it.id, score: scorePlaceMatch(it, q) }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .map((x) => x.id);

    for (const query of ['B-401','B402','B-001','U2','drafting']) expect(topIds(query)[0]).toBe('R7');
    for (const query of ['lab','U1']) expect(topIds(query)[0]).toBe('C');
    for (const query of ['Health Center','Health Centre','covered walkway']) expect(topIds(query)[0]).toBe('R6');
    expect(topIds('Information Technology')[0]).toBe('S');
    expect(topIds('Library')[0]).toBe('R8');
    expect(topIds('auditorium')[0]).toBe('R4');
    expect(topIds('Readers')[0]).toBe('R6');
    expect(topIds('Sports Complex')[0]).toBe('R6');
    expect(topIds('R4')[0]).toBe('R4');
    expect(topIds('Q1')[0]).toBe('Q1');
    expect(topIds('Q2')[0]).toBe('Q2');
    expect(topIds('vollyball')[0]).toBe('Q1');
    expect(topIds('kabbadi')[0]).toBe('Q2');
    expect(topIds('Boys’ hostel')[0]).toBe('R1');
    expect(topIds("boys' hostel")[0]).toBe('R1');
    expect(topIds('xyzzymissingquery')).toEqual([]);
  });
});

describe('Prompt 02 clustered map layout & overview zoom/fit', () => {
  it('clusters 23 markers with zero overlap at all five target viewports and reserves player rect', () => {
    const ids = Object.keys(PLACES_CATALOG).sort();
    const bounds = new THREE.Box3(
      new THREE.Vector3(-162.77, -4.4, -390.34),
      new THREE.Vector3(49.09, 0.03, 10.3)
    );
    const ov = createOverviewController();

    for (const [w, h] of [
      [320, 568],
      [390, 844],
      [844, 390],
      [1366, 768],
      [1536, 735],
    ]) {
      const insets = { top: 68, bottom: 58, left: 12, right: 12 };
      ov.fitBounds(bounds, w, h, insets);
      const pts = ids.map((id) => {
        const [x, , z] = register.groups[id].originXYZm;
        const p = ov.projectWorldXZ(x + (id === 'P' ? 2 : 0), z, w, h);
        return { id, x: p.x, y: p.y };
      });
      const pl = ov.projectWorldXZ(33.2, 8, w, h);
      const avoid = { left: pl.x - 20, right: pl.x + 20, top: pl.y - 16, bottom: pl.y + 30 };
      const safe = { left: insets.left, right: w - insets.right, top: insets.top, bottom: h - insets.bottom };
      const res = layoutMarkers(pts, safe, [avoid], 44, 6);
      const rev = layoutMarkers([...pts].reverse(), safe, [avoid], 44, 6);

      expect(res.listOnly).toEqual([]);
      expect(res.groups.flatMap((g) => g.ids).sort()).toEqual(ids);
      expect(res).toEqual(rev);
      for (let i = 0; i < res.groups.length; i++) {
        for (let j = i + 1; j < res.groups.length; j++) {
          const a = res.groups[i];
          const b = res.groups[j];
          expect(Math.abs(a.x - b.x) >= 50 || Math.abs(a.y - b.y) >= 50).toBe(true);
        }
      }
    }
  });

  it('supports zoom, focusWorldXZ, pan, and resetFit while keeping north right', () => {
    const ov = createOverviewController();
    const bounds = new THREE.Box3(
      new THREE.Vector3(-162.77, -4.4, -390.34),
      new THREE.Vector3(49.09, 0.03, 10.3)
    );
    ov.fitBounds(bounds, 1366, 768, { top: 68, bottom: 58, left: 16, right: 16 });
    expect(ov.getZoom()).toBe(1);

    const g0 = ov.projectWorldXZ(33.2, 0, 1366, 768);
    const eBlock = ov.projectWorldXZ(-6.5, -360, 1366, 768);
    expect(eBlock.x).toBeGreaterThan(g0.x);

    ov.focusWorldXZ(-39.5, -214.5, 3);
    expect(ov.getZoom()).toBe(3);
    const cFocused = ov.projectWorldXZ(-39.5, -214.5, 1366, 768);
    expect(cFocused.x).toBeCloseTo(1366 / 2, -1);

    ov.resetFit(1366, 768);
    expect(ov.getZoom()).toBe(1);
  });
});

describe('Prompt 03 stage override validation', () => {
  it('rejects stale revisions and unknown IDs while stripping private source notes', () => {
    expect(() =>
      sanitizeRuntimeOverrides({ baseRevision: '04', groups: {} }, register)
    ).toThrow(/baseRevision/);
    expect(() =>
      sanitizeRuntimeOverrides({ baseRevision: '05', groups: { R99: {} } }, register)
    ).toThrow(/R99/);

    const clean = sanitizeRuntimeOverrides(
      {
        baseRevision: '05',
        groups: {
          R8: {
            label: 'A <Block> & Lab',
            originXYZm: [-0.5, 0, -57.5],
            widthM: 37,
            depthM: 59,
            source: 'review-only/demo-note',
          },
        },
      },
      register
    );
    expect(clean.groups.R8.label).toBe('A <Block> & Lab');
    expect(JSON.stringify(clean)).not.toContain('review-only/demo-note');
  });
});
