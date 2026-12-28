import * as THREE from 'three';
import { CollisionWorld, GroundSampler, resolveMove } from './collision';

export interface PlayerPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
}

export type SpeedMode = 'explore' | 'fast';

export interface WalkController {
  camera: THREE.PerspectiveCamera;
  getPose: () => PlayerPose;
  getLastSafePose: () => PlayerPose;
  setPose: (x: number, z: number, yaw: number, pitch?: number) => boolean;
  setEnabled: (enabled: boolean) => void;
  isEnabled: () => boolean;
  clearInput: () => void;
  setCollisionWorld: (world: CollisionWorld) => void;
  setTouchMove: (right: number, forward: number) => void;
  setSpeedMode: (mode: SpeedMode) => void;
  getSpeedMode: () => SpeedMode;
  step: (forward: number, right: number, distanceM?: number) => boolean;
  turn: (deltaYawRad: number) => void;
  lookPitch: (deltaPitchRad: number) => void;
  setPreviewFov: (fovDeg: number | null) => void;
  getPreviewFov: () => number | null;
  setBaseFov: (fovDeg: number) => void;
  getBaseFov: () => number;
  releasePointerLock: () => void;
  isPointerLocked: () => boolean;
  update: (dt: number) => boolean;
  dispose: () => void;
}

const EYE_HEIGHT_M = 1.6;
const WALK_FOV_DEG = 58;
const EXPLORE_SPEED_MPS = 1.8;
const WALK_SPEED_MPS = 9.0;
const SPRINT_SPEED_MPS = 17.0;
const KEY_TURN_SPEED = 1.65; // rad/s
const MOUSE_SENS = 0.0024;
const DRAG_SENS = 0.0042;
const MAX_PITCH = Math.PI * 0.44;
const MIN_PITCH = -Math.PI * 0.44;

const INTERACTIVE_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A', 'OPTION', 'SUMMARY']);

function isInteractiveOrUiTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (INTERACTIVE_TAGS.has(target.tagName) || target.isContentEditable) return true;
  if (
    target.closest(
      '[role="dialog"], [role="menu"], [role="listbox"], .vj-sheet, .vj-toolbar, .side-panel, .info-card, .settings-box, .hud-top, .overview-layer, .tap-pad'
    )
  ) {
    return true;
  }
  return false;
}

export function createWalkController(
  camera: THREE.PerspectiveCamera,
  canvas: HTMLCanvasElement,
  initialWorld: CollisionWorld,
  sampleGround: GroundSampler,
  onPointerLockChange?: (locked: boolean) => void,
  onFirstMoveOrInput?: () => void,
  onCameraChange?: () => void
): WalkController {
  let world = initialWorld;
  let enabled = false;
  let pointerLocked = false;
  let isDragging = false;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let dragPointerId: number | null = null;
  let previewFov: number | null = null;
  let baseFov = WALK_FOV_DEG;
  let speedMode: SpeedMode = 'fast';

  const keys = new Set<string>();
  let touchRight = 0;
  let touchForward = 0;

  let x = 33.2;
  let z = 8.0;
  let groundY = sampleGround(x, z) ?? 0;
  let y = groundY + EYE_HEIGHT_M;
  let yaw = 0; // 0 = looking along -Z (north)
  let pitch = 0.31;

  let lastSafePose: PlayerPose = { x, y, z, yaw, pitch };
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');

  function applyFov() {
    const desired = previewFov ?? baseFov;
    if (Math.abs(camera.fov - desired) > 0.01) {
      camera.fov = desired;
      camera.updateProjectionMatrix();
    }
  }

  function clearPreviewFovIfActive() {
    if (previewFov !== null) {
      previewFov = null;
      applyFov();
    }
  }

  function applyCamera() {
    const sampled = sampleGround(x, z);
    if (sampled !== null) {
      groundY = sampled;
    }
    y = groundY + EYE_HEIGHT_M;
    camera.position.set(x, y, z);
    euler.set(pitch, yaw, 0, 'YXZ');
    camera.quaternion.setFromEuler(euler);
    if (sampled !== null) {
      lastSafePose = { x, y, z, yaw, pitch };
    }
  }

  function clearInput() {
    keys.clear();
    touchRight = 0;
    touchForward = 0;
    if (dragPointerId !== null && canvas.hasPointerCapture?.(dragPointerId)) {
      try {
        canvas.releasePointerCapture(dragPointerId);
      } catch {
        // Ignore if capture was already lost
      }
    }
    isDragging = false;
    dragPointerId = null;
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (!enabled) return;
    // Never steal keys from buttons, links, form controls, dialogs, or open UI panels.
    if (isInteractiveOrUiTarget(e.target) || isInteractiveOrUiTarget(document.activeElement)) {
      keys.clear();
      return;
    }
    if (
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight' ||
      e.code === 'Space'
    ) {
      e.preventDefault();
    }
    keys.add(e.code);
  };

  const onKeyUp = (e: KeyboardEvent) => {
    keys.delete(e.code);
  };

  const onBlur = () => clearInput();

  const onVisibilityChange = () => {
    if (document.hidden) clearInput();
  };

  const onPointerLock = () => {
    pointerLocked = document.pointerLockElement === canvas;
    if (!pointerLocked) clearInput();
    onPointerLockChange?.(pointerLocked);
  };

  const onMouseMove = (e: MouseEvent) => {
    if (!enabled || !pointerLocked) return;
    if (e.movementX === 0 && e.movementY === 0) return;
    clearPreviewFovIfActive();
    yaw -= e.movementX * MOUSE_SENS;
    pitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, pitch - e.movementY * MOUSE_SENS));
    applyCamera();
    onCameraChange?.();
    onFirstMoveOrInput?.();
  };

  const onPointerDown = (e: PointerEvent) => {
    if (!enabled) return;
    // Left button drag look without requiring pointer lock
    if (e.button === 0 && !pointerLocked) {
      canvas.focus?.({ preventScroll: true });
      isDragging = true;
      dragPointerId = e.pointerId;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      try {
        canvas.setPointerCapture?.(e.pointerId);
      } catch {
        // Ignore unsupported pointer capture
      }
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    if (!enabled || pointerLocked || !isDragging || e.pointerId !== dragPointerId) return;
    const dx = e.clientX - lastPointerX;
    const dy = e.clientY - lastPointerY;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    if (dx === 0 && dy === 0) return;
    clearPreviewFovIfActive();
    yaw -= dx * DRAG_SENS;
    pitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, pitch - dy * DRAG_SENS));
    applyCamera();
    onCameraChange?.();
    onFirstMoveOrInput?.();
  };

  const onPointerUpOrCancel = (e: PointerEvent) => {
    if (e.pointerId === dragPointerId) {
      if (canvas.hasPointerCapture?.(e.pointerId)) {
        try {
          canvas.releasePointerCapture(e.pointerId);
        } catch {
          // Ignore
        }
      }
      isDragging = false;
      dragPointerId = null;
    }
  };

  const onDoubleClick = () => {
    if (!enabled || pointerLocked) return;
    if (typeof canvas.requestPointerLock === 'function') {
      try {
        canvas.requestPointerLock();
      } catch {
        // Fallback drag look remains active
      }
    }
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  document.addEventListener('visibilitychange', onVisibilityChange);
  document.addEventListener('pointerlockchange', onPointerLock);
  window.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUpOrCancel);
  window.addEventListener('pointercancel', onPointerUpOrCancel);
  canvas.addEventListener('lostpointercapture', onPointerUpOrCancel);
  canvas.addEventListener('dblclick', onDoubleClick);

  applyFov();
  applyCamera();

  return {
    camera,
    getPose: () => ({ x, y, z, yaw, pitch }),
    getLastSafePose: () => ({ ...lastSafePose }),
    setPose: (nx: number, nz: number, nYaw: number, nPitch = 0.08) => {
      const sampled = sampleGround(nx, nz);
      if (sampled === null) {
        return false;
      }
      x = nx;
      z = nz;
      groundY = sampled;
      yaw = nYaw;
      pitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, nPitch));
      applyCamera();
      return true;
    },
    setEnabled: (flag: boolean) => {
      enabled = flag;
      if (!flag) {
        clearInput();
        if (document.pointerLockElement === canvas) {
          document.exitPointerLock?.();
        }
      }
    },
    isEnabled: () => enabled,
    clearInput,
    setCollisionWorld: (next: CollisionWorld) => {
      world = next;
    },
    setTouchMove: (right: number, forward: number) => {
      touchRight = Math.max(-1, Math.min(1, right));
      touchForward = Math.max(-1, Math.min(1, forward));
    },
    setSpeedMode: (mode: SpeedMode) => {
      speedMode = mode;
    },
    getSpeedMode: () => speedMode,
    step: (forward: number, right: number, distanceM = 1.4) => {
      if (!enabled) return false;
      const mag = Math.hypot(forward, right);
      if (mag < 0.01) return false;
      clearPreviewFovIfActive();
      const nf = forward / mag;
      const nr = right / mag;
      const sinY = Math.sin(yaw);
      const cosY = Math.cos(yaw);
      const dx = (-sinY * nf + cosY * nr) * distanceM;
      const dz = (-cosY * nf - sinY * nr) * distanceM;
      const res = resolveMove(world, x, z, dx, dz, sampleGround);
      if (res.x !== x || res.z !== z) {
        x = res.x;
        z = res.z;
        if (res.y !== null) groundY = res.y;
        applyCamera();
        onCameraChange?.();
        onFirstMoveOrInput?.();
        return true;
      }
      return false;
    },
    turn: (deltaYawRad: number) => {
      if (!enabled || !Number.isFinite(deltaYawRad) || deltaYawRad === 0) return;
      clearPreviewFovIfActive();
      yaw += deltaYawRad;
      applyCamera();
      onCameraChange?.();
      onFirstMoveOrInput?.();
    },
    lookPitch: (deltaPitchRad: number) => {
      if (!enabled || !Number.isFinite(deltaPitchRad) || deltaPitchRad === 0) return;
      clearPreviewFovIfActive();
      pitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, pitch + deltaPitchRad));
      applyCamera();
      onCameraChange?.();
      onFirstMoveOrInput?.();
    },
    setPreviewFov: (fovDeg: number | null) => {
      previewFov = fovDeg !== null && Number.isFinite(fovDeg) ? fovDeg : null;
      applyFov();
      onCameraChange?.();
    },
    getPreviewFov: () => previewFov,
    setBaseFov: (fovDeg: number) => {
      if (!Number.isFinite(fovDeg) || fovDeg < 30 || fovDeg > 115) return;
      baseFov = fovDeg;
      applyFov();
      onCameraChange?.();
    },
    getBaseFov: () => baseFov,
    releasePointerLock: () => {
      if (document.pointerLockElement === canvas) {
        document.exitPointerLock?.();
      }
    },
    isPointerLocked: () => pointerLocked,
    update: (dt: number) => {
      if (!enabled) return false;
      const clampedDt = Math.min(dt, 0.1);
      let moved = false;

      // Keyboard turning (Q/E)
      let turnDir = 0;
      if (keys.has('KeyQ')) turnDir += 1;
      if (keys.has('KeyE')) turnDir -= 1;
      if (turnDir !== 0) {
        clearPreviewFovIfActive();
        yaw += turnDir * KEY_TURN_SPEED * clampedDt;
        moved = true;
      }

      // Movement axes
      let fwd = touchForward;
      let right = touchRight;
      if (keys.has('KeyW') || keys.has('ArrowUp')) fwd += 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) fwd -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) right += 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) right -= 1;

      const mag = Math.hypot(fwd, right);
      if (mag > 0.01) {
        clearPreviewFovIfActive();
        const nf = mag > 1 ? fwd / mag : fwd;
        const nr = mag > 1 ? right / mag : right;
        const sprinting = keys.has('ShiftLeft') || keys.has('ShiftRight');
        const baseSpeed = speedMode === 'explore' ? EXPLORE_SPEED_MPS : WALK_SPEED_MPS;
        const speed = (sprinting ? SPRINT_SPEED_MPS : baseSpeed) * clampedDt;

        // Forward vector for yaw=0 is (0, 0, -1)
        const sinY = Math.sin(yaw);
        const cosY = Math.cos(yaw);
        const dx = (-sinY * nf + cosY * nr) * speed;
        const dz = (-cosY * nf - sinY * nr) * speed;

        const res = resolveMove(world, x, z, dx, dz, sampleGround);
        if (res.x !== x || res.z !== z) {
          x = res.x;
          z = res.z;
          if (res.y !== null) groundY = res.y;
          moved = true;
        }
      }

      if (moved) {
        applyCamera();
        onCameraChange?.();
        onFirstMoveOrInput?.();
      }
      return moved;
    },
    dispose: () => {
      clearInput();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      document.removeEventListener('pointerlockchange', onPointerLock);
      window.removeEventListener('mousemove', onMouseMove);
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUpOrCancel);
      window.removeEventListener('pointercancel', onPointerUpOrCancel);
      canvas.removeEventListener('lostpointercapture', onPointerUpOrCancel);
      canvas.removeEventListener('dblclick', onDoubleClick);
    },
  };
}
