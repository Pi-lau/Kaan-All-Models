import * as THREE from 'three';
import { NOISE, clamp, glow, smooth } from './util.js';

const START = -9.2; // alevin başladığı yer (nozul içi)

function flame(radius, core) {
  const g = new THREE.CylinderGeometry(1, 1, 1, 40, 48, true).translate(0, -.5, 0).rotateX(Math.PI / 2);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    ...glow,
    uniforms: { t: { value: 0 }, len: { value: 1 }, power: { value: 0 }, ab: { value: 0 }, radius: { value: radius }, core: { value: core } },
    vertexShader: `uniform float len,radius,ab,core; varying float v; varying vec3 n,e,w;
      void main(){ v=-position.z; float z=v*len;
        float open=smoothstep(1.4,2.6,z);
        float r=radius*(1.+open*.22*ab)*(1.-smoothstep(.25,1.,v)*(core>.5?.95:.7));
        vec3 p=vec3(position.xy*r,-z); w=vec3(position.xy*r,z); vec4 q=modelViewMatrix*vec4(p,1.);
        n=normalize(normalMatrix*vec3(position.xy,0.)); e=normalize(-q.xyz); gl_Position=projectionMatrix*q; }`,
    fragmentShader: `uniform float t,power,ab,core,len; varying float v; varying vec3 n,e,w; ${NOISE}
      void main(){ float f=pow(abs(dot(n,e)),1.4);
        float turb=.6+.8*fbm(vec3(w.xy*5.,w.z*1.6-t*22.));
        float a=power*f*pow(1.-v,1.3)*turb;
        float d=pow(.5+.5*cos(w.z*5.2-1.),6.)*smoothstep(1.4,2.2,w.z)*(1.-smoothstep(.5,.85,v))*ab; // şok elmasları
        vec3 dry=mix(vec3(1.,.62,.25),vec3(.95,.35,.1),v);
        vec3 wet=core>.5?mix(vec3(1.,.93,.8),vec3(.6,.62,1.),smoothstep(.1,.6,v)):mix(vec3(1.,.6,.22),vec3(.55,.35,.9),smoothstep(.15,.75,v));
        vec3 c=mix(dry,wet,ab)+core*d*vec3(1.,.8,.55);
        a=clamp(a*mix(.6,1.,ab)+core*d*f*.6*power,0.,1.); gl_FragColor=vec4(c*a*1.15,a*.8); }`,
  }));
  m.frustumCulled = false;
  return m;
}

/** Motor: kademeli çalışma, ateşleme, egzoz alevi ve art yakıcı */
export function createEngine(kaan, root) {
  const flames = [], lights = [], [ex, ey, ez] = root.userData.lule ?? [1.05, 2.95, START];
  for (const x of [-ex, ex]) {
    for (const f of [flame(.37, 0), flame(.2, 1)]) { f.position.set(x, ey, ez); root.add(f); flames.push(f); }
    const l = new THREE.PointLight(0xff9a4a, 0, 9, 1.6); l.position.set(x, ey, ez - 2.4); root.add(l); lights.push(l);
  }
  const s = { on: false, reheat: false, spool: 0, ab: 0, t: 0 };
  return {
    state: s,
    /** true = motoru çalıştır (devir yükselir, ateşlenir), false = söndür */
    set: (on) => { s.on = on; if (!on) s.reheat = false; },
    setAfterburner: (on) => { s.reheat = on; if (on) s.on = true; },
    update(dt) {
      s.t += dt;
      s.spool = clamp(s.spool + (s.on ? dt / 3.5 : -dt / 2));
      s.ab = clamp(s.ab + (s.reheat && s.spool > .7 ? dt / 1.2 : -dt / .8));
      // İlk %30 yalnızca devir; sonra ateşleme parlaması ve kısa titreme
      const lit = smooth(.3, .42, s.spool), pop = lit * (1 - smooth(.42, .62, s.spool));
      const flick = 1 + (.05 + .35 * pop) * Math.sin(s.t * 47) * Math.sin(s.t * 31);
      const power = lit * (.45 + .4 * s.spool + .5 * pop + .35 * s.ab) * flick;
      kaan.setEngine(lit * (.35 + .65 * s.spool) * flick);
      for (const f of flames) {
        const u = f.material.uniforms;
        f.visible = power > .01;
        u.t.value = s.t; u.power.value = Math.min(1.2, power); u.ab.value = s.ab;
        u.len.value = (2.2 + 1.2 * s.spool + 1.2 * pop + 5 * s.ab) * (u.core.value ? .85 : 1) * (.97 + .03 * flick);
      }
      for (const l of lights) l.intensity = power * (12 + 45 * s.ab);
    },
  };
}
