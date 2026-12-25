import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rand } from './util.js';

/** Doğa: gökyüzü, arazi, dağlar, ağaçlar, bulutlar. Hepsi hesapla üretilir, dış dosya yoktur */
export const SUN = new THREE.Vector3(.6, .5, .62).normalize(), HAZE = new THREE.Color().setRGB(.6, .72, .85);

const VN = /* glsl */`
  float h2(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*1.7+p.y); }
  float n2(vec2 x){ vec2 i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
  float f2(vec2 p){ return .5*n2(p)+.27*n2(p*2.03+3.)+.15*n2(p*4.1+7.)+.08*n2(p*8.3+1.); }`;

/** İrtifa: 0 yerde, 1 hizmet tavanında. Gökyüzü koyulaşır, pus incelir */
export const HIGH = { value: 0 };

export function buildSky() {
  const make = (env) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(3000, 48, 32), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: { sun: { value: SUN }, low: { value: HAZE }, high: env ? { value: 0 } : HIGH }, defines: { ENV: env ? 1 : 0 },
      vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform vec3 sun, low; uniform float high; varying vec3 d; ${VN}
        void main(){ vec3 v=normalize(d); float y=max(v.y,0.), m=max(0.,dot(v,sun));
          vec3 c=mix(low,vec3(.17,.36,.72),1.-exp(-y*(4.2+7.*high))); c=mix(c,vec3(.055,.16,.46),smoothstep(.25,1.,y)); c=mix(c,vec3(.02,.06,.22),high*.75*smoothstep(.02,.6,y));
          float warm=exp(-y*5.); c+=vec3(1.,.72,.42)*(pow(m,6.)*.16*(.4+warm)+pow(m,60.)*.3)+vec3(1.,.9,.75)*pow(m,900.)*2.5;
          #if ENV
            c=mix(c,vec3(dot(c,vec3(.3,.55,.15)))*vec3(1.02,1.,.98),.5); c=mix(c,vec3(.2,.22,.13),smoothstep(.02,-.06,v.y));
          #else
            c+=vec3(1.,.93,.82)*smoothstep(.99990,.99996,m)*45.;
            if(v.y>.03){ vec2 p=v.xz/(v.y+.16); float k=f2(p*vec2(.9,2.4)+f2(p*1.7)*1.3), q=smoothstep(.5,.86,k)*smoothstep(.03,.25,v.y)*.55*(1.-smoothstep(.4,.7,high)); c=mix(c,vec3(.98,.98,1.)+pow(m,8.)*.5,q); }
          #endif
          gl_FragColor=vec4(c,1.); }`,
    }));
    m.frustumCulled = false; m.renderOrder = -20; return m;
  };
  return { sky: make(false), envSky: make(true) };
}

/** Tarlalar, yollar, çalı sıraları; havaalanının çevresi biçilmiş çim. grass: yakın ayrıntı dokusu */
export function landMaterial(grass) {
  const m = new THREE.MeshStandardMaterial({ map: grass, roughness: 1, envMapIntensity: .7 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 wp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nwp=(modelMatrix*vec4(position,1.)).xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 wp; ${VN}
      vec3 crop(float h){ return h<.2?vec3(.115,.16,.05):h<.38?vec3(.19,.22,.075):h<.55?vec3(.36,.29,.13):h<.68?vec3(.25,.185,.115):h<.84?vec3(.085,.135,.045):vec3(.3,.3,.12); }`)
      .replace('#include <map_fragment>', `
      float far=length(vViewPosition), px=max(length(dFdx(wp)),length(dFdy(wp)));
      vec3 tex=texture2D(map,wp/90.).rgb, tex2=texture2D(map,wp.yx/613.+.3).rgb; float lum=dot(tex,vec3(.33)), lum2=dot(tex2,vec3(.33));
      vec2 q=wp+70.*vec2(n2(wp*.0013),n2(wp*.0013+9.)); q=mat2(.94,-.34,.34,.94)*q; vec2 cs=vec2(520.,340.), id=floor(q/cs), f=fract(q/cs); float sp=h2(id+3.7);
      if(sp>.35){ float ax=sp>.68?f.x:f.y; float k=floor(ax*2.); if(sp>.68){ f.x=fract(f.x*2.); id.x+=.5*k; cs.x*=.5; } else { f.y=fract(f.y*2.); id.y+=.5*k; cs.y*=.5; } }
      vec2 e2=min(f,1.-f)*cs; float e=min(e2.x,e2.y), h=h2(id*7.3+1.1);
      vec3 land=crop(h)*(.8+.45*f2(wp*.011+h*20.)); float ang=h*6.; float row=sin(dot(q,vec2(cos(ang),sin(ang)))*1.1); land*=1.+.13*row*(1.-smoothstep(.6,2.2,px));
      float wood=smoothstep(.6,.64,f2(wp*.0007+31.)); land=mix(land,vec3(.045,.075,.028)*(.55+1.*n2(wp*.09)),wood);
      float hedge=(1.-smoothstep(3.,5.+px,e+2.*n2(wp*.2)))*step(.3,h2(id+9.)); land=mix(land,vec3(.05,.08,.03),hedge*.85);
      vec2 rd=abs(fract(wp/vec2(2600.,3100.)+.37+.012*sin(wp.yx/700.))-.5)*vec2(2600.,3100.); float road=min(rd.x,rd.y); land=mix(land,vec3(.2,.195,.18),(1.-smoothstep(4.,5.+px,road))*.85);
      float port=smoothstep(60.,0.,max(max(-560.-wp.x,wp.x-460.),max(-900.-wp.y,wp.y-3250.))+40.*n2(wp*.01));
      vec3 lawn=mix(vec3(.12,.155,.052),vec3(.19,.195,.08),f2(wp*.018))*(1.+.07*sin(wp.x*.21)*(1.-smoothstep(4.,12.,px))); land=mix(land,lawn,port);
      land*=mix(1.,.45+lum*2.9,.75)*mix(1.,.5+lum2*2.6,.6); land*=1.+(n2(wp*3.1)+n2(wp*9.7)-1.)*.35*(1.-smoothstep(.05,.3,px));
      diffuseColor.rgb=land;`);
  };
  return m;
}

/** Asfalta leke, derz ve pürüz farkı ekler */
export function weather(m) {
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 wp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nwp=(modelMatrix*vec4(position,1.)).xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 wp; ${VN}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float px=max(length(dFdx(wp)),length(dFdy(wp))), stain=f2(wp*vec2(.09,.035)); diffuseColor.rgb*=.62+.62*stain; diffuseColor.rgb*=1.+(n2(wp*7.)+n2(wp*23.)-1.)*.22*(1.-smoothstep(.02,.16,px));
        vec2 j=abs(fract(wp/vec2(7.5,15.))-.5)*vec2(7.5,15.); diffuseColor.rgb*=1.-.2*(1.-smoothstep(.0,.05+px,min(j.x,j.y)))*(1.-smoothstep(.1,.5,px));`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor*=.72+.4*stain;');
  };
  return m;
}

const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), s = (t) => t * t * (3 - 2 * t), u = s(x - i), v = s(y - j), r = (a, b) => rand(a * 1.13 + b * 57.31, 3); return (r(i, j) * (1 - u) + r(i + 1, j) * u) * (1 - v) + (r(i, j + 1) * (1 - u) + r(i + 1, j + 1) * u) * v; };
const fbm = (x, y, n = 5) => { let a = .5, s = 0; for (let k = 0; k < n; k++) { s += a * noise(x, y); x = x * 2.03 + 11; y = y * 2.03 + 5; a *= .5; } return s; };

export function buildMountains() {
  const NA = 420, NR = 26, R0 = 15600, R1 = 21400, v = [], c = [], id = [], col = new THREE.Color(), rock = new THREE.Color(0x6f6a60), wood = new THREE.Color(0x3c4a30), snow = new THREE.Color(0xe8edf2);
  for (let i = 0; i <= NA; i++) for (let j = 0; j <= NR; j++) {
    const a = i % NA / NA * Math.PI * 2, k = j / NR, r = R0 + (R1 - R0) * k, x = Math.cos(a) * r, z = Math.sin(a) * r;
    const n = fbm(x / 2600 + 40, z / 2600 + 40), ridge = 1 - Math.abs(2 * fbm(x / 1700 + 9, z / 1700 + 70, 5) - 1) * 1.6, y = Math.max(0, Math.sin(Math.min(1, k * 1.25) * Math.PI * .5)) * (300 + 1500 * n * Math.max(0, ridge)) - 60 * (1 - k);
    v.push(x, y, z); col.copy(wood).lerp(rock, THREE.MathUtils.smoothstep(y, 350, 800)).lerp(snow, THREE.MathUtils.smoothstep(y + 260 * noise(x / 300, z / 300), 1050, 1300)); c.push(col.r, col.g, col.b);
    if (i < NA && j < NR) { const o = i * (NR + 1) + j; id.push(o, o + 1, o + NR + 1, o + 1, o + NR + 2, o + NR + 1); }
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(v, 3)).setAttribute('color', new THREE.Float32BufferAttribute(c, 3)).setIndex(id); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide, envMapIntensity: .8 })); m.frustumCulled = false; return m;
}

const tint = (g, low, high) => { const p = g.attributes.position, a = new THREE.Color(low), b = new THREE.Color(high), q = new THREE.Color(), c = []; for (let i = 0; i < p.count; i++) { q.copy(a).lerp(b, THREE.MathUtils.clamp(p.getY(i), 0, 1)); c.push(q.r, q.g, q.b); } g.deleteAttribute('uv'); return g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); };
/** Yüksekliği 1, tabanı y = 0 olan iki ağaç: çam ve yapraklı */
function treeShapes() {
  const pine = mergeGeometries([[.0, .5, .24], [.24, .42, .19], [.48, .34, .14], [.7, .3, .085]].map(([y, h, r], k) => {
    const g = new THREE.ConeGeometry(r, h, 9, 1, true).translate(0, y + h / 2 + .08, 0), p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) < y + .1) { const w = 1 + .35 * (rand(i, k) - .5); p.setX(i, p.getX(i) * w); p.setZ(i, p.getZ(i) * w); } g.computeVertexNormals(); return g.toNonIndexed(); }));
  const crown = [[0, .62, 0, .34], [.17, .5, .08, .22], [-.15, .52, -.12, .23], [.02, .47, .2, .2], [-.05, .8, .05, .2]].map(([x, y, z, r], k) => {
    const g = new THREE.IcosahedronGeometry(r, 2), p = g.attributes.position, a = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { a.fromBufferAttribute(p, i); const w = .8 + .45 * noise(a.x * 13 + k * 7 + 50, a.y * 13 + a.z * 11 + 50); p.setXYZ(i, a.x * w + x, a.y * w * .9 + y, a.z * w + z); } g.computeVertexNormals(); return g; });
  const trunk = new THREE.CylinderGeometry(.025, .04, .4, 6).translate(0, .2, 0).toNonIndexed();
  return [tint(pine, 0x16220f, 0x4a6232), tint(mergeGeometries([...crown, trunk]), 0x1c2a10, 0x6c8238)];
}

/** trees: [x, z, yükseklik] listesi. Gölgeleri güneşin tersine uzanan yumuşak lekelerdir */
export function buildTrees(near) {
  const group = new THREE.Group(), list = [...near];
  for (let c = 0; list.length < 5200 && c < 900; c++) { // uzak korular
    const a = rand(c, 11) * 6.283, r = 900 + 9000 * Math.sqrt(rand(c, 12)), cx = Math.cos(a) * r + 1500, cz = Math.sin(a) * r + 2500, n = 6 + rand(c, 13) * 34 | 0, w = 40 + 130 * rand(c, 14);
    if (cx > -700 && cx < 620 && cz > -1300 && cz < 3500 || Math.abs(cx) < 1150 && cz > 3000 && cz < 8000) continue;
    for (let i = 0; i < n; i++) list.push([cx + (rand(c * 50 + i, 15) - .5) * w * 2, cz + (rand(c * 50 + i, 16) - .5) * w, 7 + 10 * rand(c * 50 + i, 17)]);
  }
  const o = new THREE.Object3D(), col = new THREE.Color(), kinds = treeShapes().map((g, k) => {
    const mine = list.filter((_, i) => (rand(i >> 3, 21) < .45) === (k === 0)), m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95, envMapIntensity: .8, side: k ? THREE.FrontSide : THREE.DoubleSide }), mine.length);
    mine.forEach(([x, z, h], i) => { const w = h * (.85 + .4 * rand(i, 22)); o.position.set(x, -.2, z); o.scale.set(w, h, w); o.rotation.y = rand(i, 23) * 6.3; o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, col.setHSL(.24 + .06 * (rand(i, 24) - .5), .12, .72 + .28 * rand(i, 25))); });
    m.frustumCulled = false; return m;
  });
  group.add(...kinds);
  const blot = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false,
    vertexShader: 'varying vec2 u; void main(){ u=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec2 u; void main(){ gl_FragColor=vec4(vec3(.01,.014,.012),.62*smoothstep(1.,.35,length(u))); }' }), list.length);
  const dir = Math.atan2(-SUN.x, -SUN.z), len = Math.hypot(SUN.x, SUN.z) / SUN.y;
  list.forEach(([x, z, h], i) => { const L = h * len * .62; o.position.set(x + Math.sin(dir) * L * .75, .05, z + Math.cos(dir) * L * .75); o.scale.set(h * .62, 1, L * 1.75); o.rotation.y = dir; o.updateMatrix(); blot.setMatrixAt(i, o.matrix); });
  blot.frustumCulled = false; blot.renderOrder = -6.5; group.add(blot);
  return group;
}

/** Kutu yapıların yere düşen gölgesi: [x, z, en, boy, yükseklik] */
export function boxShadows(list) {
  const v = [], id = [], k = 1 / SUN.y;
  for (const [x, z, w, l, h] of list) {
    const sx = -SUN.x * k * h, sz = -SUN.z * k * h, p = []; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) p.push([x + a * w / 2, z + b * l / 2], [x + a * w / 2 + sx, z + b * l / 2 + sz]);
    // dışbükey örtü
    p.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), half = (q) => { const r = []; for (const t of q) { while (r.length > 1 && cross(r.at(-2), r.at(-1), t) <= 0) r.pop(); r.push(t); } r.pop(); return r; };
    const hull = [...half(p), ...half([...p].reverse())], o = v.length / 3; for (const [a, b] of hull) v.push(a, 0, b); for (let i = 1; i < hull.length - 1; i++) id.push(o, o + i + 1, o + i);
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(v, 3)).setIndex(id);
}

/** Hacimli görünen bulutlar: her bulut, güneşe göre gölgelenen doku parçalarından oluşur. Yerleri sabittir */
export class Clouds extends THREE.Mesh {
  constructor(list) { // [x, y, z, yarıçap]
    const S = 128, data = new Uint8Array(S * 2 * S * 2 * 4);
    for (let y = 0; y < S * 2; y++) for (let x = 0; x < S * 2; x++) {
      const k = (x / S | 0) + 2 * (y / S | 0), u = x % S / S * 2 - 1, v = y % S / S * 2 - 1, f = fbm(u * 2.2 + 20 + k * 31, v * 2.2 + 20 + k * 17, 5), e = 1 - Math.hypot(u, v * 1.08);
      const d = THREE.MathUtils.smoothstep(e * 1.25 + (f - .5) * 1.5, .12, .85) * THREE.MathUtils.smoothstep(e, 0, .2); data.set([d * 255, Math.min(255, Math.max(0, (e * .6 + f * .7) * 200)), 0, 255], (y * S * 2 + x) * 4);
    }
    const tex = new THREE.DataTexture(data, S * 2, S * 2); tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.needsUpdate = true;
    const PER = 16, n = list.length * PER, at = new Float32Array(n * 4), look = new Float32Array(n * 3);
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = n;
    g.setAttribute('at', new THREE.InstancedBufferAttribute(at, 4)); g.setAttribute('look', new THREE.InstancedBufferAttribute(look, 3));
    super(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { tex: { value: tex }, sun: { value: SUN }, haze: { value: HAZE }, high: HIGH },
      vertexShader: `attribute vec4 at; attribute vec3 look; uniform vec3 sun; varying vec2 u,p; varying vec2 s; varying float hgt,dist,fwd;
        void main(){ vec4 q=viewMatrix*vec4(at.xyz,1.); float c=cos(look.x), n=sin(look.x); p=position.xy; vec2 r=mat2(c,n,-n,c)*position.xy; q.xy+=r*at.w*vec2(1.,.78);
          u=(position.xy*.5+.5)*.5*.98+.005+vec2(mod(look.y,2.),floor(look.y/2.))*.5; vec3 sv=(viewMatrix*vec4(sun,0.)).xyz; s=transpose(mat2(c,n,-n,c))*sv.xy; fwd=max(0.,dot(normalize(q.xyz),sv)); hgt=look.z+r.y*.45; dist=-q.z; gl_Position=projectionMatrix*q; }`,
      fragmentShader: `uniform sampler2D tex; uniform vec3 haze; uniform float high; varying vec2 u,p,s; varying float hgt,dist,fwd;
        void main(){ vec2 t=texture2D(tex,u).rg; float a=t.r*.62*smoothstep(15.,140.,dist); if(a<.004) discard;
          float l=clamp(.5+(t.g-texture2D(tex,u+s*.035).g)*2.4+hgt*.42+dot(p,s)*.22,0.,1.);
          vec3 c=mix(vec3(.46,.55,.68),vec3(1.16,1.1,1.02),l)+vec3(1.,.8,.55)*pow(fwd,10.)*.55*(1.-t.r*.6);
          c=mix(c,haze*1.05,1.-exp(-dist/(15000.+45000.*high))); gl_FragColor=vec4(c*a,a); }` }));
    this.frustumCulled = false; this.renderOrder = 1; this.list = list; this.PER = PER; this.last = new THREE.Vector3(1e9, 0, 0); this.sort(this.last);
    this.onBeforeRender = (r, s, cam) => { const e = cam.matrixWorld.elements; if (Math.hypot(e[12] - this.last.x, e[14] - this.last.z) > 60) this.sort(this.last.set(e[12], e[13], e[14])); };
  }
  /** Uzaktan yakına sırala */
  sort(eye) {
    const { at, look } = this.geometry.attributes, d = (c) => (c[0] - eye.x) ** 2 + (c[2] - eye.z) ** 2, order = this.list.map((c, i) => [d(c), i]).sort((a, b) => b[0] - a[0]); let k = 0;
    for (const [, i] of order) { const [x, y, z, r] = this.list[i]; for (let j = 0; j < this.PER; j++, k++) {
      const q = i * 40 + j, a = rand(q, 1) * 6.283, w = Math.sqrt(rand(q, 2)), up = rand(q, 3) * (1 - w * .75);
      at.setXYZW(k, x + Math.cos(a) * w * r * 1.25, y + up * r * .75, z + Math.sin(a) * w * r * .8, r * (.42 + .4 * rand(q, 4)) * (1 - .35 * w)); look.setXYZ(k, (rand(q, 5) - .5) * 1.1, rand(q, 6) * 4 | 0, up * 1.7 - .55);
    } }
    at.needsUpdate = look.needsUpdate = true;
  }
}
