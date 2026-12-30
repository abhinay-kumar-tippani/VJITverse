import { detailedEntrance } from '../world/entrance';
import { glazing } from '../world/glass';
import { makeVerge } from '../world/verge';
import * as T from 'three';
import type { CampusState } from '../../campus';
import type { GroundSampler } from '../../collision';
import type { LightingRig } from '../../lighting';
import { project } from '../arrival-v1/surfaces';
import { buildABlockDetail } from './a-block';
import {
  buildMaskedCentreDashesGeometry,
  buildRightEdgeContext,
  buildRightPierPots,
} from './gate-and-avenue';
import { createStudyTile, type StudyKind, type StudyTile } from './textures';
import { buildRefinedArrivalTrees } from './trees';

export const STUDY_ARRIVAL_SHADOW = { id: 'arrival', cx: 28, cz: -49, half: 65 };
export const STUDY_SHADOW_RES = 2048;

export function createArrivalStudy07(
  scene: T.Scene,
  renderer: T.WebGLRenderer,
  campus: CampusState,
  rig: LightingRig,
  barkBase: T.MeshStandardMaterial,
  _sampleGround: GroundSampler,
  gateGlass: T.Material,
) {
  let active = false;
  let probeReady = false;
  const undo: Array<() => void> = [];
  const tiles = new Map<StudyKind, StudyTile>();
  const projCache = new Map<string, T.BufferGeometry>();
  let dashesCopy: T.BufferGeometry | null = null;

  const getTile = (kind: StudyKind) => {
    if (!tiles.has(kind)) tiles.set(kind, createStudyTile(kind));
    return tiles.get(kind)!;
  };
  const getProj = (mesh: T.Mesh, kind: StudyKind) => {
    const key = mesh.uuid + ':' + kind;
    if (!projCache.has(key)) projCache.set(key, project(mesh, getTile(kind).size));
    return projCache.get(key)!;
  };

  // Dedicated high-resolution local R8 window reflection probe (baked ONCE per session).
  const r8Target = new T.WebGLCubeRenderTarget(128, {
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
    magFilter: T.LinearFilter,
  });
  const r8Probe = new T.CubeCamera(0.25, 82, r8Target);
  const r8Glass = glazing(r8Target, 0xe9f6ff, 0x18252c, 1.15, r8Probe.position);
  r8Glass.name = 'ArrivalStudy07 / R8 local glazing';

  const studyTrees = buildRefinedArrivalTrees(barkBase);
  const pierPots = buildRightPierPots(studyTrees.leafMat);
  const rightEdge = buildRightEdgeContext(studyTrees.clusterGeo, studyTrees.leafMat);
  const aBlockDetail = buildABlockDetail();
  const verge = makeVerge();
  const architecture = detailedEntrance(
    campus.rootById.get('G0')!,
    getTile('granitePale').material,
    gateGlass,
  );

  // Fit the arrival zone and keep the shadow stable through the first junction.
  const arrivalShadow = rig.sun.shadow.clone();
  arrivalShadow.mapSize.setScalar(Math.min(STUDY_SHADOW_RES, renderer.capabilities.maxTextureSize));
  Object.assign(arrivalShadow.camera, {
    left: -STUDY_ARRIVAL_SHADOW.half,
    right: STUDY_ARRIVAL_SHADOW.half,
    top: STUDY_ARRIVAL_SHADOW.half,
    bottom: -STUDY_ARRIVAL_SHADOW.half,
    near: 20,
    far: 320,
  });
  arrivalShadow.camera.updateProjectionMatrix();
  arrivalShadow.bias = -0.00045;
  arrivalShadow.normalBias = 0.055;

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

  function pickStudyFinish(groupId: string, name: string, rawMatName: string): StudyKind | undefined {
    if (/__type|School_name|A services|Lobby/i.test(name)) return undefined;
    const mat = rawMatName.split('_pilot_')[0];
    if (groupId === 'G0') {
      if (/^G0____Granite/.test(name)) {
        if (/^(Metal|steel)$/i.test(mat)) return 'steelPainted';
        return name.endsWith('_3') ? 'graniteTrim' : 'granitePale';
      }
      if (/^G0____Open_diamond/.test(name)) return 'latticeCream';
      if (/^G0____Open_steel/.test(name)) return 'steelPainted';
      if (/^G0____(Left_gatehouse|Boundary_wall)/.test(name)) {
        if (/^(Stone|Shade|granite|graniteDark)$/i.test(mat)) return 'granitePale';
        if (/^(Ivory|Pearl|Foam|limewash)$/i.test(mat)) return 'plasterWarm';
      }
    }
    if (groupId === 'R8') {
      if (/^R8____(Facade|Structure)/.test(name) && /^(Pearl|Ivory|Shade|limewash)$/i.test(mat))
        return 'plasterWarm';
      if (/^R8____Courtyard_galleries/.test(name) && /^(Pearl|Ivory|Shade|limewash)$/i.test(mat))
        return 'plasterWarm';
    }
    if (groupId === 'PATH') {
      if (name === 'PATH____East_avenue_2') return 'asphaltDry';
      // Eliminate checkerboard strip along both verges of the avenue!
      if (name === 'PATH____East_avenue_1') return 'vergeStone';
      if (/^PATH____A_and_B/.test(name) && !/^(Turf|grass)$/i.test(mat)) return 'footpathSoft';
      if (/^PATH____G0/.test(name)) return 'asphaltDry';
      if (name === 'PATH____Avenue_kerbs_and_crossings_1') return 'kerbYellowWorn';
      if (name === 'PATH____Avenue_kerbs_and_crossings_2') return 'kerbBlackWorn';
    }
    return undefined;
  }

  function apply() {
    const g0 = campus.rootById.get('G0')!;
    const r8 = campus.rootById.get('R8')!;
    const pathRoot = campus.rootById.get('PATH')!;
    const treesRoot = campus.rootById.get('TREES')!;

    // 1. Replace arrival-v1's 23 near-avenue trees & pier foliage with Phase 7 natural trees + 3 terracotta pots.
    treesRoot.traverse((obj) => {
      if (obj.name === 'Arrival / tree line' || obj.name === 'Arrival / pier foliage')
        swap(obj, 'visible', false);
    });
    g0.traverse((obj) => {
      if (obj.name === 'Arrival / pier foliage' || obj.name === 'Pier garden') swap(obj, 'visible', false);
    });
    attach(treesRoot, studyTrees.group);
    attach(treesRoot, rightEdge.group);
    attach(g0, pierPots.group);
    attach(g0, verge.gate);
    attach(pathRoot, verge.paths);
    attach(r8, aBlockDetail.group);

    // 2. Refine G0 / R8 / PATH entrance materials cleanly (without altering rest of campus!).
    const r8GlassMeshes: T.Mesh[] = [];
    for (const [id, root] of [
      ['G0', g0],
      ['R8', r8],
      ['PATH', pathRoot],
    ] as const) {
      root.traverseVisible((m) => {
        if (!(m instanceof T.Mesh) || !(m.material instanceof T.MeshStandardMaterial)) return;
        // Reversibly mask unverified white centre dashes over the photographed entrance stretch.
        if (id === 'PATH' && m.name === 'PATH____East_avenue_3') {
          if (!dashesCopy) dashesCopy = buildMaskedCentreDashesGeometry(m, pathRoot);
          if (dashesCopy) swap(m, 'geometry', dashesCopy);
          return;
        }
        // Swap R8 glazing onto dedicated high-res local reflection probe.
        if (id === 'R8' && /^R8____Facade/.test(m.name) && /glazed reflection/i.test(m.material.name)) {
          r8GlassMeshes.push(m);
          swap(m, 'material', r8Glass);
          return;
        }
        const rawMatName = m.material.name.replace(/^Campus \/ |^Arrival \/ /, '');
        const kind = pickStudyFinish(id, m.name, rawMatName);
        if (!kind || !m.geometry.getAttribute('normal')) return;
        swap(m, 'geometry', getProj(m, kind));
        swap(m, 'material', getTile(kind).material);
        if (kind === 'asphaltDry') swap(m, 'receiveShadow', true);
      });
    }

    // Include footpaths mapped by campus-v1.
    pathRoot.traverseVisible((m) => {
      if (!(m instanceof T.Mesh) || !(m.material instanceof T.MeshStandardMaterial)) return;
      if (
        m.name === 'PATH____A_and_B_2' ||
        (m.name.startsWith('PATH____A_and_B') && m.material.name.includes('sidewalk'))
      ) {
        swap(m, 'geometry', getProj(m, 'footpathSoft'));
        swap(m, 'material', getTile('footpathSoft').material);
      }
    });

    for (const item of architecture.original) swap(item, 'visible', false);
    attach(g0, architecture.group);

    scene.updateMatrixWorld(true);

    // 4. Bake dedicated local R8 reflection probe ONCE (avoids 140m-away lawn cube & blocky squares!).
    if (!probeReady) {
      r8GlassMeshes.forEach((m) => {
        m.visible = false;
      });
      try {
        r8Probe.position.set(21.5, 4.4, 11.5);
        r8.localToWorld(r8Probe.position);
        r8Probe.update(renderer, scene);
        probeReady = true;
      } finally {
        r8GlassMeshes.forEach((m) => {
          m.visible = true;
        });
      }
    }
    renderer.shadowMap.needsUpdate = true;
  }

  function suspend(invalidate = false) {
    if (invalidate) probeReady = false;
    if (!active) return;
    while (undo.length) undo.pop()!();
    active = false;
  }

  return {
    arrivalShadow,
    groupGlass: architecture.group.children.filter(
      (item): item is T.Mesh => item instanceof T.Mesh && item.material === gateGlass,
    ),
    isActive: () => active,
    apply() {
      if (active) return;
      active = true;
      try {
        apply();
      } catch (err) {
        suspend();
        throw err;
      }
    },
    suspend,
    dispose() {
      suspend();
      tiles.forEach((t) => t.dispose());
      tiles.clear();
      projCache.forEach((g) => g.dispose());
      projCache.clear();
      dashesCopy?.dispose();
      dashesCopy = null;
      r8Target.dispose();
      r8Glass.dispose();
      arrivalShadow.dispose();
      studyTrees.dispose();
      pierPots.dispose();
      rightEdge.dispose();
      aBlockDetail.dispose();
      verge.dispose();
      architecture.dispose();
    },
  };
}
