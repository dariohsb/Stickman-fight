// Soldados: esqueleto articulado con piezas fusionadas (color por vértice), uniformes de 1944,
// cinemática inversa de brazos para sujetar el arma y caída animada al morir
import * as THREE from 'three';
import { Ragdoll } from './ragdoll.js';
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
  ally: { tunic: '#5c5538', tunic2: '#504b31', pants: '#4a4530', web: '#6f6645', boots: '#3a281b', legg: '#6d6447', helmet: '#373b29', skin: ['#c4977a', '#b58669', '#a67858', '#74503a'], hair: ['#3a2a1c', '#6b4a2b', '#2a2018', '#6e5230'] },
  axis: { tunic: '#53584f', tunic2: '#4a4f47', pants: '#484b44', web: '#1c1a18', boots: '#141312', legg: null, helmet: '#4d514c', skin: ['#c99e80', '#bb8f70', '#ad8262'], hair: ['#5a4630', '#2a2018', '#77592f', '#3a2a1c'] }
};
const HELM = 8.5; // altura del hueso del casco sobre el cuello
const cache = new Map();
function bodyParts(team, v, low) {
  const key = team + v + (low ? 'L' + low : ''); let P = cache.get(key); if (P) return P;
  LOW = low | 0; BODY = true; try { P = buildBody(team, v, key); } finally { LOW = BODY = false; }
  cache.set(key, P); return P;
}
function buildBody(team, v, key) {
  let P;
  const u = UNIF[team], h = hashS(team + v); // (sin el nivel de detalle: si no, el soldado cambiaba de tez y de uniforme al acercarse)
  const skin = u.skin[h % u.skin.length], hair = u.hair[(h >>> 3) % u.hair.length];
  const cloth = (h >> 6) & 1 ? u.tunic : u.tunic2, pants = u.pants, web = u.web, boots = u.boots;
  // variantes de equipo: aliados (0 raso, 1 red y bandolera, 2 sargento con prismáticos, 3 manta cruzada, 4 bufanda, 5 red);
  // eje (0 raso, 1 blusón mimetizado, 2 gorra de campaña, 3 ramas en el casco, 4 lona enrollada, 5 casco mimetizado y gafas)
  const ally = team === 'ally', smock = !ally && v === 1, camo = (base) => { const A = new THREE.Color(base), B = new THREE.Color('#5a4a30'), D = new THREE.Color('#39402a'), k = h % 11; return (c, x, y, z) => { const n = Math.sin(x * 0.75 + y * 0.42 + k) + Math.sin(z * 0.8 - y * 0.55 + k * 2) + Math.sin(y * 0.9 + x * 0.3 - z * 0.4); c.copy(n > 0.75 ? B : n < -0.65 ? D : A); }; };
  const cam = smock ? camo('#77745a') : null;
  const pelvis = [
    { g: Lathe([[0.01, 23.6], [6.0, 24.2], [7.2, 26.4], [7.7, 29], [7.4, 31.4], [0.01, 32]]), s: [0.7, 1, 1], c: pants },
    // faldón de la guerrera por debajo del cinturón
    { g: Cloth([[8.9, smock ? 23.6 : 25.4], [8.6, 26.6], [8.35, 28], [8.0, 30.5], [7.5, 32.4]], 20, 0.035, h % 7), s: [0.72, 1, 1], c: cloth, paint: cam, grad: (x, y) => 0.72 + Math.min(1, (32 - y) / 5) * 0.28 },
    { g: Box(11.2, 2.4, 17), t: [0, 32.6, 0], c: web },
    { g: Box(0.8, 2.4, 3), t: [5.8, 32.6, 0], c: team === 'ally' ? '#8a8060' : '#6a6a62' }
  ];
  // cartucheras en el cinturón
  for (const z of team === 'ally' ? [-6.5, -3, 3, 6.5] : [-5.5, -2.6, 2.6, 5.5]) pelvis.push({ g: Box(2.4, 4, 2.6), t: [5.6, 31.6, z], c: team === 'ally' ? web : '#121110' });
  if (team === 'ally') pelvis.push({ g: Cyl(2.3, 2.3, 6, 10), t: [-1, 28.5, -8.6], c: '#4d5236' }); // cantimplora
  else { pelvis.push({ g: Cyl(2.6, 2.6, 9, 12), r: [0, 0, 0.2], t: [-6, 26, 3], c: '#4f5642' }); pelvis.push({ g: Box(3, 6, 7), t: [-5.5, 28, -6], c: '#5a5a48' }); }
  const torso = [
    // tronco: cintura, pecho ancho y caída de hombros
    { g: Cloth([[0.01, -1], [7.0, -1], [7.5, 2], [8.1, 6], [8.9, 10], [9.4, 13.5], [9.3, 16.5], [8.5, 19], [6.6, 21], [3.6, 22.6], [0.01, 22.9]], 22, 0.028, h % 5), s: [0.63, 1, 0.92], c: cloth, paint: cam, grad: (x, y, z) => (0.7 + 0.3 * Math.min(1, Math.max(0, y + 1) / 5)) * (1 - 0.3 * Math.max(0, Math.min(1, (Math.abs(z) - 6.6) / 2)) * (y < 16 ? 1 : 0)) },
    { g: Sph(2.9, 12, 9), s: [1, 0.85, 1.25], t: [-0.1, 19.1, -6.9], c: cloth, paint: cam },
    { g: Sph(2.9, 12, 9), s: [1, 0.85, 1.25], t: [-0.1, 19.1, 6.9], c: cloth, paint: cam },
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
  const band = (z0, y0, z1, y1, w, c, fx = 5.9, bx = -5.7) => torso.push({ ...Strap([fx, y0, z0], [fx - 0.5, y1, z1], w, 1.1), c }, { ...Strap([bx, y0, z0], [bx, y1, z1], w, 1.1), c });
  if (ally) {
    if (v === 1 || v === 5) { band(6, 19, -6.4, 3, 2.2, '#77704e'); for (let i = 0; i < 5; i++) torso.push({ g: Box(1.5, 2.5, 2.5), r: [0.66, 0, 0], t: [6.1, 16.4 - i * 2.7, 4 - i * 2.1], c: '#6d6646' }); } // bandolera de tela con cartuchos
    if (v === 2) { for (const s of [-1, 1]) torso.push({ g: Cyl(1.15, 1.35, 4, 10), t: [7.3, 9.4, s * 1.5], c: '#1d1c1a', m: HARD }, { ...Strap([6.4, 11, s * 1.6], [3.2, 21, s * 4], 0.6, 0.35), c: '#2a2018' }); }
    if (v === 3) torso.push({ g: new THREE.TorusGeometry(10.6, 1.9, lo(8, 5), lo(24, 10)), s: [0.66, 1.1, 1], r: [0.68, 0, 0], t: [0, 11, 0], c: '#5d5a42' }); // manta en bandolera
    if (v === 4) torso.push({ g: new THREE.TorusGeometry(3.5, 1.5, lo(8, 5), lo(18, 8)), r: [RX, 0, -0.2], t: [0.5, 22.9, 0], c: '#6e6a58' }, { g: Box(1, 6, 3), r: [0.1, 0, 0.12], t: [5.7, 18.6, 1.2], c: '#66624f' });
  } else {
    torso.push({ g: Cyl(0.42, 0.42, 0.5, 6), r: [0, 0, RX], t: [6.2, 16.6, 0], c: '#5f625b', fine: 1 }, { g: Cyl(0.42, 0.42, 0.5, 6), r: [0, 0, RX], t: [6.3, 11, 0], c: '#5f625b', fine: 1 }, { g: Cyl(0.42, 0.42, 0.5, 6), r: [0, 0, RX], t: [6.2, 6, 0], c: '#5f625b', fine: 1 });
    if (v === 4) torso.push({ g: new THREE.TorusGeometry(10.6, 1.8, lo(8, 5), lo(24, 10)), s: [0.66, 1.1, 1], r: [-0.68, 0, 0], t: [0, 11, 0], c: '#5b5f48', paint: camo('#686a50') });
    if (v === 3 || v === 0) band(-5.6, 19, 6, 4, 1.1, '#4a4a3c');
  }
  const H = new THREE.Color(hair), HK = new THREE.Color(skin).multiplyScalar(0.42), LP = new THREE.Color(skin).lerp(new THREE.Color('#8a3f36'), 0.5).multiplyScalar(0.62), ST = new THREE.Color(skin).lerp(H, 0.6).multiplyScalar(0.5), stub = 0.45 + ((h >>> 4) % 4) * 0.18;
  const face = (c, x, y, z) => { const az = Math.abs(z);
    if (x > 0.6) {
      c.r *= 1 + 0.1 * G2(y - 5, az - 2.9, 1.4, 1.3); // mejillas
      const beard = Math.max(0, Math.min(1, (3.9 - y) / 1.2)) * (1 - G2(y - 2.1, z, 0.75, 1.7)); c.lerp(ST, beard * stub);
      if (!LOW) c.lerp(LP, 0.85 * G2(y - 2.1, z, 0.62, 1.55)); if (!LOW && Math.abs(y - 2.12) < 0.12 && az < 1.7) c.multiplyScalar(0.45); // labios y su línea
      c.lerp(HK, (LOW ? 0.5 : 1) * G2(y - 6.95, az - 2.2, 0.8, 1.2)); if (!LOW) c.lerp(HK, 0.6 * G2(y - 3.55, az - 0.7, 0.35, 0.6)); // cuencas y ventanas de la nariz
      if (!LOW) { c.multiplyScalar(1 - 0.2 * G2(y - 2.9 - (2.0 - az) * 0.9, az - 2.0, 0.34, 0.9)); c.multiplyScalar(1 - 0.16 * G2(y - 4.0, az - 3.9, 1.3, 0.8)); c.multiplyScalar(1 - 0.22 * G2(y - 6.0, az - 2.2, 0.28, 1.1)); c.r *= 1 + 0.09 * G2(y - 4.3, z, 0.8, 1.0); } // surco de la nariz a la boca, pómulos, ojeras y punta de la nariz
      if (y > 7.65 && y < 8.5 && az > 0.7 && az < 3.7) c.copy(H).multiplyScalar(0.7);
    } else if (y > 5.4 + Math.max(0, x + 1) * 0.6 || (y > 3.6 && x < -2.2)) c.copy(H);
    // sombra bajo cejas, pómulos y mandíbula, y algo de polvo y tizne de la batalla
    c.multiplyScalar(0.7 * (1 - 0.22 * Math.max(0, Math.min(1, (az - 3.1) / 1.8)) * (y < 5 ? 1 : 0.4)) * (1 - 0.2 * Math.max(0, Math.sin(x * 1.3 + h % 9) * Math.sin(y * 1.1 + h % 5) * Math.sin(z * 0.9 + h % 7))));
    if (y < 0.4) c.multiplyScalar(0.7); if (y > 8.4) c.multiplyScalar(0.6);
  };
  const strap = team === 'ally' ? '#6c6248' : '#1a1816';
  const helm = [], cap = !ally && v === 2;
  const head = [{ g: headGeo(h >>> 5), c: skin, m: SKIN, paint: face }];
  for (const s of [-1, 1]) {
    head.push({ g: Sph(1.45, 9, 7), s: [0.62, 1.1, 0.42], r: [0, s * -0.35, 0], t: [-0.5, 5.7, s * 5.35], c: shade(skin, 0.9), m: SKIN, fine: 1 });
    head.push({ g: Sph(0.84, 10, 8), t: [4.42, 6.95, s * 2.2], c: '#7d756b', m: SKIN, fine: 1 }, { g: Sph(0.4, 8, 6), s: [0.5, 1, 1], t: [5.12, 6.88, s * 2.16], c: (h >>> 7) % 3 ? '#1d140e' : '#31404a', m: SKIN, fine: 1 });
    head.push({ g: Sph(1.0, 10, 6), s: [1, 0.6, 1.2], r: [0, 0, -0.2], t: [4.42, 7.36, s * 2.24], c: shade(skin, 0.5), m: SKIN, fine: 1 }); // párpado
    // barboquejo pegado a la mandíbula
    if (!cap) helm.push({ ...Strap([0.9, 9, s * 5.7], [1.5, 2.6, s * 4.95], 0.7, 0.35), c: strap }, { ...Strap([1.5, 2.7, s * 4.95], [3.0, -0.95, s * 0.3], 0.7, 0.35), c: strap });
  }
  head.push({ g: new THREE.SphereGeometry(1, lo(14, 6), lo(6, 3), 0, TAU, 0, 1.12), s: [6.5, 7.35, 5.45], t: [-0.4, 6.5, 0], c: shade(hair, 0.7) }); // coronilla: se ve si pierde el casco
  // casco o gorra (en su propio hueso: puede salir despedido)
  if (cap) helm.push({ g: Lathe([[6.4, 8.2], [6.75, 9.2], [6.7, 11.6], [6.2, 13.4], [4.4, 14.5], [0.01, 14.8]], 18), s: [1.03, 1, 0.9], c: u.tunic }, { g: Lathe([[6.75, 8.3], [7.0, 9], [6.95, 11.2], [6.6, 11.4]], 18), s: [1.03, 1, 0.9], c: shade(u.tunic, 0.8) }, { g: Cyl(4.6, 4.8, 0.5, 14), s: [1, 1, 1.05], r: [0, 0, -0.2], t: [5.4, 8.5, 0], c: shade(u.tunic, 0.7) });
  else {
    const cover = !ally && (v === 1 || v === 5); helm.push({ g: helmetGeo(ally ? 'm1' : 'ger'), t: [0, 9.95, 0], c: u.helmet, m: cover ? SOFT : HARD, paint: cover ? camo('#77745a') : null });
    // forro: por dentro se ve cuando rueda por el suelo
    const lin = helmetGeo(ally ? 'm1' : 'ger'), ia = lin.index.array; for (let i = 0; i < ia.length; i += 3) { const a = ia[i]; ia[i] = ia[i + 1]; ia[i + 1] = a; } const na = lin.attributes.normal.array; for (let i = 0; i < na.length; i++) na[i] = -na[i];
    helm.push({ g: lin, s: [0.965, 0.965, 0.965], t: [0, 9.95, 0], c: '#2b2418', fine: 1 });
    if (ally && (v === 1 || v === 5 || v === 2)) { // red de camuflaje con tiras
      helm.push({ g: new THREE.TorusGeometry(8.15, 0.42, lo(6, 4), lo(26, 10)), r: [RX, 0, 0], t: [0, 11, 0], c: '#4f523a' });
      if (v !== 2) for (let i = 0; i < 16; i++) { const a = i * 2.4, e = 0.25 + (i * 0.618 % 1) * 1.05; helm.push({ g: Box(0.5, 2.6, 1.3), r: [i, a, 0.5], t: [Math.cos(a) * Math.cos(e) * 8.3, 10 + Math.sin(e) * 7.9, Math.sin(a) * Math.cos(e) * 8.3], c: i % 2 ? '#5d5f3c' : '#4a4029', fine: 1 }); }
    }
    if (!ally && v === 3) { helm.push({ g: new THREE.TorusGeometry(8.1, 0.35, lo(6, 4), lo(26, 10)), r: [RX, 0, 0], t: [0, 11.2, 0], c: '#2c2a24' }); // ramitas sujetas con una goma
      for (let i = 0; i < 26; i++) { const a = i * 2.39996, w = 0.8 + (i * 0.37 % 1) * 0.6, e = 0.12 + (i * 0.618 % 1) * 0.95, n = new THREE.Vector3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)), d = new THREE.Vector3(Math.sin(i * 1.7), 0.5 + Math.cos(i * 2.3), Math.cos(i * 1.1)); d.addScaledVector(n, 0.45 - d.dot(n)).normalize(); // hoja casi pegada al casco
        helm.push({ g: new THREE.ConeGeometry(1.25 * w, 4.4 * w, 4), s: [1, 1, 0.3], q: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d), t: [n.x * 8.4, 10.6 + n.y * 7.6, n.z * 8.4], c: ['#39431f', '#465028', '#4c472a'][i % 3] }); } }
    if (!ally && v === 5) { helm.push({ g: new THREE.TorusGeometry(8.0, 0.5, lo(6, 4), lo(26, 10)), r: [RX, 0, 0], t: [0, 12, 0], c: '#26231e' }); for (const s of [-1, 1]) helm.push({ g: Cyl(1.9, 1.9, 1, 12), r: [0, 0, RX], t: [8.0, 12.2, s * 2.1], c: '#26231e' }, { g: Cyl(1.45, 1.45, 1.1, 12), r: [0, 0, RX], t: [8.15, 12.2, s * 2.1], c: '#6f7a78', m: HARD, fine: 1 }); } // gafas
  }
  const thigh = [{ g: Cloth([[0.01, -15.4], [2.9, -15], [3.2, -12], [3.7, -6], [4.25, -1.5], [3.9, 1], [0.01, 1.8]], 16, 0.05, 1), c: pants, grad: (x, y, z) => 0.86 + 0.14 * Math.min(1, -y / 8) }];
  const shin = [{ g: Cloth(ally ? [[0.01, -7], [3.2, -6.6], [3.75, -5.2], [3.5, -3.6], [3.2, -2], [3.0, 0.5], [0.01, 1.3]] : [[0.01, -5], [3.3, -4.6], [3.7, -3], [3.3, -1.6], [3.0, 0.5], [0.01, 1.3]], 16, 0.06, 3), c: pants }];
  if (ally) { shin.push({ g: Lathe([[2.55, -13], [2.6, -11], [2.95, -8.5], [3.2, -6], [3.0, -5.4]], 14), c: u.legg }); for (let i = 0; i < 4; i++) shin.push({ g: Box(0.5, 0.45, 1.5), t: [2.5 + i * 0.12, -11.4 + i * 1.6, 1.4], c: '#3a3222', fine: 1 }); } // polainas con sus cordones
  else shin.push({ g: Lathe([[2.5, -13], [2.6, -11.4], [3.0, -8.5], [3.35, -5], [3.5, -3.4], [3.2, -3.3]], 14), c: boots, m: HARD });
  // bota (en su propio hueso: el tobillo dobla): empeine, puntera redonda, talón, tacón y suela
  const foot = [
    { g: Cap(2.35, 4.4, 5, 12), r: [0, 0, RX], t: [2.1, -0.5, 0], c: boots, m: HARD }, { g: Sph(2.6, 12, 9), s: [1.15, 0.76, 1], t: [5.3, -0.8, 0], c: boots, m: HARD },
    { g: Cyl(2.65, 2.7, 3.4, 12), t: [0.1, 0.6, 0], c: boots, m: HARD }, { g: Box(9.6, 0.8, 4.9), t: [2.6, -2.4, 0], c: shade(boots, 0.5) }, { g: Box(3, 0.9, 4.6), t: [-0.7, -2.6, 0], c: shade(boots, 0.4) }
  ];
  if (ally) foot.push({ g: Box(3.4, 0.6, 5.2), t: [0.9, -2.0, 0], c: '#4a3c28', fine: 1 });
  const upper = [{ g: Cloth([[0.01, -12.4], [2.2, -11.6], [2.4, -8], [2.65, -3], [2.7, -0.6], [2.35, 0.9], [1.5, 1.8], [0.01, 2.2]], 16, 0.06, 2), c: cloth, paint: cam }];
  // galones: sargento aliado en las dos mangas; cabo del eje, un ángulo sencillo
  const chev = ally ? (v === 2 ? 3 : v === 0 ? 1 : 0) : v === 5 ? 1 : 0;
  for (const s of chev ? [-1, 1] : []) for (let i = 0; i < chev; i++) for (const d of [-1, 1]) upper.push({ g: Box(1.9, 0.5, 0.35), r: [0, 0, d * -0.55], t: [d * 0.75, -3.4 - i * 0.95, s * 2.75], c: ally ? '#a39a72' : '#a9aca0', fine: 1 });
  const fore = [
    { g: Cloth([[0.01, -10.6], [1.85, -10], [2.15, -6], [2.45, -2], [2.35, 0.5], [0.01, 1.3]], 16, 0.075, 5), c: cloth, paint: cam },
    { g: Cyl(2.2, 2.3, 1.6, 10), t: [0, -10, 0], c: shade(cloth, 0.85) },
    // mano: palma, cuatro dedos doblados y pulgar
    { g: Box(3.3, 3.7, 1.7), t: [0.4, -12.2, 0], c: skin, m: SKIN },
    ...[0, 1, 2, 3].map(i => ({ g: Cap(0.47, 1.7, 3, 7), r: [0.35, 0, 0.12], t: [-0.85 + i * 0.86, -14.3 + Math.abs(i - 1.6) * 0.16, -0.25], c: shade(skin, 0.93), m: SKIN, fine: 1 })),
    { g: Cap(0.55, 2.0, 3, 7), r: [0, 0, 0.75], t: [2.2, -12.2, 0.5], c: skin, m: SKIN, fine: 1 }
  ];
  const hg = mergeParts(head); hg.scale(0.8, 0.8, 0.8); hg.translate(0, 0.5, 0);
  const hm = mergeParts(helm); hm.scale(0.8, 0.8, 0.8); hm.translate(0, 0.5 - HELM, 0);
  P = { pelvis: mergeParts(pelvis), torso: mergeParts(torso), head: hg, helm: hm, foot: mergeParts(foot), thigh: mergeParts(thigh), shin: mergeParts(shin), upper: mergeParts(upper), fore: mergeParts(fore) };
  return P;
}

// armas en tercera persona (espacio del arma: cañón hacia +x, empuñadura en el origen)
const GUNS = {};
export function gunModel(kind) {
  if (GUNS[kind]) return GUNS[kind];
  const wd = '#4c3423', wd2 = '#3f2a1a', sling = '#4a3d29', mt = '#232427', mt2 = '#2f3135';
  let parts, grips, tip, bolt = null;
  if (kind === 'kar98' || kind === 'garand' || kind === 'spring') {
    const L = kind === 'garand' ? 0.96 : 1;
    parts = [
      { g: Box(26 * L, 2.6, 2.2), t: [6, 0.4, 0], c: wd }, { g: Box(11, 3.6, 2.4), r: [0, 0, 0.2], t: [-11, -0.8, 0], c: wd },
      { g: Box(4, 5.4, 2.4), r: [0, 0, 0.2], t: [-17.5, -2, 0], c: wd2 },
      { g: Cyl(0.6, 0.6, 36 * L, 8), r: [0, 0, RX], t: [14, 1.9, 0], c: mt }, { g: Box(9, 2, 2), t: [1, 2.2, 0], c: mt2 },
      { g: Box(0.6, 1.6, 0.6), t: [30.5 * L, 2.8, 0], c: mt }
    ];
    parts.push({ ...Strap([20 * L, -1, 0], [4, -4.6, 0], 0.9, 0.35), c: sling }, { ...Strap([4, -4.6, 0], [-13, -3.6, 0], 0.9, 0.35), c: sling });
    if (kind === 'spring') parts.push({ g: Cyl(0.9, 0.9, 13, 8), r: [0, 0, RX], t: [1, 5, 0], c: mt }, { g: Box(1, 2, 1), t: [-2, 3.8, 0], c: mt2 }, { g: Box(1, 2, 1), t: [4, 3.8, 0], c: mt2 });
    if (kind !== 'garand') parts.push({ g: Cyl(0.35, 0.35, 3, 6), r: [RX, 0, 0], t: [-1.5, 2.6, 1.8], c: mt }, { g: Sph(0.8, 6, 5), t: [-1.5, 2.6, 3.4], c: mt });
    else parts.push({ g: Box(2.4, 1.6, 1.6), t: [-2, 3.4, 0], c: mt2 });
    grips = { r: [-3, -1, 0], l: [12, -0.2, 0] }; tip = [32 * L, 1.9, 0]; if (kind !== 'garand') bolt = [-1.5, 2.4, 3];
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
  return (GUNS[kind] = { geo, grips: { r: S(grips.r), l: S(grips.l) }, tip: S(tip), bolt: bolt && S(bolt) });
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

// pierna de dos huesos con rodilla hacia delante; el pie acaba con la inclinación pedida (pt: + punta arriba)
const LT = 13.5, LS = 12.2, ANK = 2.95; // muslo, espinilla y altura del tobillo sobre la suela
const _feet = [{ x: 0, y: 0, z: 0, p: 0 }, { x: 0, y: 0, z: 0, p: 0 }], _bx = new THREE.Vector3(), _by = new THREE.Vector3(), _bz = new THREE.Vector3();
function legIK(hip, knee, ank, x, y, z, hz, pt, out) {
  _v.set(x, y - 28, z - hz); const L = Math.min(LT + LS - 0.05, Math.max(4, _v.length())); _v.normalize();
  const ca = (LT * LT + L * L - LS * LS) / (2 * LT * L), sa = Math.sqrt(Math.max(0, 1 - ca * ca)), ck = (LT * LT + LS * LS - L * L) / (2 * LT * LS);
  _v2.set(1, 0, out); _v2.addScaledVector(_v, -_v2.dot(_v)).normalize(); // hacia dónde dobla la rodilla
  _by.copy(_v).multiplyScalar(-ca).addScaledVector(_v2, -sa); _bz.crossVectors(_v, _v2); _bx.crossVectors(_by, _bz);
  hip.quaternion.setFromRotationMatrix(_m.makeBasis(_bx, _by, _bz));
  const kz = -(Math.PI - Math.acos(Math.max(-1, Math.min(1, ck)))); knee.rotation.set(0, 0, kz);
  ank.rotation.set(0, 0, pt - (Math.atan2(-_by.x, _by.y) + kz));
}

// detalle de tela: variación de tono y trama fina sobre el color por vértice (programa compartido)
function clothDetail(mat) {
  mat.customProgramCacheKey = () => 'cloth6';
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCP; varying float vGun, vSkin;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCP = position; vGun = skinIndex.y / 255.0; vSkin = skinIndex.z / 255.0;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vCP; varying float vGun, vSkin; vec3 cloG = vec3(0.0);
      float cH(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
      // ruido de valor con su gradiente exacto (yzw): un solo cálculo da el tono y el relieve
      vec4 cN(vec3 p) { vec3 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f), du = 6.0 * f * (1.0 - f);
        float a = cH(i), b = cH(i + vec3(1,0,0)), c = cH(i + vec3(0,1,0)), d = cH(i + vec3(1,1,0)), e = cH(i + vec3(0,0,1)), g = cH(i + vec3(1,0,1)), h = cH(i + vec3(0,1,1)), k = cH(i + vec3(1,1,1));
        float k1 = b - a, k2 = c - a, k3 = e - a, k4 = a - b - c + d, k5 = a - c - e + h, k6 = a - b - e + g, k7 = -a + b + c - d + e - g - h + k;
        return vec4(a + k1 * u.x + k2 * u.y + k3 * u.z + k4 * u.x * u.y + k5 * u.y * u.z + k6 * u.z * u.x + k7 * u.x * u.y * u.z,
          du * vec3(k1 + k4 * u.y + k6 * u.z + k7 * u.y * u.z, k2 + k5 * u.z + k4 * u.x + k7 * u.z * u.x, k3 + k6 * u.x + k5 * u.y + k7 * u.x * u.y)); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { float tz = length(vViewPosition), hard = max(vGun, vSkin), n = 0.5, weave = 0.0;
        // piel, metal y todo lo lejano no llevan trama: se ahorran los dos ruidos
        if (hard < 0.9 && tz < 30.0) { vec4 n1 = cN(vCP * vec3(0.4, 0.26, 0.4)), n2 = vec4(0.5, 0.0, 0.0, 0.0); if (tz < 14.0) n2 = mix(cN(vCP * 1.1 + 7.0), n2, smoothstep(9.0, 14.0, tz)); // el grano fino, solo de cerca
          float nr = 1.0 - smoothstep(8.0, 22.0, tz); n = mix(n1.x * 0.6 + n2.x * 0.4, 0.5, smoothstep(20.0, 30.0, tz));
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
    this.head = piv(this.spine, 0, 24, 0); parts.push(['head', this.head]); this.helm = piv(this.head, 0, HELM, 0); parts.push(['helm', this.helm]);
    this.hipL = piv(body, 0, 28, -4.4); this.hipR = piv(body, 0, 28, 4.4);
    this.kneeL = piv(this.hipL, 0, -13.5, 0); this.kneeR = piv(this.hipR, 0, -13.5, 0);
    this.ankL = piv(this.kneeL, 0, -LS, 0); this.ankR = piv(this.kneeR, 0, -LS, 0);
    for (const [a, b, c] of [[this.hipL, this.kneeL, this.ankL], [this.hipR, this.kneeR, this.ankR]]) parts.push(['thigh', a], ['shin', b], ['foot', c]);
    this.shL = piv(this.spine, 0, 19.2, -9.1); this.shR = piv(this.spine, 0, 19.2, 9.1);
    this.elL = piv(this.shL, 0, -UA, 0); this.elR = piv(this.shR, 0, -UA, 0);
    for (const [a, b] of [[this.shL, this.elL], [this.shR, this.elR]]) parts.push(['upper', a], ['fore', b]);
    // el arma es un hueso más (colgado del torso): cuerpo y arma se dibujan juntos, en 1 llamada en vez de 2
    const gm = gunModel(this.weapon); this.gunInfo = gm;
    this.gun = new THREE.Bone(); this.spine.add(this.gun); parts.push(['gun', this.gun]);
    const bones = [bodyB, this.spine, this.head, this.hipL, this.hipR, this.kneeL, this.kneeR, this.shL, this.shR, this.elL, this.elR, this.gun, this.helm, this.ankL, this.ankR];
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
    this.yaw = 0; this.walk = (o.seed || 0) * 0.37 % 1; this.spd = 0; this.mx = this.mz = 0; this.aimK = 0; this.crouchK = 0; this.kneelK = 0; this.turnK = 0; this.seed = (o.seed || 0) * 1.37;
    this.recoil = 0; this.reloadK = 0; this.throwT = -1; this.boltT = 9; this.flx = this.flz = 0; this.by = 0; this.hy = 0; this.rag = null; this.sx = this.sy = this.sz = 0;
    scene.add(g);
  }
  // s: {x,y,z, yaw, pitch, vx, vz, crouch, aim, reload, dead, hit, world, t, alert}
  update(dt, s) {
    if (this.rag) { this.rag.update(dt); return; }
    if (s.dead) { this.showGun(false); if (this.flash) this.flash.visible = false; this.rag = new Ragdoll(this, s.world, s.hit || { x: -Math.cos(this.yaw), z: -Math.sin(this.yaw), zone: 'body' }, this.wvx || 0, this.wvz || 0, U); this.rag.update(dt); return; }
    const g = this.g, k = (r) => 1 - Math.exp(-dt * r); g.position.set(s.x, s.y, s.z); this.wvx = s.vx || 0; this.wvz = s.vz || 0;
    const dy = (((s.yaw - this.yaw + Math.PI) % TAU + TAU) % TAU - Math.PI) * k(10); this.yaw += dy; g.rotation.y = -this.yaw;
    const c = Math.cos(this.yaw), sn = Math.sin(this.yaw), k8 = k(8);
    // velocidad en el espacio del cuerpo: de frente (mx) y de lado (mz)
    this.mx += (this.wvx * c + this.wvz * sn - this.mx) * k8; this.mz += (-this.wvx * sn + this.wvz * c - this.mz) * k8;
    const spd = this.spd = Math.hypot(this.mx, this.mz), amp = Math.min(1, spd / 1.3), run = Math.max(0, Math.min(1, (spd - 2.8) / 1.6));
    this.crouchK += ((s.crouch ? 1 : 0) - this.crouchK) * k8; this.aimK += ((s.aim ? 1 : 0) - this.aimK) * k(9); this.reloadK += ((s.reload ? 1 : 0) - this.reloadK) * k(7);
    this.turnK += (Math.min(1, Math.abs(dy) / Math.max(dt, 1e-3) / 2.2) * (1 - amp) - this.turnK) * k(9); this.recoil *= Math.exp(-dt * 14); this.boltT += dt;
    const fd = Math.exp(-dt * 7); this.flx *= fd; this.flz *= fd;
    const ck = this.crouchK, aim = this.aimK, pitch = s.pitch || 0, breath = Math.sin(s.t * 1.7 + this.seed), sway = Math.sin(s.t * 0.55 + this.seed) * (1 - amp) * (1 - ck);
    // agachado y quieto, rodilla en tierra; agachado y andando, encorvado
    this.kneelK += (ck * (1 - Math.min(1, spd / 0.7)) - this.kneelK) * k(9); const kn = this.kneelK, cw = Math.max(0, ck - kn);
    // ---- piernas: cada pie sigue su huella (apoyo quieto en el suelo y vuelta por el aire) y la pierna se resuelve con IK ----
    const uz = spd > 0.05 ? this.mz / spd : 0, cyc = (0.8 + 0.4 * spd) * (1 - 0.4 * Math.abs(uz)), stance = 0.6 - run * 0.24, half = Math.min(13.5, cyc * stance / U / 2) * (1 - cw * 0.15), ux = spd > 0.05 ? this.mx / spd : 1;
    this.walk = (this.walk + (spd / cyc + this.turnK * 1.5) * dt) % 1;
    const step = Math.max(amp, this.turnK * 0.5), hip = 28; let top = 99, sw = 0;
    for (let i = 0; i < 2; i++) {
      const f = _feet[i], sd = i ? 1 : -1, p = (this.walk + i * 0.5) % 1; let off, up = 0, pt = 0;
      if (p < stance) { const t = p / stance; off = 1 - 2 * t; pt = (t < 0.18 ? 0.32 * (1 - t / 0.18) : t > 0.62 ? -(t - 0.62) / 0.38 * (0.75 + run * 0.35) : 0); if (pt < 0) up = -pt * 4.2; }
      else { const t = (p - stance) / (1 - stance), e = t * t * (3 - 2 * t); off = -1 + 2 * e; up = Math.sin(t * Math.PI) * (3 + run * 9) + (1 - t) * 3.2 * (1 + run); pt = -(0.75 + run * 0.7) * (1 - e) + 0.32 * e; }
      if (!i) sw = off;
      const fw = ux < -0.2 ? 0.25 : Math.abs(ux); pt *= amp * fw; up *= step; // de espaldas o de lado, el pie va plano
      const sx = (i ? -2 - 3 * aim : 1.5 + 3.5 * aim) * (1 - amp), sz = sd * (5.3 - amp * 2.2 + aim * (1 - amp) * 0.7);
      let x = sx + off * half * ux * amp - run * 1.5, z = sz + off * half * uz * amp, y = ANK + up;
      if (kn > 0.001) { x += ((i ? -12 : 9.5) - x) * kn; z += (sd * 5.6 - z) * kn; y += ((i ? 4.6 : ANK) - y) * kn; pt += ((i ? -1.25 : 0) - pt) * kn; }
      f.x = x; f.y = y; f.z = z; f.p = pt;
      if (p < stance || amp < 0.3) top = Math.min(top, y + Math.sqrt(Math.max(60, 650 - x * x - (z - sd * 4.4) ** 2))); // hasta dónde deja subir la cadera la pierna de apoyo
    }
    // altura de la cadera: la que permite la pierna de apoyo, menos lo que se agacha
    const want = Math.min(hip - 0.4, top) - 12 * kn - 6.5 * cw - run * 0.8 - hip; this.by += (want - this.by) * k(kn > 0.05 ? 16 : 22); const by = this.by, b = this.body;
    const sideX = sway * 0.9 + sw * uz * 0.4; b.position.set(0, by, sideX); b.rotation.set(0, 0, 0);
    legIK(this.hipL, this.kneeL, this.ankL, _feet[0].x, _feet[0].y - by, _feet[0].z - sideX, -4.4, _feet[0].p, -0.12 - kn * 0.15);
    legIK(this.hipR, this.kneeR, this.ankR, _feet[1].x, _feet[1].y - by, _feet[1].z - sideX, 4.4, _feet[1].p, 0.14);
    // ---- tronco y cabeza ----
    const thr = this.throwT >= 0 ? Math.min(1, this.throwT / 0.8) : -1, tw = thr < 0 ? 0 : thr < 0.5 ? -0.75 * Math.sin(thr * Math.PI) : -0.75 + 1.25 * Math.min(1, (thr - 0.5) / 0.22) - 0.5 * Math.max(0, (thr - 0.72) / 0.28);
    const kk = k(14), fwd = Math.max(-0.4, ux) * amp;
    const tx = this.flz * 0.3 + this.mz * 0.022 - sway * 0.02, ty = sw * 0.13 * amp * fwd * (1 - aim * 0.7) - aim * 0.32 + tw + this.flz * 0.35, tz = -0.03 - fwd * 0.05 - run * 0.2 * (1 - aim * 0.5) - aim * 0.09 - kn * 0.12 - cw * 0.5 + breath * 0.018 + pitch * 0.45 * aim + this.recoil * 0.07 - this.flx * 0.42 - this.reloadK * 0.1 + (thr >= 0 ? Math.cos(thr * Math.PI) * 0.18 : 0);
    this.sx += (tx - this.sx) * kk; this.sy += (ty - this.sy) * kk; this.sz += (tz - this.sz) * kk; this.spine.rotation.set(this.sx, this.sy, this.sz);
    // la cabeza se queda mirando al frente aunque el tronco gire; al apuntar, la mejilla baja a la culata
    let look = 0; if (!s.alert && spd < 0.25) look = Math.sin(s.t * 0.37 + this.seed) * 0.5 + Math.sin(s.t * 0.13 + this.seed * 2) * 0.25; this.hy += (look - this.hy) * k(4);
    this.head.rotation.set(-this.sx * 0.7 + aim * 0.13 * (1 - this.reloadK), -this.sy + this.hy, -this.sz * 0.8 + pitch * (0.35 + 0.45 * aim) - aim * 0.05 - this.reloadK * 0.28);
    // ---- arma y brazos (IK) ----
    const gi = this.gunInfo; this.showGun(true); this.placeGun(aim * (thr >= 0 ? 0 : 1), pitch, run * (1 - aim), sw * amp);
    if (thr >= 0) { this.throwT += dt; this.throwPose(); this.ikArm(this.shL, this.elL, gi.grips.l, _pL); if (this.throwT > 1.0) this.throwT = -1; }
    else {
      // cerrojo: tras cada disparo, la mano derecha lo abre y lo cierra
      const bt = this.boltT, B = gi.bolt; let r = gi.grips.r;
      if (B && bt > 0.28 && bt < 1.12) { const e = Math.min(1, (bt - 0.28) / 0.16, (1.12 - bt) / 0.16), pl = Math.max(0, Math.sin((bt - 0.44) / 0.52 * Math.PI)) * (bt > 0.44 && bt < 0.96 ? 1 : 0); _gl[0] = r[0] + (B[0] - pl * 4.5 - r[0]) * e; _gl[1] = r[1] + (B[1] + 0.6 - r[1]) * e; _gl[2] = r[2] + (B[2] - r[2]) * e; r = _gl; }
      this.ikArm(this.shR, this.elR, r, _pR);
      if (this.reloadK > 0.05) { // recarga: la mano izquierda va de la cartuchera al arma
        const q = (s.t * 0.75 + this.seed) % 1, e = q < 0.35 ? 0 : q < 0.55 ? (q - 0.35) / 0.2 : q < 0.85 ? 1 : 1 - (q - 0.85) / 0.15, w = this.reloadK, m = e * e * (3 - 2 * e);
        this.gun.updateMatrix(); _rl.set(gi.grips.l[0] * 0.35, gi.grips.l[1] - 2.2, 0).applyMatrix4(this.gun.matrix); _rl.lerp(_pouch, 1 - m); _v3.set(...gi.grips.l).applyMatrix4(this.gun.matrix); _rl.lerp(_v3, 1 - w); ik(this.shL, this.elL, _rl, _pL);
      } else this.ikArm(this.shL, this.elL, gi.grips.l, _pL);
    }
    if (this.flash) { this.flash.visible = this.flashT > 0; this.flashT -= dt; if (this.flash.visible) this.flash.material.rotation = Math.random() * 6; }
  }
  // le han dado: el cuerpo cede hacia donde iba la bala (dirección en el mundo)
  flinch(x, z, k = 1) { const c = Math.cos(this.yaw), s = Math.sin(this.yaw); this.flx = (x * c + z * s) * k; this.flz = (-x * s + z * c) * k; }
  // posición del arma en el espacio de la columna: apuntando (al hombro) o baja
  // el arma forma parte de la malla del cuerpo: se oculta encogiendo su hueso
  showGun(v) { if (v !== this.gunShown) { this.gunShown = v; this.gun.scale.setScalar(v ? 1 : 1e-4); } }
  placeGun(aim, pitch, run, sw) {
    const gun = this.gun, a = 1 - aim, r = run, w = 1 - r, rk = this.reloadK;
    // baja y cruzada hacia la izquierda; corriendo, en alto delante del pecho y al compás del paso
    const lx = _lowP.x * w + 7.5 * r, ly = _lowP.y * w + (8.5 + Math.abs(sw) * 0.8) * r, lz = _lowP.z * w + (5 + sw * 1.2) * r;
    gun.position.set(lx + (_aimP.x - lx) * aim - this.recoil * 1.8, ly + (_aimP.y - ly) * aim - rk * 4 * aim, lz + (_aimP.z - lz) * aim);
    // el arma compensa el giro y la inclinación del tronco para apuntar al blanco
    const sp = this.spine.rotation, bc = this.gunInfo.bolt && this.boltT < 1.12 ? Math.sin(Math.max(0, this.boltT - 0.2) / 0.92 * Math.PI) : 0;
    gun.rotation.set(-rk * 0.45 - bc * 0.12, -sp.y * aim + a * (0.55 * w + (0.95 + sw * 0.08) * r) + rk * 0.25, a * (-0.5 * w + 0.5 * r) + aim * (pitch - sp.z) + this.recoil * 0.12 + rk * 0.35 * aim + bc * 0.05);
    if (this.weapon === 'mg42') gun.position.y -= 2;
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
    const dir = _v.set(-0.6 + (t > 0.55 ? 1.8 * (t - 0.55) / 0.45 : 0), t < 0.55 ? 1 : 0.6, 0.35).normalize();
    this.shR.quaternion.setFromUnitVectors(DOWN, dir);
    this.elR.quaternion.setFromAxisAngle(_z, back * 1.5);
  }
  fire() {
    this.recoil = 1; this.flashT = 0.05; this.boltT = 0;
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
const _rl = new THREE.Vector3(), _pouch = new THREE.Vector3(7, 2.5, -4);
const _lowP = new THREE.Vector3(6, 5.5, 5.5), _aimP = new THREE.Vector3(4, 15.5, 7.5);
let _fm = null;
export function _flashMat() {
  if (_fm) return _fm;
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,240,200,1)'); g.addColorStop(0.3, 'rgba(255,180,80,0.7)'); g.addColorStop(1, 'rgba(255,120,30,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  return (_fm = new THREE.SpriteMaterial({ map: t, color: new THREE.Color(3, 2.4, 1.6), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
}
export { U as SOLDIER_SCALE };
