// Texturas procedurales PBR (color, relieve -> mapa de normales, rugosidad), todas repetibles sin costuras
import * as THREE from 'three';

let ANISO = 8;
export function setAniso(a) { ANISO = a; }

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
  const mk = (arr, srgb) => {
    const t = new THREE.DataTexture(arr, N, N, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = ANISO; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.needsUpdate = true; return t;
  };
  // color medio en lineal (lo que daría el último nivel de mipmap): evita leerlo en el sombreador por píxel
  const avg = new THREE.Vector3(), lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const LUT = new Float32Array(256); for (let i = 0; i < 256; i++) LUT[i] = lin(i);
  for (let o = 0; o < col.length; o += 4) { avg.x += LUT[col[o]]; avg.y += LUT[col[o + 1]]; avg.z += LUT[col[o + 2]]; }
  avg.multiplyScalar(4 / col.length);
  const map = mk(col, true); map.userData.avgL = Math.max(avg.x * 0.3 + avg.y * 0.55 + avg.z * 0.15, 0.02);
  const res = { map, normalMap: mk(nrm), roughnessMap: mk(rough), metalnessMap: null };
  Object.defineProperty(res, 'avg', { value: avg, enumerable: false }); // no se copia al hacer {...T.x} en los materiales
  return res;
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

export function makeTextures(Q = 1024) {
  const S = Q, M = Q >= 1024 ? 512 : 256;
  const T = {};
  // piedra caliza normanda
  T.stone = build(S, (u, v, o) => {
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
  T.plaster = build(S, (u, v, o) => {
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
  T.roof = build(M, (u, v, o) => {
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
  T.wood = build(M, (u, v, o) => {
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
  T.grass = build(S, (u, v, o) => {
    const n = fbm(u, v, 6, 5, 81), blade = vnoise(u * 220, v * 220, 220, 83), dry = fbm(u, v, 3, 4, 85);
    const d = clamp01((dry - 0.5) * 3);
    let r = mix(0.2, 0.42, d), g = mix(0.33, 0.37, d), b = mix(0.1, 0.16, d);
    const k = 0.7 + n * 0.45 + (blade - 0.5) * 0.3; r *= k; g *= k; b *= k;
    o[0] = r; o[1] = g; o[2] = b; o[3] = blade * 0.6 + n * 0.4; o[4] = 0.9;
  }, { normal: 2.5 });
  // barro y tierra removida
  T.dirt = build(S, (u, v, o) => {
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
  T.gunWood = build(M, (u, v, o) => {
    const w = fbm(u, v, 3, 4, 201), fig = fbm(u, v, 12, 3, 203);
    const ring = Math.sin((v * 48 + w * 9 + fig * 1.5) * Math.PI) * 0.5 + 0.5, fine = vnoise(u * 8, v * 256, 256, 205);
    const t = 0.8 + (w - 0.5) * 0.45 - Math.pow(ring, 3) * 0.45 - fine * 0.12;
    o[0] = 0.3 * t; o[1] = 0.16 * t; o[2] = 0.08 * t;
    o[3] = ring * 0.15 + fine * 0.05; o[4] = 0.55 + Math.pow(ring, 6) * 0.2 + fine * 0.1;
  }, { normal: 1.2 });
  // adoquines
  T.cobble = build(S, (u, v, o) => {
    const N = 12; let best = 9, second = 9, bid = 0;
    const x = u * N, y = v * N, xi = Math.floor(x), yi = Math.floor(y);
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const cx = xi + i, cy = yi + j, wx = ((cx % N) + N) % N, wy = ((cy % N) + N) % N;
      const px = cx + 0.25 + hash(wx, wy, 101) * 0.5, py = cy + 0.25 + hash(wx, wy, 103) * 0.5;
      const d = Math.hypot((x - px) * 1.15, y - py);
      if (d < best) { second = best; best = d; bid = hash(wx, wy, 105); } else if (d < second) second = d;
    }
    const e = second - best, n = fbm(u, v, 16, 4, 107), dirt = fbm(u, v, 4, 4, 109);
    const joint = e < 0.1;
    let t = 0.42 + bid * 0.16 + (n - 0.5) * 0.15;
    let r = t * 0.96, g = t * 0.92, b = t * 0.86;
    if (joint) { r = 0.22; g = 0.19; b = 0.15; }
    const dd = clamp01((dirt - 0.5) * 2); r = mix(r, 0.3, dd * 0.5); g = mix(g, 0.25, dd * 0.5); b = mix(b, 0.18, dd * 0.5);
    o[0] = r; o[1] = g; o[2] = b; o[3] = joint ? 0 : Math.min(1, e * 2.2) * 0.8 + n * 0.15; o[4] = joint ? 1 : 0.62 + n * 0.25;
  }, { normal: 6 });
  // sacos terreros de arpillera
  T.sack = build(M, (u, v, o) => {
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
  T.metalOlive = metal([0.24, 0.26, 0.17], 121);
  T.metalGrey = metal([0.27, 0.28, 0.28], 131);
  T.metalBurnt = metal([0.12, 0.1, 0.09], 141);
  // corteza
  T.bark = build(M, (u, v, o) => {
    const n = vnoise(u * 18, v * 3, 3, 151) * 0.6 + fbm(u, v, 12, 4, 153) * 0.4;
    const ridge = Math.abs(n - 0.5) * 2;
    const t = 0.18 + ridge * 0.18;
    o[0] = t * 1.0; o[1] = t * 0.88; o[2] = t * 0.72; o[3] = ridge; o[4] = 0.95;
  }, { normal: 6 });
  return T;
}

// ---------- texturas con transparencia (canvas) ----------
function cv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
// textura recortada: rellena el color de los píxeles transparentes para que los mipmaps no se oscurezcan
function bleedTex(c) {
  const w = c.width, h = c.height, d = c.getContext('2d').getImageData(0, 0, w, h).data, out = new Uint8Array(w * h * 4);
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
  n = Math.max(1, n); r /= n; g /= n; b /= n;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const si = (y * w + x) * 4, di = ((h - 1 - y) * w + x) * 4, a = d[si + 3];
    if (a > 0) { out[di] = d[si]; out[di + 1] = d[si + 1]; out[di + 2] = d[si + 2]; out[di + 3] = a; }
    else { out[di] = r; out[di + 1] = g; out[di + 2] = b; out[di + 3] = 0; }
  }
  const t = new THREE.DataTexture(out, w, h); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = ANISO; t.needsUpdate = true; return t;
}
function ctex(c, srgb = true) { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = ANISO; return t; }
// racimo de hojas para copas y setos
export function leafTex(seed = 1, hue = [70, 95]) {
  // las hojas se agrupan en racimos iluminados desde arriba (claros arriba, en sombra abajo) y con poca variación
  // entre hojas vecinas: de cerca se ven hojas sueltas y de lejos la copa se lee por volúmenes, sin ruido de píxeles
  const N = 512, c = cv(N, N), x = c.getContext('2d'), r = rng(seed);
  const clumps = [];
  for (let k = 0; k < 14; k++) { const a = k === 0 ? 0 : r() * Math.PI * 2, d = k === 0 ? 0 : (0.35 + 0.65 * Math.sqrt(r())) * N * 0.28; clumps.push({ x: N / 2 + Math.cos(a) * d, y: N / 2 + Math.sin(a) * d, R: N * (0.13 + r() * 0.06), h: hue[0] + r() * (hue[1] - hue[0]), l: 21 + r() * 7 }); }
  const leaves = [];
  for (let k = 0; k < 900; k++) {
    const cl = clumps[(r() * clumps.length) | 0];
    const a = r() * Math.PI * 2, d = Math.pow(r(), 0.6) * cl.R, dx = Math.cos(a) * d, dy = Math.sin(a) * d;
    const up = -dy / cl.R, edge = d / cl.R;
    const l = cl.l + up * 7.5 - edge * 3 + (r() - 0.5) * 6;
    leaves.push({ px: cl.x + dx, py: cl.y + dy, s: 8 + r() * 12, rot: r() * Math.PI * 2, h: cl.h + (r() - 0.5) * 10, sat: 36 + r() * 16, l });
  }
  // de atrás (en sombra) hacia delante (iluminadas)
  leaves.sort((p, q) => p.l - q.l);
  for (const f of leaves) {
    x.save(); x.translate(f.px, f.py); x.rotate(f.rot);
    x.fillStyle = `hsl(${f.h},${f.sat}%,${f.l}%)`;
    x.beginPath(); x.moveTo(0, -f.s); x.quadraticCurveTo(f.s * 0.7, 0, 0, f.s); x.quadraticCurveTo(-f.s * 0.7, 0, 0, -f.s); x.fill();
    x.strokeStyle = `hsla(${f.h},40%,${f.l + 8}%,0.45)`; x.lineWidth = 1; x.beginPath(); x.moveTo(0, -f.s * 0.8); x.lineTo(0, f.s * 0.8); x.stroke();
    x.restore();
  }
  return bleedTex(c);
}
// mata de hierba
export function grassTuftTex() {
  const W = 256, H = 256, c = cv(W, H), x = c.getContext('2d'), r = rng(7);
  for (let k = 0; k < 90; k++) {
    const bx = W * 0.1 + r() * W * 0.8, h = H * (0.45 + r() * 0.55), lean = (r() - 0.5) * 60, w = 2 + r() * 3.5;
    const g = x.createLinearGradient(0, H, 0, H - h);
    const hue = 60 + r() * 35, dry = r() < 0.25;
    g.addColorStop(0, `hsl(${hue},40%,12%)`); g.addColorStop(1, dry ? `hsl(45,40%,${45 + r() * 10}%)` : `hsl(${hue},${40 + r() * 20}%,${30 + r() * 18}%)`);
    x.fillStyle = g; x.beginPath(); x.moveTo(bx - w, H); x.quadraticCurveTo(bx + lean * 0.3, H - h * 0.6, bx + lean, H - h); x.quadraticCurveTo(bx + lean * 0.3 + w * 0.3, H - h * 0.6, bx + w, H); x.fill();
  }
  return bleedTex(c);
}
// humo, destello, chispa, impactos
export function puffTex() {
  const N = 128, c = cv(N, N), x = c.getContext('2d'), r = rng(3);
  for (let k = 0; k < 26; k++) {
    const px = N / 2 + (r() - 0.5) * N * 0.4, py = N / 2 + (r() - 0.5) * N * 0.4, rad = N * (0.15 + r() * 0.22);
    const g = x.createRadialGradient(px, py, 0, px, py, rad); g.addColorStop(0, 'rgba(255,255,255,0.22)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, N, N);
  }
  return ctex(c, false);
}
export function glowTex() {
  const N = 64, c = cv(N, N), x = c.getContext('2d'); const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,0.6)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, N, N); return ctex(c, false);
}
export function flashTex() {
  const N = 128, c = cv(N, N), x = c.getContext('2d'); x.translate(64, 64);
  for (let k = 0; k < 7; k++) { x.rotate(Math.PI * 2 / 7 + Math.random() * 0.3); const g = x.createLinearGradient(0, 0, 60, 0); g.addColorStop(0, 'rgba(255,240,200,1)'); g.addColorStop(1, 'rgba(255,140,40,0)'); x.fillStyle = g; x.beginPath(); x.moveTo(0, -7); x.lineTo(58 + Math.random() * 6, 0); x.lineTo(0, 7); x.fill(); }
  const g = x.createRadialGradient(0, 0, 0, 0, 0, 30); g.addColorStop(0, 'rgba(255,255,230,1)'); g.addColorStop(1, 'rgba(255,180,80,0)'); x.fillStyle = g; x.fillRect(-64, -64, 128, 128);
  return ctex(c, false);
}
export function holeTex() {
  const N = 64, c = cv(N, N), x = c.getContext('2d');
  let g = x.createRadialGradient(32, 32, 0, 32, 32, 30); g.addColorStop(0, 'rgba(10,8,6,1)'); g.addColorStop(0.18, 'rgba(15,12,10,0.95)'); g.addColorStop(0.3, 'rgba(60,55,50,0.5)'); g.addColorStop(1, 'rgba(60,55,50,0)');
  x.fillStyle = g; x.fillRect(0, 0, N, N);
  x.strokeStyle = 'rgba(20,18,15,0.5)'; for (let k = 0; k < 6; k++) { const a = Math.random() * 6.28; x.beginPath(); x.moveTo(32, 32); x.lineTo(32 + Math.cos(a) * (12 + Math.random() * 10), 32 + Math.sin(a) * (12 + Math.random() * 10)); x.stroke(); }
  return ctex(c);
}
export function scorchTex() {
  const N = 256, c = cv(N, N), x = c.getContext('2d'), r = rng(9);
  for (let k = 0; k < 40; k++) { const a = r() * 6.28, d = r() * 70, px = 128 + Math.cos(a) * d, py = 128 + Math.sin(a) * d, rad = 30 + r() * 60; const g = x.createRadialGradient(px, py, 0, px, py, rad); g.addColorStop(0, 'rgba(12,10,8,0.35)'); g.addColorStop(1, 'rgba(12,10,8,0)'); x.fillStyle = g; x.fillRect(0, 0, N, N); }
  return ctex(c);
}
export function bloodTex() {
  const N = 128, c = cv(N, N), x = c.getContext('2d'), r = rng(5);
  for (let k = 0; k < 18; k++) { const px = 64 + (r() - 0.5) * 60, py = 64 + (r() - 0.5) * 60, rad = 4 + r() * 16; x.fillStyle = `rgba(${70 + r() * 30},6,6,${0.5 + r() * 0.4})`; x.beginPath(); x.arc(px, py, rad, 0, 6.28); x.fill(); }
  return ctex(c);
}
