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
import { OverviewController, createOverviewController } from './overview';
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

export interface SceneCallbacks {
  onProgress?: (label: string, fraction: number | null) => void;
  onPointerLockChange?: (locked: boolean) => void;
  onFps?: (fps: number) => void;
  onOverviewRender?: () => void;
  onFirstMoveOrInput?: () => void;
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
  setDebugColliders: (visible: boolean) => void;
  setQualityPreset: (preset: QualityPreset) => void;
  applyOverridesAndRebuild: (raw: unknown) => OverrideRebuildResult;
  resetToG0: () => PoseActionResult;
  visitPoint: (x: number, z: number, yaw: number, pitch?: number) => PoseActionResult;
  renderNow: () => void;
  getDrawCallStats: () => { calls: number; triangles: number };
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

  callbacks.onProgress?.('Loading campus register…', 0.05);
  const [regRes, ovRes] = await Promise.all([
    fetch(urls.register, { cache: 'no-store' }),
    fetch(urls.overrides, { cache: 'no-store' }),
  ]);

  if (!regRes.ok) {
    throw new Error(`Failed to fetch campus register (${regRes.status}).`);
  }
  if (!ovRes.ok) {
    throw new Error(`Failed to fetch campus overrides (${ovRes.status}).`);
  }

  const register = (await regRes.json()) as CampusRegister;
  const overrides = (await ovRes.json()) as CampusOverrides;

  callbacks.onProgress?.('Loading Revision 05 3D model…', 0.12);

  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    const loader = new GLTFLoader();
    loader.load(
      urls.glb,
      (result) => resolve(result),
      (evt) => {
        if (evt.lengthComputable && evt.total > 0) {
          const frac = 0.12 + 0.78 * (evt.loaded / evt.total);
          callbacks.onProgress?.(
            `Loading 3D model (${Math.round((evt.loaded / evt.total) * 100)}%)…`,
            frac
          );
        } else {
          callbacks.onProgress?.('Loading 3D model…', null);
        }
      },
      (err) => {
        reject(
          new Error(
            `Failed to load or parse VJITverse-Miniature.glb: ${
              err instanceof Error ? err.message : String(err)
            }`
          )
        );
      }
    );
  });

  callbacks.onProgress?.('Indexing campus Map IDs…', 0.92);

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
  let debugOverlay: THREE.Group | null = null;
  let debugVisible = false;

  const walkCamera = new THREE.PerspectiveCamera(
    58,
    Math.max(1, canvas.clientWidth) / Math.max(1, canvas.clientHeight),
    0.2,
    900
  );
  const overview = createOverviewController();

  const walk = createWalkController(
    walkCamera,
    canvas,
    collisionWorld,
    sampleGround,
    callbacks.onPointerLockChange,
    callbacks.onFirstMoveOrInput
  );

  const spawn = resolveSpawnPose(campus, { collisionWorld, sampleGround });
  if (spawn.valid) {
    walk.setPose(spawn.x, spawn.z, spawn.yaw, spawn.pitch);
  } else {
    const safe = findNearestSafePosition(collisionWorld, spawn.x, spawn.z, sampleGround);
    if (safe) walk.setPose(safe.x, safe.z, spawn.yaw, spawn.pitch);
  }

  let mode: ViewMode = 'walk';
  let needsOverviewRender = true;
  let disposed = false;

  function resize() {
    const width = Math.max(1, canvas.clientWidth || window.innerWidth);
    const height = Math.max(1, canvas.clientHeight || window.innerHeight);
    renderer.setSize(width, height, false);
    walkCamera.aspect = width / height;
    walkCamera.updateProjectionMatrix();
    overview.fitBounds(getCampusWorldBounds(campus), width, height);
    needsOverviewRender = true;
  }

  const onResize = () => {
    resize();
    if (mode === 'overview') renderNow();
  };
  window.addEventListener('resize', onResize);
  resize();

  function renderNow() {
    if (disposed) return;
    if (mode === 'walk') {
      renderer.render(scene, walkCamera);
    } else {
      renderer.render(scene, overview.camera);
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

    const dt = (now - lastTime) / 1000;
    lastTime = now;

    if (mode === 'walk') {
      walk.update(dt);
      renderer.render(scene, walkCamera);
      fpsAccum += dt;
      fpsFrames += 1;
      if (fpsAccum >= 0.75) {
        callbacks.onFps?.(Math.round(fpsFrames / fpsAccum));
        fpsAccum = 0;
        fpsFrames = 0;
      }
    } else if (needsOverviewRender) {
      renderer.render(scene, overview.camera);
      needsOverviewRender = false;
      callbacks.onOverviewRender?.();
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
      if (mode === 'overview') {
        walk.setEnabled(false);
        const width = Math.max(1, canvas.clientWidth || window.innerWidth);
        const height = Math.max(1, canvas.clientHeight || window.innerHeight);
        overview.fitBounds(getCampusWorldBounds(campus), width, height);
        needsOverviewRender = true;
        renderNow();
      } else {
        walk.setEnabled(true);
        renderNow();
      }
    },
    setDebugColliders: (visible: boolean) => {
      debugVisible = visible;
      rebuildDebugOverlay();
      needsOverviewRender = true;
      renderNow();
    },
    setQualityPreset: (preset: QualityPreset) => {
      lighting.setPreset(renderer, preset);
      resize();
      needsOverviewRender = true;
      renderNow();
    },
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

      const width = Math.max(1, canvas.clientWidth || window.innerWidth);
      const height = Math.max(1, canvas.clientHeight || window.innerHeight);
      overview.fitBounds(getCampusWorldBounds(campus), width, height);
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
      needsOverviewRender = true;
      renderNow();
      return { ok: true };
    },
    renderNow,
    getDrawCallStats: () => ({
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
    }),
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      walk.dispose();
      renderer.dispose();
    },
  };
}
