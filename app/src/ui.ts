import { ResolvedAnchor, resolveAnchors } from './anchors';
import { QualityPreset } from './lighting';
import { CampusSceneApp } from './scene';

export type ActivePanel = 'none' | 'places' | 'details' | 'settings';

export interface UIController {
  setLoading: (label: string, fraction: number | null) => void;
  setReady: () => void;
  setError: (message: string, onRetry: () => void) => void;
  attachApp: (app: CampusSceneApp) => void;
  refreshAnchors: () => void;
  updateOverviewProjection: () => void;
  updateFps: (fps: number) => void;
  setPointerLocked: (locked: boolean) => void;
  onWalkInput: () => void;
  getSelectedId: () => string | null;
  getActivePanel: () => ActivePanel;
  visitAnchor: (id: string, gate?: 'boys' | 'girls') => { ok: boolean; reason?: string };
  resetToG0: () => { ok: boolean; reason?: string };
}

interface ReturnContext {
  from: 'places' | 'details' | 'marker' | 'header';
  placeId?: string;
  scrollTop?: number;
}

const PORTRAIT_ASPECT_THRESHOLD = 0.85;

export function createUI(root: HTMLElement): UIController {
  let app: CampusSceneApp | null = null;
  let anchors: ResolvedAnchor[] = [];
  let selectedId: string | null = null;
  let activePanel: ActivePanel = 'none';
  let entered = false;
  let arrivalTimer: number | null = null;
  let previewBannerActive = false;
  let returnStack: ReturnContext[] = [];
  let placeButtonById = new Map<string, HTMLButtonElement>();
  let markerButtonById = new Map<string, HTMLButtonElement>();
  let lastTriggerEl: HTMLElement | null = null;

  const isCoarsePointer =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(pointer: coarse)').matches ||
      'ontouchstart' in window);

  const canvasEl = document.getElementById('scene-canvas') as HTMLCanvasElement | null;

  root.innerHTML = `
    <div id="live-region" class="sr-only" aria-live="polite" aria-atomic="true"></div>

    <div id="entry-overlay" class="overlay-backdrop" role="dialog" aria-modal="true" aria-labelledby="entry-title">
      <div class="entry-card">
        <div id="entry-main-view">
          <p class="entry-eyebrow">Revision 05 · Exterior Prototype</p>
          <h1 id="entry-title" class="entry-title" tabindex="-1">VJITverse Campus Walkthrough</h1>
          <p class="entry-desc">
            Vidya Jyothi Institute of Technology, Hyderabad. Start outside Main Gate (G0), walk the avenue past A and B to the canteen and central lawn, or inspect overhead.
          </p>
          <div class="progress-track" aria-hidden="true">
            <div id="progress-fill" class="progress-fill"></div>
          </div>
          <p id="progress-label" class="progress-label">Preparing campus assets…</p>
          <div id="error-box" class="error-box" role="alert" hidden></div>
          <div class="entry-actions">
            <button id="enter-btn" class="btn-primary" type="button" disabled>Enter campus</button>
            <button id="entry-browse-btn" class="btn-secondary" type="button">Browse places</button>
          </div>
        </div>
        <div id="entry-directory-view" hidden>
          <div class="panel-header">
            <h2 id="entry-dir-title" class="panel-title" tabindex="-1">Campus places</h2>
            <button id="entry-dir-back" class="panel-close" type="button">Back</button>
          </div>
          <p id="entry-dir-status" class="info-sub">Loading campus list…</p>
          <ul id="entry-dir-list" class="places-list entry-dir-list"></ul>
        </div>
      </div>
    </div>

    <header id="hud-top" class="hud-top" aria-label="Campus controls">
      <div class="hud-group">
        <span class="hud-badge">VJITverse R05</span>
        <button id="btn-overview" class="hud-btn" type="button" aria-pressed="false">Overview</button>
        <button id="btn-places" class="hud-btn" type="button" aria-expanded="false" aria-controls="places-panel">Places</button>
        <button id="btn-settings" class="hud-btn" type="button" aria-expanded="false" aria-controls="settings-box">Display</button>
      </div>
      <div class="hud-group">
        <button id="btn-reset" class="hud-btn secondary" type="button">Reset to G0</button>
      </div>
    </header>

    <div id="overview-layer" class="overview-layer hidden" aria-label="Overhead campus markers">
      <div id="overview-markers"></div>
      <div id="overview-player" class="overview-player" title="Your position and heading" aria-hidden="true">
        <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
          <polygon points="22,12 4,4 8,12 4,20" fill="#facc15" stroke="#0f172a" stroke-width="2" />
        </svg>
      </div>
      <div class="overview-compass">North → · West ↑</div>
    </div>

    <aside id="places-panel" class="side-panel hidden" aria-label="Campus locations">
      <div class="panel-header">
        <h2 id="places-title" class="panel-title" tabindex="-1">Campus Places</h2>
        <button id="places-close" class="panel-close" type="button" aria-label="Close places list">Close</button>
      </div>
      <ul id="places-list" class="places-list"></ul>
    </aside>

    <section id="info-card" class="info-card hidden" aria-labelledby="info-title">
      <div class="panel-header">
        <div class="panel-header-left">
          <button id="info-back" class="panel-close" type="button" hidden>Back</button>
          <h2 id="info-title" class="panel-title" tabindex="-1"></h2>
        </div>
        <button id="info-close" class="panel-close" type="button" aria-label="Close building info">Close</button>
      </div>
      <p id="info-storeys" class="info-sub"></p>
      <p id="info-facilities" class="info-sub"></p>
      <p id="info-notes" class="info-sub"></p>
      <p id="info-reason" class="info-sub info-warning" hidden></p>
      <div id="info-actions" class="info-actions">
        <button id="btn-visit" class="btn-primary" type="button">Visit exterior</button>
      </div>
      <div id="info-alt-actions" class="info-alt-actions" hidden></div>
    </section>

    <div id="settings-box" class="settings-box hidden" aria-label="Display and debug settings">
      <div class="panel-header">
        <h2 id="settings-title" class="panel-title" tabindex="-1">Display &amp; Debug</h2>
        <button id="settings-close" class="panel-close" type="button" aria-label="Close display settings">Close</button>
      </div>
      <label class="settings-row">
        <span>Quality preset</span>
        <select id="select-preset" aria-label="Graphics quality preset">
          <option value="conservative" selected>Conservative (DPR 1)</option>
          <option value="balanced">Balanced (DPR 1.5)</option>
          <option value="shadows">Shadows (Sun map)</option>
        </select>
      </label>
      <label class="settings-row">
        <span>Show colliders</span>
        <input id="chk-colliders" type="checkbox" aria-label="Toggle collider debug outlines" />
      </label>
      <div class="settings-row">
        <span>Frame rate</span>
        <span id="fps-readout">-- fps</span>
      </div>
      <div class="settings-row">
        <span>Draw calls</span>
        <span id="draws-readout">--</span>
      </div>
    </div>

    <div id="arrival-cue" class="arrival-cue hidden" role="status" aria-live="polite">
      <span id="arrival-text"></span>
      <button id="arrival-action" class="arrival-btn" type="button" hidden>Walk view</button>
      <button id="arrival-dismiss" class="arrival-btn" type="button" aria-label="Dismiss arrival message">OK</button>
    </div>

    <div id="touch-stick" class="touch-stick" aria-label="Touch movement pad">
      <div id="touch-knob" class="touch-knob"></div>
    </div>

    <div id="hud-hint" class="hud-hint">
      WASD / Arrows: walk · Q/E or drag: look · Double-click: mouse look (Esc releases)
    </div>
  `;

  const el = <T extends HTMLElement>(id: string) =>
    root.querySelector(`#${id}`) as T;

  const liveRegion = el('live-region');
  const entryOverlay = el('entry-overlay');
  const entryMainView = el('entry-main-view');
  const entryTitle = el('entry-title');
  const entryBrowseBtn = el<HTMLButtonElement>('entry-browse-btn');
  const entryDirView = el('entry-directory-view');
  const entryDirTitle = el('entry-dir-title');
  const entryDirBack = el<HTMLButtonElement>('entry-dir-back');
  const entryDirStatus = el('entry-dir-status');
  const entryDirList = el('entry-dir-list');

  const progressFill = el('progress-fill');
  const progressLabel = el('progress-label');
  const errorBox = el('error-box');
  const enterBtn = el<HTMLButtonElement>('enter-btn');

  const hudTop = el('hud-top');
  const btnOverview = el<HTMLButtonElement>('btn-overview');
  const btnPlaces = el<HTMLButtonElement>('btn-places');
  const btnSettings = el<HTMLButtonElement>('btn-settings');
  const btnReset = el<HTMLButtonElement>('btn-reset');

  const overviewLayer = el('overview-layer');
  const overviewMarkers = el('overview-markers');
  const overviewPlayer = el('overview-player');

  const placesPanel = el('places-panel');
  const placesTitle = el('places-title');
  const placesList = el('places-list');
  const placesClose = el<HTMLButtonElement>('places-close');

  const infoCard = el('info-card');
  const infoBack = el<HTMLButtonElement>('info-back');
  const infoTitle = el('info-title');
  const infoStoreys = el('info-storeys');
  const infoFacilities = el('info-facilities');
  const infoNotes = el('info-notes');
  const infoReason = el('info-reason');
  const infoActions = el('info-actions');
  const infoAltActions = el('info-alt-actions');
  const infoClose = el<HTMLButtonElement>('info-close');
  const btnVisit = el<HTMLButtonElement>('btn-visit');

  const settingsBox = el('settings-box');
  const settingsTitle = el('settings-title');
  const settingsClose = el<HTMLButtonElement>('settings-close');
  const selectPreset = el<HTMLSelectElement>('select-preset');
  const chkColliders = el<HTMLInputElement>('chk-colliders');
  const fpsReadout = el('fps-readout');
  const drawsReadout = el('draws-readout');

  const arrivalCue = el('arrival-cue');
  const arrivalText = el('arrival-text');
  const arrivalAction = el<HTMLButtonElement>('arrival-action');
  const arrivalDismiss = el<HTMLButtonElement>('arrival-dismiss');

  const touchStick = el('touch-stick');
  const touchKnob = el('touch-knob');
  const hudHint = el('hud-hint');

  const backgroundElements: (HTMLElement | null)[] = [
    canvasEl,
    hudTop,
    overviewLayer,
    placesPanel,
    infoCard,
    settingsBox,
    arrivalCue,
    touchStick,
    hudHint,
  ];

  let currentRetry: (() => void) | null = null;
  let stickId: number | null = null;
  const maxRadius = 32;

  function announce(msg: string) {
    liveRegion.textContent = msg;
  }

  function isPortraitViewport(): boolean {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    return w / h < PORTRAIT_ASPECT_THRESHOLD;
  }

  function setBackgroundInert(inert: boolean) {
    for (const node of backgroundElements) {
      if (!node) continue;
      (node as HTMLElement & { inert: boolean }).inert = inert;
      if (inert) {
        node.setAttribute('aria-hidden', 'true');
      } else {
        node.removeAttribute('aria-hidden');
      }
    }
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
  }

  function showArrivalCue(msg: string, showWalkViewBtn = false) {
    clearArrivalCue();
    arrivalText.textContent = msg;
    arrivalAction.hidden = !showWalkViewBtn;
    previewBannerActive = showWalkViewBtn;
    arrivalCue.classList.remove('hidden');
    if (!showWalkViewBtn) {
      arrivalTimer = window.setTimeout(() => {
        arrivalCue.classList.add('hidden');
        arrivalTimer = null;
      }, 4200);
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

  function focusElement(target: HTMLElement | null) {
    if (!target) return;
    target.focus({ preventScroll: true });
  }

  function getEntryFocusable(): HTMLElement[] {
    return Array.from(
      entryOverlay.querySelectorAll<HTMLElement>(
        'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
      )
    ).filter((node) => !node.closest('[hidden]') && node.offsetParent !== null);
  }

  // Strictly trap Tab / Shift+Tab inside the entry modal while visible (UX-05).
  entryOverlay.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !entryDirView.hidden) {
      e.preventDefault();
      closeEntryDirectory();
      return;
    }
    if (e.key !== 'Tab') return;
    const focusables = getEntryFocusable();
    if (focusables.length === 0) {
      e.preventDefault();
      focusElement(entryDirView.hidden ? entryTitle : entryDirTitle);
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

  function renderEntryDirectory() {
    entryDirList.innerHTML = '';
    if (anchors.length > 0) {
      entryDirStatus.textContent = 'Exterior directory (read-only until entering 3D walk).';
      for (const a of anchors) {
        const li = document.createElement('li');
        li.className = 'entry-dir-item';
        const title = document.createElement('strong');
        title.textContent = `${a.id} — ${a.label}`;
        li.appendChild(title);
        const meta = document.createElement('span');
        meta.className = 'place-meta';
        meta.textContent =
          a.floorsIncludingGround !== undefined
            ? `${a.floorsIncludingGround} ${a.floorsIncludingGround === 1 ? 'storey' : 'storeys'} · ${a.facilitiesText}`
            : a.facilitiesText;
        li.appendChild(meta);
        entryDirList.appendChild(li);
      }
      return;
    }

    // Fallback when clicked before 3D loads or after a GLB/WebGL error: read lightweight register JSON.
    entryDirStatus.textContent = 'Loading campus register…';
    const base = import.meta.env.BASE_URL || './';
    const normalized = base.endsWith('/') ? base : `${base}/`;
    void fetch(`${normalized}campus/r05.json`, { cache: 'no-store' })
      .then((res) => {
        if (!res.ok) throw new Error('Unable to load campus list.');
        return res.json();
      })
      .then((reg: { groups?: Record<string, { label: string; floorsIncludingGround?: number; facilities?: { name: string; floorIndex: number; roomId: string | null }[] }> }) => {
        entryDirList.innerHTML = '';
        const groups = reg.groups ?? {};
        for (const [id, g] of Object.entries(groups)) {
          if (id === 'BASE' || id === 'PATH' || id === 'TREES') continue;
          const li = document.createElement('li');
          li.className = 'entry-dir-item';
          const title = document.createElement('strong');
          title.textContent = `${id} — ${g.label}`;
          li.appendChild(title);
          const meta = document.createElement('span');
          meta.className = 'place-meta';
          const fac = g.facilities?.length
            ? g.facilities.map((f) => `${f.name} (storey ${f.floorIndex + 1}, room pending)`).join('; ')
            : 'Exterior location';
          meta.textContent =
            g.floorsIncludingGround !== undefined
              ? `${g.floorsIncludingGround} ${g.floorsIncludingGround === 1 ? 'storey' : 'storeys'} · ${fac}`
              : fac;
          li.appendChild(meta);
          entryDirList.appendChild(li);
        }
        entryDirStatus.textContent = 'Exterior directory (3D tour unavailable or still loading).';
      })
      .catch(() => {
        entryDirStatus.textContent = 'Could not load campus place list. Check your connection and retry.';
      });
  }

  function openEntryDirectory() {
    entryMainView.hidden = true;
    entryDirView.hidden = false;
    renderEntryDirectory();
    focusElement(entryDirTitle);
  }

  function closeEntryDirectory() {
    entryDirView.hidden = true;
    entryMainView.hidden = false;
    focusElement(entryBrowseBtn);
  }

  function syncSelectionStates() {
    for (const [id, btn] of placeButtonById.entries()) {
      const sel = id === selectedId;
      btn.classList.toggle('selected', sel);
      btn.setAttribute('aria-pressed', String(sel));
      if (sel) {
        btn.setAttribute('aria-current', 'true');
      } else {
        btn.removeAttribute('aria-current');
      }
    }
    for (const [id, btn] of markerButtonById.entries()) {
      const sel = id === selectedId;
      btn.classList.toggle('selected', sel);
      btn.setAttribute('aria-pressed', String(sel));
    }
  }

  function syncControlsState() {
    const isOverview = app?.getMode() === 'overview';
    btnOverview.classList.toggle('active', Boolean(isOverview));
    btnOverview.setAttribute('aria-pressed', String(Boolean(isOverview)));
    btnOverview.textContent = isOverview ? 'Back to walk' : 'Overview';

    placesPanel.classList.toggle('hidden', activePanel !== 'places');
    btnPlaces.setAttribute('aria-expanded', String(activePanel === 'places'));

    infoCard.classList.toggle('hidden', activePanel !== 'details');

    settingsBox.classList.toggle('hidden', activePanel !== 'settings');
    btnSettings.setAttribute('aria-expanded', String(activePanel === 'settings'));

    overviewLayer.classList.toggle('hidden', !isOverview);

    // Pause keyboard, drag, and touch movement whenever any panel is open or not in walk mode (UX-06, UX-08).
    const walkActive = entered && Boolean(app) && !isOverview && activePanel === 'none';
    if (app) {
      app.walk.setEnabled(walkActive);
    }
    if (!walkActive) {
      forceResetStick();
    }
    touchStick.classList.toggle('visible', walkActive && isCoarsePointer);

    if (isOverview) {
      updateOverviewProjection();
    }
  }

  function setPanel(next: ActivePanel) {
    activePanel = next;
    syncControlsState();
  }

  function populateDetailsCard(anchor: ResolvedAnchor) {
    infoTitle.textContent = `${anchor.id} — ${anchor.label}`;
    if (anchor.floorsIncludingGround !== undefined) {
      infoStoreys.textContent = `Storeys: ${anchor.floorsIncludingGround} (including ground, storey 1 / index 0)`;
    } else if (anchor.deckFloorIndices && anchor.deckFloorIndices.length > 0) {
      const ordinals = anchor.deckFloorIndices.map((i) => i + 1).join(' & ');
      infoStoreys.textContent = `Upper bridge decks: storeys ${ordinals} only (indices ${anchor.deckFloorIndices.join(', ')}). Ground open.`;
    } else {
      infoStoreys.textContent = `Category: ${anchor.category}`;
    }

    infoFacilities.textContent = `Facilities: ${anchor.facilitiesText}`;
    infoNotes.textContent = anchor.notes ?? '';
    infoNotes.style.display = anchor.notes ? 'block' : 'none';

    infoAltActions.innerHTML = '';
    infoAltActions.hidden = true;
    infoReason.hidden = true;
    infoReason.textContent = '';

    // UX-04: HG presents a two-gate chooser instead of jumping onto the center masonry wall.
    if (anchor.gateChoices && anchor.gateChoices.length > 0) {
      infoActions.hidden = true;
      infoAltActions.hidden = false;
      anchor.gateChoices.forEach((choice, idx) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = idx === 0 ? 'btn-primary' : 'btn-secondary';
        b.textContent = choice.label;
        b.disabled = !choice.approachValid;
        if (!choice.approachValid && choice.approachDisabledReason) {
          b.title = choice.approachDisabledReason;
        }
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

    // UX-04 / UX-13: Supporting items HS and R3 link directly to the Hostel gates chooser.
    if (anchor.relatedPlaceId) {
      const related = anchors.find((a) => a.id === anchor.relatedPlaceId);
      infoActions.hidden = false;
      btnVisit.disabled = !related;
      btnVisit.textContent = 'Choose hostel gate';
      btnVisit.dataset.mode = 'related';
      btnVisit.dataset.relatedId = anchor.relatedPlaceId;
      return;
    }

    infoActions.hidden = false;
    delete btnVisit.dataset.mode;
    delete btnVisit.dataset.relatedId;

    if (anchor.approachWorldXZ && anchor.approachValid) {
      btnVisit.disabled = false;
      btnVisit.textContent = 'Visit exterior';
    } else {
      btnVisit.disabled = true;
      btnVisit.textContent = 'Visit unavailable';
      infoReason.textContent =
        anchor.approachDisabledReason ??
        'No exterior jump is defined for this entry.';
      infoReason.hidden = false;
    }
  }

  function openPlaceDetails(id: string, origin: ReturnContext) {
    const anchor = anchors.find((a) => a.id === id);
    if (!anchor) return;
    selectedId = id;
    returnStack.push(origin);
    infoBack.hidden = origin.from === 'header';
    populateDetailsCard(anchor);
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
          placesList.scrollTop = ctx.scrollTop;
        }
        const originBtn = ctx.placeId ? placeButtonById.get(ctx.placeId) : null;
        focusElement(originBtn ?? placesTitle);
        return;
      }
      if (ctx.from === 'details' && ctx.placeId) {
        const prevAnchor = anchors.find((a) => a.id === ctx.placeId);
        if (prevAnchor) {
          selectedId = prevAnchor.id;
          infoBack.hidden = returnStack.length === 0;
          populateDetailsCard(prevAnchor);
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
    const anchor = anchors.find((a) => a.id === id);
    if (!anchor) return { ok: false, reason: `Unknown place "${id}".` };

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
      anchor.label,
      anchor.portraitPreviewFov
    );
  }

  function resetToG0(): { ok: boolean; reason?: string } {
    if (!app) return { ok: false, reason: 'Campus scene is not loaded yet.' };
    if (!entered) return { ok: false, reason: 'Enter campus first.' };
    const res = app.resetToG0();
    if (!res.ok) {
      const msg = res.reason ?? 'Unable to reset to Main Gate right now.';
      showArrivalCue(msg, false);
      announce(msg);
      return res;
    }

    selectedId = null;
    returnStack = [];
    syncSelectionStates();
    setPanel('none');

    const g0 = anchors.find((a) => a.id === 'G0');
    const widened = applyPreviewFovIfPortrait(g0?.portraitPreviewFov);
    const msg = res.usedFallback
      ? 'You’re near Main Gate (adjusted to clear ground)'
      : widened
        ? 'Main Gate · Wide title preview'
        : 'You’re at Main Gate';
    showArrivalCue(msg, widened);
    announce(msg);
    focusElement(canvasEl);
    return res;
  }

  function updateOverviewProjection() {
    if (!app || app.getMode() !== 'overview') return;
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);

    for (const [id, btn] of markerButtonById.entries()) {
      const anchor = anchors.find((a) => a.id === id);
      if (!anchor) continue;
      const pt = app.overview.projectWorldXZ(
        anchor.labelWorldXZ[0],
        anchor.labelWorldXZ[1],
        width,
        height
      );
      btn.style.left = `${pt.x}px`;
      btn.style.top = `${pt.y}px`;
      btn.style.display = pt.visible ? 'block' : 'none';
    }

    const pose = app.walk.getPose();
    const pPt = app.overview.projectWorldXZ(pose.x, pose.z, width, height);
    const deg = app.overview.projectHeadingDeg(pose.yaw);
    overviewPlayer.style.left = `${pPt.x}px`;
    overviewPlayer.style.top = `${pPt.y}px`;
    overviewPlayer.style.transform = `translate(-50%, -50%) rotate(${deg}deg)`;
  }

  function buildListsAndMarkers() {
    // Build list elements ONCE using native <li><button> and textContent (UX-07, UX-29).
    const prevScroll = placesList.scrollTop;
    placesList.innerHTML = '';
    placeButtonById = new Map();
    for (const a of anchors) {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'place-item';
      btn.dataset.id = a.id;

      const textCol = document.createElement('span');
      const strong = document.createElement('strong');
      strong.textContent = a.label;
      textCol.appendChild(strong);
      if (a.floorsIncludingGround !== undefined) {
        textCol.appendChild(document.createElement('br'));
        const meta = document.createElement('span');
        meta.className = 'place-meta';
        meta.textContent = `${a.floorsIncludingGround} ${a.floorsIncludingGround === 1 ? 'storey' : 'storeys'}`;
        textCol.appendChild(meta);
      }

      const idSpan = document.createElement('span');
      idSpan.className = 'place-id';
      idSpan.textContent = a.id;

      btn.appendChild(textCol);
      btn.appendChild(idSpan);
      btn.addEventListener('click', () => {
        openPlaceDetails(a.id, {
          from: 'places',
          placeId: a.id,
          scrollTop: placesList.scrollTop,
        });
      });

      li.appendChild(btn);
      placesList.appendChild(li);
      placeButtonById.set(a.id, btn);
    }
    placesList.scrollTop = prevScroll;

    overviewMarkers.innerHTML = '';
    markerButtonById = new Map();
    for (const a of anchors) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'overview-marker';
      btn.dataset.id = a.id;
      btn.textContent = a.id;
      btn.title = `${a.id} — ${a.label}`;
      btn.setAttribute('aria-label', `${a.id} ${a.label}`);
      btn.addEventListener('click', () => {
        openPlaceDetails(a.id, { from: 'marker', placeId: a.id });
      });
      overviewMarkers.appendChild(btn);
      markerButtonById.set(a.id, btn);
    }

    syncSelectionStates();
    updateOverviewProjection();
  }

  // Event bindings
  entryBrowseBtn.addEventListener('click', openEntryDirectory);
  entryDirBack.addEventListener('click', closeEntryDirectory);

  enterBtn.addEventListener('click', () => {
    if (currentRetry) {
      currentRetry();
      return;
    }
    if (!app) return;
    entered = true;
    entryOverlay.classList.add('hidden');
    entryDirView.hidden = true;
    entryMainView.hidden = false;
    setBackgroundInert(false);

    selectedId = null;
    returnStack = [];
    syncSelectionStates();
    setPanel('none');

    const g0 = anchors.find((a) => a.id === 'G0');
    const widened = applyPreviewFovIfPortrait(g0?.portraitPreviewFov);
    const msg = 'Entered at Main Gate looking north.';
    if (widened) {
      showArrivalCue('Main Gate · Wide title preview', true);
    } else {
      showArrivalCue('You’re at Main Gate', false);
    }
    announce(msg);
    focusElement(canvasEl);
  });

  btnOverview.addEventListener('click', () => {
    if (!app || !entered) return;
    const next = app.getMode() === 'overview' ? 'walk' : 'overview';
    selectedId = null;
    returnStack = [];
    syncSelectionStates();
    clearArrivalCue();
    app.setMode(next);
    setPanel('none');
    if (next === 'overview') {
      announce('Overhead map view active.');
      focusElement(btnOverview);
    } else {
      announce('Walk view restored.');
      focusElement(canvasEl);
    }
  });

  btnPlaces.addEventListener('click', () => {
    lastTriggerEl = btnPlaces;
    if (activePanel === 'places') {
      setPanel('none');
      focusElement(btnPlaces);
      return;
    }
    clearArrivalCue();
    setPanel('places');
    focusElement(placesTitle);
  });

  placesClose.addEventListener('click', () => {
    setPanel('none');
    focusElement(btnPlaces);
  });

  btnSettings.addEventListener('click', () => {
    lastTriggerEl = btnSettings;
    if (activePanel === 'settings') {
      setPanel('none');
      focusElement(btnSettings);
      return;
    }
    clearArrivalCue();
    setPanel('settings');
    if (app) {
      const s = app.getDrawCallStats();
      drawsReadout.textContent = `${s.calls} calls`;
    }
    focusElement(settingsTitle);
  });

  settingsClose.addEventListener('click', () => {
    setPanel('none');
    focusElement(btnSettings);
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

  btnReset.addEventListener('click', () => {
    resetToG0();
  });

  arrivalAction.addEventListener('click', () => {
    if (!app) return;
    app.walk.setPreviewFov(null);
    app.renderNow();
    clearArrivalCue();
    focusElement(canvasEl);
  });

  arrivalDismiss.addEventListener('click', () => {
    clearArrivalCue();
    focusElement(canvasEl);
  });

  selectPreset.addEventListener('change', () => {
    if (!app) return;
    app.setQualityPreset(selectPreset.value as QualityPreset);
  });

  chkColliders.addEventListener('change', () => {
    if (!app) return;
    app.setDebugColliders(chkColliders.checked);
  });

  // Escape key closes the topmost open panel (unless pointer lock is active — browser handles that first).
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !entered) return;
    if (document.pointerLockElement) return;
    if (activePanel === 'details') {
      e.preventDefault();
      closeDetailsAndReturn(returnStack.length > 0);
    } else if (activePanel === 'places') {
      e.preventDefault();
      setPanel('none');
      focusElement(btnPlaces);
    } else if (activePanel === 'settings') {
      e.preventDefault();
      setPanel('none');
      focusElement(btnSettings);
    }
  });

  window.addEventListener('resize', () => {
    updateOverviewProjection();
  });

  // Virtual touch joystick for mobile / narrow touch screens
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

  // Start with inert background while entry dialog is shown.
  setBackgroundInert(true);

  return {
    setLoading: (label: string, fraction: number | null) => {
      currentRetry = null;
      entered = false;
      errorBox.hidden = true;
      entryDirView.hidden = true;
      entryMainView.hidden = false;
      entryOverlay.classList.remove('hidden');
      setBackgroundInert(true);
      progressLabel.textContent = label;
      progressFill.style.width =
        fraction !== null ? `${Math.round(Math.max(0, Math.min(1, fraction)) * 100)}%` : '35%';
      enterBtn.disabled = true;
      enterBtn.textContent = 'Enter campus';
      focusElement(entryTitle);
    },
    setReady: () => {
      currentRetry = null;
      errorBox.hidden = true;
      progressFill.style.width = '100%';
      progressLabel.textContent = 'Ready — 26 campus groups loaded.';
      enterBtn.disabled = false;
      enterBtn.textContent = 'Enter campus';
      announce('Campus ready. Activate Enter campus to start.');
      if (entryDirView.hidden) {
        focusElement(enterBtn);
      }
    },
    setError: (message: string, onRetry: () => void) => {
      currentRetry = onRetry;
      entered = false;
      entryOverlay.classList.remove('hidden');
      setBackgroundInert(true);
      errorBox.hidden = false;
      errorBox.textContent = message;
      progressLabel.textContent = 'Load incomplete.';
      progressFill.style.width = '0%';
      enterBtn.disabled = false;
      enterBtn.textContent = 'Retry';
      announce(`Error: ${message}`);
      if (entryDirView.hidden) {
        focusElement(enterBtn);
      }
    },
    attachApp: (nextApp: CampusSceneApp) => {
      app = nextApp;
      anchors = resolveAnchors(nextApp.campus, {
        collisionWorld: nextApp.collisionWorld,
        sampleGround: nextApp.sampleGround,
      });
      buildListsAndMarkers();
      syncControlsState();
      const origSetMode = nextApp.setMode;
      nextApp.setMode = (m) => {
        origSetMode(m);
        syncControlsState();
      };
    },
    refreshAnchors: () => {
      if (!app) return;
      anchors = resolveAnchors(app.campus, {
        collisionWorld: app.collisionWorld,
        sampleGround: app.sampleGround,
      });
      buildListsAndMarkers();
      if (selectedId && activePanel === 'details') {
        const anchor = anchors.find((a) => a.id === selectedId);
        if (anchor) populateDetailsCard(anchor);
      }
      updateOverviewProjection();
    },
    updateOverviewProjection,
    updateFps: (fps: number) => {
      fpsReadout.textContent = `${fps} fps`;
      if (app && activePanel === 'settings') {
        const s = app.getDrawCallStats();
        drawsReadout.textContent = `${s.calls} calls`;
      }
    },
    setPointerLocked: (locked: boolean) => {
      hudHint.textContent = locked
        ? 'Mouse look active · Press Esc to release pointer · WASD / Arrows to walk'
        : 'WASD / Arrows: walk · Q/E or drag: look · Double-click: mouse look (Esc releases)';
    },
    onWalkInput: () => {
      if (previewBannerActive || !arrivalCue.classList.contains('hidden')) {
        clearArrivalCue();
      }
    },
    getSelectedId: () => selectedId,
    getActivePanel: () => activePanel,
    visitAnchor,
    resetToG0,
  };
}
