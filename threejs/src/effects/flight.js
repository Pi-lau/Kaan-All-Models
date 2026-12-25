import * as THREE from 'three';
import { Puffs, clamp, rand, smooth } from './util.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const H = 98, START = 60, TOUCH = 420, DEG = Math.PI / 180; // seyir yüksekliği, kalkışın başladığı ve tekerin değdiği yer (m)
const LEG = 8, TURN = 34, RATE = Math.PI / (TURN - 4); // seyir turu: düz uçuş ve dönüş süreleri (sn)

// ---- Uçuş profilleri (saniye). Hız m/sn, yunuslama derece
const T_ROLL = 1.8, T_LIFT = 8.7, T_LEVEL = 17.4;
const climb = (t) => { const x = clamp((t - T_LIFT) / (T_LEVEL - T_LIFT)); return H * x*x*x*(x*(6*x - 15) + 10); };
const takeoffPitch = (t) => 10.5 * smooth(7.2, 9, t) + 4 * smooth(9.8, 11.4, t) - 12 * smooth(13, 17, t);
const sink = (t) => 8.5 * smooth(0, 3, t) * (1 - .92 * smooth(11.4, 14.2, t));

/** Kalkış ve iniş. Pist z = 0'da başlar, uçuş yönü +z; uçak sabit dünyada ilerler */
export function createFlight(kaan, stage, { scene, controls, engine, drag, setGear, aspect }) {
  const model = kaan.model;
  // Tekerleklerin yere değdiği noktalar modelden okunur
  const contact = (name) => {
    const o = model.getObjectByName(name), p = new THREE.Vector3(), low = new THREE.Vector3(0, 99, 0); model.updateMatrixWorld(true);
    o.traverse((m) => { const a = m.geometry?.attributes.position; if (a) for (let i = 0; i < a.count; i++) if (p.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld).y < low.y) low.copy(p); });
    return low;
  };
  const main = contact('Inis_Takimi_Ana_Sol'), nose = contact('Inis_Takimi_Burun');

  const smoke = new Puffs(90); smoke.visible = false; scene.add(smoke); // lastik dumanı değdiği yerde kalır
  const s = { mode: 'yok', t: 0, v: 0, h: 0, pitch: 0, x: 0, z: 0, heading: 0, bank: 0, touch: null, noseDown: null, gamma: 0, ix: 0, iy: 0, gear: true, gearT: 9, edge: false };
  const keys = { up: false, down: false, left: false, right: false, gas: false }; // elle uçuş
  let touchAt = 0, auto = false, shot = null;

  // ---- Kamera: kullanıcı dokunana kadar uçağın çevresinde kendiliğinden dolaşır. [saniye, açı°, uzaklık, yükseklik] (açı 0 = önde)
  const SHOTS = {
    kalkis: [[0, 38, 25, 2.6], [3, 52, 27, 3], [7.5, 98, 29, 2.2], [10.5, 140, 31, 1.6], [14, 150, 34, 5], [19, 128, 33, 9]],
    inis: [[0, 128, 33, 9], [6, 150, 35, 7], [12.5, 118, 32, 2.6], [16.5, 98, 30, 2], [20, 128, 38, 5], [26, 70, 36, 5], [32, 40, 30, 5]],
  };
  controls.addEventListener('start', () => { auto = false; });
  function fly(t) {
    const k = shot; let i = 1; while (i < k.length - 1 && t > k[i][0]) i++;
    const [a, b] = [k[i-1], k[i]], u = smooth(a[0], b[0], t), [, ang, r, y] = a.map((v, j) => v + (b[j] - v) * u), q = r * Math.max(1, 1.35 / aspect());
    stage.look(Math.sin(ang * DEG) * q, y, Math.cos(ang * DEG) * q);
  }

  /** Elle uçuş: bağışlayıcı bir model. Yere hızla dalınamaz; yavaşken takım açılır ve uçak yumuşakça konar */
  function pilot(q, dt) {
    let ix = keys.left - keys.right; const iy = keys.up - keys.down, soft = (r) => 1 - Math.exp(-dt * r);
    // Bölge sınırında merkeze döndür
    const dx = -q.x, dz = 2500 - q.z, off = Math.atan2(dx, dz) - q.heading, back = Math.atan2(Math.sin(off), Math.cos(off));
    q.edge = Math.hypot(dx, dz) > 10500 && Math.abs(back) > .5; if (q.edge) ix = Math.sign(back);
    q.ix += (ix - q.ix) * soft(4); q.iy += (iy - q.iy) * soft(4);
    const ground = q.h <= 0;
    q.v = keys.gas ? Math.min(420, q.v + (ground ? 11 : 4 + 20 * (1 - q.v / 420)) * dt) : q.v > (ground ? 0 : 80) ? Math.max(ground ? 0 : 80, q.v - (ground ? 7 : 10) * dt) : q.v + (ground ? 0 : 6 * dt);
    if (ground) {
      q.gamma = 0; q.bank *= 1 - soft(5); q.heading += q.ix * .3 * clamp(q.v / 15) * clamp(1.2 - q.v / 90, .12, 1) * dt;
      q.pitch += ((q.iy > .3 && q.v > 60 ? 11 : 0) - q.pitch) * soft(1.8);
      if (q.pitch > 7.5 && q.v > 70 && q.iy > .3) { q.gamma = .02; q.h = .02; }
    } else {
      q.bank += (-1.12 * q.ix - q.bank) * soft(2.4); q.heading -= Math.sin(q.bank) * clamp(48 / q.v, .13, .42) * dt;
      const low = q.gear && q.gearT > 3.6 ? 0 : 12, floor = -(q.h - low + (low ? 0 : .7)) / (q.v * 1.6), top = clamp((3500 - q.h) / 400, 0, 1) * .62;
      const want = Math.max(Math.min(.62 * q.iy, top), floor);
      q.gamma = Math.max(q.gamma + (want - q.gamma) * soft(1.9), floor);
      q.h = Math.max(0, q.h + Math.sin(q.gamma) * q.v * dt);
      q.pitch += (q.gamma / DEG + 2 + 7 * clamp((125 - q.v) / 45) + 2.5 * q.iy - q.pitch) * soft(3);
    }
    q.gearT += dt;
    if (q.gear ? q.h > 60 || (q.h > 12 && q.v > 122) : q.h < 45 && q.v < 112) { q.gear = !q.gear; q.gearT = 0; }
  }

  /** Bir adım ilerlet. Dönen değer: tekerlek yere değdi mi */
  function advance(q, dt) {
    q.t += dt;
    if (q.mode === 'kalkis') {
      q.v = 80 * clamp((q.t - T_ROLL) / 7.2) + 15 * smooth(9, 15, q.t); q.h = climb(q.t); q.pitch = takeoffPitch(q.t);
    } else if (q.mode === 'seyir') { // havaalanı çevresinde oval tur
      const c = q.t % (LEG + TURN) - LEG, k = smooth(0, 4, c) * (1 - smooth(TURN - 4, TURN, c));
      q.v = 95; q.h = H; q.pitch = 2.5 + 1.5 * k; q.heading += RATE * k * dt; q.bank = -.72 * k;
    }
    else if (q.mode === 'pilot') pilot(q, dt);
    else if (q.mode === 'inis') {
      if (q.touch === null) {
        q.v = 95 - 22 * smooth(0, 12, q.t); q.h = Math.max(0, q.h - sink(q.t) * dt); q.pitch = 2.5 - 1.5 * smooth(0, 3, q.t) + 3.5 * smooth(4, 8, q.t) + 5.5 * smooth(11.4, 14.4, q.t);
        if (q.h === 0) { q.touch = q.t; q.touchZ = q.z; q.pitch0 = q.pitch; }
      } else {
        const u = q.t - q.touch;
        q.pitch = q.pitch0 * (1 - smooth(1.5, 3.4, u));
        if (u > 3.3 && q.noseDown === null) { q.noseDown = q.t; q.noseZ = q.z; }
        q.v = Math.max(0, q.v - dt * Math.min(u < 2.6 ? 2.5 : 6.4, .5 + q.v * .9));
        if (q.v < .02) q.v = 0;
      }
    }
    const run = q.v * dt * Math.cos(q.gamma); q.x += Math.sin(q.heading) * run; q.z += Math.cos(q.heading) * run;
  }

  const polar = controls.maxPolarAngle;
  function place() {
    controls.maxPolarAngle = s.mode === 'pilot' && s.h > 15 ? Math.PI : polar; // tırmanırken kamera uçağın altına inebilsin
    const roll = s.h === 0 ? s.v / 80 : 0, air = smooth(2, 30, s.h), shake = calm ? 0 : 1;
    stage.move({ x: s.x, y: s.h, z: s.z, heading: s.heading, pitch: s.pitch * DEG, roll: s.bank + shake * air * .018 * Math.sin(s.t * .8), pivot: main.z, lean: s.mode === 'pilot' ? s.gamma * .85 * smooth(15, 70, s.h) : 0,
      jy: shake * (.012 * roll * Math.sin(s.t * 43) + .1 * air * Math.sin(s.t * 1.1)) });

    const u = s.touch === null ? -1 : s.t - s.touch, un = s.noseDown === null ? -1 : s.t - s.noseDown;
    smoke.visible = u >= 0 && un < 4;
    if (smoke.visible) {
      for (let i = 0; i < smoke.count; i++) {
        const nw = i >= 66, age = (nw ? un : u) - rand(i, 2) * (nw ? .2 : .45);
        if (age < 0) { smoke.set(i, 0, -999, 0, 0, 0); continue; }
        const w = nw ? nose : main, side = nw ? 0 : i % 2 ? 1 : -1, born = (nw ? s.noseZ : s.touchZ) + rand(i, 2) * (nw ? 10 : 31), grow = 1 - Math.exp(-age * 2.2);
        smoke.set(i, side * Math.abs(w.x) + (rand(i, 3) - .5) * 1.6 * grow, .25 + 1.3 * grow * rand(i, 4), w.z + born + (rand(i, 5) - .5) * 3 * grow, (nw ? .5 : .8) + 3 * grow, (nw ? .4 : .6) * Math.exp(-age * 1.1));
      }
      smoke.commit();
    }
  }

  const fresh = (mode, z, h = 0) => Object.assign(s, { mode, t: 0, v: 0, h, pitch: 0, x: 0, z, heading: 0, bank: 0, touch: null, noseDown: null, gamma: 0, ix: 0, iy: 0, gear: h === 0, gearT: 9, edge: false });
  const begin = (name) => { stage.enter(); controls.autoRotate = false; shot = SHOTS[name]; auto = true; place(); fly(0); if (calm) auto = false; };
  return {
    state: s,
    get active() { return s.mode !== 'yok'; },
    /** Kamerayı kullanıcıya bırak */
    free() { auto = false; },
    takeoff() {
      fresh('kalkis', START); begin('kalkis');
      setGear(true, true); drag.set(false, true); engine.set(true); engine.setAfterburner(true);
    },
    keys,
    /** Dünyadaki hız vektörü */
    velocity(out) { const c = Math.cos(s.gamma); return out.set(Math.sin(s.heading) * c, Math.sin(s.gamma), Math.cos(s.heading) * c).multiplyScalar(s.v); },
    /** Kontrolü kullanıcıya ver: seyirdeyse havada, değilse pist başında */
    control() {
      auto = false; for (const k in keys) keys[k] = false;
      if (s.mode === 'seyir') Object.assign(s, { mode: 'pilot', t: 0, gamma: 0, ix: 0, iy: 0, gear: false, gearT: 9 });
      else { fresh('pilot', START); stage.enter(); setGear(true, true); drag.set(false, true); }
      controls.autoRotate = false; engine.set(true); place();
    },
    land() {
      fresh('inis', 0, H); Object.assign(s, { v: 95, pitch: 2.5 });
      const sim = { ...s }; while (sim.touch === null && sim.t < 60) advance(sim, .01);
      touchAt = sim.touch; s.z = TOUCH - sim.z; // teker, eşikten 420 m sonra değsin
      begin('inis');
      setGear(false, true); drag.set(false, true); engine.set(true); engine.setAfterburner(false); engine.state.spool = Math.max(.75, engine.state.spool);
    },
    reset() {
      if (s.mode === 'yok') return;
      fresh('yok', 0); auto = false; controls.maxPolarAngle = polar; smoke.visible = false; stage.exit();
      drag.set(false, true); engine.set(false); setGear(true, true);
    },
    /** Aşama değiştiyse true döner */
    update(dt) {
      if (s.mode === 'yok') return false;
      const mode = s.mode, before = s.t, wheels = s.gear;
      for (let left = dt; left > 1e-6; left -= .01) advance(s, Math.min(.01, left));
      const passed = (t) => before < t && s.t >= t;
      if (mode === 'kalkis') {
        if (passed(10.6)) setGear(false);
        if (passed(14.5)) engine.setAfterburner(false);
        if (s.t > 19) Object.assign(s, { mode: 'seyir', t: 0 });
      } else if (mode === 'pilot') {
        if (s.gear !== wheels) setGear(s.gear);
        engine.setAfterburner(keys.gas); if (!keys.gas && !engine.state.on) engine.set(true);
      } else if (mode === 'inis') {
        if (passed(1)) setGear(true);
        if (passed(touchAt + 2.6)) drag.set(true);
        if (s.touch !== null && s.v < 9 && drag.state.on) drag.set(false);
        if (s.touch !== null && s.v === 0) { s.mode = 'durdu'; engine.set(false); }
      }
      place();
      if (auto && (s.mode === 'kalkis' || s.mode === 'inis')) fly(s.t);
      return s.mode !== mode;
    },
    label() {
      const name = { kalkis: s.h > 0 ? 'Tırmanış' : 'Kalkış', seyir: 'Seyir', inis: s.touch !== null ? 'Yerde' : 'İniş', durdu: 'Durdu', pilot: s.edge ? 'Bölge sınırı, dönülüyor' : 'Kontrol sende' }[s.mode];
      return `${name}  ·  ${Math.round(s.v * 3.6)} km/sa  ·  ${Math.round(s.h)} m`;
    },
  };
}
