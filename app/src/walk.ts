import * as THREE from 'three';
import { CollisionWorld, resolveMove } from './collision';

export interface PlayerPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
}

export interface WalkController {
  camera: THREE.PerspectiveCamera;
  getPose: () => PlayerPose;
  setPose: (x: number, z: number, yaw: number, pitch?: number) => void;
  setEnabled: (enabled: boolean) => void;
  isEnabled: () => boolean;
  setCollisionWorld: (world: CollisionWorld) => void;
  setTouchMove: (right: number, forward: number) => void;
  releasePointerLock: () => void;
  isPointerLocked: () => boolean;
  update: (dt: number) => boolean;
  dispose: () => void;
}

const EYE_HEIGHT_M = 1.6;
const WALK_SPEED_MPS = 9.0;
const SPRINT_SPEED_MPS = 17.0;
const KEY_TURN_SPEED = 1.65; // rad/s
const MOUSE_SENS = 0.0024;
const DRAG_SENS = 0.0042;
const MAX_PITCH = Math.PI * 0.44;
const MIN_PITCH = -Math.PI * 0.44;

export function createWalkController(
  camera: THREE.PerspectiveCamera,
  canvas: HTMLCanvasElement,
  initialWorld: CollisionWorld,
  getGroundHeight: (x: number, z: number) => number,
  onPointerLockChange?: (locked: boolean) => void
): WalkController {
  let world = initialWorld;
  let enabled = false;
  let pointerLocked = false;
  let isDragging = false;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let dragPointerId: number | null = null;

  const keys = new Set<string>();
  let touchRight = 0;
  let touchForward = 0;

  let x = 33.2;
  let z = 8.0;
  let y = EYE_HEIGHT_M;
  let yaw = 0; // 0 = looking along -Z (north)
  let pitch = 0.08;

  const euler = new THREE.Euler(0, 0, 0, 'YXZ');

  function applyCamera() {
    y = getGroundHeight(x, z) + EYE_HEIGHT_M;
    camera.position.set(x, y, z);
    euler.set(pitch, yaw, 0, 'YXZ');
    camera.quaternion.setFromEuler(euler);
  }

  function clearKeys() {
    keys.clear();
    touchRight = 0;
    touchForward = 0;
    isDragging = false;
    dragPointerId = null;
  }

  const onKeyDown = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight' ||
      e.code === 'Space'
    ) {
      if (enabled) e.preventDefault();
    }
    keys.add(e.code);
  };

  const onKeyUp = (e: KeyboardEvent) => {
    keys.delete(e.code);
  };

  const onBlur = () => clearKeys();

  const onPointerLock = () => {
    pointerLocked = document.pointerLockElement === canvas;
    onPointerLockChange?.(pointerLocked);
  };

  const onMouseMove = (e: MouseEvent) => {
    if (!enabled || !pointerLocked) return;
    yaw -= e.movementX * MOUSE_SENS;
    pitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, pitch - e.movementY * MOUSE_SENS));
    applyCamera();
  };

  const onPointerDown = (e: PointerEvent) => {
    if (!enabled) return;
    // Left button drag look without requiring pointer lock
    if (e.button === 0 && !pointerLocked) {
      isDragging = true;
      dragPointerId = e.pointerId;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    if (!enabled || pointerLocked || !isDragging || e.pointerId !== dragPointerId) return;
    const dx = e.clientX - lastPointerX;
    const dy = e.clientY - lastPointerY;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    yaw -= dx * DRAG_SENS;
    pitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, pitch - dy * DRAG_SENS));
    applyCamera();
  };

  const onPointerUp = (e: PointerEvent) => {
    if (e.pointerId === dragPointerId) {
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
  document.addEventListener('pointerlockchange', onPointerLock);
  window.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('dblclick', onDoubleClick);

  applyCamera();

  return {
    camera,
    getPose: () => ({ x, y, z, yaw, pitch }),
    setPose: (nx: number, nz: number, nYaw: number, nPitch = 0.02) => {
      x = nx;
      z = nz;
      yaw = nYaw;
      pitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, nPitch));
      applyCamera();
    },
    setEnabled: (flag: boolean) => {
      enabled = flag;
      if (!flag) {
        clearKeys();
        if (document.pointerLockElement === canvas) {
          document.exitPointerLock?.();
        }
      }
    },
    isEnabled: () => enabled,
    setCollisionWorld: (next: CollisionWorld) => {
      world = next;
    },
    setTouchMove: (right: number, forward: number) => {
      touchRight = Math.max(-1, Math.min(1, right));
      touchForward = Math.max(-1, Math.min(1, forward));
    },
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
      let turn = 0;
      if (keys.has('KeyQ')) turn += 1;
      if (keys.has('KeyE')) turn -= 1;
      if (turn !== 0) {
        yaw += turn * KEY_TURN_SPEED * clampedDt;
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
        const nf = mag > 1 ? fwd / mag : fwd;
        const nr = mag > 1 ? right / mag : right;
        const sprinting = keys.has('ShiftLeft') || keys.has('ShiftRight');
        const speed = (sprinting ? SPRINT_SPEED_MPS : WALK_SPEED_MPS) * clampedDt;

        // Forward vector for yaw=0 is (0, 0, -1)
        const sinY = Math.sin(yaw);
        const cosY = Math.cos(yaw);
        const dx = (-sinY * nf + cosY * nr) * speed;
        const dz = (-cosY * nf - sinY * nr) * speed;

        const res = resolveMove(world, x, z, dx, dz);
        x = res.x;
        z = res.z;
        moved = true;
      }

      if (moved) applyCamera();
      return moved;
    },
    dispose: () => {
      clearKeys();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('pointerlockchange', onPointerLock);
      window.removeEventListener('mousemove', onMouseMove);
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('dblclick', onDoubleClick);
    },
  };
}
