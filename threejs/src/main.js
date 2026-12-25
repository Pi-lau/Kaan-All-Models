import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { loadKaan } from './kaan.js';
import { createGraphics } from './graphics.js';
import { createEngine } from './effects/engine.js';
import { createEjection } from './effects/ejection.js';
import { createDragChute } from './effects/dragchute.js';
import { createSonic } from './effects/sonic.js';
import { createStage } from './effects/stage.js';
import { createWeapons } from './effects/weapons.js';
import { createPilot } from './effects/pilot.js';
import { createFlight } from './effects/flight.js';

const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xd4d7da);
// Stüdyo fonu: yumuşak geçişli sonsuz perde
const studio = new THREE.Mesh(new THREE.SphereGeometry(190, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false,
  vertexShader: 'varying vec3 p; void main(){ p=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: 'varying vec3 p; void main(){ float y=normalize(p).y; vec3 c=mix(vec3(.62,.65,.68),vec3(.2,.235,.27),smoothstep(-.02,.6,y)); c=mix(c,vec3(.36,.38,.4),smoothstep(0.,-.55,y)); gl_FragColor=vec4(c,1.); }' }));
studio.renderOrder = -30; scene.add(studio);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.95;

const sun = new THREE.DirectionalLight(0xffffff, 2.6);
sun.position.set(14, 26, 12);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 70 });
sun.shadow.normalBias = 0.03;
scene.add(sun);

const ground = new THREE.Mesh(new THREE.CircleGeometry(200, 64), new THREE.ShadowMaterial({ opacity: 0.42 }));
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
  arka: [[9, 6.5, -20], [0, 2.8, -5]],
  kokpit: [[4.2, 7.6, 12], [0, 4.4, 6]],
  alt: [[13, 0.7, 9], [2, 2.4, -1]],
};
const anchor = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0); // uçağın dünyadaki yeri
let heading = 0;
function setView(name) {
  const [p, t] = views[name];
  controls.target.set(...t).applyAxisAngle(UP, heading).add(anchor);
  // Dar ekranda uçağın tamamı sığsın
  const k = Math.max(1, 1.35 / camera.aspect);
  camera.position.set(...p).applyAxisAngle(UP, heading).add(anchor).sub(controls.target).multiplyScalar(k).add(controls.target);
  controls.update(); graphics.cut();
}
function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix(); graphics.resize();
}
const graphics = createGraphics(renderer, scene, camera);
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
  graphics.track(kaan.model, new THREE.Vector3(0, ...(root.userData.lule ?? [1.05, 2.95, -9.2]).slice(1)), engine);
  const ejection = createEjection(kaan, root);
  const drag = createDragChute(root);
  const stage = createStage(kaan, { renderer, studio, scene, ground, sun, camera, controls });
  const locate = () => { anchor.copy(stage.at); heading = stage.heading; };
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
  const pilot = createPilot(kaan, stage, { camera, controls, engine, ejection, weapons, wheels: flight.wheels, pivot: flight.wheels[0][2],
    head: new THREE.Vector3(...(root.userData.koltuk ?? [0, 4.13, 5.3])).add(new THREE.Vector3(0, .78, .12)), setGear: (v, instant) => { toggle('takim').checked = v; kaan.setGear(v, instant); } });

  set('muhimmat', false); // ilk uçuşta mühimmat yoktu

  function refresh() {
    const out = ejection.state.active, sky = flight.active, fly = sonic.state.on || sky, mode = flight.state.mode;
    ejectBtn.textContent = out ? 'Koltuğu geri al' : 'Koltuğu fırlat';
    sonicBtn.textContent = sonic.state.on ? 'Yere dön' : 'Ses hızını aş';
    toggle('kanopi').disabled = out || fly;
    toggle('fren').disabled = toggle('takim').disabled = toggle('motor').disabled = fly;
    sonicBtn.disabled = sky || (out && !fly);
    ejectBtn.disabled = sky;
    const manual = mode === 'pilot';
    pilotBtn.disabled = manual || out || sonic.state.on || mode === 'kalkis' || mode === 'inis';
    document.body.classList.toggle('manual', manual); $('#keys').hidden = !manual;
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

  // Elle uçuş tuşları. Sayısal tuş takımı olmayan klavyede ok tuşları aynı işi görür
  let stores = false;
  const CODES = {
    KeyW: 'gas', KeyS: 'brake', KeyA: 'yawL', KeyD: 'yawR', KeyC: 'back',
    Numpad8: 'down', ArrowUp: 'down', Numpad5: 'up', Numpad2: 'up', ArrowDown: 'up', Numpad4: 'rollL', ArrowLeft: 'rollL', Numpad6: 'rollR', ArrowRight: 'rollR',
    Space: 'fire', Tab: 'weapon', KeyG: 'gear', KeyV: 'camera', KeyF: 'exit',
  };
  const flying = () => flight.state.mode === 'pilot';
  const ONCE = { weapon: weapons.next, gear: pilot.toggleGear, camera: pilot.nextCamera, exit: pilot.exit };
  let firing = false;
  const press = (k, v) => {
    $(`[data-key=${k}]`).classList.toggle('on', v);
    if (k === 'fire') { firing = v; if (v) shoot(); } else if (k in pilot.keys) pilot.keys[k] = v; else if (v) ONCE[k]();
  };
  const release = () => { for (const k of new Set(Object.values(CODES))) press(k, false); };
  for (const type of ['keydown', 'keyup']) addEventListener(type, (e) => {
    const k = CODES[e.code]; if (!k || !flying() || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault(); if (!e.repeat) press(k, type === 'keydown');
  });
  addEventListener('blur', release);
  for (const b of document.querySelectorAll('[data-key]')) {
    b.onpointerdown = (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); press(b.dataset.key, true); };
    b.onpointerup = b.onpointercancel = () => press(b.dataset.key, false);
  }
  // Fare: sürükleyince etrafa bakılır, tıklayınca ateş edilir
  const view = renderer.domElement; let drag0 = null;
  view.addEventListener('pointerdown', (e) => { if (flying()) { drag0 = { id: e.pointerId, x: e.clientX, y: e.clientY, far: 0 }; view.setPointerCapture(e.pointerId); } });
  view.addEventListener('pointermove', (e) => {
    if (!flying() || drag0?.id !== e.pointerId) return;
    const dx = e.clientX - drag0.x, dy = e.clientY - drag0.y; drag0.far += Math.abs(dx) + Math.abs(dy); drag0.x = e.clientX; drag0.y = e.clientY;
    if (drag0.far > 4) pilot.look(dx, dy);
  });
  view.addEventListener('pointerup', (e) => { if (flying() && drag0?.far <= 4 && e.pointerType === 'mouse' && e.button === 0) shoot(); drag0 = null; });
  view.addEventListener('contextmenu', (e) => { if (flying()) e.preventDefault(); });
  const shoot = () => { if (pilot.armed) weapons.fire(pilot.velocity(speed)); };
  new ResizeObserver(([e]) => document.documentElement.style.setProperty('--panel', e.target.offsetHeight + 'px')).observe($('#panel'));
  const disarm = () => { if (!flying()) return; release(); pilot.end(); weapons.end(); set('muhimmat', stores); };
  pilotBtn.onclick = () => {
    pilotBtn.blur(); stores = toggle('muhimmat').checked;
    set('muhimmat', true); weapons.begin(); launch(() => flight.control(pilot));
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
    if (flying()) {
      const w = weapons.state;
      if (firing) shoot();
      pilot.update(dt); weapons.update(dt, pilot.position, pilot.velocity(speed));
      machLabel.textContent = pilot.label() + (pilot.state.phase === 'ucus' ? `  ·  ${w.name} ${weapons.reloading ? 'yükleniyor' : w.left}  ·  Vurulan ${w.hits}` : '');
    } else if (flight.active) machLabel.textContent = flight.label();
    if (sonic.state.on) machLabel.textContent = 'Mach ' + sonic.state.mach.toFixed(2).replace('.', ',');
    const e = ejection.state;
    if (e.active && !flying() && !e.flying && e.t < 12) { // kamera pilotu izler, kullanıcının açısı korunur
      want.set(ejection.pilot.position.x * .7, Math.max(3, ejection.pilot.position.y * .62), 4);
      want.lerp(last, Math.exp(-dt * 5));
      camera.position.add(want).sub(last);
      controls.target.add(want).sub(last);
      last.copy(want);
    }
  };
  $('#bilgi').onclick = () => $('#ozellik').showModal();
  const quality = $('#grafik'); let keep = null; try { keep = localStorage.getItem('kaan-grafik'); } catch { /* yerel dosyada kapalı olabilir */ }
  if (keep && [...quality.options].some((o) => o.value === keep)) { quality.value = keep; graphics.set(keep); }
  quality.onchange = () => { graphics.set(quality.value); quality.blur(); try { localStorage.setItem('kaan-grafik', quality.value); } catch { /* önemli değil */ } };
  refresh();
  window.kaan = Object.assign(kaan, { camera, controls, renderer, scene, graphics, engine, ejection, drag, sonic, flight, stage, weapons, pilot, step, hold: false }); // konsoldan denemek için
  status.remove();
} catch (e) {
  console.error(e);
  status.textContent = 'Model yüklenemedi: ' + e.message;
}
const timer = new THREE.Timer();
renderer.setAnimationLoop((time) => {
  timer.update(time);
  const dt = timer.getDelta();
  if (!window.kaan?.hold) step(Math.min(.1, dt));
  if (window.kaan?.flight.state.mode !== 'pilot') controls.update();
  graphics.render(dt);
});
