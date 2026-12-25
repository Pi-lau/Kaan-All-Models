import * as THREE from 'three';
import { rand } from './util.js';
import { Clouds, HAZE, HIGH, SUN, boxShadows, buildMountains, buildSky, buildTrees, landMaterial, weather } from './world.js';

export const RUNWAY = 2600, WIDTH = 46, ORBIT = 5000; // pist boyu ve eni, ses hızı rotasının yarıçapı (m)
const LAND = 170000;

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 16;
  return t;
}

function buildWorld() {
  const world = new THREE.Group(), field = world;
  // Zemin katmanları derinlik yazmaz, sırayla boyanır: uzakta titreşme olmaz
  const layer = (parent, geo, mat, order, y = 0) => {
    const m = new THREE.Mesh(geo, mat); mat.depthWrite = false; m.renderOrder = order; m.position.y = y; m.frustumCulled = false; parent.add(m); return m;
  };
  const flat = (w, l) => new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2);

  const { sky, envSky } = buildSky();
  world.add(buildMountains());

  const grass = canvasTexture(1024, 1024, (x, w, h) => {
    x.fillStyle = '#75804f'; x.fillRect(0, 0, w, h);
    const tones = ['#6b784a', '#818a57', '#8c8c5e', '#647146', '#7a8353'];
    for (let i = 0; i < 2600; i++) {
      const r = 4 + 34 * rand(i, 1) ** 3, px = rand(i, 2) * w, py = rand(i, 3) * h;
      x.globalAlpha = .16; x.fillStyle = tones[i % 5];
      for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) { x.beginPath(); x.ellipse(px + ox, py + oy, r * 1.5, r, rand(i, 4) * 3, 0, 7); x.fill(); }
    }
    x.globalAlpha = .3; for (let i = 0; i < 9000; i++) { x.fillStyle = tones[i % 5]; x.fillRect(rand(i, 5) * w, rand(i, 6) * h, 2, 3); }
  });
  layer(world, flat(LAND, LAND), landMaterial(grass), -11);

  // ---- Pist: z = 0 eşik, uçuş yönü +z
  const asphalt = canvasTexture(512, 512, (x, w, h) => {
    x.fillStyle = '#625f5a'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 14000; i++) { x.fillStyle = i % 2 ? '#706c66' : '#55524e'; x.globalAlpha = .5; x.fillRect(rand(i, 1) * w, rand(i, 2) * h, 2, 2); }
    x.globalAlpha = .35; x.fillStyle = '#4a4844'; for (let i = 0; i < 2; i++) x.fillRect(0, i * h / 2, w, 2);
  });
  asphalt.repeat.set(2, (RUNWAY + 240) / 23);
  const apron = asphalt.clone(); apron.repeat.set(12, 16);
  const tar = (map) => weather(new THREE.MeshStandardMaterial({ map, roughness: .9, envMapIntensity: .8 }));
  layer(field, flat(WIDTH + 14, RUNWAY + 240), tar(asphalt), -9).position.z = RUNWAY / 2;
  layer(field, flat(22, RUNWAY), tar(asphalt), -9).position.set(-150, 0, RUNWAY / 2);
  layer(field, flat(150, 380), tar(apron), -9).position.set(-236, 0, 700);
  for (const z of [30, 700, 1300, 1900, RUNWAY - 30]) layer(field, flat(130, 22), tar(apron), -9).position.set(-88, 0, z);
  const rubber = layer(field, flat(12, 420), new THREE.MeshBasicMaterial({ color: 0x26282a, transparent: true, opacity: .32 }), -8); rubber.position.z = 480;

  // Çizgiler tek örgüde
  const quads = [], paint = (x, z, w, l) => quads.push([x, z, w, l]);
  for (const s of [-1, 1]) {
    paint(s * (WIDTH / 2 - .6), RUNWAY / 2, .9, RUNWAY);
    for (const e of [0, 1]) {
      const at = (z) => (e ? RUNWAY - z : z);
      for (let i = 0; i < 6; i++) paint(s * (2.6 + i * 3.4), at(22), 1.8, 30);
      for (const [z, n] of [[150, 3], [300, 0], [450, 2], [600, 1]]) for (let i = 0; i < n; i++) paint(s * (10 + i * 3), at(z), 1.8, 22);
      paint(s * 12, at(300), 6, 45);
    }
  }
  for (let z = 110; z < RUNWAY - 100; z += 50) paint(0, z, .9, 30);
  const v = [], n = [], id = [];
  for (const [x, z, w, l] of quads) { const o = v.length / 3; for (const [a, b] of [[-1, -1], [-1, 1], [1, 1], [1, -1]]) { v.push(x + a*w/2, 0, z + b*l/2); n.push(0, 1, 0); } id.push(o, o+1, o+2, o, o+2, o+3); }
  const lines = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(v, 3)).setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)).setIndex(id);
  layer(field, lines, new THREE.MeshStandardMaterial({ color: 0xe9ebe8, roughness: .9 }), -7);

  // Pist ışıkları, ağaçlar, hangarlar, kule
  const o = new THREE.Object3D();
  const many = (geo, mat, list) => {
    const m = new THREE.InstancedMesh(geo, mat, list.length); m.frustumCulled = false;
    list.forEach(([x, y, z, sx, sy = sx, sz = sx, r = 0], i) => { o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.rotation.y = r; o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
    field.add(m); return m;
  };
  const lamps = [], papi = [];
  for (let z = 0; z <= RUNWAY; z += 50) for (const s of [-1, 1]) lamps.push([s * (WIDTH / 2 + 2), .3, z, .22]);
  for (let i = 1; i <= 8; i++) for (let k = -2; k <= 2; k++) lamps.push([k * 2.2, .4, -30 * i - 20, .3]);
  for (let i = 0; i < 4; i++) papi.push([WIDTH / 2 + 14 + i * 5, .7, 310, .6]);
  many(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfff3cf }), lamps);
  const pm = many(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshBasicMaterial(), papi);
  for (let i = 0; i < 4; i++) pm.setColorAt(i, new THREE.Color(i < 2 ? 0xff2a1c : 0xffffff));
  const trees = [];
  for (let i = 0; i < 900; i++) {
    const s = rand(i) < .5 ? -1 : 1, h = 6 + 8 * rand(i, 3), x = s * ((s < 0 ? 350 : 130) + 420 * rand(i, 1) ** 1.6), z = -700 + rand(i, 2) * (RUNWAY + 1400);
    trees.push([x, z, h]);
  }
  world.add(buildTrees(trees));
  const wall = new THREE.MeshStandardMaterial({ color: 0xc9cdce, roughness: .8 }), dark = new THREE.MeshStandardMaterial({ color: 0x4a5661, roughness: .6 }), box = new THREE.BoxGeometry(1, 1, 1);
  const hangars = [560, 640, 720, 800].map((z) => [-300, z]);
  many(box, wall, [...hangars.map(([x, z]) => [x, 6, z, 44, 12, 58]), [-300, 5, 900, 26, 10, 40], [-262, 14, 960, 7, 28, 7]]);
  many(box, dark, [...hangars.map(([x, z]) => [x + 22.2, 5, z, .5, 10, 44]), [-262, 30, 960, 12, 5, 12]]);
  many(box, wall, [...hangars.map(([x, z]) => [x, 12.6, z, 46, 1.2, 60]), [-262, 33, 960, 14, 1, 14]]);

  layer(field, boxShadows([...hangars.map(([x, z]) => [x, z, 46, 60, 13.2]), [-300, 900, 26, 40, 10], [-262, 960, 7, 7, 28], [-262, 960, 13, 13, 34]]), new THREE.MeshBasicMaterial({ color: 0x05080a, transparent: true, opacity: .6, side: THREE.DoubleSide, fog: false }), -6.4);

  // Bulutlar da yerinde durur; ses hızı rotasının iki yanına serpilir
  const clouds = [];
  for (let c = 0; c < 300; c++) {
    const a = rand(c, 1) * Math.PI * 2, r = 110 + 260 * rand(c, 9) ** 2, y = 700 + 480 * rand(c, 5);
    if (c < 170) { const q = ORBIT + (rand(c, 2) < .5 ? -1 : 1) * (r * 1.6 + 60 + 2600 * rand(c, 3) ** 1.7); clouds.push([ORBIT - Math.cos(a) * q, y, Math.sin(a) * q, r]); }
    else { const q = 2500 + 12000 * Math.sqrt(rand(c, 3)); clouds.push([Math.cos(a) * q, y + 150, 2500 + Math.sin(a) * q, r * 1.5]); }
  }
  world.add(new Clouds(clouds));
  return { world, sky, envSky };
}

/** Uçuş sahnesi. Dünya sabittir: pist, arazi ve bulutlar yerinde durur; uçak içinde gerçekten yol alır, kamera onu izler */
export function createStage(kaan, { renderer, scene, ground, sun, camera, controls, studio }) {
  const model = kaan.model, at = new THREE.Vector3(), next = new THREE.Vector3(), sunHome = sun.position.clone();
  let env = null;
  model.rotation.order = 'YXZ'; scene.add(sun.target);
  const Y = new THREE.Vector3(0, 1, 0);
  let W = null, saved = null, yaw = 0;
  const air = () => { const y = Math.max(0, at.y); HIGH.value = Math.min(1, y / 20400); if (scene.fog) { scene.fog.near = 900 + .35 * y; scene.fog.far = 27000 + 2.2 * y; } };
  const follow = () => {
    air();
    sun.position.copy(sunHome).add(at); sun.target.position.copy(at);
    ground.position.set(at.x, saved ? .02 : 0, at.z); // yalnızca gölgeyi tutan saydam yüzey
  };
  return {
    /** Uçağın dünyadaki yeri */
    at, scene,
    get active() { return !!saved; },
    get heading() { return yaw; },
    enter() {
      W ??= buildWorld();
      if (!env) { const p = new THREE.PMREMGenerator(renderer), box = new THREE.Scene(); box.add(W.envSky); env = p.fromScene(box, 0, 1, 8000).texture; p.dispose(); }
      if (saved) return;
      saved = { bg: scene.background.clone(), far: camera.far, near: camera.near, sfar: sun.shadow.camera.far, sh: ground.material.opacity, env: scene.environment, ei: scene.environmentIntensity, sun: sunHome.clone(), si: sun.intensity, sc: sun.color.clone() };
      studio.visible = false; scene.environment = env; scene.environmentIntensity = 1.15; sunHome.copy(SUN).multiplyScalar(34); sun.intensity = 4.4; sun.color.setRGB(1, .9, .76);
      scene.add(W.world, W.sky);
      scene.fog = new THREE.Fog(HAZE, 900, 27000); scene.background.copy(HAZE);
      camera.far = 100000; camera.near = .5; camera.updateProjectionMatrix();
      sun.shadow.camera.far = 260; sun.shadow.camera.updateProjectionMatrix(); ground.material.opacity = .62;
    },
    exit() {
      if (!saved) return;
      scene.remove(W.world, W.sky); scene.fog = null; scene.background.copy(saved.bg);
      camera.far = saved.far; camera.near = saved.near; camera.updateProjectionMatrix();
      sun.shadow.camera.far = saved.sfar; sun.shadow.camera.updateProjectionMatrix(); ground.material.opacity = saved.sh;
      studio.visible = true; scene.environment = saved.env; scene.environmentIntensity = saved.ei; sunHome.copy(saved.sun); sun.intensity = saved.si; sun.color.copy(saved.sc);
      saved = null; yaw = 0; at.set(0, 0, 0); model.position.set(0, 0, 0); model.rotation.set(0, 0, 0); follow();
    },
    /** Uçağı dünyada (x, y, z) noktasına götürür. Kamera uçakla birlikte ilerler ve döner. pivot: yunuslamanın merkezi (z) */
    move({ x = 0, y = 0, z = 0, heading = 0, pitch = 0, roll = 0, pivot = 0, jx = 0, jy = 0 }) {
      next.set(x, y, z);
      for (const v of [camera.position, controls.target]) v.sub(at).applyAxisAngle(Y, heading - yaw).add(next);
      at.copy(next); yaw = heading;
      model.rotation.set(-pitch, heading, roll);
      const p = new THREE.Vector3(0, 0, pivot);
      model.position.copy(at).add(p.clone().applyAxisAngle(Y, heading)).sub(p.applyEuler(model.rotation));
      model.position.x += jx; model.position.y += jy;
      follow(); W.sky.position.copy(camera.position);
    },
    /** Serbest uçuş: duruş kuaterniyonla verilir, kameraya dokunulmaz. Yerde ana tekerin, havada gövdenin çevresinde döner */
    pose(p, quat, heading, pivot) {
      at.copy(p); yaw = heading; model.quaternion.copy(quat);
      const k = Math.min(1, p.y / 25), cy = 2.4 * k, c = new THREE.Vector3(0, cy, pivot * (1 - k));
      model.position.set(0, cy, pivot * (1 - k)).applyAxisAngle(Y, heading).add(at).sub(c.applyQuaternion(quat));
      follow();
    },
    sky() { W.sky.position.copy(camera.position); },
    /** Kamerayı uçağa göre yerleştir */
    look(ax, ay, az) {
      controls.target.set(at.x, at.y + 2.6, at.z - .5);
      camera.position.set(at.x + ax, Math.max(1.2, at.y + ay), at.z + az); W.sky.position.copy(camera.position);
    },
  };
}
