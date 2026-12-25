// Texturas procedurales PBR (color, relieve -> mapa de normales, rugosidad), todas repetibles sin costuras
import * as THREE from 'three';

import { genRaw, vnoise, fbm, rng } from './texgen.js';
export { vnoise, fbm, rng };

let ANISO = 8;
export function setAniso(a) { ANISO = a; }

// ---------- texturas PBR: datos crudos -> texturas de la GPU ----------
const BIG = ['stone', 'plaster', 'grass', 'dirt', 'cobble']; // nombres a resolución completa (las demás van a la mitad)
function wrap(raw) {
  const N = raw.N;
  const mk = (arr, srgb) => {
    const t = new THREE.DataTexture(arr, N, N, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = ANISO; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.needsUpdate = true; return t;
  };
  const a = raw.avg, map = mk(raw.col, true); map.userData.avgL = Math.max(a[0] * 0.3 + a[1] * 0.55 + a[2] * 0.15, 0.02);
  const res = { map, normalMap: mk(raw.nrm), roughnessMap: mk(raw.rough), metalnessMap: null };
  Object.defineProperty(res, 'avg', { value: new THREE.Vector3(a[0], a[1], a[2]), enumerable: false }); // no se copia al hacer {...T.x} en los materiales
  return res;
}
export function makeTextures(Q = 1024) { const R = genRaw(Q), T = {}; for (const k of Object.keys(R)) T[k] = wrap(R[k]); return T; }
// en paralelo en varios núcleos (la carga en móvil era sobre todo esto); si los trabajadores fallan, en el hilo principal
export async function makeTexturesAsync(Q = 1024) {
  const names = ['stone', 'trim', 'plaster', 'roof', 'wood', 'grass', 'dirt', 'gunWood', 'cobble', 'sack', 'metalOlive', 'metalGrey', 'metalBurnt', 'bark'];
  const cores = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
  if (cores < 2 || typeof Worker === 'undefined') return makeTextures(Q);
  // reparto equilibrado: las grandes cuestan unas 4 veces más
  const cost = (n) => BIG.includes(n) ? 4 : 1, groups = Array.from({ length: cores }, () => ({ c: 0, n: [] }));
  for (const n of names.slice().sort((a, b) => cost(b) - cost(a))) { const g = groups.reduce((a, b) => a.c <= b.c ? a : b); g.c += cost(n); g.n.push(n); }
  try {
    const parts = await Promise.all(groups.filter(g => g.n.length).map(g => new Promise((res, rej) => {
      const w = new Worker(new URL('./texworker.js', import.meta.url), { type: 'module' });
      const to = setTimeout(() => { w.terminate(); rej(new Error('timeout')); }, 25000);
      w.onmessage = (e) => { clearTimeout(to); w.terminate(); res(e.data); };
      w.onerror = (e) => { clearTimeout(to); w.terminate(); rej(e); };
      w.postMessage({ Q, only: g.n });
    })));
    const T = {}; for (const p of parts) for (const k of Object.keys(p)) T[k] = wrap(p[k]);
    for (const n of names) if (!T[n]) throw new Error('falta ' + n);
    // mismo orden que la versión síncrona
    const out = {}; for (const n of names) out[n] = T[n]; return out;
  } catch (e) { console.warn('texturas en el hilo principal:', e && e.message); return makeTextures(Q); }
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
  t.userData.g = Math.pow(g / 255, 2.2); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = ANISO; t.needsUpdate = true; return t;
}
function ctex(c, srgb = true) { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = ANISO; return t; }
// racimo de hojas para copas y setos
// una hoja: sombra sobre las de debajo, dos mitades con distinta luz, nervio y punta algo más clara
function paintLeaf(x, f) {
  const P = (k) => { x.beginPath(); x.moveTo(0, -f.s); x.quadraticCurveTo(f.s * 0.95 * k, -f.s * 0.1, 0, f.s); };
  x.save(); x.translate(f.px, f.py);
  x.save(); x.globalCompositeOperation = 'source-atop'; x.translate(1.5, 3); x.rotate(f.rot); x.fillStyle = 'rgba(8,16,4,0.3)'; x.beginPath(); x.ellipse(0, 0, f.s * 0.55, f.s * 1.05, 0, 0, 6.28); x.fill(); x.restore();
  x.rotate(f.rot); const g = x.createLinearGradient(0, f.s, 0, -f.s); g.addColorStop(0, `hsl(${f.h + 4},${f.sat}%,${f.l * 0.86}%)`); g.addColorStop(1, `hsl(${f.h - 3},${f.sat}%,${f.l * 1.14}%)`); x.fillStyle = g;
  P(1); x.fill(); P(-1); x.fill(); x.fillStyle = 'rgba(6,14,4,0.13)'; P(Math.cos(f.rot) > 0 ? 1 : -1); x.fill();
  x.strokeStyle = `hsla(${f.h - 6},36%,${f.l + 11}%,0.55)`; x.lineWidth = 1.1; x.beginPath(); x.moveTo(0, -f.s * 0.85); x.lineTo(0, f.s); x.stroke();
  x.restore();
}
export function leafTex(seed = 1, hue = [70, 95]) {
  // ramitas cortas repartidas por la tarjeta y orientadas más o menos hacia fuera: el borde queda desflecado, con huecos
  // por los que se ve el cielo, y al solaparse muchas tarjetas la copa se lee como follaje y no como bolas recortadas
  const N = 512, c = cv(N, N), x = c.getContext('2d'), r = rng(seed), leaves = [];
  const leaf = (px, py, s, rot, h, l) => leaves.push({ px, py, s, rot, h, sat: 32 + r() * 16, l });
  for (let k = 0; k < 74; k++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * N * 0.31, n = 5 + ((r() * 5) | 0), st = 11 + r() * 4, h = hue[0] + r() * (hue[1] - hue[0]), l0 = 19 + r() * 9, bend = (r() - 0.5) * 1.6;
    let px = N / 2 + Math.cos(a) * d * (0.9 + 0.2 * Math.sin(a * 3 + 1)), py = N / 2 + Math.sin(a) * d * (0.85 + 0.2 * Math.sin(a * 2)), an = a + (r() - 0.5) * 2.6;
    for (let i = 0; i < n; i++) {
      an += bend / n; px += Math.cos(an) * st; py += Math.sin(an) * st; const up = (N / 2 - py) / (N / 2), m = Math.hypot(px - N / 2, py - N / 2); if (m > N * 0.46) break;
      for (const sd of [-1, 1]) { const s = 9 + r() * 8; leaf(px + Math.cos(an + sd * 1.2) * s * 0.8, py + Math.sin(an + sd * 1.2) * s * 0.8, s, an + Math.PI / 2 + sd * (0.6 + r() * 0.7), h + (r() - 0.5) * 9, l0 + up * 5 + i * 0.5 + (r() - 0.5) * 6); }
    }
  }
  // de atrás (en sombra) hacia delante (iluminadas)
  leaves.sort((p, q) => p.l - q.l); for (const f of leaves) paintLeaf(x, f);
  return bleedTex(c);
}
// mata de hierba
export function grassTuftTex() {
  const W = 512, H = 256, c = cv(W * 2, H), x = c.getContext('2d'), r = rng(7);
  // césped alto e irregular: briznas repartidas a lo ancho con altura por grupos y bordes ralos y bajos, para que las
  // matas vecinas se fundan en un prado (sin aspecto de recorte cuadrado ni de planta suelta)
  const top = Array.from({ length: 9 }, () => 0.35 + r() * 0.65);
  for (let k = 0; k < 210; k++) {
    const u = r(), e = Math.min(1, Math.min(u, 1 - u) * 4), q = u * 8, i = q | 0, env = (top[i] + (top[i + 1] - top[i]) * (q - i)) * (0.35 + 0.65 * e);
    if (r() > 0.35 + e) continue;
    const bx = W * (0.04 + u * 0.92), h = H * env * (0.45 + r() * 0.52), lean = (r() - 0.5) * 34 + (u - 0.5) * 16, w = 1.1 + r() * 1.7;
    const g = x.createLinearGradient(0, H, 0, H - h), hue = 74 + r() * 24, dry = r() < 0.14;
    g.addColorStop(0, `hsl(${hue},36%,13%)`); g.addColorStop(0.45, `hsl(${hue},38%,21%)`); g.addColorStop(1, dry ? `hsl(48,36%,${40 + r() * 12}%)` : `hsl(${hue - 6},${36 + r() * 14}%,${28 + r() * 13}%)`);
    x.fillStyle = g; x.beginPath(); x.moveTo(bx - w, H); x.quadraticCurveTo(bx + lean * 0.25 - w * 0.5, H - h * 0.6, bx + lean, H - h); x.quadraticCurveTo(bx + lean * 0.25 + w * 0.8, H - h * 0.6, bx + w, H); x.fill();
  }
  // mitad derecha: mata con flores silvestres (amapolas, margaritas y botones de oro) sobre tallos finos
  x.save(); x.beginPath(); x.rect(W + 4, 0, W - 8, H); x.clip();
  for (let k = 0; k < 90; k++) {
    const bx = W * (1.06 + r() * 0.88), h = H * (0.2 + r() * 0.4), lean = (r() - 0.5) * 34, w = 1.1 + r() * 1.5, hue = 74 + r() * 24, g = x.createLinearGradient(0, H, 0, H - h);
    g.addColorStop(0, `hsl(${hue},36%,13%)`); g.addColorStop(1, `hsl(${hue - 6},40%,${30 + r() * 12}%)`);
    x.fillStyle = g; x.beginPath(); x.moveTo(bx - w, H); x.quadraticCurveTo(bx + lean * 0.25, H - h * 0.6, bx + lean, H - h); x.quadraticCurveTo(bx + lean * 0.25 + w, H - h * 0.6, bx + w, H); x.fill();
  }
  for (let k = 0; k < 13; k++) {
    const bx = W * (1.1 + (k + r()) / 15 * 0.8), h = H * (0.42 + r() * 0.46), px = bx + (r() - 0.5) * 30, py = H - h, kind = r();
    x.strokeStyle = `hsl(${80 + r() * 15},35%,24%)`; x.lineWidth = 2.4; x.beginPath(); x.moveTo(bx, H); x.quadraticCurveTo(bx, H - h * 0.5, px, py); x.stroke();
    if (kind < 0.55) { const R = 7 + r() * 4; for (let q = 0; q < 5; q++) { const a = q / 5 * 6.28 + r(); x.fillStyle = `hsl(${3 + r() * 8},${70 + r() * 12}%,${26 + r() * 15}%)`; x.beginPath(); x.ellipse(px + Math.cos(a) * R * 0.45, py + Math.sin(a) * R * 0.35, R * 0.75, R * 0.55, a, 0, 6.28); x.fill(); } x.fillStyle = '#1d1712'; x.beginPath(); x.arc(px, py, 2.2, 0, 6.28); x.fill(); }
    else if (kind < 0.82) { x.fillStyle = '#cfccbf'; for (let q = 0; q < 9; q++) { const a = q / 9 * 6.28; x.beginPath(); x.ellipse(px + Math.cos(a) * 4.6, py + Math.sin(a) * 3.6, 3.3, 1.7, a, 0, 6.28); x.fill(); } x.fillStyle = '#d9a520'; x.beginPath(); x.arc(px, py, 3.6, 0, 6.28); x.fill(); }
    else { x.fillStyle = `hsl(48,85%,${48 + r() * 10}%)`; x.beginPath(); x.ellipse(px, py, 4.8, 4, 0, 0, 6.28); x.fill(); x.fillStyle = 'hsl(42,85%,38%)'; x.beginPath(); x.arc(px, py + 1, 2.4, 0, 6.28); x.fill(); }
  }
  x.restore();
  return bleedTex(c);
}
// humo, destello, chispa, impactos
// bocanada de humo: rojo y verde llevan hacia dónde mira cada bulto (para que el sol lo ilumine de un lado), azul la
// sombra de los pliegues y alfa la densidad. Se lee una sola vez por píxel, igual que antes
export function puffTex() {
  const N = 128, H = new Float32Array(N * N), out = new Uint8Array(N * N * 4), S = (t) => t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x / N, v = y / N, dx = u * 2 - 1, dy = v * 2 - 1, d = Math.hypot(dx, dy), b = 1 - Math.abs(fbm(u, v, 4, 2, 61) * 2 - 1), c = fbm(u, v, 8, 2, 62); H[y * N + x] = Math.sqrt(Math.max(0, 1 - d * d)) * 0.8 + b * 0.44 + c * 0.12; }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, h = H[i], l = H[y * N + Math.max(0, x - 1)], r = H[y * N + Math.min(N - 1, x + 1)], d = H[Math.max(0, y - 1) * N + x], t = H[Math.min(N - 1, y + 1) * N + x];
    let nx = (l - r) * N * 0.22, ny = (d - t) * N * 0.2; const k = 1 / Math.hypot(nx, ny, 1), rad = Math.hypot(x / N * 2 - 1, y / N * 2 - 1);
    out[i * 4] = (nx * k * 0.5 + 0.5) * 255; out[i * 4 + 1] = (ny * k * 0.5 + 0.5) * 255; out[i * 4 + 2] = S((h - 0.35) / 0.95) * 255; out[i * 4 + 3] = S((0.98 - rad) / 0.62) * S((h - 0.22 - rad * 0.32) / 0.5) * 235;
  }
  const t = new THREE.DataTexture(out, N, N); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
// llama: blanco (el color lo pone la partícula) con lenguas en el alfa
export function flameTex() {
  const N = 64, out = new Uint8Array(N * N * 4).fill(255);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x / N, v = y / N, d = Math.hypot(u * 2 - 1, v * 2 - 1), n = fbm(u, v, 4, 4, 63); out[(y * N + x) * 4 + 3] = 255 * Math.max(0, Math.min(1, Math.pow(Math.max(0, 1 - d), 1.3) * 1.5 * (0.35 + 1.3 * n))); }
  const t = new THREE.DataTexture(out, N, N); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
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
