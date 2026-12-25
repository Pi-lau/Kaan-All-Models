import * as THREE from 'three';
import { METRE, NOISE, glow, smooth } from './util.js';
import { ORBIT } from './stage.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const T_BOOM = 8.6; // ses duvarının aşıldığı an

function machAt(t) {
  if (t < 3.5) return .6 + .25 * smooth(0, 3.5, t);
  if (t < T_BOOM) return .85 + .15 * ((t - 3.5) / (T_BOOM - 3.5));
  return 1 + .35 * smooth(T_BOOM, T_BOOM + 5, t) + .02 * smooth(T_BOOM, T_BOOM + .2, t);
}

function vaporShell(i) {
  const g = new THREE.CylinderGeometry(1, 1, 1, 96, 40, true).translate(0, -.5, 0).rotateX(Math.PI / 2);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    ...glow, uniforms: { t: { value: 0 }, power: { value: 0 }, grow: { value: 1 }, id: { value: i } },
    vertexShader: `uniform float grow,id; varying float v; varying vec3 n,e,w;
      void main(){ v=-position.z; float r=(1.5+7.2*pow(v,.75))*grow*(1.-id*.07); vec3 p=vec3(position.xy*r*vec2(1.,.82),-v*(5.-id*.45));
        w=vec3(position.xy*3.,v*5.+id*7.); vec4 q=modelViewMatrix*vec4(p,1.); n=normalize(normalMatrix*vec3(position.xy,.8)); e=normalize(-q.xyz); gl_Position=projectionMatrix*q; }`,
    fragmentShader: `uniform float t,power; varying float v; varying vec3 n,e,w; ${NOISE}
      void main(){ float k=fbm(vec3(w.xy*1.6,w.z*.7+t*-6.)); float streak=fbm(vec3(w.xy*7.,w.z*.35-t*5.));
        float body=smoothstep(0.,.18,v)*(1.-smoothstep(.6,1.,v+.35*(k-.5)));
        float a=power*body*smoothstep(.22,.75,k*.65+streak*.45)*(.35+.65*(1.-abs(dot(n,e))))*.62;
        gl_FragColor=vec4(vec3(.97,.985,1.)*a,a); }`,
  }));
  m.frustumCulled = false; m.renderOrder = 3 + i;
  return m;
}

const rim = (geo, color, exp) => new THREE.Mesh(geo, new THREE.ShaderMaterial({
  ...glow, uniforms: { power: { value: 0 } },
  vertexShader: 'varying vec3 n,e; varying float v; void main(){ v=uv.y; vec4 q=modelViewMatrix*vec4(position,1.); n=normalize(normalMatrix*normal); e=normalize(-q.xyz); gl_Position=projectionMatrix*q; }',
  fragmentShader: `uniform float power; varying vec3 n,e; varying float v; void main(){ float a=power*pow(1.-abs(dot(n,e)),${exp}); gl_FragColor=vec4(vec3(${color})*a,a); }`,
}));

/** Ses hızını aşma: buhar konisi, şok dalgası, Mach konisi. Uçak sabit dünyada, geniş bir daire üzerinde gerçekten yol alır */
export function createSonic(kaan, root, stage) {
  const shells = [0, 1, 2, 3].map(vaporShell);
  const shock = rim(new THREE.SphereGeometry(1, 64, 40), '1.,1.,1.', '5.');
  const cone = rim(new THREE.ConeGeometry(1, 1, 96, 1, true).translate(0, -.5, 0).rotateX(Math.PI / 2), '.95,.98,1.', '6.');
  cone.position.set(0, 2.9, 11.6);
  root.add(...shells, shock, cone);

  const ALT = 900;
  const s = { on: false, t: 0, mach: 0, dist: 0 };

  function place() {
    const { t } = s, after = t - T_BOOM;
    if (s.on) s.mach = machAt(t);

    // Buhar konisi: M0.90'da belirir, duvar aşılınca geriye savrulur
    const vap = s.on ? smooth(.9, .985, s.mach) * (1 - smooth(.15, 1.3, after)) : 0;
    for (const m of shells) {
      m.visible = vap > .005;
      const u = m.material.uniforms;
      u.t.value = t; u.power.value = vap; u.grow.value = .62 + .38 * smooth(.9, 1, s.mach) + .35 * smooth(0, 1.2, after);
      m.position.set(0, 3, 4.5 - 4 * smooth(.9, 1, s.mach) - 9 * smooth(0, 1.3, after));
    }
    // Şok dalgası
    const b = s.on ? after / 1.6 : -1;
    shock.visible = b > 0 && b < 1;
    if (shock.visible) { shock.position.set(0, 3, -1 - 10 * b); shock.scale.setScalar(4 + 46 * (1 - (1 - b) ** 2)); shock.material.uniforms.power.value = 1.1 * (1 - b) ** 1.5; }
    // Burundan çıkan Mach konisi: yarım açı = asin(1/M)
    const c = s.on ? smooth(.4, 2, after) : 0;
    cone.visible = c > .01;
    if (cone.visible) { const L = 34, r = L * Math.tan(Math.asin(1 / Math.max(1.05, s.mach))); cone.scale.set(r, r, L); cone.material.uniforms.power.value = .5 * c; }

    // Titreşim: duvara yaklaşırken artar, aşınca kesilir
    const shake = calm || !s.on ? 0 : .05 * smooth(.88, 1, s.mach) * (1 - smooth(.1, .8, after));
    const a = s.dist / ORBIT;
    if (s.on) stage.move({ x: ORBIT * (1 - Math.cos(a)), y: ALT, z: ORBIT * Math.sin(a), heading: a, roll: -.16 + .025 * Math.sin(t * .7), jx: Math.sin(t * 61) * shake, jy: Math.sin(t * 73) * shake });
  }
  place();

  return {
    state: s,
    start() { Object.assign(s, { on: true, t: 0, dist: 0 }); stage.enter(); place(); },
    stop() { Object.assign(s, { on: false, mach: 0 }); stage.exit(); place(); },
    update(dt) {
      if (!s.on) return;
      s.t += dt; s.dist += dt * 340 / METRE * s.mach;
      place();
    },
  };
}
