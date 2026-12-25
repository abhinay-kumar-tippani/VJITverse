import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  CampusOverrides,
  CampusRegister,
  CampusState,
  applyCampusOverrides,
  indexCampusRoots,
} from './campus';
import {
  CollisionWorld,
  GroundSampler,
  MIN_WALK_GROUND_Y,
  buildColliderDebugGroup,
  buildCollisionWorld,
  findNearestSafePosition,
  isPositionWalkable,
} from './collision';
import { LightingRig, QualityPreset, createLightingRig } from './lighting';
import { OverviewController, OverviewInsets, createOverviewController } from './overview';
import { EntrancePilotController, PilotStats, createEntrancePilot } from './pilot';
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
  setQualityPreset: (preset: QualityPreset) => void;
  setPilotEnabled: (enabled: boolean) => void;
  isPilotEnabled: () => boolean;
  getPilotStats: () => PilotStats;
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

export function getCampusAssetUrls() {
  const base = import.meta.env.BASE_URL || './';
  const normalized = base.endsWith('/') ? base : `${base}/`;
  return {
    glb: `${normalized}campus/VJITverse-Miniature.glb`,
    register: `${normalized}campus/r05.json`,
    overrides: `${normalized}campus/overrides.json`,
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
        reject(
          new Error(
            'The 3D tour couldn’t load. You can still look up places.'
          )
        );
      }
    );
  });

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

  // Collect terrain/walking surface meshes (BASE + PATH) for grounding raycasts
  const groundMeshes: THREE.Object3D[] = [];
  for (const id of ['BASE', 'PATH']) {
    const g = rootById.get(id);
    if (g) groundMeshes.push(g);
  }
  const raycaster = new THREE.Raycaster();
  const rayOrigin = new THREE.Vector3();
  const rayDir = new THREE.Vector3(0, -1, 0);

  const sampleGround: GroundSampler = (wx: number, wz: number): number | null => {
    if (groundMeshes.length === 0) return null;
    rayOrigin.set(wx, 12, wz);
    raycaster.set(rayOrigin, rayDir);
    const hits = raycaster.intersectObjects(groundMeshes, true);
    if (
      hits.length > 0 &&
      Number.isFinite(hits[0].point.y) &&
      hits[0].point.y >= MIN_WALK_GROUND_Y
    ) {
      return hits[0].point.y;
    }
    return null;
  };

  let collisionWorld = buildCollisionWorld(campus);
  const pilot: EntrancePilotController = createEntrancePilot(
    scene,
    renderer,
    lighting,
    campus,
    sampleGround
  );
  let debugOverlay: THREE.Group | null = null;
  let debugVisible = false;

  const walkCamera = new THREE.PerspectiveCamera(
    58,
    Math.max(1, canvas.clientWidth) / Math.max(1, canvas.clientHeight),
    0.2,
    900
  );
  const overview = createOverviewController();

  let mode: ViewMode = 'walk';
  let needsWalkRender = true;
  let needsOverviewRender = true;
  let disposed = false;
  let contextLost = false;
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

  const spawn = resolveSpawnPose(campus, { collisionWorld, sampleGround });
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

  const onResize = () => {
    resize();
    renderNow();
  };
  const onContextLost = (e: Event) => {
    e.preventDefault();
    contextLost = true;
    callbacks.onContextLost?.();
  };
  const onContextRestored = () => {
    contextLost = false;
    needsWalkRender = true;
    needsOverviewRender = true;
    callbacks.onContextRestored?.();
    renderNow();
  };
  window.addEventListener('resize', onResize);
  canvas.addEventListener('webglcontextlost', onContextLost);
  canvas.addEventListener('webglcontextrestored', onContextRestored);
  resize();

  function renderNow() {
    if (disposed || contextLost) return;
    const t0 = performance.now();
    if (mode === 'walk') {
      renderer.render(scene, walkCamera);
      lastRenderMs = performance.now() - t0;
      walkFramesRendered += 1;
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

  function loop(now: number) {
    if (disposed) return;
    rafId = requestAnimationFrame(loop);

    const dt = Math.max(0.0001, (now - lastTime) / 1000);
    lastTime = now;

    if (contextLost) return;

    if (mode === 'walk') {
      const moved = walk.update(dt);
      if (moved || needsWalkRender) {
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
    setQualityPreset: (preset: QualityPreset) => {
      lighting.setPreset(renderer, preset);
      resize();
      if (pilot.isEnabled()) {
        renderer.shadowMap.autoUpdate = false;
        renderer.shadowMap.needsUpdate = lighting.sun.castShadow;
      }
      needsWalkRender = true;
      needsOverviewRender = true;
      renderNow();
    },
    setPilotEnabled: (enabled: boolean) => {
      pilot.setEnabled(enabled);
      needsWalkRender = true;
      needsOverviewRender = true;
      renderNow();
    },
    isPilotEnabled: () => pilot.isEnabled(),
    getPilotStats: () => pilot.getStats(),
    applyOverridesAndRebuild: (raw: unknown): OverrideRebuildResult => {
      applyCampusOverrides(campus, raw);
      collisionWorld = buildCollisionWorld(campus);
      walk.setCollisionWorld(collisionWorld);
      rebuildDebugOverlay();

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
            recoveryMessage =
              sp.reason ?? 'Current position is blocked after the layout change.';
          }
        }
      }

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
      const sp = resolveSpawnPose(campus, { collisionWorld, sampleGround });
      if (!sp.valid) {
        return {
          ok: false,
          reason:
            sp.reason ??
            'Main Gate landing is currently blocked or off walkable ground.',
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
    visitPoint: (
      x: number,
      z: number,
      yaw: number,
      pitch = 0.08
    ): PoseActionResult => {
      if (!isPositionWalkable(collisionWorld, x, z, sampleGround)) {
        return {
          ok: false,
          reason:
            'That exterior approach is blocked or outside walkable ground.',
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
      window.removeEventListener('resize', onResize);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      pilot.dispose();
      walk.dispose();
      renderer.dispose();
    },
  };
}
