import { AnimationMixer, LoopOnce } from 'three';
import { finish } from './materials.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const GEAR = ['Inis_Takimi_Ana_Sol', 'Inis_Takimi_Ana_Sag', 'Inis_Takimi_Burun'];
const STORES = ['Muhimmat_Dis', 'Muhimmat_Orta', 'Muhimmat_Ic'];

/**
 * KAAN modelini yükler. Burun +Z yönünde, tekerlekler y=0'da.
 * Animasyonların ilerlemesi için her karede update(saniye) çağır.
 */
export async function loadKaan(url = 'kaan.glb') {
  const { scene: model, animations } = await new GLTFLoader().loadAsync(url);
  // Dosya gerçek metre ölçüsündedir; sahne, 1 birim = METRE olacak biçimde kurulu
  const body = model.children[0], unit = body.scale.y;
  body.scale.divideScalar(unit); body.position.divideScalar(unit);
  for (const k of ['koltuk', 'lule', 'kuyruk']) if (model.userData[k]) model.userData[k] = model.userData[k].map((x) => x / unit);
  let engine; const done = new Set();
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = !o.material.transparent;
    o.receiveShadow = true;
    if (!done.has(o.material)) { done.add(o.material); finish(o.material); }
    if (o.material.name === 'Motor') engine = o.material;
  });
  const full = engine.emissiveIntensity;
  const show = (names, on) => names.forEach((n) => { model.getObjectByName(n).visible = on; });

  // Her klip, hedefe (0 = başlangıç, 1 = son) doğru ileri ya da geri oynar; yarıda yön değiştirebilir
  const mixer = new AnimationMixer(model);
  const mover = (name) => {
    const clip = animations.find((c) => c.name === name);
    const action = mixer.clipAction(clip).setLoop(LoopOnce);
    action.clampWhenFinished = true;
    action.play().paused = true;
    return { action, duration: clip.duration, target: 0 };
  };
  const canopy = mover('Kokpit_Ac');
  const gear = mover('Inis_Takimi_Topla');
  const go = (m, target, instant) => { m.target = target; if (instant) m.action.time = target * m.duration; };

  function update(dt) {
    for (const m of [canopy, gear]) {
      const end = m.target * m.duration, d = end - m.action.time;
      m.action.time += Math.sign(d) * Math.min(Math.abs(d), dt);
    }
    mixer.update(0);
    show(GEAR, gear.action.time < gear.duration - 1e-3); // tamamen toplandıysa çizme
  }
  update(0);

  return {
    model,
    update,
    /** true = kokpit açılır. instant: animasyonsuz */
    setCanopy: (open, instant = false) => go(canopy, open ? 1 : 0, instant),
    /** true = iniş takımı açılır, false = toplanır. instant: animasyonsuz */
    setGear: (down, instant = false) => go(gear, down ? 0 : 1, instant),
    setStores: (on) => show(STORES, on),
    /** 0 = kapalı, 1 = tam */
    setEngine: (v) => { engine.emissiveIntensity = full * v; engine.color.setScalar(.02); },
  };
}
