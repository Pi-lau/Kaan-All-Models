import * as THREE from 'three';
import { clamp, smooth } from './util.js';

const N = 20, R = 2.3, LINE = 8.5;

/** Fren paraşütü: kuyruktan çıkar, açılır, hafifçe salınır */
export function createDragChute(root) {
  const g = new THREE.Group(); g.position.set(...(root.userData.kuyruk ?? [0, 3.15, -10.9])); root.add(g);
  const cloth = new THREE.MeshStandardMaterial({ color: 0xe9e2cf, side: THREE.DoubleSide, roughness: .95 });
  const dome = new THREE.Group(); g.add(dome);
  // Şeritli kubbe: aralıklı halkalar + dikey şeritler. Ağzı uçağa (+z) bakar
  const at = (a) => [Math.sin(a) * R, Math.cos(a) * R * .62];
  const rings = [[.12, .3], [.36, .5], [.56, .7], [.76, .9], [.96, 1.12], [1.18, 1.36], [1.42, 1.6]];
  const add = (geo) => { const m = new THREE.Mesh(geo, cloth); m.castShadow = true; dome.add(m); };
  for (const [a, b] of rings) add(new THREE.LatheGeometry([0, .5, 1].map((k) => new THREE.Vector2(...at(a + (b - a) * k))), 64).rotateX(-Math.PI / 2));
  for (let i = 0; i < N; i++) {
    const p = i / N * Math.PI * 2;
    add(new THREE.LatheGeometry([...Array(9)].map((_, k) => new THREE.Vector2(...at(.12 + 1.48 * k / 8))), 1, p, .045).rotateX(-Math.PI / 2));
  }
  const pts = [];
  for (let i = 0; i < N; i++) { const p = i / N * Math.PI * 2; pts.push(0, 0, 0, Math.sin(p) * R, Math.cos(p) * R, 0); }
  const base = Float32Array.from(pts), geo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(pts), 3));
  const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0x5c5a52 }));
  lines.frustumCulled = false; g.add(lines);
  const s = { on: false, k: 0, t: 0 };
  g.visible = false;
  return {
    state: s,
    set: (on, instant) => { s.on = on; if (instant) s.k = on ? 1 : 0; g.visible = s.k > 0; },
    update(dt) {
      if (!s.on && s.k === 0) return;
      s.t += dt; s.k = clamp(s.k + (s.on ? dt / 1.8 : -dt / .8));
      g.visible = s.k > .005;
      const out = smooth(0, .45, s.k), open = .1 + .9 * smooth(.35, 1, s.k) * (1 + .025 * Math.sin(s.t * 9)), z = -LINE * out;
      dome.position.z = z; dome.scale.set(open, open, .5 + .5 * open);
      const pos = geo.attributes.position;
      for (let i = 1; i < N * 2; i += 2) pos.setXYZ(i, base[i*3] * open, base[i*3+1] * open, z);
      pos.needsUpdate = true;
      g.rotation.set(.03 * Math.sin(s.t * 1.9) - .02, .04 * Math.sin(s.t * 1.3), 0);
    },
  };
}
