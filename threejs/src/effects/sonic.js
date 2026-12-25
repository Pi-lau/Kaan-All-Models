import * as THREE from 'three';
import { NOISE, Puffs, glow, rand, smooth } from './util.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const T_BOOM = 8.6; // ses duvarının aşıldığı an

function machAt(t) {
  if (t < 3.5) return .85 * smooth(0, 3.5, t) ;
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

/** Ses hızını aşma: uçuş ortamı, buhar konisi, şok dalgası, Mach konisi */
export function createSonic(kaan, root, { scene, sky, ground }) {
  const shells = [0, 1, 2, 3].map(vaporShell);
  const shock = rim(new THREE.SphereGeometry(1, 64, 40), '1.,1.,1.', '5.');
  const cone = rim(new THREE.ConeGeometry(1, 1, 96, 1, true).translate(0, -.5, 0).rotateX(Math.PI / 2), '.95,.98,1.', '6.');
  cone.position.set(0, 2.9, 11.6);
  root.add(...shells, shock, cone);

  const clouds = new Puffs(150), N = 160;
  const lines = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3)),
    new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
  lines.frustumCulled = false; clouds.renderOrder = -1;
  scene.add(clouds, lines);

  const from = scene.background.clone(), mix = new THREE.Color(), shadow = ground.material.opacity;
  const s = { on: false, t: 0, flight: 0, mach: 0, dist: 0 };
  const wrap = (z, L) => ((z % L) + L) % L - L / 2;

  function place() {
    const { t, flight: f } = s;
    s.mach = s.on ? machAt(t) : s.mach;
    const after = t - T_BOOM;
    scene.background.copy(mix.copy(from).lerp(sky, f));
    ground.material.opacity = shadow * (1 - f); ground.visible = f < .99;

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

    // Hava akışı
    clouds.visible = lines.visible = f > .01;
    if (clouds.visible) {
      for (let i = 0; i < clouds.count; i++) {
        const an = rand(i) * Math.PI * 2, r = 24 + rand(i, 1) * 60, z = wrap(rand(i, 2) * 240 - s.dist, 240);
        clouds.set(i, Math.cos(an) * r, Math.sin(an) * r * .55 - 8, z, 14 + rand(i, 3) * 22, f * .3 * (1 - Math.abs(z) / 120));
      }
      clouds.commit();
      const pos = lines.geometry.attributes.position, len = 1 + 9 * s.mach;
      for (let i = 0; i < N; i++) {
        const an = rand(i, 5) * Math.PI * 2, r = 10 + rand(i, 6) * 22, z = wrap(rand(i, 7) * 120 - s.dist * 1.6, 120), x = Math.cos(an) * r, y = 3 + Math.sin(an) * r;
        pos.setXYZ(i * 2, x, y, z); pos.setXYZ(i * 2 + 1, x, y, z + len);
      }
      pos.needsUpdate = true;
      lines.material.opacity = f * .4 * smooth(.3, 1, s.mach);
    }
    // Titreşim: duvara yaklaşırken artar, aşınca kesilir
    const shake = calm || !s.on ? 0 : .05 * smooth(.88, 1, s.mach) * (1 - smooth(.1, .8, after));
    kaan.model.position.set(Math.sin(t * 61) * shake, Math.sin(t * 73) * shake + Math.sin(t * .9) * .15 * f, 0);
    kaan.model.rotation.z = Math.sin(t * .7) * .025 * f;
  }
  place();

  return {
    state: s,
    start() { Object.assign(s, { on: true, t: 0 }); },
    stop() { s.on = false; },
    update(dt) {
      if (!s.on && s.flight === 0) return;
      s.t += dt;
      s.flight = s.on ? Math.min(1, s.flight + dt / 2.5) : Math.max(0, s.flight - dt / 1.5);
      if (!s.on) s.mach *= Math.exp(-dt * 2);
      s.dist += dt * (15 + 110 * s.mach);
      place();
    },
  };
}
