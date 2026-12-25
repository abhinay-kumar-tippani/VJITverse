import * as THREE from 'three';

export interface ProjectedPoint {
  x: number;
  y: number;
  visible: boolean;
}

export interface OverviewController {
  camera: THREE.OrthographicCamera;
  fitBounds: (bounds: THREE.Box3, width: number, height: number) => void;
  projectWorldXZ: (wx: number, wz: number, width: number, height: number) => ProjectedPoint;
  projectHeadingDeg: (yaw: number) => number;
}

/**
 * Orthographic top-down overview camera matching PDF page 2 and VJITverse-Entrances.png:
 * - Screen UP is -X (west) so NORTH (-Z) points RIGHT.
 * - Looking straight down along -Y.
 */
export function createOverviewController(): OverviewController {
  const camera = new THREE.OrthographicCamera(-100, 100, 100, -100, 1, 900);
  // Up vector = (-1, 0, 0) puts west at top, east at bottom, north (-Z) at right!
  camera.up.set(-1, 0, 0);
  camera.position.set(-56, 360, -190);
  camera.lookAt(-56, 0, -190);

  const tmp = new THREE.Vector3();

  function fitBounds(bounds: THREE.Box3, width: number, height: number) {
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    bounds.getSize(size);
    bounds.getCenter(center);

    const aspect = Math.max(0.25, width / Math.max(1, height));
    const pad = 1.12;
    // Because camera.up is -X and right is -Z:
    // horizontal world span is Z, vertical world span is X.
    const worldSpanH = size.z * pad;
    const worldSpanV = size.x * pad;

    let halfH = worldSpanV * 0.5;
    let halfW = halfH * aspect;
    if (halfW * 2 < worldSpanH) {
      halfW = worldSpanH * 0.5;
      halfH = halfW / aspect;
    }

    camera.left = -halfW;
    camera.right = halfW;
    camera.top = halfH;
    camera.bottom = -halfH;
    camera.position.set(center.x, 360, center.z);
    camera.up.set(-1, 0, 0);
    camera.lookAt(center.x, 0, center.z);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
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
    projectWorldXZ,
    projectHeadingDeg,
  };
}
