import * as THREE from 'three';
import { Puffs, rand, smooth } from './util.js';

const T_SEAT = .5, BURN = .5, T_CHUTE = 1.3, T_SPLIT = 1.9, SINK = 3.4;

const mat = (color, roughness = .8, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
function add(parent, geo, m, x, y, z, rx = 0) {
  const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.x = rx; o.castShadow = o.receiveShadow = true; parent.add(o); return o;
}

function buildSeat() {
  const g = new THREE.Group(), dark = mat(0x23272b, .6, .4), pad = mat(0x3b4034, .95), handle = mat(0xe0b400, .5);
  const box = (...a) => new THREE.BoxGeometry(...a);
  add(g, box(.5, .16, .5), dark, 0, .08, .05);
  add(g, box(.42, .07, .44), pad, 0, .19, .07);
  add(g, box(.46, .8, .1), dark, 0, .56, -.24, -.12);
  add(g, box(.38, .62, .06), pad, 0, .52, -.17, -.12);
  add(g, box(.34, .22, .16), dark, 0, 1.03, -.28);
  for (const x of [-.25, .25]) {
    add(g, box(.04, .24, .46), dark, x, .2, .05);
    add(g, new THREE.CylinderGeometry(.035, .035, 1, 12), mat(0x8a9096, .4, .8), x, .55, -.33, -.12);
  }
  add(g, new THREE.TorusGeometry(.06, .014, 8, 20), handle, 0, .27, .3);
  return g;
}

function buildPilot() {
  const g = new THREE.Group(), suit = mat(0x4d5a40, .95), vest = mat(0x2f362b, .9), black = mat(0x15171a, .5), white = mat(0xd9dcdd, .35);
  const cap = (r, l) => new THREE.CapsuleGeometry(r, l, 6, 14);
  add(g, cap(.13, .28), suit, 0, .3, -.02, -.1);
  add(g, new THREE.BoxGeometry(.3, .3, .24), vest, 0, .4, -.02, -.1);
  add(g, new THREE.SphereGeometry(.125, 24, 18), white, 0, .74, -.03);
  add(g, new THREE.SphereGeometry(.112, 24, 14, 0, Math.PI * 2, 0, Math.PI * .5), black, 0, .74, .005, Math.PI * .46);
  add(g, new THREE.CylinderGeometry(.04, .055, .1, 12), black, 0, .665, .1, 1.2);
  const legs = [], arms = [];
  for (const x of [-.09, .09]) {
    const hip = new THREE.Group(); hip.position.set(x, .12, 0); g.add(hip);
    add(hip, cap(.07, .24), suit, 0, -.18, 0);
    const knee = new THREE.Group(); knee.position.y = -.37; hip.add(knee);
    add(knee, cap(.055, .22), suit, 0, -.16, 0);
    add(knee, new THREE.BoxGeometry(.09, .08, .2), black, 0, -.34, .04);
    legs.push({ hip, knee });
  }
  for (const x of [-.19, .19]) {
    const sh = new THREE.Group(); sh.position.set(x, .53, -.03); g.add(sh);
    add(sh, cap(.045, .2), suit, 0, -.13, 0);
    const el = new THREE.Group(); el.position.y = -.27; sh.add(el);
    add(el, cap(.04, .16), suit, 0, -.1, 0); add(el, new THREE.SphereGeometry(.045, 12, 10), black, 0, -.23, 0);
    arms.push({ sh, el, x });
  }
  /** k: 0 = oturuyor, 1 = paraşütte asılı. stand: 1 = yerde ayakta, kollar aşağıda */
  g.pose = (k, stand = 0) => {
    const L = THREE.MathUtils.lerp;
    for (const { hip, knee } of legs) { hip.rotation.x = L(-1.5, -.15 * (1 - stand), k); knee.rotation.x = L(1.35, .25 * (1 - stand), k); }
    for (const { sh, el, x } of arms) { sh.rotation.set(L(-.45, L(-2.75, -.1, stand), k), 0, L(0, x * L(-1.2, .8, stand), k)); el.rotation.x = L(-.95, -.35, k); }
  };
  g.pose(0);
  return g;
}

function buildChute() {
  const g = new THREE.Group(), N = 16, R = 2.4, geo = new THREE.SphereGeometry(R, N * 2, 14, 0, Math.PI * 2, 0, Math.PI * .46).toNonIndexed();
  const pos = geo.attributes.position, col = [], A = new THREE.Color(0xc8181e), B = new THREE.Color(0xf2f2ee);
  for (let i = 0; i < pos.count; i += 3) {
    const a = Math.atan2(pos.getZ(i) + pos.getZ(i+1) + pos.getZ(i+2), pos.getX(i) + pos.getX(i+1) + pos.getX(i+2));
    const c = Math.floor((a / Math.PI + 1) * N / 2) % 2 ? A : B; for (let k = 0; k < 3; k++) col.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const dome = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .9 }));
  dome.castShadow = true; dome.position.y = 4.2; g.add(dome);
  const y = 4.2 + R * Math.cos(Math.PI * .46), r = R * Math.sin(Math.PI * .46), l = [];
  for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2; l.push(Math.cos(a) * r, y, Math.sin(a) * r, i % 2 ? .13 : -.13, 0, 0); }
  const lines = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(l, 3)), new THREE.LineBasicMaterial({ color: 0x4a4d50 }));
  g.add(lines);
  g.dome = dome; g.lines = lines;
  return g;
}

/** Koltuk fırlatma. Her şey yalnızca t'nin (saniye) işlevi; ileri geri sarılabilir. */
export function createEjection(kaan, root) {
  const HOME = new THREE.Vector3(...(root.userData.koltuk ?? [0, 4.13, 5.3])); // koltuğun kokpitteki yeri
  const seat = buildSeat(), pilot = buildPilot(), chute = buildChute();
  const smoke = new Puffs(130), fire = new Puffs(24);
  const canopy = kaan.model.getObjectByName('Kanopi');
  const canopyHome = canopy.position.clone(), canopyFrom = new THREE.Quaternion(), q = new THREE.Quaternion(), spin = new THREE.Vector3(.8, .25, -.55).normalize();
  root.add(seat, pilot, chute, smoke, fire);
  const s = { active: false, t: 0, flying: false, alt: 0, down: false };
  // Uçaktan atlanınca parçalar uçaktan ayrılıp dünyada kendi yoluna gider
  const free = new THREE.Group(), lid = new THREE.Group(), carry = new THREE.Vector3(), canopyParent = canopy.parent, parts = [seat, pilot, chute, smoke, fire];
  free.add(lid); lid.matrixAutoUpdate = false;

  // Fırlatma yolu: roket yanışı, sonra sürtünmeyle limit hıza iniş
  const height = (t) => {
    if (t <= 0) return 0;
    if (t < BURN) return 30 * t * t;
    const u = t - BURN;
    return 7.5 + (30 + SINK) / 2 * (1 - Math.exp(-2 * u)) - SINK * u;
  };
  const wind = (t) => (s.flying ? -(10 * t + 16 * t * t) : 0);
  const path = (t, out) => out.set(HOME.x + 1.7 * Math.max(0, t - .6), HOME.y + height(t), HOME.z - .25 * Math.min(height(t), 6) * .5 + wind(Math.max(0, t)));
  const p = new THREE.Vector3(), a = new THREE.Vector3();

  function place() {
    const t = s.t, ts = t - T_SEAT;
    // Kanopi atılır, döner ve sağ tarafa düşer
    if (s.active) {
      const floor = s.flying ? -200 : 1.08 - s.alt, y0 = canopyHome.y, land = s.flying ? 99 : (14 + Math.sqrt(196 + 19.6 * (y0 - floor))) / 9.8;
      const c = Math.min(t, land);
      canopy.position.set(-5.5 * c, y0 + 14 * c - 4.9 * c * c, canopyHome.z - 4 * c + wind(c));
      q.setFromAxisAngle(spin, s.flying || s.alt > 5 ? c * 5 : Math.PI * 2 * (c / land));
      canopy.quaternion.copy(canopyFrom).slerp(new THREE.Quaternion(), smooth(0, land, c)).premultiply(q);
      canopy.visible = canopy.position.z > -90;
    }
    // Koltuk
    path(Math.min(ts, T_SPLIT), p);
    const tilt = -.12 * smooth(0, .5, ts);
    if (ts < T_SPLIT) { seat.position.copy(p); seat.rotation.set(tilt, 0, 0); }
    else {
      const u0 = ts - T_SPLIT, v = -SINK + (30 + SINK) * Math.exp(-2 * (T_SPLIT - BURN)), h = p.y - .3 + s.alt;
      const land = s.flying ? 99 : (v + Math.sqrt(v * v + 19.6 * h)) / 9.8, u = Math.min(u0, land), k = u / land;
      seat.position.set(p.x + .6 * u, p.y + v * u - 4.9 * u * u, p.z + 4.5 * u + wind(ts) - wind(T_SPLIT));
      seat.rotation.set(s.flying ? tilt + u * 3 : tilt + (Math.PI * 1.5 - tilt) * k, 0, .4 * Math.sin(k * Math.PI));
    }
    // Pilot + paraşüt
    path(ts, p);
    const hang = smooth(T_SPLIT - .2, T_SPLIT + .6, ts), ground = .62 - s.alt;
    const landed = !s.flying && ts > 1 && p.y + .2 < ground;
    s.down = landed;
    if (landed) { // iniş anını bul ve orada dur
      let lo = 1, hi = ts;
      for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; path(m, a); if (a.y + .2 < ground) hi = m; else lo = m; }
      path(lo, p); s.landedAt = lo;
    }
    const sway = hang * (landed ? 0 : 1) * Math.sin(ts * 1.7) * .12;
    pilot.position.set(p.x, p.y + .2, p.z); pilot.rotation.set(tilt * (1 - hang), 0, sway);
    const open = smooth(T_CHUTE, T_CHUTE + 1, ts), fall = landed ? smooth(0, 1.8, ts - s.landedAt) : 0;
    pilot.pose(hang, fall);
    chute.visible = s.active && open > .01;
    chute.position.set(p.x, p.y + .72 - .72 * fall, p.z); chute.rotation.set(0, 0, sway - fall * Math.PI / 2);
    const breathe = 1 + .03 * Math.sin(ts * 5);
    chute.scale.set((.12 + .88 * open) * breathe * (1 - .25 * fall), (.35 + .65 * open), (.12 + .88 * open) * breathe);
    chute.dome.scale.set(1, 1, 1); chute.dome.scale.x = 1 - .84 * fall;
    chute.lines.visible = fall < .5;
    seat.visible = pilot.visible = !s.flying || p.z > -90;
    if (p.z < -90) chute.visible = false;

    // Roket alevi ve duman izi
    const live = s.active && ts > 0;
    smoke.visible = live && ts < 7; fire.visible = live && ts < BURN + .1;
    if (smoke.visible) {
      for (let i = 0; i < smoke.count; i++) {
        const born = i / smoke.count * (BURN + .25), age = ts - born;
        if (age < 0) { smoke.set(i, 0, -99, 0, 0, 0); continue; }
        path(born, a); const sp = .25 + 1.1 * (1 - Math.exp(-age * 1.4));
        smoke.set(i, a.x + (rand(i) - .5) * sp, a.y - .35 - rand(i, 3) * .9 * (1 - Math.exp(-age * 3)) + age * .15, a.z - .2 + (rand(i, 1) - .5) * sp + wind(ts) - wind(born),
          .5 + 1.6 * (1 - Math.exp(-age * 1.2)), .5 * Math.exp(-age * .75), Math.max(0, .8 - age * 6));
      }
      smoke.commit();
    }
    if (fire.visible) {
      for (let i = 0; i < fire.count; i++) { const k = (i / fire.count + ts * 9) % 1; fire.set(i, p.x + (rand(i) - .5) * .25, p.y - .1 - k * 1.8, p.z - .15 + (rand(i, 2) - .5) * .25, .5 - .25 * k, (1 - k) * .9, 1); }
      fire.commit();
    }
  }
  place();

  return {
    state: s, seat, pilot,
    start(flying) { if (s.active) return; canopyFrom.copy(canopy.quaternion); Object.assign(s, { active: true, t: 0, flying }); },
    /** Uçaktan atla: koltuk uçağın o anki yerinden dik yukarı çıkar, uçağın hızı havada söner */
    bail(scene, heading, velocity) {
      if (s.active) return;
      root.updateWorldMatrix(true, true); const from = root.localToWorld(HOME.clone());
      free.rotation.y = heading; free.position.copy(from).sub(a.copy(HOME).applyAxisAngle(new THREE.Vector3(0, 1, 0), heading)); s.alt = free.position.y = Math.max(0, free.position.y);
      lid.matrix.copy(root.matrixWorld).invert().multiply(canopyParent.matrixWorld);
      free.add(...parts); lid.add(canopy); scene.add(free); carry.copy(velocity).setY(0).multiplyScalar(.7);
      this.start(false); place();
    },
    where(out) { return free.localToWorld(out.copy(pilot.position)); },
    get landed() { return s.down; },
    /** Paraşütçüyü yatayda kaydır */
    steer(v, dt) {
      if (s.down) return;
      free.position.addScaledVector(carry, dt).addScaledVector(v, s.t > 2.5 ? dt : 0); carry.multiplyScalar(Math.exp(-1.4 * dt)); free.updateMatrixWorld(true);
    },
    reset() {
      if (free.parent) { root.add(...parts); canopyParent.add(canopy); free.removeFromParent(); }
      Object.assign(s, { active: false, t: 0, flying: false, alt: 0, down: false });
      canopy.position.copy(canopyHome); canopy.quaternion.identity(); canopy.visible = true;
      kaan.setCanopy(false, true); place();
    },
    update(dt) { if (s.active) { s.t += dt; place(); } },
  };
}
