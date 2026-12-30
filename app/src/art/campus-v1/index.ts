import { applyEntranceLens, entranceFraming } from '../world/entrance';
import { makePalmCrowns } from '../world/palms';
import { makeStudents } from '../world/students';
import * as T from 'three';
import type { CampusState } from '../../campus';
import type { GroundSampler } from '../../collision';
import type { LightingRig } from '../../lighting';
import { buildContactShadeGroup } from '../../pilot';
import { horizonSkirt, windowMullions, windowReturns } from '../arrival-v1/architecture';
import { distantInstances, planting } from '../arrival-v1/planting';
import { project } from '../arrival-v1/surfaces';
import { buildCampusFoliage } from './foliage';
import { campusFinishFor, campusGlassKind, createCampusMaterials } from './materials';
import { makeSky, makeHorizon, settings, sunOffset, surfaceNoise, type Weather } from '../world/atmosphere';
import { createLens } from '../world/finish';
import { pavement } from '../world/pavement';
import { glazing } from '../world/glass';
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

export function createCampusDaylight(
  scene: T.Scene,
  renderer: T.WebGLRenderer,
  campus: CampusState,
  rig: LightingRig,
  sampleGround: GroundSampler,
  opts?: { arrivalStudy?: boolean; frameEntrance?: boolean; weather?: Weather },
) {
  const { sun, hemi, fill } = rig;
  let enabled = false;
  let active = false;
  let probesReady = false;
  let contactCache: ReturnType<typeof buildContactShadeGroup> | null = null;
  let currentZoneId = 'arrival';
  let gateFocus = false;
  let currentZonePreset = '';
  const arrivalStudyEnabled = opts?.arrivalStudy === true;
  let study07: ReturnType<typeof createArrivalStudy07> | null = null;
  const undo: Array<() => void> = [];
  const copies = new Map<T.Mesh, T.BufferGeometry>();
  const distant = new Map<T.InstancedMesh, T.InstancedBufferAttribute>();

  let students: ReturnType<typeof makeStudents> | null = null;
  let activity = true;
  let visiblePeople = 0;
  let elapsed = 0;
  let weather = opts?.weather ?? 'day';
  const noise = surfaceNoise();
  const sky = makeSky(noise);
  const horizon = makeHorizon();
  const path = campus.rootById.get('PATH')!;
  const road = pavement(renderer, noise, path);
  const planPoint = new T.Vector3();
  const lens = createLens(renderer);
  const front = new T.Vector3(),
    gateFrame = new T.Vector3();
  const orientation = new T.Quaternion();
  const viewport = new T.Vector2();
  const origin = campus.rootById.get('G0')!;
  const skirt = horizonSkirt();

  const r8Root = campus.rootById.get('R8')!;
  const windows = windowReturns(r8Root);
  const mullions = windowMullions(r8Root);

  // Two static reflection probes: G0 gatehouse + 1 shared open-sky campus probe for ALL blocks.
  const gateTarget = new T.WebGLCubeRenderTarget(256, {
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
    magFilter: T.LinearFilter,
  });
  const campusTarget = new T.WebGLCubeRenderTarget(128, {
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
    magFilter: T.LinearFilter,
  });
  const gateProbe = new T.CubeCamera(0.2, 88, gateTarget);
  const campusProbe = new T.CubeCamera(0.4, 112, campusTarget);

  const palette = createCampusMaterials(
    (target, tint, base, boost) =>
      glazing(target, tint, base, boost, target === gateTarget ? gateProbe.position : undefined, 24),
    gateTarget,
    campusTarget,
  );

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
  const garden = arrivalStudyEnabled ? null : planting(trees, palette.surface('bark').material);
  const campusFoliage = buildCampusFoliage(trees, palette.surface('bark').material);
  const palms = (['TREES', 'R5'] as const).map((id) => {
    const root = campus.rootById.get(id)!;
    const artwork = makePalmCrowns(
      root,
      id,
      (m) => campusFoliage.shrubSwaps.get(m) ?? campusFoliage.swaps.get(m) ?? m.geometry,
    );
    return { root, artwork };
  });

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
    const inAvenue = arrivalStudyEnabled && zone.id === 'arrival';
    const tight = inAvenue && gateFocus;
    const z = inAvenue ? (tight ? { cx: 32, cz: -15, half: 31 } : STUDY_ARRIVAL_SHADOW) : zone;
    const half = tight ? z.half : z.half * path.scale.x;
    const s =
      arrivalStudyEnabled && zone.id === 'arrival' && study07
        ? study07.arrivalShadow
        : preset === 'shadows'
          ? shadowFine
          : preset === 'balanced'
            ? shadowBal
            : shadowPerf;
    if (study07 && s === study07.arrivalShadow) {
      s.normalBias = gateFocus ? 0.023 : 0.055;
      s.bias = gateFocus ? -0.00016 : -0.00045;
    }
    Object.assign(s.camera, {
      left: -half,
      right: half,
      top: half,
      bottom: -half,
    });
    s.camera.updateProjectionMatrix();
    sun.target.position.set(z.cx, 0, z.cz);
    if (!tight) path.localToWorld(sun.target.position);
    sun.position.copy(sun.target.position).add(sunOffset(weather));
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

    const light = settings[weather];
    sky.update(weather);
    swap(sun, 'color', new T.Color(light.sun));
    swap(sun, 'intensity', light.strength);
    swap(hemi, 'color', new T.Color(light.sky));
    swap(hemi, 'groundColor', new T.Color(light.ground));
    swap(hemi, 'intensity', light.ambient);
    swap(fill, 'color', new T.Color(light.fill));
    swap(fill, 'intensity', light.bounce);
    const prevFill = fill.position.clone();
    undo.push(() => {
      fill.position.copy(prevFill);
    });
    fill.position.set(weather === 'day' ? 29 : -35, 48, 88);
    swap(renderer, 'toneMappingExposure', light.exposure);
    swap(scene, 'fog', new T.FogExp2(light.fog, light.density));
    swap(sun, 'castShadow', true);
    swap(renderer.shadowMap, 'enabled', true);
    swap(renderer.shadowMap, 'autoUpdate', false);

    applyZoneShadow(pickZone(playerX, playerZ, currentZoneId), preset);

    for (const name of ['PilotSkyDome']) {
      const item = scene.getObjectByName(name);
      if (item) swap(item, 'visible', false);
    }
    attach(scene, sky.dome);
    horizon.mesh.position.copy(path.position);
    horizon.mesh.scale.copy(path.scale);
    skirt.position.set(-20, -0.14, -185).applyMatrix4(path.matrixWorld);
    skirt.scale.set(1.25 * path.scale.x, 1, 1.25 * path.scale.z);
    attach(scene, horizon.mesh);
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
    for (const { root, artwork } of palms) {
      artwork.replacements.forEach((copy, mesh) => swap(mesh, 'geometry', copy));
      attach(root, artwork.group);
    }
    if (garden)
      trees.traverseVisible((m) => {
        if (!(m instanceof T.Mesh) || !m.name.startsWith('TREES____Avenue_11')) return;
        if (!garden.hedgeCopies.has(m)) garden.hedgeCopies.set(m, project(m, 1.3));
        swap(m, 'geometry', garden.hedgeCopies.get(m)!);
        swap(m, 'material', garden.core);
      });

    if (garden) attach(trees, garden.group);
    attach(trees, campusFoliage.group);
    if (garden) attach(campus.rootById.get('G0')!, garden.pier);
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
            gKind === 'gate'
              ? palette.glassGate
              : gKind === 'wing'
                ? palette.glassWing
                : palette.glassAcademic,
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
      study07 ??= createArrivalStudy07(
        scene,
        renderer,
        campus,
        rig,
        palette.surface('bark').material,
        sampleGround,
        palette.glassGate,
      );
      study07.apply();
      glassMeshes.push(...study07.groupGlass);
      if (currentZoneId === 'arrival') applyZoneShadow(SHADOW_ZONES[0], preset);
    }

    campus.rootById.get('PATH')!.traverseVisible((m) => {
      if (
        m instanceof T.Mesh &&
        m.material instanceof T.MeshStandardMaterial &&
        / \/ (asphalt|asphaltDry|pavers|paversWarm)$/.test(m.material.name)
      )
        road.decorate(m.material);
    });
    if (probesReady) return;
    glassMeshes.forEach((m) => {
      m.visible = false;
    });
    try {
      const g0Root = campus.rootById.get('G0')!;
      gateProbe.position.set(-7.7, 2.8, 2.1);
      g0Root.localToWorld(gateProbe.position);
      gateProbe.update(renderer, scene);

      // Open-air campus probe centred over central lawn/avenue sky+foliage for smooth block reflections.
      campusProbe.position.set(16.0, 7.5, -185.0);
      path.localToWorld(campusProbe.position);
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

  function suspend(invalidate = false, lightChanged = false) {
    if (invalidate || lightChanged) probesReady = false;
    if (students) {
      scene.remove(students.group);
      if (invalidate) {
        students.dispose();
        students = null;
      }
    }
    study07?.suspend(invalidate || lightChanged);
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
    // A tighter static frustum resolves the thin canopy rails near G0. The
    // overlap prevents unnecessary shadow passes if we pause near its edge.
    const focused = gateFocus;
    gateFocus = arrivalStudyEnabled && Math.hypot(playerX - 33.2, playerZ) < (focused ? 31 : 23);
    // Shadow zone centres and hysteresis are authored in the source road plan.
    path.worldToLocal(planPoint.set(playerX, 0, playerZ));
    if (active) {
      // Lightweight zone check: only re-bake static shadow map when crossing into a new campus zone.
      const preset = rig.getPreset();
      const next = pickZone(planPoint.x, planPoint.z, currentZoneId);
      if (focused !== gateFocus || next.id !== currentZoneId || preset !== currentZonePreset) {
        applyZoneShadow(next, preset);
      }
      return;
    }
    active = true;
    try {
      apply(planPoint.x, planPoint.z);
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
    sky.dispose();
    horizon.dispose();
    noise.dispose();
    students?.dispose();
    road.dispose();
    lens.dispose();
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
    garden?.dispose();
    palms.forEach(({ artwork }) => artwork.dispose());
    campusFoliage.dispose();
    shadowPerf.dispose();
    shadowBal.dispose();
    shadowFine.dispose();
  }

  return {
    changeWeather(next: Weather) {
      if (weather === next) return;
      // The layout is unchanged. Keep the cached tree contacts and ground samples.
      suspend(false, true);
      weather = next;
    },
    setActivity(on: boolean) {
      activity = on;
      if (!on && students) scene.remove(students.group);
    },
    tick(dt: number) {
      elapsed += dt;
    },
    animated: () => enabled && active && activity && visiblePeople > 0,
    render(view: T.PerspectiveCamera) {
      // Cap distant geometry once haze dominates on low-power devices. Restore the
      // camera so Classic, map projections and saved poses use their own ranges.
      const far = view.far;
      const previousY = view.position.y;
      const previousFov = view.fov;
      origin.worldToLocal(gateFrame.copy(view.position));
      const framing =
        opts?.frameEntrance && arrivalStudyEnabled
          ? entranceFraming(gateFrame.x, gateFrame.z, -view.getWorldDirection(front).z, view.aspect)
          : 0;
      if (framing > 0) {
        orientation.copy(view.quaternion);
        applyEntranceLens(view, gateFrame.y, renderer.getSize(viewport).height, framing);
      }
      view.far = Math.min(rig.getPreset() === 'conservative' ? 315 : 395, 1.98 / settings[weather].density);
      view.updateProjectionMatrix();
      try {
        if (activity) {
          students ??= makeStudents(sampleGround, path);
          if (!students.group.parent) scene.add(students.group);
          view.updateMatrixWorld();
          visiblePeople = students.update(elapsed, view);
        }
        road.update(scene, view, weather);
        lens.render(scene, view, rig.getPreset() === 'conservative');
      } finally {
        if (framing > 0) {
          view.clearViewOffset();
          view.quaternion.copy(orientation);
          view.position.y = previousY;
          view.fov = previousFov;
          view.updateMatrixWorld();
        }
        view.far = far;
        view.updateProjectionMatrix();
      }
    },
    set: (value: boolean) => {
      enabled = value;
    },
    isEnabled: () => enabled,
    getStats: () => ({
      enabled,
      active,
      zone: currentZoneId,
      weather,
      activity,
      visiblePeople: active && activity ? visiblePeople : 0,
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
