import * as THREE from 'three';

/**
 * Görüntü zinciri: HDR sahne (MSAA) -> temas gölgesi -> zamansal kenar yumuşatma ve büyütme -> parlama -> ton, keskinlik.
 * Zamansal adım her karede piksel içinde farklı bir noktayı çizer ve önceki kareleri hareketi izleyerek biriktirir;
 * düşük çizim çözünürlüğünde bile tam çözünürlükte sonuç verir.
 */
// dpr: ekran ölçeği sınırı, max: çıkıştaki en fazla piksel (milyon), scale: sahnenin çizildiği oran
export const LEVELS = {
  ultra: { dpr: 2, max: 8.3, scale: 1, samples: 4, ao: 14 },
  dengeli: { dpr: 1.25, max: 2.0745, scale: .8, samples: 0, ao: 10 },
  performans: { dpr: 1, max: 1.4405, scale: .62, samples: 0, ao: 0 },
};
const ORDER = ['ultra', 'dengeli', 'performans'], MIPS = 6;

const VERT = 'varying vec2 uv0; void main(){ uv0=uv; gl_Position=vec4(position.xy,0.,1.); }';
const pass = (fragmentShader, uniforms, extra = {}) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
  uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, v]) => [k, { value: v }])), ...extra });
const DEPTH = `uniform highp sampler2D depth; uniform mat4 invProj;
  vec3 viewAt(vec2 p){ vec4 v=invProj*vec4(p*2.-1.,texture2D(depth,p).r*2.-1.,1.); return v.xyz/v.w; }`;

const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

export function createGraphics(renderer, scene, camera) {
  renderer.info.autoReset = true;
  const ok = !!renderer.extensions.has('EXT_color_buffer_float') || !!renderer.extensions.has('EXT_color_buffer_half_float');
  const quad = new THREE.Mesh(new THREE.BufferGeometry()
    .setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
    .setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2)));
  quad.frustumCulled = false; const flat = new THREE.Scene(); flat.add(quad); const eye = new THREE.Camera();
  const draw = (mat, target) => { quad.material = mat; renderer.setRenderTarget(target); renderer.render(flat, eye); };
  const target = (w, h, opt = {}) => new THREE.WebGLRenderTarget(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)), { type: THREE.HalfFloatType, depthBuffer: false, ...opt });

  const occlude = pass(`varying vec2 uv0; uniform sampler2D color; uniform float frame, focal; ${DEPTH}
    void main(){ vec4 c=texture2D(color,uv0); float ao=0.;
      #if SAMPLES > 0
      float raw=texture2D(depth,uv0).r; vec3 p=viewAt(uv0); float R=1.5, px=R*focal/-p.z;
      if(raw<1. && px>.003){
        vec2 t=1./vec2(textureSize(depth,0));
        vec3 l=p-viewAt(uv0-vec2(t.x,0.)), r=viewAt(uv0+vec2(t.x,0.))-p, d=p-viewAt(uv0-vec2(0.,t.y)), u=viewAt(uv0+vec2(0.,t.y))-p;
        vec3 n=normalize(cross(abs(l.z)<abs(r.z)?l:r, abs(d.z)<abs(u.z)?d:u));
        float a0=6.2832*fract(52.9829189*fract(dot(gl_FragCoord.xy+5.588238*frame,vec2(.06711056,.00583715))));
        px=min(px,.25); float asp=t.y/t.x;
        for(int i=0;i<SAMPLES;i++){ float k=(float(i)+.5)/float(SAMPLES), a=a0+float(i)*2.39996; vec2 o=vec2(cos(a)/asp,sin(a))*px*k;
          vec3 v=viewAt(uv0+o)-p; float q=dot(v,v); ao+=max(0.,dot(v,n)-.02+p.z*.0006)/(q+.02)*max(0.,1.-q/(R*R))*k; }
        ao=clamp(ao*2.6/float(SAMPLES),0.,.8)*smoothstep(.003,.012,px); }
      #endif
      float lum=dot(c.rgb,vec3(.2126,.7152,.0722)); gl_FragColor=vec4(min(c.rgb,vec3(60.))*(1.-ao*(1.-smoothstep(.9,2.,lum))),1.); }`,
  { color: null, depth: null, invProj: new THREE.Matrix4(), frame: 0, focal: 1 }, { defines: { SAMPLES: 14 } });

  const temporal = pass(`varying vec2 uv0; uniform sampler2D color, history; uniform vec2 jitter, size, outSize; uniform mat4 proj, toLocal, movedWorld, movedCraft; uniform float fresh; ${DEPTH}
    vec3 enc(vec3 c){ c/=1.+max(c.r,max(c.g,c.b)); return vec3(dot(c,vec3(.25,.5,.25)),dot(c,vec3(.5,0.,-.5)),dot(c,vec3(-.25,.5,-.25))); }
    vec3 dec(vec3 y){ vec3 c=max(vec3(0.),vec3(y.x+y.y-y.z,y.x+y.z,y.x-y.y-y.z)); return c/max(1e-3,1.-max(c.r,max(c.g,c.b))); }
    vec3 past(vec2 uv){ vec2 p=uv*outSize, c=floor(p-.5)+.5, f=p-c, w0=f*(-.5+f*(1.-.5*f)), w1=1.+f*f*(-2.5+1.5*f), w2=f*(.5+f*(2.-1.5*f)), w3=f*f*(-.5+.5*f), w=w1+w2;
      vec2 a=(c-1.)/outSize, m=(c+w2/w)/outSize, b=(c+2.)/outSize;
      vec4 s=vec4(texture2D(history,vec2(m.x,a.y)).rgb,1.)*w.x*w0.y+vec4(texture2D(history,vec2(a.x,m.y)).rgb,1.)*w0.x*w.y+vec4(texture2D(history,m).rgb,1.)*w.x*w.y
        +vec4(texture2D(history,vec2(b.x,m.y)).rgb,1.)*w3.x*w.y+vec4(texture2D(history,vec2(m.x,b.y)).rgb,1.)*w.x*w3.y; return max(vec3(0.),s.rgb/s.a); }
    void main(){ vec2 at=uv0*size+jitter; ivec2 base=ivec2(floor(at)), top=ivec2(size)-1;
      vec3 m1=vec3(0.), m2=vec3(0.), sum=vec3(0.); float ws=0., near=2.; ivec2 nq=clamp(base,ivec2(0),top);
      for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ ivec2 q=clamp(base+ivec2(x,y),ivec2(0),top); vec3 c=enc(texelFetch(color,q,0).rgb);
        vec2 d=vec2(base+ivec2(x,y))+.5-at; float w=exp(-2.4*dot(d,d)); sum+=c*w; ws+=w; m1+=c; m2+=c*c;
        float z=texelFetch(depth,q,0).r; if(z<near){ near=z; nq=q; } }
      vec3 cur=sum/ws; m1/=9.; vec3 dev=sqrt(max(vec3(0.),m2/9.-m1*m1))*1.3;
      vec2 nuv=(vec2(nq)+.5)/size; vec4 v=invProj*vec4(nuv*2.-1.,near*2.-1.,1.); v/=v.w;
      vec3 l=(toLocal*v).xyz; bool craft=near<1. && abs(l.x)<8.5 && l.y>.12 && l.y<6.5 && abs(l.z)<13.;
      vec4 a=proj*v, b=proj*((craft?movedCraft:movedWorld)*v); vec2 old=uv0-(a.xy/a.w-b.xy/b.w)*.5;
      float keep=fresh>.5||old.x<0.||old.y<0.||old.x>1.||old.y>1.?0.:.92;
      vec3 h=enc(past(old)); vec3 k=(h-m1)/max(dev,vec3(1e-4)); float o=max(abs(k.x),max(abs(k.y),abs(k.z))); if(o>1.) h=m1+(h-m1)/o;
      gl_FragColor=vec4(dec(mix(cur,h,keep)),1.); }`,
  { color: null, history: null, depth: null, invProj: new THREE.Matrix4(), proj: new THREE.Matrix4(), toLocal: new THREE.Matrix4(), movedWorld: new THREE.Matrix4(), movedCraft: new THREE.Matrix4(), jitter: new THREE.Vector2(), size: new THREE.Vector2(), outSize: new THREE.Vector2(), fresh: 1 });

  const down = pass(`varying vec2 uv0; uniform sampler2D color; uniform float first; void main(){ vec2 t=1./vec2(textureSize(color,0)); vec3 s=vec3(0.);
      #define T(x,y) texture2D(color,uv0+vec2(x,y)*t).rgb
      s+=T(0.,0.)*.125+(T(-1.,-1.)+T(1.,-1.)+T(-1.,1.)+T(1.,1.))*.125+(T(-2.,0.)+T(2.,0.)+T(0.,2.)+T(0.,-2.))*.0625+(T(-2.,-2.)+T(2.,-2.)+T(-2.,2.)+T(2.,2.))*.03125;
      if(first>.5){ float l=max(s.r,max(s.g,s.b)); s*=smoothstep(.95,2.2,l); s=min(s,vec3(14.)); } gl_FragColor=vec4(s,1.); }`, { color: null, first: 0 });
  const up = pass(`varying vec2 uv0; uniform sampler2D color; void main(){ vec2 t=1.2/vec2(textureSize(color,0)); vec3 s=texture2D(color,uv0).rgb*4.;
      s+=(texture2D(color,uv0+vec2(t.x,0.)).rgb+texture2D(color,uv0-vec2(t.x,0.)).rgb+texture2D(color,uv0+vec2(0.,t.y)).rgb+texture2D(color,uv0-vec2(0.,t.y)).rgb)*2.;
      s+=texture2D(color,uv0+t).rgb+texture2D(color,uv0-t).rgb+texture2D(color,uv0+vec2(t.x,-t.y)).rgb+texture2D(color,uv0+vec2(-t.x,t.y)).rgb; gl_FragColor=vec4(s/16.,1.); }`,
  { color: null }, { blending: THREE.AdditiveBlending });

  const final = pass(`varying vec2 uv0; uniform sampler2D color, bloom; uniform highp sampler2D depth; uniform float time, heat, near, far, sharp; uniform vec4 jetA, jetB;
    float hash(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
    float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
    vec3 sq(vec3 c){ return c/(1.+max(c.r,max(c.g,c.b))); }
    void main(){ vec2 uv=uv0, t=1./vec2(textureSize(color,0));
      if(heat>.01){ // egzozun arkasında titreşen sıcak hava
        float asp=t.y/t.x; vec2 a=jetA.xy, b=jetB.xy, ab=(b-a)*vec2(asp,1.), q=(uv-a)*vec2(asp,1.); float k=clamp(dot(q,ab)/max(1e-6,dot(ab,ab)),0.,1.), rad=mix(jetA.w,jetB.w,k), d=length(q-ab*k);
        float z=texture2D(depth,uv).r*2.-1.; z=2.*near*far/(far+near-z*(far-near));
        float m=heat*smoothstep(rad,rad*.2,d)*(1.-k)*step(jetA.z-1.,z); if(m>.001) uv+=m*min(rad,.12)*.045*(vec2(vn(uv0*vec2(asp,1.)/rad*3.+vec2(0.,time*9.)),vn(uv0*vec2(asp,1.)/rad*3.+vec2(7.,-time*8.)))-.5); }
      vec3 c=texture2D(color,uv).rgb, s=sq(c), n=sq(texture2D(color,uv+vec2(0.,t.y)).rgb), o=sq(texture2D(color,uv-vec2(0.,t.y)).rgb), e=sq(texture2D(color,uv+vec2(t.x,0.)).rgb), w=sq(texture2D(color,uv-vec2(t.x,0.)).rgb);
      vec3 lo=min(s,min(min(n,o),min(e,w))), hi=max(s,max(max(n,o),max(e,w))); s=clamp(s+(s*4.-n-o-e-w)*sharp,lo-(hi-lo)*.12,hi+(hi-lo)*.12); s=clamp(s,vec3(0.),vec3(.995)); c=s/(1.-max(s.r,max(s.g,s.b)));
      c+=texture2D(bloom,uv).rgb*.16; vec2 v=uv0-.5; c*=1.-.42*dot(v,v);
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      float l=dot(gl_FragColor.rgb,vec3(.2126,.7152,.0722)); gl_FragColor.rgb=max(vec3(0.),mix(vec3(l),gl_FragColor.rgb,1.1));
      #include <colorspace_fragment>
      gl_FragColor.rgb+=(hash(gl_FragCoord.xy+fract(time)*61.)-.5)/160.; }`,
  { color: null, bloom: null, depth: null, time: 0, heat: 0, near: .1, far: 100, sharp: .3, jetA: new THREE.Vector4(), jetB: new THREE.Vector4() }, { toneMapped: true });

  let level = 'dengeli', auto = true, W = 1, H = 1, main, lit, hist = [], chain = [], frame = 0, fresh = true, slow = 0, ema = 16;
  const size = new THREE.Vector2(), prevView = new THREE.Matrix4(), prevCraft = new THREE.Matrix4(), inv = new THREE.Matrix4(), craft = { model: null, jets: null }, a = new THREE.Vector3(), b = new THREE.Vector3();
  const drop = () => { main?.depthTexture.dispose(); for (const t of [main, lit, ...hist, ...chain]) t?.dispose(); };
  function build() {
    const L = LEVELS[level]; renderer.getSize(size); renderer.setPixelRatio(Math.min(devicePixelRatio, L.dpr, Math.sqrt(L.max * 1e6 / Math.max(1, size.x * size.y))));
    renderer.getDrawingBufferSize(size); W = size.x; H = size.y; drop();
    const { scale, samples, ao } = LEVELS[level], w = Math.round(W * scale), h = Math.round(H * scale);
    main = target(w, h, { depthBuffer: true, samples, depthTexture: new THREE.DepthTexture(w, h, THREE.FloatType) });
    lit = target(w, h, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    hist = [target(W, H), target(W, H)]; chain = [...Array(MIPS)].map((_, i) => target(W / 2 ** (i + 1), H / 2 ** (i + 1)));
    if (occlude.defines.SAMPLES !== ao) { occlude.defines.SAMPLES = ao; occlude.needsUpdate = true; }
    temporal.uniforms.size.value.set(w, h); temporal.uniforms.outSize.value.set(W, H); final.uniforms.sharp.value = level === 'ultra' ? .26 : .4; fresh = true;
  }
  const project = (p, out, radius) => { a.copy(p).applyMatrix4(camera.matrixWorldInverse); const z = -a.z; a.applyMatrix4(camera.projectionMatrix); out.set(a.x * .5 + .5, a.y * .5 + .5, z, radius * camera.projectionMatrix.elements[5] * .5 / Math.max(.5, z)); };

  return {
    get level() { return level; }, get auto() { return auto; }, supported: ok,
    /** 'otomatik' ya da LEVELS'tan biri */
    set(name) { auto = name === 'otomatik'; level = auto ? 'dengeli' : name; slow = 0; ema = 16; if (ok) build(); },
    resize() { if (ok) build(); },
    /** Kamera birden yer değiştirdiğinde eski kareleri unut */
    cut() { fresh = true; },
    /** model: kendi hareketi izlenecek uçak, jets: [nozul, yarıçap] yerel noktası */
    track(model, jet, engine) { craft.model = model; craft.jet = jet; craft.engine = engine; },
    render(dt) {
      if (!ok) { renderer.setRenderTarget(null); renderer.render(scene, camera); return; }
      if (auto && dt < .3 && !document.hidden) { // yavaş kalırsa kaliteyi bir basamak indir
        ema += (dt * 1000 - ema) * .05; slow = ema > 24 ? slow + dt : 0;
        if (slow > 2.5 && level !== 'performans') { level = ORDER[ORDER.indexOf(level) + 1]; slow = 0; ema = 16; build(); }
      }
      frame = (frame + 1) % 16;
      const w = main.width, h = main.height, jx = halton(frame + 1, 2) - .5, jy = halton(frame + 1, 3) - .5;
      camera.updateMatrixWorld(); const proj = temporal.uniforms.proj.value.copy(camera.projectionMatrix);
      camera.projectionMatrix.elements[8] -= 2 * jx / w; camera.projectionMatrix.elements[9] -= 2 * jy / h; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      renderer.setRenderTarget(main); renderer.render(scene, camera);
      const ip = camera.projectionMatrixInverse;
      occlude.uniforms.color.value = main.texture; occlude.uniforms.depth.value = main.depthTexture; occlude.uniforms.invProj.value.copy(ip); occlude.uniforms.frame.value = frame; occlude.uniforms.focal.value = proj.elements[5] * .5;
      draw(occlude, lit);
      const u = temporal.uniforms, m = craft.model?.matrixWorld;
      u.color.value = lit.texture; u.depth.value = main.depthTexture; u.history.value = hist[0].texture; u.invProj.value.copy(ip); u.jitter.value.set(jx, jy); u.fresh.value = +fresh;
      if (fresh) { prevView.copy(camera.matrixWorldInverse); if (m) prevCraft.copy(m); }
      u.movedWorld.value.multiplyMatrices(prevView, camera.matrixWorld);
      if (m) { inv.copy(m).invert(); u.toLocal.value.multiplyMatrices(inv, camera.matrixWorld); u.movedCraft.value.multiplyMatrices(prevView, prevCraft).multiply(u.toLocal.value); prevCraft.copy(m); }
      prevView.copy(camera.matrixWorldInverse); fresh = false;
      draw(temporal, hist[1]); hist.reverse();
      camera.projectionMatrix.copy(proj); camera.projectionMatrixInverse.copy(proj).invert();

      let from = hist[0]; chain.forEach((t, i) => { down.uniforms.color.value = from.texture; down.uniforms.first.value = +(i === 0); draw(down, t); from = t; });
      const clear = renderer.autoClear; renderer.autoClear = false;
      for (let i = MIPS - 1; i > 0; i--) { up.uniforms.color.value = chain[i].texture; draw(up, chain[i - 1]); }
      renderer.autoClear = clear;

      const f = final.uniforms; f.color.value = hist[0].texture; f.bloom.value = chain[0].texture; f.depth.value = main.depthTexture; f.time.value = (f.time.value + dt) % 100; f.near.value = camera.near; f.far.value = camera.far;
      f.heat.value = 0;
      if (craft.jet && craft.engine.state.spool > .4 && craft.model.visible) {
        const long = 6 + 9 * craft.engine.state.ab; b.copy(craft.jet).applyMatrix4(m); project(b, f.jetA.value, 1.7); const front = f.jetA.value.z; b.copy(craft.jet); b.z -= long; b.applyMatrix4(m); project(b, f.jetB.value, 2.6);
        if (front > 1 && f.jetB.value.z > 1) f.heat.value = Math.min(1, (craft.engine.state.spool - .4) * 1.6);
      }
      draw(final, null);
    },
  };
}
