// Soldados: esqueleto articulado con piezas fusionadas (color por vértice), uniformes de 1944,
// cinemática inversa de brazos para sujetar el arma y caída animada al morir
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const U = 0.0268; // 1 unidad del modelo en metros (el modelo mide ~66 u)
const TAU = Math.PI * 2;
function hashS(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

// las cajas redondeadas vienen con los vértices sueltos: su topología es siempre la misma, así que se funde una vez y se reutiliza
let boxTopo = null;
function weldBox(g) {
  const p = g.attributes.position.array, n = g.attributes.normal.array, N = p.length / 3;
  if (!boxTopo) { const ref = new RoundedBoxGeometry(3, 4, 5, 1, 1), a = ref.attributes.position.array, b = ref.attributes.normal.array, map = new Map(), first = [], idx = []; const r = (v) => Math.round(v * 1e3) + ',';
    for (let i = 0; i < a.length; i += 3) { const k = r(a[i]) + r(a[i + 1]) + r(a[i + 2]) + r(b[i]) + r(b[i + 1]) + r(b[i + 2]); let v = map.get(k); if (v === undefined) { v = first.length; first.push(i / 3); map.set(k, v); } idx.push(v); } ref.dispose(); boxTopo = { N: a.length / 3, first, idx }; }
  if (N !== boxTopo.N) return;
  const P = new Float32Array(boxTopo.first.length * 3), Q = new Float32Array(P.length); boxTopo.first.forEach((v, i) => { for (let k = 0; k < 3; k++) { P[i * 3 + k] = p[v * 3 + k]; Q[i * 3 + k] = n[v * 3 + k]; } });
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Q, 3)); g.deleteAttribute('uv'); g.setIndex(boxTopo.idx);
}
// m: material de la pieza: [dureza (0 tela, 1 metal del arma), piel]
const HARD = [90, 0], SKIN = [0, 255], SOFT = [0, 0];
export function mergeParts(parts) {
  const pos = [], nor = [], col = [], mt = [], idx = [], c = new THREE.Color(), q = new THREE.Color();
  for (const p of parts) {
    const g = p.g;
    if (LOW && p.fine) { g.dispose(); continue; } // detalles que de lejos no se ven (ojos, solapas, dedos)
    if (!g.index) weldBox(g);
    if (p.s) g.scale(p.s[0], p.s[1], p.s[2]);
    if (p.r) { if (p.r[0]) g.rotateX(p.r[0]); if (p.r[1]) g.rotateY(p.r[1]); if (p.r[2]) g.rotateZ(p.r[2]); }
    if (p.q) g.applyQuaternion(p.q);
    if (p.t) g.translate(p.t[0], p.t[1], p.t[2]);
    if (LOW === 2) { g.computeBoundingBox(); if (g.boundingBox.min.distanceTo(g.boundingBox.max) < 5) { g.dispose(); continue; } } // piezas de menos de 13 cm
    c.set(p.c); const m = p.m || SOFT, base = pos.length / 3;
    const pa = g.attributes.position.array, na = g.attributes.normal.array, n = pa.length / 3;
    for (let i = 0; i < pa.length; i++) { pos.push(pa[i]); nor.push(na[i]); }
    for (let i = 0; i < n; i++) { const x = pa[i * 3], y = pa[i * 3 + 1], z = pa[i * 3 + 2], k = p.grad ? p.grad(x, y, z) : 1; q.copy(c); if (p.paint) p.paint(q, x, y, z); col.push(q.r * k, q.g * k, q.b * k); mt.push(m[0], m[1]); }
    if (g.index) { const ia = g.index.array; for (let i = 0; i < ia.length; i++) idx.push(base + ia[i]); } else for (let i = 0; i < n; i++) idx.push(base + i);
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.setAttribute('mt', new THREE.Uint8BufferAttribute(mt, 2));
  out.setIndex(idx); out.computeBoundingSphere();
  return out;
}
// en el cuerpo (de cerca) las piezas de lona y cuero llevan los cantos redondeados
const Box = (w, h, d) => { const m = Math.min(w, h, d); return BODY && !LOW && m >= 0.8 ? new RoundedBoxGeometry(w, h, d, 1, m * 0.34) : new THREE.BoxGeometry(w, h, d); };
let BODY = false;
// LOW: versión de pocos polígonos para soldados lejanos (mismas piezas y huesos, la mitad de segmentos)
let LOW = false;
const lo = (n, min) => LOW === 2 ? Math.max(Math.min(min, 4), Math.round(n * 0.34)) : LOW ? Math.max(min, Math.round(n * 0.5)) : n; // LOW 2: silueta para muy lejos y para las sombras
const Sph = (r, a = 12, b = 9) => new THREE.SphereGeometry(r, lo(a, 5), lo(b, 4));
const Cap = (r, l, a = 4, b = 10) => new THREE.CapsuleGeometry(r, l, lo(a, 1), lo(b, 5));
const Cyl = (t, b, h, s = 12) => new THREE.CylinderGeometry(t, b, h, lo(s, 5));
const RX = Math.PI / 2;
// perfil de revolución [radio, altura] de abajo arriba: formas orgánicas sin aristas
const Lathe = (prof, seg = 14) => new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), lo(seg, 6));
// tela con pliegues: el perfil de revolución se subdivide y se ondula (arrugas en diagonal, más marcadas donde dobla)
const _s = new THREE.Vector3();
const Cloth = (prof, seg = 16, amp = 0.05, kx = 0) => {
  if (LOW) return Lathe(prof, seg);
  const pts = []; for (let i = 0; i < prof.length - 1; i++) { const n = Math.max(1, Math.round(Math.abs(prof[i + 1][1] - prof[i][1]) / 0.9)); for (let k = 0; k < n; k++) { const t = k / n; pts.push([prof[i][0] + (prof[i + 1][0] - prof[i][0]) * t, prof[i][1] + (prof[i + 1][1] - prof[i][1]) * t]); } } pts.push(prof[prof.length - 1]);
  const g = Lathe(pts, seg), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x); const k = 1 + amp * (Math.sin(y * 1.55 + Math.sin(a * 2 + kx) * 1.7 + a) * 0.6 + Math.sin(y * 0.8 - a * 3 + kx * 2) * 0.5); p.setX(i, x * k); p.setZ(i, z * k); }
  g.computeVertexNormals(); const n = g.attributes.normal, R = pts.length, L = p.count - R; // sin costura donde se cierra la vuelta
  for (let j = 0; j < R; j++) { _s.set(n.getX(j) + n.getX(L + j), n.getY(j) + n.getY(L + j), n.getZ(j) + n.getZ(L + j)).normalize(); n.setXYZ(j, _s.x, _s.y, _s.z); n.setXYZ(L + j, _s.x, _s.y, _s.z); }
  return g;
};
// cabeza: una sola superficie esculpida (cuencas, cejas, nariz, pómulos, labios y mentón), con más malla en la cara
const G2 = (a, b, sa, sb) => Math.exp(-(a * a) / (sa * sa) - (b * b) / (sb * sb));
function headGeo(v) {
  const ys = LOW ? [-0.7, 0.6, 2.2, 4, 5.4, 7.2, 9.5, 11.5] : [-0.75, -0.4, 0.1, 0.6, 1.1, 1.5, 1.85, 2.15, 2.45, 2.8, 3.2, 3.6, 3.95, 4.3, 4.7, 5.2, 5.7, 6.2, 6.6, 7, 7.4, 7.8, 8.2, 8.7, 9.6, 11];
  const S = LOW === 2 ? 8 : LOW ? 12 : 38, pos = [], idx = [], wide = 1 + ((v % 3) - 1) * 0.045, noseL = 1 + ((v * 7) % 5 - 2) * 0.09, jaw = 1 + ((v * 5) % 3 - 1) * 0.05;
  for (const y of ys) { const dy = (y - 6.4) / 7.2, h = Math.sqrt(Math.max(0, 1 - dy * dy)), t = Math.max(0, -dy);
    for (let i = 0; i <= S; i++) {
      const s = i / S * TAU - Math.PI, a = s - (LOW ? 0.3 : 0.62) * Math.sin(s), ca = Math.cos(a), sa = Math.sin(a);
      let x = ca * h * (ca > 0 ? 5.7 * (1 + 0.42 * t * t) : 6.7 * (1 - 0.25 * t)), z = sa * h * 5.2 * wide * (1 + (t * 0.28 - t * t * 0.42) * jaw); const az = Math.abs(z);
      if (ca > 0) {
        const f = Math.min(1, ca * 2.2);
        x += f * (-0.95 * G2(y - 7.0, az - 2.25, 0.95, 1.25) + 0.55 * G2(y - 8.35, az - 1.9, 0.6, 2.1) + 0.45 * G2(y - 5.4, az - 3.1, 1.1, 1.2) - 0.35 * G2(y - 3.3, az - 3.3, 1.4, 1.1)
          + 0.5 * G2(y - 2.5, z, 0.36, 1.5) + 0.5 * G2(y - 1.65, z, 0.42, 1.25) - 0.3 * G2(y - 2.12, z, 0.2, 1.7) - 0.25 * G2(y - 1.0, z, 0.35, 1.3) + 0.55 * G2(y - 0.1, z, 0.75, 1.5));
        // nariz: puente que crece hasta la punta, aletas y corte bajo ella
        const ny = (y - 4.15) / 3.9, nose = ny >= 0 ? (ny < 1 ? 0.35 + 1.75 * Math.pow(1 - ny, 1.25) : 0) : Math.max(0, 1 + (y - 4.15) / 0.6) * 1.7; const nw = 0.62 + 0.45 * Math.exp(-((y - 4.3) ** 2) / 0.9);
        x += f * nose * noseL * Math.exp(-(z * z) / (nw * nw)); x += f * 0.35 * G2(y - 4.2, az - 1.05, 0.4, 0.4);
      }
      if (y > 6 && ca < 0.25) { x *= 1.02; z *= 1.03; } // pelo
      pos.push(x, y, z);
    } }
  const R = S + 1; for (let j = 0; j < ys.length - 1; j++) for (let i = 0; i < S; i++) { const a = j * R + i, b = a + R; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const top = pos.length / 3; pos.push(0, -1, 0); for (let i = 0; i < S; i++) idx.push(top, i, i + 1); // bajo el mentón
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
// tira fina entre dos puntos (barboquejo)
const Strap = (a, b, w, d) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), L = A.distanceTo(B); return { g: new THREE.BoxGeometry(d, L, w), q: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).divideScalar(L)), t: A.add(B).multiplyScalar(0.5).toArray() }; };
const shade = (hex, f) => new THREE.Color(hex).multiplyScalar(f).getHex();

// cascos por perfil de revolución
function helmetGeo(kind) {
  const pts = [];
  if (kind === 'm1') { // casco redondo con ala ligera
    for (let i = 0; i <= 10; i++) { const a = i / 10 * Math.PI / 2; pts.push(new THREE.Vector2(Math.cos(a) * 8.1, Math.sin(a) * 7.6)); }
    pts.unshift(new THREE.Vector2(8.7, -0.9), new THREE.Vector2(8.5, -0.3));
  } else { // casco de faldón acampanado
    pts.push(new THREE.Vector2(9.6, -3.2), new THREE.Vector2(9.2, -2.6), new THREE.Vector2(8.4, -1.3), new THREE.Vector2(8.0, 0.4));
    for (let i = 1; i <= 9; i++) { const a = i / 9 * Math.PI / 2; pts.push(new THREE.Vector2(Math.cos(a) * 7.9, 0.4 + Math.sin(a) * 7.4)); }
  }
  pts.push(new THREE.Vector2(0.01, pts[pts.length - 1].y));
  const g = new THREE.LatheGeometry(pts, lo(20, 6));
  if (kind !== 'm1') { // el faldón baja más por detrás y por los lados
    const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y < 0) { const x = p.getX(i); p.setY(i, y * (1 + Math.max(0, -x) * 0.05) * (1 - 0.72 * Math.min(1, Math.max(0, (x + 1) / 7)))); } } // por delante deja la cara a la vista
    g.computeVertexNormals();
  }
  return g;
}

const UNIF = {
  ally: { tunic: '#5c5538', tunic2: '#504b31', pants: '#4a4530', web: '#6f6645', boots: '#3a281b', legg: '#6d6447', helmet: '#373b29', skin: ['#c4977a', '#b58669', '#a67858', '#74503a'], hair: ['#3a2a1c', '#6b4a2b', '#2a2018', '#9a7044'] },
  axis: { tunic: '#53584f', tunic2: '#4a4f47', pants: '#484b44', web: '#1c1a18', boots: '#141312', legg: null, helmet: '#4d514c', skin: ['#c99e80', '#bb8f70', '#ad8262'], hair: ['#5a4630', '#2a2018', '#a07850', '#3a2a1c'] }
};
const cache = new Map();
function bodyParts(team, v, low) {
  const key = team + v + (low ? 'L' + low : ''); let P = cache.get(key); if (P) return P;
  LOW = low | 0; BODY = true; try { P = buildBody(team, v, key); } finally { LOW = BODY = false; }
  cache.set(key, P); return P;
}
function buildBody(team, v, key) {
  let P;
  const u = UNIF[team], h = hashS(team + v); // (sin el nivel de detalle: si no, el soldado cambiaba de tez y de uniforme al acercarse)
  const skin = u.skin[h % u.skin.length], hair = u.hair[(h >> 3) % u.hair.length];
  const cloth = (h >> 6) & 1 ? u.tunic : u.tunic2, pants = u.pants, web = u.web, boots = u.boots;
  const pelvis = [
    { g: Lathe([[0.01, 23.6], [6.0, 24.2], [7.2, 26.4], [7.7, 29], [7.4, 31.4], [0.01, 32]]), s: [0.7, 1, 1], c: pants },
    // faldón de la guerrera por debajo del cinturón
    { g: Cloth([[8.5, 26.2], [8.35, 28], [8.0, 30.5], [7.5, 32.4]], 20, 0.035, h % 7), s: [0.72, 1, 1], c: cloth, grad: (x, y) => 0.72 + Math.min(1, (32 - y) / 5) * 0.28 },
    { g: Box(11.2, 2.4, 17), t: [0, 32.6, 0], c: web },
    { g: Box(0.8, 2.4, 3), t: [5.8, 32.6, 0], c: team === 'ally' ? '#8a8060' : '#6a6a62' }
  ];
  // cartucheras en el cinturón
  for (const z of team === 'ally' ? [-6.5, -3, 3, 6.5] : [-5.5, -2.6, 2.6, 5.5]) pelvis.push({ g: Box(2.4, 4, 2.6), t: [5.6, 31.6, z], c: team === 'ally' ? web : '#121110' });
  if (team === 'ally') pelvis.push({ g: Cyl(2.3, 2.3, 6, 10), t: [-1, 28.5, -8.6], c: '#4d5236' }); // cantimplora
  else { pelvis.push({ g: Cyl(2.6, 2.6, 9, 12), r: [0, 0, 0.2], t: [-6, 26, 3], c: '#4f5642' }); pelvis.push({ g: Box(3, 6, 7), t: [-5.5, 28, -6], c: '#5a5a48' }); }
  const torso = [
    // tronco: cintura, pecho ancho y caída de hombros
    { g: Cloth([[0.01, -1], [7.0, -1], [7.5, 2], [8.1, 6], [8.9, 10], [9.4, 13.5], [9.3, 16.5], [8.5, 19], [6.6, 21], [3.6, 22.6], [0.01, 22.9]], 22, 0.028, h % 5), s: [0.63, 1, 0.92], c: cloth, grad: (x, y, z) => (0.7 + 0.3 * Math.min(1, Math.max(0, y + 1) / 5)) * (1 - 0.3 * Math.max(0, Math.min(1, (Math.abs(z) - 6.6) / 2)) * (y < 16 ? 1 : 0)) },
    { g: Sph(2.9, 12, 9), s: [1, 0.85, 1.25], t: [-0.1, 19.1, -6.9], c: cloth },
    { g: Sph(2.9, 12, 9), s: [1, 0.85, 1.25], t: [-0.1, 19.1, 6.9], c: cloth },
    { g: Lathe([[3.1, 20.5], [2.75, 23], [2.7, 26], [0.01, 26.4]], 14), t: [-0.3, 0, 0], c: shade(skin, 0.56), m: SKIN },
    { g: new THREE.TorusGeometry(3.3, 1.15, lo(8, 4), lo(18, 8)), r: [RX, 0.0, -0.22], t: [0.5, 21.9, 0], s: [1, 1, 1], c: shade(cloth, 0.8) }, // cuello de la guerrera
    { g: Box(1.1, 4.2, 2.6), r: [0.5, 0, 0.35], t: [4.3, 19.8, 1.9], c: shade(cloth, 0.88), fine: 1 }, { g: Box(1.1, 4.2, 2.6), r: [-0.5, 0, 0.35], t: [4.3, 19.8, -1.9], c: shade(cloth, 0.88), fine: 1 },
    // bolsillos de pecho con solapa
    { g: Box(1, 4, 4), t: [5.6, 12.5, -4.2], c: shade(cloth, 0.9), fine: 1 }, { g: Box(1.2, 1.3, 4.3), t: [5.8, 14.8, -4.2], c: shade(cloth, 0.8) },
    { g: Box(1, 4, 4), t: [5.6, 12.5, 4.2], c: shade(cloth, 0.9), fine: 1 }, { g: Box(1.2, 1.3, 4.3), t: [5.8, 14.8, 4.2], c: shade(cloth, 0.8) },
    { g: Box(0.6, 15, 0.8), t: [5.6, 9.5, 0], c: shade(cloth, 0.75), fine: 1 }
  ];
  // correajes (tirantes en Y)
  for (const s of [-1, 1]) {
    torso.push({ g: Box(0.9, 17, 1.7), r: [s * 0.1, 0, -0.05], t: [5.55, 9, s * 4.9], c: web }); torso.push({ g: Box(0.9, 7, 1.7), r: [s * 0.12, 0, 0.82], t: [3.6, 19.2, s * 5.3], c: web });
    torso.push({ g: Box(0.9, 20, 1.7), r: [-s * 0.18, 0, 0], t: [-5.4, 11, s * 3.2], c: web });
  }
  if (team === 'ally') { torso.push({ g: Box(5, 11, 12), t: [-7.2, 12, 0], c: '#7d7354' }); torso.push({ g: Cap(2.6, 10, 3, 8), r: [RX, 0, 0], t: [-7.8, 19, 0], c: '#5d5a44' }); } // mochila y manta
  else torso.push({ g: Box(3.5, 7, 9), t: [-6.5, 13, 0], c: '#3e4034' });
  const H = new THREE.Color(hair), HK = new THREE.Color(skin).multiplyScalar(0.42), LP = new THREE.Color(skin).lerp(new THREE.Color('#8a3f36'), 0.5).multiplyScalar(0.62), ST = new THREE.Color(skin).lerp(H, 0.6).multiplyScalar(0.5), stub = 0.45 + ((h >> 4) % 4) * 0.18;
  const face = (c, x, y, z) => { const az = Math.abs(z);
    if (x > 0.6) {
      c.r *= 1 + 0.1 * G2(y - 5, az - 2.9, 1.4, 1.3); // mejillas
      const beard = Math.max(0, Math.min(1, (3.9 - y) / 1.2)) * (1 - G2(y - 2.1, z, 0.75, 1.7)); c.lerp(ST, beard * stub);
      if (!LOW) c.lerp(LP, 0.85 * G2(y - 2.1, z, 0.62, 1.55)); if (!LOW && Math.abs(y - 2.12) < 0.12 && az < 1.7) c.multiplyScalar(0.45); // labios y su línea
      c.lerp(HK, (LOW ? 0.5 : 1) * G2(y - 6.95, az - 2.2, 0.8, 1.2)); if (!LOW) c.lerp(HK, 0.6 * G2(y - 3.55, az - 0.7, 0.35, 0.6)); // cuencas y ventanas de la nariz
      if (y > 7.65 && y < 8.5 && az > 0.7 && az < 3.7) c.copy(H).multiplyScalar(0.7);
    } else if (y > 5.4 + Math.max(0, x + 1) * 0.6 || (y > 3.6 && x < -2.2)) c.copy(H);
    // sombra bajo cejas, pómulos y mandíbula, y algo de polvo y tizne de la batalla
    c.multiplyScalar(0.7 * (1 - 0.22 * Math.max(0, Math.min(1, (az - 3.1) / 1.8)) * (y < 5 ? 1 : 0.4)) * (1 - 0.2 * Math.max(0, Math.sin(x * 1.3 + h % 9) * Math.sin(y * 1.1 + h % 5) * Math.sin(z * 0.9 + h % 7))));
    if (y < 0.4) c.multiplyScalar(0.7); if (y > 8.4) c.multiplyScalar(0.6);
  };
  const strap = team === 'ally' ? '#6c6248' : '#1a1816';
  const head = [{ g: headGeo(h >> 5), c: skin, m: SKIN, paint: face }];
  for (const s of [-1, 1]) {
    head.push({ g: Sph(1.45, 9, 7), s: [0.62, 1.1, 0.42], r: [0, s * -0.35, 0], t: [-0.5, 5.7, s * 5.35], c: shade(skin, 0.9), m: SKIN, fine: 1 });
    head.push({ g: Sph(0.84, 10, 8), t: [4.42, 6.95, s * 2.2], c: '#7d756b', m: SKIN, fine: 1 }, { g: Sph(0.4, 8, 6), s: [0.5, 1, 1], t: [5.12, 6.88, s * 2.16], c: (h >> 7) % 3 ? '#1d140e' : '#31404a', m: SKIN, fine: 1 });
    head.push({ g: Sph(1.0, 10, 6), s: [1, 0.6, 1.2], r: [0, 0, -0.2], t: [4.42, 7.36, s * 2.24], c: shade(skin, 0.5), m: SKIN, fine: 1 }); // párpado
    // barboquejo pegado a la mandíbula
    head.push({ ...Strap([0.9, 9, s * 5.7], [1.5, 2.6, s * 4.95], 0.7, 0.35), c: strap }, { ...Strap([1.5, 2.7, s * 4.95], [3.0, -0.95, s * 0.3], 0.7, 0.35), c: strap });
  }
  // casco
  head.push({ g: helmetGeo(team === 'ally' ? 'm1' : 'ger'), t: [0, 9.95, 0], c: u.helmet, m: HARD });
  if (team === 'ally' && (h >> 8) % 3 === 0) head.push({ g: new THREE.TorusGeometry(8.15, 0.42, lo(6, 4), lo(26, 10)), r: [RX, 0, 0], t: [0, 11, 0], c: '#4f523a' }); // banda elástica del casco
  const thigh = [{ g: Cloth([[0.01, -15.4], [3.0, -15], [3.3, -12], [3.8, -6], [4.3, -1.5], [3.9, 1], [0.01, 1.8]], 16, 0.05, 1), c: pants, grad: (x, y, z) => 0.86 + 0.14 * Math.min(1, -y / 8) }];
  const shin = [
    { g: Cloth([[0.01, -13], [2.6, -12.5], [2.7, -9], [3.3, -4.5], [3.4, -2], [3.1, 0.5], [0.01, 1.3]], 16, 0.06, 3), c: pants },
    // bota: caña, empeine, puntera redonda y suela
    { g: Cap(2.55, 4.6, 5, 12), r: [0, 0, RX], s: [1, 1, 1], t: [2.1, -12.7, 0], c: boots, m: HARD }, { g: Sph(2.75, 12, 9), s: [1.15, 0.78, 1], t: [5.3, -13.0, 0], c: boots, m: HARD },
    { g: Cyl(3.0, 2.8, 3.4, 12), t: [0.1, -11.4, 0], c: boots, m: HARD }, { g: Box(9.6, 0.9, 5.3), t: [2.4, -14.7, 0], c: shade(boots, 0.55) }
  ];
  if (team === 'ally') shin.push({ g: Cyl(3.45, 3.0, 7, 12), t: [0, -8.5, 0], c: u.legg });
  else shin.push({ g: Cyl(3.55, 3.2, 10, 14), t: [0, -7.5, 0], c: boots, m: HARD });
  const upper = [{ g: Cloth([[0.01, -12.4], [2.5, -11.6], [2.75, -8], [2.95, -3], [2.95, -0.4], [2.65, 1], [1.8, 2.0], [0.01, 2.5]], 16, 0.06, 2), c: cloth }];
  const fore = [
    { g: Cloth([[0.01, -10.6], [2.1, -10], [2.5, -6], [2.8, -2], [2.7, 0.5], [0.01, 1.3]], 16, 0.075, 5), c: cloth },
    { g: Cyl(2.8, 2.8, 1.6, 10), t: [0, -10, 0], c: shade(cloth, 0.85) },
    // mano: palma, cuatro dedos doblados y pulgar
    { g: Box(3.3, 3.7, 1.7), t: [0.4, -12.2, 0], c: skin, m: SKIN },
    ...[0, 1, 2, 3].map(i => ({ g: Cap(0.47, 1.7, 3, 7), r: [0.35, 0, 0.12], t: [-0.85 + i * 0.86, -14.3 + Math.abs(i - 1.6) * 0.16, -0.25], c: shade(skin, 0.93), m: SKIN, fine: 1 })),
    { g: Cap(0.55, 2.0, 3, 7), r: [0, 0, 0.75], t: [2.2, -12.2, 0.5], c: skin, m: SKIN, fine: 1 }
  ];
  const hg = mergeParts(head); hg.scale(0.8, 0.8, 0.8); hg.translate(0, 0.5, 0);
  P = { pelvis: mergeParts(pelvis), torso: mergeParts(torso), head: hg, thigh: mergeParts(thigh), shin: mergeParts(shin), upper: mergeParts(upper), fore: mergeParts(fore) };
  return P;
}

// armas en tercera persona (espacio del arma: cañón hacia +x, empuñadura en el origen)
const GUNS = {};
export function gunModel(kind) {
  if (GUNS[kind]) return GUNS[kind];
  const wd = '#5a3a22', wd2 = '#4a2f1b', mt = '#232427', mt2 = '#2f3135';
  let parts, grips, tip;
  if (kind === 'kar98' || kind === 'garand' || kind === 'spring') {
    const L = kind === 'garand' ? 0.96 : 1;
    parts = [
      { g: Box(26 * L, 2.6, 2.2), t: [6, 0.4, 0], c: wd }, { g: Box(11, 3.6, 2.4), r: [0, 0, 0.2], t: [-11, -0.8, 0], c: wd },
      { g: Box(4, 5.4, 2.4), r: [0, 0, 0.2], t: [-17.5, -2, 0], c: wd2 },
      { g: Cyl(0.6, 0.6, 36 * L, 8), r: [0, 0, RX], t: [14, 1.9, 0], c: mt }, { g: Box(9, 2, 2), t: [1, 2.2, 0], c: mt2 },
      { g: Box(0.6, 1.6, 0.6), t: [30.5 * L, 2.8, 0], c: mt }
    ];
    if (kind === 'spring') parts.push({ g: Cyl(0.9, 0.9, 13, 8), r: [0, 0, RX], t: [1, 5, 0], c: mt }, { g: Box(1, 2, 1), t: [-2, 3.8, 0], c: mt2 }, { g: Box(1, 2, 1), t: [4, 3.8, 0], c: mt2 });
    if (kind !== 'garand') parts.push({ g: Cyl(0.35, 0.35, 3, 6), r: [RX, 0, 0], t: [-1.5, 2.6, 1.8], c: mt }, { g: Sph(0.8, 6, 5), t: [-1.5, 2.6, 3.4], c: mt });
    else parts.push({ g: Box(2.4, 1.6, 1.6), t: [-2, 3.4, 0], c: mt2 });
    grips = { r: [-3, -1, 0], l: [12, -0.2, 0] }; tip = [32 * L, 1.9, 0];
  } else if (kind === 'mp40') {
    parts = [
      { g: Cyl(1.5, 1.5, 15, 10), r: [0, 0, RX], t: [4, 1.6, 0], c: mt }, { g: Cyl(0.55, 0.55, 8, 8), r: [0, 0, RX], t: [15, 1.6, 0], c: mt },
      { g: Box(2.2, 10, 1.6), t: [8, -4.4, 0], c: mt2 }, { g: Box(2.6, 5, 2), r: [0, 0, 0.25], t: [-1, -2, 0], c: '#2a2420' },
      { g: Box(10, 0.8, 0.8), t: [-6, 1.4, 0], c: mt }, { g: Box(0.8, 4, 0.8), t: [-11, -0.4, 0], c: mt }
    ];
    grips = { r: [-1, -1, 0], l: [8, -6, 0] }; tip = [19.5, 1.6, 0];
  } else if (kind === 'thompson') {
    parts = [
      { g: Box(14, 3.4, 2.4), t: [3, 1.4, 0], c: mt }, { g: Cyl(0.8, 0.8, 9, 8), r: [0, 0, RX], t: [14, 1.8, 0], c: mt },
      { g: Box(3, 4.6, 2), r: [0, 0, 0.25], t: [-1, -2.2, 0], c: wd }, { g: Box(3.2, 4, 2.2), t: [8.5, -1.6, 0], c: wd },
      { g: Box(2, 8, 1.6), t: [4.5, -3.8, 0], c: mt2 }, { g: Box(11, 3.6, 2.2), r: [0, 0, 0.15], t: [-9, -0.6, 0], c: wd }
    ];
    grips = { r: [-1, -1.2, 0], l: [8.5, -2.6, 0] }; tip = [18.5, 1.8, 0];
  } else if (kind === 'bar') {
    parts = [
      { g: Box(14, 4, 2.6), t: [2, 1, 0], c: mt }, { g: Box(10, 3.2, 2.8), t: [13, 1, 0], c: wd }, { g: Cyl(0.7, 0.7, 20, 8), r: [0, 0, RX], t: [26, 1.9, 0], c: mt },
      { g: Box(3.6, 6.5, 1.8), t: [4, -3.6, 0], c: mt2 }, { g: Box(12, 4, 2.4), r: [0, 0, 0.15], t: [-10, -0.8, 0], c: wd }, { g: Box(2.4, 4.6, 2), r: [0, 0, 0.25], t: [-2.5, -2.4, 0], c: wd2 }
    ];
    grips = { r: [-2.5, -1, 0], l: [13, -0.4, 0] }; tip = [36, 1.9, 0];
  } else if (kind === 'mg42') {
    parts = [
      { g: Box(18, 4, 3), t: [2, 1.6, 0], c: mt }, { g: Cyl(1.6, 1.6, 14, 10), r: [0, 0, RX], t: [18, 2, 0], c: mt2 },
      { g: Cyl(0.6, 0.6, 6, 8), r: [0, 0, RX], t: [27, 2, 0], c: mt }, { g: Box(12, 4, 2.2), r: [0, 0, 0.12], t: [-13, 0, 0], c: '#2a2420' },
      { g: Box(2.6, 5, 2), r: [0, 0, 0.25], t: [-1, -2.4, 0], c: '#2a2420' },
      { g: Box(0.5, 9, 0.5), r: [0.35, 0, 0.3], t: [22, -2.6, 2], c: mt }, { g: Box(0.5, 9, 0.5), r: [-0.35, 0, 0.3], t: [22, -2.6, -2], c: mt }
    ];
    grips = { r: [-1, -1.2, 0], l: [-8, 1, -2] }; tip = [30, 2, 0];
  } else { // pistola
    parts = [{ g: Box(8, 2.6, 1.6), t: [3, 1.4, 0], c: mt }, { g: Box(2.4, 5, 1.6), r: [0, 0, 0.25], t: [0, -1.4, 0], c: '#3a2a1e' }];
    grips = { r: [0, -1, 0], l: [0.5, -1.5, -1.5] }; tip = [7.5, 1.6, 0];
  }
  const sc = { kar98: 0.8, spring: 0.8, bar: 0.8, garand: 0.8, mp40: 0.9, thompson: 0.9, mg42: 0.85 }[kind] || 1;
  const geo = mergeParts(parts); geo.scale(sc, sc, sc);
  const S = (a) => a.map(v => v * sc);
  return (GUNS[kind] = { geo, grips: { r: S(grips.r), l: S(grips.l) }, tip: S(tip) });
}

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4();
const _up = new THREE.Vector3(), _ikT = new THREE.Vector3(), _gl = [0, 0, 0]; // temporales reutilizados (sin basura por fotograma)
const DOWN = new THREE.Vector3(0, -1, 0);
const UA = 11.5, FA = 12.6; // longitudes de brazo

// IK de dos huesos en el espacio de la columna: coloca hombro y codo para alcanzar target
function ik(sh, el, target, pole) {
  const S = sh.position; const d = _v.subVectors(target, S); let L = d.length();
  L = Math.min(Math.max(L, 3), UA + FA - 0.05); d.normalize();
  const cosA = (UA * UA + L * L - FA * FA) / (2 * UA * L), sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const bend = _v2.copy(pole).addScaledVector(d, -pole.dot(d)).normalize();
  const E = _v3.copy(S).addScaledVector(d, cosA * UA).addScaledVector(bend, sinA * UA);
  const upDir = _up.copy(E).sub(S).normalize();
  sh.quaternion.setFromUnitVectors(DOWN, upDir);
  const handW = _v2.copy(S).addScaledVector(d, L).sub(E).normalize();
  _q.copy(sh.quaternion).invert(); handW.applyQuaternion(_q);
  el.quaternion.setFromUnitVectors(DOWN, handW);
}

// detalle de tela: variación de tono y trama fina sobre el color por vértice (programa compartido)
function clothDetail(mat) {
  mat.customProgramCacheKey = () => 'cloth5';
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCP; varying float vGun, vSkin;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCP = position; vGun = skinIndex.y / 255.0; vSkin = skinIndex.z / 255.0;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vCP; varying float vGun, vSkin; vec3 cloG = vec3(0.0);
      float cH(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
      // ruido de valor con su gradiente exacto (yzw): un solo cálculo da el tono y el relieve
      vec4 cN(vec3 p) { vec3 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f), du = 6.0 * f * (1.0 - f);
        float a = cH(i), b = cH(i + vec3(1,0,0)), c = cH(i + vec3(0,1,0)), d = cH(i + vec3(1,1,0)), e = cH(i + vec3(0,0,1)), g = cH(i + vec3(1,0,1)), h = cH(i + vec3(0,1,1)), k = cH(i + vec3(1,1,1));
        float k1 = b - a, k2 = c - a, k3 = e - a, k4 = a - b - c + d, k5 = a - c - e + h, k6 = a - b - e + g, k7 = -a + b + c - d + e - g - h + k;
        return vec4(a + k1 * u.x + k2 * u.y + k3 * u.z + k4 * u.x * u.y + k5 * u.y * u.z + k6 * u.z * u.x + k7 * u.x * u.y * u.z,
          du * vec3(k1 + k4 * u.y + k6 * u.z + k7 * u.y * u.z, k2 + k5 * u.z + k4 * u.x + k7 * u.z * u.x, k3 + k6 * u.x + k5 * u.y + k7 * u.x * u.y)); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { float tz = length(vViewPosition), hard = max(vGun, vSkin), n = 0.5, weave = 0.0;
        // piel, metal y todo lo lejano no llevan trama: se ahorran los dos ruidos
        if (hard < 0.9 && tz < 30.0) { vec4 n1 = cN(vCP * vec3(0.4, 0.26, 0.4)), n2 = cN(vCP * 1.1 + 7.0); float nr = 1.0 - smoothstep(8.0, 22.0, tz); n = mix(n1.x * 0.6 + n2.x * 0.4, 0.5, smoothstep(20.0, 30.0, tz));
          cloG = (n1.yzw * vec3(0.4, 0.26, 0.4) + n2.yzw * 0.33) * (1.0 - hard) * nr; weave = sin(vCP.x * 9.0 + vCP.y * 9.0) * sin(vCP.y * 9.0 - vCP.z * 9.0) * nr; }
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.33))) * vec3(1.62, 1.66, 1.62), uFar * 0.75); diffuseColor.rgb *= mix(0.74 + n * 0.42 + weave * 0.045, 1.0, hard); }`)
      // arrugas y bultos de la tela: relieve sacado del gradiente del mismo ruido (sin texturas ni ruido extra)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      if (cloG != vec3(0.0)) { vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), R1 = cross(sy, normal), R2 = cross(normal, sx); float dt = dot(sx, R1);
        normal = normalize(abs(dt) * normal - sign(dt) * (dot(cloG, dFdx(vCP)) * R1 + dot(cloG, dFdy(vCP)) * R2) * 0.02); }`)
      // el arma: más lisa y algo metálica (antes era otra malla con su propio material)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(mix(roughnessFactor, 0.5, vGun), 0.62, vSkin);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = mix(metalnessFactor, 0.35, vGun);')
      .replace('#include <common>', '#include <common>\nuniform float uRim, uFogK, uFar;')
      // luz de contorno: separa la silueta del fondo (más fuerte cuanto más lejos)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { float fr = 1.0 - abs(dot(normal, normalize(vViewPosition))); totalEmissiveRadiance += vec3(0.95, 0.9, 0.8) * pow(fr, 1.8) * uRim * smoothstep(3.0, 26.0, length(vViewPosition)); }`)
      // la niebla afecta menos a los soldados para que se distingan a distancia
      .replace('#include <fog_fragment>', THREE.ShaderChunk.fog_fragment.replace('float fogFactor = 1.0 - exp(- fDen * fDen * fD * fD);', 'float fogFactor = (1.0 - exp(- fDen * fDen * fD * fD)) * uFogK;'));
    sh.uniforms.uRim = mat.userData.uRim; sh.uniforms.uFogK = mat.userData.uFogK; sh.uniforms.uFar = mat.userData.uFar;
  };
  mat.userData.uRim = { value: 0.12 }; mat.userData.uFogK = { value: 1 }; mat.userData.uFar = { value: 0 };
}

// cada combinación de bando, arma y variante se construye una sola vez, pero cuesta decenas de ms: si se deja para cuando
// aparece el primer soldado así, el juego da un tirón en plena batalla. Se preparan antes, de una en una
const KINDS = []; for (const [t, w] of [['axis', 'kar98'], ['ally', 'garand'], ['axis', 'mp40'], ['ally', 'thompson'], ['axis', 'mg42'], ['ally', 'bar'], ['ally', 'spring']]) for (let i = 0; i < 6; i++) KINDS.push([t, w, i]);
// construye lo pendiente durante ms milisegundos como mucho (al menos uno); devuelve si queda algo
export function warmSoldiers(scene, ms = 0) {
  const t0 = performance.now(); while (KINDS.length) { const [team, weapon, seed] = KINDS.shift(); new Soldier(scene, { team, weapon, seed }).dispose(scene); if (performance.now() - t0 >= ms) break; }
  return KINDS.length > 0;
}
// cada vértice sigue a un solo hueso: se lee una matriz de huesos en vez de cuatro
Object.assign(THREE.ShaderChunk, { skinbase_vertex: '#ifdef USE_SKINNING\n mat4 boneMatX = getBoneMatrix( skinIndex.x );\n#endif', skinning_vertex: '#ifdef USE_SKINNING\n transformed = ( bindMatrixInverse * ( boneMatX * ( bindMatrix * vec4( transformed, 1.0 ) ) ) ).xyz;\n#endif', skinnormal_vertex: '#ifdef USE_SKINNING\n objectNormal = ( bindMatrixInverse * ( boneMatX * ( bindMatrix * vec4( objectNormal, 0.0 ) ) ) ).xyz;\n#endif' });
export class Soldier {
  constructor(scene, o) {
    this.team = o.team; this.weapon = o.weapon || 'kar98';
    const P = bodyParts(o.team, (o.seed || 0) % 6);
    const mat = this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 }); clothDetail(mat);
    const g = this.g = new THREE.Group(), root = this.root = new THREE.Group(), body = this.body = new THREE.Group();
    g.add(root); root.add(body); root.scale.setScalar(U);
    this.meshes = []; this.shadowOn = true;
    const piv = (parent, x, y, z) => { const p = new THREE.Bone(); p.position.set(x, y, z); parent.add(p); return p; };
    // el cuerpo es una sola malla con piel rígida (cada vértice sigue a un hueso): 1 llamada de dibujo en vez de 11
    const bodyB = new THREE.Bone(); body.add(bodyB);
    const parts = [['pelvis', bodyB]];
    this.spine = piv(body, 0, 31, 0); parts.push(['torso', this.spine]);
    this.head = piv(this.spine, 0, 24, 0); parts.push(['head', this.head]);
    this.hipL = piv(body, 0, 28, -4.4); this.hipR = piv(body, 0, 28, 4.4);
    this.kneeL = piv(this.hipL, 0, -13.5, 0); this.kneeR = piv(this.hipR, 0, -13.5, 0);
    for (const [a, b] of [[this.hipL, this.kneeL], [this.hipR, this.kneeR]]) parts.push(['thigh', a], ['shin', b]);
    this.shL = piv(this.spine, 0, 19.2, -9.1); this.shR = piv(this.spine, 0, 19.2, 9.1);
    this.elL = piv(this.shL, 0, -UA, 0); this.elR = piv(this.shR, 0, -UA, 0);
    for (const [a, b] of [[this.shL, this.elL], [this.shR, this.elR]]) parts.push(['upper', a], ['fore', b]);
    // el arma es un hueso más (colgado del torso): cuerpo y arma se dibujan juntos, en 1 llamada en vez de 2
    const gm = gunModel(this.weapon); this.gunInfo = gm;
    this.gun = new THREE.Bone(); this.spine.add(this.gun); parts.push(['gun', this.gun]);
    const bones = [bodyB, this.spine, this.head, this.hipL, this.hipR, this.kneeL, this.kneeR, this.shL, this.shR, this.elL, this.elR, this.gun];
    g.updateMatrixWorld(true);
    // geometría con piel (una por variante y nivel de detalle, compartida por todos los soldados iguales): vértices indexados
    // y comprimidos (32 bytes) con [hueso, dureza, piel] en skinIndex
    const skinGeo = (P) => {
      const ck = 'skin_' + this.weapon; if (P[ck]) return P[ck];
      const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), m = new THREE.Matrix4(), nm = new THREE.Matrix3(), list = parts.map(([key, bone]) => [key === 'gun' ? gm.geo : P[key], bones.indexOf(bone), key === 'gun', bone]);
      let nv = 0, ni = 0; for (const [g] of list) { nv += g.attributes.position.count; ni += g.index.count; }
      const pos = new Float32Array(nv * 3), nor = new Int16Array(nv * 4), col = new Uint16Array(nv * 4), sk = new Uint8Array(nv * 4), idx = new (nv < 65536 ? Uint16Array : Uint32Array)(ni); let v = 0, k = 0;
      for (const [g, bi, isGun, bone] of list) { const pa = g.attributes.position, na = g.attributes.normal, ca = g.attributes.color.array, mt = g.attributes.mt.array, ia = g.index.array, v0 = v; m.multiplyMatrices(inv, bone.matrixWorld); nm.getNormalMatrix(m);
        for (let i = 0; i < pa.count; i++, v++) {
          _v.fromBufferAttribute(pa, i).applyMatrix4(m); pos[v * 3] = _v.x; pos[v * 3 + 1] = _v.y; pos[v * 3 + 2] = _v.z;
          // oclusión por altura: piernas y botas más en sombra que el pecho (da volumen a la figura; el arma no)
          const ao = isGun ? 1 : 0.7 + 0.3 * Math.min(1, Math.max(0, _v.y / 42)); for (let q = 0; q < 3; q++) col[v * 4 + q] = Math.min(1, ca[i * 3 + q] * ao) * 65535; col[v * 4 + 3] = 65535;
          _v.fromBufferAttribute(na, i).applyMatrix3(nm).normalize(); nor[v * 4] = _v.x * 32767; nor[v * 4 + 1] = _v.y * 32767; nor[v * 4 + 2] = _v.z * 32767;
          sk[v * 4] = bi; sk[v * 4 + 1] = isGun ? 255 : mt[i * 2]; sk[v * 4 + 2] = mt[i * 2 + 1];
        }
        for (let i = 0; i < ia.length; i++) idx[k++] = v0 + ia[i]; }
      const sg = P[ck] = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); sg.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true)); sg.setAttribute('color', new THREE.BufferAttribute(col, 4, true)); sg.setAttribute('skinIndex', new THREE.BufferAttribute(sk, 4)); sg.setIndex(new THREE.BufferAttribute(idx, 1));
      return sg;
    };
    this.geoHi = skinGeo(P); this.geoLo = skinGeo(bodyParts(o.team, (o.seed || 0) % 6, 1)); this.geoXl = skinGeo(bodyParts(o.team, (o.seed || 0) % 6, 2)); this.lowOn = 0;
    const sm = this.skin = new THREE.SkinnedMesh(this.geoHi, mat); sm.castShadow = true; sm.receiveShadow = true;
    sm.userData.shadowGeo = this.geoXl; this.swap = scene.userData.shadowSwap; if (this.swap) this.swap.add(sm);
    root.add(sm); sm.updateMatrixWorld(true); sm.bind(new THREE.Skeleton(bones));
    sm.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 30, 0), 80); // holgada: cubre también el cuerpo caído
    this.meshes.push(sm);
    this.flash = null; this.gunShown = true;
    this.J = { spine: this.spine, head: this.head, hipL: this.hipL, hipR: this.hipR, kneeL: this.kneeL, kneeR: this.kneeR };
    this.T = {}; for (const k in this.J) this.T[k] = [0, 0, 0];
    this.yaw = 0; this.walk = 0; this.spd = 0; this.aimK = 0; this.crouchK = 0; this.fall = 0; this.seed = (o.seed || 0) * 1.37;
    this.recoil = 0; this.reloadK = 0; this.throwT = -1;
    scene.add(g);
  }
  setT(k, x, y, z) { const a = this.T[k]; a[0] = x; a[1] = y; a[2] = z; }
  // s: {x,y,z, yaw, pitch, vx, vz, crouch, aim, reload, dead, hitDir, t, alert}
  update(dt, s) {
    const g = this.g; g.position.set(s.x, s.y, s.z);
    const dy = ((s.yaw - this.yaw + Math.PI) % TAU + TAU) % TAU - Math.PI; this.yaw += dy * (1 - Math.exp(-dt * 10));
    g.rotation.y = -this.yaw;
    const sp = Math.hypot(s.vx || 0, s.vz || 0); this.spd += (sp - this.spd) * (1 - Math.exp(-dt * 8));
    const k = (r) => 1 - Math.exp(-dt * r);
    this.crouchK += ((s.crouch ? 1 : 0) - this.crouchK) * k(8);
    this.aimK += ((s.aim ? 1 : 0) - this.aimK) * k(9);
    this.reloadK += ((s.reload ? 1 : 0) - this.reloadK) * k(7);
    this.recoil *= Math.exp(-dt * 14);
    const moving = this.spd > 0.25, run = Math.max(0, Math.min(1, (this.spd - 3.2) / 1.6)), amp = Math.min(1, this.spd / 1.6);
    // dirección de la marcha respecto al cuerpo (para andar de lado o hacia atrás)
    const fwd = moving ? ((s.vx || 0) * Math.cos(this.yaw) + (s.vz || 0) * Math.sin(this.yaw)) / Math.max(this.spd, 0.01) : 1;
    this.walk += this.spd * dt * 2.35 * (fwd < -0.3 ? -1 : 1);
    const ph = this.walk, sn = Math.sin(ph), cs = Math.cos(ph), A = (0.42 + run * 0.32) * amp, breath = Math.sin(s.t * 1.7 + this.seed) * 0.025;
    const ck = this.crouchK;
    this.setT('hipL', 0, 0, sn * A + ck * 0.95); this.setT('hipR', 0, 0, -sn * A + ck * 0.95);
    this.setT('kneeL', 0, 0, -(0.08 + (0.75 + run * 0.6) * Math.max(0, cs) * amp) - ck * 1.6);
    this.setT('kneeR', 0, 0, -(0.08 + (0.75 + run * 0.6) * Math.max(0, -cs) * amp) - ck * 1.6);
    const pitch = s.pitch || 0;
    this.setT('spine', 0, sn * 0.06 * amp + this.aimK * 0.18, -0.03 - run * 0.2 * (1 - this.aimK) - ck * 0.22 + breath + pitch * 0.45 * this.aimK - this.recoil * 0.08);
    let hy = -this.aimK * 0.16, hz = pitch * 0.35;
    if (!s.alert && !moving) hy += Math.sin(s.t * 0.37 + this.seed) * 0.35;
    this.setT('head', 0, hy, hz + run * 0.1);
    let by = moving ? (Math.abs(cs) - 1) * (1.1 + run * 1.4) * amp : 0; by -= ck * 10;
    // muerte: se dobla y cae hacia el lado del impacto
    const downed = !!s.dead;
    if (downed) {
      if (!this.deathDir) { this.deathDir = s.hitDir || (Math.random() < 0.5 ? 1 : -1); this.deathSide = (Math.random() - 0.5) * 0.6; this.fallV = 0; this.fall = 0; this.crumple = 0; }
      this.crumple = Math.min(1, this.crumple + dt * 3.2);
      if (this.crumple > 0.35) { this.fallV += dt * 9 * Math.cos(this.fall * Math.PI / 2 * 0.6 + 0.2); this.fall = Math.min(1, this.fall + this.fallV * dt); if (this.fall >= 1 && this.fallV > 0.5) { this.fallV *= -0.25; this.fall = 0.97; } }
      this.setT('hipL', 0.2, 0, 0.5 * this.crumple); this.setT('hipR', -0.1, 0, 0.15 * this.crumple);
      this.setT('kneeL', 0, 0, -1.2 * this.crumple * (1 - this.fall * 0.7)); this.setT('kneeR', 0, 0, -0.6 * this.crumple * (1 - this.fall * 0.6));
      this.setT('spine', 0, 0.2, this.deathDir > 0 ? 0.25 : -0.35); this.setT('head', 0.4 * this.deathSide, 0.3, this.deathDir > 0 ? 0.35 : -0.25);
      by = -6 * this.crumple * (1 - this.fall);
    }
    const f = this.fall, fe = f;
    const b = this.body;
    // caer hacia atrás (deathDir>0) o de bruces (<0), pivotando en los pies
    const ang = fe * Math.PI / 2 * (this.deathDir || 1);
    b.rotation.set(this.deathSide ? this.deathSide * fe : 0, 0, ang);
    b.position.set(fe * 22 * (this.deathDir || 1), fe * 6 + (1 - fe) * by, 0);
    // persecución suavizada
    const kk = k(downed ? 10 : 13);
    for (const key in this.T) { const r = this.J[key].rotation, a = this.T[key]; r.x += (a[0] - r.x) * kk; r.y += (a[1] - r.y) * kk; r.z += (a[2] - r.z) * kk; }
    // ---- arma y brazos (IK) ----
    const gun = this.gun, gi = this.gunInfo;
    if (downed) { this.showGun(false); this.limpArms(dt); }
    else if (this.throwT >= 0) { this.throwT += dt; this.throwPose(); this.showGun(true); this.placeGun(0, pitch); this.ikArm(this.shL, this.elL, gi.grips.l, new THREE.Vector3(0, -1, -1)); if (this.throwT > 1.0) this.throwT = -1; }
    else {
      this.showGun(true);
      this.placeGun(this.aimK, pitch);
      this.ikArm(this.shR, this.elR, gi.grips.r, _pR);
      if (this.reloadK > 0.05) { const t = s.t * 5; _gl[0] = gi.grips.l[0] - 4 * this.reloadK; _gl[1] = gi.grips.l[1] - 6 * this.reloadK + Math.sin(t) * 1.2 * this.reloadK; _gl[2] = gi.grips.l[2]; this.ikArm(this.shL, this.elL, _gl, _pL); }
      else this.ikArm(this.shL, this.elL, gi.grips.l, _pL);
    }
    if (this.flash) { this.flash.visible = this.flashT > 0; this.flashT -= dt; if (this.flash.visible) this.flash.material.rotation = Math.random() * 6; }
  }
  // posición del arma en el espacio de la columna: apuntando (al hombro) o baja
  // el arma forma parte de la malla del cuerpo: se oculta encogiendo su hueso
  showGun(v) { if (v !== this.gunShown) { this.gunShown = v; this.gun.scale.setScalar(v ? 1 : 1e-4); } }
  placeGun(aim, pitch) {
    const gun = this.gun, lowP = _lowP, aimP = _aimP;
    const big = this.weapon === 'mg42';
    gun.position.set(lowP.x + (aimP.x - lowP.x) * aim, lowP.y + (aimP.y - lowP.y) * aim, lowP.z + (aimP.z - lowP.z) * aim);
    // el arma compensa la inclinación de la columna para apuntar al blanco
    const sp = this.spine.rotation;
    gun.rotation.set(0, -sp.y * aim + (1 - aim) * -0.5 - this.reloadK * 0.4, (1 - aim) * -0.55 + aim * (pitch - sp.z) + this.recoil * 0.15 + this.reloadK * 0.4);
    gun.position.x -= this.recoil * 2;
    if (big) gun.position.y -= 2;
  }
  ikArm(sh, el, grip, pole) {
    this.gun.updateMatrix();
    const t = _v3.set(grip[0], grip[1], grip[2]).applyMatrix4(this.gun.matrix);
    const tt = _ikT.copy(t); // ik() usa _v3 por dentro
    ik(sh, el, tt, pole);
  }
  throwPose() {
    const t = Math.min(1, this.throwT / 0.8);
    const back = t < 0.55 ? t / 0.55 : 1 - (t - 0.55) / 0.45;
    const dir = new THREE.Vector3(-0.6 + (t > 0.55 ? 1.8 * (t - 0.55) / 0.45 : 0), t < 0.55 ? 1 : 0.6, 0.15).normalize();
    this.shR.quaternion.setFromUnitVectors(DOWN, dir);
    this.elR.quaternion.setFromAxisAngle(_z, -back * 1.8);
  }
  limpArms(dt) {
    const k = 1 - Math.exp(-dt * 6);
    _q.setFromEuler(new THREE.Euler(0.9, 0, 0.6 * (this.deathDir || 1))); this.shL.quaternion.slerp(_q, k);
    _q.setFromEuler(new THREE.Euler(-0.7, 0, 0.3)); this.shR.quaternion.slerp(_q, k);
    _q.setFromEuler(new THREE.Euler(0, 0, 0.4)); this.elL.quaternion.slerp(_q, k); this.elR.quaternion.slerp(_q, k);
  }
  fire() {
    this.recoil = 1; this.flashT = 0.05;
    if (!this.flash) { this.flash = new THREE.Sprite(_flashMat()); this.flash.scale.setScalar(this.weapon === 'mg42' ? 26 : 20); const tp = this.gunInfo.tip; this.flash.position.set(tp[0] + 4, tp[1], tp[2]); this.gun.add(this.flash); }
  }
  // posición de la boca del arma en el mundo
  muzzle(out) { const tp = this.gunInfo.tip; this.g.updateMatrixWorld(); return out.set(tp[0], tp[1], tp[2]).applyMatrix4(this.gun.matrixWorld); }
  headPos(out) { this.g.updateMatrixWorld(); return out.set(1, 7, 0).applyMatrix4(this.head.matrixWorld); }
  chestPos(out) { this.g.updateMatrixWorld(); return out.set(0, 12, 0).applyMatrix4(this.spine.matrixWorld); }
  pelvisPos(out) { this.g.updateMatrixWorld(); return out.set(0, 27, 0).applyMatrix4(this.body.matrixWorld); }
  kneePos(out, r) { this.g.updateMatrixWorld(); return out.set(0, 0, 0).applyMatrix4((r ? this.kneeR : this.kneeL).matrixWorld); }
  // nivel de detalle: lejos no proyecta sombra; muy lejos no se dibuja. El contorno y la niebla reducida hacen que
  // un soldado se distinga del fondo (más cuanto más lejos) sin parecer un objeto brillante de cerca
  lod(dist) {
    // a partir de ~20 m, el cuerpo de pocos polígonos (con margen para que no alterne en el límite)
    const L = this.lowOn, low = dist > (L > 1 ? 43 : 48) ? 2 : dist > (L ? 17 : 20) ? 1 : 0; if (low !== L) { this.lowOn = low; this.skin.geometry = low === 2 ? this.geoXl : low ? this.geoLo : this.geoHi; }
    const vis = dist < 260, sh = dist < 45, k = Math.min(1, Math.max(0, (dist - 10) / 70)); this.mat.userData.uRim.value = 0.2 + k * (this.team === 'axis' ? 0.75 : 0.6); /* el enemigo lejano se aclara a gris pálido: destaca sobre la calzada y la hierba */ this.mat.userData.uFar.value = this.team === 'axis' ? Math.min(1, Math.max(0, (dist - 8) / 25)) : 0; this.mat.userData.uFogK.value = 1 - k * 0.7; this.g.visible = vis; if (sh !== this.shadowOn) { this.shadowOn = sh; for (const m of this.meshes) m.castShadow = sh; } }
  setHit(v) { this.mat.emissive.setRGB(v * 0.5, 0, 0); }
  dispose(scene) { scene.remove(this.g); if (this.swap) this.swap.delete(this.skin); this.mat.dispose(); this.skin.skeleton.dispose(); }
}
const _z = new THREE.Vector3(0, 0, 1);
const _pR = new THREE.Vector3(0, -0.6, 1), _pL = new THREE.Vector3(0, -1, -0.7);
const _lowP = new THREE.Vector3(6, 6, 3), _aimP = new THREE.Vector3(4, 15.5, 7.5);
let _fm = null;
export function _flashMat() {
  if (_fm) return _fm;
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,240,200,1)'); g.addColorStop(0.3, 'rgba(255,180,80,0.7)'); g.addColorStop(1, 'rgba(255,120,30,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  return (_fm = new THREE.SpriteMaterial({ map: t, color: new THREE.Color(3, 2.4, 1.6), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
}
export { U as SOLDIER_SCALE };
