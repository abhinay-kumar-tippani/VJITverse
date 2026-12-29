import * as T from 'three';

// Keep the walk in linear light until the final pass. Use the existing depth buffer
// for small contact shadows so the scene and all its alpha-tested leaves draw once.
export function createLens(renderer: T.WebGLRenderer) {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const hdr = renderer.extensions.has('EXT_color_buffer_float');
  const samples: Int32Array = gl.getInternalformatParameter(
    gl.RENDERBUFFER,
    hdr ? gl.RGBA16F : gl.RGBA8,
    gl.SAMPLES,
  );
  const size = new T.Vector2();
  const target = new T.WebGLRenderTarget(1, 1, {
    type: hdr ? T.HalfFloatType : T.UnsignedByteType,
    samples: Math.min(samples[0] ?? 0, 4),
    depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
  });
  const uniforms = {
    frame: { value: target.texture },
    zMap: { value: target.depthTexture },
    pixel: { value: new T.Vector2() },
    projection: { value: new T.Vector2() },
    shift: { value: new T.Vector2() },
    clip: { value: new T.Vector2() },
  };
  const mat = new T.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms,
    vertexShader: `
      varying vec2 vUv;
      void main(){
        gl_Position=vec4(position.xy,0.,1.);
        vUv=position.xy*.5+.5;
      }`,
    fragmentShader: `
      varying vec2 vUv;
      uniform sampler2D frame, zMap;
      uniform vec2 pixel, projection, clip, shift;
      float depthAt(vec2 uv){
        float v=texture2D(zMap,uv).x;
        return clip.x / (1. - v * clip.y);
      }
      vec3 posAt(vec2 uv){
        return vec3((uv * 2. - 1. + shift) * projection,-1.) * depthAt(uv);
      }
      vec3 shorter(vec3 a, vec3 b){return abs(a.z)<abs(b.z)?a:b;}
      float contact(vec3 p, float noise){
        float dist=-p.z;
        if(dist>52.)return 1.;
        vec3 dx=shorter(posAt(vUv+vec2(pixel.x,0.))-p,p-posAt(vUv-vec2(pixel.x,0.)));
        vec3 dy=shorter(posAt(vUv+vec2(0.,pixel.y))-p,p-posAt(vUv-vec2(0.,pixel.y)));
        vec3 n=normalize(cross(dx,dy));
        float occlusion=0.;
        float angle=6.2831853*noise;
        vec2 dir=vec2(cos(angle),sin(angle));
        float radius=clamp(.31/(2.*projection.y*dist*pixel.y),3.,42.);
        for(int i=0;i<12;i++){
          float t=(float(i)+.6)/12.;
          vec2 stepUV=round(dir*(1.25+radius*t*t))*pixel;
          vec3 v=posAt(vUv+stepUV)-p;
          float d2=dot(v,v);
          float hemi=max(0.,dot(n,v)*inversesqrt(d2+.000016)-.105);
          occlusion+=hemi * max(0.,1.-d2*3.5);
          dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
        }
        return 1. - min(.55,occlusion*.175)*(1.-smoothstep(26.,52.,dist));
      }
      void main(){
        float noise=fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        vec3 c=texture2D(frame,vUv).rgb;
        vec3 p=posAt(vUv);
        float ao=contact(p,noise);
        vec3 glow=vec3(0.);
        for(int i=0;i<4;i++){
          vec2 d=vec2(i<2?-.95:.95,mod(float(i),2.)==0.?-.6:.6);
          glow+=max(vec3(0.),texture2D(frame,vUv+pixel*d*4.).rgb-.9);
        }
        vec2 r=vUv-.5;
        c=(c*ao+glow*.022)*(1.035-.48*dot(r,r));
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        float luma=dot(gl_FragColor.rgb,vec3(.2126,.7152,.0722));
        vec3 film=mix(vec3(luma),gl_FragColor.rgb,.95);
        film+=vec3(-.009,.006,.017)*(1.-smoothstep(.10,.48,luma));
        gl_FragColor.rgb=clamp(film+(noise-.5)*.009,0.,1.);
      }`,
  });
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const triangle = new T.Mesh(geo, mat);
  triangle.frustumCulled = false;
  const screen = new T.Scene();
  screen.add(triangle);
  const camera = new T.OrthographicCamera();
  let disabled = false;
  let checked = false;
  return {
    render(scene: T.Scene, view: T.PerspectiveCamera, performance: boolean) {
      renderer.getDrawingBufferSize(size);
      // Limit offscreen memory on small phones and oversized laptop displays.
      if (disabled || (performance && (size.x < 600 || size.x * size.y > 2200000))) {
        renderer.render(scene, view);
        return;
      }
      if (target.width !== size.x || target.height !== size.y) checked = false;
      target.setSize(size.x, size.y);
      uniforms.pixel.value.set(1 / size.x, 1 / size.y);
      uniforms.shift.value.set(view.projectionMatrix.elements[8], view.projectionMatrix.elements[9]);
      uniforms.projection.value.set(1 / view.projectionMatrix.elements[0], 1 / view.projectionMatrix.elements[5]);
      uniforms.clip.value.set(view.near, 1 - view.near / view.far);
      const prev = renderer.getRenderTarget();
      const reset = renderer.info.autoReset;
      try {
        renderer.setRenderTarget(target);
        if (!checked && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
          disabled = true;
        } else {
          checked = true;
          renderer.render(scene, view);
        }
      } finally {
        renderer.setRenderTarget(prev);
      }
      if (disabled) {
        renderer.render(scene, view);
        return;
      }
      try {
        renderer.info.autoReset = false;
        renderer.render(screen, camera);
      } finally {
        renderer.info.autoReset = reset;
      }
    },
    dispose() {
      target.dispose();
      mat.dispose();
      geo.dispose();
    },
  };
}
