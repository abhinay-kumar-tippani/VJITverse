import { loadInsignia } from './art/world/entrance';
import * as THREE from 'three';
import { readWeather, type Weather } from './art/world/atmosphere';
import { createCampusDaylight } from './art/campus-v1';
import { installCampusDetails } from './campus-details';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  CampusOverrides,
  CampusRegister,
  CampusState,
  applyCampusOverrides,
  indexCampusRoots,
  localToWorldXZ,
} from './campus';
import {
  CollisionWorld,
  GroundSampler,
  MIN_WALK_GROUND_Y,
  buildColliderDebugGroup,
  buildCollisionWorld,
  findNearestSafePosition,
  isPositionWalkable,
  recoverSafePose,
} from './collision';
import { LightingRig, QualityPreset, createLightingRig } from './lighting';
import { OverviewController, OverviewInsets, createOverviewController } from './overview';
import { EntrancePilotController, GateStudyState, PilotStats, createEntrancePilot } from './pilot';
import { BktPilotController, BktPilotStats, BktVariantState, createBktPilot } from './pilot-bkt';
import { createPlazaPilot, plazaTread } from './pilot-plaza';
import { WingsPilotController, WingsPilotStats, createWingsPilot } from './pilot-wings';
import { getCampusWorldBounds, resolveSpawnPose } from './anchors';
import { WalkController, createWalkController } from './walk';

export type ViewMode = 'walk' | 'overview';

export interface PoseActionResult {
  ok: boolean;
  reason?: string;
  usedFallback?: boolean;
}

export interface OverrideRebuildResult {
  groups: string[];
  recoveredFromUnsafePose: boolean;
  recoveryMessage?: string;
}

export interface PerfStats {
  walkFramesRendered: number;
  overviewFramesRendered: number;
  idleFramesSkipped: number;
  lastRenderMs: number;
  movingFps: number | null;
  isIdleSettled: boolean;
  calls: number;
  triangles: number;
}

export interface SceneCallbacks {
  onProgress?: (label: string, fraction: number | null) => void;
  onPointerLockChange?: (locked: boolean) => void;
  onFps?: (fps: number | null, stateLabel: string) => void;
  onWalkRender?: () => void;
  onOverviewRender?: () => void;
  onFirstMoveOrInput?: () => void;
  onContextLost?: () => void;
  onContextRestored?: () => void;
}

export interface CampusSceneApp {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  campus: CampusState;
  collisionWorld: CollisionWorld;
  sampleGround: GroundSampler;
  walk: WalkController;
  overview: OverviewController;
  lighting: LightingRig;
  getMode: () => ViewMode;
  setMode: (mode: ViewMode) => void;
  setOverviewInsets: (insets: OverviewInsets) => void;
  zoomOverview: (factor: number) => void;
  resetOverviewFit: () => void;
  panOverview: (dxPx: number, dyPx: number) => void;
  focusOverviewWorldXZ: (wx: number, wz: number, targetZoom?: number) => void;
  setDebugColliders: (visible: boolean) => void;
  setWeather: (value: Weather) => void;
  setActivity: (value: boolean) => void;
  getActivity: () => boolean;
  setArrivalEnabled: (value: boolean) => void;
  isArrivalEnabled: () => boolean;
  getDaylightStats: () => ReturnType<ReturnType<typeof createCampusDaylight>['getStats']> | null;
  setQualityPreset: (preset: QualityPreset) => void;
  setPilotEnabled: (enabled: boolean) => void;
  isPilotEnabled: () => boolean;
  setGateStudy: (patch: Partial<GateStudyState>) => GateStudyState;
  getGateStudy: () => GateStudyState;
  getPilotStats: () => PilotStats;
  setBktVariants: (patch: Partial<BktVariantState>) => BktVariantState;
  getBktVariants: () => BktVariantState;
  getBktStats: () => BktPilotStats;
  getWingsStats: () => WingsPilotStats;
  applyOverridesAndRebuild: (raw: unknown) => OverrideRebuildResult;
  resetToG0: () => PoseActionResult;
  visitPoint: (x: number, z: number, yaw: number, pitch?: number) => PoseActionResult;
  invalidate: () => void;
  renderNow: () => void;
  getDrawCallStats: () => { calls: number; triangles: number };
  getPerfStats: () => PerfStats;
  dispose: () => void;
}

export function isWebGLAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return !!(
      window.WebGLRenderingContext &&
      (canvas.getContext('webgl2') || canvas.getContext('webgl'))
    );
  } catch {
    return false;
  }
}

declare global {
  interface Window {
    __vjitLocalAssets?: { glb: string; register: string; overrides: string };
  }
}

export function getCampusAssetUrls() {
  if (typeof window !== 'undefined' && window.__vjitLocalAssets) return window.__vjitLocalAssets;
  const base = import.meta.env.BASE_URL || './';
  const normalized = base.endsWith('/') ? base : `${base}/`;
  return {
    glb: `${normalized}campus/VJITverse-Miniature.glb`,
    register: `${normalized}campus/r05.json`,
    overrides: `${normalized}campus/overrides.json`,
  };
}

/**
 * Atomically synchronize Entrance Pilot, Stage 08a BKT Pilot, and Stage 08b Wings Pilot enable state.
 * If the entrance pilot refuses deactivation (e.g., booth safe-pose recovery failed),
 * BKT, Wings and Plaza pilots stay enabled with all variants and gate studies intact.
 */
export function applyAtomicPilotToggle(
  requestedEnabled: boolean,
  pilot: Pick<EntrancePilotController, 'isEnabled' | 'setEnabled'>,
  bktPilot: Pick<BktPilotController, 'isEnabled' | 'setEnabled'>,
  wingsPilot?: Pick<WingsPilotController, 'isEnabled' | 'setEnabled'>,
  plazaPilot?: Pick<ReturnType<typeof createPlazaPilot>, 'setEnabled'>
): boolean {
  const prevEnabled = pilot.isEnabled();
  const ok = pilot.setEnabled(requestedEnabled);
  const actualEnabled = pilot.isEnabled();
  bktPilot.setEnabled(actualEnabled);
  wingsPilot?.setEnabled(actualEnabled);
  plazaPilot?.setEnabled(actualEnabled);
  if (!ok || actualEnabled !== requestedEnabled) {
    return false;
  }
  return prevEnabled !== actualEnabled || actualEnabled === requestedEnabled;
}

export const PILOT_GROUND_MAX_Y = 0.72;

// Direct placement must never land on top of a prop. Physical walking still
// samples the full obstacle height for step-up / drop checks.
export function canPlaceOutside(world: CollisionWorld, ground: GroundSampler, x: number, z: number, yaw: number, pitch: number) {
  return [x,z,yaw,pitch].every(Number.isFinite) &&
    isPositionWalkable(world, x, z, ground) &&
    (ground(x,z) ?? Infinity) <= PILOT_GROUND_MAX_Y;
}

/**
 * Collect pilot-scoped walkable basketball court surfaces (Ash apron, Pitch playing floor, Coral keys),
 * R7 east entrance step surfaces, Central Portico steps/podium (P Slate/Metal), and S/N entrance steps
 * (Gold bay Slate/Metal) — explicitly excluding hoops, backboards, canopies, planters, roofs, and walls.
 */
export function collectPilotGroundMeshes(
  rootById: Map<string, THREE.Object3D>
): THREE.Object3D[] {
  const pilotGroundMeshes: THREE.Object3D[] = [];
  for (const id of ['R5', 'R6']) {
    rootById.get(id)?.traverse(obj => {
      if (obj instanceof THREE.Mesh && plazaTread(obj)) pilotGroundMeshes.push(obj);
    });
  }
  const tRoot = rootById.get('T');
  if (tRoot) {
    tRoot.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || !(obj.material instanceof THREE.MeshStandardMaterial)) return;
      const mn = obj.material.name || '';
      if (mn.includes('Ash') || mn.includes('Pitch') || mn.includes('Coral')) {
        pilotGroundMeshes.push(obj);
      }
    });
  }
  const r7Root = rootById.get('R7');
  if (r7Root) {
    const r7Box = new THREE.Box3();
    const front = localToWorldXZ(r7Root, 19.4, 0)[0];
    r7Root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || !(obj.material instanceof THREE.MeshStandardMaterial)) return;
      const mn = obj.material.name || '';
      if (mn.includes('Slate') || mn.includes('Metal')) {
        r7Box.setFromObject(obj);
        if (r7Box.max.x > front && r7Box.min.y < 0.6) {
          // Tall canopy columns share Metal; pilotMaxY caps pilot hits so only step treads count.
          pilotGroundMeshes.push(obj);
        }
      }
    });
  }
  const pRoot = rootById.get('P');
  if (pRoot) {
    pRoot.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || !(obj.material instanceof THREE.MeshStandardMaterial)) return;
      const mn = obj.material.name || '';
      if (
        (obj.name.startsWith('P____Structure_2') && mn.includes('Slate')) ||
        (obj.name.startsWith('P____Structure_7') && mn.includes('Metal'))
      ) {
        pilotGroundMeshes.push(obj);
      }
    });
  }
  for (const id of ['S', 'N'] as const) {
    const wRoot = rootById.get(id);
    if (!wRoot) continue;
    wRoot.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || !(obj.material instanceof THREE.MeshStandardMaterial)) return;
      const mn = obj.material.name || '';
      if (
        obj.name.includes('Gold_bay_and_pair_of_roundels') &&
        ((obj.name.endsWith('_16') && mn.includes('Slate')) ||
          (obj.name.endsWith('_17') && mn.includes('Metal')))
      ) {
        pilotGroundMeshes.push(obj);
      }
    });
  }
  return pilotGroundMeshes;
}

/**
 * Production ground sampler preserving exact HEAD BASE/PATH semantics in all modes:
 * - Always queries BASE/PATH first with no upper height cap (retaining obstacles such as PATH pole at X=20.45, Z=-40).
 * - When Pilot is OFF, returns that baseline result unchanged.
 * - When Pilot is ON, preserves baseline hits above `pilotMaxY` and baseline void hits (`null`),
 *   otherwise takes the highest valid upward-facing walkable surface from baseline or pilot meshes <= `pilotMaxY`.
 */
export function createGroundSampler(
  baselineMeshes: THREE.Object3D[],
  pilotExtraMeshes: THREE.Object3D[],
  isPilotEnabled: () => boolean,
  getDynamicPilotMeshes?: () => THREE.Object3D[],
  pilotMaxY = PILOT_GROUND_MAX_Y
): GroundSampler {
  const raycaster = new THREE.Raycaster();
  const rayOrigin = new THREE.Vector3();
  const rayDir = new THREE.Vector3(0, -1, 0);
  const worldNormal = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();
  return (wx: number, wz: number): number | null => {
    let baseY: number | null = null;
    if (baselineMeshes.length > 0) {
      rayOrigin.set(wx, 12, wz);
      raycaster.set(rayOrigin, rayDir);
      const baseHits = raycaster.intersectObjects(baselineMeshes, true);
      if (baseHits.length > 0) {
        const hy = baseHits[0].point.y;
        if (Number.isFinite(hy) && hy >= MIN_WALK_GROUND_Y) {
          baseY = hy;
        } else {
          // Preserve baseline void/bevel drop rejection in all modes.
          return null;
        }
      }
    }
    if (!isPilotEnabled()) {
      return baseY;
    }
    // Never let pilot walkable meshes mask or discard an elevated baseline obstacle.
    if (baseY !== null && baseY > pilotMaxY) {
      return baseY;
    }
    const extra: THREE.Object3D[] = [...pilotExtraMeshes];
    if (getDynamicPilotMeshes) {
      extra.push(...getDynamicPilotMeshes());
    }
    if (extra.length === 0) return baseY;
    rayOrigin.set(wx, 12, wz);
    raycaster.set(rayOrigin, rayDir);
    const pilotHits = raycaster.intersectObjects(extra, true);
    let bestY = baseY;
    for (const hit of pilotHits) {
      const hy = hit.point.y;
      if (!Number.isFinite(hy) || hy < MIN_WALK_GROUND_Y || hy > pilotMaxY) continue;
      if (hit.face) {
        normalMatrix.getNormalMatrix(hit.object.matrixWorld);
        worldNormal.copy(hit.face.normal).applyMatrix3(normalMatrix).normalize();
        if (worldNormal.y <= 0.5) continue;
      }
      if (bestY === null || hy > bestY) bestY = hy;
    }
    return bestY;
  };
}

export async function createCampusSceneApp(
  canvas: HTMLCanvasElement,
  callbacks: SceneCallbacks = {}
): Promise<CampusSceneApp> {
  if (!isWebGLAvailable()) {
    throw new Error('WebGL is unavailable in this browser or device.');
  }

  const urls = getCampusAssetUrls();

  callbacks.onProgress?.('Checking campus register…', 0.05);
  const [regRes, ovRes] = await Promise.all([
    fetch(urls.register, { cache: 'no-store' }),
    fetch(urls.overrides, { cache: 'no-store' }),
  ]);

  if (!regRes.ok) {
    throw new Error('The campus register could not be loaded. Check your connection and try again.');
  }
  if (!ovRes.ok) {
    throw new Error('The campus layout settings could not be loaded. Check your connection and try again.');
  }

  const register = (await regRes.json()) as CampusRegister;
  const overrides = (await ovRes.json()) as CampusOverrides;

  callbacks.onProgress?.('Downloading campus model…', null);

  const signs = loadInsignia();
  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    const loader = new GLTFLoader();
    loader.load(
      urls.glb,
      (result) => resolve(result),
      (evt) => {
        if (evt.lengthComputable && evt.total > 0) {
          const frac = 0.1 + 0.78 * (evt.loaded / evt.total);
          callbacks.onProgress?.(
            `Downloading campus model (${Math.round((evt.loaded / evt.total) * 100)}%)…`,
            frac
          );
        } else {
          callbacks.onProgress?.('Downloading campus model…', null);
        }
      },
      () => {
        reject(new Error('The 3D tour couldn’t load. You can still look up places.'));
      }
    );
  });

  await signs;
  callbacks.onProgress?.('Preparing buildings & paths…', 0.92);

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'default',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;

  const scene = new THREE.Scene();
  const lighting = createLightingRig(scene, renderer, 'conservative');

  // Enable shadow flags only when user chooses Shadows preset; harmless when shadowMap is disabled
  gltf.scene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });
  scene.add(gltf.scene);

  const { rootById, baselineById } = indexCampusRoots(gltf.scene, register);
  const campus: CampusState = {
    register,
    rootById,
    baselineById,
    resolvedGroups: new Map(),
    appliedOverrides: { baseRevision: register.revision, groups: {} },
  };
  applyCampusOverrides(campus, overrides);

  // Collect terrain/walking surface meshes (BASE + PATH) for baseline grounding raycasts.
  const details = installCampusDetails(campus);
  scene.add(details.cover);
  const groundMeshes: THREE.Object3D[] = [...details.ground];
  for (const id of ['BASE', 'PATH']) {
    const g = rootById.get(id);
    if (g) groundMeshes.push(g);
  }
  const pilotGroundMeshes = collectPilotGroundMeshes(rootById);
  // Reviewed exterior details use the same ground and colliders in both modes.
  let bktPilotRef: BktPilotController | null = null;
  let wingsPilotRef: WingsPilotController | null = null;
  const sampleGround = createGroundSampler(
    groundMeshes,
    pilotGroundMeshes,
    () => true,
    () => [
      ...(bktPilotRef ? bktPilotRef.getWalkableSurfaces() : []),
      ...(wingsPilotRef ? wingsPilotRef.getWalkableSurfaces() : []),
    ]
  );

  let collisionWorld = buildCollisionWorld(campus);
  let activeBoothForwardM = 0;
  let debugOverlay: THREE.Group | null = null;
  let debugVisible = false;
  let walkRef: WalkController | null = null;
  function rebuildCollisionAndDebug() {
    collisionWorld = buildCollisionWorld(campus, {
      g0BoothForwardM: activeBoothForwardM,
      includeBktPilotColliders: true,
      includeWingsPilotColliders: true,
      includePlazaPilotColliders: true,
    });
    walkRef?.setCollisionWorld(collisionWorld);
    rebuildDebugOverlay();
  }
  const pilot: EntrancePilotController = createEntrancePilot(
    scene,
    renderer,
    lighting,
    campus,
    sampleGround,
    (boothForwardM) => {
      if (Math.abs(boothForwardM - activeBoothForwardM) < 1e-4) return true;
      const prevBoothM = activeBoothForwardM;
      activeBoothForwardM = boothForwardM;
      rebuildCollisionAndDebug();

      if (walkRef) {
        const cur = walkRef.getPose();
        const fallbackSpawn = resolveSpawnPose(campus, { collisionWorld, sampleGround });
        const rec = recoverSafePose(
          collisionWorld,
          cur.x,
          cur.z,
          cur.yaw,
          cur.pitch,
          sampleGround,
          fallbackSpawn
        );
        if (rec.status === 'failed') {
          // Revert collision world back to previous state if recovery fails.
          activeBoothForwardM = prevBoothM;
          rebuildCollisionAndDebug();
          return false;
        }
        if (rec.status === 'nearest' || rec.status === 'spawn') {
          walkRef.setPose(rec.x, rec.z, rec.yaw, rec.pitch);
        }
      }
      return true;
    }
  );
  const bktPilot: BktPilotController = createBktPilot(scene, campus);
  const plazaPilot = createPlazaPilot(campus);
  const wingsPilot: WingsPilotController = createWingsPilot(scene, campus);
  bktPilot.setEnabled(true);
  bktPilot.setVariants({ courtPaintVariant: true });
  wingsPilot.setEnabled(true);
  plazaPilot.setEnabled(true);
  campus.rootById.forEach((root) => root.updateWorldMatrix(true, true));
  rebuildCollisionAndDebug();
  bktPilotRef = bktPilot;
  wingsPilotRef = wingsPilot;

  const walkCamera = new THREE.PerspectiveCamera(
    58,
    Math.max(1, canvas.clientWidth) / Math.max(1, canvas.clientHeight),
    0.2,
    900
  );
  const overview = createOverviewController();

  const urlParams = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search);
  const arrivalStudyFlag = urlParams.get('arrivalStudy') !== '0';
  const prefersStill = window.matchMedia('(prefers-reduced-motion: reduce)');
  let activity = urlParams.get('life') !== '0' && !prefersStill.matches;
  let weather = readWeather(urlParams.get('weather'));
  const framingTrialFlag = urlParams.get('framingTrial') !== '0' && urlParams.get('classic') !== '1';
  // Keep one Enhanced walk pose across rotations. The lens fits the live
  // canvas during rendering, so rotating never moves or turns the visitor.
  const frameEntrance = framingTrialFlag && (arrivalStudyFlag || window.innerWidth > window.innerHeight);
  let arrival: ReturnType<typeof createCampusDaylight> | undefined;
  let mode: ViewMode = 'walk';
  let needsWalkRender = true;
  let needsOverviewRender = true;
  let disposed = false;
  let contextLost = false;
  const preparedModes = new Set<string>();
  let overviewInsets: OverviewInsets = { top: 68, bottom: 58, left: 12, right: 12 };

  let walkFramesRendered = 0;
  let overviewFramesRendered = 0;
  let idleFramesSkipped = 0;
  let lastRenderMs = 0;
  let movingFps: number | null = null;
  let lastIdleReported = false;

  const walk = createWalkController(
    walkCamera,
    canvas,
    collisionWorld,
    sampleGround,
    callbacks.onPointerLockChange,
    callbacks.onFirstMoveOrInput,
    () => {
      needsWalkRender = true;
    }
  );
  walkRef = walk;

  if (frameEntrance) {
    walk.setBaseFov(arrivalStudyFlag ? 70.4 : 76);
  }
  function resolveTrialOrDefaultSpawn() {
    const base = resolveSpawnPose(campus, { collisionWorld, sampleGround });
    const g0 = campus.rootById.get('G0');
    if (frameEntrance && g0) {
      const [tx, tz] = localToWorldXZ(g0, arrivalStudyFlag ? 1.26 : 0, 8.45);
      if (isPositionWalkable(collisionWorld, tx, tz, sampleGround)) {
        return { ...base, x: tx, z: tz, yaw: 0, pitch: arrivalStudyFlag ? 0.015 : 0.175, valid: true };
      }
    }
    return base;
  }
  const spawn = resolveTrialOrDefaultSpawn();
  if (spawn.valid) {
    walk.setPose(spawn.x, spawn.z, spawn.yaw, spawn.pitch);
  } else {
    const safe = findNearestSafePosition(collisionWorld, spawn.x, spawn.z, sampleGround);
    if (safe) walk.setPose(safe.x, safe.z, spawn.yaw, spawn.pitch);
  }

  function viewportSize() {
    return {
      width: Math.max(1, canvas.clientWidth || window.innerWidth),
      height: Math.max(1, canvas.clientHeight || window.innerHeight),
    };
  }

  function resize() {
    const { width, height } = viewportSize();
    renderer.setSize(width, height, false);
    walkCamera.aspect = width / height;
    walkCamera.updateProjectionMatrix();
    overview.fitBounds(getCampusWorldBounds(campus), width, height, overviewInsets);
    needsWalkRender = true;
    needsOverviewRender = true;
  }

  const renderSize = new THREE.Vector2();
  const onResize = () => {
    const { width, height } = viewportSize();
    renderer.getSize(renderSize);
    if (disposed || (renderSize.width === width && renderSize.height === height)) return;
    resize();
    renderNow();
  };
  const onContextLost = (e: Event) => {
    e.preventDefault();
    arrival?.suspend(true);
    contextLost = true;
    preparedModes.clear();
    callbacks.onContextLost?.();
  };
  const onContextRestored = () => {
    contextLost = false;
    needsWalkRender = true;
    needsOverviewRender = true;
    callbacks.onContextRestored?.();
    renderNow();
  };
  // Browser toolbars and fullscreen can resize the canvas independently of
  // orientation. Observe its CSS box, never the WebGL drawing buffer.
  const canvasObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(onResize);
  if (canvasObserver) canvasObserver.observe(canvas);
  else window.addEventListener('resize', onResize);
  canvas.addEventListener('webglcontextlost', onContextLost);
  canvas.addEventListener('webglcontextrestored', onContextRestored);
  resize();

  // Submit shader links together before drawing the first mesh. This lets
  // drivers compile in parallel instead of blocking once per new program.
  function prepareMode() {
    if (disposed || contextLost) return;
    const key = `${pilot.isEnabled()}:${lighting.sun.castShadow}`;
    if (preparedModes.has(key)) return;
    renderer.compile(scene, mode === 'walk' ? walkCamera : overview.camera);
    preparedModes.add(key);
  }

  function renderNow() {
    if (disposed || contextLost) return;
    if (mode === 'walk') {
      const p = walk.getPose();
      arrival?.sync(true, p.x, p.z);
    } else {
      arrival?.sync(false);
    }
    const t0 = performance.now();
    if (mode === 'walk') {
      if (arrival?.isEnabled()) arrival.render(walkCamera);
      else renderer.render(scene, walkCamera);
      lastRenderMs = performance.now() - t0;
      walkFramesRendered += 1;
      callbacks.onWalkRender?.();
      needsWalkRender = false;
    } else {
      renderer.render(scene, overview.camera);
      lastRenderMs = performance.now() - t0;
      overviewFramesRendered += 1;
      needsOverviewRender = false;
      callbacks.onOverviewRender?.();
    }
  }

  function rebuildDebugOverlay() {
    if (debugOverlay) {
      scene.remove(debugOverlay);
      debugOverlay.traverse((obj) => {
        if (obj instanceof THREE.LineLoop) {
          obj.geometry.dispose();
        }
      });
      debugOverlay = null;
    }
    if (debugVisible) {
      debugOverlay = buildColliderDebugGroup(collisionWorld);
      scene.add(debugOverlay);
    }
  }

  let rafId = 0;
  let lastTime = performance.now();
  let fpsAccum = 0;
  let fpsFrames = 0;

  let lastAmbient = 0;
  let slowFrames = 0;
  function loop(now: number) {
    if (disposed) return;
    rafId = requestAnimationFrame(loop);

    const dt = Math.max(0.0001, (now - lastTime) / 1000);
    lastTime = now;

    if (contextLost) return;

    if (mode === 'walk') {
      const moved = walk.update(dt);
      const animate = !!arrival?.animated() && walk.isEnabled() && !document.hidden && !prefersStill.matches;
      // Preserve the stationary pause on slow devices. Limit idle activity to
      // 24 Hz, and stop drawing when no one is in view or a menu is open.
      if (animate && dt > 0.14) slowFrames = Math.min(4, slowFrames + 1);
      if (animate && moved && dt < 0.06) slowFrames = Math.max(0, slowFrames - 1);
      const ambientFrame = animate && slowFrames < 3 && now - lastAmbient >= 1000 / 24;
      if (animate && (moved || slowFrames < 3)) arrival?.tick(Math.min(dt, 0.1));
      if (moved || needsWalkRender || ambientFrame) {
        lastAmbient = now;
        renderNow();
        fpsAccum += dt;
        fpsFrames += 1;
        lastIdleReported = false;
        if (fpsAccum >= 0.65) {
          movingFps = Math.round(fpsFrames / fpsAccum);
          callbacks.onFps?.(movingFps, 'active');
          fpsAccum = 0;
          fpsFrames = 0;
        }
      } else {
        idleFramesSkipped += 1;
        if (!lastIdleReported) {
          fpsAccum = 0;
          fpsFrames = 0;
          lastIdleReported = true;
          callbacks.onFps?.(null, 'Paused (stationary)');
        }
      }
    } else if (needsOverviewRender) {
      renderNow();
      callbacks.onFps?.(null, 'Paused (map view)');
    } else {
      idleFramesSkipped += 1;
      if (!lastIdleReported) {
        lastIdleReported = true;
        callbacks.onFps?.(null, 'Paused (map view)');
      }
    }
  }

  renderNow();
  rafId = requestAnimationFrame(loop);
  callbacks.onProgress?.('Campus ready', 1);

  return {
    renderer,
    scene,
    campus,
    get collisionWorld() {
      return collisionWorld;
    },
    sampleGround,
    walk,
    overview,
    lighting,
    getMode: () => mode,
    setMode: (next: ViewMode) => {
      if (mode === next) return;
      arrival?.suspend();
      mode = next;
      lastIdleReported = false;
      if (mode === 'overview') {
        walk.setEnabled(false);
        const { width, height } = viewportSize();
        overview.fitBounds(getCampusWorldBounds(campus), width, height, overviewInsets);
        needsOverviewRender = true;
        renderNow();
        callbacks.onFps?.(null, 'Paused (map view)');
      } else {
        walk.setEnabled(true);
        needsWalkRender = true;
        renderNow();
      }
    },
    setOverviewInsets: (insets: OverviewInsets) => {
      overviewInsets = insets;
      const { width, height } = viewportSize();
      overview.fitBounds(getCampusWorldBounds(campus), width, height, overviewInsets);
      if (mode === 'overview') {
        needsOverviewRender = true;
        renderNow();
      }
    },
    zoomOverview: (factor: number) => {
      overview.zoomBy(factor);
      if (mode === 'overview') {
        needsOverviewRender = true;
        renderNow();
      }
    },
    resetOverviewFit: () => {
      const { width, height } = viewportSize();
      overview.resetFit(width, height, overviewInsets);
      if (mode === 'overview') {
        needsOverviewRender = true;
        renderNow();
      }
    },
    panOverview: (dxPx: number, dyPx: number) => {
      const { width, height } = viewportSize();
      overview.panByScreen(dxPx, dyPx, width, height);
      if (mode === 'overview') {
        needsOverviewRender = true;
        renderNow();
      }
    },
    focusOverviewWorldXZ: (wx: number, wz: number, targetZoom = 2.6) => {
      overview.focusWorldXZ(wx, wz, targetZoom);
      if (mode === 'overview') {
        needsOverviewRender = true;
        renderNow();
      }
    },
    setDebugColliders: (visible: boolean) => {
      debugVisible = visible;
      rebuildDebugOverlay();
      needsWalkRender = true;
      needsOverviewRender = true;
      renderNow();
    },
    setActivity: (value) => {
      activity = value;
      arrival?.setActivity(activity);
      if (arrival?.isEnabled()) renderNow();
    },
    getActivity: () => activity,
    setWeather: (value) => {
      weather = value;
      arrival?.changeWeather(value);
      if (arrival?.isEnabled()) renderNow();
    },
    setArrivalEnabled: (value: boolean) => {
      if (value)
        arrival ??= createCampusDaylight(scene, renderer, campus, lighting, sampleGround, {
          arrivalStudy: arrivalStudyFlag,
          frameEntrance,
          weather,
        });
      arrival?.setActivity(activity);
      arrival?.set(value);
      needsWalkRender = true;
      needsOverviewRender = true;
      renderNow();
    },
    isArrivalEnabled: () => arrival?.isEnabled() ?? false,
    getDaylightStats: () => arrival?.getStats() ?? null,
    setQualityPreset: (preset: QualityPreset) => {
      arrival?.suspend();
      const prevRatio = renderer.getPixelRatio();
      lighting.setPreset(renderer, preset);
      if (Math.abs(renderer.getPixelRatio() - prevRatio) > 0.001) {
        resize();
      }
      if (pilot.isEnabled()) {
        renderer.shadowMap.autoUpdate = false;
        renderer.shadowMap.needsUpdate = lighting.sun.castShadow;
      }
      if (lighting.sun.castShadow) prepareMode();
      needsWalkRender = true;
      needsOverviewRender = true;
      renderNow();
    },
    setPilotEnabled: (enabled: boolean) => {
      arrival?.suspend(true);
      const ok = pilot.setEnabled(enabled);
      // An explicit historical paint comparison ends with the pilot.
      if (ok && !enabled) bktPilot.setVariants({ courtPaintVariant: true });
      if (ok) {
        if (enabled) prepareMode();
        rebuildCollisionAndDebug();
        const cur = walk.getPose();
        const fallbackSpawn = resolveSpawnPose(campus, { collisionWorld, sampleGround });
        const rec = recoverSafePose(
          collisionWorld,
          cur.x,
          cur.z,
          cur.yaw,
          cur.pitch,
          sampleGround,
          fallbackSpawn
        );
        if (rec.status === 'nearest' || rec.status === 'spawn') {
          walk.setPose(rec.x, rec.z, rec.yaw, rec.pitch);
        } else if (rec.status === 'unchanged') {
          // Re-seat camera eye Y immediately when court/step walkable surfaces activate or deactivate.
          walk.setPose(cur.x, cur.z, cur.yaw, cur.pitch);
        }
      }
      needsWalkRender = true;
      needsOverviewRender = true;
      renderNow();
    },
    isPilotEnabled: () => pilot.isEnabled(),
    setGateStudy: (patch: Partial<GateStudyState>) => {
      arrival?.suspend(true);
      const next = pilot.setGateStudy(patch);
      needsWalkRender = true;
      needsOverviewRender = true;
      renderNow();
      return next;
    },
    getGateStudy: () => pilot.getGateStudy(),
    getPilotStats: () => pilot.getStats(),
    setBktVariants: (patch: Partial<BktVariantState>) => {
      const next = bktPilot.setVariants(patch);
      // Re-seat camera eye Y smoothly when toggling courtPaintVariant while standing on T.
      const cur = walk.getPose();
      if (isPositionWalkable(collisionWorld, cur.x, cur.z, sampleGround)) {
        walk.setPose(cur.x, cur.z, cur.yaw, cur.pitch);
      }
      needsWalkRender = true;
      needsOverviewRender = true;
      renderNow();
      return next;
    },
    getBktVariants: () => bktPilot.getVariants(),
    getBktStats: () => bktPilot.getStats(),
    getWingsStats: () => wingsPilot.getStats(),
    applyOverridesAndRebuild: (raw: unknown): OverrideRebuildResult => {
      // A group-only diagnostic edit or reset must keep the deployed site plan.
      const edit = raw && typeof raw === 'object' && !Array.isArray(raw)
        ? { planScaleXZ: overrides.planScaleXZ, ...raw } : raw;
      arrival?.suspend(true);
      applyCampusOverrides(campus, edit);
      details.refreshCover();
      rebuildCollisionAndDebug();

      let recoveredFromUnsafePose = false;
      let recoveryMessage: string | undefined;
      const cur = walk.getPose();
      if (!isPositionWalkable(collisionWorld, cur.x, cur.z, sampleGround)) {
        const nearest = findNearestSafePosition(collisionWorld, cur.x, cur.z, sampleGround);
        if (nearest) {
          walk.setPose(nearest.x, nearest.z, cur.yaw, cur.pitch);
          recoveredFromUnsafePose = true;
          recoveryMessage = 'Moved to the nearest clear ground after the layout change.';
        } else {
          const sp = resolveSpawnPose(campus, { collisionWorld, sampleGround });
          if (sp.valid) {
            walk.setPose(sp.x, sp.z, sp.yaw, sp.pitch);
            recoveredFromUnsafePose = true;
            recoveryMessage = 'Returned to Main Gate after the layout change blocked your spot.';
          } else {
            recoveredFromUnsafePose = true;
            recoveryMessage = sp.reason ?? 'Current position is blocked after the layout change.';
          }
        }
      }

      if (!recoveredFromUnsafePose) walk.setPose(cur.x, cur.z, cur.yaw, cur.pitch);
      const { width, height } = viewportSize();
      overview.fitBounds(getCampusWorldBounds(campus), width, height, overviewInsets);
      needsWalkRender = true;
      needsOverviewRender = true;
      renderNow();
      return {
        groups: Array.from(campus.resolvedGroups.keys()),
        recoveredFromUnsafePose,
        recoveryMessage,
      };
    },
    resetToG0: (): PoseActionResult => {
      const sp = resolveTrialOrDefaultSpawn();
      if (!sp.valid) {
        return {
          ok: false,
          reason: sp.reason ?? 'Main Gate landing is currently blocked or off walkable ground.',
        };
      }
      const moved = walk.setPose(sp.x, sp.z, sp.yaw, sp.pitch);
      if (!moved) {
        return { ok: false, reason: 'Main Gate landing lacks walkable ground support.' };
      }
      mode = 'walk';
      needsWalkRender = true;
      needsOverviewRender = true;
      renderNow();
      return { ok: true, usedFallback: sp.usedFallback };
    },
    visitPoint: (x: number, z: number, yaw: number, pitch = 0.08): PoseActionResult => {
      if (!canPlaceOutside(collisionWorld, sampleGround, x, z, yaw, pitch)) {
        return {
          ok: false,
          reason: 'That exterior approach is blocked or outside walkable ground.',
        };
      }
      const moved = walk.setPose(x, z, yaw, pitch);
      if (!moved) {
        return { ok: false, reason: 'That spot lacks walkable ground support.' };
      }
      mode = 'walk';
      needsWalkRender = true;
      needsOverviewRender = true;
      renderNow();
      return { ok: true };
    },
    invalidate: () => {
      needsWalkRender = true;
      needsOverviewRender = true;
    },
    renderNow,
    getDrawCallStats: () => ({
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
    }),
    getPerfStats: () => ({
      walkFramesRendered,
      overviewFramesRendered,
      idleFramesSkipped,
      lastRenderMs: Number(lastRenderMs.toFixed(2)),
      movingFps,
      isIdleSettled: mode === 'walk' ? !needsWalkRender : !needsOverviewRender,
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
    }),
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      canvasObserver?.disconnect();
      window.removeEventListener('resize', onResize);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      arrival?.dispose();
      plazaPilot.dispose();
      wingsPilot.dispose();
      bktPilot.dispose();
      pilot.dispose();
      details.dispose();
      walk.dispose();
      renderer.dispose();
    },
  };
}
