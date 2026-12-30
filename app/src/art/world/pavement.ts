import * as T from 'three';
import type { Weather } from './atmosphere';

const waterLevel = 0.196;

// Shared world-space signal across the road, gate threshold and other paths.
// Reuse the current geometry, normals, crossing paint and metric UVs.
export function pavement(renderer: T.WebGLRenderer, noise: T.Texture, path: T.Object3D) {
  const toPlan = new T.Matrix4();
  const reflected = new T.PerspectiveCamera();
  const target = new T.WebGLRenderTarget(1, 1);
  const matrix = new T.Matrix4();
  const resolution = new T.Vector2();
  const viewDir = new T.Vector3();
  const clip = new T.Plane();
  const plane = new T.Vector4();
  const corner = new T.Vector4();
  const mirror = { value: null as T.Texture | null };
  const wet = { value: 0 };
  const touched = new WeakSet<T.Material>();

  function decorate(material: T.MeshStandardMaterial) {
    if (touched.has(material)) return;
    touched.add(material);
    material.needsUpdate = true;
    const base = material.onBeforeCompile;
    const baseKey = material.customProgramCacheKey();
    material.customProgramCacheKey = () => baseKey + '-vj-path-weather-1';
    material.onBeforeCompile = (shader, r) => {
      base.call(material, shader, r);
      Object.assign(shader.uniforms, {
        toRoadPlan: { value: toPlan },
        patchMap: { value: noise },
        rain: wet,
        reflection: mirror,
        mirrorVP: { value: matrix },
      });
      shader.fragmentShader =
        `
        uniform sampler2D patchMap, reflection;
        uniform float rain;
        uniform mat4 mirrorVP, toRoadPlan;
      ` +
        shader.fragmentShader
          .replace(
            '#include <normal_fragment_begin>',
            `
        vec2 road = vVjWp.xz;
        vec3 patchA = texture2D(patchMap, road * vec2(.095,.063)).rgb;
        vec3 patchB = texture2D(patchMap, road.yx * .31 + patchA.rg * .055).rgb;
        vec3 grit = texture2D(patchMap, road * 1.05).rgb;
        vec2 plan = (toRoadPlan * vec4(vVjWp, 1.)).xz;
        float centre = 33.2 + 1.6*smoothstep(109.,164.,-plan.y)+1.2*smoothstep(164.,242.,-plan.y);
        float side = abs(plan.x - centre);
        float edge = smoothstep(3.1,4.05,side) * (1.-smoothstep(4.3,5.,side));
        float shoulder = edge * (1.-smoothstep(2.,6.,plan.y)) * smoothstep(-330.,-320.,plan.y);
        float mottling = (patchA.r-.5)*.32 + (patchB.g-.5)*.25 + (grit.b-.5)*.27;
        diffuseColor.rgb *= 1.+mottling;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.25,.16,.089), shoulder*patchB.r*.6);
        diffuseColor.rgb *= 1.-.22*shoulder;
        float puddle = smoothstep(.52,.61,patchA.r*.49 + patchB.r*.36 + grit.g*.15) * rain;
        diffuseColor.rgb *= 1. - .35 * rain - .23 * puddle;
        roughnessFactor = mix(roughnessFactor, .21, rain*.28+puddle*.72);
        #include <normal_fragment_begin>
      `,
          )
          .replace(
            '#include <opaque_fragment>',
            `
        if(rain>.5){
          vec4 q = mirrorVP * vec4(road.x, ${waterLevel}, road.y, 1.);
          vec2 uv = q.xy / q.w * .5 + .5;
          float grazing = 1. - clamp(dot(normalize(vViewPosition),normal),0.,1.);
          float visibility = smoothstep(.0,.07,min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y)));
          vec2 ripple = ((patchB.rg-.5)*.019 + (grit.gb-.5)*.013) * (1.-.52*puddle);
          vec3 refl = texture2D(reflection,uv+ripple).rgb;
          float amount=(.025+.10*grazing + puddle*(.19+.55*grazing*grazing))*visibility;
          outgoingLight=mix(outgoingLight,refl,amount);
        }
        #include <opaque_fragment>
      `,
          );
    };
  }

  // Mirror the camera across the pavement. Replacing the projection near plane
  // clips out the underside of the model. One low-resolution view covers all puddles.
  function update(scene: T.Scene, camera: T.PerspectiveCamera, weather: Weather) {
    toPlan.copy(path.matrixWorld).invert();
    wet.value = weather === 'rain' ? 1 : 0;
    if (!wet.value) return;
    renderer.getDrawingBufferSize(resolution);
    const scale = Math.min(0.42, 720 / resolution.x);
    target.setSize(Math.max(1, Math.round(resolution.x * scale)), Math.max(1, Math.round(resolution.y * scale)));
    camera.updateMatrixWorld();
    reflected.position.copy(camera.position);
    reflected.position.y = 2 * waterLevel - camera.position.y;
    camera.getWorldDirection(viewDir);
    viewDir.y *= -1;
    reflected.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    reflected.up.y *= -1;
    reflected.lookAt(viewDir.add(reflected.position));
    reflected.updateMatrixWorld();
    reflected.projectionMatrix.copy(camera.projectionMatrix);
    matrix.multiplyMatrices(reflected.projectionMatrix, reflected.matrixWorldInverse);
    clip.setComponents(0, 1, 0, -0.27).applyMatrix4(reflected.matrixWorldInverse);
    plane.set(clip.normal.x, clip.normal.y, clip.normal.z, clip.constant);
    corner.set(Math.sign(plane.x), Math.sign(plane.y), 1, 1).applyMatrix4(camera.projectionMatrixInverse);
    const dot = plane.dot(corner);
    if (dot <= 0.0001) {
      wet.value = 0;
      return;
    }
    plane.multiplyScalar(2 / dot);
    const m = reflected.projectionMatrix.elements;
    m[2] = plane.x;
    m[6] = plane.y;
    m[10] = plane.z + 1;
    m[14] = plane.w;
    reflected.projectionMatrixInverse.copy(reflected.projectionMatrix).invert();
    const prev = renderer.getRenderTarget();
    try {
      wet.value = 0;
      mirror.value = null;
      renderer.setRenderTarget(target);
      renderer.render(scene, reflected);
    } finally {
      renderer.setRenderTarget(prev);
      mirror.value = target.texture;
      wet.value = 1;
    }
  }
  return {
    decorate,
    update,
    dispose() {
      target.dispose();
    },
  };
}
