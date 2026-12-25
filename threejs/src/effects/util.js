import * as THREE from 'three';

export const METRE = .82; // sahnedeki 1 birimin metre karşılığı (kanat açıklığı 13,4 m)
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
export const rand = (i, k = 0) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };

export const NOISE = /* glsl */`
float hash(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ return .55*noise(p)+.3*noise(p*2.1)+.15*noise(p*4.3); }`;

/** Açık zeminde de görünen ışıma: renk eklenir, arka plan alfa kadar örtülür */
export const glow = {
  transparent: true, depthWrite: false, side: THREE.DoubleSide,
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
};

/** Yumuşak yuvarlak bulutçuklar (duman, bulut) */
export class Puffs extends THREE.Points {
  constructor(count) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    g.setAttribute('look', new THREE.BufferAttribute(new Float32Array(count * 3), 3)); // boyut, alfa, sıcaklık (-1: kara duman)
    super(g, new THREE.ShaderMaterial({
      ...glow,
      vertexShader: `attribute vec3 look; varying vec2 k; varying vec2 id;
        void main(){ k=look.yz; id=vec2(fract(float(gl_VertexID)*.618)*61.,fract(float(gl_VertexID)*.755)*47.); vec4 p=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p;
          gl_PointSize=min(look.x*projectionMatrix[1][1]*uH/-p.z, 1000.); }`.replace('attribute', 'uniform float uH; attribute'),
      fragmentShader: `varying vec2 k, id;
        float h2(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*1.7+p.y); }
        float n2(vec2 x){ vec2 i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
        void main(){ vec2 q=gl_PointCoord-.5; float d=length(q)*2., c=cos(id.x), s=sin(id.x); q=mat2(c,s,-s,c)*q; float n=.55*n2(q*5.+id)+.3*n2(q*11.+id)+.15*n2(q*24.+id);
        float a=k.x*pow(max(0.,1.-d*d),1.2)*smoothstep(.12,.72,n*1.15+.28-d*.45)*1.25; a=min(a,1.); float lit=.62+.7*n-.35*q.y;
        if(a<.003) discard; gl_FragColor=vec4(mix(mix(vec3(.86,.88,.9)*lit,vec3(.03,.027,.026)*lit*1.3,clamp(-k.y,0.,1.)),mix(vec3(1.6,.28,.03),vec3(9.,3.6,.8),smoothstep(.35,.75,n)),clamp(k.y,0.,1.))*a,a); }`,
      uniforms: { uH: { value: 400 } },
    }));
    this.count = count;
    this.frustumCulled = false;
    const size = new THREE.Vector2();
    this.onBeforeRender = (r) => { this.material.uniforms.uH.value = (r.getRenderTarget()?.height ?? r.getDrawingBufferSize(size).y) / 2; };
  }
  set(i, x, y, z, size, alpha, heat = 0) {
    this.geometry.attributes.position.setXYZ(i, x, y, z);
    this.geometry.attributes.look.setXYZ(i, size, alpha, heat);
  }
  commit() { for (const a of Object.values(this.geometry.attributes)) a.needsUpdate = true; }
}
