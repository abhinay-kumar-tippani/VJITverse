import { recordedRooms, roomKeys } from './recorded-rooms';

export type PlaceGroup = 'Campus' | 'Academic' | 'Sports' | 'Hostels';
export type PlaceAction = 'view' | 'choose-gate' | 'related';

export interface PlaceMeta {
  displayName: string;
  group: PlaceGroup;
  mapText: string;
  compactMark: string;
  aliases: readonly string[];
  summary: string;
  action: PlaceAction;
  relatedIds: readonly string[];
  /** Nested under Hostels as a supporting detail item (still searchable & on map). */
  supporting?: boolean;
}

export const PLACE_GROUPS: readonly PlaceGroup[] = [
  'Campus',
  'Academic',
  'Sports',
  'Hostels',
];

export const PLACES_CATALOG: Readonly<Record<string, PlaceMeta>> = {
  G0: {
    displayName: 'Main gate',
    group: 'Campus',
    mapText: 'Gate',
    compactMark: 'Gate',
    aliases: ['entrance', 'main entrance', 'reset', 'home'],
    summary: 'The entrance opens onto the avenue past A and B.',
    action: 'view',
    relatedIds: [],
  },
  R8: {
    displayName: 'A Block',
    group: 'Academic',
    mapText: 'A',
    compactMark: 'A',
    aliases: ['library', 'reference section', 'Examination Section', 'a block', 'block a'],
    summary: 'Enter from the avenue and turn right for the library.',
    action: 'view',
    relatedIds: [],
  },
  R7: {
    displayName: 'B Block',
    group: 'Academic',
    mapText: 'B',
    compactMark: 'B',
    aliases: [
      'b block',
      'block b',
      'B-401',
      'B-402',
      'B-001',
      'B401',
      'B402',
      'B001',
      'drafting room',
      'U2',
      'Engineering Workshop',
      'Workshop landing',
      'B-201 A',
      'B-201 B',
      'B201A',
      'B201B',
    ],
    summary: 'B-001 is in B Block. The fourth-floor drafting rooms are B-401 and B-402, in that order.',
    action: 'view',
    relatedIds: [],
  },
  K: {
    displayName: 'Canteen',
    group: 'Campus',
    mapText: 'Food',
    compactMark: 'Food',
    aliases: ['food', 'cafeteria', 'mess', 'dining'],
    summary: 'Ground floor only, past B Block.',
    action: 'view',
    relatedIds: [],
  },
  G: {
    displayName: 'Central lawn',
    group: 'Campus',
    mapText: 'Lawn',
    compactMark: 'Lawn',
    aliases: ['garden', 'grass', 'central lawn'],
    summary: 'The lawn faces C Block and the portico.',
    action: 'view',
    relatedIds: [],
  },
  C: {
    displayName: 'C Block',
    group: 'Academic',
    mapText: 'C',
    compactMark: 'C',
    aliases: ['central', 'central block', 'c block', 'block c', 'C Block lab', 'lab', 'U1'],
    summary: 'Central Block faces the lawn. The lab room number is unconfirmed.',
    action: 'view',
    relatedIds: [],
  },
  S: {
    displayName: 'S Block',
    group: 'Academic',
    mapText: 'S',
    compactMark: 'S',
    aliases: [
      'south',
      'south block',
      's block',
      'block s',
      'CSE',
      'AI ML',
      'Information Technology',
      'Computer Science and Engineering',
    ],
    summary:
      'Facing the entrance, ComputerScience and Engineering (Artificial Intelligence & Machine Learning) is on the left and Information Technology on the right.',
    action: 'view',
    relatedIds: [],
  },
  N: {
    displayName: 'N Block',
    group: 'Academic',
    mapText: 'N',
    compactMark: 'N',
    aliases: ['north', 'north block', 'n block', 'block n'],
    summary: 'North Block connects to C above the passage.',
    action: 'view',
    relatedIds: [],
  },
  P: {
    displayName: 'Central portico',
    group: 'Academic',
    mapText: 'Portico',
    compactMark: 'Port',
    aliases: ['c entrance', 'portico', 'central entrance'],
    summary: 'Covered entrance at C Block.',
    action: 'view',
    relatedIds: [],
  },
  L1: {
    displayName: 'C–N bridge',
    group: 'Academic',
    mapText: 'C–N',
    compactMark: 'C–N',
    aliases: ['bridge', 'north bridge', 'skywalk'],
    summary: 'Connects the 3rd and 4th storeys, counting ground as the 1st. Walk underneath.',
    action: 'view',
    relatedIds: [],
  },
  L2: {
    displayName: 'S–C bridge',
    group: 'Academic',
    mapText: 'S–C',
    compactMark: 'S–C',
    aliases: ['bridge', 'south bridge', 'skywalk'],
    summary: 'Connects the 3rd and 4th storeys, counting ground as the 1st. Walk underneath.',
    action: 'view',
    relatedIds: [],
  },
  R5: {
    displayName: 'D Block',
    group: 'Academic',
    mapText: 'D',
    compactMark: 'D',
    aliases: ['d block', 'block d'],
    summary: 'D Block has a central courtyard.',
    action: 'view',
    relatedIds: [],
  },
  R6: {
    displayName: 'Readers & Sports Complex',
    group: 'Campus',
    mapText: 'Readers',
    compactMark: 'Shop',
    aliases: [
      'shop',
      'readers',
      'sports complex',
      'sports',
      'recreation',
      'Health Center',
      'Health Centre',
      'clinic',
      'covered walkway',
    ],
    summary:
      'Facing Readers, the Health Center is on your left. Cross the open plaza behind the Sports Complex to reach E Block. The shed is along the outer boundary wall.',
    action: 'view',
    relatedIds: [],
  },
  R4: {
    displayName: 'E Block',
    group: 'Academic',
    mapText: 'E',
    compactMark: 'E',
    aliases: [
      'auditorium',
      'lift',
      'stairs',
      'IT-B',
      'DLD',
      'ECA',
      'ESD',
      'ECE library',
      'e block',
      'block e',
    ],
    summary: 'Go through the main grille and turn right for the auditorium.',
    action: 'view',
    relatedIds: [],
  },
  F: {
    displayName: 'Bus parking ground',
    group: 'Campus',
    mapText: 'Buses',
    compactMark: 'Bus',
    aliases: ['bus', 'buses', 'parking', 'ground'],
    summary: 'Open, unpaved bus parking behind the central blocks.',
    action: 'view',
    relatedIds: [],
  },
  HG: {
    displayName: 'Hostel gates',
    group: 'Hostels',
    mapText: 'Gates',
    compactMark: 'Gate',
    aliases: ['hostel gates', 'hostel entrance', 'hostel wall'],
    summary: 'Choose the boys’ or girls’ gate. The road stays outside.',
    action: 'choose-gate',
    relatedIds: ['R1', 'R2'],
  },
  HS: {
    displayName: 'Hostel divider',
    group: 'Hostels',
    mapText: 'Divider',
    compactMark: 'Div',
    aliases: ['divider', 'sheet', 'hostel separator'],
    summary: 'The sheet divider separates the two hostel courtyards.',
    action: 'related',
    relatedIds: ['HG'],
    supporting: true,
  },
  R1: {
    displayName: 'Boys’ hostel',
    group: 'Hostels',
    mapText: 'Boys',
    compactMark: 'Boys',
    aliases: ['boys', 'boys hostel', 'boys gate'],
    summary: 'Use the boys’ gate. The south half of the shared wing is for boys.',
    action: 'view',
    relatedIds: [],
  },
  R2: {
    displayName: 'Girls’ hostel',
    group: 'Hostels',
    mapText: 'Girls',
    compactMark: 'Girl',
    aliases: ['girls', 'girls hostel', 'girls gate'],
    summary: 'Use the girls’ gate. The north half of the shared wing is for girls.',
    action: 'view',
    relatedIds: [],
  },
  R3: {
    displayName: 'Shared hostel wing',
    group: 'Hostels',
    mapText: 'Wing',
    compactMark: 'Wing',
    aliases: ['shared wing', 'hostels', 'hostel wing'],
    summary: 'Boys use the south half and girls use the north half.',
    action: 'related',
    relatedIds: ['HG'],
    supporting: true,
  },
  T: {
    displayName: 'Basketball court',
    group: 'Sports',
    mapText: 'Basketball',
    compactMark: 'BB',
    aliases: ['basketball', 'basket ball', 'court'],
    summary: 'Basketball court beside the canteen.',
    action: 'view',
    relatedIds: [],
  },
  Q1: {
    displayName: 'Volleyball court',
    group: 'Sports',
    mapText: 'Volleyball',
    compactMark: 'VB',
    aliases: ['volleyball', 'volley ball', 'volly ball', 'vollyball', 'court'],
    summary: 'Volleyball court near North Block.',
    action: 'view',
    relatedIds: [],
  },
  Q2: {
    displayName: 'Kabaddi court',
    group: 'Sports',
    mapText: 'Kabaddi',
    compactMark: 'KB',
    aliases: ['kabaddi', 'kabadi', 'kabbadi', 'court'],
    summary: 'Kabaddi court near South Block.',
    action: 'view',
    relatedIds: [],
  },
};

export function normalizeSearchText(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u2018\u2019\u201a\u201b]/g, "'")
    .replace(/[\u2013\u2014]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b([be])\s*(\d{3})/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface SearchablePlace {
  id: string;
  displayName: string;
  baselineLabel?: string;
  group: PlaceGroup;
  facilitiesText?: string;
  facilityNames?: readonly string[];
  summary?: string;
  aliases?: readonly string[];
}

/**
 * Score a place against a normalized query (0 = no match, higher = better).
 * Matches display/resolved name, internal ID, facility names, map text, group, and aliases.
 */
export function scorePlaceMatch(item: SearchablePlace, rawQuery: string): number {
  const q = normalizeSearchText(rawQuery);
  if (!q) return 1;
  const meta = PLACES_CATALOG[item.id];
  const idNorm = normalizeSearchText(item.id);
  const nameNorm = normalizeSearchText(item.displayName);
  const baseNorm = item.baselineLabel ? normalizeSearchText(item.baselineLabel) : '';
  const mapNorm = meta ? normalizeSearchText(meta.mapText) : '';
  const groupNorm = normalizeSearchText(item.group);
  const aliases = (item.aliases ?? meta?.aliases ?? []).map(normalizeSearchText);
  for (const k of roomKeys) {
    const [host, code, label] = recordedRooms[k];
    if (host === item.id)
      aliases.push(...[code, label, code + ' ' + label, ...label.split(' · ')].map(normalizeSearchText));
  }
  const facNames = (item.facilityNames ?? []).map(normalizeSearchText);
  const facText = item.facilitiesText ? normalizeSearchText(item.facilitiesText) : '';
  const sumNorm = normalizeSearchText(item.summary ?? meta?.summary ?? '');

  if (idNorm === q) return 100;
  if (nameNorm === q || facNames.includes(q)) return 95;
  if (aliases.includes(q)) return 90;
  if (nameNorm.startsWith(q) || facNames.some((f) => f.startsWith(q))) return 80;
  if (aliases.some((a) => a.startsWith(q))) return 75;
  if (mapNorm === q) return 72;
  if (idNorm.includes(q)) return 70;
  if (nameNorm.includes(q) || baseNorm.includes(q)) return 65;
  if (facNames.some((f) => f.includes(q)) || facText.includes(q)) return 60;
  if (aliases.some((a) => a.includes(q))) return 55;
  if (groupNorm.includes(q)) return 40;
  if (sumNorm.includes(q)) return 25;

  const tokens = q.split(' ').filter(Boolean);
  if (tokens.length > 1) {
    const haystack = [
      idNorm,
      nameNorm,
      baseNorm,
      mapNorm,
      groupNorm,
      ...aliases,
      ...facNames,
      facText,
      sumNorm,
    ].join(' ');
    if (tokens.every((t) => haystack.includes(t))) return 35;
  }
  return 0;
}

/** Lightweight static exterior fallback records when neither GLB nor r05.json can be fetched. */
export interface FallbackPlaceRecord {
  id: string;
  label: string;
  category: string;
  floorsIncludingGround?: number;
  facilities: { name: string; floorIndex: number; roomId: string | null }[];
}

export const FALLBACK_DIRECTORY_RECORDS: readonly FallbackPlaceRecord[] = [
  { id: 'G0', label: 'Main gate', category: 'entrance', facilities: [] },
  {
    id: 'R8',
    label: 'A Block',
    category: 'academic',
    floorsIncludingGround: 3,
    facilities: [{ name: 'Library', floorIndex: 0, roomId: null }],
  },
  { id: 'R7', label: 'B Block', category: 'academic', floorsIncludingGround: 5, facilities: [] },
  { id: 'K', label: 'Canteen', category: 'food', floorsIncludingGround: 1, facilities: [] },
  { id: 'G', label: 'Central lawn', category: 'landscape', facilities: [] },
  { id: 'C', label: 'C Block', category: 'academic', floorsIncludingGround: 4, facilities: [] },
  { id: 'S', label: 'S Block', category: 'academic', floorsIncludingGround: 4, facilities: [] },
  { id: 'N', label: 'N Block', category: 'academic', floorsIncludingGround: 4, facilities: [] },
  { id: 'P', label: 'Central portico', category: 'portico', facilities: [] },
  { id: 'L1', label: 'C–N bridge', category: 'bridge', facilities: [] },
  { id: 'L2', label: 'S–C bridge', category: 'bridge', facilities: [] },
  { id: 'R5', label: 'D Block', category: 'academic', floorsIncludingGround: 3, facilities: [] },
  {
    id: 'R6',
    label: 'Readers & Sports Complex',
    category: 'service',
    floorsIncludingGround: 2,
    facilities: [],
  },
  {
    id: 'R4',
    label: 'E Block',
    category: 'academic',
    floorsIncludingGround: 6,
    facilities: [{ name: 'Auditorium', floorIndex: 0, roomId: null }],
  },
  { id: 'F', label: 'Bus parking ground', category: 'parking', facilities: [] },
  { id: 'HG', label: 'Hostel gates', category: 'entrance', facilities: [] },
  { id: 'HS', label: 'Hostel divider', category: 'partition', facilities: [] },
  { id: 'R1', label: 'Boys’ hostel', category: 'residential', floorsIncludingGround: 4, facilities: [] },
  { id: 'R2', label: 'Girls’ hostel', category: 'residential', floorsIncludingGround: 4, facilities: [] },
  {
    id: 'R3',
    label: 'Shared hostel wing',
    category: 'residential',
    floorsIncludingGround: 4,
    facilities: [],
  },
  { id: 'T', label: 'Basketball court', category: 'court', facilities: [] },
  { id: 'Q1', label: 'Volleyball court', category: 'court', facilities: [] },
  { id: 'Q2', label: 'Kabaddi court', category: 'court', facilities: [] },
];
