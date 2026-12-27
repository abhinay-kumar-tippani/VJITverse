import * as THREE from 'three';

export type QualityPreset = 'conservative' | 'balanced' | 'shadows';

export interface LightingRig {
  hemi: THREE.HemisphereLight;
  sun: THREE.DirectionalLight;
  fill: THREE.DirectionalLight;
  setPreset: (renderer: THREE.WebGLRenderer, preset: QualityPreset) => void;
  getPreset: () => QualityPreset;
}

/**
 * Lightweight daylight rig tuned for 8 GB integrated-graphics laptops:
 * - Conservative (default): DPR <= 1, no live shadow maps.
 * - Balanced: DPR <= 1.5, no live shadow maps.
 * - Shadows: DPR <= 1.5, soft directional shadow map enabled.
 */
export function createLightingRig(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  initialPreset: QualityPreset = 'conservative'
): LightingRig {
  scene.background = new THREE.Color(0xdce6f0);
  scene.fog = new THREE.Fog(0xdce6f0, 260, 620);

  const hemi = new THREE.HemisphereLight(0xeef5fc, 0x8d8879, 1.05);
  hemi.position.set(0, 120, 0);
  scene.add(hemi);

  // Morning sun from south-east so the G0 lattice and east facades read clearly.
  const sun = new THREE.DirectionalLight(0xfff5e4, 1.65);
  sun.position.set(110, 145, 70);
  sun.castShadow = false;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 20;
  sun.shadow.camera.far = 650;
  const d = 240;
  sun.shadow.camera.left = -d;
  sun.shadow.camera.right = d;
  sun.shadow.camera.top = d;
  sun.shadow.camera.bottom = -d;
  sun.shadow.bias = -0.0005;
  sun.target.position.set(-40, 0, -190);
  scene.add(sun);
  scene.add(sun.target);

  const fill = new THREE.DirectionalLight(0xcfe0f5, 0.38);
  fill.position.set(-140, 80, -320);
  scene.add(fill);

  let currentPreset = initialPreset;

  // Three includes the shadow filter in its program key even when shadows
  // are off. Keep the key stable when returning to Performance.
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const setPreset = (r: THREE.WebGLRenderer, preset: QualityPreset) => {
    currentPreset = preset;
    if (preset === 'conservative') {
      r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1));
      r.shadowMap.enabled = false;
      sun.castShadow = false;
    } else if (preset === 'balanced') {
      r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      r.shadowMap.enabled = false;
      sun.castShadow = false;
    } else {
      r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      r.shadowMap.enabled = true;
      sun.castShadow = true;
    }
    r.shadowMap.needsUpdate = sun.castShadow;
  };

  setPreset(renderer, initialPreset);

  return {
    hemi,
    sun,
    fill,
    setPreset,
    getPreset: () => currentPreset,
  };
}
