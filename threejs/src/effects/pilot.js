import * as THREE from 'three';
import { clamp, smooth } from './util.js';

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const VMAX = 420, IDLE = 110, GEAR_TIME = 3.6, RESPAWN = 3.2, CENTER = 2500, EDGE = 10500, CEIL = 3400;
const CAMS = [{ name: 'Yakın', d: 34, h: 6.2 }, { name: 'Uzak', d: 58, h: 10 }, { name: 'Kokpit' }];

/**
 * Elle uçuş: W gaz, S fren, A/D kuyruk dümeni, burun ve yatış ayrı tuşlarda. Tam serbest dönüş (takla, ters uçuş),
 * düşük hızda tutunma kaybı, sert inişte patlama, F ile atlama. Uçak eksenleri: +z ileri, +y yukarı, +x sol
 */
export function createPilot(kaan, stage, { camera, controls, engine, ejection, weapons, setGear, head, wheels, pivot }) {
  const model = kaan.model;
  const keys = { gas: false, brake: false, yawL: false, yawR: false, down: false, up: false, rollL: false, rollR: false, back: false };
  const s = { on: false, phase: 'ucus', t: 0, v: 0, ground: true, gear: true, gearT: 9, edge: false, stall: false, cam: 0, heading: 0, pitch: 0 };
  const P = new THREE.Vector3(), Q = new THREE.Quaternion(), D = new THREE.Vector3(0, 0, 1); // yer, duruş, gidiş yönü
  const F = new THREE.Vector3(), U = new THREE.Vector3(), L = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), q = new THREE.Quaternion();
  const inp = { p: 0, r: 0, y: 0 };
  const axes = () => { F.copy(Z).applyQuaternion(Q); U.copy(Y).applyQuaternion(Q); L.copy(X).applyQuaternion(Q); };
  const turn = (axis, ang) => Q.multiply(q.setFromAxisAngle(axis, ang)); // uçağın kendi ekseninde

  // ---- Uçuş
  function ground(dt, soft) {
    const wantV = keys.gas ? 11 : keys.brake ? -9 : -1.6;
    if (keys.gas || keys.brake) s.v = clamp((s.v + wantV * dt + 6) / (VMAX + 6)) * (VMAX + 6) - 6; // S durduktan sonra geri götürür
    else s.v = Math.sign(s.v) * Math.max(0, Math.abs(s.v) + wantV * dt);
    const steer = clamp(inp.y - inp.r, -1, 1);
    s.heading += steer * .5 * clamp(s.v / 12, -1, 1) * clamp(1.15 - s.v / 90, .1, 1) * dt;
    s.pitch += ((inp.p > .3 && s.v > 58 ? .2 : 0) - s.pitch) * soft(1.6);
    s.bank = (s.bank ?? 0) * (1 - soft(6));
    Q.setFromEuler(new THREE.Euler(-s.pitch, s.heading, s.bank, 'YXZ')); axes();
    D.set(Math.sin(s.heading), 0, Math.cos(s.heading)); P.y = 0;
    if (s.pitch > .13 && s.v > 70 && inp.p > .3) { s.ground = false; D.y = .04; D.normalize(); P.y = .02; }
  }
  function air(dt, soft) {
    axes();
    const bank = Math.atan2(L.y, U.y), upright = Math.abs(F.y) < .9;
    // Bölge sınırı ve tavan: uçak kendiliğinden geri döner
    const dx = -P.x, dz = CENTER - P.z, off = Math.atan2(dx, dz) - Math.atan2(F.x, F.z), back = Math.atan2(Math.sin(off), Math.cos(off));
    s.edge = s.phase === 'ucus' && Math.hypot(dx, dz) > EDGE && Math.abs(back) > .5;
    let { p, r, y } = inp, level = 0;
    if (s.edge) { p = r = y = 0; level = -.95 * Math.sign(back); Q.premultiply(q.setFromAxisAngle(Y, .3 * Math.sign(back) * dt)); }
    if (P.y > CEIL && F.y > -.05) turn(X, .9 * smooth(CEIL, CEIL + 500, P.y) * dt * Math.sign(U.y || 1));

    const slow = smooth(72, 52, s.v); s.stall = slow > .35;
    const grip = .25 + .75 * smooth(65, 150, s.v);
    turn(X, -p * Math.min(.85, 150 / s.v) * grip * dt); turn(Z, r * 2.5 * grip * dt); turn(Y, y * .32 * grip * dt);
    if (upright && Math.abs(r) < .1 && (s.edge || Math.abs(bank) < 1.3)) turn(Z, (level - bank) * (s.edge ? 1.6 : .4) * dt); // tuş bırakılınca yavaşça düzelir
    if (upright && Math.abs(p) < .1 && U.y > .3 && (s.edge || Math.abs(D.y) < .55)) turn(X, D.y * (s.edge ? 1.5 : .55) * dt);
    Q.premultiply(q.setFromAxisAngle(Y, -L.y * clamp(48 / s.v, .13, .42) * dt)); // yatınca döner
    if (slow > 0 || s.phase === 'atladi') { a.crossVectors(F, Y); if (a.lengthSq() > .01) Q.premultiply(q.setFromAxisAngle(a.normalize(), -(slow * .55 + (s.phase === 'atladi' ? .06 : 0)) * dt)); } // tutunma kaybı: burun düşer
    Q.normalize(); axes();

    a.copy(F); a.y -= .07 * smooth(130, 75, s.v) + .45 * slow; a.normalize();
    D.lerp(a, soft(3.2)).normalize();
    // Yer etkisi: takım açık, düz ve yavaşken çöküş yere yaklaştıkça azalır
    if (s.gear && P.y < 40 && U.y > .85 && F.y > -.3 && s.v < 135) {
      const most = (3.5 + P.y * .3) / s.v; if (D.y < -most) { D.y += (-most - D.y) * soft(6); D.normalize(); }
      if (F.y < .03 && Math.abs(p) < .1 + .9 * smooth(14, 4, P.y)) turn(X, -(.03 - F.y) * 1.6 * smooth(40, 8, P.y) * dt);
    }
    const drag = keys.gas ? 5 + 19 * (1 - s.v / VMAX) : keys.brake ? -15 : clamp((IDLE - s.v) * .07, -9, 3);
    s.v = Math.max(40, s.v + (drag - 5.5 * D.y - (s.gear && s.v > 120 ? 5 : 0) - Math.abs(p) * s.v * .008) * dt);
    if (s.v > VMAX + 40) s.v = VMAX + 40;
  }
  function touch() {
    // Kanat ucu, burun ya da gövde yere değiyor mu
    const low = P.y + Math.min(2.4 - 7 * Math.abs(L.y), 3 + 10 * F.y, U.y < .3 ? -1 : 9);
    if (P.y > 0 && low > 0) return;
    const sink = -D.y * s.v, ok = s.gear && s.gearT > GEAR_TIME * .8 && U.y > .9 && low > 0 && F.y > -.13 && F.y < .32 && sink < 9.5;
    if (!ok) { crash(); return; }
    s.ground = true; s.heading = Math.atan2(F.x, F.z); s.pitch = Math.asin(F.y); s.bank = Math.atan2(L.y, U.y); P.y = 0;
    for (const [x, y, z] of wheels) for (let i = 0; i < 9; i++) weapons.dust(a.set(x, y + .4, z).applyAxisAngle(Y, s.heading).add(P).addScaledVector(D, i * 1.6));
  }
  function crash() {
    a.copy(P).setY(Math.max(1.5, P.y + 1.5)); weapons.explode(a, true); weapons.explode(b.copy(a).addScaledVector(D, 9), false);
    model.visible = false; s.v = 0; engine.set(false);
    if (s.phase === 'ucus') { s.phase = 'dustu'; s.t = 0; } else s.gone = true;
  }

  // ---- Kamera: uçağın gidişini arkadan izler, ufuk düz kalır. Fareyle bakılır, bırakınca arkaya döner
  const cf = new THREE.Vector3(0, 0, 1), cu = new THREE.Vector3(0, 1, 0), look = { x: 0, y: 0, idle: 9 }, eye = new THREE.Vector3(), aim = new THREE.Vector3(), side = new THREE.Vector3(), m = new THREE.Matrix4();
  function film(dt, snap = false) {
    const soft = (r) => (snap ? 1 : 1 - Math.exp(-dt * r));
    look.idle += dt; if (look.idle > 1.6) { look.x *= 1 - soft(3); look.y *= 1 - soft(3); }
    const lx = keys.back ? Math.PI : look.x, ly = keys.back ? 0 : look.y;
    const inside = CAMS[s.cam].d === undefined && s.phase === 'ucus', near = inside ? .08 : .5;
    if (camera.near !== near) { camera.near = near; camera.updateProjectionMatrix(); }
    if (inside) {
      model.updateMatrixWorld(true); eye.copy(head).applyMatrix4(model.matrixWorld);
      camera.position.copy(eye);
      camera.quaternion.copy(Q).multiply(q.setFromAxisAngle(Y, Math.PI + lx)).multiply(q.setFromAxisAngle(X, ly - .06));
    } else {
      const fall = s.phase === 'atladi', c = fall ? { d: 15, h: 3 } : s.phase === 'dustu' ? { d: 60 + 50 * smooth(0, 1.2, s.t), h: 12 } : CAMS[s.cam].d ? CAMS[s.cam] : CAMS[0], fit = Math.max(1, 1.35 / camera.aspect);
      if (fall) { ejection.where(eye); a.copy(cf).setY(-.12).normalize(); } else { eye.copy(P); eye.y += 2.6; a.copy(F).add(D); if (a.lengthSq() < .1) a.copy(F); if (s.ground) a.setY(0); a.normalize(); }
      if (s.phase === 'dustu') a.copy(cf).setY(-.3).applyAxisAngle(Y, dt * .25).normalize();
      if (cf.dot(a) < -.98) cf.addScaledVector(U, .1);
      cf.lerp(a, soft(4.5)).normalize();
      // Dikine tırmanırken ufuk yerine uçağın sırtı esas alınır; kamera takla atmaz, yumuşakça döner
      const k = fall ? 0 : smooth(.8, .97, Math.abs(cf.y));
      a.copy(Y).multiplyScalar(1 - k).addScaledVector(U, k); a.addScaledVector(cf, -a.dot(cf)); cu.addScaledVector(cf, -cu.dot(cf));
      if (a.lengthSq() > 1e-4 && cu.lengthSq() > 1e-4) { a.normalize(); cu.normalize(); cu.applyAxisAngle(cf, Math.atan2(b.crossVectors(cu, a).dot(cf), cu.dot(a)) * soft(3.6)); }
      side.crossVectors(cu, cf).normalize();
      const f = b.copy(cf).applyAxisAngle(cu, lx).applyAxisAngle(side, -ly); // bakış yönü
      camera.position.copy(eye).addScaledVector(f, -c.d * fit).addScaledVector(cu, c.h * fit); camera.position.y = Math.max(1.2, camera.position.y);
      aim.copy(eye).addScaledVector(f, fall ? 0 : 9).addScaledVector(cu, fall ? 0 : 2.2);
      m.lookAt(camera.position, aim, cu); camera.quaternion.setFromRotationMatrix(m);
    }
    controls.target.copy(eye); stage.sky();
  }

  function pose() { stage.pose(P, Q, Math.atan2(F.x, F.z), pivot); }
  function spawn(from) {
    ejection.reset(); model.visible = true;
    Object.assign(s, { on: true, phase: 'ucus', t: 0, v: from?.v ?? 0, ground: !from, gear: !from, gearT: 9, edge: false, stall: false, gone: false, heading: from?.heading ?? 0, pitch: from?.pitch ?? 0, bank: from?.bank ?? 0 });
    P.set(from?.x ?? 0, from?.h ?? 0, from?.z ?? 60); Q.setFromEuler(new THREE.Euler(-s.pitch, s.heading, s.bank, 'YXZ')); axes(); D.copy(F).setY(0).normalize();
    inp.p = inp.r = inp.y = 0; look.x = look.y = 0;
    setGear(s.gear, true); engine.set(true); pose(); cf.copy(D); cu.copy(Y); film(0, true);
  }

  return {
    state: s, keys, position: P, quaternion: Q,
    get camera() { return CAMS[s.cam].name; },
    get armed() { return s.phase === 'ucus' && P.y > 8; },
    begin(from) { controls.enabled = false; s.cam = 0; for (const k in keys) keys[k] = false; spawn(from); },
    end() {
      if (!s.on) return;
      s.on = false; model.visible = true; ejection.reset(); controls.enabled = true; camera.near = .5; camera.updateProjectionMatrix();
    },
    velocity: (out) => out.copy(D).multiplyScalar(s.v),
    look(dx, dy) { look.x -= dx * .005; look.y = clamp((look.y - dy * .004 + 1.2) / 2.2) * 2.2 - 1.2; look.idle = 0; },
    nextCamera() { s.cam = (s.cam + 1) % CAMS.length; film(0, true); },
    toggleGear() { if (s.phase !== 'ucus' || s.ground) return; s.gear = !s.gear; s.gearT = 0; setGear(s.gear); },
    /** F: uçaktan atla; atladıktan sonra pistte yeni uçak */
    exit() {
      if (s.phase === 'atladi') { if (s.t > 1) spawn(); return; }
      if (s.phase !== 'ucus') return;
      model.updateMatrixWorld(true); ejection.bail(stage.scene, Math.atan2(F.x, F.z), a.copy(D).multiplyScalar(s.v));
      s.phase = 'atladi'; s.t = 0; look.x = look.y = 0; engine.setAfterburner(false);
    },
    update(dt) {
      s.t += dt;
      const free = s.phase === 'ucus', drift = s.phase === 'atladi';
      if (drift) { // paraşütle süzülme: W/S/A/D bakılan yöne göre
        a.copy(cf).setY(0).normalize(); b.set(a.z, 0, -a.x);
        ejection.steer(a.multiplyScalar((keys.gas - keys.brake) * 7).addScaledVector(b, (keys.yawL - keys.yawR) * 7), dt);
        for (const k of ['gas', 'brake']) held[k] = keys[k], keys[k] = false;
      }
      if (s.phase !== 'dustu' && !s.gone) for (let left = dt; left > 1e-6 && model.visible; left -= .01) {
        const h = Math.min(.01, left), soft = (r) => 1 - Math.exp(-h * r);
        inp.p += ((free ? keys.up - keys.down : 0) - inp.p) * soft(5); inp.r += ((free ? keys.rollR - keys.rollL : 0) - inp.r) * soft(7); inp.y += ((free ? keys.yawL - keys.yawR : 0) - inp.y) * soft(4);
        s.gearT += h; if (s.ground) ground(h, soft); else air(h, soft);
        P.addScaledVector(D, s.v * h); if (!s.ground) touch();
      }
      if (drift) Object.assign(keys, held);
      else if (free && model.visible) engine.setAfterburner(keys.gas);
      if (s.phase === 'dustu' && s.t > RESPAWN) spawn();
      pose(); film(dt);
    },
    label() {
      if (s.phase === 'dustu') return 'Uçak düştü';
      if (s.phase === 'atladi') return ejection.landed ? 'Yere indin  ·  F: yeni uçak' : 'Atladın  ·  F: yeni uçak';
      return `${s.edge ? 'Bölge sınırı  ·  ' : s.stall && !s.ground ? 'Hız düşük!  ·  ' : ''}${Math.round(Math.abs(s.v) * 3.6)} km/sa  ·  ${Math.round(P.y)} m`;
    },
  };
}
const held = {};
