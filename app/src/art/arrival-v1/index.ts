import * as T from 'three';
import { planting, distantInstances } from './planting';
import { buildContactShadeGroup } from '../../pilot';
import type { GroundSampler } from '../../collision';
import type { CampusState } from '../../campus';
import type { LightingRig } from '../../lighting';
import { daylightSky, glazing, horizonSkirt, windowMullions, windowReturns } from './architecture';
import { finishFor, project, tile, type Finish } from './surfaces';

export function createArrival(
  scene: T.Scene,
  renderer: T.WebGLRenderer,
  campus: CampusState,
  rig: LightingRig,
  sampleGround: GroundSampler,
) {
  const { sun, hemi, fill } = rig;
  let enabled = false;
  let active = false;
  const undo: Array<() => void> = [];
  const tiles = new Map<Finish, ReturnType<typeof tile>>();
  const copies = new Map<T.Mesh, T.BufferGeometry>();
  let probesReady = false;
  const zones = ['G0', 'R8', 'PATH'];

  // Warm morning sun positioned east-southeast so G0 diamond lattice throws crisp diagonal shadows
  // across the apron & booth, while A Block east facade receives warm raking light & cool open shade.
  const sunPos = new T.Vector3(106, 86, 34);
  const sunTargetPos = new T.Vector3(28, 0, -48);
  const sunDir = sunPos.clone().sub(sunTargetPos).normalize();
  const sky = daylightSky(sunDir);
  sky.position.set(28, 0, -48);
  const skirt = horizonSkirt();

  const r8Root = campus.rootById.get('R8')!;
  const windows = windowReturns(r8Root);
  const mullions = windowMullions(r8Root);

  // Fast 128px cube probes (4x faster render than 256px) sampled at positive mip bias (+2.0/+3.2)
  // for silk-smooth architectural reflections without blocky pixel staircases.
  const probes = ['G0', 'R8'].map((id) => {
    const target = new T.WebGLCubeRenderTarget(128, {
      generateMipmaps: true,
      minFilter: T.LinearMipmapLinearFilter,
      magFilter: T.LinearFilter,
    });
    const probe = new T.CubeCamera(0.2, 320, target);
    const glass = glazing(target);
    return { id, target, probe, glass };
  });

  const soft = sun.shadow.clone();
  const fine = sun.shadow.clone();
  soft.mapSize.setScalar(1536);
  fine.mapSize.setScalar(Math.min(3072, renderer.capabilities.maxTextureSize));
  for (const s of [soft, fine]) {
    Object.assign(s.camera, {
      left: -82,
      right: 82,
      top: 76,
      bottom: -76,
      near: 20,
      far: 280,
    });
    s.camera.updateProjectionMatrix();
    s.bias = -0.00022;
    s.normalBias = 0.036;
  }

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

  function surface(kind: Finish) {
    if (!tiles.has(kind)) tiles.set(kind, tile(kind));
    return tiles.get(kind)!;
  }

  const trees = campus.rootById.get('TREES')!;
  const garden = planting(trees, surface('bark').material);
  const distant = new Map<T.InstancedMesh, T.InstancedBufferAttribute>();

  const sunColor = new T.Color(0xffe8c6);
  const hemiSkyColor = new T.Color(0xb7d6ff);
  const hemiGroundColor = new T.Color(0x9e8c77);
  const fogColor = new T.Fog(0xdbe7f0, 145, 560);

  function apply() {
    const details = rig.getPreset() === 'shadows';
    const dir = sun.position.clone();
    const target = sun.target.position.clone();
    undo.push(() => {
      sun.position.copy(dir);
      sun.target.position.copy(target);
    });
    sun.target.position.copy(sunTargetPos);
    sun.position.copy(sunPos);
    swap(sun, 'color', sunColor);
    swap(sun, 'intensity', 3.05);
    swap(hemi, 'color', hemiSkyColor);
    swap(hemi, 'groundColor', hemiGroundColor);
    swap(hemi, 'intensity', 1.24);
    swap(fill, 'intensity', 0.34);
    swap(renderer, 'toneMappingExposure', 1.04);
    swap(scene, 'fog', fogColor);
    swap(sun, 'shadow', details ? fine : soft);
    swap(sun, 'castShadow', true);
    swap(renderer.shadowMap, 'enabled', true);
    swap(renderer.shadowMap, 'autoUpdate', false);
    renderer.shadowMap.needsUpdate = true;

    for (const name of ['PilotSkyDome']) {
      const item = scene.getObjectByName(name);
      if (item) swap(item, 'visible', false);
    }
    attach(scene, sky);
    attach(scene, skirt);

    const legacy = scene.getObjectByName('PilotAvenueFoliage');
    if (!legacy?.visible) {
      // Soft contact AO only (prevents dark double-shadow blobs under real directional sun shadows).
      const contact = buildContactShadeGroup(campus, sampleGround);
      contact.group.name = 'Arrival / base shading';
      contact.group.traverse((item) => {
        if (item instanceof T.InstancedMesh && item.material instanceof T.MeshBasicMaterial) {
          item.material.opacity = 0.24;
        }
      });
      attach(scene, contact.group);
      undo.push(() => {
        contact.group.traverse((item) => {
          if (item instanceof T.InstancedMesh) {
            item.dispose();
            item.geometry.dispose();
            item.material.dispose();
          }
        });
        contact.texture.dispose();
      });
    }
    if (legacy?.visible) {
      legacy.traverse((m) => {
        if (!(m instanceof T.InstancedMesh)) return;
        if (!distant.has(m)) distant.set(m, distantInstances(m));
        swap(m, 'instanceMatrix', distant.get(m)!);
      });
    }
    garden.swaps.forEach((copy, mesh) => {
      if (mesh.visible) swap(mesh, 'geometry', copy);
    });
    trees.traverseVisible((m) => {
      if (
        !(m instanceof T.Mesh) ||
        !(
          m.name.startsWith('TREES____Avenue_') ||
          m.name.startsWith('TREES____Lawn_and_palms_') ||
          m.name.startsWith('TREES____Gate_grove_')
        )
      )
        return;
      const clipped = garden.trimHedges(m);
      if (clipped) swap(m, 'geometry', clipped);
      if (!m.name.startsWith('TREES____Avenue_11')) return;
      if (!garden.hedgeCopies.has(m)) garden.hedgeCopies.set(m, project(m, 1.3));
      swap(m, 'geometry', garden.hedgeCopies.get(m)!);
      swap(m, 'material', garden.core);
    });
    attach(trees, garden.group);
    attach(campus.rootById.get('G0')!, garden.pier);
    scene.updateMatrixWorld(true);

    const glassMeshes: T.Mesh[] = [];
    for (const id of zones) {
      const root = campus.rootById.get(id)!;
      root.traverseVisible((m) => {
        if (!(m instanceof T.Mesh) || !(m.material instanceof T.MeshStandardMaterial)) return;
        if (id !== 'PATH') {
          swap(m, 'castShadow', true);
          swap(m, 'receiveShadow', true);
        }
        if (
          /^(R8____Facade|G0____Left_gatehouse)/.test(m.name) &&
          /^(Glass|Glacier|Reflection|Shadow)$/.test(m.material.name)
        ) {
          glassMeshes.push(m);
          swap(m, 'material', probes.find((p) => p.id === id)!.glass);
          return;
        }
        const kind = finishFor(m.name, m.material.name);
        if (!kind || !m.geometry.getAttribute('normal')) return;
        const { size, material } = surface(kind);
        if (!copies.has(m)) copies.set(m, project(m, size));
        swap(m, 'geometry', copies.get(m)!);
        swap(m, 'material', material);
        swap(m, 'receiveShadow', true);
      });
    }
    attach(r8Root, windows);
    attach(r8Root, mullions);

    // Rebuild static reflection probes only on mode/geometry invalidation.
    if (probesReady) return;
    glassMeshes.forEach((m) => {
      m.visible = false;
    });
    try {
      for (const { id, probe } of probes) {
        const root = campus.rootById.get(id)!;
        // Position probes cleanly in open air over the avenue facing sky, trees and facade.
        if (id === 'R8') probe.position.set(27.0, 5.2, 2.0);
        else probe.position.set(0.0, 2.8, 7.5);
        root.localToWorld(probe.position);
        probe.update(renderer, scene);
      }
      probesReady = true;
    } finally {
      glassMeshes.forEach((m) => {
        m.visible = true;
      });
      renderer.shadowMap.needsUpdate = true;
    }
  }

  function suspend(invalidate = false) {
    if (invalidate) probesReady = false;
    if (!active) return;
    while (undo.length) undo.pop()!();
    renderer.shadowMap.needsUpdate = sun.castShadow;
    active = false;
  }

  function sync(walk: boolean) {
    if (!enabled || !walk) {
      suspend();
      return;
    }
    if (active) return;
    active = true;
    try {
      apply();
    } catch (error) {
      suspend();
      throw error;
    }
  }

  function dispose() {
    suspend();
    for (const { material: m } of tiles.values()) {
      m.map?.dispose();
      m.roughnessMap?.dispose();
      m.normalMap?.dispose();
      m.dispose();
    }
    copies.forEach((g) => g.dispose());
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
    probes.forEach((p) => {
      p.glass.dispose();
      p.target.dispose();
    });
    garden.dispose();
    soft.dispose();
    fine.dispose();
  }

  return {
    set: (value: boolean) => {
      enabled = value;
    },
    isEnabled: () => enabled,
    suspend,
    sync,
    dispose,
  };
}
