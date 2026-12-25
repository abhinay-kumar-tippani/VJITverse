import { ResolvedAnchor, resolveAnchors } from './anchors';
import { QualityPreset } from './lighting';
import { CampusSceneApp } from './scene';

export interface UIController {
  setLoading: (label: string, fraction: number | null) => void;
  setReady: () => void;
  setError: (message: string, onRetry: () => void) => void;
  attachApp: (app: CampusSceneApp) => void;
  refreshAnchors: () => void;
  updateFps: (fps: number) => void;
  setPointerLocked: (locked: boolean) => void;
  getSelectedId: () => string | null;
}

export function createUI(root: HTMLElement): UIController {
  let app: CampusSceneApp | null = null;
  let anchors: ResolvedAnchor[] = [];
  let selectedId: string | null = null;
  let entered = false;

  const isCoarsePointer =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(pointer: coarse)').matches ||
      'ontouchstart' in window);

  root.innerHTML = `
    <div id="live-region" class="sr-only" aria-live="polite" aria-atomic="true"></div>

    <div id="entry-overlay" class="overlay-backdrop" role="dialog" aria-modal="true" aria-labelledby="entry-title">
      <div class="entry-card">
        <p class="entry-eyebrow">Revision 05 · Exterior Prototype</p>
        <h1 id="entry-title" class="entry-title">VJITverse Campus Walkthrough</h1>
        <p class="entry-desc">
          Vidya Jyothi Institute of Technology, Hyderabad. Start outside Main Gate (G0), walk the avenue past A and B to the canteen and central lawn, or inspect overhead.
        </p>
        <div class="progress-track" aria-hidden="true">
          <div id="progress-fill" class="progress-fill"></div>
        </div>
        <p id="progress-label" class="progress-label">Preparing campus assets…</p>
        <div id="error-box" class="error-box" role="alert" hidden></div>
        <button id="enter-btn" class="btn-primary" type="button" disabled>Enter campus</button>
      </div>
    </div>

    <header class="hud-top" aria-label="Campus controls">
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
        <h2 class="panel-title">Campus Places</h2>
        <button id="places-close" class="panel-close" type="button" aria-label="Close places list">Close</button>
      </div>
      <div id="places-list" class="places-list" role="list"></div>
    </aside>

    <section id="info-card" class="info-card hidden" aria-live="polite" aria-label="Selected building details">
      <div class="panel-header">
        <h2 id="info-title" class="panel-title"></h2>
        <button id="info-close" class="panel-close" type="button" aria-label="Close building info">Close</button>
      </div>
      <p id="info-storeys" class="info-sub"></p>
      <p id="info-facilities" class="info-sub"></p>
      <p id="info-notes" class="info-sub"></p>
      <div class="info-actions">
        <button id="btn-visit" class="btn-primary" type="button">Visit exterior</button>
      </div>
    </section>

    <div id="settings-box" class="settings-box hidden" aria-label="Display and debug settings">
      <div class="panel-header">
        <strong>Display &amp; Debug</strong>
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
  const progressFill = el('progress-fill');
  const progressLabel = el('progress-label');
  const errorBox = el('error-box');
  const enterBtn = el<HTMLButtonElement>('enter-btn');

  const btnOverview = el<HTMLButtonElement>('btn-overview');
  const btnPlaces = el<HTMLButtonElement>('btn-places');
  const btnSettings = el<HTMLButtonElement>('btn-settings');
  const btnReset = el<HTMLButtonElement>('btn-reset');

  const overviewLayer = el('overview-layer');
  const overviewMarkers = el('overview-markers');
  const overviewPlayer = el('overview-player');

  const placesPanel = el('places-panel');
  const placesList = el('places-list');
  const placesClose = el<HTMLButtonElement>('places-close');

  const infoCard = el('info-card');
  const infoTitle = el('info-title');
  const infoStoreys = el('info-storeys');
  const infoFacilities = el('info-facilities');
  const infoNotes = el('info-notes');
  const infoClose = el<HTMLButtonElement>('info-close');
  const btnVisit = el<HTMLButtonElement>('btn-visit');

  const settingsBox = el('settings-box');
  const settingsClose = el<HTMLButtonElement>('settings-close');
  const selectPreset = el<HTMLSelectElement>('select-preset');
  const chkColliders = el<HTMLInputElement>('chk-colliders');
  const fpsReadout = el('fps-readout');
  const drawsReadout = el('draws-readout');

  const touchStick = el('touch-stick');
  const touchKnob = el('touch-knob');
  const hudHint = el('hud-hint');

  let currentRetry: (() => void) | null = null;

  function announce(msg: string) {
    liveRegion.textContent = msg;
  }

  function selectPlace(id: string | null) {
    selectedId = id;
    if (!id) {
      infoCard.classList.add('hidden');
      renderListsAndMarkers();
      return;
    }
    const anchor = anchors.find((a) => a.id === id);
    if (!anchor) return;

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

    if (anchor.approachWorldXZ) {
      btnVisit.disabled = false;
      btnVisit.textContent = 'Visit exterior';
    } else {
      btnVisit.disabled = true;
      btnVisit.textContent = 'No exterior jump (walkable from street)';
    }

    infoCard.classList.remove('hidden');
    if (window.innerWidth <= 640) {
      placesPanel.classList.add('hidden');
      btnPlaces.setAttribute('aria-expanded', 'false');
    }
    renderListsAndMarkers();
  }

  function updateOverviewProjection() {
    if (!app || app.getMode() !== 'overview') return;
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);

    const buttons = overviewMarkers.querySelectorAll<HTMLButtonElement>('.overview-marker');
    buttons.forEach((btn) => {
      const id = btn.dataset.id;
      const anchor = anchors.find((a) => a.id === id);
      if (!anchor) return;
      const pt = app!.overview.projectWorldXZ(
        anchor.labelWorldXZ[0],
        anchor.labelWorldXZ[1],
        width,
        height
      );
      btn.style.left = `${pt.x}px`;
      btn.style.top = `${pt.y}px`;
      btn.style.display = pt.visible ? 'block' : 'none';
    });

    const pose = app.walk.getPose();
    const pPt = app.overview.projectWorldXZ(pose.x, pose.z, width, height);
    const deg = app.overview.projectHeadingDeg(pose.yaw);
    overviewPlayer.style.left = `${pPt.x}px`;
    overviewPlayer.style.top = `${pPt.y}px`;
    overviewPlayer.style.transform = `translate(-50%, -50%) rotate(${deg}deg)`;
  }

  function renderListsAndMarkers() {
    // Places list
    placesList.innerHTML = '';
    for (const a of anchors) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `place-item${a.id === selectedId ? ' selected' : ''}`;
      btn.setAttribute('role', 'listitem');
      btn.innerHTML = `
        <span>
          <strong>${a.label}</strong>
          ${a.floorsIncludingGround ? `<br><span class="place-meta">${a.floorsIncludingGround} ${a.floorsIncludingGround === 1 ? 'storey' : 'storeys'}</span>` : ''}
        </span>
        <span class="place-id">${a.id}</span>
      `;
      btn.addEventListener('click', () => selectPlace(a.id));
      placesList.appendChild(btn);
    }

    // Overview projected markers
    overviewMarkers.innerHTML = '';
    for (const a of anchors) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `overview-marker${a.id === selectedId ? ' selected' : ''}`;
      btn.dataset.id = a.id;
      btn.textContent = a.id;
      btn.title = `${a.id} — ${a.label}`;
      btn.setAttribute('aria-label', `${a.id} ${a.label}`);
      btn.addEventListener('click', () => selectPlace(a.id));
      overviewMarkers.appendChild(btn);
    }

    updateOverviewProjection();
  }

  function syncModeUI() {
    if (!app) return;
    const isOverview = app.getMode() === 'overview';
    btnOverview.classList.toggle('active', isOverview);
    btnOverview.setAttribute('aria-pressed', String(isOverview));
    btnOverview.textContent = isOverview ? 'Back to walk' : 'Overview';
    overviewLayer.classList.toggle('hidden', !isOverview);
    if (isOverview) {
      touchStick.classList.remove('visible');
      updateOverviewProjection();
    } else if (entered && isCoarsePointer) {
      touchStick.classList.add('visible');
    }
  }

  // Event bindings
  enterBtn.addEventListener('click', () => {
    if (currentRetry) {
      currentRetry();
      return;
    }
    if (!app) return;
    entered = true;
    entryOverlay.classList.add('hidden');
    app.walk.setEnabled(true);
    if (isCoarsePointer) touchStick.classList.add('visible');
    announce('Entered campus at Main Gate G0 looking north.');
  });

  btnOverview.addEventListener('click', () => {
    if (!app || !entered) return;
    const next = app.getMode() === 'overview' ? 'walk' : 'overview';
    app.setMode(next);
    syncModeUI();
    announce(next === 'overview' ? 'Overhead map view active.' : 'Walk view restored.');
  });

  btnPlaces.addEventListener('click', () => {
    const willShow = placesPanel.classList.contains('hidden');
    placesPanel.classList.toggle('hidden', !willShow);
    btnPlaces.setAttribute('aria-expanded', String(willShow));
  });
  placesClose.addEventListener('click', () => {
    placesPanel.classList.add('hidden');
    btnPlaces.setAttribute('aria-expanded', 'false');
  });

  btnSettings.addEventListener('click', () => {
    const willShow = settingsBox.classList.contains('hidden');
    settingsBox.classList.toggle('hidden', !willShow);
    btnSettings.setAttribute('aria-expanded', String(willShow));
    if (willShow && app) {
      const s = app.getDrawCallStats();
      drawsReadout.textContent = `${s.calls} calls`;
    }
  });
  settingsClose.addEventListener('click', () => {
    settingsBox.classList.add('hidden');
    btnSettings.setAttribute('aria-expanded', 'false');
  });

  infoClose.addEventListener('click', () => selectPlace(null));

  btnVisit.addEventListener('click', () => {
    if (!app || !selectedId) return;
    const anchor = anchors.find((a) => a.id === selectedId);
    if (!anchor?.approachWorldXZ) return;
    app.visitPoint(anchor.approachWorldXZ[0], anchor.approachWorldXZ[1], anchor.approachYaw);
    syncModeUI();
    announce(`Moved to exterior approach of ${anchor.label}.`);
  });

  btnReset.addEventListener('click', () => {
    if (!app) return;
    app.resetToG0();
    syncModeUI();
    announce('Reset to Main Gate G0.');
  });

  selectPreset.addEventListener('change', () => {
    if (!app) return;
    app.setQualityPreset(selectPreset.value as QualityPreset);
  });

  chkColliders.addEventListener('change', () => {
    if (!app) return;
    app.setDebugColliders(chkColliders.checked);
  });

  window.addEventListener('resize', () => {
    updateOverviewProjection();
  });

  // Virtual touch joystick for mobile / narrow touch screens
  let stickId: number | null = null;
  const maxRadius = 32;

  function updateStick(clientX: number, clientY: number) {
    if (!app) return;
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
    stickId = e.pointerId;
    touchStick.setPointerCapture(e.pointerId);
    updateStick(e.clientX, e.clientY);
  });
  touchStick.addEventListener('pointermove', (e) => {
    if (e.pointerId !== stickId) return;
    updateStick(e.clientX, e.clientY);
  });
  const resetStick = (e: PointerEvent) => {
    if (e.pointerId !== stickId) return;
    stickId = null;
    touchKnob.style.transform = 'translate(-50%, -50%)';
    app?.walk.setTouchMove(0, 0);
  };
  touchStick.addEventListener('pointerup', resetStick);
  touchStick.addEventListener('pointercancel', resetStick);

  return {
    setLoading: (label: string, fraction: number | null) => {
      currentRetry = null;
      errorBox.hidden = true;
      entryOverlay.classList.remove('hidden');
      progressLabel.textContent = label;
      progressFill.style.width =
        fraction !== null ? `${Math.round(Math.max(0, Math.min(1, fraction)) * 100)}%` : '35%';
      enterBtn.disabled = true;
      enterBtn.textContent = 'Enter campus';
    },
    setReady: () => {
      currentRetry = null;
      errorBox.hidden = true;
      progressFill.style.width = '100%';
      progressLabel.textContent = 'Ready — 26 campus groups loaded.';
      enterBtn.disabled = false;
      enterBtn.textContent = 'Enter campus';
      announce('Campus ready. Activate Enter campus to start.');
    },
    setError: (message: string, onRetry: () => void) => {
      currentRetry = onRetry;
      entryOverlay.classList.remove('hidden');
      errorBox.hidden = false;
      errorBox.textContent = message;
      progressLabel.textContent = 'Load incomplete.';
      progressFill.style.width = '0%';
      enterBtn.disabled = false;
      enterBtn.textContent = 'Retry';
      announce(`Error: ${message}`);
    },
    attachApp: (nextApp: CampusSceneApp) => {
      app = nextApp;
      anchors = resolveAnchors(nextApp.campus);
      renderListsAndMarkers();
      syncModeUI();
      // Expose callback wiring for overview re-projection on demand
      const origSetMode = nextApp.setMode;
      nextApp.setMode = (m) => {
        origSetMode(m);
        syncModeUI();
      };
    },
    refreshAnchors: () => {
      if (!app) return;
      anchors = resolveAnchors(app.campus);
      if (selectedId) {
        selectPlace(selectedId);
      } else {
        renderListsAndMarkers();
      }
      updateOverviewProjection();
    },
    updateFps: (fps: number) => {
      fpsReadout.textContent = `${fps} fps`;
      if (app && !settingsBox.classList.contains('hidden')) {
        const s = app.getDrawCallStats();
        drawsReadout.textContent = `${s.calls} calls`;
      }
    },
    setPointerLocked: (locked: boolean) => {
      hudHint.textContent = locked
        ? 'Mouse look active · Press Esc to release pointer · WASD / Arrows to walk'
        : 'WASD / Arrows: walk · Q/E or drag: look · Double-click: mouse look (Esc releases)';
    },
    getSelectedId: () => selectedId,
  };
}
