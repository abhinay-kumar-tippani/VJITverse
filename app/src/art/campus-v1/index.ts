import * as T from 'three';
import type { CampusState } from '../../campus';
import type { GroundSampler } from '../../collision';
import type { LightingRig } from '../../lighting';
import { buildContactShadeGroup } from '../../pilot';
import { daylightSky, horizonSkirt, windowMullions, windowReturns } from '../arrival-v1/architecture';
import { distantInstances, planting } from '../arrival-v1/planting';
import { project } from '../arrival-v1/surfaces';
import { buildCampusFoliage } from './foliage';
import { campusFinishFor, campusGlassKind, createCampusMaterials } from './materials';
import { STUDY_ARRIVAL_SHADOW, createArrivalStudy07 } from '../arrival-study-07';

/**
 * Zone-snapped static shadow anchors across the entire campus.
 * Keeps `shadowMap.autoUpdate = false` (ZERO per-frame shadow render cost!) while delivering
 * crisp, continuous shadows at every building, portico, bridge, plaza and hostel gate.
 */
const SHADOW_ZONES: ReadonlyArray<{ id: string; cx: number; cz: number; half: number }> = [
  { id: 'arrival', cx: 28, cz: -52, half: 82 },
  { id: 'academic', cx: 8, cz: -130, half: 84 },
  { id: 'central', cx: 0, cz: -214, half: 88 },
  { id: 'rear', cx: -2, cz: -298, half: 88 },
  { id: 'hostels', cx: -70, cz: -310, half: 92 },
];

const SUN_OFFSET = new T.Vector3(78, 86, 82); // Coherent warm morning sun (~41 deg elevation)

function pickZone(px: number, pz: number, currentId: string): (typeof SHADOW_ZONES)[number] {
  let best = SHADOW_ZONES[0];
  let bestD = Infinity;
  for (const z of SHADOW_ZONES) {
    const d = Math.hypot(px - z.cx, pz - z.cz);
    // Hysteresis prevents rapid re-baking along a zone boundary.
    const score = z.id === currentId ? d - 22 : d;
    if (score < bestD) {
      bestD = score;
      best = z;
    }
  }
  return best;
}

function makeCampusGlazing(
  target: T.WebGLCubeRenderTarget,
  tintHex: number,
  baseDarkHex: number,
  fresBoost: number,
) {
  const mat = new T.MeshStandardMaterial({
    color: baseDarkHex,
    roughness: 0.2,
    metalness: 0.14,
  });
  const tint = new T.Color(tintHex);
  mat.name = 'Campus / glazed reflection';
  mat.customProgramCacheKey = () => 'vj-campus-glass-v1';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.arrivalView = { value: target.texture };
    shader.uniforms.vjGlassTint = { value: tint };
    shader.uniforms.vjFresBoost = { value: fresBoost };
    shader.vertexShader =
      'varying vec3 vVjGPos;\n' +
      shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        [
          '#include <worldpos_vertex>',
          'vec4 vjGp = modelMatrix * vec4( transformed, 1.0 );',
          'vVjGPos = vjGp.xyz;',
        ].join('\n'),
      );
    shader.fragmentShader =
      'uniform samplerCube arrivalView;\nuniform vec3 vjGlassTint;\nuniform float vjFresBoost;\nvarying vec3 vVjGPos;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        [
          'vec3 vjRay = normalize(vViewPosition);',
          'vec3 vjN = normalize(normal);',
          'vec3 vjRefl = inverseTransformDirection(reflect(-vjRay, vjN), viewMatrix);',
          'float vjNdv = max(0.0, dot(vjRay, vjN));',
          'float vjFres = clamp((0.08 + 0.62 * pow(1.0 - vjNdv, 3.4)) * vjFresBoost, 0.0, 0.92);',
          'vec3 vjEnv = mix(textureCube(arrivalView, vjRefl, 2.1).rgb, textureCube(arrivalView, vjRefl, 3.3).rgb, 0.45);',
          'float vjLocalY = fract((vVjGPos.y - 1.25) / 3.7);',
          'float vjBlind = 0.045 * smoothstep(0.42, 0.72, vjLocalY) * (0.65 + 0.35 * sin(vVjGPos.y * 28.0));',
          'vec3 vjInterior = diffuseColor.rgb * 0.55 + vec3(0.09, 0.12, 0.14) * vjBlind;',
          'vec3 vjSkyHint = vec3(0.56, 0.73, 0.88) * smoothstep(-0.1, 0.65, vjRefl.y) * 0.22;',
          'outgoingLight = mix(outgoingLight * 0.4 + vjInterior, (vjEnv * 0.82 + vjSkyHint) * vjGlassTint, vjFres * 0.88 + 0.16);',
          '#include <opaque_fragment>',
        ].join('\n'),
      );
  };
  return mat;
}

export function createCampusDaylight(
  scene: T.Scene,
  renderer: T.WebGLRenderer,
  campus: CampusState,
  rig: LightingRig,
  sampleGround: GroundSampler,
  opts?: { arrivalStudy?: boolean },
) {
  const { sun, hemi, fill } = rig;
  let enabled = false;
  let active = false;
  let probesReady = false;
  let contactCache: ReturnType<typeof buildContactShadeGroup> | null = null;
  let currentZoneId = 'arrival';
  let currentZonePreset = '';
  const arrivalStudyEnabled = opts?.arrivalStudy === true;
  let study07: ReturnType<typeof createArrivalStudy07> | null = null;
  const undo: Array<() => void> = [];
  const copies = new Map<T.Mesh, T.BufferGeometry>();
  const distant = new Map<T.InstancedMesh, T.InstancedBufferAttribute>();

  const sunDir = SUN_OFFSET.clone().normalize();
  const sky = daylightSky(sunDir);
  sky.position.set(0, 0, -180);
  const skirt = horizonSkirt();
  skirt.position.set(-20, -0.14, -185);
  skirt.scale.set(1.25, 1, 1.25);

  const r8Root = campus.rootById.get('R8')!;
  const windows = windowReturns(r8Root);
  const mullions = windowMullions(r8Root);

  // Two fast 128 px reflection probes: G0 gatehouse + 1 shared open-sky campus probe for ALL blocks.
  const gateTarget = new T.WebGLCubeRenderTarget(128, {
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
    magFilter: T.LinearFilter,
  });
  const campusTarget = new T.WebGLCubeRenderTarget(128, {
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
    magFilter: T.LinearFilter,
  });
  const gateProbe = new T.CubeCamera(0.2, 340, gateTarget);
  const campusProbe = new T.CubeCamera(0.4, 420, campusTarget);

  const palette = createCampusMaterials(makeCampusGlazing, gateTarget, campusTarget);

  // Three static shadow map tiers tuned for 8 GB Intel UHD laptops (autoUpdate stays FALSE!).
  // Calibrated bias/normalBias eliminates faint diagonal shadow acne across wide sunlit walls & courts.
  const makeShadow = (res: number, bias: number, normalBias: number) => {
    const s = sun.shadow.clone();
    s.mapSize.setScalar(Math.min(res, renderer.capabilities.maxTextureSize));
    Object.assign(s.camera, { left: -86, right: 86, top: 86, bottom: -86, near: 20, far: 320 });
    s.camera.updateProjectionMatrix();
    s.bias = bias;
    s.normalBias = normalBias;
    return s;
  };
  const shadowPerf = makeShadow(1024, -0.00085, 0.095);
  const shadowBal = makeShadow(1536, -0.00055, 0.068);
  const shadowFine = makeShadow(2048, -0.00038, 0.052);

  const trees = campus.rootById.get('TREES')!;
  const garden = planting(trees, palette.surface('bark').material);
  const campusFoliage = buildCampusFoliage(trees, palette.surface('bark').material);

  const sunColor = new T.Color(0xffe8c6);
  const hemiSkyColor = new T.Color(0xb9d7ff);
  const hemiGroundColor = new T.Color(0xa08e78);
  const fog = new T.Fog(0xdce8f0, 175, 620);

  function swap<O extends object, K extends keyof O>(obj: O, key: K, value: O[K]) {
    const old = obj[key];
    if (old === value) return;
    undo.push(() => {
      obj[key] = old;
    });
    obj[key] = value;
  }

  function attach(parent: T.Object3D, obj: T.Object3D) {
    parent.add(obj);
    undo.push(() => parent.remove(obj));
  }

  function applyZoneShadow(zone: (typeof SHADOW_ZONES)[number], preset: string) {
    currentZoneId = zone.id;
    currentZonePreset = preset;
    const z = arrivalStudyEnabled && zone.id === 'arrival' ? STUDY_ARRIVAL_SHADOW : zone;
    const s =
      arrivalStudyEnabled && zone.id === 'arrival' && study07
        ? study07.arrivalShadow
        : preset === 'shadows'
          ? shadowFine
          : preset === 'balanced'
            ? shadowBal
            : shadowPerf;
    Object.assign(s.camera, {
      left: -z.half,
      right: z.half,
      top: z.half,
      bottom: -z.half,
    });
    s.camera.updateProjectionMatrix();
    sun.target.position.set(z.cx, 0, z.cz);
    sun.position.set(z.cx + SUN_OFFSET.x, SUN_OFFSET.y, z.cz + SUN_OFFSET.z);
    sun.target.updateMatrixWorld(true);
    sun.updateMatrixWorld(true);
    if (sun.shadow !== s) sun.shadow = s;
    renderer.shadowMap.needsUpdate = true;
  }

  const allZoneIds = Array.from(campus.rootById.keys()).filter((id) => id !== 'TREES');

  function apply(playerX: number, playerZ: number) {
    const preset = rig.getPreset();
    const dir = sun.position.clone();
    const target = sun.target.position.clone();
    const prevShadow = sun.shadow;
    undo.push(() => {
      sun.position.copy(dir);
      sun.target.position.copy(target);
      sun.shadow = prevShadow;
    });

    swap(sun, 'color', sunColor);
    swap(sun, 'intensity', 3.05);
    swap(hemi, 'color', hemiSkyColor);
    swap(hemi, 'groundColor', hemiGroundColor);
    swap(hemi, 'intensity', 1.24);
    swap(fill, 'intensity', 0.34);
    swap(renderer, 'toneMappingExposure', 1.04);
    swap(scene, 'fog', fog);
    swap(sun, 'castShadow', true);
    swap(renderer.shadowMap, 'enabled', true);
    swap(renderer.shadowMap, 'autoUpdate', false);

    applyZoneShadow(pickZone(playerX, playerZ, currentZoneId), preset);

    for (const name of ['PilotSkyDome']) {
      const item = scene.getObjectByName(name);
      if (item) swap(item, 'visible', false);
    }
    attach(scene, sky);
    attach(scene, skirt);

    const legacy = scene.getObjectByName('PilotAvenueFoliage');
    if (!legacy?.visible) {
      if (!contactCache) {
        contactCache = buildContactShadeGroup(campus, sampleGround);
        contactCache.group.name = 'Arrival / base shading';
        contactCache.group.traverse((item) => {
          if (item instanceof T.InstancedMesh && item.material instanceof T.MeshBasicMaterial) {
            item.material.opacity = 0.22;
          }
        });
      }
      attach(scene, contactCache.group);
    }
    if (legacy?.visible) {
      legacy.traverse((m) => {
        if (!(m instanceof T.InstancedMesh)) return;
        if (!distant.has(m)) distant.set(m, distantInstances(m));
        swap(m, 'instanceMatrix', distant.get(m)!);
      });
    }

    // Single unified broadleaf + shrub partition across all of TREES (avoids duplicate swaps/clips).
    campusFoliage.swaps.forEach((copy, mesh) => {
      if (mesh.visible) swap(mesh, 'geometry', copy);
    });
    campusFoliage.shrubSwaps.forEach((copy, mesh) => {
      if (mesh.visible) swap(mesh, 'geometry', copy);
    });
    trees.traverseVisible((m) => {
      if (!(m instanceof T.Mesh) || !m.name.startsWith('TREES____Avenue_11')) return;
      if (!garden.hedgeCopies.has(m)) garden.hedgeCopies.set(m, project(m, 1.3));
      swap(m, 'geometry', garden.hedgeCopies.get(m)!);
      swap(m, 'material', garden.core);
    });

    attach(trees, garden.group);
    attach(trees, campusFoliage.group);
    attach(campus.rootById.get('G0')!, garden.pier);
    scene.updateMatrixWorld(true);

    const glassMeshes: T.Mesh[] = [];
    for (const id of allZoneIds) {
      const root = campus.rootById.get(id);
      if (!root) continue;
      root.traverseVisible((m) => {
        if (!(m instanceof T.Mesh) || !(m.material instanceof T.MeshStandardMaterial)) return;
        if (id !== 'PATH' && id !== 'BASE') {
          swap(m, 'castShadow', true);
          swap(m, 'receiveShadow', true);
        }
        const gKind = campusGlassKind(id, m.name, m.material.name);
        if (gKind) {
          glassMeshes.push(m);
          swap(
            m,
            'material',
            gKind === 'gate' ? palette.glassGate : gKind === 'wing' ? palette.glassWing : palette.glassAcademic,
          );
          return;
        }
        const match = campusFinishFor(id, m.name, m.material.name);
        if (!match || !m.geometry.getAttribute('normal')) return;
        const entry =
          match.tintKey && match.tintHex !== undefined
            ? palette.getTinted(
                match.tintKey,
                match.kind,
                match.tintHex,
                match.roughnessScale,
                match.metalness,
                match.normalAmp,
              )
            : palette.surface(match.kind);
        if (!copies.has(m)) copies.set(m, project(m, entry.size));
        swap(m, 'geometry', copies.get(m)!);
        swap(m, 'material', entry.material);
        swap(m, 'receiveShadow', true);
      });
    }

    attach(r8Root, windows);
    attach(r8Root, mullions);

    if (arrivalStudyEnabled) {
      study07 ??= createArrivalStudy07(scene, renderer, campus, rig, palette.surface('bark').material, sampleGround);
      study07.apply();
      if (currentZoneId === 'arrival') applyZoneShadow(SHADOW_ZONES[0], preset);
    }

    if (probesReady) return;
    glassMeshes.forEach((m) => {
      m.visible = false;
    });
    try {
      const g0Root = campus.rootById.get('G0')!;
      gateProbe.position.set(0.0, 2.8, 7.5);
      g0Root.localToWorld(gateProbe.position);
      gateProbe.update(renderer, scene);

      // Open-air campus probe centred over central lawn/avenue sky+foliage for smooth block reflections.
      campusProbe.position.set(16.0, 7.5, -185.0);
      campusProbe.update(renderer, scene);
      probesReady = true;
    } finally {
      glassMeshes.forEach((m) => {
        m.visible = true;
      });
      renderer.shadowMap.needsUpdate = true;
    }
  }

  function disposeContactCache() {
    if (!contactCache) return;
    contactCache.group.traverse((item) => {
      if (item instanceof T.InstancedMesh) {
        item.dispose();
        item.geometry.dispose();
        item.material.dispose();
      }
    });
    contactCache.texture.dispose();
    contactCache = null;
  }

  function suspend(invalidate = false) {
    if (invalidate) probesReady = false;
    study07?.suspend(invalidate);
    if (!active) {
      if (invalidate) disposeContactCache();
      return;
    }
    while (undo.length) undo.pop()!();
    if (invalidate) disposeContactCache();
    renderer.shadowMap.needsUpdate = sun.castShadow;
    active = false;
  }

  function sync(walk: boolean, playerX = 33.2, playerZ = 8.0) {
    if (!enabled || !walk) {
      suspend();
      return;
    }
    if (active) {
      // Lightweight zone check: only re-bake static shadow map when crossing into a new campus zone.
      const preset = rig.getPreset();
      const next = pickZone(playerX, playerZ, currentZoneId);
      if (next.id !== currentZoneId || preset !== currentZonePreset) {
        applyZoneShadow(next, preset);
      }
      return;
    }
    active = true;
    try {
      apply(playerX, playerZ);
    } catch (error) {
      suspend();
      throw error;
    }
  }

  function dispose() {
    suspend();
    study07?.dispose();
    study07 = null;
    disposeContactCache();
    palette.dispose();
    copies.forEach((g) => g.dispose());
    copies.clear();
    sky.geometry.dispose();
    sky.material.map?.dispose();
    sky.material.dispose();
    skirt.geometry.dispose();
    skirt.material.map?.dispose();
    skirt.material.dispose();
    windows.geometry.dispose();
    windows.material.dispose();
    windows.dispose();
    mullions.geometry.dispose();
    mullions.material.dispose();
    mullions.dispose();
    gateTarget.dispose();
    campusTarget.dispose();
    garden.dispose();
    campusFoliage.dispose();
    shadowPerf.dispose();
    shadowBal.dispose();
    shadowFine.dispose();
  }

  return {
    set: (value: boolean) => {
      enabled = value;
    },
    isEnabled: () => enabled,
    getStats: () => ({
      enabled,
      active,
      zone: currentZoneId,
      arrivalStudy: study07?.isActive() ?? false,
      campusBroadleafTrees: campusFoliage.treeCount,
      swappedMeshes: copies.size,
      materialCache: palette.tiles.size + palette.tinted.size,
    }),
    suspend,
    sync,
    dispose,
  };
}
