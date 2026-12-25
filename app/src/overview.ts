import * as THREE from 'three';

export interface ProjectedPoint {
  x: number;
  y: number;
  visible: boolean;
}

export interface OverviewInsets {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface OverviewController {
  camera: THREE.OrthographicCamera;
  fitBounds: (
    bounds: THREE.Box3,
    width: number,
    height: number,
    insets?: OverviewInsets
  ) => void;
  resetFit: (width: number, height: number, insets?: OverviewInsets) => void;
  zoomBy: (factor: number) => void;
  panByScreen: (dxPx: number, dyPx: number, width: number, height: number) => void;
  focusWorldXZ: (wx: number, wz: number, targetZoom?: number) => void;
  getZoom: () => number;
  projectWorldXZ: (wx: number, wz: number, width: number, height: number) => ProjectedPoint;
  projectHeadingDeg: (yaw: number) => number;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 8;

/**
 * Orthographic top-down overview camera matching PDF page 2 and VJITverse-Entrances.png:
 * - Screen UP is -X (west) so NORTH (-Z) points RIGHT.
 * - Looking straight down along -Y.
 * Supports inset-aware fit, zoom in/out, pan, and focus-on-world-point without touching walk pose.
 */
export function createOverviewController(): OverviewController {
  const camera = new THREE.OrthographicCamera(-100, 100, 100, -100, 1, 900);
  // Up vector = (-1, 0, 0) puts west at top, east at bottom, north (-Z) at right!
  camera.up.set(-1, 0, 0);
  camera.position.set(-56, 360, -190);
  camera.lookAt(-56, 0, -190);

  let baseBounds = new THREE.Box3(
    new THREE.Vector3(-165, -5, -395),
    new THREE.Vector3(52, 1, 12)
  );
  let baseHalfW = 240;
  let baseHalfH = 135;
  let centerX = -56;
  let centerZ = -190;
  let zoom = 1;
  let lastInsets: OverviewInsets = { top: 0, bottom: 0, left: 0, right: 0 };
  let lastWidth = 1280;
  let lastHeight = 720;

  const tmp = new THREE.Vector3();

  function applyFrustum() {
    const hw = baseHalfW / zoom;
    const hh = baseHalfH / zoom;
    const worldPerPxX = (hw * 2) / Math.max(1, lastWidth);
    const worldPerPxY = (hh * 2) / Math.max(1, lastHeight);
    // Offset camera center so the campus sits cleanly centered inside the usable inset rectangle.
    const shiftRightPx = (lastInsets.left - lastInsets.right) * 0.5;
    const shiftDownPx = (lastInsets.top - lastInsets.bottom) * 0.5;
    // Screen right is -Z; screen down is +X.
    const offsetZ = -shiftRightPx * worldPerPxX;
    const offsetX = shiftDownPx * worldPerPxY;

    camera.left = -hw;
    camera.right = hw;
    camera.top = hh;
    camera.bottom = -hh;
    camera.position.set(centerX - offsetX, 360, centerZ - offsetZ);
    camera.up.set(-1, 0, 0);
    camera.lookAt(centerX - offsetX, 0, centerZ - offsetZ);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
  }

  function clampCenter() {
    const bSize = new THREE.Vector3();
    const bCenter = new THREE.Vector3();
    baseBounds.getSize(bSize);
    baseBounds.getCenter(bCenter);
    const maxPanX = Math.max(0, bSize.x * 0.55);
    const maxPanZ = Math.max(0, bSize.z * 0.55);
    centerX = Math.max(bCenter.x - maxPanX, Math.min(bCenter.x + maxPanX, centerX));
    centerZ = Math.max(bCenter.z - maxPanZ, Math.min(bCenter.z + maxPanZ, centerZ));
  }

  function fitBounds(
    bounds: THREE.Box3,
    width: number,
    height: number,
    insets: OverviewInsets = lastInsets
  ) {
    baseBounds = bounds.clone();
    lastWidth = Math.max(1, width);
    lastHeight = Math.max(1, height);
    lastInsets = insets;

    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    bounds.getSize(size);
    bounds.getCenter(center);

    const usableW = Math.max(120, lastWidth - insets.left - insets.right);
    const usableH = Math.max(120, lastHeight - insets.top - insets.bottom);
    const pad = 1.1;
    // Because camera.up is -X and right is -Z:
    // horizontal world span is Z, vertical world span is X.
    const worldPerPx = Math.max(
      (size.z * pad) / usableW,
      (size.x * pad) / usableH
    );

    baseHalfW = worldPerPx * lastWidth * 0.5;
    baseHalfH = worldPerPx * lastHeight * 0.5;
    if (zoom <= 1.001) {
      centerX = center.x;
      centerZ = center.z;
    } else {
      clampCenter();
    }
    applyFrustum();
  }

  function resetFit(width: number, height: number, insets: OverviewInsets = lastInsets) {
    zoom = 1;
    const center = new THREE.Vector3();
    baseBounds.getCenter(center);
    centerX = center.x;
    centerZ = center.z;
    fitBounds(baseBounds, width, height, insets);
  }

  function zoomBy(factor: number) {
    zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom * factor));
    if (zoom <= 1.001) {
      const center = new THREE.Vector3();
      baseBounds.getCenter(center);
      centerX = center.x;
      centerZ = center.z;
    } else {
      clampCenter();
    }
    applyFrustum();
  }

  function panByScreen(dxPx: number, dyPx: number, width: number, height: number) {
    if (zoom <= 1.001) return;
    const worldPerPxX = (baseHalfW * 2) / zoom / Math.max(1, width);
    const worldPerPxY = (baseHalfH * 2) / zoom / Math.max(1, height);
    // Dragging RIGHT moves world LEFT (screen right is -Z, so centerZ increases).
    centerZ += dxPx * worldPerPxX;
    // Dragging DOWN moves world UP (screen down is +X, so centerX decreases).
    centerX -= dyPx * worldPerPxY;
    clampCenter();
    applyFrustum();
  }

  function focusWorldXZ(wx: number, wz: number, targetZoom = 2.6) {
    zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, targetZoom));
    centerX = wx;
    centerZ = wz;
    clampCenter();
    applyFrustum();
  }

  function projectWorldXZ(
    wx: number,
    wz: number,
    width: number,
    height: number
  ): ProjectedPoint {
    tmp.set(wx, 1, wz).project(camera);
    return {
      x: (tmp.x * 0.5 + 0.5) * width,
      y: (-tmp.y * 0.5 + 0.5) * height,
      visible: tmp.z >= -1 && tmp.z <= 1,
    };
  }

  /**
   * Convert player yaw (radians, 0 = looking north -Z) to CSS rotation degrees
   * for an arrow pointing right (0deg = pointing right = north -Z).
   */
  function projectHeadingDeg(yaw: number): number {
    // At yaw = 0, forward = (0, 0, -1) -> screen right (+X_screen, 0deg).
    // At yaw = +pi/2, forward = (-1, 0, 0) (west) -> screen UP (-Y_screen, -90deg).
    return (-yaw * 180) / Math.PI;
  }

  return {
    camera,
    fitBounds,
    resetFit,
    zoomBy,
    panByScreen,
    focusWorldXZ,
    getZoom: () => zoom,
    projectWorldXZ,
    projectHeadingDeg,
  };
}
