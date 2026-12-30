import { drawRadar } from './art/world/radar';
import { readWeather, type Weather } from './art/world/atmosphere';
import { DEFAULT_SPAWN_LOCAL, ResolvedAnchor, resolveAnchors } from './anchors';
import { QualityPreset } from './lighting';
import { MarkerInput, layoutMarkers } from './layout-markers';
import {
  FALLBACK_DIRECTORY_RECORDS,
  PLACES_CATALOG,
  PLACE_GROUPS,
  PlaceGroup,
  SearchablePlace,
  scorePlaceMatch,
  normalizeSearchText,
} from './places';
import { type CampusSceneApp, getCampusAssetUrls } from './scene';
import { roomKeys, recordedRooms, isRecorded, type ViewId } from './recorded-rooms';
import { doorInReach, entrances } from './entrances';
import { localToWorldXZ } from './campus';

const placePreviews: Record<string, [ViewId, string][]> = {
  R8: [
    ['library', 'Library'],
    ['passage', 'Courtyard'],
    ['exam', 'Examination Section'],
  ],
  R7: [
    ['workshop', 'B-401'],
    ['b402', 'B-402'],
    ['b001', 'B-001'],
    ['landing', 'Engineering Workshop'],
  ],
  R4: [
    ['auditorium', 'Auditorium'],
    ['classroom', 'Classroom'],
    ['seating', 'Palm seating'],
    ['tree', 'Tree bed'],
    ['stairs', 'Stairs and lift'],
  ],
  C: [
    ['cLab', 'Lab'],
    ['admin', 'Administration'],
  ],
  P: [['admin', 'Administration']],
  R5: [['palms', 'Palm court']],
  K: [['canteen', 'Dining hall']],
  R6: [
    ['sports', 'Sports hall'],
    ['recreation', 'Upper recreation hall'],
  ],
};

for (const key of roomKeys) {
  const [host, title] = recordedRooms[key];
  placePreviews[host].push([key, title]);
}

const viewAliases: Partial<Record<ViewId, string>> = {
  b001: 'U2',
  cLab: 'U1 C Block lab',
  library: 'Reference Section',
  b201: 'B201A B201B B201 A B201 B',
  e101: 'ECE Library',
  landing: 'Workshop landing',
  workshop: 'Drafting room',
  b402: 'Drafting room',
};
function matchesView(id: ViewId, title: string, q: string) {
  const term = normalizeSearchText(q);
  if (!term) return false;
  const label = isRecorded(id) ? recordedRooms[id][2] : '';
  return normalizeSearchText([title, label, viewAliases[id]].join(' ')).includes(term);
}

export type ActivePanel =
  | 'none'
  | 'places'
  | 'details'
  | 'cluster'
  | 'more'
  | 'help'
  | 'settings'
  | 'about';

export interface UIController {
  setLoading: (label: string, fraction: number | null) => void;
  setReady: () => void;
  setError: (message: string, onRetry: () => void) => void;
  setContextLost: (lost: boolean, onReload: () => void) => void;
  attachApp: (app: CampusSceneApp) => void;
  refreshAnchors: () => void;
  updateOverviewProjection: () => void;
  updateFps: (fps: number | null, stateLabel?: string) => void;
  setPointerLocked: (locked: boolean) => void;
  onWalkInput: () => void;
  updateDoor: () => void;
  getSelectedId: () => string | null;
  getActivePanel: () => ActivePanel;
  visitAnchor: (id: string, gate?: 'boys' | 'girls') => { ok: boolean; reason?: string };
  resetToG0: () => { ok: boolean; reason?: string };
  setMode: (mode: 'walk' | 'overview') => void;
  focusMapPlace: (id: string, zoom?: number) => boolean;
  setPilotEnabled: (enabled: boolean) => void;
  setDaylightEnabled: (enabled: boolean) => void;
  syncGateStudyUi: () => void;
}

interface ReturnContext {
  from: 'places' | 'details' | 'cluster' | 'marker' | 'entry' | 'header';
  placeId?: string;
  clusterIds?: string[];
  scrollTop?: number;
}

interface DirectoryItem {
  id: string;
  displayName: string;
  baselineLabel: string;
  group: PlaceGroup;
  supporting: boolean;
  floorsIncludingGround?: number;
  deckFloorIndices?: number[];
  facilityNames: string[];
  facilities: { name: string; floorIndex: number; roomId: string | null }[];
  facilitiesText: string;
  summary: string;
  isOverrideRenamed: boolean;
  anchor?: ResolvedAnchor;
}

const PORTRAIT_ASPECT_THRESHOLD = 0.85;
const PREF_KEY = 'vjitverse.qualityPreset.v1';
const VALID_PRESETS: readonly QualityPreset[] = ['conservative', 'balanced', 'shadows'];

function loadSavedPreset(): QualityPreset {
  try {
    const val = window.localStorage?.getItem(PREF_KEY);
    if (val && VALID_PRESETS.includes(val as QualityPreset)) {
      return val as QualityPreset;
    }
  } catch {
    // Storage blocked or unavailable
  }
  return 'conservative';
}

function savePreset(preset: QualityPreset) {
  try {
    window.localStorage?.setItem(PREF_KEY, preset);
  } catch {
    // Storage blocked or unavailable
  }
}

function clearSavedPreset() {
  try {
    window.localStorage?.removeItem(PREF_KEY);
  } catch {
    // Storage blocked or unavailable
  }
}

function formatOrdinalFloorShort(floorIndex: number): string {
  if (floorIndex === 0) return 'Ground floor';
  const n = floorIndex + 1;
  const suffix =
    n % 100 >= 11 && n % 100 <= 13 ? 'th' : n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th';
  return `${n}${suffix} floor`;
}

function getDisplayLabel(anchor: ResolvedAnchor): { displayName: string; renamed: boolean } {
  const renamed = anchor.label !== anchor.baselineLabel;
  if (renamed) {
    return { displayName: anchor.label, renamed: true };
  }
  const meta = PLACES_CATALOG[anchor.id];
  return { displayName: meta?.displayName ?? anchor.label, renamed: false };
}

function mapTextFor(item: DirectoryItem, useCompact: boolean): string {
  if (item.isOverrideRenamed) {
    return item.displayName.length > 8 && useCompact
      ? item.displayName.slice(0, 4)
      : item.displayName;
  }
  const meta = PLACES_CATALOG[item.id];
  if (!meta) return item.id;
  return useCompact ? meta.compactMark : meta.mapText;
}

export function createUI(root: HTMLElement): UIController {
  let app: CampusSceneApp | null = null;
  let anchors: ResolvedAnchor[] = [];
  let fallbackItems: DirectoryItem[] | null = null;
  let fallbackLoaded = false;

  let selectedId: string | null = null;
  let activePanel: ActivePanel = 'none';
  let activeClusterIds: string[] = [];
  let entered = false;
  let gatePreviewActive = true;
  let entryDirOpen = false;
  let arrivalTimer: number | null = null;
  let arrivalOriginPose: { x: number; z: number } | null = null;
  let previewBannerActive = false;
  let lastProgressStage = '';
  let returnStack: ReturnContext[] = [];
  let markerButtonById = new Map<string, HTMLButtonElement>();
  let lastTriggerEl: HTMLElement | null = null;

  // Preserved search state across Details -> Back
  let searchQuery = '';
  let activeCategory: 'All' | PlaceGroup = 'All';
  let tapPadEnabled = false;
  let savedPreset: QualityPreset = loadSavedPreset();

  const isCoarsePointer =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window);
  const debugQueryOn =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('debug') === '1';

  const canvasEl = document.getElementById('scene-canvas') as HTMLCanvasElement | null;

  const weatherLabels = { day: 'Daylight', gold: 'Golden hour', rain: 'After rain' };
  const icons = {
    day: '<circle cx="12" cy="12" r="4"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2.4 2.4M18 18l2 2M4 20l2-2M18 6l2-2"/>',
    gold: '<path d="M2 17h20M6 21h12M6 17a6 6 0 0 1 12 0M12 3v4M3 8l3 3m15-3-3 3"/>',
    rain: '<path d="M5 15a4.5 4.5 0 0 1 .5-9A6 6 0 0 1 17 8a4 4 0 1 1 2 7M9 15l-2 5m7-5-2 5m6-2-1 3"/>',
  };
  let weather = readWeather(new URLSearchParams(window.location.search).get('weather'));
  function weatherPicker() {
    return `<div class="lighting-options" role="group" aria-label="Campus lighting">
      ${(Object.keys(weatherLabels) as Weather[]).map((key) => `
        <button type="button" data-weather="${key}" aria-label="${weatherLabels[key]}" aria-pressed="${key === weather}">
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">${icons[key]}</svg>
          <span>${weatherLabels[key]}</span>
        </button>`).join('')}
    </div>`;
  }
  const fullscreenButton = `
    <button type="button" class="vj-btn fullscreen-toggle" aria-label="Full screen" hidden>
      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path class="expand" d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/>
        <path class="shrink" d="M9 3v6H3m18 0h-6V3m0 18v-6h6M3 15h6v6"/>
      </svg>
      <span>Full screen</span>
    </button>`;
  root.innerHTML = `
    <div id="live-region" class="sr-only" aria-live="polite" aria-atomic="true"></div>
    <div id="fullscreen-note" role="status" hidden></div>

    <div id="entry-overlay" class="overlay-backdrop" role="dialog" aria-modal="true" aria-labelledby="entry-title">
      <div class="entry-card">
        <div id="entry-main-view">
          <p class="entry-location"><span></span>Aziz Nagar &nbsp;/&nbsp; Hyderabad</p>
          <h1 id="entry-title" class="entry-title" tabindex="-1">VJIT<em>verse</em></h1>
          <p class="entry-desc">Vidya Jyothi Institute of Technology</p>
          <div class="progress-track" aria-hidden="true">
            <div id="progress-fill" class="progress-fill indeterminate"></div>
          </div>
          <p id="progress-label" class="progress-label">Checking campus register…</p>
          <div id="error-box" class="error-box" role="alert" hidden></div>
          <div class="entry-actions">
            <button id="enter-btn" class="vj-btn full" data-primary type="button" disabled>Start at Main Gate</button>
            <button id="entry-browse-btn" class="vj-btn full" type="button">Find a place</button>
          </div>
          ${weatherPicker()}
          ${fullscreenButton}
        </div>
        <div id="entry-directory-view" hidden>
          <div class="panel-header">
            <h2 id="entry-dir-title" tabindex="-1">Find a place</h2>
            <button id="entry-dir-back" class="vj-btn" type="button">Back</button>
          </div>
          <label for="entry-search-input" class="search-label">Search buildings, facilities, or codes</label>
          <div class="search-row">
            <input id="entry-search-input" class="vj-field" type="search" placeholder="Try Library, Auditorium, Readers…" autocomplete="off" />
            <button id="entry-search-clear" class="vj-btn" type="button">Clear</button>
          </div>
          <p id="entry-dir-status" class="result-meta" aria-live="polite"></p>
          <div class="vj-scroll" style="max-height: min(46dvh, 320px);">
            <ul id="entry-dir-list" class="places-list"></ul>
          </div>
        </div>
      </div>
    </div>

    <div id="context-banner" class="context-banner hidden" role="alert">
      <span>3D graphics paused after a display reset. You can still look up places or reload.</span>
      <button id="context-reload-btn" class="vj-btn" data-primary type="button">Reload 3D</button>
    </div>

    <header id="hud-top" class="vj-toolbar" aria-label="Campus controls">
      <div class="vj-toolbar-group">
        <button id="btn-overview" class="vj-btn" type="button" aria-pressed="false">Map</button>
        <button id="btn-places" class="vj-btn" type="button" aria-expanded="false" aria-controls="places-panel">Places</button>
        <button id="btn-more" class="vj-btn" type="button" aria-expanded="false" aria-controls="more-panel">More</button>
      </div>
      <div class="vj-toolbar-group">
        <button id="btn-reset" class="vj-btn" data-quiet type="button">Main gate</button>
        ${fullscreenButton}
      </div>
    </header>

    <div id="overview-layer" class="overview-layer hidden" aria-label="Campus map">
      <svg id="overview-leaders" class="overview-leaders" aria-hidden="true"></svg>
      <div id="overview-markers"></div>
      <div id="overview-player" class="overview-player" aria-label="Your location">
        <div id="overview-player-arrow" class="overview-player-arrow">
          <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
            <polygon points="22,12 4,4 8,12 4,20" fill="#fcd34d" stroke="#0f172a" stroke-width="2" />
          </svg>
        </div>
        <span class="overview-player-label">You</span>
      </div>
      <div id="map-controls" class="map-controls">
        <div class="map-controls-group">
          <button id="btn-zoom-in" class="vj-btn" type="button" aria-label="Zoom in map">+</button>
          <button id="btn-zoom-out" class="vj-btn" type="button" aria-label="Zoom out map">−</button>
          <button id="btn-map-fit" class="vj-btn" type="button">Fit</button>
          <button id="btn-map-all" class="vj-btn" type="button" hidden>All places</button>
        </div>
        <div class="map-legend" aria-label="Map orientation: north points right, west points up">N → · W ↑</div>
      </div>
    </div>

    <aside id="places-panel" class="vj-sheet vj-sheet-left hidden" aria-label="Find a place">
      <div class="panel-header">
        <h2 id="places-title" tabindex="-1">Find a place</h2>
        <button id="places-close" class="vj-btn" type="button" aria-label="Close places">Close</button>
      </div>
      <label for="places-search" class="search-label sr-only">Search campus places, facilities, or codes</label>
      <div class="search-row">
        <input id="places-search" class="vj-field" type="search" placeholder="Library, Auditorium, Readers, E…" autocomplete="off" />
        <button id="places-clear" class="vj-btn" type="button">Clear</button>
      </div>
      <div id="places-chips" class="chip-row" role="group" aria-label="Filter places by category"></div>
      <p id="places-count" class="result-meta" aria-live="polite"></p>
      <div id="places-scroll" class="vj-scroll">
        <ul id="places-list" class="places-list"></ul>
        <div id="places-empty" class="empty-state" hidden>
          <span>No places found. Try a block name or “Library”.</span>
          <button id="places-empty-clear" class="vj-btn" type="button">Clear search</button>
        </div>
      </div>
    </aside>

    <section id="cluster-panel" class="vj-sheet hidden" aria-labelledby="cluster-title">
      <div class="panel-header">
        <h2 id="cluster-title" tabindex="-1">Nearby places</h2>
        <button id="cluster-close" class="vj-btn" type="button">Close</button>
      </div>
      <div class="vj-scroll">
        <ul id="cluster-list" class="places-list"></ul>
      </div>
    </section>

    <section id="info-card" class="vj-sheet vj-sheet-left hidden" aria-labelledby="info-title">
      <div class="panel-header">
        <div class="panel-header-left">
          <button id="info-back" class="vj-btn" type="button" hidden>Back</button>
          <h2 id="info-title" tabindex="-1"></h2>
        </div>
        <button id="info-close" class="vj-btn" type="button" aria-label="Close details">Close</button>
      </div>
      <div class="info-body vj-scroll">
        <p id="info-meta" class="vj-meta" style="margin:0;"></p>
        <p id="info-facility" class="info-line" hidden></p>
        <p id="info-facility-note" class="vj-meta" style="margin:0;" hidden></p>
        <p id="info-summary" class="info-line" hidden></p>
        <div id="info-previews" hidden>
          <p class="vj-meta" style="margin:4px 0 8px">Space previews</p>
          <div class="preview-links"></div>
        </div>
        <p id="info-reason" class="info-warning" hidden></p>
      </div>
      <div data-footer class="info-actions">
        <button id="btn-visit" class="vj-btn full" data-primary type="button">View exterior</button>
        <div id="info-alt-actions" class="info-actions" hidden></div>
        <button id="btn-show-on-map" class="vj-btn full" type="button">Show on map</button>
      </div>
    </section>

    <section id="more-panel" class="vj-sheet hidden" aria-labelledby="more-title">
      <div class="panel-header">
        <h2 id="more-title" tabindex="-1">More</h2>
        <button id="more-close" class="vj-btn" type="button">Close</button>
      </div>
      <div class="vj-scroll" style="display:flex;flex-direction:column;gap:8px;">
        ${weatherPicker()}
        <button id="more-activity" class="vj-row" type="button" aria-pressed="true"><span>Walking students</span><span class="vj-meta">On</span></button>
        <button id="more-photo" class="vj-row" type="button"><span>Save clean view</span><span class="vj-meta">JPG</span></button>
        <button id="more-help" class="vj-row" type="button"><span>Help &amp; controls</span><span class="vj-meta">Open</span></button>
        <button id="more-settings" class="vj-row" type="button"><span>Graphics &amp; diagnostics</span><span class="vj-meta" id="more-preset-label">Performance</span></button>
        <button id="more-daylight" class="vj-row" type="button" aria-pressed="true"><span>Enhanced visuals</span><span class="vj-meta">On</span></button>
        <button id="more-pilot" class="vj-row" type="button" aria-pressed="false"><span>Campus pilot</span><span class="vj-meta">Off</span></button>
        <button id="more-studies" class="vj-row" type="button" aria-haspopup="dialog"><span>Space previews</span><span class="vj-meta">Open</span></button>
        <button id="more-speed" class="vj-row" type="button" aria-pressed="false"><span>Slow inspection speed</span><span class="vj-meta" id="more-speed-label">Fast (9 m/s)</span></button>
        <button id="more-tappad" class="vj-row" type="button" aria-pressed="false"><span>Step &amp; look buttons</span><span class="vj-meta" id="more-tappad-label">Hidden</span></button>
        <button id="more-about" class="vj-row" type="button"><span>About VJITverse</span><span class="vj-meta">Revision 05</span></button>
      </div>
    </section>

    <section id="help-panel" class="vj-sheet hidden" aria-labelledby="help-title">
      <div class="panel-header">
        <div class="panel-header-left">
          <button id="help-back" class="vj-btn" type="button">Back</button>
          <h2 id="help-title" tabindex="-1">Help &amp; controls</h2>
        </div>
        <button id="help-close" class="vj-btn" type="button">Close</button>
      </div>
      <div id="help-body" class="vj-scroll" style="display:flex;flex-direction:column;gap:8px;"></div>
    </section>

    <section id="settings-panel" class="vj-sheet hidden" aria-labelledby="settings-title">
      <div class="panel-header">
        <div class="panel-header-left">
          <button id="settings-back" class="vj-btn" type="button">Back</button>
          <h2 id="settings-title" tabindex="-1">Graphics</h2>
        </div>
        <button id="settings-close" class="vj-btn" type="button">Close</button>
      </div>
      <div class="vj-scroll" style="display:flex;flex-direction:column;gap:10px;">
        <div class="preset-list" role="radiogroup" aria-label="Visual style">
          <label class="preset-option">
            <input type="radio" name="vj-style" value="daylight" checked />
            <span class="preset-option-text">
              <strong>Enhanced daylight</strong>
              <span class="vj-meta">Realistic sky, materials, trees &amp; reflections (default)</span>
            </span>
          </label>
          <label class="preset-option">
            <input type="radio" name="vj-style" value="classic" />
            <span class="preset-option-text">
              <strong>Classic R05</strong>
              <span class="vj-meta">Original miniature styling for comparison</span>
            </span>
          </label>
        </div>
        <div class="preset-list" role="radiogroup" aria-label="Graphics quality preset">
          <label class="preset-option">
            <input type="radio" name="vj-preset" value="conservative" checked />
            <span class="preset-option-text">
              <strong>Performance</strong>
              <span id="perf-note" class="vj-meta">Fastest · 1× resolution · Lightweight shadows</span>
            </span>
          </label>
          <label class="preset-option">
            <input type="radio" name="vj-preset" value="balanced" />
            <span class="preset-option-text">
              <strong>Balanced</strong>
              <span id="balanced-note" class="vj-meta">Sharper up to 1.5× · Fixed daylight shadows</span>
            </span>
          </label>
          <label class="preset-option">
            <input type="radio" name="vj-preset" value="shadows" />
            <span class="preset-option-text">
              <strong>Detailed shadows</strong>
              <span class="vj-meta">Sharpest · 2048 px shadows &amp; 1.5× resolution</span>
            </span>
          </label>
        </div>
        <button id="btn-reset-settings" class="vj-btn full" type="button">Reset saved settings</button>
        <details id="diag-details" class="diag-details" ${debugQueryOn ? 'open' : ''}>
          <summary>Developer diagnostics</summary>
          <div class="diag-grid">
            <label class="settings-row">
              <span>Campus pilot</span>
              <input id="chk-pilot" type="checkbox" aria-label="Toggle campus pilot" />
            </label>
            <label class="settings-row">
              <span>Study 07-BOOTH (+1.50 m, off)</span>
              <input id="chk-study-booth" type="checkbox" disabled aria-label="Unsurveyed study trial: shift left security booth forward 1.50 metres" />
            </label>
            <label class="settings-row">
              <span>Study 07-RISE (+1.10 m slope, off)</span>
              <input id="chk-study-rise" type="checkbox" disabled aria-label="Unsurveyed study trial: raise left canopy edge 1.10 metres relative to right" />
            </label>
            <label class="settings-row">
              <span>Study 07-DEPTH (+1.30 m, off)</span>
              <input id="chk-study-depth" type="checkbox" disabled aria-label="Unsurveyed study trial: extend left canopy front edge 1.30 metres" />
            </label>
            <label class="settings-row">
              <span>Compare older court paint</span>
              <input id="chk-variant-t-paint" type="checkbox" disabled aria-label="Compare historical basketball court paint" />
            </label>
            <label class="settings-row">
              <span>Show colliders</span>
              <input id="chk-colliders" type="checkbox" aria-label="Toggle collider debug outlines" />
            </label>
            <div class="settings-row">
              <span>Frame rate</span>
              <span id="fps-readout">Paused (stationary)</span>
            </div>
            <div class="settings-row">
              <span>Draw calls</span>
              <span id="draws-readout">--</span>
            </div>
            <div class="settings-row">
              <span>Triangles</span>
              <span id="tris-readout">--</span>
            </div>
            <div class="settings-row">
              <span>Idle frames skipped</span>
              <span id="idle-readout">0</span>
            </div>
          </div>
        </details>
      </div>
    </section>

    <section id="about-panel" class="vj-sheet hidden" aria-labelledby="about-title">
      <div class="panel-header">
        <div class="panel-header-left">
          <button id="about-back" class="vj-btn" type="button">Back</button>
          <h2 id="about-title" tabindex="-1">About VJITverse</h2>
        </div>
        <button id="about-close" class="vj-btn" type="button">Close</button>
      </div>
      <div class="vj-scroll" style="display:flex;flex-direction:column;gap:8px;">
        <p class="info-line">Vidya Jyothi Institute of Technology, Hyderabad — exterior campus walkthrough.</p>
        <p class="vj-meta" style="margin:0;">This walkthrough uses the Revision 05 miniature. It shows the turns to the library and auditorium. Distances, façades, door positions and room layouts are approximate. Students and distant planting are illustrative.</p>
      </div>
    </section>

    <div id="arrival-cue" class="arrival-cue hidden" role="status" aria-live="polite">
      <span id="arrival-text"></span>
      <button id="arrival-action" class="arrival-cue-btn" type="button" hidden>Walk view</button>
      <button id="arrival-dismiss" class="arrival-cue-btn" type="button" aria-label="Dismiss message">OK</button>
    </div>

    <div id="touch-stick" class="touch-stick" aria-label="Touch movement pad">
      <div id="touch-knob" class="touch-knob"></div>
    </div>

    <div id="tap-pad" class="tap-pad hidden" role="group" aria-label="Step and look controls">
      <button id="tap-turn-l" type="button" aria-label="Turn left">↶</button>
      <button id="tap-fwd" type="button" aria-label="Step forward">↑</button>
      <button id="tap-turn-r" type="button" aria-label="Turn right">↷</button>
      <button id="tap-left" type="button" aria-label="Step left">←</button>
      <button id="tap-back" type="button" aria-label="Step backward">↓</button>
      <button id="tap-right" type="button" aria-label="Step right">→</button>
      <button id="tap-up" type="button" aria-label="Look up">▲</button>
      <button id="tap-level" type="button" aria-label="Level view">•</button>
      <button id="tap-down" type="button" aria-label="Look down">▼</button>
    </div>

    <button type="button" id="radar" hidden aria-label="Open full campus map">
      <canvas id="radar-view" width="288" height="288" aria-hidden="true"></canvas>
      <span aria-hidden="true">N</span>
    </button>
    <div id="hud-hint" class="hud-hint">
      WASD or arrows to walk   ·   Drag to look   ·   Shift to run
    </div>
  `;

  const el = <T extends HTMLElement>(id: string) => root.querySelector(`#${id}`) as T;

  const liveRegion = el('live-region');
  const entryOverlay = el('entry-overlay');
  const entryMainView = el('entry-main-view');
  const entryTitle = el('entry-title');
  const entryBrowseBtn = el<HTMLButtonElement>('entry-browse-btn');
  const entryDirView = el('entry-directory-view');
  const entryDirTitle = el('entry-dir-title');
  const entryDirBack = el<HTMLButtonElement>('entry-dir-back');
  const entrySearchInput = el<HTMLInputElement>('entry-search-input');
  const entrySearchClear = el<HTMLButtonElement>('entry-search-clear');
  const entryDirStatus = el('entry-dir-status');
  const entryDirList = el('entry-dir-list');

  const progressFill = el('progress-fill');
  const progressLabel = el('progress-label');
  const errorBox = el('error-box');
  const enterBtn = el<HTMLButtonElement>('enter-btn');

  const contextBanner = el('context-banner');
  const contextReloadBtn = el<HTMLButtonElement>('context-reload-btn');

  const hudTop = el('hud-top');
  const fullscreenButtons = root.querySelectorAll<HTMLButtonElement>('.fullscreen-toggle');
  const fullscreenNote = el('fullscreen-note');
  let fullscreenTimer: number | undefined;
  function syncFullscreen() {
    const active = Boolean(document.fullscreenElement);
    const label = active ? 'Exit full screen' : 'Full screen';
    fullscreenButtons.forEach((button) => {
      button.hidden = !document.fullscreenEnabled;
      button.setAttribute('aria-label', label);
      button.title = label;
      button.querySelector('span')!.textContent = label;
    });
  }
  async function toggleFullscreen() {
    fullscreenNote.hidden = true;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    } catch {
      // Some embedded browsers advertise fullscreen but reject requests.
      fullscreenNote.textContent = 'Full screen is unavailable in this browser.';
      fullscreenNote.hidden = false;
      window.clearTimeout(fullscreenTimer);
      fullscreenTimer = window.setTimeout(() => { fullscreenNote.hidden = true; }, 3200);
    }
  }
  fullscreenButtons.forEach((button) => button.addEventListener('click', toggleFullscreen));
  document.addEventListener('fullscreenchange', syncFullscreen);
  syncFullscreen();
  const radar = el<HTMLButtonElement>('radar');
  const compass = el<HTMLCanvasElement>('radar-view');
  radar.onclick = () => setMode('overview');
  const weatherButtons = root.querySelectorAll<HTMLButtonElement>('[data-weather]');
  function syncWeather() {
    weatherButtons.forEach((button) => {
      button.disabled = !app || !!currentRetry;
      button.setAttribute('aria-pressed', String(app?.isArrivalEnabled() && button.dataset.weather === weather));
    });
  }
  function changeWeather(next: Weather) {
    if (!app) return;
    weather = next;
    app.setWeather(next);
    if (!app.isArrivalEnabled()) setDaylight(true, false);
    syncWeather();
    announce(weatherLabels[next] + ' selected.');
  }
  weatherButtons.forEach((button) => {
    button.onclick = () => changeWeather(readWeather(button.dataset.weather ?? null));
  });
  const btnOverview = el<HTMLButtonElement>('btn-overview');
  const btnPlaces = el<HTMLButtonElement>('btn-places');
  const btnMore = el<HTMLButtonElement>('btn-more');
  const btnReset = el<HTMLButtonElement>('btn-reset');

  const overviewLayer = el('overview-layer');
  const overviewLeaders = root.querySelector('#overview-leaders') as unknown as SVGSVGElement;
  const overviewMarkers = el('overview-markers');
  const overviewPlayer = el('overview-player');
  const overviewPlayerArrow = el('overview-player-arrow');
  const mapControls = el('map-controls');
  const btnZoomIn = el<HTMLButtonElement>('btn-zoom-in');
  const btnZoomOut = el<HTMLButtonElement>('btn-zoom-out');
  const btnMapFit = el<HTMLButtonElement>('btn-map-fit');
  const btnMapAll = el<HTMLButtonElement>('btn-map-all');

  const placesPanel = el('places-panel');
  const placesTitle = el('places-title');
  const placesClose = el<HTMLButtonElement>('places-close');
  const placesSearch = el<HTMLInputElement>('places-search');
  const placesClear = el<HTMLButtonElement>('places-clear');
  const placesChips = el('places-chips');
  const placesCount = el('places-count');
  const placesScroll = el('places-scroll');
  const placesList = el('places-list');
  const placesEmpty = el('places-empty');
  const placesEmptyClear = el<HTMLButtonElement>('places-empty-clear');

  const clusterPanel = el('cluster-panel');
  const clusterTitle = el('cluster-title');
  const clusterClose = el<HTMLButtonElement>('cluster-close');
  const clusterList = el('cluster-list');

  const infoCard = el('info-card');
  const infoBack = el<HTMLButtonElement>('info-back');
  const infoTitle = el('info-title');
  const infoClose = el<HTMLButtonElement>('info-close');
  const infoMeta = el('info-meta');
  const infoFacility = el('info-facility');
  const infoFacilityNote = el('info-facility-note');
  const infoSummary = el('info-summary');
  const infoPreviews = el('info-previews');
  const previewLinks = infoPreviews.querySelector('.preview-links')!;
  const infoReason = el('info-reason');
  const btnVisit = el<HTMLButtonElement>('btn-visit');
  const infoAltActions = el('info-alt-actions');
  const btnShowOnMap = el<HTMLButtonElement>('btn-show-on-map');

  const morePanel = el('more-panel');
  const moreTitle = el('more-title');
  const moreClose = el<HTMLButtonElement>('more-close');
  const moreHelp = el<HTMLButtonElement>('more-help');
  const moreDaylight = el<HTMLButtonElement>('more-daylight');
  const moreActivity = el<HTMLButtonElement>('more-activity');
  function syncActivity() {
    const active = !!app?.isArrivalEnabled() && app.getActivity();
    moreActivity.disabled = !app?.isArrivalEnabled();
    moreActivity.setAttribute('aria-pressed', String(active));
    moreActivity.querySelector('.vj-meta')!.textContent = active ? 'On' : 'Off';
  }
  moreActivity.onclick = () => {
    if (!app) return;
    app.setActivity(!app.getActivity());
    syncActivity();
  };
  const saveView = el<HTMLButtonElement>('more-photo');
  saveView.onclick = () => {
    if (!app || !canvasEl) return;
    // Capture immediately after drawing. The WebGL back buffer can then be discarded as usual.
    app.renderNow();
    const view = app.getMode() === 'overview' ? 'map' : app.isArrivalEnabled() ? weather : 'classic';
    canvasEl.toBlob((blob) => {
      if (!blob) {
        announce('Unable to save this view.');
        return;
      }
      const link = document.createElement('a');
      const url = URL.createObjectURL(blob);
      link.href = url;
      link.download = 'VJITverse-' + view + '.jpg';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    }, 'image/jpeg', 0.96);
  };
  const morePilot = el<HTMLButtonElement>('more-pilot');
  const moreStudies = el<HTMLButtonElement>('more-studies');
  let preview: HTMLDialogElement | undefined;
  let openingPreview = false;
  const doorButton = document.createElement('button');
  doorButton.className = 'vj-btn door-action';
  doorButton.dataset.primary = '';
  doorButton.hidden = true;
  doorButton.setAttribute('aria-haspopup', 'dialog');
  root.append(doorButton);
  let nearDoor: 'library' | 'auditorium' | undefined;
  function updateDoor() {
    if (preview || openingPreview) return;
    radar.hidden = !app || !entered || app.getMode() !== 'walk' || activePanel !== 'none';
    if (app && !radar.hidden && window.innerWidth >= 760 && window.innerHeight > 480)
      drawRadar(compass, app.campus, app.walk.getPose());
    const next =
      entered && app && app.getMode() === 'walk' && activePanel === 'none'
        ? doorInReach(app.campus, app.walk.getPose())
        : undefined;
    if (nearDoor === next) return;
    nearDoor = next;
    doorButton.hidden = !next;
    if (next)
      doorButton.textContent =
        (next === 'library' ? 'Preview library' : 'Preview auditorium') + (isCoarsePointer ? '' : '  ·  F');
  }
  doorButton.onclick = () => {
    updateDoor();
    if (nearDoor && !preview) void showPreview(doorButton, nearDoor);
  };
  window.addEventListener('keydown', (event) => {
    if (
      event.code === 'KeyF' &&
      !event.repeat &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !doorButton.hidden &&
      !preview
    ) {
      event.preventDefault();
      doorButton.click();
    }
  });
  const moreSettings = el<HTMLButtonElement>('more-settings');
  const morePresetLabel = el('more-preset-label');
  const moreSpeed = el<HTMLButtonElement>('more-speed');
  const moreSpeedLabel = el('more-speed-label');
  const moreTapPad = el<HTMLButtonElement>('more-tappad');
  const moreTapPadLabel = el('more-tappad-label');
  const moreAbout = el<HTMLButtonElement>('more-about');

  const helpPanel = el('help-panel');
  const helpTitle = el('help-title');
  const helpBack = el<HTMLButtonElement>('help-back');
  const helpClose = el<HTMLButtonElement>('help-close');
  const helpBody = el('help-body');

  const settingsPanel = el('settings-panel');
  const settingsTitle = el('settings-title');
  const settingsBack = el<HTMLButtonElement>('settings-back');
  const settingsClose = el<HTMLButtonElement>('settings-close');
  const btnResetSettings = el<HTMLButtonElement>('btn-reset-settings');
  const chkPilot = el<HTMLInputElement>('chk-pilot');
  const chkStudyBooth = el<HTMLInputElement>('chk-study-booth');
  const chkStudyRise = el<HTMLInputElement>('chk-study-rise');
  const chkStudyDepth = el<HTMLInputElement>('chk-study-depth');
  const chkVariantTPaint = el<HTMLInputElement>('chk-variant-t-paint');
  const chkColliders = el<HTMLInputElement>('chk-colliders');
  const fpsReadout = el('fps-readout');
  const drawsReadout = el('draws-readout');
  const trisReadout = el('tris-readout');
  const idleReadout = el('idle-readout');

  const aboutPanel = el('about-panel');
  const aboutTitle = el('about-title');
  const aboutBack = el<HTMLButtonElement>('about-back');
  const aboutClose = el<HTMLButtonElement>('about-close');

  const arrivalCue = el('arrival-cue');
  const arrivalText = el('arrival-text');
  const arrivalAction = el<HTMLButtonElement>('arrival-action');
  const arrivalDismiss = el<HTMLButtonElement>('arrival-dismiss');

  const touchStick = el('touch-stick');
  const touchKnob = el('touch-knob');
  const tapPad = el('tap-pad');
  const hudHint = el('hud-hint');

  const backgroundElements: (HTMLElement | null)[] = [
    canvasEl,
    radar,
    hudTop,
    overviewLayer,
    placesPanel,
    clusterPanel,
    infoCard,
    morePanel,
    helpPanel,
    settingsPanel,
    aboutPanel,
    arrivalCue,
    touchStick,
    tapPad,
    hudHint,
  ];

  let currentRetry: (() => void) | null = null;
  let contextReloadFn: (() => void) | null = null;
  let stickId: number | null = null;
  const maxRadius = 32;

  function presetDisplayName(p: QualityPreset): string {
    return p === 'conservative'
      ? 'Performance'
      : p === 'balanced'
        ? 'Balanced'
        : 'Detailed shadows';
  }

  function announce(msg: string) {
    liveRegion.textContent = msg;
  }

  function focusElement(target: HTMLElement | null) {
    if (!target) return;
    target.focus({ preventScroll: true });
  }

  function isPortraitViewport(): boolean {
    return Math.max(1, window.innerWidth) / Math.max(1, window.innerHeight) < PORTRAIT_ASPECT_THRESHOLD;
  }

  // Allow a little room either side of the lettering on tall, narrow screens.
  // A preview only lasts until the first look or movement.
  function gatePreviewFov() {
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    const fit = 2 * Math.atan(0.997 / Math.max(0.1, aspect)) * 180 / Math.PI;
    return Math.max(DEFAULT_SPAWN_LOCAL.portraitPreviewFov, Math.min(134, fit));
  }

  function setBackgroundInert(inert: boolean) {
    for (const node of backgroundElements) {
      if (!node) continue;
      (node as HTMLElement & { inert: boolean }).inert = inert;
      if (inert) node.setAttribute('aria-hidden', 'true');
      else node.removeAttribute('aria-hidden');
    }
  }

  function getDirectoryItems(): DirectoryItem[] {
    if (anchors.length > 0) {
      return anchors.map((a) => {
        const meta = PLACES_CATALOG[a.id];
        const { displayName, renamed } = getDisplayLabel(a);
        return {
          id: a.id,
          displayName,
          baselineLabel: a.baselineLabel,
          group: meta?.group ?? 'Campus',
          supporting: Boolean(meta?.supporting),
          floorsIncludingGround: a.floorsIncludingGround,
          deckFloorIndices: a.deckFloorIndices,
          facilityNames: a.facilityNames,
          facilities: a.facilities,
          facilitiesText: a.facilitiesText,
          summary: renamed ? '' : (meta?.summary ?? ''),
          isOverrideRenamed: renamed,
          anchor: a,
        };
      });
    }
    if (fallbackItems && fallbackItems.length > 0) return fallbackItems;
    return FALLBACK_DIRECTORY_RECORDS.map((r) => {
      const meta = PLACES_CATALOG[r.id];
      return {
        id: r.id,
        displayName: meta?.displayName ?? r.label,
        baselineLabel: r.label,
        group: meta?.group ?? 'Campus',
        supporting: Boolean(meta?.supporting),
        floorsIncludingGround: r.floorsIncludingGround,
        facilityNames: r.facilities.map((f) => f.name),
        facilities: r.facilities,
        facilitiesText: r.facilities.map((f) => f.name).join(', '),
        summary: meta?.summary ?? '',
        isOverrideRenamed: false,
      };
    });
  }

  function ensureFallbackRegisterLoaded() {
    if (fallbackLoaded || anchors.length > 0) return;
    fallbackLoaded = true;
    void fetch(getCampusAssetUrls().register, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          reg: {
            groups?: Record<
              string,
              {
                label: string;
                category: string;
                floorsIncludingGround?: number;
                facilities?: { name: string; floorIndex: number; roomId: string | null }[];
              }
            >;
          } | null
        ) => {
          if (!reg?.groups || anchors.length > 0) return;
          const items: DirectoryItem[] = [];
          for (const id of Object.keys(PLACES_CATALOG)) {
            const g = reg.groups[id];
            const meta = PLACES_CATALOG[id];
            if (!g) continue;
            items.push({
              id,
              displayName: meta.displayName,
              baselineLabel: g.label,
              group: meta.group,
              supporting: Boolean(meta.supporting),
              floorsIncludingGround: g.floorsIncludingGround,
              facilityNames: (g.facilities ?? []).map((f) => f.name),
              facilities: g.facilities ?? [],
              facilitiesText: (g.facilities ?? []).map((f) => f.name).join(', '),
              summary: meta.summary,
              isOverrideRenamed: false,
            });
          }
          if (items.length > 0) {
            fallbackItems = items;
            if (entryDirOpen) renderEntryDirectory();
          }
        }
      )
      .catch(() => {
        // Static FALLBACK_DIRECTORY_RECORDS already handles offline mode cleanly.
      });
  }

  function toSearchable(item: DirectoryItem): SearchablePlace {
    return {
      id: item.id,
      displayName: item.displayName,
      baselineLabel: item.baselineLabel,
      group: item.group,
      facilityNames: item.facilityNames,
      facilitiesText: item.facilitiesText,
      summary: item.summary,
    };
  }

  function forceResetStick() {
    if (stickId !== null && touchStick.hasPointerCapture?.(stickId)) {
      try {
        touchStick.releasePointerCapture(stickId);
      } catch {
        // Ignore
      }
    }
    stickId = null;
    touchKnob.style.transform = 'translate(-50%, -50%)';
    app?.walk.setTouchMove(0, 0);
  }

  function clearArrivalCue() {
    if (arrivalTimer !== null) {
      window.clearTimeout(arrivalTimer);
      arrivalTimer = null;
    }
    arrivalCue.classList.add('hidden');
    arrivalAction.hidden = true;
    previewBannerActive = false;
    arrivalOriginPose = null;
  }

  function showArrivalCue(msg: string, showWalkViewBtn = false) {
    clearArrivalCue();
    arrivalText.textContent = msg;
    arrivalAction.hidden = !showWalkViewBtn;
    previewBannerActive = showWalkViewBtn;
    if (app) {
      const p = app.walk.getPose();
      arrivalOriginPose = { x: p.x, z: p.z };
    }
    arrivalCue.classList.remove('hidden');
    if (!showWalkViewBtn) {
      arrivalTimer = window.setTimeout(() => {
        arrivalCue.classList.add('hidden');
        arrivalTimer = null;
      }, 4500);
    }
  }

  function applyPreviewFovIfPortrait(previewFov?: number): boolean {
    if (!app) return false;
    if (isPortraitViewport() && previewFov && previewFov > 58) {
      app.walk.setPreviewFov(previewFov);
      app.renderNow();
      return true;
    }
    app.walk.setPreviewFov(null);
    return false;
  }

  function getEntryFocusable(): HTMLElement[] {
    return Array.from(
      entryOverlay.querySelectorAll<HTMLElement>(
        'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
      )
    ).filter((node) => !node.closest('[hidden]') && node.offsetParent !== null);
  }

  entryOverlay.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && entryDirOpen) {
      e.preventDefault();
      closeEntryDirectory();
      return;
    }
    if (e.key !== 'Tab') return;
    const focusables = getEntryFocusable();
    if (focusables.length === 0) {
      e.preventDefault();
      focusElement(entryDirOpen ? entryDirTitle : entryTitle);
      return;
    }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement as HTMLElement | null;
    if (e.shiftKey) {
      if (!active || active === first || !entryOverlay.contains(active) || active.tabIndex === -1) {
        e.preventDefault();
        focusElement(last);
      }
    } else if (!active || active === last || !entryOverlay.contains(active)) {
      e.preventDefault();
      focusElement(first);
    }
  });

  function buildDirectoryRow(item: DirectoryItem, onClick: () => void, isSelected: boolean): HTMLLIElement {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `vj-row${item.supporting ? ' supporting' : ''}`;
    btn.dataset.id = item.id;
    btn.setAttribute('aria-pressed', String(isSelected));
    if (isSelected) btn.setAttribute('aria-current', 'true');

    const textCol = document.createElement('span');
    textCol.className = 'place-text-col';

    const title = document.createElement('span');
    title.className = 'place-title-line';
    title.textContent = item.displayName;
    textCol.appendChild(title);

    const subParts: string[] = [];
    if (item.facilityNames.length > 0 && !item.isOverrideRenamed) {
      subParts.push(`${item.facilityNames.join(', ')} · Ground floor`);
    }
    if (item.floorsIncludingGround !== undefined) {
      subParts.push(`${item.floorsIncludingGround} ${item.floorsIncludingGround === 1 ? 'floor' : 'floors'}`);
    } else if (item.deckFloorIndices && item.deckFloorIndices.length > 0) {
      subParts.push('Upper walkway · floors 3 & 4');
    } else if (item.supporting) {
      subParts.push('Related to Hostel gates');
    }
    if (subParts.length > 0) {
      const meta = document.createElement('span');
      meta.className = 'vj-meta';
      meta.textContent = subParts.join(' · ');
      textCol.appendChild(meta);
    }

    const code = document.createElement('span');
    code.className = 'place-id-tag';
    code.textContent = item.id;
    code.setAttribute('aria-hidden', 'true');

    btn.appendChild(textCol);
    btn.appendChild(code);
    btn.addEventListener('click', onClick);
    li.appendChild(btn);
    if (activePanel !== 'cluster') appendMatches(li, item, searchQuery);
    return li;
  }

  function previewLink(id: ViewId, title: string, quick = false) {
    const link = document.createElement('button');
    link.type = 'button';
    link.className = 'vj-btn';
    link.textContent = (quick ? 'Preview · ' : '') + title;
    if (isRecorded(id)) link.title = recordedRooms[id][2] + ' · Filmed sign';
    link.setAttribute('aria-haspopup', 'dialog');
    link.addEventListener('click', () => void showPreview(link, id));
    return link;
  }
  function appendMatches(li: HTMLElement, item: DirectoryItem, q: string) {
    if (!q.trim() || item.isOverrideRenamed) return;
    const strip = document.createElement('div');
    strip.className = 'preview-links quick-links';
    for (const [id, title] of placePreviews[item.id] ?? []) {
      if (!matchesView(id, title, q)) continue;
      if (app) strip.append(previewLink(id, title, true));
      else strip.textContent = title;
    }
    if (strip.childNodes.length) li.appendChild(strip);
  }
  function renderEntryDirectory() {
    ensureFallbackRegisterLoaded();
    const items = getDirectoryItems();
    const q = entrySearchInput.value;
    const matches = items
      .map((item) => ({ item, score: scorePlaceMatch(toSearchable(item), q) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => (q.trim() ? b.score - a.score : 0));

    entryDirList.innerHTML = '';
    if (matches.length === 0) {
      entryDirStatus.textContent = 'No places found. Try a block name or “Library”.';
      return;
    }
    entryDirStatus.textContent = `${matches.length} ${matches.length === 1 ? 'place' : 'places'} · Exterior directory${app ? '' : ' (3D unavailable)'}`;
    for (const { item } of matches) {
      const li = document.createElement('li');
      const card = document.createElement('div');
      card.className = 'vj-row';
      card.style.cursor = 'default';
      const col = document.createElement('span');
      col.className = 'place-text-col';
      const title = document.createElement('span');
      title.className = 'place-title-line';
      title.textContent = item.displayName;
      col.appendChild(title);
      const details: string[] = [];
      if (item.facilities.length > 0) {
        details.push(
          item.facilities
            .map((f) => `${f.name} · ${formatOrdinalFloorShort(f.floorIndex)} (${f.roomId ? `Room ${f.roomId}` : 'room to be confirmed'})`)
            .join('; ')
        );
      }
      if (item.floorsIncludingGround !== undefined) {
        details.push(`${item.floorsIncludingGround} ${item.floorsIncludingGround === 1 ? 'floor' : 'floors'} including ground`);
      }
      if (item.summary) details.push(item.summary);
      const meta = document.createElement('span');
      meta.className = 'vj-meta';
      meta.textContent = details.join(' · ');
      col.appendChild(meta);
      const idTag = document.createElement('span');
      idTag.className = 'place-id-tag';
      idTag.textContent = item.id;
      card.appendChild(col);
      card.appendChild(idTag);
      li.appendChild(card);
      appendMatches(li, item, q);
      entryDirList.appendChild(li);
    }
  }

  function openEntryDirectory() {
    entryDirOpen = true;
    entryMainView.hidden = true;
    entryDirView.hidden = false;
    renderEntryDirectory();
    focusElement(entrySearchInput);
  }

  function closeEntryDirectory() {
    entryDirOpen = false;
    entryDirView.hidden = true;
    entryMainView.hidden = false;
    focusElement(entryBrowseBtn);
  }

  function updateHelpContent() {
    const isMap = app?.getMode() === 'overview';
    helpBody.innerHTML = '';
    const sections = isMap
      ? [
          ['Campus map', 'North points right (N →) and west points up (W ↑). Select any marker or cluster to inspect places.'],
          ['Zoom & pan', 'Use the +, −, and Fit buttons below the map. When zoomed in, drag to pan across the campus.'],
          ['Return to walking', 'Choose Back to walk to keep your exact position, or Main gate to start again at the entrance.'],
        ]
      : [
          ['Keyboard', 'Use WASD or Arrow keys to walk, Hold Shift to move faster, and Q / E to turn. Tab leaves the view to reach buttons.'],
          ['Mouse look', 'Drag on the canvas to look around. Double-click for pointer lock; press Esc to release it.'],
          ['Touch & tap controls', 'Use the bottom-left pad to walk and drag anywhere else to look. Turn on Step & look buttons under More for single-tap movement.'],
          ['Map & reset', 'Select Map to see where you are (labelled You). Select Main gate to return to the entrance.'],
        ];
    for (const [heading, text] of sections) {
      const sec = document.createElement('div');
      sec.className = 'help-section';
      const h = document.createElement('h3');
      h.textContent = heading;
      const p = document.createElement('p');
      p.textContent = text;
      sec.appendChild(h);
      sec.appendChild(p);
      helpBody.appendChild(sec);
    }
  }

  function computeOverviewInsets() {
    const topH = Math.ceil(hudTop.getBoundingClientRect().height || 52) + 14;
    const botH = Math.ceil(mapControls.getBoundingClientRect().height || 48) + 16;
    const side = window.innerWidth <= 640 ? 10 : 16;
    return { top: topH, bottom: botH, left: side, right: side };
  }

  function syncSelectionStates() {
    const btns = placesList.querySelectorAll<HTMLButtonElement>('button[data-id]');
    btns.forEach((btn) => {
      const sel = btn.dataset.id === selectedId;
      btn.setAttribute('aria-pressed', String(sel));
      if (sel) btn.setAttribute('aria-current', 'true');
      else btn.removeAttribute('aria-current');
    });
    for (const [id, btn] of markerButtonById.entries()) {
      const sel = id === selectedId;
      btn.classList.toggle('selected', sel);
      btn.setAttribute('aria-pressed', String(sel));
    }
  }

  function syncControlsState() {
    const isOverview = app?.getMode() === 'overview';
    btnOverview.setAttribute('aria-pressed', String(Boolean(isOverview)));
    btnOverview.textContent = isOverview ? 'Back to walk' : 'Map';

    placesPanel.classList.toggle('hidden', activePanel !== 'places');
    btnPlaces.setAttribute('aria-expanded', String(activePanel === 'places'));

    clusterPanel.classList.toggle('hidden', activePanel !== 'cluster');
    infoCard.classList.toggle('hidden', activePanel !== 'details');

    morePanel.classList.toggle('hidden', activePanel !== 'more');
    const moreOpen = activePanel === 'more' || activePanel === 'help' || activePanel === 'settings' || activePanel === 'about';
    btnMore.setAttribute('aria-expanded', String(moreOpen));

    helpPanel.classList.toggle('hidden', activePanel !== 'help');
    settingsPanel.classList.toggle('hidden', activePanel !== 'settings');
    aboutPanel.classList.toggle('hidden', activePanel !== 'about');

    overviewLayer.classList.toggle('hidden', !isOverview);

    const walkActive = entered && Boolean(app) && !isOverview && activePanel === 'none';
    if (app) {
      app.walk.setEnabled(walkActive);
    }
    if (!walkActive) forceResetStick();
    updateDoor();
    touchStick.classList.toggle('visible', walkActive && isCoarsePointer);
    tapPad.classList.toggle('hidden', !(walkActive && tapPadEnabled));
    hudHint.classList.toggle('hidden', !walkActive || window.innerWidth <= 640);

    if (isOverview && app) {
      app.setOverviewInsets(computeOverviewInsets());
      updateOverviewProjection();
    }
  }

  function setPanel(next: ActivePanel) {
    activePanel = next;
    if (next === 'help') updateHelpContent();
    if (next === 'settings' && app) {
      const stats = app.getPerfStats();
      drawsReadout.textContent = `${stats.calls} calls`;
      trisReadout.textContent = stats.triangles.toLocaleString();
      idleReadout.textContent = String(stats.idleFramesSkipped);
    }
    syncControlsState();
  }

  function renderCategoryChips() {
    placesChips.innerHTML = '';
    const cats: ('All' | PlaceGroup)[] = ['All', ...PLACE_GROUPS];
    for (const cat of cats) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'vj-chip';
      btn.textContent = cat;
      btn.setAttribute('aria-pressed', String(activeCategory === cat));
      btn.addEventListener('click', () => {
        activeCategory = cat;
        renderCategoryChips();
        renderPlacesList();
      });
      placesChips.appendChild(btn);
    }
  }

  function renderPlacesList() {
    const items = getDirectoryItems();
    const filtered = items
      .filter((item) => activeCategory === 'All' || item.group === activeCategory)
      .map((item) => ({ item, score: scorePlaceMatch(toSearchable(item), searchQuery) }))
      .filter((x) => x.score > 0);

    const q = searchQuery.trim();
    if (q) {
      filtered.sort((a, b) => b.score - a.score);
    }

    placesList.innerHTML = '';
    const total = filtered.length;
    placesCount.textContent = q
      ? `${total} ${total === 1 ? 'result' : 'results'}`
      : `${total} ${total === 1 ? 'place' : 'places'}`;

    placesEmpty.hidden = total > 0;
    if (total === 0) return;

    if (!q && activeCategory === 'All') {
      for (const groupName of PLACE_GROUPS) {
        const groupItems = filtered.filter((x) => x.item.group === groupName);
        if (groupItems.length === 0) continue;
        const h = document.createElement('li');
        h.className = 'place-group-heading';
        h.setAttribute('role', 'presentation');
        h.textContent = groupName;
        placesList.appendChild(h);
        for (const { item } of groupItems) {
          placesList.appendChild(
            buildDirectoryRow(
              item,
              () => {
                openPlaceDetails(item.id, {
                  from: 'places',
                  placeId: item.id,
                  scrollTop: placesScroll.scrollTop,
                });
              },
              item.id === selectedId
            )
          );
        }
      }
    } else {
      for (const { item } of filtered) {
        placesList.appendChild(
          buildDirectoryRow(
            item,
            () => {
              openPlaceDetails(item.id, {
                from: 'places',
                placeId: item.id,
                scrollTop: placesScroll.scrollTop,
              });
            },
            item.id === selectedId
          )
        );
      }
    }
  }

  function populateDetailsCard(item: DirectoryItem) {
    const anchor = item.anchor;
    infoTitle.textContent = item.displayName;

    // Single concise metadata line (no internal indices like "index 0" or "R8 —").
    if (item.floorsIncludingGround !== undefined) {
      infoMeta.textContent = `${item.floorsIncludingGround} ${item.floorsIncludingGround === 1 ? 'floor' : 'floors'} including ground`;
    } else if (item.deckFloorIndices && item.deckFloorIndices.length > 0) {
      const ordinals = item.deckFloorIndices.map((i) => i + 1).join(' and ');
      infoMeta.textContent = `Upper walkway on floors ${ordinals} · Walk underneath`;
    } else {
      infoMeta.textContent = item.group;
    }

    // Facility fact shown once, only when present.
    if (item.facilities.length > 0) {
      infoFacility.hidden = false;
      infoFacility.textContent = item.facilities
        .map((f) => `${f.name} · ${formatOrdinalFloorShort(f.floorIndex)}`)
        .join(' · ');
      const anyUnassigned = item.facilities.some((f) => !f.roomId);
      if (anyUnassigned) {
        infoFacilityNote.hidden = false;
        infoFacilityNote.textContent = 'Room number unconfirmed.';
      } else {
        infoFacilityNote.hidden = true;
      }
    } else {
      infoFacility.hidden = true;
      infoFacilityNote.hidden = true;
    }

    const showSummary = Boolean(item.summary);
    previewLinks.replaceChildren();
    const choices = item.isOverrideRenamed ? [] : (placePreviews[item.id] ?? []);
    infoPreviews.hidden = !app || !choices.length;
    for (const [id, title] of choices) {
      const link = previewLink(id, title);
      if (matchesView(id, title, searchQuery)) previewLinks.prepend(link);
      else previewLinks.append(link);
    }
    infoSummary.hidden = !showSummary;
    infoSummary.textContent = showSummary ? item.summary : '';

    infoAltActions.innerHTML = '';
    infoAltActions.hidden = true;
    infoReason.hidden = true;
    infoReason.textContent = '';

    btnShowOnMap.hidden = !app;

    if (anchor?.gateChoices && anchor.gateChoices.length > 0) {
      btnVisit.hidden = true;
      infoAltActions.hidden = false;
      anchor.gateChoices.forEach((choice, idx) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'vj-btn full';
        if (idx === 0) b.setAttribute('data-primary', '');
        b.textContent = choice.label;
        b.disabled = !choice.approachValid;
        b.addEventListener('click', () => {
          executeVisitPose(
            choice.approachWorldXZ[0],
            choice.approachWorldXZ[1],
            choice.approachYaw,
            choice.approachPitch,
            choice.id === 'boys' ? 'Boys’ hostel gate' : 'Girls’ hostel gate',
            choice.portraitPreviewFov
          );
        });
        infoAltActions.appendChild(b);
      });
      const disabledChoice = anchor.gateChoices.find((g) => !g.approachValid);
      if (disabledChoice?.approachDisabledReason) {
        infoReason.textContent = disabledChoice.approachDisabledReason;
        infoReason.hidden = false;
      }
      return;
    }

    // Start on the actual walkable surface, facing the confirmed approach.
    if (app && !item.isOverrideRenamed && ['R6', 'R8', 'R4'].includes(item.id)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'vj-btn full';
      button.textContent =
        item.id === 'R6'
          ? 'Walk to E Block'
          : item.id === 'R8'
            ? 'Walk to the library'
            : 'Walk to the auditorium';
      button.onclick = () => {
        if (!app) return;
        const campus = app.campus;
        if (item.id === 'R6') {
          const sports = campus.rootById.get('R6');
          if (sports) {
            const [x, z] = localToWorldXZ(sports, -1.9, -13.11);
            executeVisitPose(x, z, 0, 0.065, 'the Sports Complex');
          }
        } else {
          const isA = item.id === 'R8';
          const p = isA ? entrances.R8 : entrances.R4;
          const [x, z] = localToWorldXZ(
            campus.rootById.get(item.id)!,
            p.x + (isA ? 6 : 0),
            p.z + (isA ? 0 : 5.5)
          );
          executeVisitPose(x, z, p.yaw, isA ? 0.035 : 0.12, item.displayName);
        }
      };
      infoAltActions.append(button);
      infoAltActions.hidden = false;
    }
    btnVisit.hidden = false;
    if (anchor?.relatedPlaceId) {
      btnVisit.disabled = false;
      btnVisit.textContent = 'Choose hostel gate';
      btnVisit.dataset.mode = 'related';
      btnVisit.dataset.relatedId = anchor.relatedPlaceId;
      return;
    }

    delete btnVisit.dataset.mode;
    delete btnVisit.dataset.relatedId;

    if (anchor?.approachWorldXZ && anchor.approachValid) {
      btnVisit.disabled = false;
      btnVisit.textContent = `View ${item.displayName}`;
    } else {
      btnVisit.disabled = true;
      btnVisit.textContent = 'View unavailable';
      infoReason.textContent =
        anchor?.approachDisabledReason ??
        'No exterior viewpoint is available for this place.';
      infoReason.hidden = false;
    }
  }

  function openClusterList(ids: string[]) {
    activeClusterIds = [...ids];
    const items = getDirectoryItems();
    clusterTitle.textContent = `${ids.length} places here`;
    clusterList.innerHTML = '';
    for (const id of ids) {
      const item = items.find((x) => x.id === id);
      if (!item) continue;
      clusterList.appendChild(
        buildDirectoryRow(
          item,
          () => {
            openPlaceDetails(item.id, {
              from: 'cluster',
              placeId: item.id,
              clusterIds: activeClusterIds,
            });
          },
          item.id === selectedId
        )
      );
    }
    setPanel('cluster');
    focusElement(clusterTitle);
  }

  function openPlaceDetails(id: string, origin: ReturnContext) {
    const item = getDirectoryItems().find((x) => x.id === id);
    if (!item) return;
    selectedId = id;
    returnStack.push(origin);
    infoBack.hidden = origin.from === 'header';
    populateDetailsCard(item);
    syncSelectionStates();
    setPanel('details');
    focusElement(infoTitle);
  }

  function closeDetailsAndReturn(restoreBack: boolean) {
    const ctx = returnStack.pop();
    if (restoreBack && ctx) {
      if (ctx.from === 'places') {
        setPanel('places');
        if (typeof ctx.scrollTop === 'number') {
          placesScroll.scrollTop = ctx.scrollTop;
        }
        const originBtn = ctx.placeId
          ? placesList.querySelector<HTMLButtonElement>(`button[data-id="${ctx.placeId}"]`)
          : null;
        focusElement(originBtn ?? placesTitle);
        return;
      }
      if (ctx.from === 'cluster' && ctx.clusterIds) {
        openClusterList(ctx.clusterIds);
        return;
      }
      if (ctx.from === 'details' && ctx.placeId) {
        const prevItem = getDirectoryItems().find((x) => x.id === ctx.placeId);
        if (prevItem) {
          selectedId = prevItem.id;
          infoBack.hidden = returnStack.length === 0;
          populateDetailsCard(prevItem);
          syncSelectionStates();
          setPanel('details');
          focusElement(infoTitle);
          return;
        }
      }
      if (ctx.from === 'marker') {
        selectedId = null;
        syncSelectionStates();
        setPanel('none');
        const markerBtn = ctx.placeId ? markerButtonById.get(ctx.placeId) : null;
        focusElement(markerBtn ?? btnOverview);
        return;
      }
    }

    selectedId = null;
    returnStack = [];
    syncSelectionStates();
    setPanel('none');
    focusElement(app?.getMode() === 'overview' ? btnOverview : (lastTriggerEl ?? canvasEl));
  }

  function executeVisitPose(
    x: number,
    z: number,
    yaw: number,
    pitch: number,
    placeName: string,
    portraitPreviewFov?: number
  ): { ok: boolean; reason?: string } {
    if (!app) return { ok: false, reason: 'Campus scene is not loaded yet.' };
    if (!entered) return { ok: false, reason: 'Enter campus first.' };
    const result = app.visitPoint(x, z, yaw, pitch);
    if (!result.ok) {
      infoReason.textContent = result.reason ?? 'Unable to visit that location right now.';
      infoReason.hidden = false;
      announce(infoReason.textContent);
      return result;
    }

    selectedId = null;
    returnStack = [];
    syncSelectionStates();
    setPanel('none');

    gatePreviewActive = false;
    const widened = applyPreviewFovIfPortrait(portraitPreviewFov);
    const msg = widened
      ? `You’re outside ${placeName} · Wide preview`
      : `You’re outside ${placeName}`;
    showArrivalCue(msg, widened);
    announce(msg);
    focusElement(canvasEl);
    return { ok: true };
  }

  function visitAnchor(id: string, gate?: 'boys' | 'girls'): { ok: boolean; reason?: string } {
    if (!app) return { ok: false, reason: 'Campus scene is not loaded yet.' };
    if (!entered) return { ok: false, reason: 'Enter campus first.' };
    if (id === 'G0') return resetToG0();
    const item = getDirectoryItems().find((x) => x.id === id);
    const anchor = item?.anchor;
    if (!item || !anchor) return { ok: false, reason: `Unknown place "${id}".` };

    if (id === 'HG' && anchor.gateChoices) {
      const target = anchor.gateChoices.find((g) => g.id === (gate ?? 'boys'));
      if (!target || !target.approachValid) {
        return { ok: false, reason: target?.approachDisabledReason ?? 'Selected hostel gate is unavailable.' };
      }
      return executeVisitPose(
        target.approachWorldXZ[0],
        target.approachWorldXZ[1],
        target.approachYaw,
        target.approachPitch,
        target.id === 'boys' ? 'Boys’ hostel gate' : 'Girls’ hostel gate',
        target.portraitPreviewFov
      );
    }

    if (!anchor.approachWorldXZ || !anchor.approachValid) {
      return {
        ok: false,
        reason: anchor.approachDisabledReason ?? 'No exterior jump is defined for this entry.',
      };
    }

    return executeVisitPose(
      anchor.approachWorldXZ[0],
      anchor.approachWorldXZ[1],
      anchor.approachYaw,
      anchor.approachPitch,
      item.displayName,
      anchor.portraitPreviewFov
    );
  }

  function resetToG0(): { ok: boolean; reason?: string } {
    if (!app) return { ok: false, reason: 'Campus scene is not loaded yet.' };
    if (!entered) return { ok: false, reason: 'Enter campus first.' };
    const res = app.resetToG0();
    if (!res.ok) {
      const msg = res.reason ?? 'Unable to reset to Main gate right now.';
      showArrivalCue(msg, false);
      announce(msg);
      return res;
    }

    selectedId = null;
    returnStack = [];
    syncSelectionStates();
    setPanel('none');

    gatePreviewActive = true;
    const widened = applyPreviewFovIfPortrait(gatePreviewFov());
    const msg = res.usedFallback
      ? 'You’re near Main gate (adjusted to clear ground)'
      : widened
        ? 'Main gate · Wide title preview'
        : 'You’re at Main gate';
    showArrivalCue(msg, widened);
    announce(msg);
    focusElement(canvasEl);
    return res;
  }

  function setMode(next: 'walk' | 'overview') {
    if (!app || !entered) return;
    selectedId = null;
    returnStack = [];
    clearArrivalCue();
    app.setMode(next);
    setPanel('none');
    if (next === 'overview') {
      announce('Campus map active.');
      focusElement(btnOverview);
    } else {
      announce('Walk view restored.');
      focusElement(canvasEl);
    }
  }

  function focusMapPlace(id: string, zoom = 2.6): boolean {
    if (!app || !entered) return false;
    const anchor = anchors.find((a) => a.id === id);
    if (!anchor) return false;
    selectedId = id;
    returnStack = [];
    clearArrivalCue();
    app.setMode('overview');
    setPanel('none');
    app.focusOverviewWorldXZ(anchor.labelWorldXZ[0], anchor.labelWorldXZ[1], zoom);
    syncSelectionStates();
    updateOverviewProjection();
    announce(`Centered map on ${getDisplayLabel(anchor).displayName}.`);
    return true;
  }

  function updateOverviewProjection() {
    if (!app || app.getMode() !== 'overview') return;
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    const insets = computeOverviewInsets();
    const useCompact = width < 1024;

    // Update You player arrow first so we reserve its real rect against all markers.
    const pose = app.walk.getPose();
    const pPt = app.overview.projectWorldXZ(pose.x, pose.z, width, height);
    const deg = app.overview.projectHeadingDeg(pose.yaw);
    overviewPlayer.style.left = `${pPt.x}px`;
    overviewPlayer.style.top = `${pPt.y}px`;
    overviewPlayerArrow.style.transform = `rotate(${deg}deg)`;
    overviewPlayer.style.display = pPt.visible ? 'flex' : 'none';

    const reserved: { left: number; right: number; top: number; bottom: number }[] = [];
    if (pPt.visible) {
      reserved.push({
        left: pPt.x - 20,
        right: pPt.x + 20,
        top: pPt.y - 16,
        bottom: pPt.y + 30,
      });
    }

    const items = getDirectoryItems();
    const visibleInputs: MarkerInput[] = [];
    for (const item of items) {
      const a = item.anchor;
      if (!a) continue;
      const pt = app.overview.projectWorldXZ(a.labelWorldXZ[0], a.labelWorldXZ[1], width, height);
      if (!pt.visible || pt.x < 0 || pt.x > width || pt.y < 0 || pt.y > height) continue;
      const labelText = mapTextFor(item, useCompact);
      // Use fixed 44x44 squares for compact marks; widen only on desktop pills so text never overflows.
      const estW = useCompact ? 44 : Math.max(44, Math.ceil(labelText.length * 7.6 + 20));
      visibleInputs.push({
        id: item.id,
        x: pt.x,
        y: pt.y,
        width: estW,
        height: 44,
      });
    }

    const bounds = {
      left: insets.left,
      right: width - insets.right,
      top: insets.top,
      bottom: height - insets.bottom,
    };

    const result = layoutMarkers(visibleInputs, bounds, reserved, 44, 6);

    overviewMarkers.innerHTML = '';
    overviewLeaders.innerHTML = '';
    markerButtonById = new Map();
    btnMapAll.hidden = result.listOnly.length === 0;

    const svgNS = 'http://www.w3.org/2000/svg';
    overviewLeaders.setAttribute('viewBox', `0 0 ${width} ${height}`);

    for (const g of result.groups) {
      const isCluster = g.ids.length > 1;
      const dist = Math.hypot(g.x - g.anchorX, g.y - g.anchorY);
      if (dist > 4) {
        const line = document.createElementNS(svgNS, 'line');
        line.setAttribute('x1', String(g.anchorX));
        line.setAttribute('y1', String(g.anchorY));
        line.setAttribute('x2', String(g.x));
        line.setAttribute('y2', String(g.y));
        line.setAttribute('stroke', 'rgba(16, 36, 53, 0.72)');
        line.setAttribute('stroke-width', '2');
        line.setAttribute('stroke-dasharray', '3 3');
        overviewLeaders.appendChild(line);

        const dot = document.createElementNS(svgNS, 'circle');
        dot.setAttribute('cx', String(g.anchorX));
        dot.setAttribute('cy', String(g.anchorY));
        dot.setAttribute('r', '3');
        dot.setAttribute('fill', '#102435');
        dot.setAttribute('stroke', '#f8fbff');
        dot.setAttribute('stroke-width', '1');
        overviewLeaders.appendChild(dot);
      }

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `overview-marker${isCluster ? ' cluster' : ''}`;
      btn.style.left = `${g.x}px`;
      btn.style.top = `${g.y}px`;
      if (!isCluster) {
        btn.style.minWidth = `${g.width}px`;
      }

      if (isCluster) {
        const names = g.ids
          .map((id) => items.find((it) => it.id === id)?.displayName ?? id)
          .join(', ');
        btn.dataset.id = `cluster:${g.ids.join(',')}`;
        btn.dataset.members = g.ids.join(',');
        btn.textContent = String(g.ids.length);
        btn.setAttribute('aria-label', `${g.ids.length} places: ${names}`);
        btn.title = names;
        if (selectedId && g.ids.includes(selectedId)) {
          btn.classList.add('selected');
        }
        btn.addEventListener('click', () => openClusterList(g.ids));
        for (const memberId of g.ids) {
          markerButtonById.set(memberId, btn);
        }
      } else {
        const id = g.ids[0];
        const item = items.find((it) => it.id === id);
        btn.dataset.id = id;
        btn.textContent = item ? mapTextFor(item, useCompact) : id;
        btn.setAttribute('aria-label', item ? item.displayName : id);
        btn.title = item ? item.displayName : id;
        if (selectedId === id) {
          btn.classList.add('selected');
          btn.setAttribute('aria-pressed', 'true');
        } else {
          btn.setAttribute('aria-pressed', 'false');
        }
        btn.addEventListener('click', () => {
          openPlaceDetails(id, { from: 'marker', placeId: id });
        });
        markerButtonById.set(id, btn);
      }

      overviewMarkers.appendChild(btn);
    }
  }

  function applyQualityPreset(preset: QualityPreset, persist = true) {
    savedPreset = preset;
    if (persist) savePreset(preset);
    const radio = root.querySelector<HTMLInputElement>(`input[name="vj-preset"][value="${preset}"]`);
    if (radio) radio.checked = true;
    morePresetLabel.textContent = presetDisplayName(preset);
    app?.setQualityPreset(preset);
  }

  // Drag-to-pan on map canvas when zoomed in
  let mapPanId: number | null = null;
  let mapLastX = 0;
  let mapLastY = 0;
  canvasEl?.addEventListener('pointerdown', (e) => {
    if (!app || !entered || app.getMode() !== 'overview' || activePanel !== 'none') return;
    if (e.button !== 0 || app.overview.getZoom() <= 1.001) return;
    mapPanId = e.pointerId;
    mapLastX = e.clientX;
    mapLastY = e.clientY;
    try {
      canvasEl.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  });
  canvasEl?.addEventListener('pointermove', (e) => {
    if (!app || e.pointerId !== mapPanId) return;
    const dx = e.clientX - mapLastX;
    const dy = e.clientY - mapLastY;
    mapLastX = e.clientX;
    mapLastY = e.clientY;
    app.panOverview(dx, dy);
  });
  const endMapPan = (e: PointerEvent) => {
    if (e.pointerId !== mapPanId) return;
    if (canvasEl?.hasPointerCapture?.(e.pointerId)) {
      try {
        canvasEl.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    }
    mapPanId = null;
  };
  canvasEl?.addEventListener('pointerup', endMapPan);
  canvasEl?.addEventListener('pointercancel', endMapPan);
  canvasEl?.addEventListener('lostpointercapture', endMapPan);

  // Entry & global event wiring
  window.addEventListener('keydown', event => {
    if (event.key === 'Tab') document.body.classList.add('keyboard-focus');
  });
  window.addEventListener('pointerdown', () => document.body.classList.remove('keyboard-focus'));
  entryBrowseBtn.addEventListener('click', openEntryDirectory);
  entryDirBack.addEventListener('click', closeEntryDirectory);
  entrySearchInput.addEventListener('input', renderEntryDirectory);
  entrySearchClear.addEventListener('click', () => {
    entrySearchInput.value = '';
    renderEntryDirectory();
    focusElement(entrySearchInput);
  });

  enterBtn.addEventListener('click', () => {
    if (currentRetry) {
      currentRetry();
      return;
    }
    if (!app) return;
    entered = true;
    entryDirOpen = false;
    entryOverlay.classList.add('hidden');
    entryDirView.hidden = true;
    entryMainView.hidden = false;
    setBackgroundInert(false);

    selectedId = null;
    returnStack = [];
    syncSelectionStates();
    setPanel('none');

    const widened = applyPreviewFovIfPortrait(gatePreviewFov());
    if (widened) {
      showArrivalCue('Main gate · Wide title preview', true);
    }
    announce('Started at Main gate looking down the avenue.');
    focusElement(canvasEl);
  });

  contextReloadBtn.addEventListener('click', () => contextReloadFn?.());

  btnOverview.addEventListener('click', () => {
    if (!app || !entered) return;
    const next = app.getMode() === 'overview' ? 'walk' : 'overview';
    setMode(next);
  });

  btnPlaces.addEventListener('click', () => {
    lastTriggerEl = btnPlaces;
    if (activePanel === 'places') {
      setPanel('none');
      focusElement(btnPlaces);
      return;
    }
    clearArrivalCue();
    renderCategoryChips();
    renderPlacesList();
    setPanel('places');
    focusElement(placesSearch);
  });
  placesClose.addEventListener('click', () => {
    setPanel('none');
    focusElement(btnPlaces);
  });
  placesSearch.addEventListener('input', () => {
    searchQuery = placesSearch.value;
    placesScroll.scrollTop = 0;
    renderPlacesList();
  });
  placesClear.addEventListener('click', () => {
    searchQuery = '';
    placesSearch.value = '';
    activeCategory = 'All';
    renderCategoryChips();
    renderPlacesList();
    focusElement(placesSearch);
  });
  placesEmptyClear.addEventListener('click', () => {
    searchQuery = '';
    placesSearch.value = '';
    activeCategory = 'All';
    renderCategoryChips();
    renderPlacesList();
    focusElement(placesSearch);
  });

  clusterClose.addEventListener('click', () => {
    setPanel('none');
    focusElement(btnOverview);
  });

  infoBack.addEventListener('click', () => closeDetailsAndReturn(true));
  infoClose.addEventListener('click', () => closeDetailsAndReturn(false));

  btnVisit.addEventListener('click', () => {
    if (!app || !selectedId) return;
    if (btnVisit.dataset.mode === 'related' && btnVisit.dataset.relatedId) {
      openPlaceDetails(btnVisit.dataset.relatedId, {
        from: 'details',
        placeId: selectedId,
      });
      return;
    }
    visitAnchor(selectedId);
  });

  btnShowOnMap.addEventListener('click', () => {
    if (!selectedId) return;
    focusMapPlace(selectedId, 2.6);
  });

  btnReset.addEventListener('click', () => {
    resetToG0();
  });

  btnMore.addEventListener('click', () => {
    lastTriggerEl = btnMore;
    if (activePanel === 'more' || activePanel === 'help' || activePanel === 'settings' || activePanel === 'about') {
      setPanel('none');
      focusElement(btnMore);
      return;
    }
    clearArrivalCue();
    setPanel('more');
    focusElement(moreTitle);
  });
  moreClose.addEventListener('click', () => {
    setPanel('none');
    focusElement(btnMore);
  });
  moreHelp.addEventListener('click', () => {
    setPanel('help');
    focusElement(helpTitle);
  });
  const VISUAL_STYLE_KEY = 'vjitverse.visualStyle.v1';
  function readSavedVisualStyle(): 'daylight' | 'classic' {
    try {
      const v = window.localStorage.getItem(VISUAL_STYLE_KEY);
      if (v === 'classic' || v === 'daylight') return v;
    } catch {}
    return 'daylight';
  }
  function saveVisualStyle(style: 'daylight' | 'classic') {
    try {
      window.localStorage.setItem(VISUAL_STYLE_KEY, style);
    } catch {}
  }
  function clearSavedVisualStyle() {
    try {
      window.localStorage.removeItem(VISUAL_STYLE_KEY);
    } catch {}
  }
  function setDaylight(on: boolean, persist = true) {
    app?.setArrivalEnabled(on);
    const active = app ? !!app.isArrivalEnabled() : on;
    el('perf-note').textContent = active
      ? 'Fastest · 1× resolution · Lightweight fixed shadows'
      : 'Fastest · Best battery · 1× resolution';
    el('balanced-note').textContent = active
      ? 'Sharper up to 1.5× · Fixed daylight shadows'
      : 'Sharper up to 1.5× · No sun shadows';
    moreDaylight.setAttribute('aria-pressed', String(active));
    moreDaylight.querySelector('.vj-meta')!.textContent = active ? 'On' : 'Off';
    root.querySelectorAll<HTMLInputElement>('input[name="vj-style"]').forEach((r) => {
      r.checked = r.value === (active ? 'daylight' : 'classic');
    });
    syncWeather();
    syncActivity();
    if (persist) saveVisualStyle(active ? 'daylight' : 'classic');
  }
  moreDaylight.addEventListener('click', () => setDaylight(!app?.isArrivalEnabled(), true));
  root.querySelectorAll<HTMLInputElement>('input[name="vj-style"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      if (radio.checked) setDaylight(radio.value === 'daylight', true);
    });
  });
  morePilot.addEventListener('click', () => setPilotEnabled(!app?.isPilotEnabled()));
  async function showPreview(trigger: HTMLButtonElement, initial?: ViewId) {
    if (!app || preview || openingPreview) return;
    const source = activePanel;
    const atDoor = trigger === doorButton;
    const pose = atDoor ? app.walk.getPose() : undefined;
    if (atDoor) app.walk.setEnabled(false);
    openingPreview = true;
    trigger.disabled = true;
    try {
      const { openStudies } = await import('./study-viewer');
      if (activePanel !== source || !trigger.isConnected) return;
      preview = openStudies(
        root,
        () => {
          preview = undefined;
          if (atDoor && pose && app) {
            app.walk.setPose(pose.x, pose.z, pose.yaw, pose.pitch);
            app.renderNow();
            syncControlsState();
            focusElement(doorButton);
          } else if (source !== 'more') {
            focusElement(trigger);
          } else {
            setPanel('none');
            focusElement(btnMore);
          }
        },
        initial
      );
    } catch {
      announce('Could not open the 3D preview. You can continue the campus walk.');
    } finally {
      openingPreview = false;
      trigger.disabled = false;
      if (atDoor && !preview) syncControlsState();
    }
  }
  moreStudies.addEventListener('click', () => void showPreview(moreStudies));
  moreSettings.addEventListener('click', () => {
    setPanel('settings');
    focusElement(settingsTitle);
  });
  moreAbout.addEventListener('click', () => {
    setPanel('about');
    focusElement(aboutTitle);
  });
  moreSpeed.addEventListener('click', () => {
    if (!app) return;
    const next = app.walk.getSpeedMode() === 'explore' ? 'fast' : 'explore';
    app.walk.setSpeedMode(next);
    moreSpeed.setAttribute('aria-pressed', String(next === 'explore'));
    moreSpeedLabel.textContent = next === 'explore' ? 'Explore (1.8 m/s)' : 'Fast (9 m/s)';
    announce(`Movement speed set to ${moreSpeedLabel.textContent}.`);
  });
  moreTapPad.addEventListener('click', () => {
    tapPadEnabled = !tapPadEnabled;
    moreTapPad.setAttribute('aria-pressed', String(tapPadEnabled));
    moreTapPadLabel.textContent = tapPadEnabled ? 'Shown' : 'Hidden';
    syncControlsState();
  });

  helpBack.addEventListener('click', () => {
    setPanel('more');
    focusElement(moreHelp);
  });
  helpClose.addEventListener('click', () => {
    setPanel('none');
    focusElement(btnMore);
  });
  settingsBack.addEventListener('click', () => {
    setPanel('more');
    focusElement(moreSettings);
  });
  settingsClose.addEventListener('click', () => {
    setPanel('none');
    focusElement(btnMore);
  });
  aboutBack.addEventListener('click', () => {
    setPanel('more');
    focusElement(moreAbout);
  });
  aboutClose.addEventListener('click', () => {
    setPanel('none');
    focusElement(btnMore);
  });

  root.querySelectorAll<HTMLInputElement>('input[name="vj-preset"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      if (radio.checked) applyQualityPreset(radio.value as QualityPreset, true);
    });
  });

  function syncGateStudyUi() {
    const pilotOn = Boolean(app?.isPilotEnabled());
    const state = app ? app.getGateStudy() : { boothForward: false, leftRise: false, leftDepth: false };
    const bktState = app ? app.getBktVariants() : { courtPaintVariant: false };
    chkPilot.checked = pilotOn;
    morePilot.setAttribute('aria-pressed', String(pilotOn));
    morePilot.querySelector('.vj-meta')!.textContent = pilotOn ? 'On' : 'Off';
    chkStudyBooth.disabled = !pilotOn;
    chkStudyRise.disabled = !pilotOn;
    chkStudyDepth.disabled = !pilotOn;
    chkVariantTPaint.disabled = !pilotOn;
    chkStudyBooth.checked = pilotOn && state.boothForward;
    chkStudyRise.checked = pilotOn && state.leftRise;
    chkStudyDepth.checked = pilotOn && state.leftDepth;
    chkVariantTPaint.checked = pilotOn && !bktState.courtPaintVariant;
    if (app && activePanel === 'settings') {
      const stats = app.getPerfStats();
      drawsReadout.textContent = `${stats.calls} calls`;
      trisReadout.textContent = stats.triangles.toLocaleString();
    }
  }

  function setPilotEnabled(enabled: boolean) {
    app?.setPilotEnabled(enabled);
    syncGateStudyUi();
  }

  function syncGateStudy() {
    if (!app || !app.isPilotEnabled()) {
      syncGateStudyUi();
      return;
    }
    app.setGateStudy({
      boothForward: chkStudyBooth.checked,
      leftRise: chkStudyRise.checked,
      leftDepth: chkStudyDepth.checked,
    });
    syncGateStudyUi();
  }

  btnResetSettings.addEventListener('click', () => {
    clearSavedVisualStyle();
    clearSavedPreset();
    applyQualityPreset('conservative', false);
    app?.setActivity(!window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    changeWeather('day');
    syncActivity();
    setPilotEnabled(false);
    syncGateStudyUi();
    chkColliders.checked = false;
    app?.setDebugColliders(false);
    tapPadEnabled = false;
    moreTapPad.setAttribute('aria-pressed', 'false');
    moreTapPadLabel.textContent = 'Hidden';
    app?.walk.setSpeedMode('fast');
    moreSpeed.setAttribute('aria-pressed', 'false');
    moreSpeedLabel.textContent = 'Fast (9 m/s)';
    announce('Saved settings reset to Enhanced daylight and Performance defaults.');
  });

  chkPilot.addEventListener('change', () => {
    setPilotEnabled(chkPilot.checked);
  });
  function syncBktVariants() {
    if (!app || !app.isPilotEnabled()) {
      syncGateStudyUi();
      return;
    }
    app.setBktVariants({
      courtPaintVariant: !chkVariantTPaint.checked,
    });
    syncGateStudyUi();
  }

  chkStudyBooth.addEventListener('change', syncGateStudy);
  chkStudyRise.addEventListener('change', syncGateStudy);
  chkStudyDepth.addEventListener('change', syncGateStudy);
  chkVariantTPaint.addEventListener('change', syncBktVariants);

  chkColliders.addEventListener('change', () => {
    app?.setDebugColliders(chkColliders.checked);
  });

  // Map zoom / fit buttons
  btnZoomIn.addEventListener('click', () => {
    app?.zoomOverview(1.4);
    updateOverviewProjection();
  });
  btnZoomOut.addEventListener('click', () => {
    app?.zoomOverview(1 / 1.4);
    updateOverviewProjection();
  });
  btnMapFit.addEventListener('click', () => {
    app?.resetOverviewFit();
    updateOverviewProjection();
  });
  btnMapAll.addEventListener('click', () => {
    renderCategoryChips();
    renderPlacesList();
    setPanel('places');
    focusElement(placesSearch);
  });

  // Tap movement & look pad (UX-22)
  el('tap-fwd').addEventListener('click', () => app?.walk.step(1, 0));
  el('tap-back').addEventListener('click', () => app?.walk.step(-1, 0));
  el('tap-left').addEventListener('click', () => app?.walk.step(0, -1));
  el('tap-right').addEventListener('click', () => app?.walk.step(0, 1));
  el('tap-turn-l').addEventListener('click', () => app?.walk.turn(0.28));
  el('tap-turn-r').addEventListener('click', () => app?.walk.turn(-0.28));
  el('tap-up').addEventListener('click', () => app?.walk.lookPitch(0.14));
  el('tap-down').addEventListener('click', () => app?.walk.lookPitch(-0.14));
  el('tap-level').addEventListener('click', () => {
    if (!app) return;
    gatePreviewActive = false;
    app.walk.setPreviewFov(null);
    clearArrivalCue();
    const p = app.walk.getPose();
    app.walk.setPose(p.x, p.z, p.yaw, 0.08);
    app.renderNow();
  });

  arrivalAction.addEventListener('click', () => {
    if (!app) return;
    gatePreviewActive = false;
    app.walk.setPreviewFov(null);
    app.renderNow();
    clearArrivalCue();
    focusElement(canvasEl);
  });
  arrivalDismiss.addEventListener('click', () => {
    clearArrivalCue();
    focusElement(canvasEl);
  });

  window.addEventListener('keydown', (e) => {
    if (preview?.open || e.key !== 'Escape' || !entered) return;
    if (document.pointerLockElement) return;
    if (activePanel === 'details') {
      e.preventDefault();
      closeDetailsAndReturn(returnStack.length > 0);
    } else if (activePanel === 'help' || activePanel === 'settings' || activePanel === 'about') {
      e.preventDefault();
      setPanel('more');
      focusElement(moreTitle);
    } else if (activePanel === 'more') {
      e.preventDefault();
      setPanel('none');
      focusElement(btnMore);
    } else if (activePanel === 'places') {
      e.preventDefault();
      setPanel('none');
      focusElement(btnPlaces);
    } else if (activePanel === 'cluster') {
      e.preventDefault();
      setPanel('none');
      focusElement(btnOverview);
    }
  });

  window.addEventListener('resize', () => {
    // Refit only the untouched arrival. Never restore a preview after the
    // visitor has started looking around. Leave other portrait visits alone.
    const portrait = isPortraitViewport();
    if (app && (gatePreviewActive || !portrait)) {
      const preview = portrait ? gatePreviewFov() : null;
      if (app.walk.getPreviewFov() !== preview) {
        app.walk.setPreviewFov(preview);
        if (!preview && previewBannerActive) clearArrivalCue();
      }
    }
    if (app && app.getMode() === 'overview') {
      app.setOverviewInsets(computeOverviewInsets());
      updateOverviewProjection();
    } else {
      hudHint.classList.toggle('hidden', !entered || activePanel !== 'none' || window.innerWidth <= 640);
    }
  });

  // Virtual touch joystick
  function updateStick(clientX: number, clientY: number) {
    if (!app || !app.walk.isEnabled()) return;
    const rect = touchStick.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxRadius) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }
    touchKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    app.walk.setTouchMove(dx / maxRadius, -dy / maxRadius);
  }

  touchStick.addEventListener('pointerdown', (e) => {
    if (!app?.walk.isEnabled()) return;
    stickId = e.pointerId;
    try {
      touchStick.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    updateStick(e.clientX, e.clientY);
  });
  touchStick.addEventListener('pointermove', (e) => {
    if (e.pointerId !== stickId) return;
    updateStick(e.clientX, e.clientY);
  });
  const resetStick = (e: PointerEvent) => {
    if (e.pointerId !== stickId) return;
    forceResetStick();
  };
  touchStick.addEventListener('pointerup', resetStick);
  touchStick.addEventListener('pointercancel', resetStick);
  touchStick.addEventListener('lostpointercapture', resetStick);

  // Sync preset radio initially
  const initRadio = root.querySelector<HTMLInputElement>(`input[name="vj-preset"][value="${savedPreset}"]`);
  if (initRadio) initRadio.checked = true;
  morePresetLabel.textContent = presetDisplayName(savedPreset);

  // Start inert behind entry dialog
  setBackgroundInert(true);

  return {
    setLoading: (label: string, fraction: number | null) => {
      entryOverlay.classList.remove('is-ready');
      weatherButtons.forEach((button) => {
        button.disabled = true;
      });
      currentRetry = null;
      entered = false;
      errorBox.hidden = true;
      entryOverlay.classList.remove('hidden');
      setBackgroundInert(true);
      progressLabel.textContent = label;
      if (fraction === null) {
        progressFill.classList.add('indeterminate');
        progressFill.style.width = '';
      } else {
        progressFill.classList.remove('indeterminate');
        progressFill.style.width = `${Math.round(Math.max(0, Math.min(1, fraction)) * 100)}%`;
      }
      enterBtn.disabled = true;
      enterBtn.textContent = 'Start at Main Gate';
      const stageKey = label.replace(/\(\d+%\)/, '').trim();
      if (stageKey !== lastProgressStage) {
        lastProgressStage = stageKey;
        announce(stageKey);
      }
      if (!entryDirOpen) focusElement(entryTitle);
    },
    setReady: () => {
      entryOverlay.classList.add('is-ready');
      currentRetry = null;
      syncWeather();
      errorBox.hidden = true;
      progressFill.classList.remove('indeterminate');
      progressFill.style.width = '100%';
      progressLabel.textContent = 'Ready to explore';
      enterBtn.disabled = false;
      enterBtn.textContent = 'Start at Main Gate';
      announce('Campus ready. Select Start at Main Gate or Find a place.');
      if (!entryDirOpen) focusElement(enterBtn);
    },
    setError: (message: string, onRetry: () => void) => {
      currentRetry = onRetry;
      weatherButtons.forEach(button => { button.disabled = true; });
      entered = false;
      entryOverlay.classList.remove('hidden');
      setBackgroundInert(true);
      errorBox.hidden = false;
      errorBox.textContent = message;
      progressFill.classList.remove('indeterminate');
      progressFill.style.width = '0%';
      progressLabel.textContent = '3D view paused.';
      enterBtn.disabled = false;
      enterBtn.textContent = 'Retry 3D';
      ensureFallbackRegisterLoaded();
      announce(`Error: ${message}`);
      if (!entryDirOpen) focusElement(enterBtn);
    },
    setContextLost: (lost: boolean, onReload: () => void) => {
      contextReloadFn = onReload;
      contextBanner.classList.toggle('hidden', !lost);
      if (lost) {
        announce('3D graphics paused after a display reset. You can reload or use Places.');
      }
    },
    attachApp: (nextApp: CampusSceneApp) => {
      app = nextApp;
      gatePreviewActive = true;
      // Frame the sign before the first title render, including on portrait phones.
      if (isPortraitViewport()) nextApp.walk.setPreviewFov(gatePreviewFov());
      if (savedPreset !== 'conservative') {
        nextApp.setQualityPreset(savedPreset);
      }
      const params = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search);
      if (params.get('pilot') === '1') {
        setPilotEnabled(true);
      } else {
        syncGateStudyUi();
      }
      // Default fresh visits to Enhanced daylight across the campus; honour saved choice or URL override.
      const savedStyle = readSavedVisualStyle();
      const useDaylight =
        params.get('classic') === '1'
          ? false
          : params.get('daylight') === '1'
            ? true
            : savedStyle !== 'classic';
      setDaylight(useDaylight, false);
      anchors = resolveAnchors(nextApp.campus, {
        collisionWorld: nextApp.collisionWorld,
        sampleGround: nextApp.sampleGround,
      });
      renderCategoryChips();
      renderPlacesList();
      if (entryDirOpen) renderEntryDirectory();
      syncControlsState();
    },
    refreshAnchors: () => {
      if (!app) return;
      anchors = resolveAnchors(app.campus, {
        collisionWorld: app.collisionWorld,
        sampleGround: app.sampleGround,
      });
      renderPlacesList();
      if (selectedId && activePanel === 'details') {
        const item = getDirectoryItems().find((x) => x.id === selectedId);
        if (item) populateDetailsCard(item);
      }
      if (activePanel === 'cluster' && activeClusterIds.length > 0) {
        openClusterList(activeClusterIds);
      }
      updateOverviewProjection();
    },
    updateOverviewProjection,
    updateFps: (fps: number | null, stateLabel = 'Paused (stationary)') => {
      fpsReadout.textContent = fps !== null ? `${fps} fps` : stateLabel;
      if (app && activePanel === 'settings') {
        const stats = app.getPerfStats();
        drawsReadout.textContent = `${stats.calls} calls`;
        trisReadout.textContent = stats.triangles.toLocaleString();
        idleReadout.textContent = String(stats.idleFramesSkipped);
      }
    },
    setPointerLocked: (locked: boolean) => {
      hudHint.textContent = locked
        ? 'Mouse look active · Press Esc to release · WASD / Arrows to walk'
        : 'WASD or arrows to walk   ·   Drag to look   ·   Shift to run';
    },
    updateDoor,
    onWalkInput: () => {
      gatePreviewActive = false;
      if (previewBannerActive) {
        clearArrivalCue();
        return;
      }
      if (arrivalOriginPose && app && !arrivalCue.classList.contains('hidden')) {
        const p = app.walk.getPose();
        if (Math.hypot(p.x - arrivalOriginPose.x, p.z - arrivalOriginPose.z) > 1.0) {
          clearArrivalCue();
        }
      }
    },
    getSelectedId: () => selectedId,
    getActivePanel: () => activePanel,
    visitAnchor,
    resetToG0,
    setMode,
    focusMapPlace,
    setPilotEnabled,
    setDaylightEnabled: (on: boolean) => setDaylight(on, true),
    syncGateStudyUi,
  };
}
