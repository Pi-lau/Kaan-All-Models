import * as THREE from 'three';
import { Puffs, clamp, rand } from './util.js';

const RACKS = ['Muhimmat_Dis', 'Muhimmat_Orta', 'Muhimmat_Ic'];
const SITES = [[60, 3700], [-420, 4300], [480, 4700], [-90, 5300], [900, 5900], [-800, 6100], [250, 6700], [-300, 7600]]; // hedeflerin yeri [x, z]
const GAP = .3, RELOAD = 5;

/** Mühimmat: raftan ayrılır, motoru yanar, öndeki hedefe yönelir. Duman ve patlamalar sabit dünyada kalır */
export function createWeapons(kaan, stage, scene) {
  // Her rafta sol ve sağ mühimmat tek örgüde; x işaretine göre ayrılır
  const slots = [];
  for (const name of RACKS) {
    const node = kaan.model.getObjectByName(name), meshes = []; node.traverse((o) => { if (o.isMesh) meshes.push(o); });
    const sides = [1, -1].map((side) => ({ side, big: name === 'Muhimmat_Ic', rack: new THREE.Group() }));
    for (const m of meshes) {
      const pos = m.geometry.attributes.position, id = m.geometry.index.array, out = { 1: [], '-1': [] };
      for (let i = 0; i < id.length; i += 3) out[pos.getX(id[i]) + pos.getX(id[i+1]) + pos.getX(id[i+2]) > 0 ? 1 : -1].push(id[i], id[i+1], id[i+2]);
      for (const s of sides) {
        const g = m.geometry.clone(); g.setIndex(out[s.side]);
        const part = new THREE.Mesh(g, m.material); part.castShadow = part.receiveShadow = true; s.rack.add(part);
      }
      if (m === node) { node.geometry = new THREE.BufferGeometry(); } else m.removeFromParent();
    }
    for (const s of sides) {
      const box = new THREE.Box3(), p = new THREE.Vector3();
      for (const m of s.rack.children) for (const i of m.geometry.index.array) box.expandByPoint(p.fromBufferAttribute(m.geometry.attributes.position, i));
      s.center = box.getCenter(new THREE.Vector3()); s.len = box.max.z - box.min.z; node.add(s.rack); slots.push(s);
    }
  }

  // ---- Hedefler
  const field = new THREE.Group(); field.visible = false; scene.add(field);
  const flat = (geo, color, order, opacity = 1) => { const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 1, transparent: opacity < 1, opacity, depthWrite: false })); m.renderOrder = order; m.rotation.x = -Math.PI / 2; return m; };
  const mark = (color) => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.strokeStyle = color; x.lineWidth = 6;
    for (const [a, b] of [[8, 8], [56, 8], [8, 56], [56, 56]]) { const u = a < 32 ? 16 : -16, v = b < 32 ? 16 : -16; x.beginPath(); x.moveTo(a + u, b); x.lineTo(a, b); x.lineTo(a, b + v); x.stroke(); }
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), sizeAttenuation: false, depthTest: false, fog: false, toneMapped: false })); s.scale.setScalar(.035); s.renderOrder = 20; return s;
  };
  const crate = new THREE.BoxGeometry(1, 1, 1), paint = new THREE.MeshStandardMaterial({ color: 0xc2512f, roughness: .8 }), burnt = new THREE.MeshStandardMaterial({ color: 0x1d1b1a, roughness: 1 });
  const targets = SITES.map(([x, z]) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); field.add(g);
    [[34, 0xe9e9e4], [25, 0xb83224], [16, 0xe9e9e4]].forEach(([r, c], i) => g.add(flat(new THREE.CircleGeometry(r, 48), c, -6 + i * .1)));
    const boxes = [[-5, 3, 0, 5, 6, 12], [4, 3, 2, 5, 6, 12], [0, 8, 1, 5, 5, 12]].map(([a, b, c, w, h, l]) => { const m = new THREE.Mesh(crate, paint); m.position.set(a, b, c); m.scale.set(w, h, l); m.castShadow = true; g.add(m); return m; });
    const s = mark('#ffffff'); s.position.y = 7; g.add(s);
    return { at: new THREE.Vector3(x, 5, z), boxes, sprite: s, alive: true, chased: 0, burn: 0 };
  });
  const lockMark = mark('#ff3a26'); lockMark.scale.setScalar(.06); field.add(lockMark);
  const scorch = [...Array(12)].map(() => { const m = flat(new THREE.CircleGeometry(1.25, 40), 0x0c0a09, -5, .85); m.material.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 sp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nsp=position.xy;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 sp;').replace('#include <map_fragment>', 'float sr=length(sp)+.09*sin(atan(sp.y,sp.x)*7.)+.05*sin(atan(sp.y,sp.x)*17.+2.); diffuseColor.a*=smoothstep(1.1,.25,sr);'); }; m.visible = false; field.add(m); return m; });
  const flash = new THREE.PointLight(0xffa050, 0, 600, 1.4); scene.add(flash);

  // ---- Duman ve ateş: ortak havuz, her tanecik doğduğu yerde kalır
  const N = 4000, puffs = new Puffs(N), pool = Array(N).fill(null); puffs.visible = false; scene.add(puffs);
  let head = 0, now = 0;
  const emit = (x, y, z, life, size, grow, alpha, heat, tint = 0, vx = 0, vy = 0, vz = 0) => { pool[head] = { x, y, z, life, size, grow, alpha, heat, tint, vx, vy, vz, born: now }; head = (head + 1) % N; };
  function explode(p, big) {
    const k = big ? 1.7 : 1;
    for (let i = 0; i < 46; i++) {
      const a = rand(i, now) * 6.283, up = rand(i, now + 1), r = (6 + 16 * rand(i, now + 2)) * k;
      emit(p.x, Math.max(1, p.y), p.z, .7 + .7 * up, 3 * k, 5 * k, .9, 1, 0, Math.cos(a) * r * 1.8, 6 + 44 * rand(i, now + 3) * k, Math.sin(a) * r * 1.8);
      if (i < 34) emit(p.x, Math.max(2, p.y), p.z, 5 + 4 * up, 3 * k, 11 * k, .5, 0, -1, Math.cos(a) * r * .9, 6 + 40 * rand(i, now + 4), Math.sin(a) * r * .9);
    }
    flash.position.set(p.x, p.y + 12, p.z); flash.intensity = 9000 * k;
    const m = scorch[explode.n = ((explode.n ?? -1) + 1) % scorch.length]; m.visible = true; m.position.set(p.x, 0, p.z); m.scale.setScalar(13 * k);
  }

  const flying = [], fwd = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1), tmp = new THREE.Vector3(), aim = new THREE.Vector3();
  let wait = 0, lock = null, on = false, kind = 0;
  const types = [['Füze', false], ['Seyir füzesi', true]].map(([name, big]) => ({ name, slots: slots.filter((q) => q.big === big), left: 0, reload: 0 }));
  const s = { get left() { return types[kind].left; }, get name() { return types[kind].name; }, hits: 0 };
  const fill = (t) => { for (const q of t.slots) q.rack.visible = true; t.left = t.slots.length; t.reload = 0; };
  const reset = () => { types.forEach(fill); kind = 0; };
  const revive = () => { for (const t of targets) { t.alive = true; t.chased = 0; for (const b of t.boxes) { b.material = paint; b.scale.y = b === t.boxes[2] ? 5 : 6; b.position.y = b === t.boxes[2] ? 8 : 3; } } };

  return {
    state: s,
    get count() { return targets.filter((t) => t.alive).length; },
    get reloading() { return types[kind].reload > 0; },
    next() { kind = (kind + 1) % types.length; },
    explode: (p, big) => explode(p, big),
    dust: (p) => emit(p.x, p.y, p.z, 1.6, .8, 3, .55, 0, 0, 0, .8, 0),
    begin() { on = true; reset(); revive(); s.hits = 0; field.visible = puffs.visible = true; },
    end() {
      if (!on) return;
      on = false; reset(); lock = null; field.visible = puffs.visible = false; flash.intensity = 0;
      for (const f of flying) scene.remove(f.body); flying.length = 0; pool.fill(null); for (const m of scorch) m.visible = false;
    },
    /** velocity: uçağın dünyadaki hızı. Atış yapıldıysa true */
    fire(velocity) {
      const w = types[kind]; if (!on || wait > 0 || w.left === 0) return false;
      const q = w.slots[w.slots.length - w.left]; w.left--; wait = GAP; if (w.left === 0) w.reload = RELOAD;
      q.rack.updateWorldMatrix(true, false); q.rack.visible = false;
      const body = new THREE.Group(), inner = q.rack.clone(); inner.visible = true; inner.position.copy(q.center).negate(); body.add(inner);
      body.position.copy(q.center).applyMatrix4(q.rack.matrixWorld); q.rack.getWorldQuaternion(body.quaternion); scene.add(body);
      if (lock) lock.chased++;
      flying.push({ body, v: velocity.clone().add(tmp.set(0, -3, 0).applyQuaternion(body.quaternion)), t: 0, target: lock, goal: lock ? lock.at.clone() : null, big: q.big, len: q.len, top: velocity.length() + (q.big ? 110 : 260), smoke: 0 });
      return true;
    },
    update(dt, position, velocity) {
      if (!on) return;
      now += dt; wait -= dt; flash.intensity *= Math.exp(-dt * 7);
      for (const t of types) if (t.reload > 0 && (t.reload -= dt) <= 0) fill(t);

      // Kilit: burnun 35° çevresinde, 6 km içindeki en uygun hedef
      fwd.copy(velocity).normalize(); lock = null; let best = 1e9;
      if (velocity.lengthSq() > 1) for (const t of targets) {
        if (!t.alive || t.chased) continue;
        tmp.copy(t.at).sub(position); const d = tmp.length(), a = tmp.angleTo(fwd);
        if (d > 250 && d < 6000 && a < .61 && a * 4000 + d < best) { best = a * 4000 + d; lock = t; }
      }
      lockMark.visible = !!lock; if (lock) lockMark.position.copy(lock.at);
      for (const t of targets) {
        t.sprite.visible = t.alive && t !== lock;
        if (!t.alive && t.burn > 0) { t.burn -= dt; if (rand(now * 60 | 0, t.at.x) < dt * 9) emit(t.at.x, 3, t.at.z, 7, 5, 16, .4, 0, -1, 2, 7, 1); }
      }
      if (!targets.some((t) => t.alive || t.burn > 24)) revive();

      for (let i = flying.length - 1; i >= 0; i--) {
        const f = flying[i], p = f.body.position; let hit = false;
        for (let left = dt; left > 1e-6 && !hit; left -= .02) {
          const h = Math.min(.02, left); f.t += h;
          if (f.t < .45) f.v.y -= 9.8 * h; // önce serbest ayrılma
          else {
            f.goal ??= p.clone().addScaledVector(tmp.copy(f.v).setY(0).normalize(), Math.max(900, p.y * 4)).setY(0);
            const speed = Math.min(f.top, f.v.length() + (f.big ? 60 : 190) * h), dir = tmp.copy(f.v).normalize();
            aim.copy(f.goal).sub(p); const far = aim.length(); if (f.big && far > 700) aim.y = Math.max(aim.y, -p.y * .35 + 12); aim.normalize();
            const ang = dir.angleTo(aim), turn = (far < 500 ? 3 : 1.3) * h * Math.min(1, (f.t - .45) * 2);
            dir.lerp(aim, ang > 1e-4 ? Math.min(1, turn / ang) : 1).normalize(); f.v.copy(dir).multiplyScalar(speed);
            f.smoke += speed * h;
            while (f.smoke > 2.6) { f.smoke -= 2.6; tmp.copy(f.v).normalize(); const b = f.len / 2 + f.smoke; emit(p.x - tmp.x * b, p.y - tmp.y * b, p.z - tmp.z * b, f.big ? 1.6 : 3.2, 1.5, f.big ? 1.6 : 3.4, f.big ? .3 : .5, 0); }
          }
          p.addScaledVector(f.v, h);
          hit = p.y <= .6 || (f.target && p.distanceTo(f.goal) < 7) || f.t > 40;
        }
        f.body.quaternion.slerp(new THREE.Quaternion().setFromUnitVectors(Z, tmp.copy(f.v).normalize()), 1 - Math.exp(-dt * 6));
        if (f.t > .45 && !hit) { tmp.copy(f.v).normalize().multiplyScalar(-f.len / 2 - .5).add(p); emit(tmp.x, tmp.y, tmp.z, .05, f.big ? 1.2 : 2, .2, 1, 1, 0, f.v.x, f.v.y, f.v.z); }
        if (!hit) continue;
        if (f.t <= 40) explode(p, f.big);
        for (const t of targets) if (t.alive && t.at.distanceTo(p) < (f.big ? 42 : 24)) { t.alive = false; t.burn = 30; s.hits++; for (const b of t.boxes) { b.material = burnt; b.scale.y = 1.6; b.position.y = b === t.boxes[2] ? 2 : .8; } }
        if (f.target) f.target.chased = Math.max(0, f.target.chased - 1);
        scene.remove(f.body); flying.splice(i, 1);
      }

      for (let i = 0; i < N; i++) {
        const q = pool[i]; if (!q) { puffs.set(i, 0, -9999, 0, 0, 0); continue; }
        const a = now - q.born, u = a / q.life; if (u >= 1) { pool[i] = null; puffs.set(i, 0, -9999, 0, 0, 0); continue; }
        const go = q.heat && q.life < .1 ? a : (1 - Math.exp(-a * 1.6)) / 1.6 + (q.tint < 0 ? a * .15 : 0);
        puffs.set(i, q.x + q.vx * go, Math.max(.5, q.y + q.vy * go), q.z + q.vz * go, q.size + q.grow * (1 - Math.exp(-a * 1.8)) * 1.1, q.alpha * (1 - u) ** 1.2 * clamp(a * 30 + .4), q.heat || q.tint);
      }
      puffs.commit();
    },
  };
}
