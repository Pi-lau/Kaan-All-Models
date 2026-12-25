import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { loadKaan } from './kaan.js';
import { createEngine } from './effects/engine.js';
import { createEjection } from './effects/ejection.js';
import { createDragChute } from './effects/dragchute.js';
import { createSonic } from './effects/sonic.js';
import { createStage } from './effects/stage.js';
import { createWeapons } from './effects/weapons.js';
import { createFlight } from './effects/flight.js';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xd4d7da);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.95;

const sun = new THREE.DirectionalLight(0xffffff, 2.6);
sun.position.set(14, 26, 12);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 70 });
sun.shadow.normalBias = 0.03;
scene.add(sun);

const ground = new THREE.Mesh(new THREE.CircleGeometry(200, 64), new THREE.ShadowMaterial({ opacity: 0.2 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 400);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.54;
controls.minDistance = 3;
controls.maxDistance = 80;
controls.autoRotateSpeed = 0.8;

const views = {
  genel: [[17, 12, 22], [0, 2.6, 0]],
  ust: [[0, 50, 2.01], [0, 0, 2]],
  firlatma: [[31, 9, 37], [0, 3, 4]],
  ucus: [[25, 8, 15], [0, 2.6, -1]],
  takip: [[0, 9.5, -36], [0, 3.6, 8]],
  arka: [[9, 6.5, -20], [0, 2.8, -5]],
  kokpit: [[4.2, 7.6, 12], [0, 4.4, 6]],
  alt: [[13, 0.7, 9], [2, 2.4, -1]],
};
const anchor = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0); // uçağın dünyadaki yeri
const SIDE = new THREE.Vector3(1, 0, 0);
let heading = 0, tilt = 0;
function setView(name) {
  const [p, t] = views[name];
  controls.target.set(...t).applyAxisAngle(SIDE, -tilt).applyAxisAngle(UP, heading).add(anchor);
  // Dar ekranda uçağın tamamı sığsın
  const k = Math.max(1, 1.35 / camera.aspect);
  camera.position.set(...p).applyAxisAngle(SIDE, -tilt).applyAxisAngle(UP, heading).add(anchor).sub(controls.target).multiplyScalar(k).add(controls.target);
  controls.update();
}
function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();
setView('genel');

const $ = (q) => document.querySelector(q);
const status = $('#status'), machLabel = $('#mach'), ejectBtn = $('#firlat'), sonicBtn = $('#ses'), upBtn = $('#kalkis'), downBtn = $('#inis'), pilotBtn = $('#pilot');
const toggle = (name) => $(`[data-toggle=${name}]`);
let step = () => {};
try {
  const kaan = await loadKaan(window.KAAN_GLB ?? 'kaan.glb');
  scene.add(kaan.model);
  const root = kaan.model.getObjectByName('KAAN');
  const engine = createEngine(kaan, root);
  const ejection = createEjection(kaan, root);
  const drag = createDragChute(root);
  const stage = createStage(kaan, { scene, ground, sun, camera, controls });
  const locate = () => { anchor.copy(stage.at); heading = stage.heading; tilt = stage.tilt; };
  const sonic = createSonic(kaan, root, stage);

  const on = {
    donus: (v) => { controls.autoRotate = v; }, motor: engine.set, takim: (v) => kaan.setGear(v), kanopi: (v) => kaan.setCanopy(v), muhimmat: kaan.setStores, fren: (v) => drag.set(v),
  };
  const set = (name, v) => { toggle(name).checked = v; on[name](v); };
  for (const el of document.querySelectorAll('[data-toggle]')) el.onchange = () => on[el.dataset.toggle](el.checked);
  for (const el of document.querySelectorAll('[data-view]')) el.onclick = () => { flight.free(); locate(); setView(el.dataset.view); };

  const flight = createFlight(kaan, stage, { scene, controls, engine, drag, aspect: () => camera.aspect,
    setGear: (v, instant) => { toggle('takim').checked = v; kaan.setGear(v, instant); } });

  const weapons = createWeapons(kaan, stage, scene), speed = new THREE.Vector3();

  set('muhimmat', false); // ilk uçuşta mühimmat yoktu

  function refresh() {
    const out = ejection.state.active, sky = flight.active, fly = sonic.state.on || sky, mode = flight.state.mode;
    ejectBtn.textContent = out ? 'Koltuğu geri al' : 'Koltuğu fırlat';
    sonicBtn.textContent = sonic.state.on ? 'Yere dön' : 'Ses hızını aş';
    toggle('kanopi').disabled = out || fly;
    toggle('fren').disabled = toggle('takim').disabled = toggle('motor').disabled = fly;
    sonicBtn.disabled = sky || (out && !fly);
    ejectBtn.disabled = sky;
    const pilot = mode === 'pilot';
    pilotBtn.disabled = pilot || out || sonic.state.on || mode === 'kalkis' || mode === 'inis';
    toggle('muhimmat').disabled = pilot; $('#keys').hidden = !pilot;
    upBtn.textContent = !sky || mode === 'durdu' ? 'Kalkış yap' : 'Sahneye dön';
    downBtn.textContent = mode === 'durdu' ? 'Sahneye dön' : 'İniş yap';
    upBtn.disabled = out || sonic.state.on; downBtn.disabled = upBtn.disabled || mode === 'kalkis' || mode === 'inis';
    toggle('motor').checked = engine.state.on; toggle('fren').checked = drag.state.on;
    machLabel.hidden = !fly;
  }
  const last = new THREE.Vector3(), want = new THREE.Vector3();
  ejectBtn.onclick = () => {
    if (ejection.state.active) { ejection.reset(); locate(); setView(sonic.state.on ? 'ucus' : 'genel'); }
    else { ejection.start(sonic.state.on); locate(); setView('firlatma'); }
    toggle('kanopi').checked = false;
    last.copy(controls.target);
    refresh();
  };
  sonicBtn.onclick = () => {
    if (sonic.state.on) {
      sonic.stop(); locate(); engine.setAfterburner(false); set('takim', true); set('motor', false);
      if (ejection.state.active) ejection.reset();
      setView('genel');
    } else {
      set('kanopi', false); set('fren', false); toggle('takim').checked = false; kaan.setGear(false, true); set('motor', true); engine.setAfterburner(true);
      engine.state.spool = Math.max(.75, engine.state.spool);
      sonic.start(); locate(); setView('ucus');
    }
    refresh();
  };

  // Elle uçuş: 6 tuş (klavye ya da ekrandaki düğmeler)
  let stores = false;
  const CODES = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'gas', Space: 'fire' };
  const press = (k, v) => {
    $(`[data-key=${k}]`).classList.toggle('on', v);
    if (k !== 'fire') flight.keys[k] = v;
    else if (v && flight.state.h > 15) weapons.fire(flight.velocity(speed));
  };
  const flying = () => flight.state.mode === 'pilot', release = () => { for (const k of Object.values(CODES)) press(k, false); };
  for (const type of ['keydown', 'keyup']) addEventListener(type, (e) => {
    const k = CODES[e.code]; if (!k || !flying() || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault(); if (!e.repeat) press(k, type === 'keydown');
  });
  addEventListener('blur', release);
  for (const b of document.querySelectorAll('[data-key]')) {
    b.onpointerdown = (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); press(b.dataset.key, true); };
    b.onpointerup = b.onpointercancel = () => press(b.dataset.key, false);
  }
  new ResizeObserver(([e]) => document.documentElement.style.setProperty('--panel', e.target.offsetHeight + 'px')).observe($('#panel'));
  const disarm = () => { if (!flying()) return; release(); weapons.end(); set('muhimmat', stores); };
  pilotBtn.onclick = () => {
    pilotBtn.blur(); stores = toggle('muhimmat').checked;
    launch(flight.control); set('muhimmat', true); weapons.begin(); locate(); setView('takip');
  };

  const launch = (go) => {
    set('kanopi', false); set('donus', false);
    go(); refresh();
  };
  const home = () => { disarm(); flight.reset(); locate(); setView('genel'); refresh(); };
  upBtn.onclick = () => (flight.active && flight.state.mode !== 'durdu' ? home() : launch(flight.takeoff));
  downBtn.onclick = () => (flight.state.mode === 'durdu' ? home() : (disarm(), launch(flight.land)));

  step = (dt) => {
    kaan.update(dt);
    engine.update(dt);
    ejection.update(dt);
    drag.update(dt);
    sonic.update(dt);
    if (flight.update(dt)) refresh();
    if (flight.active) {
      const w = weapons.state, armed = flying();
      if (armed) weapons.update(dt, stage.at, flight.velocity(speed));
      machLabel.textContent = flight.label() + (armed ? `  ·  Mühimmat ${weapons.reloading ? 'yükleniyor' : w.left}  ·  Vurulan ${w.hits}` : '');
    }
    if (sonic.state.on) machLabel.textContent = 'Mach ' + sonic.state.mach.toFixed(2).replace('.', ',');
    const e = ejection.state;
    if (e.active && !e.flying && e.t < 12) { // kamera pilotu izler, kullanıcının açısı korunur
      want.set(ejection.pilot.position.x * .7, Math.max(3, ejection.pilot.position.y * .62), 4);
      want.lerp(last, Math.exp(-dt * 5));
      camera.position.add(want).sub(last);
      controls.target.add(want).sub(last);
      last.copy(want);
    }
  };
  refresh();
  window.kaan = Object.assign(kaan, { camera, controls, engine, ejection, drag, sonic, flight, stage, weapons, step, hold: false }); // konsoldan denemek için
  status.remove();
} catch (e) {
  console.error(e);
  status.textContent = 'Model yüklenemedi: ' + e.message;
}
const timer = new THREE.Timer();
renderer.setAnimationLoop((time) => {
  timer.update(time);
  if (!window.kaan?.hold) step(Math.min(.1, timer.getDelta()));
  controls.update();
  renderer.render(scene, camera);
});
