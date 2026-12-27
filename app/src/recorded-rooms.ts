import type { StudyId } from './studies';

// Filmed labels identify one opening per record. They do not define pins,
// corridor order, floor connections or current departmental assignments.
export const recordedRooms = {
  thermal: ['R7', 'Thermal Engineering', 'Laboratory', 'machine'],
  metrology: ['R7', 'Metrology and Machine Tools', 'Laboratory', 'machine'],
  workshop1: ['R7', 'Workshop 1', 'Workshop', 'bench'],
  b101: ['R7', 'B-101', 'Workshop equipment', 'machine'],
  b202: ['R7', 'B-202', 'Woodworking benches', 'bench'],
  b201: ['R7', 'B-201 A/B', 'B-201 A · B-201 B', 'bench'],
  e101: ['R4', 'E-101', 'ECE Departmental Library', 'books'],
  e109: ['R4', 'E-109', 'III ECE A', 'class'],
  e111: ['R4', 'E-111', 'III ECE B', 'class'],
  e209: ['R4', 'E-209', 'Ladies Staff Room', 'staff'],
  e208: ['R4', 'E-208', 'Professor’s Room', 'staff'],
  e207: ['R4', 'E-207', 'Staff Room', 'staff'],
  e203: ['R4', 'E-203', 'Antennas · ESD · Embedded & IoT Sensor labs', 'equipment'],
  e211: ['R4', 'E-211', 'DLD and ECA labs', 'equipment'],
  e403: ['R4', 'E-403', 'IT-B', 'class'],
  e410: ['R4', 'E-410', 'Applied Physics Lab', 'physics'],
  e411: ['R4', 'E-411', 'Applied Physics Lab', 'physics'],
} as const;

export type RecordedId = keyof typeof recordedRooms;
export const roomKeys = Object.keys(recordedRooms) as RecordedId[];
export const extraViews = {
  exam: [
    'Examination Section',
    'A Block · Counter and shutter detail. Its position along the route is unconfirmed.',
    -4,
    -1.25,
    0.03,
  ],
  stairs: ['Stairs and lift', 'E Block · Walk up to the landing. The lift is closed.', -2, 3.78, 0.08],
  recreation: [
    'Upper recreation hall',
    'Sports Complex · Separate upper view. Use Ground floor to return.',
    0.5,
    4,
    -0.08,
  ],
  landing: ['Workshop landing', 'Engineering Workshop · Stair return and water cooler.', -4, -1.3, 0.02],
  instruments: [
    'Instrument room',
    'Unidentified equipment room from the tour. Room number unknown.',
    0.5,
    5,
    -0.08,
  ],
  firstYear: [
    'First-year classroom',
    'Separate classroom from the tour. Room number unknown.',
    0.6,
    8,
    -0.07,
  ],
} as const;
export type ExtraId = keyof typeof extraViews;
export type ViewId = StudyId | RecordedId | ExtraId;
export function isRecorded(id: ViewId): id is RecordedId {
  return Object.hasOwn(recordedRooms, id);
}
export function isExtra(id: ViewId): id is ExtraId {
  return Object.hasOwn(extraViews, id);
}
export function viewParent(id: ViewId): StudyId {
  if (id === 'e410' || id === 'e411') return id;
  if (isRecorded(id)) return recordedRooms[id][0] === 'R7' ? 'b001' : 'classroom';
  if (isExtra(id))
    return (
      {
        exam: 'passage',
        stairs: 'auditorium',
        recreation: 'sports',
        landing: 'b001',
        instruments: 'classroom',
        firstYear: 'classroom',
      } as const
    )[id];
  return id;
}
export const relatedViews = [
  ...roomKeys.filter((k) => k !== 'e410' && k !== 'e411'),
  ...(Object.keys(extraViews) as ExtraId[]),
];
export function recordedInfo(id: RecordedId) {
  const [, name, label] = recordedRooms[id];
  return [name, label + ' · Filmed sign. Current assignment unconfirmed.', -4.85, -1.45, 0.05] as const;
}
export function stairRise(distance: number) {
  return Math.min(10, Math.max(0, Math.floor((distance - 0.055) / 0.29) + 1)) * 0.17;
}
export function clampView(distance: number, near: number, far: number) {
  return distance <= near + 1e-8 ? near : distance >= far - 1e-8 ? far : distance;
}
