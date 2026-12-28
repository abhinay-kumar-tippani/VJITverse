import { describe, expect, it } from 'vitest';
import { nearTrunks } from '../src/art/arrival-v1/planting';
import { campusBroadleafTrunks, isPalmTrunk } from '../src/art/campus-v1/foliage';
import { campusFinishFor, campusGlassKind, normalizeTintRatio } from '../src/art/campus-v1/materials';
import { R05_TRUNK_FOOTPRINTS } from '../src/trunks';

describe('Campus-wide daylight art layer (campus-v1)', () => {
  it('replaces remaining broadleaf trunks without overlapping nearTrunks or palms', () => {
    const nearKeys = new Set(nearTrunks.map((t) => `${t.lx},${t.lz}`));
    expect(campusBroadleafTrunks.length).toBeGreaterThan(150);
    for (const { lx, lz, r } of campusBroadleafTrunks) {
      expect(R05_TRUNK_FOOTPRINTS.TREES).toContainEqual([lx, lz, r]);
      expect(nearKeys.has(`${lx},${lz}`)).toBe(false);
      expect(isPalmTrunk(lx, lz, r)).toBe(false);
    }
    expect(isPalmTrunk(3.4, -24.5, 0.18)).toBe(true);
    expect(isPalmTrunk(-16.32, -198.24, 0.18)).toBe(true);
  });

  it('preserves mandatory campus facts across all buildings and signage', () => {
    // Signs & lettering stay untouched everywhere
    for (const [grp, name] of [
      ['G0', 'G0____VIDYA_JYOTHI_INSTITUTE_OF_TECHNOLOGY__type'],
      ['G0', 'G0____School_name_and_pier_emblem_1'],
      ['R8', 'R8____A____BLOCK__type'],
      ['R7', 'R7____B____BLOCK__type'],
      ['C', 'C____INSTITUTE_OF_TECHNOLOGY__type'],
      ['P', 'P____V_J_I_T__type'],
      ['S', 'south-left'],
      ['S', 'south-right'],
      ['R5', 'R5____CIVIL_ENGINEERING__type'],
      ['R4', 'R4____E___BLOCK____/____AUDITORIUM__type'],
      ['R6', 'health-center'],
      ['R6', 'R6____R_E_A_D_E_R_S__type'],
      ['HG', 'HG____BOYS___HOSTEL__type'],
      ['HG', 'HG____GIRLS___HOSTEL__type'],
    ]) {
      expect(campusFinishFor(grp, name, 'Ivory')).toBeUndefined();
      expect(campusGlassKind(grp, name, 'Glass')).toBeUndefined();
    }

    // Canteen (K) exterior stays bright white
    const kWall = campusFinishFor('K', 'K____Sides_and_clerestories_1', 'Pearl');
    expect(kWall?.kind).toBe('limewash');
    expect(kWall?.tintHex).toBe(0xfefefe);

    // Basketball (T) preserves bright Q17 paint untouched
    expect(campusFinishFor('T', 'T____Structure_2', 'Pitch')).toBeUndefined();
    expect(campusFinishFor('T', 'T____Structure_5', 'Coral')).toBeUndefined();

    // Bus ground (F) stays bare earth
    const fEarth = campusFinishFor('F', 'F____Ground_edge_2', 'Gravel');
    expect(fEarth?.kind).toBe('soil');

    // Hostel divider (HS) uses metallic ribbed sheet
    expect(campusFinishFor('HS', 'HS____Ribbed_metal_sheets_2', 'Partition')?.kind).toBe('roof');
  });

  it('distinguishes wing glass, academic glass, and excludes solar arrays', () => {
    expect(campusGlassKind('S', 'S____Blue_fins_and_side_windows_2', 'Glass')).toBe('wing');
    expect(campusGlassKind('C', 'C____Recessed_entrance_and_upper_glazing_3', 'Reflection')).toBe('wing');
    expect(campusGlassKind('R7', 'R7____Facade____G_+_1_5', 'Glass')).toBe('academic');
    expect(campusGlassKind('G0', 'G0____Left_gatehouse_and_viewing_window_6', 'Glass')).toBe('gate');
    expect(campusGlassKind('C', 'C____Solar_arrays_1', 'PV')).toBeUndefined();
  });

  it('normalizes linear tint ratios safely without NaN or runaway multipliers', () => {
    const ratio = normalizeTintRatio(0x98af9b, 0xd97b4c);
    for (const c of [ratio.r, ratio.g, ratio.b]) {
      expect(Number.isFinite(c)).toBe(true);
      expect(c).toBeGreaterThan(0);
      expect(c).toBeLessThanOrEqual(3.5);
    }
  });
});
