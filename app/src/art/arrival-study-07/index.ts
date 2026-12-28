import * as T from 'three';
import type { CampusState } from '../../campus';
import type { GroundSampler } from '../../collision';
import type { LightingRig } from '../../lighting';
import { project } from '../arrival-v1/surfaces';
import { buildABlockDetail } from './a-block';
import { buildMaskedCentreDashesGeometry, buildRightEdgeContext, buildRightPierPots } from './gate-and-avenue';
import { createStudyTile, type StudyKind, type StudyTile } from './textures';
import { buildRefinedArrivalTrees } from './trees';

export const STUDY_ARRIVAL_SHADOW = { id: 'arrival', cx: 31, cz: -36, half: 52 };
export const STUDY_SHADOW_RES = 2048;

function makeR8Glazing(target: T.WebGLCubeRenderTarget) {
  const mat = new T.MeshStandardMaterial({
    color: 0x18252c,
    roughness: 0.16,
    metalness: 0.14,
  });
  mat.name = 'ArrivalStudy07 / R8 local glazing';
  mat.customProgramCacheKey = () => 'vj-campus-glass-v1';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.arrivalView = { value: target.texture };
    shader.uniforms.vjGlassTint = { value: new T.Color(0xdaecfa) };
    shader.uniforms.vjFresBoost = { value: 1.04 };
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
          'float vjFres = clamp((0.08 + 0.62 * pow(1.0 - vjNdv, 3.2)) * vjFresBoost, 0.0, 0.92);',
          // Higher-res local 256 px probe sampled at clean linear-mip LOD (+2.0 / +3.2): silky-smooth reflections!
          'vec3 vjEnv = mix(textureCube(arrivalView, vjRefl, 2.0).rgb, textureCube(arrivalView, vjRefl, 3.2).rgb, 0.45);',
          'float vjLocalY = fract((vVjGPos.y - 1.25) / 3.7);',
          'float vjBlind = 0.05 * smoothstep(0.42, 0.72, vjLocalY) * (0.65 + 0.35 * sin(vVjGPos.y * 28.0));',
          'vec3 vjInterior = diffuseColor.rgb * 0.48 + vec3(0.08, 0.11, 0.13) * vjBlind;',
          'vec3 vjSkyHint = vec3(0.58, 0.75, 0.90) * smoothstep(-0.08, 0.62, vjRefl.y) * 0.2;',
          'outgoingLight = mix(outgoingLight * 0.35 + vjInterior, (vjEnv * 0.88 + vjSkyHint) * vjGlassTint, vjFres * 0.9 + 0.18);',
          '#include <opaque_fragment>',
        ].join('\n'),
      );
  };
  return mat;
}

/**
 * Isolated, 100% reversible Phase 7 arrival-zone realism study (`/?daylight=1&arrivalStudy=1`).
 * Runs layered on top of `createCampusDaylight`, strictly inside G0 -> A Block -> avenue z >= -96.
 * Leaves default Enhanced daylight, Classic R05, saved preferences, and the rest of campus untouched.
 */
export function createArrivalStudy07(
  scene: T.Scene,
  renderer: T.WebGLRenderer,
  campus: CampusState,
  rig: LightingRig,
  barkBase: T.MeshStandardMaterial,
  _sampleGround: GroundSampler,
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
  const r8Target = new T.WebGLCubeRenderTarget(256, {
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
    magFilter: T.LinearFilter,
  });
  const r8Probe = new T.CubeCamera(0.25, 380, r8Target);
  const r8Glass = makeR8Glazing(r8Target);

  const studyTrees = buildRefinedArrivalTrees(barkBase);
  const pierPots = buildRightPierPots(studyTrees.leafMat);
  const rightEdge = buildRightEdgeContext(studyTrees.clusterGeo, studyTrees.leafMat);
  const aBlockDetail = buildABlockDetail();

  // Subtle crisp warm-daylight static shadow config strictly for the arrival zone (4.9 cm/texel at 2048!).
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
      if (/^R8____(Facade|Structure)/.test(name) && /^(Pearl|Ivory|Shade|limewash)$/i.test(mat)) return 'plasterWarm';
      if (/^R8____Courtyard_galleries/.test(name) && /^(Pearl|Ivory|Shade|limewash)$/i.test(mat)) return 'plasterWarm';
    }
    if (groupId === 'PATH') {
      if (name === 'PATH____East_avenue_2') return 'asphaltDry';
      // Eliminate checkerboard strip along both verges of the avenue!
      if (name === 'PATH____East_avenue_1') return 'vergeStone';
      if (/^PATH____A_and_B/.test(name) && !/^(Turf|grass)$/i.test(mat)) return 'footpathSoft';
      if (/^PATH____G0/.test(name)) return /^(Sand|soil)$/i.test(mat) ? 'soilApron' : 'paversWarm';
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
      if (obj.name === 'Arrival / tree line' || obj.name === 'Arrival / pier foliage') swap(obj, 'visible', false);
    });
    g0.traverse((obj) => {
      if (obj.name === 'Arrival / pier foliage' || obj.name === 'Pier garden') swap(obj, 'visible', false);
    });
    attach(treesRoot, studyTrees.group);
    attach(treesRoot, rightEdge.group);
    attach(g0, pierPots.group);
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
          if (!dashesCopy) dashesCopy = buildMaskedCentreDashesGeometry(m);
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
      });
    }

    // Also match PATH____East_avenue_1 / G0 / R8 meshes whose materials were already mapped by campus-v1
    pathRoot.traverseVisible((m) => {
      if (!(m instanceof T.Mesh) || !(m.material instanceof T.MeshStandardMaterial)) return;
      if (m.name === 'PATH____A_and_B_2' || (m.name.startsWith('PATH____A_and_B') && m.material.name.includes('sidewalk'))) {
        swap(m, 'geometry', getProj(m, 'footpathSoft'));
        swap(m, 'material', getTile('footpathSoft').material);
      } else if (m.name.startsWith('PATH____G0') && m.material.name.includes('soil')) {
        swap(m, 'geometry', getProj(m, 'soilApron'));
        swap(m, 'material', getTile('soilApron').material);
      } else if (m.name.startsWith('PATH____G0') && m.material.name.includes('pavers')) {
        swap(m, 'geometry', getProj(m, 'paversWarm'));
        swap(m, 'material', getTile('paversWarm').material);
      }
    });

    // 3. Re-orient sunlight subtly warmer to highlight lattice & avenue leaf shadows coherently.
    swap(rig.sun, 'intensity', 3.15);
    swap(rig.hemi, 'intensity', 1.18);
    swap(renderer, 'toneMappingExposure', 1.03);

    scene.updateMatrixWorld(true);

    // 4. Bake dedicated local R8 reflection probe ONCE (avoids 140m-away lawn cube & blocky squares!).
    if (!probeReady) {
      r8GlassMeshes.forEach((m) => {
        m.visible = false;
      });
      try {
        r8Probe.position.set(27.0, 4.4, -46.0);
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
    },
  };
}
