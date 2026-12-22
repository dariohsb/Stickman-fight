// Generación procedural de texturas PBR (datos crudos): sin dependencias, se usa en el hilo principal o en trabajadores
// ---------- ruido repetible ----------
function hash(x, y, s) { let h = (x * 374761393 + y * 668265263 + s * 1442695041) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
const fade = t => t * t * (3 - 2 * t);
export function vnoise(x, y, p, s = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const m = (v) => ((v % p) + p) % p;
  const a = hash(m(xi), m(yi), s), b = hash(m(xi + 1), m(yi), s), c = hash(m(xi), m(yi + 1), s), d = hash(m(xi + 1), m(yi + 1), s);
  const u = fade(xf), v = fade(yf);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
// fbm sobre coordenadas 0..1 (repetible): p = frecuencia base (entera)
// ruido de valor con periodo distinto en cada eje (vetas alargadas que siguen siendo repetibles sin costura)
function vn2(x, y, px, py, s) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const mx = (v) => ((v % px) + px) % px, my = (v) => ((v % py) + py) % py;
  const a = hash(mx(xi), my(yi), s), b = hash(mx(xi + 1), my(yi), s), c = hash(mx(xi), my(yi + 1), s), d = hash(mx(xi + 1), my(yi + 1), s);
  const u = fade(xf), v = fade(yf);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(u, v, p, oct = 5, s = 0) {
  let f = 0, amp = 0.5, n = 0;
  for (let i = 0; i < oct; i++) { f += vnoise(u * p, v * p, p, s + i * 17) * amp; n += amp; amp *= 0.5; p *= 2; }
  return f / n;
}
export function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; }
const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
const mix = (a, b, t) => a + (b - a) * t;

// genera los tres mapas a partir de una función por píxel f(u,v) -> [r,g,b, altura, rugosidad]
function build(N, f, opts = {}) {
  if (_only && !_only.has(_cur)) return null; // en un trabajador solo se generan las que le tocan
  const col = new Uint8ClampedArray(N * N * 4), hgt = new Float32Array(N * N), rough = new Uint8ClampedArray(N * N * 4);
  const out = [0, 0, 0, 0, 0];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    f(x / N, y / N, out);
    const i = y * N + x, o = i * 4;
    col[o] = out[0] * 255; col[o + 1] = out[1] * 255; col[o + 2] = out[2] * 255; col[o + 3] = 255;
    hgt[i] = out[3];
    rough[o] = 255; rough[o + 1] = clamp01(out[4]) * 255; rough[o + 2] = (opts.metal || 0) * 255; rough[o + 3] = 255;
  }
  // normales por diferencias centrales (con vuelta en los bordes)
  const nrm = new Uint8ClampedArray(N * N * 4), st = (opts.normal ?? 3) * N / 512;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const l = hgt[y * N + ((x - 1 + N) % N)], r = hgt[y * N + ((x + 1) % N)], u = hgt[((y - 1 + N) % N) * N + x], d = hgt[((y + 1) % N) * N + x];
    let nx = (l - r) * st, ny = (u - d) * st, nz = 1; const k = 1 / Math.hypot(nx, ny, nz);
    const o = (y * N + x) * 4; nrm[o] = (nx * k * 0.5 + 0.5) * 255; nrm[o + 1] = (ny * k * 0.5 + 0.5) * 255; nrm[o + 2] = (nz * k * 0.5 + 0.5) * 255; nrm[o + 3] = rough[o + 1]; // rugosidad en el alfa del mapa de normales: una lectura de textura menos por píxel
  }
  // color medio en lineal (lo que daría el último nivel de mipmap): evita leerlo en el sombreador por píxel
  const avg = [0, 0, 0], LUT = new Float32Array(256);
  for (let i = 0; i < 256; i++) { const c = i / 255; LUT[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  for (let o = 0; o < col.length; o += 4) { avg[0] += LUT[col[o]]; avg[1] += LUT[col[o + 1]]; avg[2] += LUT[col[o + 2]]; }
  for (let k = 0; k < 3; k++) avg[k] *= 4 / col.length;
  return { N, col, nrm, rough, avg };
}

// ---------- patrones ----------
// sillería irregular: devuelve [id de bloque, distancia al borde]
function masonry(u, v, rows, seed, out) {
  const rr = rng(seed);
  // alturas de hilada deterministas (repetibles)
  const ry = v * rows, row = Math.floor(ry), fy = ry - row;
  const rowSeed = ((row % rows) + rows) % rows;
  const cols = 3 + Math.floor(hash(rowSeed, 7, seed) * 3);
  const off = hash(rowSeed, 3, seed);
  const ux = (u + off) * cols, col = Math.floor(ux), fx = ux - col;
  const cid = ((col % cols) + cols) % cols;
  // bordes irregulares con ruido
  const j = (vnoise(u * 40, v * 40, 40, seed) - 0.5) * 0.08;
  const ex = Math.min(fx, 1 - fx) / cols * rows, ey = Math.min(fy, 1 - fy);
  out[0] = hash(cid, rowSeed, seed + 1); out[1] = Math.min(ex, ey) + j;
  return out;
}
const tmp2 = [0, 0];

let _only = null, _cur = '';
// genera los datos crudos (sin THREE: sirve también en un Web Worker). only = nombres a generar (o todos)
export function genRaw(Q = 1024, only = null) {
  _only = only ? new Set(only) : null;
  const S = Q, M = Q >= 1024 ? 512 : 256;
  const T = {};
  // piedra caliza normanda
  _cur = 'stone'; T.stone = build(S, (u, v, o) => {
    masonry(u, v, 9, 11, tmp2); const id = tmp2[0], e = tmp2[1];
    const n = fbm(u, v, 8, 5, 3), n2 = fbm(u, v, 32, 3, 9);
    const mortar = e < 0.06;
    const tone = 0.62 + id * 0.18 + (n - 0.5) * 0.25;
    let r = tone * 0.98, g = tone * 0.9, b = tone * 0.76;
    if (id > 0.82) { r *= 0.85; g *= 0.85; b *= 0.88; }
    const dirt = fbm(u, v, 4, 4, 21); r *= 0.8 + dirt * 0.3; g *= 0.8 + dirt * 0.28; b *= 0.8 + dirt * 0.25;
    if (mortar) { const m = 0.55 + n2 * 0.15; r = m * 0.95; g = m * 0.92; b = m * 0.85; }
    const bulge = mortar ? 0.05 : 0.35 + Math.min(e, 0.25) * 1.6 + (n2 - 0.5) * 0.25;
    o[0] = r; o[1] = g; o[2] = b; o[3] = bulge; o[4] = mortar ? 0.95 : 0.78 + n2 * 0.2;
  }, { normal: 5 });
  // revoque desconchado con piedra debajo y manchas de humedad
  _cur = 'plaster'; T.plaster = build(S, (u, v, o) => {
    const n = fbm(u, v, 4, 6, 41), n2 = fbm(u, v, 16, 4, 43), stain = fbm(u, v, 5, 5, 47), fine = fbm(u, v, 64, 2, 53);
    // desconchones pocos y grandes, de borde irregular (no manchas repartidas por todo el muro)
    const chip = fbm(u, v, 3, 5, 49) * 0.75 + fbm(u, v, 9, 4, 50) * 0.25 + (fbm(u, v, 30, 3, 55) - 0.5) * 0.1;
    if (chip > 0.7) {
      masonry(u, v, 10, 13, tmp2); const id = tmp2[0], e = tmp2[1];
      const t = 0.5 + id * 0.15 + (n2 - 0.5) * 0.2;
      const mo = e < 0.07;
      o[0] = mo ? 0.5 : t * 0.95; o[1] = mo ? 0.48 : t * 0.86; o[2] = mo ? 0.43 : t * 0.72;
      o[3] = mo ? 0.0 : 0.15 + Math.min(e, 0.2); o[4] = 0.9;
    } else {
      const edge = clamp01((0.7 - chip) * 30);
      // revoque: tono que varía suavemente, grano fino de arena y chorreones verticales de suciedad
      let t = 0.8 + (n - 0.5) * 0.1 + (n2 - 0.5) * 0.05 + (fine - 0.5) * 0.06;
      let r = t * 1.0, g = t * 0.955, b = t * 0.86;
      const s = clamp01((stain - 0.48) * 2.2) * 0.2;
      const streak = Math.pow(vnoise(u * 48, 0.5, 48, 51), 3) * (0.4 + fbm(u, v, 3, 3, 57) * 0.8);
      const dk = s + streak * 0.11 + (1 - edge) * 0.08;
      r *= 1 - dk; g *= 1 - dk * 1.02; b *= 1 - dk * 0.95;
      o[0] = r; o[1] = g; o[2] = b; o[3] = 0.4 + edge * 0.15 + n2 * 0.04 + fine * 0.03; o[4] = 0.88 + n2 * 0.1;
    }
  }, { normal: 4 });
  // tejas de barro
  _cur = 'roof'; T.roof = build(M, (u, v, o) => {
    const rows = 10, cols = 8, ry = v * rows, row = Math.floor(ry), fy = ry - row;
    const ux = u * cols + (row % 2) * 0.5, c = Math.floor(ux), fx = ux - c;
    const id = hash(((c % cols) + cols) % cols, ((row % rows) + rows) % rows, 5);
    const curve = Math.sin(fx * Math.PI);
    const n = fbm(u, v, 16, 4, 61), moss = fbm(u, v, 5, 4, 63);
    let r = 0.55 + id * 0.15, g = 0.28 + id * 0.06, b = 0.18 + id * 0.04;
    r *= 0.85 + n * 0.3; g *= 0.85 + n * 0.3; b *= 0.85 + n * 0.3;
    const lip = fy > 0.85 ? 0.5 : 1; r *= lip; g *= lip; b *= lip;
    const m = clamp01((moss - 0.55) * 3) * (1 - fy); r = mix(r, 0.3, m * 0.6); g = mix(g, 0.32, m * 0.6); b = mix(b, 0.18, m * 0.6);
    o[0] = r; o[1] = g; o[2] = b; o[3] = curve * 0.6 + fy * 0.4 + n * 0.1; o[4] = 0.75 + n * 0.2;
  }, { normal: 6 });
  // tablones de madera vieja
  _cur = 'wood'; T.wood = build(M, (u, v, o) => {
    const planks = 6, px = u * planks, p = Math.floor(px), fx = px - p;
    const id = hash(p % planks, 1, 71);
    const grain = vnoise(u * 60 + id * 7, v * 4, 4, 73) * 0.6 + vnoise(u * 160, v * 12, 12, 74) * 0.4;
    const n = fbm(u, v, 8, 4, 75);
    let t = 0.32 + id * 0.12 + (grain - 0.5) * 0.12;
    const gap = fx < 0.03 || fx > 0.97;
    o[0] = gap ? 0.06 : t * 1.0; o[1] = gap ? 0.05 : t * 0.74; o[2] = gap ? 0.04 : t * 0.5;
    o[3] = gap ? 0 : 0.5 + grain * 0.2 + n * 0.1; o[4] = 0.7 + n * 0.2;
  }, { normal: 3 });
  // hierba de pasto normando
  _cur = 'grass'; T.grass = build(S, (u, v, o) => {
    // césped: briznas finas y alargadas en varias direcciones (no un moteado), restos secos y algo de trébol
    const n = fbm(u, v, 6, 5, 81), dry = fbm(u, v, 3, 4, 85), fine = fbm(u, v, 40, 3, 87);
    const b1 = vn2(u * 300, v * 90, 300, 90, 83), b2 = vn2(u * 110, v * 280, 110, 280, 84), b3 = vn2((u + v) * 170, (u - v) * 60, 170, 60, 86);
    const blade = Math.max(b1, b2 * 0.95, b3 * 0.9);
    const d = clamp01((dry - 0.45) * 2.6), clover = clamp01((fbm(u, v, 9, 3, 88) - 0.62) * 5) * (1 - d);
    let r = mix(0.2, 0.4, d), g = mix(0.34, 0.36, d), b = mix(0.1, 0.15, d);
    r = mix(r, 0.17, clover * 0.6); g = mix(g, 0.36, clover * 0.6); b = mix(b, 0.13, clover * 0.6);
    // las puntas de las briznas, más claras; el fondo entre ellas, algo más oscuro (pero no negro)
    const k = (0.8 + n * 0.3) * (0.84 + blade * 0.3) * (0.95 + (fine - 0.5) * 0.12);
    const tip = clamp01((blade - 0.72) * 4) * (0.5 + d * 0.5);
    r = r * k + tip * 0.05; g = g * k + tip * 0.05; b = b * k + tip * 0.02;
    o[0] = r; o[1] = g; o[2] = b; o[3] = blade * 0.55 + n * 0.3 + fine * 0.15; o[4] = 0.88 + d * 0.08;
  }, { normal: 1.4 });
  // barro y tierra removida
  _cur = 'dirt'; T.dirt = build(S, (u, v, o) => {
    const n = fbm(u, v, 5, 6, 91), n2 = fbm(u, v, 24, 3, 93), peb = vnoise(u * 90, v * 90, 90, 95);
    const wet = clamp01((fbm(u, v, 3, 3, 97) - 0.5) * 3);
    let t = 0.3 + (n - 0.5) * 0.18;
    let r = t * 1.05, g = t * 0.86, b = t * 0.64;
    const pb = peb > 0.78 ? (peb - 0.78) * 4 : 0;
    r = mix(r, 0.5, pb * 0.6); g = mix(g, 0.48, pb * 0.6); b = mix(b, 0.44, pb * 0.6);
    r *= 1 - wet * 0.35; g *= 1 - wet * 0.35; b *= 1 - wet * 0.33;
    o[0] = r; o[1] = g; o[2] = b; o[3] = n * 0.6 + n2 * 0.25 + pb * 0.3; o[4] = 0.95 - wet * 0.45;
  }, { normal: 4 });
  // nogal barnizado para las armas: veta longitudinal ondulada (u = a lo largo de la pieza)
  _cur = 'gunWood'; T.gunWood = build(M, (u, v, o) => {
    const w = fbm(u, v, 3, 4, 201), fig = fbm(u, v, 12, 3, 203);
    const ring = Math.sin((v * 48 + w * 9 + fig * 1.5) * Math.PI) * 0.5 + 0.5, fine = vnoise(u * 8, v * 256, 256, 205);
    const t = 0.8 + (w - 0.5) * 0.45 - Math.pow(ring, 3) * 0.45 - fine * 0.12;
    o[0] = 0.3 * t; o[1] = 0.16 * t; o[2] = 0.08 * t;
    o[3] = ring * 0.15 + fine * 0.05; o[4] = 0.55 + Math.pow(ring, 6) * 0.2 + fine * 0.1;
  }, { normal: 1.2 });
  // adoquines
  _cur = 'cobble'; T.cobble = build(S, (u, v, o) => {
    const N = 12; let best = 9, second = 9, bid = 0;
    const x = u * N, y = v * N, xi = Math.floor(x), yi = Math.floor(y);
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const cx = xi + i, cy = yi + j, wx = ((cx % N) + N) % N, wy = ((cy % N) + N) % N;
      const px = cx + 0.25 + hash(wx, wy, 101) * 0.5, py = cy + 0.25 + hash(wx, wy, 103) * 0.5;
      const d = Math.hypot((x - px) * 1.15, y - py);
      if (d < best) { second = best; best = d; bid = hash(wx, wy, 105); } else if (d < second) second = d;
    }
    const e = second - best, n = fbm(u, v, 16, 4, 107), dirt = fbm(u, v, 4, 4, 109), pit = fbm(u, v, 48, 3, 111);
    const joint = e < 0.08;
    // canto redondeado (perfil de cúpula), no un bisel recto: sin el anillo claro de losa facetada
    const er = clamp01((e - 0.08) / 0.3), dome = 1 - (1 - er) * (1 - er);
    // cada piedra con su tono (granito gris, arenisca más cálida, alguna más oscura) y desgaste más claro en lo alto
    const warm = hash(bid * 977, 3, 113), dark = bid > 0.85 ? 0.78 : 1;
    let t = (0.4 + bid * 0.12 + (n - 0.5) * 0.1 + (pit - 0.5) * 0.06) * dark * (0.93 + dome * 0.1);
    let r = t * mix(0.95, 1.05, warm), g = t * mix(0.93, 0.95, warm), b = t * mix(0.9, 0.8, warm);
    if (joint) {
      // juntas con tierra y, donde hay humedad, algo de musgo
      const moss = clamp01((fbm(u, v, 7, 3, 115) - 0.55) * 4);
      r = mix(0.2, 0.17, moss); g = mix(0.17, 0.22, moss); b = mix(0.13, 0.1, moss);
    }
    const dd = clamp01((dirt - 0.5) * 2); r = mix(r, 0.3, dd * 0.4); g = mix(g, 0.25, dd * 0.4); b = mix(b, 0.18, dd * 0.4);
    o[0] = r; o[1] = g; o[2] = b; o[3] = joint ? e * 1.5 : 0.12 + dome * 0.7 + (pit - 0.5) * 0.08; o[4] = joint ? 1 : 0.7 - dome * 0.12 + n * 0.18;
  }, { normal: 3.5 });
  // sacos terreros de arpillera
  _cur = 'sack'; T.sack = build(M, (u, v, o) => {
    const w = (Math.sin(u * Math.PI * 2 * 90) * Math.sin(v * Math.PI * 2 * 90)) * 0.5 + 0.5;
    const n = fbm(u, v, 6, 4, 111), d = fbm(u, v, 3, 3, 113);
    let t = 0.5 + (n - 0.5) * 0.2 + (w - 0.5) * 0.08;
    o[0] = t * 0.92 * (1 - d * 0.25); o[1] = t * 0.82 * (1 - d * 0.25); o[2] = t * 0.58 * (1 - d * 0.2); o[3] = w * 0.3 + n * 0.5; o[4] = 0.97;
  }, { normal: 3 });
  // metal pintado (verde oliva o gris) con arañazos y óxido
  const metal = (base, seed) => build(M, (u, v, o) => {
    const n = fbm(u, v, 6, 5, seed), rust = fbm(u, v, 4, 5, seed + 2), sc = vnoise(u * 300, v * 8, 8, seed + 4);
    const ru = clamp01((rust - 0.58) * 4), scratch = sc > 0.93 ? 1 : 0;
    let r = base[0] * (0.85 + n * 0.3), g = base[1] * (0.85 + n * 0.3), b = base[2] * (0.85 + n * 0.3);
    r = mix(r, 0.36, ru); g = mix(g, 0.18, ru); b = mix(b, 0.08, ru);
    if (scratch) { r = mix(r, 0.55, 0.6); g = mix(g, 0.55, 0.6); b = mix(b, 0.55, 0.6); }
    o[0] = r; o[1] = g; o[2] = b; o[3] = n * 0.2 + ru * 0.3; o[4] = scratch ? 0.4 : 0.55 + ru * 0.4 + n * 0.1;
  }, { normal: 1.5, metal: 0 });
  _cur = 'metalOlive'; T.metalOlive = metal([0.24, 0.26, 0.17], 121);
  _cur = 'metalGrey'; T.metalGrey = metal([0.27, 0.28, 0.28], 131);
  _cur = 'metalBurnt'; T.metalBurnt = metal([0.12, 0.1, 0.09], 141);
  // corteza
  _cur = 'bark'; T.bark = build(M, (u, v, o) => {
    const n = vnoise(u * 18, v * 3, 3, 151) * 0.6 + fbm(u, v, 12, 4, 153) * 0.4;
    const ridge = Math.abs(n - 0.5) * 2;
    const t = 0.18 + ridge * 0.18;
    o[0] = t * 1.0; o[1] = t * 0.88; o[2] = t * 0.72; o[3] = ridge; o[4] = 0.95;
  }, { normal: 6 });
  _only = null;
  for (const k of Object.keys(T)) if (!T[k]) delete T[k];
  return T;
}

