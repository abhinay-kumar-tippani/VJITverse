import * as T from 'three';

// Offset reflections at the nearby gatehouse and A Block. The shared distant
// buildings keep an environment reflection without the local parallax offset.
export function glazing(
  target: T.WebGLCubeRenderTarget,
  tint: number,
  base: number,
  strength: number,
  localProbe?: T.Vector3,
  radius = 20,
) {
  const mat = new T.MeshStandardMaterial({ color: base, roughness: 0.21, metalness: 0.1 });
  mat.name = 'Campus / glazed reflection';
  mat.customProgramCacheKey = () => 'vj-local-glazing-2';
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      surroundings: { value: target.texture },
      tint: { value: new T.Color(tint) },
      strength: { value: strength },
      probe: { value: localProbe ?? new T.Vector3() },
      invRange: { value: localProbe ? 1 / radius : 0 },
    });
    shader.vertexShader =
      'varying vec3 glassPoint;\n' +
      shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nglassPoint=(modelMatrix*vec4(transformed,1.)).xyz;',
      );
    shader.fragmentShader =
      `
      varying vec3 glassPoint;
      uniform samplerCube surroundings;
      uniform vec3 tint,probe;
      uniform float strength,invRange;
    ` +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      vec3 v=normalize(vViewPosition);
      vec3 direction=inverseTransformDirection(reflect(-v,normal),viewMatrix);
      vec3 q=(glassPoint-probe)*invRange;
      q /= max(1.,length(q)*1.25);
      float b=dot(q,direction);
      vec3 r=q+direction*(sqrt(max(.01,b*b+1.-dot(q,q)))-b);
      vec3 env=textureCube(surroundings,r,invRange > 0. ? .44 : 1.55).rgb;
      float fresnel=.31+.56*pow(1.-clamp(dot(v,normal),0.,1.),3.);
      float row=fract((glassPoint.y-1.2)/3.7);
      float blind=smoothstep(.2,.9,row)*(.72+.28*sin(glassPoint.y*37.));
      vec3 inside=diffuseColor.rgb*.43 + vec3(.012,.017,.018)*blind;
      outgoingLight=mix(outgoingLight*.23+inside,env*tint,clamp(fresnel*strength,0.,.94));
      #include <opaque_fragment>
    `,
      );
  };
  return mat;
}
