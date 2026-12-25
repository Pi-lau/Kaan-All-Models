// Modeli KAAN-1'in (TUS-A001) gövde hatlarına uydurur.
// Hedef ölçüler, SSB videosunun yedi karesinden ortak çözümle (kamera + simetrik 3B nokta) çıkarıldı; ölçek: burun ucu - lüle ağzı uzunluğu sabit.
// Gövde, her noktası [model] -> [KAAN-1] çiftlerinden geçen tek bir ince plaka eğrisiyle (biharmonik) bükülür: ek yeri oluşmaz.

// x = 0 düzlemi: [y, z] -> [y, z]
const AXIS = [
  [3.45, 11.65, 2.60, 11.65], [3.77, 11, 2.77, 11], [4.05, 10, 2.98, 10], [4.21, 9, 3.17, 9], [4.45, 8, 3.5, 8.12], [4.73, 7.44, 3.66, 7.72], [5.01, 7, 3.95, 7.03],
  [5.44, 6, 4.42, 6.05], [5.49, 5.4, 4.49, 5.45], [5.46, 4.79, 4.40, 4.63], [5.33, 4, 4.31, 4], [5.15, 3, 4.165, 3], [4.94, 2, 4.03, 2], [4.72, 1, 3.92, 1],
  [4.52, 0, 3.8, 0], [4.38, -1, 3.66, -1], [4.27, -2, 3.56, -2], [4.17, -3, 3.5, -3], [4.06, -4, 3.42, -4], [3.96, -5, 3.33, -5], [3.85, -6, 3.24, -6], [3.73, -7, 3.15, -7], [3.52, -8.5, 3, -8.5],
  [3.26, -10, 2.8, -10.5], [2.9, -11, 2.47, -12.1],
  [3.17, 11, 2.26, 11], [2.81, 10, 2.08, 10], [2.55, 9, 1.87, 9], [2.39, 8, 1.69, 8], [2.24, 7, 1.57, 7], [2.13, 2, 1.6, 2], [2.2, -1, 1.7, -1], [2.24, -4, 1.78, -4], [2.32, -7, 1.88, -7], [2.47, -9, 2, -9], [2.63, -10, 2.12, -10.5],
];
// Sol yarı (x > 0); sağ yarı aynalanır: [x, y, z] -> [x, y, z]
const PAIRS = [
  // çene hattı, hava alığı ağzı
  [.35, 3.47, 11, .33, 2.62, 11], [.69, 3.5, 10, .68, 2.64, 10], [.87, 3.55, 9, .86, 2.68, 9], [.99, 3.61, 8, .97, 2.75, 8], [1.09, 3.68, 7, 1.04, 2.81, 7],
  [1.32, 3.67, 5.61, 1.23, 2.88, 5.52], [.74, 2.12, 5.04, .76, 1.65, 4.72], [2.36, 3.25, 4.33, 2.26, 2.59, 4.24], [1.79, 2.13, 4.165, 1.8, 1.63, 3.8],
  // kanopi eteği
  [.91, 4.64, 5.41, .91, 3.66, 5.35], [.88, 4.46, 6.2, .88, 3.48, 6.25], [.74, 4.38, 7.13, .76, 3.36, 7.13],
  // kök uzantısı ve kanat
  [3, 3.17, 3.75, 2.62, 2.63, 3.5], [3.13, 3.25, 2, 2.7, 2.65, 1.9], [3.25, 3.33, -.55, 2.81, 2.69, -.7], [6, 3.29, -2.52, 5.41, 2.65, -2.87], [8.6, 3.23, -4.41, 7.87, 2.6, -4.91], [8.85, 3.23, -4.7, 8.12, 2.6, -5.12],
  [3.2, 3.22, -8.17, 3.35, 2.65, -8.3], [6, 3.26, -7.45, 5.41, 2.65, -7.74], [8.3, 3.27, -6.87, 7.75, 2.65, -7.14], [8.65, 3.25, -6.2, 8.07, 2.65, -7.04], [6, 3.28, -5, 5.41, 2.66, -5.2], [3.9, 3.25, -8, 3.72, 2.68, -8.1], [3, 3.22, -10.24, 3.5, 2.66, -10.35], [2.5, 3.19, -10.6, 2.72, 2.64, -10.65],
  // gövde altı köşesi: arkaya doğru genişler
  [1.83, 2.2, 3, 1.86, 1.68, 2.8], [1.84, 2.2, 1, 2, 1.68, .9], [1.84, 2.2, -1, 2.2, 1.68, -.6], [1.65, 2.2, -7, 2.2, 1.74, -7],
  [1.2, 2, 2, 1.25, 1.53, 2], [1.2, 1.94, 0, 1.4, 1.52, 0],
  // iniş takımı yuvalarının ağzı
  [.26, 2.08, 5.06, .28, 1.53, 3.5], [.22, 2.22, 6.81, .26, 1.56, 6], [.02, 2.07, 5.06, .02, 1.53, 3.5], [.02, 2.21, 6.81, .02, 1.55, 6],
  [1.69, 1.92, -5.82, 2.25, 1.55, -4.85], [1.77, 1.88, -3.4, 2.32, 1.53, -2.35], [1.11, 1.92, -5.91, 1.62, 1.52, -4.9], [1.11, 1.93, -3.21, 1.62, 1.52, -2.3],
  // sırt: motor tümsekleri dışa açılır
  [.9, 4.15, -4, 1.12, 3.5, -4], [.9, 3.98, -7, 1.25, 3.42, -7], [.9, 1.98, -7.4, 1.26, 1.6, -7.4],
  // dikey kuyruk (sabit kısım + dümen)
  [3.5, 6.9, -8.35, 2.99, 6.07, -8.03], [3.5, 6.9, -10.42, 3.03, 6.05, -10.22], [1.72, 4.2, -6.12, 1.7, 3.35, -5.75], [1.78, 4.2, -9.35, 1.81, 3.5, -9.3],
  [3.7, 6.9, -9.3, 3.21, 6.06, -9.1], [1.95, 4.2, -7.8, 1.93, 3.42, -7.6],
];
export const ENGINE = [.38, -.38, 0], EX = .885, EY = 2.99;
for (const z of [-8.5, -9.25]) for (let i = 0; i < 8; i++) { // motor kaplaması halkası daire kalır
  const a = i * Math.PI / 4 + .39, x = EX + .78 * Math.cos(a), y = EY + .8 * Math.sin(a);
  PAIRS.push([x, y, z, x + ENGINE[0], y + ENGINE[1], z]);
}
// Yatay kuyruk (x, z): daha uzun veter, daha geride
const STAB = [[3.3, -8.41, 3.68, -8.5], [6.28, -10.38, 6, -10.5], [6.25, -12.03, 5.8, -13.28], [2.93, -12.35, 3.1, -13.85], [2.2, -12.4, 2.55, -13.6], [2.08, -10.61, 2.6, -10.75], [2.72, -10.61, 3.5, -10.6]];

function solve(A, B) { // A·X = B (B çok sütunlu)
  const n = A.length;
  for (let i = 0; i < n; i++) {
    let p = i; for (let j = i + 1; j < n; j++) if (Math.abs(A[j][i]) > Math.abs(A[p][i])) p = j;
    [A[i], A[p]] = [A[p], A[i]]; [B[i], B[p]] = [B[p], B[i]];
    if (Math.abs(A[i][i]) < 1e-12) throw new Error('Biçim noktaları çakışıyor');
    for (let j = i + 1; j < n; j++) { const f = A[j][i] / A[i][i]; if (!f) continue; for (let k = i; k < n; k++) A[j][k] -= f*A[i][k]; B[j] = B[j].map((v, c) => v - f*B[i][c]); }
  }
  for (let i = n - 1; i >= 0; i--) B[i] = B[i].map((v, c) => { for (let k = i + 1; k < n; k++) v -= A[i][k]*B[k][c]; return v / A[i][i]; });
  return B;
}
function spline(src, dst, kernel, soft = 0) {
  const n = src.length, d = src[0].length, A = [], B = [];
  const dist = (a, b) => Math.hypot(...a.map((v, k) => v - b[k]));
  for (let i = 0; i < n; i++) { A.push([...src.map((q, j) => kernel(dist(src[i], q)) - (i === j ? soft : 0)), 1, ...src[i]]); B.push(dst[i].map((v, k) => v - src[i][k])); }
  for (let r = 0; r <= d; r++) { A.push([...src.map(q => r ? q[r-1] : 1), ...Array(d + 1).fill(0)]); B.push(Array(d).fill(0)); }
  const W = solve(A, B);
  return (p) => p.map((v, c) => {
    let s = W[n][c]; for (let k = 0; k < d; k++) s += W[n+1+k][c]*p[k];
    for (let i = 0; i < n; i++) s += W[i][c]*kernel(dist(p, src[i]));
    return v + s;
  });
}
const src = AXIS.map(a => [0, a[0], a[1]]), dst = AXIS.map(a => [0, a[2], a[3]]);
for (const p of PAIRS) for (const s of [1, -1]) { src.push([s*p[0], p[1], p[2]]); dst.push([s*p[3], p[4], p[5]]); }
export const body = spline(src, dst, r => r, .02);
const flat = spline(STAB.map(p => p.slice(0, 2)), STAB.map(p => p.slice(2)), r => r ? r*r*Math.log(r) : 0);
const stab = (p) => { const s = Math.sign(p[0]), [x, z] = flat([Math.abs(p[0]), p[2]]); return [s*x, p[1] - .53, z]; };
const engine = (p) => [p[0] + Math.sign(p[0])*ENGINE[0], p[1] + ENGINE[1], p[2]];

// İniş takımı: burun takımı küçülüp geri gider; ana takım dışa ve öne, tekerleği büyür
export const NOSE = { k: .8, z0: 5.69, z1: 4.01 };
const nose = (p) => [p[0]*NOSE.k, p[1]*NOSE.k, (p[2] - NOSE.z0)*NOSE.k + NOSE.z1];
const mainStrut = (p) => [p[0] + Math.sign(p[0])*.7, .5 + (p[1] - .37)*.76, p[2] + 1.16];
const mainWheel = (p) => { const s = Math.sign(p[0]); return [s*(2.41 + (Math.abs(p[0]) - 1.745)*.85), .587 + (p[1] - .43)*1.365, -3.57 + (p[2] + 4.73)*1.365]; };

const store = {}; // mühimmat biçimini korur, kanatla birlikte taşınır
for (const [k, x, z] of [['Muhimmat_Dis', 7.3, -5.4], ['Muhimmat_Orta', 5.9, -5], ['Muhimmat_Ic', 4.27, -4.3]]) { const q = body([x, 3.2, z]); store[k] = [q[0] - x, q[1] - 3.2, q[2] - z]; }

/** Parça ve malzemeye göre dönüşüm */
export function warpFor(part, m) {
  if (part === 'Yatay_Kuyruk') return stab;
  if (part === 'Burun_Probu') { const q = body([0, 3.448, 11.653]); return (p) => (p[2] < 10 ? body(p) : [p[0] + q[0], p[1] + q[1] - 3.448, p[2] + q[2] - 11.653]); } // prob düz kalır
  if (part === 'Motor_Ic' || part === 'Egzoz_Nozulu') return engine;
  if (part === 'Inis_Takimi_Burun') return nose;
  if (part.startsWith('Inis_Takimi_Ana')) return m === 'Dikme' ? mainStrut : mainWheel;
  if (store[part]) { const [dx, dy, dz] = store[part]; return (p) => [p[0] + Math.sign(p[0])*dx, p[1] + dy, p[2] + dz]; }
  return body;
}
/** pos ve nor dizilerini yerinde dönüştürür; en küçük hacim oranını döndürür (<= 0: yüzey katlanmış) */
export function apply(pos, nor, f) {
  let min = 9; const h = 1e-3, memo = new Map(); // köşeler yüzeyler arasında tekrarlanır
  const at = (p) => {
    const key = p.join(); let r = memo.get(key);
    if (!r) {
      const q = f(p), J = [0, 1, 2].map(k => { const a = p.slice(); a[k] += h; return f(a).map((v, c) => (v - q[c]) / h); }); // J[k] = d/dk
      const x = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]], C = [x(J[1], J[2]), x(J[2], J[0]), x(J[0], J[1])];
      min = Math.min(min, J[0][0]*C[0][0] + J[0][1]*C[0][1] + J[0][2]*C[0][2]);
      memo.set(key, r = [q, C]);
    }
    return r;
  };
  for (let i = 0; i < pos.length; i += 3) {
    const [q, C] = at(pos.slice(i, i + 3));
    const n = [0, 1, 2].map(c => C[0][c]*nor[i] + C[1][c]*nor[i+1] + C[2][c]*nor[i+2]), l = Math.hypot(...n) || 1;
    for (let c = 0; c < 3; c++) { pos[i+c] = q[c]; nor[i+c] = n[c] / l; }
  }
  return min;
}
