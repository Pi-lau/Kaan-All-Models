import * as THREE from 'three';
import { METRE, Puffs, clamp, rand, smooth } from './util.js';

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
  const s = { mode: 'yok', t: 0, v: 0, h: 0, pitch: 0, x: 0, z: 0, heading: 0, bank: 0, touch: null, noseDown: null };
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

  /** Bir adım ilerlet. Dönen değer: tekerlek yere değdi mi */
  function advance(q, dt) {
    q.t += dt;
    if (q.mode === 'kalkis') {
      q.v = 80 * clamp((q.t - T_ROLL) / 7.2) + 15 * smooth(9, 15, q.t); q.h = climb(q.t); q.pitch = takeoffPitch(q.t);
    } else if (q.mode === 'seyir') { // havaalanı çevresinde oval tur
      const c = q.t % (LEG + TURN) - LEG, k = smooth(0, 4, c) * (1 - smooth(TURN - 4, TURN, c));
      q.v = 95; q.h = H; q.pitch = 2.5 + 1.5 * k; q.heading += RATE * k * dt; q.bank = -.72 * k;
    }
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
    const run = q.v * dt; q.x += Math.sin(q.heading) * run; q.z += Math.cos(q.heading) * run;
  }

  function place() {
    const roll = s.h === 0 ? s.v / 80 : 0, air = smooth(2, 30, s.h), shake = calm ? 0 : 1;
    stage.move({ x: s.x, y: s.h, z: s.z, heading: s.heading, pitch: s.pitch * DEG, roll: s.bank + shake * air * .018 * Math.sin(s.t * .8), pivot: main.z,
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

  const fresh = (mode, z, h = 0) => Object.assign(s, { mode, t: 0, v: 0, h, pitch: 0, x: 0, z, heading: 0, bank: 0, touch: null, noseDown: null });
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
    /** Kontrolü kullanıcıya ver: seyirdeyse havada, değilse pist başında */
    control(pilot) {
      const from = s.mode === 'seyir' ? { x: s.x, h: s.h, z: s.z, v: s.v, heading: s.heading, pitch: s.pitch * DEG, bank: s.bank } : null;
      fresh('pilot', START); auto = false; smoke.visible = false; stage.enter(); drag.set(false, true); controls.autoRotate = false; pilot.begin(from);
    },
    wheels: [[main.x, 0, main.z], [-main.x, 0, main.z], [nose.x, 0, nose.z]],
    land() {
      fresh('inis', 0, H); Object.assign(s, { v: 95, pitch: 2.5 });
      const sim = { ...s }; while (sim.touch === null && sim.t < 60) advance(sim, .01);
      touchAt = sim.touch; s.z = TOUCH - sim.z; // teker, eşikten 420 m sonra değsin
      begin('inis');
      setGear(false, true); drag.set(false, true); engine.set(true); engine.setAfterburner(false); engine.state.spool = Math.max(.75, engine.state.spool);
    },
    reset() {
      if (s.mode === 'yok') return;
      fresh('yok', 0); auto = false; smoke.visible = false; stage.exit();
      drag.set(false, true); engine.set(false); setGear(true, true);
    },
    /** Aşama değiştiyse true döner */
    update(dt) {
      if (s.mode === 'yok' || s.mode === 'pilot') return false;
      const mode = s.mode, before = s.t;
      for (let left = dt; left > 1e-6; left -= .01) advance(s, Math.min(.01, left));
      const passed = (t) => before < t && s.t >= t;
      if (mode === 'kalkis') {
        if (passed(10.6)) setGear(false);
        if (passed(14.5)) engine.setAfterburner(false);
        if (s.t > 19) Object.assign(s, { mode: 'seyir', t: 0 });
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
      const name = { kalkis: s.h > 0 ? 'Tırmanış' : 'Kalkış', seyir: 'Seyir', inis: s.touch !== null ? 'Yerde' : 'İniş', durdu: 'Durdu' }[s.mode];
      return `${name}  ·  ${Math.round(s.v * METRE * 3.6)} km/sa  ·  ${Math.round(s.h * METRE)} m`;
    },
  };
}
