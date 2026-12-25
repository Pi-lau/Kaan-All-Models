// OBJ + doku atlası -> public/kaan.glb
//   npm run convert             KAAN yazılı gri kaplama, KAAN-1 gövdesi
//   npm run convert -- kaan1    KAAN-1 (TUS-A001)
//   npm run convert -- prototip ilk uçuş prototipi, 21.02.2024
//   npm run convert -- klasik   modelin orijinal boyası
import fs from 'node:fs';
import sharp from 'sharp';
import { CylinderGeometry, Quaternion, ShapeUtils, Vector2, Vector3 } from 'three';
import { paint, raster, sillDist } from './livery.mjs';
import { apply, body, warpFor } from './shape.mjs';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRMaterialsEmissiveStrength, EXTTextureWebP } from '@gltf-transform/extensions';

const LIVERY = ['klasik', 'prototip', 'kaan1'].find(k => process.argv.includes(k)) ?? 'kaan', PROTO = LIVERY !== 'klasik', GRI = LIVERY === 'kaan', K1 = GRI || LIVERY === 'kaan1'; // K1: KAAN-1 gövde biçimi
const SRC = new URL('../../', import.meta.url);
const OBJ = new URL('TUSAS_MMU_KAAN_V5_Nete.obj', SRC);
const TEX = new URL('MMU_DisKaplama_X31.png', SRC);

// OBJ nesnesi -> anlamlı parça adı
const partOf = (o) => {
  const n = +(o.split('.')[1] ?? 0);
  if (o === 'Circle') return 'Motor_Ic';
  if (o.startsWith('Circle.')) return n <= 24 ? 'Egzoz_Nozulu' : n === 25 ? 'Inis_Takimi_Ana' : 'Inis_Takimi_Burun';
  return { 'Plane.001': 'Govde', 'Plane.002': 'Yatay_Kuyruk', 'Plane.004': 'Kanat_Firar_Kenari',
    'Plane.005': 'Kanat_Hucum_Kenari', 'Plane.006': 'Dikey_Kuyruk_Dumen', 'Plane.010': 'Motor_Kaplamasi',
    'Cylinder.001': 'Inis_Takimi_Ana', 'Cylinder.002': 'Inis_Takimi_Burun',
    'Cylinder.003': 'Muhimmat_Dis', 'Cylinder.004': 'Muhimmat_Orta',
    'Cube.002': 'Muhimmat_Ic', 'Cube.003': 'Muhimmat_Ic' }[o] ?? o;
};

// Tek nesnenin içinden hareketli parçaları ayır: kanopi, kapaklar, sol/sağ takım
const CANOPY = new Set(['MMU_Cam_Kaplama', 'MMU_Dis_Kaplama_Metal']);
const splitPart = (part, m, P) => {
  const lo = [0, 1, 2].map(k => Math.min(...P.map(p => p[k]))), hi = [0, 1, 2].map(k => Math.max(...P.map(p => p[k])));
  const side = lo[0] + hi[0] > 0 ? 'Sol' : 'Sag';
  if (part === 'Inis_Takimi_Ana') return part + '_' + side;
  if (part !== 'Govde') return part;
  if (CANOPY.has(m) || (m === 'Metal' && lo[1] > 4.3)) return 'Kanopi';
  if (m === 'Siyah') return part;
  if (Math.max(-lo[0], hi[0]) < .45 && lo[2] > 5 && hi[2] < 6.85 && lo[1] < 2.23 && (lo[1] < 2.06 || hi[2] - lo[2] < .1 || hi[0] - lo[0] < .06)) return 'Kapak_Burun_' + side;
  if (Math.min(Math.abs(lo[0]), Math.abs(hi[0])) > 1.6 && Math.max(-lo[0], hi[0]) < 1.8 && lo[1] < 1.35 && lo[2] > -6 && hi[2] < -3.3) return 'Kapak_Ana_' + side;
  return part;
};

// ---- OBJ oku. Burun -X'ten glTF ön yönü olan +Z'ye döner: (x,y,z) -> (z,y,-x)
const v = [], vt = [], vn = [], groups = new Map();
let obj, mat, degenerate = 0, flipped = 0;
const sub = (a, b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const dot = (a, b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];

function triangulate(f) {
  if (f.length === 3) return [[0, 1, 2]];
  const n = [0, 0, 0];
  f.forEach((c, i) => {
    const a = v[c[0]], b = v[f[(i+1) % f.length][0]];
    n[0] += (a[1]-b[1])*(a[2]+b[2]); n[1] += (a[2]-b[2])*(a[0]+b[0]); n[2] += (a[0]-b[0])*(a[1]+b[1]);
  });
  const ax = n.map(Math.abs), k = ax.indexOf(Math.max(...ax)), p = (k+1)%3, q = (k+2)%3;
  const tris = ShapeUtils.triangulateShape(f.map(c => new Vector2(v[c[0]][p], v[c[0]][q])), []);
  return tris.map(([a, b, c]) => {
    const A = v[f[a][0]];
    return dot(cross(sub(v[f[b][0]], A), sub(v[f[c][0]], A)), n) < 0 ? [a, c, b] : [a, b, c];
  });
}

for (const line of fs.readFileSync(OBJ, 'utf8').split('\n')) {
  const p = line.trim().split(/\s+/);
  if (p[0] === 'v') v.push([+p[3], +p[2], -p[1]]);
  else if (p[0] === 'vn') vn.push([+p[3], +p[2], -p[1]]);
  else if (p[0] === 'vt') vt.push([+p[1], 1 - p[2]]);
  else if (p[0] === 'o') obj = p[1];
  else if (p[0] === 'usemtl') mat = p[1];
  else if (p[0] === 'f') {
    const f = p.slice(1).map(c => c.split('/').map(x => x - 1));
    const part = splitPart(partOf(obj), mat, f.map(c => v[c[0]]));
    // Seyir füzesi roketlerle aynı malzemeyi kullanıyor ama gri; ayrı malzeme ver
    let m = part === 'Muhimmat_Ic' && mat === 'ROKET_GOVDE' ? 'FUZE_GOVDE' : mat;
    if (PROTO && part === 'Kanopi' && m === 'MMU_Dis_Kaplama_Metal') m = K1 ? 'Siyah_Cerceve' : 'Kanopi_Cerceve';
    if (PROTO && part === 'Kanopi' && m === 'MMU_Cam_Kaplama') m = 'Kanopi_Cam';
    if (PROTO && part === 'Kanat_Firar_Kenari') m = K1 ? 'Beyaz' : 'Krem'; // dokusunu hücum kenarıyla paylaşıyor
    if (PROTO && obj === 'Circle.025') m = K1 ? 'Dikme' : 'Astar';
    const key = part + '|' + m;
    if (!groups.has(key)) groups.set(key, { part, m, map: new Map(), pos: [], nor: [], uv: [], idx: [] });
    const g = groups.get(key);
    for (let t of triangulate(f)) {
      const [A, B, C] = t.map(i => v[f[i][0]]);
      const fn = cross(sub(B, A), sub(C, A));
      if (dot(fn, fn) < 1e-16) { degenerate++; continue; }
      const s = t.reduce((a, i) => a + dot(fn, vn[f[i][2]]), 0);
      if (s < 0) { flipped++; t = [t[0], t[2], t[1]]; }
      for (const i of t) {
        const k = f[i].join('/');
        let id = g.map.get(k);
        if (id === undefined) {
          g.map.set(k, id = g.pos.length / 3);
          const nn = vn[f[i][2]], l = Math.hypot(...nn) || 1;
          g.pos.push(...v[f[i][0]]); g.nor.push(...nn.map(x => x / l)); g.uv.push(...vt[f[i][1]]);
        }
        g.idx.push(id);
      }
    }
  }
}
// Bazı nesneler dosyada içe dönük kaydedilmiş: işaretli hacmi negatif olan parçaları dışa çevir
const volume = {};
for (const g of groups.values()) for (let i = 0; i < g.idx.length; i += 3) {
  const [A, B, C] = [0, 1, 2].map(k => { const j = g.idx[i+k] * 3; return [g.pos[j], g.pos[j+1] - 3, g.pos[j+2]]; });
  volume[g.part] = (volume[g.part] ?? 0) + dot(A, cross(B, C)) / 6;
}
for (const g of groups.values()) if (volume[g.part] < 0 && !/^(Kanopi|Kapak|Kanat_Hucum)/.test(g.part)) {
  for (let i = 0; i < g.idx.length; i += 3) [g.idx[i+1], g.idx[i+2]] = [g.idx[i+2], g.idx[i+1]];
  g.nor = g.nor.map(x => -x);
}
const group = (part, m) => {
  const key = part + '|' + m;
  if (!groups.has(key)) groups.set(key, { part, m, map: new Map(), pos: [], nor: [], uv: [], idx: [] });
  return groups.get(key);
};
const rod = (part, m, r0, r1, len, at, axis = 'z') => {
  const geo = new CylinderGeometry(r1, r0, len, 20);
  if (axis === 'z') geo.rotateX(Math.PI / 2); else if (axis === 'x') geo.rotateZ(Math.PI / 2);
  geo.translate(...at);
  const g = group(part, m), base = g.pos.length / 3;
  g.pos.push(...geo.attributes.position.array); g.nor.push(...geo.attributes.normal.array); g.uv.push(...geo.attributes.uv.array);
  g.idx.push(...[...geo.index.array].map(i => i + base));
};
// Düz yüz; out: dışarı bakan yaklaşık yön
const quad = (part, m, q, out) => {
  let n = cross(sub(q[1], q[0]), sub(q[2], q[0]));
  if (dot(n, out) < 0) { q = [...q].reverse(); n = n.map(x => -x); }
  const l = Math.hypot(...n), g = group(part, m), b = g.pos.length / 3;
  for (const p of q) { g.pos.push(...p); g.nor.push(...n.map(x => x / l)); g.uv.push(0, 0); }
  g.idx.push(b, b+1, b+2, b, b+2, b+3);
};
// Yüzlü sensör yuvası: taban ve tepe dörtgeni (ön-sol, ön-sağ, arka-sağ, arka-sol), her yüzde çerçeve + cam
const housing = (part, frame, base, top, glass) => {
  const mid = [...base, ...top].reduce((a, p) => a.map((x, k) => x + p[k] / 8), [0, 0, 0]);
  const faces = [top, ...[0, 1, 2, 3].map(i => [base[i], base[(i+1)%4], top[(i+1)%4], top[i]])];
  faces.forEach((q, i) => {
    const c = q.reduce((a, p) => a.map((x, k) => x + p[k] / 4), [0, 0, 0]), out = sub(c, mid);
    quad(part, frame, q, out);
    if (!glass[i]) return;
    let n = cross(sub(q[1], q[0]), sub(q[2], q[0])); const l = Math.hypot(...n) * (dot(n, out) < 0 ? -1 : 1);
    quad(part, glass[i], q.map(p => p.map((x, k) => c[k] + (x - c[k]) * .86 + n[k] / l * .004)), out);
  });
};
if (PROTO) { // burun dikmesindeki iniş ışıkları
  for (const x of [-.15, .15]) {
    rod('Inis_Takimi_Burun', 'Metal', .06, .085, .1, [x, 1.72, 5.93]);
    rod('Inis_Takimi_Burun', 'Isik', .078, .078, .012, [x, 1.72, 5.985]);
  }
  rod('Inis_Takimi_Burun', 'Metal', .02, .02, .3, [0, 1.72, 5.9], 'x');
}
if (LIVERY === 'prototip') {
  rod('Burun_Probu', 'Prob', .055, .028, .2, [0, 3.45, 11.68]);
  rod('Burun_Probu', 'Prob', .024, .018, 1.25, [0, 3.47, 12.3]);
  rod('Burun_Probu', 'Prob', .013, .01, .95, [0, 3.385, 12.1]);
  rod('Burun_Probu', 'Prob', .007, .007, .34, [0, 3.45, 12.25], 'y');
  rod('Burun_Probu', 'Prob', .007, .007, .26, [0, 3.47, 12.05], 'x');
}
if (K1) {
  // Burun ucunun tam ortasından çıkan prob, hücum açısı kanatçıkları
  rod('Burun_Probu', 'Prob', .05, .028, .34, [0, 3.448, 11.68]);
  rod('Burun_Probu', 'Prob', .028, .014, 1.4, [0, 3.448, 12.35]);
  rod('Burun_Probu', 'Prob', .006, .006, .44, [0, 3.448, 12.4], 'y');
  rod('Burun_Probu', 'Prob', .006, .006, .3, [0, 3.448, 12.12], 'x');
  for (const y of [3.228, 3.668]) rod('Burun_Probu', 'Prob', .014, .014, .07, [0, y, 12.4]);
  for (const x of [-.15, .15]) rod('Burun_Probu', 'Prob', .014, .014, .07, [x, 3.448, 12.12]);
  for (const sx of [-1, 1]) for (const [x, y] of [[.85, 3.32], [.76, 3.05]]) rod('Burun_Probu', 'Prob', .014, .014, .2, [sx * x, y, 8.62], 'x');
  // Ön cam önünde IRST, burun altında elektro-optik hedefleme penceresi
  if (!GRI) housing('IRST', 'Beyaz', [[.29, 4.2, 8.32], [-.29, 4.2, 8.32], [-.27, 4.4, 7.68], [.27, 4.4, 7.68]],
    [[.13, 4.7, 8.02], [-.13, 4.7, 8.02], [-.15, 4.73, 7.7], [.15, 4.73, 7.7]], [null, 'Irst_Cam', 'Koyu_Cam', null, 'Koyu_Cam']);
  if (!GRI) housing('EOTS', 'Eots_Cerceve', [[.2, 2.5, 8.62], [-.2, 2.5, 8.62], [-.27, 2.45, 7.75], [.27, 2.45, 7.75]],
    [[.1, 2.24, 8.36], [-.1, 2.24, 8.36], [-.14, 2.19, 7.98], [.14, 2.19, 7.98]], Array(5).fill('Eots_Cam'));
  quad('HUD', 'Hud_Cam', [[-.13, 4.6, 6.86], [.13, 4.6, 6.86], [.11, 4.9, 6.74], [-.11, 4.9, 6.74]], [0, .3, 1]);
  // Hava alığı: altın rengi astarlı dış ve iç dudak, içeride koyu perde (ölçüler modelin kesitinden)
  for (const sx of [-1, 1]) {
    const at = (p, x, z) => [sx * (p[0] + x), p[1], p[2] + z];
    const strip = (A, B, sec) => { for (let i = 1; i < sec.length; i++) { const [p, q] = [sec[i-1], sec[i]]; quad('Hava_Aligi', 'Kanopi_Cerceve', [at(A, ...p), at(A, ...q), at(B, ...q), at(B, ...p)], [sx * (q[1] - p[1] || 0) * -1 , 0, Math.abs(q[1] - p[1]) < .01 ? 1 : 0]); } };
    strip([2.36, 3.25, 4.33], [1.79, 2.13, 4.165], [[-.1, -.13], [-.1, .015], [.012, .015], [.07, -.13]].reverse());
    strip([1.32, 3.67, 5.61], [.74, 2.12, 5.04], [[-.16, .015], [.012, .015], [.022, -.11]].reverse());
    quad('Hava_Aligi', 'Siyah', [[1.24, 3.56, 4.98], [.78, 2.17, 4.45], [1.78, 2.17, 3.72], [2.2, 3.2, 3.88]].map(p => [sx * p[0], p[1], p[2]]), [0, 0, 1]);
  }
  // Kanopi camının alt kenarı altın rengi astar çerçeve: üçgenler eşit uzaklık çizgisinden kesilir
  const g = groups.get('Kanopi|Kanopi_Cam'), frame = group('Kanopi', 'Kanopi_Cerceve'), RIM = .075, idx = g.idx;
  g.idx = [];
  const d = []; for (let i = 0; i < g.pos.length; i += 3) d.push(sillDist(g.pos[i], g.pos[i+1], g.pos[i+2]) - RIM);
  const cut = (a, b) => {
    const t = d[a] / (d[a] - d[b]), id = g.pos.length / 3;
    for (const [k, w] of [['pos', 3], ['nor', 3], ['uv', 2]]) for (let c = 0; c < w; c++) g[k].push(g[k][a*w+c] + (g[k][b*w+c] - g[k][a*w+c]) * t);
    d.push(0); return id;
  };
  const moved = new Map(), move = (i) => {
    if (!moved.has(i)) { moved.set(i, frame.pos.length / 3); frame.pos.push(...g.pos.slice(i*3, i*3+3)); frame.nor.push(...g.nor.slice(i*3, i*3+3)); frame.uv.push(0, 0); }
    return moved.get(i);
  };
  for (let i = 0; i < idx.length; i += 3) {
    const near = [], far = [];
    for (let k = 0; k < 3; k++) {
      const a = idx[i+k], b = idx[i+(k+1)%3];
      (d[a] < 0 ? near : far).push(a);
      if ((d[a] < 0) !== (d[b] < 0)) { const c = cut(a, b); near.push(c); far.push(c); }
    }
    for (let k = 2; k < near.length; k++) frame.idx.push(move(near[0]), move(near[k-1]), move(near[k]));
    for (let k = 2; k < far.length; k++) g.idx.push(far[0], far[k-1], far[k]);
  }
}
// Merkeze al (tekerlekler zaten y=0'da)
const zs = v.map(p => p[2]); 
const cz = (zs.reduce((a, b) => Math.min(a, b)) + zs.reduce((a, b) => Math.max(a, b))) / 2;

// ---- Atlas: UV adalarının dışını kenar rengiyle doldur (mipmap'te siyah dikiş olmasın)
const { data, info: { width: W, height: H } } = await sharp(new URL(TEX).pathname.replace(/^\/(\w:)/, '$1').replaceAll('%20', ' '))
  .removeAlpha().raw().toBuffer({ resolveWithObject: true });
const filled = new Uint8Array(W * H);
for (const g of groups.values()) if (g.m.startsWith('MMU_')) raster(g, W, H, (i) => { filled[i] = 1; });
function dilate(d, mask = filled) {
  const f = mask.slice();
  let front = [];
  for (let i = 0; i < W*H; i++) if (f[i]) front.push(i);
  for (let step = 0; step < 16; step++) {
    const next = [];
    for (const i of front) {
      const x = i % W;
      for (const j of [x > 0 ? i-1 : -1, x < W-1 ? i+1 : -1, i-W, i+W])
        if (j >= 0 && j < W*H && !f[j]) { f[j] = 1; d[j*3] = d[i*3]; d[j*3+1] = d[i*3+1]; d[j*3+2] = d[i*3+2]; next.push(j); }
    }
    front = next;
  }
}
const encode = (d) => sharp(d, { raw: { width: W, height: H, channels: 3 } }).webp({ quality: 88 }).toBuffer();

// ---- Sol taraf atlası: yazılar yerinde aynalanır ki uçağın solunda düz okunsun.
// (Orijinal MMU_DisKaplama_X3_Mirrored_V1.png eksik; onun yerine geçer.)
// [merkezX, merkezY, uzunluk (aynalama ekseni boyunca), yükseklik, eksen açısı°]
const DECALS = [
  [322.8, 3301.7, 644, 208, 120], [206.3, 3234.5, 394, 84, 120],            // KAAN + siluet
  [1115, 1334, 104, 62, 14], [586, 2150, 110, 62, -54], [1334, 1900, 106, 58, -65], [1184, 2177, 106, 58, -65],
  [918, 2480, 106, 58, -65], [451, 2736, 104, 58, -61], [58, 3426, 100, 56, -59], [298, 3798.5, 104, 58, -61], // BURAYA BASMAYIN
  [61, 1129, 106, 30, -47], [856, 1817, 106, 30, -50], [1600, 1585, 106, 30, -55],
  [1528, 2168, 106, 30, -62], [934, 3295, 106, 30, -63], [616, 3937, 106, 30, -62],                            // BASMA
  [505.5, 3941, 84, 78, 2],                                                  // İT + FIRLATMA KOLTUĞU
  [92.6, 3705, 114, 48, 80], [2496, 2797, 124, 44, 83], [2241.5, 81.5, 152, 48, 0],                            // TEHLİKE
  [1591.4, 2892.7, 40, 42, 90], [1599, 3085, 42, 44, 84],                    // İT / ÇEK
  [1570.5, 2941, 26, 100, 86],                                               // KURTAR (ok yönü korunur)
  [1512.3, 3366.4, 238, 24, 90],                                             // TÜRK HAVA KUVVETLERİ
  [2500.8, 1476, 198, 78, 90], [2506, 2323, 198, 78, 90],                    // YAKIT
  [3628, 775, 180, 62, -4], [3951.5, 885.9, 274, 89, 21],                    // TURKISH AEROSPACE
];
if (!PROTO) dilate(data);
const left = Buffer.from(data);
let ek;
if (PROTO) {
  const res = await paint({ groups, data, left, filled, W, H, decals: DECALS, livery: LIVERY });
  dilate(data); dilate(left);
  if (K1) { ek = res.ek.data; dilate(ek, res.ek.used); console.log(res.stats); }
} else for (const [cx, cy, w, h, deg] of DECALS) {
  const tx = Math.cos(deg * Math.PI / 180), ty = Math.sin(deg * Math.PI / 180), R = Math.ceil(Math.hypot(w, h) / 2);
  for (let y = Math.max(0, Math.floor(cy - R)); y <= Math.min(H - 2, cy + R); y++)
    for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(W - 2, cx + R); x++) {
      const dx = x - cx, dy = y - cy, t = dx*tx + dy*ty, u = dy*tx - dx*ty;
      const edge = Math.min(w/2 - Math.abs(t), h/2 - Math.abs(u));
      if (edge <= 0) continue;
      const sx = x - 2*t*tx, sy = y - 2*t*ty;
      if (sx < 0 || sy < 0 || sx >= W-1 || sy >= H-1) continue;
      const ix = sx | 0, iy = sy | 0, fx = sx - ix, fy = sy - iy, k = Math.min(1, edge / 3), o = (y*W + x) * 3, i = (iy*W + ix) * 3;
      for (let c = 0; c < 3; c++) {
        const val = (data[i+c]*(1-fx) + data[i+3+c]*fx)*(1-fy) + (data[i+W*3+c]*(1-fx) + data[i+W*3+3+c]*fx)*fy;
        left[o+c] = left[o+c]*(1-k) + val*k;
      }
    }
}
const [webp, webpLeft, webpEk] = await Promise.all([encode(data), encode(left), ek && encode(ek)]);

// ---- KAAN-1 gövde hatları (boya, modelin özgün konumlarına göre yapıldığı için biçim en son değişir)
if (K1) {
  const done = new Set(), folds = {};
  for (const g of groups.values()) {
    if (done.has(g.pos) || g.part.startsWith('Kapak_')) continue;
    done.add(g.pos);
    folds[g.part] = Math.min(folds[g.part] ?? 9, +apply(g.pos, g.nor, warpFor(g.part, g.m)).toFixed(2));
  }
  console.log('en kucuk hacim orani', folds);
}
const shaped = (p) => (K1 ? body(p) : p);

// ---- glTF
const doc = new Document(), buf = doc.createBuffer();
doc.createExtension(EXTTextureWebP).setRequired(true);
const strength = doc.createExtension(KHRMaterialsEmissiveStrength);
const atlas = doc.createTexture('MMU_Atlas').setImage(new Uint8Array(webp)).setMimeType('image/webp');
const atlasLeft = doc.createTexture('MMU_Atlas_Sol').setImage(new Uint8Array(webpLeft)).setMimeType('image/webp');
const atlasEk = ek && doc.createTexture('MMU_Atlas_Ek').setImage(new Uint8Array(webpEk)).setMimeType('image/webp');
const M = {
  ...(ek && { MMU_Ek: { map: 1, r: GRI ? .75 : .6, m: GRI ? .05 : .15 } }),
  MMU_Dis_Kaplama:          { map: 1, r: GRI ? .75 : .6, m: GRI ? .05 : .15 },
  MMU_Dis_Kaplama_Mirrored: { map: 1, r: GRI ? .75 : .6, m: GRI ? .05 : .15 },
  MMU_Dis_Kaplama_Metal:    { map: 1, r: .5, m: .6 },
  MMU_Kokpit_Kaplama:       { map: 1, r: .7,  m: 0, em: 1, c: [.4, .4, .4] },
  MMU_Cam_Kaplama:          { map: 1, r: .06, m: 0, a: .62 },
  Kanopi_Cerceve: { c: GRI ? [.035, .042, .05] : K1 ? [.456, .314, .084] : [.68, .65, .28], r: .55, m: 0 },
  Kanopi_Cam: K1 ? { c: [.09, .13, .16], r: .04, m: 0, a: .42 } : { c: [.42, .48, .52], r: .05, m: 0, a: .24 },
  Siyah_Cerceve: { c: [.01, .01, .012], r: .5, m: 0 },
  Beyaz:      { c: GRI ? [.258, .314, .347] : [.571, .571, .521], r: .6, m: .1 },
  Dikme:      { c: [.1, .105, .11], r: .4, m: .7 },
  Irst_Cam:   { c: [.3, .16, .1], r: .12, m: .6 },
  Hud_Cam:    { c: [.05, .5, .2], r: .1, m: 0, a: .5, e: [.02, .5, .15], s: 1 },
  Koyu_Cam:   { c: [.015, .017, .02], r: .06, m: .2 },
  Eots_Cerceve: { c: [.02, .02, .03], r: .4, m: .3 },
  Eots_Cam:   { c: [.02, .36, .15], r: .06, m: .3, e: [.01, .12, .05], s: 1 },
  Astar:      { c: [.36, .3, .07], r: .55, m: .2 },
  Krem:       { c: [.578, .515, .413], r: .65, m: 0 },
  Prob:       K1 ? { c: [.07, .075, .08], r: .35, m: .6 } : { c: [.62, .62, .56], r: .35, m: .5 },
  Isik:       { c: [1, 1, 1], r: .3, m: 0, e: [.8, 1, .9], s: 6 },
  Metal:      { c: [.6, .6, .6], r: .35, m: .9 },
  Motor:      { c: [.8, .78, .44], r: .5, m: 0, e: [1, .2, .015], s: 2.2 },
  NonUv:      { c: [.13, .135, .15], r: .5, m: .35 },
  Siyah:      { c: [.005, .005, .005], r: .9, m: 0 },
  ROKET_GOVDE:{ c: [.012, .012, .013], r: .4, m: .2 },
  FUZE_GOVDE: { c: [.1, .105, .11], r: .5, m: .3 },
  ROKET_CAM:  { c: [.01, .01, .01], r: .05, m: 0 },
  ROKET_ALEV: { c: [.8, .49, 0], r: .5, m: 0, e: [1, .613, 0], s: 3 },
};
const mats = {};
for (const [name, d] of Object.entries(M)) {
  const x = mats[name] = doc.createMaterial(name).setRoughnessFactor(d.r).setMetallicFactor(d.m).setDoubleSided(true);
  x.setBaseColorFactor([...(d.c ?? [1, 1, 1]), d.a ?? 1]);
  if (d.map) x.setBaseColorTexture(name === 'MMU_Ek' ? atlasEk : name.endsWith('_Mirrored') ? atlasLeft : atlas);
  if (d.a) x.setAlphaMode('BLEND').setDoubleSided(name === 'Hud_Cam');
  if (d.em) x.setEmissiveTexture(atlas).setEmissiveFactor([.12, .12, .12]);
  if (d.e) x.setEmissiveFactor(d.e).setExtension('KHR_materials_emissive_strength', strength.createEmissiveStrength().setEmissiveStrength(d.s));
}
// TUSAŞ'ın açıkladığı ölçüler: kanat açıklığı 13,4 m, uzunluk 20,3 m. 1 birim = 1 metre olur; özgün gövdede yalnızca kanat açıklığı tutturulur
const span = [1e9, -1e9, 1e9, -1e9];
for (const g of groups.values()) if (!/^(Muhimmat|Burun_Probu)/.test(g.part)) for (let i = 0; i < g.pos.length; i += 3) {
  span[0] = Math.min(span[0], g.pos[i]); span[1] = Math.max(span[1], g.pos[i]); span[2] = Math.min(span[2], g.pos[i+2]); span[3] = Math.max(span[3], g.pos[i+2]);
}
const S = 13.4 / (span[1] - span[0]), SZ = K1 ? 20.3 / (span[3] - span[2]) : S;
console.log({ olcek: +S.toFixed(4), boyOrani: +(SZ / S).toFixed(4) });
const root = doc.createNode('KAAN').setTranslation([0, 0, -cz * SZ]).setScale([S, S, SZ]);

const scene = doc.createScene('KAAN').addChild(root);
// Efektlerin bağlandığı yerler (sahne koordinatı)
if (K1) { const at = (x, y, z) => { const q = body([x, y, z + cz]); return [q[0] * S, q[1] * S, (q[2] - cz) * SZ]; }; scene.setExtras({ koltuk: at(0, 4.13, 5.3), lule: [1.265 * S, 2.57 * S, -9.2 * SZ], kuyruk: at(0, 3.15, -10.9) }); }
const meshes = {}, nodes = {};

// ---- Menteşeler ve kapakların kapalı hâli (yuva ağzının köşeleri modelden okunur)
const near = (x, y, z) => v.reduce((b, p) => { const d = Math.hypot(p[0]-x, p[1]-y, p[2]-z); return d < b[0] ? [d, p] : b; }, [1e9])[1];
const PIVOT = K1 ? { Kanopi: body([0, 5.46, 4.79]), Inis_Takimi_Burun: [0, 1.95, 4.01], Inis_Takimi_Ana_Sol: [2.07, 2, -3.49], Inis_Takimi_Ana_Sag: [-2.07, 2, -3.49] }
  : { Kanopi: [0, 5.46, 4.79], Inis_Takimi_Burun: [0, 2.6, 5.7], Inis_Takimi_Ana_Sol: [1.37, 2.4, -4.65], Inis_Takimi_Ana_Sag: [-1.37, 2.4, -4.65] };
const doors = {};
for (const [name, sx, h0, h1, f0, f1] of [
  // menteşe arka/ön, yuva ağzının karşı kenarı arka/ön
  ['Kapak_Burun_Sol', 1, [.26, 2.08, 5.06], [.22, 2.22, 6.81], [0, 2.07, 5.06], [0, 2.21, 6.81]],
  ['Kapak_Burun_Sag', -1, [.26, 2.08, 5.06], [.22, 2.22, 6.81], [0, 2.07, 5.06], [0, 2.21, 6.81]],
  ['Kapak_Ana_Sol', 1, [1.69, 1.92, -5.82], [1.77, 1.88, -3.4], [1.11, 1.92, -5.91], [1.11, 1.93, -3.21]],
  ['Kapak_Ana_Sag', -1, [1.69, 1.92, -5.82], [1.77, 1.88, -3.4], [1.11, 1.92, -5.91], [1.11, 1.93, -3.21]],
]) {
  const [H0, H1, F0, F1] = [h0, h1, f0, f1].map(p => new Vector3(...near(p[0]*sx, p[1], p[2])));
  if (K1) { // kapak biçimini korur, menteşesiyle birlikte taşınır
    const [a, b] = [H0, H1].map(p => new Vector3(...shaped(p.toArray())).sub(p)), k = (z) => (z - H0.z) / (H1.z - H0.z), seen = new Set();
    for (const g of groups.values()) if (g.part === name && !seen.has(g.pos)) {
      seen.add(g.pos);
      for (let i = 0; i < g.pos.length; i += 3) { const t = k(g.pos[i+2]), d = a.clone().lerp(b, t); g.pos[i] += d.x; g.pos[i+1] += d.y; g.pos[i+2] += d.z; }
    }
    for (const p of [H0, H1, F0, F1]) p.set(...shaped(p.toArray()));
  }
  const pts = [...groups.values()].filter(g => g.part === name).flatMap(g => g.pos.reduce((a, _, i) => (i % 3 ? a : [...a, new Vector3(g.pos[i], g.pos[i+1], g.pos[i+2])]), []));
  if (!pts.length) throw new Error('Kapak bulunamadı: ' + name);
  const axis = H1.clone().sub(H0).normalize(), perp = (p) => p.clone().sub(H0).addScaledVector(axis, -p.clone().sub(H0).dot(axis));
  const free = (p) => perp(p).length() > .15;
  const open = pts.filter(free).reduce((a, p) => a.add(perp(p)), new Vector3()).normalize();
  const shut = perp(F0).add(perp(F1)).normalize();
  const angle = Math.atan2(open.clone().cross(shut).dot(axis), open.dot(shut));
  PIVOT[name] = H0.toArray();
  doors[name] = { axis, angle, target(p) { // açık konumdaki köşe -> kapalı konumdaki köşe farkı
    const P = new Vector3(...p), back = P.z < (H0.z + H1.z) / 2, T = (free(P) ? (back ? F0 : F1) : (back ? H0 : H1)).clone();
    // çift katlı kapakta iç yüz biraz yukarıda kalsın
    const outward = open.clone().cross(axis).normalize(); if (outward.x * sx < 0) outward.negate();
    const hinge = back ? H0 : H1;
    if (P.clone().sub(hinge).dot(outward) < -.004) T.y += .01;
    return T.sub(H0).applyQuaternion(new Quaternion().setFromAxisAngle(axis, -angle)).sub(P.sub(H0)).toArray();
  } };
}
let tris = 0;
for (const g of groups.values()) {
  if (!mats[g.m]) throw new Error('Tanımsız malzeme: ' + g.m);
  const pv = PIVOT[g.part] ?? [0, 0, 0];
  if (!meshes[g.part]) root.addChild(nodes[g.part] = doc.createNode(g.part).setTranslation(pv).setMesh(meshes[g.part] = doc.createMesh(g.part)));
  const acc = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buf);
  const prim = doc.createPrimitive().setMaterial(mats[g.m])
    .setAttribute('POSITION', acc('VEC3', new Float32Array(g.pos.map((x, i) => x - pv[i % 3]))))
    .setAttribute('NORMAL', acc('VEC3', new Float32Array(g.nor)))
    .setIndices(acc('SCALAR', g.pos.length / 3 > 65535 ? new Uint32Array(g.idx) : new Uint16Array(g.idx)));
  if (M[g.m].map) prim.setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(g.uv)));
  if (doors[g.part]) {
    const d = [];
    for (let i = 0; i < g.pos.length; i += 3) d.push(...doors[g.part].target(g.pos.slice(i, i + 3)));
    prim.addTarget(doc.createPrimitiveTarget('kapali').setAttribute('POSITION', acc('VEC3', new Float32Array(d))));
    meshes[g.part].setWeights([0]);
  }
  meshes[g.part].addPrimitive(prim);
  tris += g.idx.length / 3;
}

// ---- Animasyonlar. Klip başı = modelin orijinal hâli (kanopi kapalı, takım açık)
const clamp = (x) => Math.min(1, Math.max(0, x)), ease = (x) => { x = clamp(x); return x*x*(3 - 2*x); };
const X = new Vector3(1, 0, 0), rot = (axis, a) => new Quaternion().setFromAxisAngle(axis, a).toArray();
function track(anim, node, path, dur, fn) {
  const n = 60, t = [], out = [];
  for (let i = 0; i <= n; i++) { t.push(dur * i / n); out.push(...[fn(dur * i / n)].flat()); }
  const type = { rotation: 'VEC4', translation: 'VEC3', weights: 'SCALAR' }[path];
  const mk = (ty, a) => doc.createAccessor().setType(ty).setArray(new Float32Array(a)).setBuffer(buf);
  const smp = doc.createAnimationSampler().setInput(mk('SCALAR', t)).setOutput(mk(type, out)).setInterpolation('LINEAR');
  anim.addSampler(smp).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(smp));
}
track(doc.createAnimation('Kokpit_Ac'), nodes.Kanopi, 'rotation', 2.5, (t) => rot(X, -.66 * ease(t / 2.5)));

const gear = doc.createAnimation('Inis_Takimi_Topla'), D = 4.5;
const fold = (t) => ease((t - .4) / 2.7);
for (const [name, dx, dy, dz] of K1 ? [['Inis_Takimi_Burun', -.03, .1, -.1], ['Inis_Takimi_Ana_Sol', -.45, .25, -1.5], ['Inis_Takimi_Ana_Sag', .45, .25, -1.5]]
  : [['Inis_Takimi_Burun', -.035, .3, -1.5], ['Inis_Takimi_Ana_Sol', -.2, 0, -1.2], ['Inis_Takimi_Ana_Sag', .2, 0, -1.2]]) {
  const p = PIVOT[name];
  track(gear, nodes[name], 'rotation', D, (t) => rot(X, -Math.PI / 2 * fold(t)));
  track(gear, nodes[name], 'translation', D, (t) => { const s = fold(t) ** .8; return [p[0] + dx * clamp(s * 1.6), p[1] + dy * s, p[2] + dz * s]; });
}
for (const [name, d] of Object.entries(doors)) {
  // Tekerlek geçerken kapak biraz daha açılır, sonra kapanır
  const flare = name.includes('Ana') ? .4 : .25, shut = (t) => ease((t - 3.1) / 1.4);
  track(gear, nodes[name], 'rotation', D, (t) => rot(d.axis, d.angle * shut(t) - Math.sign(d.angle) * flare * ease(t / .6) * (1 - shut(t))));
  track(gear, nodes[name], 'weights', D, shut);
}

const glb = await new NodeIO().registerExtensions(ALL_EXTENSIONS).writeBinary(doc);
fs.writeFileSync(new URL('../public/kaan.glb', import.meta.url), glb);
console.log(Object.fromEntries(Object.entries(doors).map(([k, d]) => [k, +(d.angle * 180 / Math.PI).toFixed(1)])));
console.log({ ucgen: tris, parca: Object.keys(meshes), primitive: groups.size, degenerate, flipped, dokuMB: +((webp.length + webpLeft.length)/1e6).toFixed(2), glbMB: +(glb.length/1e6).toFixed(2) });
