import * as THREE from 'three';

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
      vertexShader: `attribute vec3 look; varying vec2 k;
        void main(){ k=look.yz; vec4 p=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p;
          gl_PointSize=min(look.x*projectionMatrix[1][1]*uH/-p.z, 1000.); }`.replace('attribute', 'uniform float uH; attribute'),
      fragmentShader: `varying vec2 k; void main(){ float d=length(gl_PointCoord-.5)*2.; float a=k.x*pow(max(0.,1.-d*d),1.6);
        if(a<.003) discard; gl_FragColor=vec4(mix(mix(vec3(.93,.94,.95),vec3(.13,.12,.12),clamp(-k.y,0.,1.)),vec3(1.,.55,.15),clamp(k.y,0.,1.))*a,a); }`,
      uniforms: { uH: { value: 400 } },
    }));
    this.count = count;
    this.frustumCulled = false;
    const size = new THREE.Vector2();
    this.onBeforeRender = (r) => { this.material.uniforms.uH.value = r.getDrawingBufferSize(size).y / 2; };
  }
  set(i, x, y, z, size, alpha, heat = 0) {
    this.geometry.attributes.position.setXYZ(i, x, y, z);
    this.geometry.attributes.look.setXYZ(i, size, alpha, heat);
  }
  commit() { for (const a of Object.values(this.geometry.attributes)) a.needsUpdate = true; }
}
