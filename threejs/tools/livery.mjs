// Videolardan çıkarılan iki boya: KAAN-1 / TUS-A001 (kaan1) ve ilk uçuş prototipi, 21.02.2024 (prototip). Renk, her doku pikselinin uçak üzerindeki 3B konumuna göre seçilir;
// panel çizgileri ve perçinler orijinal atlastan korunur.
import sharp from 'sharp';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x*x*(3 - 2*x); };
const hash = (a, b = 0) => { const s = Math.sin(a*127.1 + b*311.7) * 43758.5453; return s - Math.floor(s); };

/** Grubun üçgenlerini doku uzayında tara: cb(pikselIndeksi, x, y, z, yüzNormali) */
export function raster(g, W, H, cb) {
  for (let i = 0; i < g.idx.length; i += 3) {
    const id = [g.idx[i], g.idx[i+1], g.idx[i+2]];
    const [a, b, c] = id.map(k => [g.uv[k*2]*W - .5, g.uv[k*2+1]*H - .5]);
    const area = (b[0]-a[0])*(c[1]-a[1]) - (b[1]-a[1])*(c[0]-a[0]);
    if (!area) continue;
    const [A, B, C] = id.map(k => [g.pos[k*3], g.pos[k*3+1], g.pos[k*3+2]]);
    const u = B.map((x, k) => x - A[k]), v = C.map((x, k) => x - A[k]);
    const n = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]], l = Math.hypot(...n) || 1;
    n[0] /= l; n[1] /= l; n[2] /= l;
    const x0 = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]))), x1 = Math.min(W-1, Math.floor(Math.max(a[0], b[0], c[0])));
    const y0 = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]))), y1 = Math.min(H-1, Math.floor(Math.max(a[1], b[1], c[1])));
    const e = (p, q, x, y) => ((q[0]-p[0])*(y-p[1]) - (q[1]-p[1])*(x-p[0])) / area;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const wc = e(a, b, x, y), wa = e(b, c, x, y), wb = e(c, a, x, y);
      if (wa < 0 || wb < 0 || wc < 0) continue;
      cb(y*W + x, A[0]*wa + B[0]*wb + C[0]*wc, A[1]*wa + B[1]*wb + C[1]*wc, A[2]*wa + B[2]*wb + C[2]*wc, n);
    }
  }
}

const segDist = (p, a, b) => {
  const d = b.map((v, k) => v - a[k]), t = clamp(d.reduce((s, v, k) => s + v*(p[k] - a[k]), 0) / d.reduce((s, v) => s + v*v, 0));
  return Math.hypot(...a.map((v, k) => v + d[k]*t - p[k]));
};
// Kanopi camının gövdeye oturduğu çizgi (sol yarı) [|x|, y, z]
const SILL = [[0, 5.46, 4.79], [.35, 5.39, 4.84], [.59, 5.25, 4.93], [.72, 5.11, 5.02], [.82, 4.94, 5.12], [.88, 4.78, 5.24], [.91, 4.64, 5.41], [.92, 4.56, 5.6],
  [.91, 4.53, 5.78], [.9, 4.49, 5.97], [.87, 4.46, 6.24], [.84, 4.43, 6.46], [.81, 4.41, 6.7], [.78, 4.39, 6.9], [.75, 4.38, 7.07], [.73, 4.39, 7.18], [.68, 4.44, 7.25],
  [.55, 4.57, 7.32], [.41, 4.66, 7.39], [.2, 4.72, 7.43], [0, 4.73, 7.44]];
export const sillDist = (x, y, z) => { let m = 9; for (let i = 1; i < SILL.length; i++) m = Math.min(m, segDist([Math.abs(x), y, z], SILL[i-1], SILL[i])); return m; };

// ---- KAAN-1 (TUS-A001)
const K = {
  white: [199, 199, 191], tape: [172, 175, 172], skin: [173, 169, 159], navy: [41, 55, 66], cap: [33, 44, 62], gold: [180, 152, 82], shroud: [188, 174, 98],
  dark: [44, 47, 49], black: [16, 17, 18], line: [92, 96, 98], tan: [176, 154, 122], slash: [70, 82, 84],
};
// [z, y, uzunluk, yükseklik, eğim]: gövde yanındaki koyu anten pencereleri
const MARKS = [[3.95, 4.8, .2, .2, 0], [4.27, 4.42, .2, .18, 0], [4.85, 4.17, .4, .13, .5], [5.25, 3.96, .4, .13, .5]];
function kaan1({ x, y, z, n, part, img }) {
  const side = x >= 0 ? 1 : -1, ax = Math.abs(x), outer = n[0]*side > 0, up = n[1] > -.02, hinge = -7.83 - .651*(y - 4.5);
  if (part.startsWith('Kapak_')) return [K.white];
  if (part === 'Yatay_Kuyruk') return [z < -12.3 ? K.tape : K.white];
  if (part === 'Kanat_Hucum_Kenari') return [K.white];
  const rudder = part.startsWith('Dikey');
  if (rudder || (z < -5.8 && ((y > 4.16 && ax > 1.62) || (y > 3.7 && ax > 1.5 && Math.abs(n[1]) < .75)))) {
    const f = z - hinge; // menteşeden öne uzaklık
    if (y > 4.42 && f < .02 && f > -.11) return [K.black];
    if (y > 4.42 && f >= .02 && f < .15) return [K.gold];
    if (rudder || f < 0) return [y > 6.84 ? K.line : K.white];
    if (y > 6.36) return [K.cap];
    const lead = -6.38 - .826*(y - 4.5) - z; // hücum kenarından geriye uzaklık
    if (y > 6.25 && lead < .42) return [K.gold];
    if (y > 4.4 && y < 4.46) return [K.gold];
    if (y < 4.55 && lead < .16) return [K.dark];
    if (!outer) return [K.white];
    if (y > 5.52 && y < 6.14 && Math.abs(z - (-7.93 - .95*(y - 5.83))) < .045) return [K.slash];
    return [K.white, img.flag((hinge + .7 - z) / .48, (6.12 - y) / .32) ?? img.logo((side * (hinge + .47 - z) / .58) + .5, (5.77 - y) / .2) ?? img.tail(side * (hinge + .68 - z) / .84 + .5, (5.0 - y) / .2)];
  }
  // Burun konisi: dalgalı sınır
  if (z > 8.93 - .22*smooth(3.65, 4.25, y) + .05*Math.sin(y*13 + ax*5) + .03*Math.sin(y*31)) return [K.navy];
  if (z > 3.5 && y > 4.2 && sillDist(x, y, z) < .15) return [K.gold];
  // Motor çevresi, kuyruk ortası
  if (z < -8.4) {
    if (ax < .37) return [z < -10.62 ? K.cap : z < -8.6 && z > -9.65 ? K.shroud : K.white];
    const a = Math.atan2(y - 2.97, ax - .87) * 14 / Math.PI, tooth = Math.abs(a - Math.floor(a) - .5) * .22;
    if (ax < 1.68 && z < -8.72 - tooth) return [K.shroud];
    return [K.white];
  }
  if (up && ax < .44 && z < -7.3 && z > -7.85) {
    const h = Math.max(Math.abs(ax - .21)*.866 + Math.abs(z + 7.57)*.5, Math.abs(z + 7.57));
    return [h < .1 ? K.black : h < .145 ? K.gold : K.shroud];
  }
  if (up) {
    for (const [mz, my, l, h, k] of MARKS) { const dy = y - my; if (y > 3.85 && Math.abs(z - mz - k*dy) < l/2 && Math.abs(dy) < h/2) return [K.dark]; }
    if (ax < .12 && (Math.abs(z - 3.3) + ax < .16 || Math.abs(z - 2.1) + ax < .13)) return [K.dark];
    if (ax > 3.35 && z < 0) { // kanat üst yüzeyi: kompozit kaplama, hücum flabı önünde koyu şerit
      const front = -.95 - .79*(ax - 3.15);
      return [z > front - .5 && z < front - .36 ? K.line : z < front - .5 && ax < 7.9 ? K.skin : K.white];
    }
    if (z < 4.6 && z > -7) { // panel birleşim bantları
      const g = (v, p) => { const t = v / p; return Math.abs(t - Math.round(t)) * p; };
      if (g(z + .12*ax, .78) < .022 || (ax > .1 && g(ax + .03*z, .52) < .018)) return [K.tape];
    }
    return [K.white];
  }
  if (Math.abs(z - 3.85 - .4*(y - 2.95)) < .17 && Math.abs(y - 2.95) < .055 && ax > 1.4) return [K.dark];
  if (ax < .5 && y < 2.75 && z > 7.55 && z < 8.8) return [K.tan];
  return [K.white];
}

// ---- KAAN yazılı gri kaplama: koyu ön gövde, parçalı geçiş, açık gri arka gövde (havadan çekilmiş fotoğraftan)
const G = {
  light: [139, 152, 159], fin: [141, 154, 160], under: [106, 116, 122], darkTop: [64, 71, 77], darkLow: [50, 55, 59], radome: [198, 207, 209],
  line: [40, 44, 47], seal: [186, 178, 128], white: [226, 230, 230],
};
// Uzunlamasına şeritler: önde koyu zemine açık parçalar, ortadan sonra açık zemine koyu aralıklar. k: 0 = tam koyu, 1 = tam açık
function dashes(z, lat, pitch, k) {
  if (k <= 0) return false; if (k >= 1) return true;
  const q = lat / pitch, row = Math.floor(q + .2), f = q + .2 - row, gap = f < .4; // f<.4: şeritler arası koyu aralık
  const s = (z + .35*lat) / 1.05 + hash(row, 7)*9, c = Math.floor(s), t = s - c;
  if (!gap) return k > .5 || (hash(row, c) < k*2.1 && t > .07 && t < .5 + .5*hash(c, row));
  return k > .5 && !(hash(row, c + 40) < (1 - k)*2 && t > .1*(k - .5));
}
function kaanGri({ x, y, z, n, part, img }) {
  const side = x >= 0 ? 1 : -1, ax = Math.abs(x), outer = n[0]*side > 0, up = n[1] > -.02, hinge = -7.83 - .651*(y - 4.5);
  if (part.startsWith('Kapak_')) return [part.includes('Burun') ? G.darkLow : G.under];
  if (part === 'Yatay_Kuyruk' || part === 'Kanat_Hucum_Kenari') return [up ? G.light : G.under];
  const rudder = part.startsWith('Dikey');
  if (rudder || (z < -5.8 && ((y > 4.16 && ax > 1.62) || (y > 3.7 && ax > 1.5 && Math.abs(n[1]) < .75)))) {
    const f = z - hinge, lead = -6.38 - .826*(y - 4.5) - z;
    if (y > 4.42 && f < .03 && f > -.05) return [G.line];
    if (y > 4.42 && f <= -.05 && f > -.075) return [G.seal];
    if (rudder || f < 0 || !outer) return [G.fin];
    if (y > 6.6 && y < 6.68 && lead < .22) return [G.white];
    if (y > 5.72 && y < 6.12 && Math.abs(z - (hinge + .93)) < .035) return [G.white]; // formasyon ışığı
    return [G.fin, img.flag((hinge + .76 - z) / .54, (6.5 - y) / .36) ?? img.tusas(side * (hinge + .62 - z) / 1 + .5, (5.72 - y) / .36)];
  }
  if (z > 8.85 + .1*(hash(Math.floor((up ? ax + 9 : y) / .1), 3) - .5)) return [G.radome];
  const spread = (c, d, k, lat, pitch) => (dashes(z, lat, pitch, k) ? c : d);
  if (up) {
    const lat = ax - .8*(y - 3.2), front = 1.3 + .72*(lat + 1), k = (front - z) / 4.2;
    if (ax > 3.35 && z < 0) { const lead = -.95 - .79*(ax - 3.15); return [z > lead - .5 && z < lead - .42 ? G.line : G.light]; }
    const c = spread(G.light, y < 3.3 && ax > 1.4 && z > 4.4 ? G.darkLow : G.darkTop, k, lat, .19);
    if (ax > .15 && y > 3.9 && z > 2) { const s = (y - ax) * Math.SQRT1_2 - .1*(z - 3.6), w = img.kaan(side * (3.6 - z) / 2.5 + .5, (3.15 - s) / .78); if (w) return [c, w]; }
    if (Math.abs(z - 5.1) < .22 && Math.abs(y - 3.95 - .1*(z - 5.1)) < .035 && ax > .9) return [G.line];
    return [c];
  }
  if (ax > 2.35 && y > 3 && z < 3.4) return [G.under]; // kanat altı
  return [spread(G.under, G.darkLow, (3.75 + .25*(y - 2.5) - z) / 4.4, y + (n[1] < -.8 ? ax : 0), .19)];
}

async function image(svg, w, h) {
  const d = await sharp(Buffer.from(svg)).resize(w, h, { fit: 'fill' }).ensureAlpha().raw().toBuffer();
  /** u,v: 0..1 (v aşağı) -> [r,g,b,alfa] */
  return (u, v) => {
    if (u < 0 || v < 0 || u >= 1 || v >= 1) return null;
    const o = ((v*h | 0)*w + (u*w | 0)) * 4;
    return d[o+3] ? [d[o], d[o+1], d[o+2], d[o+3] / 255] : null;
  };
}

const C = {
  top: [122, 135, 146], spine: [94, 109, 122], bar: [158, 171, 180], radomeTop: [145, 158, 170],
  low: [84, 87, 90], radomeLow: [104, 108, 112], wingLow: [108, 116, 123], barLow: [140, 148, 153], tip: [214, 208, 176],
  fin: [136, 145, 149], cream: [200, 190, 172], green: [72, 108, 100], orange: [146, 94, 54], brown: [146, 108, 70],
  primer: [203, 197, 128], yellow: [203, 176, 62], white: [214, 214, 208], strip: [120, 238, 172], duct: [168, 171, 174],
};
const PARTS = /^(Govde|Yatay_Kuyruk|Kanat_|Dikey_Kuyruk|Kapak_|Motor_Kaplamasi)/;
// [z, |x| ya da y, uzunluk, genişlik]
const TOP_PATCH = [[-1.5, 2.1, .4, .2], [-2.6, 1.7, .5, .18], [-3.4, 2.35, .42, .24], [-.6, 2.6, .3, .18], [-4.3, 1.45, .32, .18], [-2.2, 2.7, .3, .18]];
const LOW_PATCH = [[1.75, 2.85, .2, .34], [1.2, 2.72, .18, .2], [-.6, 2.85, .24, .26]];
const inBox = (a, b, [ca, cb, w, h]) => Math.abs(a - ca) < w/2 && Math.abs(b - cb) < h/2;

// Uzunlamasına kayık şeritler (dijital kamuflaj)
function bar(z, lat, pitch, density) {
  const row = Math.floor(lat / pitch), f = lat / pitch - row;
  if (f < .2 || f > .8) return false;
  const cell = .95, s = z / cell + hash(row) * 7, k = Math.floor(s), t = s - k;
  return hash(row, k) < density && t > .08 && t < .45 + .5 * hash(k, row);
}

export async function paint({ groups, data, left, filled, W, H, decals, livery }) {
  // Yüksek geçiren ayrıntı: panel çizgisi kalır, leke ve eski renk gider
  const lum = new Float32Array(W*H), detail = new Float32Array(W*H).fill(1), R = 18;
  for (let i = 0; i < W*H; i++) lum[i] = filled[i] ? .3*data[i*3] + .59*data[i*3+1] + .11*data[i*3+2] : 0;
  let sum = lum, cnt = Float32Array.from(filled);
  for (const [n, m, sn, sm] of [[H, W, W, 1], [W, H, 1, W]]) {
    const s2 = new Float32Array(W*H), c2 = new Float32Array(W*H);
    for (let r = 0; r < n; r++) {
      let a = 0, b = 0;
      for (let k = -R; k < m; k++) {
        if (k + R < m) { a += sum[r*sn + (k+R)*sm]; b += cnt[r*sn + (k+R)*sm]; }
        if (k - R - 1 >= 0) { a -= sum[r*sn + (k-R-1)*sm]; b -= cnt[r*sn + (k-R-1)*sm]; }
        if (k >= 0) { s2[r*sn + k*sm] = a; c2[r*sn + k*sm] = b; }
      }
    }
    sum = s2; cnt = c2;
  }
  for (let i = 0; i < W*H; i++) if (filled[i] && cnt[i] > .5) detail[i] = clamp(lum[i] / Math.max(12, sum[i] / cnt[i]), .5, 1.22);
  // Eski yazı ve işaretlerin izi kalmasın
  const wipe = (cx, cy, w, h, deg) => {
    const tx = Math.cos(deg*Math.PI/180), ty = Math.sin(deg*Math.PI/180), r = Math.ceil(Math.hypot(w, h)/2);
    for (let y = Math.max(0, cy-r | 0); y < Math.min(H, cy+r); y++) for (let x = Math.max(0, cx-r | 0); x < Math.min(W, cx+r); x++) {
      const dx = x-cx, dy = y-cy; if (Math.abs(dx*tx + dy*ty) < w/2 && Math.abs(dy*tx - dx*ty) < h/2) detail[y*W+x] = 1;
    }
  };
  for (const [x, y, w, h, a] of decals) wipe(x, y, w + 14, h + 14, a);
  for (const r of [[479, 1427, 300, 300, 0], [230, 3260, 210, 420, 120], [3765, 640, 700, 380, 0], [3595, 767, 270, 150, -3], [3920, 850, 400, 260, 21], [1513, 3217, 50, 66, 0], [452, 2968, 110, 60, 27]]) wipe(...r);

  const kaan = await image(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 100"><g fill="#17191b" fill-rule="evenodd" transform="translate(24) skewX(-12)">
    <path d="M0 0H24V36L54 0H84L48 43L86 100H56L32 62L24 72V100H0Z"/>
    <path d="M88 100L122 0H152L186 100H160L154 81H120L114 100ZM127 60H147L137 28Z"/>
    <path d="M190 100L224 0H254L288 100H262L256 81H222L216 100ZM229 60H249L239 28Z"/>
    <path d="M296 100V0H322L350 56V0H374V100H348L320 44V100Z"/></g></svg>`, 1320, 400);
  const star = [...Array(10)].map((_, i) => { const a = Math.PI + i*Math.PI/5, r = i % 2 ? 4.775 : 12.5; return `${88.33 + r*Math.cos(a)},${50 + r*Math.sin(a)}`; }).join(' ');
  const flag = await image(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 150 100"><rect width="150" height="100" fill="#d8141c"/><circle cx="50" cy="50" r="25" fill="#fff"/><circle cx="56.25" cy="50" r="20" fill="#d8141c"/><polygon points="${star}" fill="#fff"/></svg>`, 600, 400);
  const ta = await image(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 100"><g fill="#33383b" font-family="Arial" font-weight="bold" font-style="italic" font-size="46"><text x="30" y="42" textLength="200">TURKISH</text><text x="4" y="90" textLength="288">AEROSPACE</text></g></svg>`, 900, 300);

  const logo = await image(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 102"><g fill="#23282b"><text x="6" y="60" font-family="Arial" font-weight="bold" font-style="italic" font-size="30" textLength="214">TURKISH</text><text x="30" y="90" font-family="Arial" font-weight="bold" font-style="italic" font-size="26" textLength="190">AEROSPACE</text><path d="M222 48L296 8L262 44L250 98L244 54Z"/></g></svg>`, 900, 306);
  const tail = await image(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 450 102"><text x="8" y="86" font-family="Arial" font-weight="bold" font-style="italic" font-size="98" fill="#202427" textLength="434" lengthAdjust="spacingAndGlyphs">TUS-A001</text></svg>`, 1350, 306);
  // Yatay kesikli KAAN yazısı: harfler bantlara bölünüp hafifçe kaydırılır
  const glyphs = 'M0 0H24V36L54 0H84L48 43L86 100H56L32 62L24 72V100H0Z M88 100L122 0H152L186 100H160L154 81H120L114 100ZM127 60H147L137 28Z M190 100L224 0H254L288 100H262L256 81H222L216 100ZM229 60H249L239 28Z M296 100V0H322L350 56V0H374V100H348L320 44V100Z';
  const bands = [[0, 30, 2], [30, 27, -3], [57, 14, 4], [71, 29, 0]];
  const kaanCut = await image(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 100"><defs>${bands.map(([y, h], i) => `<clipPath id="b${i}"><rect x="-60" y="${y}" width="520" height="${h}"/></clipPath>`).join('')}</defs><g transform="translate(24) skewX(-8)" fill="#030405" fill-rule="evenodd">${bands.map(([, , dx], i) => `<g transform="translate(${dx})"><g clip-path="url(#b${i})"><path d="${glyphs}"/></g></g>`).join('')}</g></svg>`, 1600, 460);
  const tusas = await image(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 108"><g fill="#1b2023" font-family="Arial" font-weight="bold" font-style="italic"><text x="4" y="66" font-size="23" textLength="200" lengthAdjust="spacingAndGlyphs">TÜRK HAVACILIK</text><text x="26" y="92" font-size="21" textLength="164" lengthAdjust="spacingAndGlyphs">UZAY SANAYİİ</text><path d="M214 42L298 6L262 44L246 104L240 54Z"/></g></svg>`, 1200, 432);
  const img = { flag, logo, tail, kaan: kaanCut, tusas }, colour = livery === 'kaan1' ? kaan1 : kaanGri, extra = [], stats = { tasinan: 0, kalan: 0 };
  const layers = [data, left, Buffer.alloc(W*H*3)].map(d => ({ data: d, used: new Uint8Array(W*H) }));
  if (livery === 'kaan1') for (const g of groups.values()) if (g.part === 'Egzoz_Nozulu') // lüleler videoda renksiz, koyu metal
    raster(g, W, H, (i) => { data[i*3] = data[i*3+1] = data[i*3+2] = lum[i]; });

  for (const g of groups.values()) {
    if (!/^MMU_Dis_Kaplama(_Mirrored)?$/.test(g.m) || !PARTS.test(g.part)) continue;
    const out = g.m.endsWith('_Mirrored') ? left : data, door = g.part.startsWith('Kapak_');
    if (livery !== 'prototip') {
      // Atlasta bazı yüzeyler aynı alanı paylaşıyor. Rengi çakışan üçgen ek atlasa taşınır.
      const base = g.m.endsWith('_Mirrored') ? 1 : 0, keep = [], ek = [];
      for (let t = 0; t < g.idx.length; t += 3) {
        const tri = { ...g, idx: g.idx.slice(t, t + 3) }, px = [];
        raster(tri, W, H, (i, x, y, z, n) => {
          const [c, over] = colour({ x, y, z, n, part: g.part, img }), d = 1 + (detail[i] - 1) * .55; // yeni kaplama daha pürüzsüz
          px.push([i, ...c.map((v, k) => clamp(Math.round((over ? v + (over[k] - v)*over[3] : v) * d), 0, 255))]);
        });
        const clash = (L) => { let n = 0; for (const [i, ...c] of px) if (L.used[i] && c.some((v, k) => Math.abs(v - L.data[i*3+k]) > 22)) n++; return n > Math.max(2, px.length * .02); };
        const moved = clash(layers[base]), L = moved ? layers[2] : layers[base];
        if (moved && clash(layers[2])) stats.kalan++;
        for (const [i, ...c] of px) { L.used[i] = 1; for (let k = 0; k < 3; k++) L.data[i*3+k] = c[k]; }
        (moved ? ek : keep).push(...tri.idx);
      }
      if (ek.length) { g.idx = keep; extra.push({ ...g, m: 'MMU_Ek', idx: ek }); stats.tasinan += ek.length / 3; }
      continue;
    }
    raster(g, W, H, (i, x, y, z, n) => {
      const side = x >= 0 ? 1 : -1, ax = Math.abs(x), up = n[1] > -.02 && !door, outer = n[0]*side > 0;
      const hinge = -7.83 - .651*(y - 4.5); // dümen menteşe hattı
      const isFin = g.part.startsWith('Dikey') || (z < -5.8 && ((y > 4.16 && ax > 1.62) || (y > 3.7 && ax > 1.5 && Math.abs(n[1]) < .75)));
      let c, over = null;
      if (g.part === 'Kanat_Firar_Kenari') c = C.cream;
      else if (g.part === 'Yatay_Kuyruk') c = z < -11.85 ? C.green : ax > 6.12 ? C.fin : ax < 3 ? C.top : C.cream;
      else if (isFin) {
        c = g.part.startsWith('Dikey') && !outer ? C.cream : C.fin;
        if (outer && y > 4.45) {
          if (Math.abs(z - hinge) < .025) c = C.primer;
          over = flag((hinge + .7 - z) / .55, (6.52 - y) / .31);
          const dz = z - (hinge + .78), dy = y - 5.72; // formasyon şeridi
          if (Math.abs(dy) < .22 && Math.abs(dz + .05*dy) < .035) c = C.strip;
          const zc = hinge + .56; over ??= ta(side * (zc - z) / .62 + .5, (5.32 - y) / .18);
        }
      } else if (up) {
        const jag = 8.75 + .22*(hash(Math.floor(ax/.11), 3) - .5) + .12*Math.sin(ax*19);
        c = z > 11.1 ? C.tip : z > jag ? C.radomeTop : C.top;
        const mid = (1 - smooth(.7, 2, ax)) * smooth(-5, -2.5, z) * (1 - smooth(2.2, 3.6, z)); // sırtta koyu bölge
        if (mid > 0) c = c.map((q, k) => q + (C.spine[k] - q)*mid);
        const dens = .85 * (1 - smooth(1.2, 2.7, ax)) * smooth(-4.4, -2, z) * (1 - smooth(1.6, 3.2, z));
        if (dens > .05 && ax > .16 && bar(z, ax + .06*z, .15, dens)) c = C.bar;
        if (TOP_PATCH.some(p => inBox(z, ax, p))) c = C.primer;
        if (z > 1.6 && z < 3.5 && ax < .4) c = C.white;               // sırttaki boyasız kapak
        if (z > 7.55 && z < 8.15 && ax < .3) c = C.white;              // ön cam önü
        if (Math.abs(z - 5) < .1 && ax > .94 && ax < 1.12) c = C.primer;
        const s = (y - ax) * Math.SQRT1_2;                              // sırtın yan yüzü boyunca yükseklik
        if (ax > .2 && y > 4.2) over = kaan(side * (3.3 - z) / 2.6 + .5, (3.14 - s) / .7);
      } else {
        const jag = 8.75 + .3*(hash(Math.floor(y/.12), 5) - .5);
        c = z > 11.1 ? C.tip : z > jag ? C.radomeLow : ax > 2.35 && y > 3 && !door ? C.wingLow : C.low;
        if (!door && ax < 1.02 && z > 2 && z < 5.55 && y < 3.72 && outer && Math.abs(n[0]) > .5) c = C.duct; // hava alığı iç duvarı
        if (z > 5.95 && z < 7.35 && y > 2.32 + .06*Math.sin(z*9) && y < 3.6 - .05*(z - 6)) {
          c = C.orange; if (Math.abs(z - 6.65) < .2 && Math.abs(y - 3.4) < .045) c = C.strip;
        }
        if (!door && z < 3 && ax > 1.2 && ax < 2.35) {
          const dens = .8 * smooth(-3, -1.6, z) * (1 - smooth(.2, 1.4, z)) * smooth(2.2, 2.4, y) * (1 - smooth(3, 3.2, y));
          if (dens > .05 && bar(z + 3.3, y, .12, dens)) c = C.barLow;
          if (LOW_PATCH.some(p => inBox(z, y, p))) c = C.yellow;
          if (inBox(z, y, [-3.4, 2.75, .75, .28])) c = C.brown;
        }
      }
      const d = detail[i];
      for (let k = 0; k < 3; k++) {
        let q = c[k];
        if (over) q += (over[k] - q) * over[3];
        out[i*3+k] = clamp(q * d, 0, 255);
      }
    });
  }
  for (const g of extra) groups.set(g.part + '|MMU_Ek' + groups.size, g);
  return { ek: layers[2], stats };
}
