// Interiores: cuánta luz entra en cada punto de una casa y cómo se amuebla.
import * as THREE from 'three';

const TH = 0.5; // grosor de los muros
export const cloth = { cream: [0.72, 0.62, 0.45], red: [0.3, 0.09, 0.065], blue: [0.17, 0.21, 0.28], green: [0.16, 0.22, 0.12], white: [0.85, 0.82, 0.74], china: [0.66, 0.64, 0.58] };
export const WASH = [[0.98, 0.96, 0.9], [0.8, 0.86, 0.79], [0.78, 0.86, 0.92], [0.98, 0.87, 0.7], [0.96, 0.83, 0.77]];

// Luz ambiente (0..1) en un punto con su normal. Fuera es 1; dentro queda una penumbra de base más lo que llega de cada
// puerta, ventana o boquete según su tamaño, la distancia y hacia dónde mira la superficie. Se calcula una vez por vértice.
export function roomLight(h, x, y, z, nx, ny, nz) {
  const E = 0.012, x1 = h.x0 + h.w, z1 = h.z0 + h.d;
  if (y < -0.02 || y > h.H || x < h.x0 + TH - E || x > x1 - TH + E || z < h.z0 + TH - E || z > z1 - TH + E) return 1;
  const up = h.floors > 1 && y > 3.3, sky = !up && h.floors > 1 && h.ruin < 0.55 ? 0 : h.roofK === 'intact' ? 0 : h.roofK === 'broken' ? 0.5 : 0.85;
  let a = 0.24 + sky * 0.75 + (h.ruin || 0) * 0.08;
  for (const o of h.open) {
    if (o.y > 3.3 !== up) continue;
    const dx = x - o.x, dy = y - o.y, dz = z - o.z, d2 = dx * dx + dy * dy + dz * dz, d = Math.sqrt(d2) + 1e-4;
    const facing = Math.max(0, (dx * o.nx + dz * o.nz) / d), see = Math.max(0, -(dx * nx + dy * ny + dz * nz) / d);
    a += o.area * (0.12 + 0.88 * facing) * (0.25 + 0.75 * see) * 0.42 / (d2 * 0.55 + 0.9);
  }
  return Math.min(1, a);
}

// Rejilla plana (suelo, techo o cara interior de un muro): los vértices llevan la luz, así que hacen falta varios por pared.
// ax: eje de la normal; los cortes van anclados a múltiplos de `step` para que los tramos vecinos compartan vértices
export function gridPlane(ax, sg, plane, u0, u1, v0, v1, step = 0.8, ou = 0, ov = 0) {
  const cuts = (a, b, o) => { const r = [a]; for (let k = Math.ceil((a - o) / step + 0.05); o + k * step < b - 0.04; k++) r.push(o + k * step); r.push(b); return r; };
  const U = cuts(u0, u1, ou), V = cuts(v0, v1, ov), n = U.length, P = [], N = [], I = [], nn = [0, 0, 0]; nn[ax] = sg;
  const ua = ax === 0 ? 2 : 0, va = ax === 1 ? 2 : 1;
  for (const v of V) for (const u of U) { const p = [0, 0, 0]; p[ax] = plane; p[ua] = u; p[va] = v; P.push(...p); N.push(...nn); }
  const flip = (ax === 2 ? 1 : -1) * sg > 0;
  for (let j = 0; j + 1 < V.length; j++) for (let i = 0; i + 1 < n; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1; if (flip) I.push(a, b, d, a, d, c); else I.push(a, d, b, a, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I); return g;
}

// Muebles pegados a los muros, donde no tapan puertas, ventanas ni el sitio de quien dispara desde ellas.
// K: { solid, deco, world, rng, paint } del nivel
export function furnish(h, K, seed) {
  const { solid, deco, world } = K, r = K.rng(seed * 31 + 77), cols = [cloth.red, cloth.blue, cloth.green, cloth.cream];
  const x0 = h.x0 + TH, z0 = h.z0 + TH, x1 = h.x0 + h.w - TH, z1 = h.z0 + h.d - TH, closed = h.floors > 1 && h.ruin < 0.55;
  const busy = h.table ? [h.table] : [];
  for (const o of h.open) if (o.y < 3) { // paso de la puerta y puesto de tiro de la ventana
    const D = o.door ? 1.9 : 1.05, W = o.door ? 0.8 : 0.4, cx = o.x + o.nx * (TH / 2 + D / 2), cz = o.z + o.nz * (TH / 2 + D / 2), a = o.nx ? D / 2 : W, b = o.nx ? W : D / 2; busy.push([cx - a, cz - b, cx + a, cz + b]); }
  const free = (q) => q[0] > x0 - 0.01 && q[2] < x1 + 0.01 && q[1] > z0 - 0.01 && q[3] < z1 + 0.01 && !busy.some(b => q[0] < b[2] && q[2] > b[0] && q[1] < b[3] && q[3] > b[1]);
  // huecos libres de cada muro en la planta baja
  const gaps = [];
  for (const s of h.walls) {
    const lo = s.axis === 'x' ? x0 : z0, hi = s.axis === 'x' ? x1 : z1, ops = s.ops.filter(o => o.y0 < 2).sort((a, b) => a.a - b.a); let c = lo + 0.04;
    const put = (e) => { if (e - c > 0.55) { let top = 99; for (let i = Math.max(0, Math.floor((c - s.a0) / 0.4)); i < Math.min(s.pf.length, (e - s.a0) / 0.4); i++) top = Math.min(top, s.pf[i] * 0.4); gaps.push({ s, a: c, e, top }); } };
    for (const o of ops) { const m = o.win ? 0.3 : 0.12; put(o.a - m); c = Math.max(c, o.a + o.w + m); } put(hi - 0.04);
  }
  for (let i = gaps.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [gaps[i], gaps[j]] = [gaps[j], gaps[i]]; }
  // coordenadas del mueble: u a lo largo del muro, y alto, v hacia la habitación
  const at = (s, u0) => {
    const f = s.fixed - s.out * TH / 2, S = -s.out;
    const map = (u, v) => s.axis === 'x' ? [u0 + u, f + S * v] : [f + S * v, u0 + u];
    const B = (mat, a, y0, v0, b, y1, v1, o = {}) => { const p = map(a, v0), q = map(b, v1); solid(mat, p[0], y0, p[1], q[0], y1, q[1], { collide: false, ...o }); };
    const G = (mat, g, u, y, v, o = {}) => { if (s.axis === 'x') { if (S < 0) g.rotateY(Math.PI); } else g.rotateY(S > 0 ? Math.PI / 2 : -Math.PI / 2); const p = map(u, v); g.translate(p[0], y, p[1]); if (o.color) paint(g, o.color); if (o.near) g.vis = 'near'; deco(mat, g); };
    const rect = (w, d) => { const p = map(0, 0), q = map(w, d); return [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1])]; };
    const col = (w, H, d, mat, cover) => { const q = rect(w, d); world.addBox({ x: q[0], y: 0, z: q[1] }, { x: q[2], y: H, z: q[3] }, mat, { cover }); };
    return { B, G, rect, col };
  };
  const paint = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); };
  const bottle = (T, u, y, v) => { const g = new THREE.LatheGeometry([[0.001, 0], [0.036, 0], [0.036, 0.15], [0.014, 0.2], [0.014, 0.27], [0.001, 0.27]].map(p => new THREE.Vector2(...p)), 7); T.G('metalOlive', g, u, y, v, { near: true }); };
  const pot = (T, u, y, v, R = 0.07) => T.G('cloth', new THREE.CylinderGeometry(R, R * 0.8, R * 1.7, 9), u, y + R * 0.85, v, { color: cloth.china, near: true });

  const MK = {
    hearth: { w: 1.4, d: 0.46, top: 2.6, mk(T) {
      T.B('stone', 0, 0, 0, 0.24, 1.08, 0.4); T.B('stone', 1.16, 0, 0, 1.4, 1.08, 0.4); T.B('stone', 0, 1.08, 0, 1.4, 1.3, 0.42); T.B('darkWood', -0.05, 1.3, 0, 1.45, 1.37, 0.5);
      T.B('metalBurnt', 0.24, 0, 0, 1.16, 1.08, 0.03); T.B('stone', 0.2, 0, 0.03, 1.2, 0.09, 0.62); T.B('stone', 0.24, 1.37, 0, 1.16, 3.2, 0.26);
      for (const [y, v, t] of [[0.17, 0.16, 0.1], [0.17, 0.3, -0.08], [0.29, 0.23, 0.25]]) { const g = new THREE.CylinderGeometry(0.055, 0.065, 0.62, 7); g.rotateZ(Math.PI / 2); g.rotateY(t); T.G('darkWood', g, 0.7, y, v, { near: true }); }
      bottle(T, 0.15, 1.37, 0.3); pot(T, 0.38, 1.37, 0.36, 0.05); pot(T, 1.2, 1.37, 0.3); T.B('darkWood', 0.6, 1.37, 0.28, 0.82, 1.62, 0.4, { near: true }); T.G('cloth', new THREE.CylinderGeometry(0.075, 0.075, 0.01, 14).rotateX(Math.PI / 2), 0.71, 1.52, 0.405, { color: cloth.china, near: true });
      T.col(1.4, 1.37, 0.42, 'stone', true); T.col(1.4, 3.2, 0.26, 'stone'); } },
    dresser: { w: 1.25, d: 0.48, top: 2, mk(T) {
      const c = K.paint.map(v => v * 0.6 + 0.06); T.B('shutter', 0, 0.06, 0, 1.25, 0.84, 0.46, { color: c }); T.B('wood', -0.03, 0.84, 0, 1.28, 0.89, 0.49); T.B('darkWood', 0.03, 0, 0.02, 1.22, 0.06, 0.42);
      for (const u of [0.06, 0.65]) { T.B('shutter', u, 0.12, 0.46, u + 0.54, 0.6, 0.475, { color: c.map(v => v * 1.35), near: true }); T.B('shutter', u, 0.65, 0.46, u + 0.54, 0.8, 0.475, { color: c.map(v => v * 1.35), near: true }); T.B('metalBurnt', u + 0.25, 0.71, 0.475, u + 0.29, 0.74, 0.5, { near: true }); }
      T.B('shutter', 0, 0.89, 0, 1.25, 1.95, 0.02, { color: c.map(v => v * 0.8) }); for (const u of [0, 1.21]) T.B('shutter', u, 0.89, 0, u + 0.04, 1.95, 0.24, { color: c }); T.B('shutter', -0.05, 1.95, 0, 1.3, 2.02, 0.28, { color: c });
      for (const y of [1.24, 1.6]) T.B('wood', 0.04, y, 0.02, 1.21, y + 0.025, 0.23);
      for (const y of [1.265, 1.625]) for (let k = 0; k < 4; k++) if (r() < 0.8) T.G('cloth', new THREE.CylinderGeometry(0.115, 0.08, 0.018, 12).rotateX(Math.PI / 2 - 0.16), 0.2 + k * 0.29, y + 0.115, 0.07, { color: cloth.china, near: true });
      bottle(T, 0.2, 0.89, 0.3); bottle(T, 0.32, 0.89, 0.24); pot(T, 0.95, 0.89, 0.27, 0.1); T.col(1.25, 1.95, 0.46, 'wood', true); } },
    wardrobe: { w: 1.15, d: 0.56, top: 2.1, mk(T) {
      T.B('darkWood', 0, 0.08, 0, 1.15, 1.95, 0.52); T.B('darkWood', -0.05, 1.95, 0, 1.2, 2.05, 0.58); T.B('darkWood', -0.02, 0, 0, 1.17, 0.1, 0.55);
      for (const u of [0.07, 0.6]) { T.B('wood', u, 0.18, 0.52, u + 0.48, 1.86, 0.54); T.B('darkWood', u + 0.08, 0.28, 0.54, u + 0.4, 0.95, 0.553, { near: true }); T.B('darkWood', u + 0.08, 1.06, 0.54, u + 0.4, 1.76, 0.553, { near: true }); }
      T.B('metalBurnt', 0.62, 0.98, 0.54, 0.65, 1.06, 0.58, { near: true }); T.col(1.15, 1.95, 0.52, 'wood', true); } },
    bed: { w: 1, d: 2, top: 1.2, mk(T) {
      const c = cols[Math.floor(r() * 3)]; T.B('darkWood', 0, 0, 0, 1, 1.05, 0.07); T.B('darkWood', 0, 0, 1.92, 1, 0.68, 1.99); for (const u of [0, 0.95]) T.B('darkWood', u, 0.24, 0.07, u + 0.05, 0.4, 1.92);
      T.B('cloth', 0.05, 0.3, 0.07, 0.95, 0.5, 1.92, { color: cloth.white }); T.B('cloth', 0.02, 0.32, 0.72, 0.98, 0.545, 1.91, { color: c }); T.B('cloth', 0.03, 0.4, 0.62, 0.97, 0.555, 0.78, { color: cloth.white });
      { const g = new THREE.SphereGeometry(1, 9, 6); g.scale(0.36, 0.09, 0.19); T.G('cloth', g, 0.5, 0.55, 0.31, { color: cloth.cream }); }
      T.col(1, 0.56, 1.99, 'wood', true); } },
    shelf: { w: 0.8, d: 0.26, top: 2, mk(T) {
      for (const y of [1.25, 1.65]) { T.B('wood', 0, y, 0, 0.8, y + 0.03, 0.22); for (const u of [0.08, 0.68]) T.B('darkWood', u, y - 0.12, 0, u + 0.035, y, 0.16, { near: true }); }
      let u = 0.05; while (u < 0.4) { const w = 0.03 + r() * 0.03, H = 0.17 + r() * 0.09; T.B('shutter', u, 1.68, 0.03, u + w, 1.68 + H, 0.18, { color: cols[Math.floor(r() * 4)], near: true }); u += w + 0.004; }
      pot(T, 0.6, 1.68, 0.11); bottle(T, 0.15, 1.28, 0.11); pot(T, 0.33, 1.28, 0.11, 0.06); bottle(T, 0.62, 1.28, 0.1); } },
    chest: { w: 0.95, d: 0.5, top: 0.8, mk(T) {
      T.B('darkWood', 0, 0.04, 0, 0.95, 0.44, 0.48); T.B('wood', -0.02, 0.44, 0, 0.97, 0.52, 0.5); for (const u of [0.14, 0.75]) T.B('metalBurnt', u, 0.03, 0.48, u + 0.05, 0.53, 0.505, { near: true });
      T.B('cloth', 0.2, 0.52, 0.08, 0.7, 0.6, 0.42, { color: cols[Math.floor(r() * 4)] }); T.col(0.95, 0.52, 0.48, 'wood', true); } },
    picture: { w: 0.6, d: 0.05, top: 2, wall: true, mk(T) {
      const c = [[0.2, 0.26, 0.2], [0.28, 0.2, 0.12], [0.2, 0.24, 0.3]][Math.floor(r() * 3)], y = 1.45; T.B('darkWood', 0.02, y, 0, 0.58, y + 0.44, 0.03); T.B('cloth', 0.07, y + 0.05, 0.03, 0.53, y + 0.39, 0.034, { color: c, near: true }); T.B('cloth', 0.07, y + 0.22, 0.034, 0.53, y + 0.39, 0.036, { color: c.map(v => v * 2), near: true }); } }
  };
  const list = h.ruin < 0.6 ? ['hearth', 'dresser', 'bed', 'wardrobe', 'shelf', 'chest', 'picture', 'picture'] : ['hearth', 'wardrobe', 'chest'];
  for (const k of list) {
    const M = MK[k];
    for (const g of gaps) {
      const L = g.e - g.a; if (g.used || L < M.w || g.top < M.top) continue;
      const corner = g.a < (g.s.axis === 'x' ? x0 : z0) + 0.1, u = k === 'hearth' || M.wall || k === 'shelf' ? g.a + (L - M.w) / 2 : corner ? g.a : g.e - M.w, T = at(g.s, u), q = T.rect(M.w, M.d);
      if (!free(q)) continue;
      g.used = true; busy.push(q); M.mk(T); break;
    }
  }
  // cortinas en las ventanas de abajo, recogidas a los lados
  if (h.ruin < 0.5) for (const s of h.walls) for (const o of s.ops) if (o.win && o.y0 < 2 && r() < 0.7) {
    const T = at(s, o.a), c = cols[(seed + 1) % 4]; T.B('darkWood', -0.24, o.y1 + 0.12, 0.05, o.w + 0.24, o.y1 + 0.15, 0.08);
    for (const m of [0, 1]) { const g = new THREE.PlaneGeometry(0.3, 1.62, 6, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { p.setZ(i, (i % 7 % 2) * 0.05); if (p.getY(i) < 0) p.setX(i, p.getX(i) * 0.8); } g.computeVertexNormals(); T.G('cloth', g, (m ? o.w + 0.09 : -0.09), o.y1 - 0.68, 0.05, { color: c }); }
  }
  // hoja de la puerta, abierta hacia dentro
  for (const s of h.walls) for (const o of s.ops) if (o.door && h.ruin < 0.6) {
    const T = at(s, o.a), g = new THREE.BoxGeometry(0.05, 2.16, 1.14), q = new THREE.BoxGeometry(0.075, 0.12, 1.0), q2 = q.clone(); q.translate(0, 0.7, 0); q2.translate(0, -0.7, 0);
    for (const [m, G] of [['shutter', g], ['wood', q], ['wood', q2]]) { G.translate(0, 0, 0.57); G.rotateY(-0.14); T.G(m, G, 0.06, 1.14, 0.02, m === 'shutter' ? { color: K.paint.map(v => v * 0.6 + 0.06) } : { near: true }); }
  }
  // vigas bajo el piso de arriba, y una lámpara sobre la mesa
  if (closed) {
    const ax = h.w <= h.d ? 'x' : 'z', L = ax === 'x' ? h.d - 1 : h.w - 1, n = Math.round(L / 1.15);
    for (let k = 0; k < n; k++) { const c = (ax === 'x' ? z0 : x0) + (k + 0.5) / n * L; if (ax === 'x') solid('darkWood', x0, 2.99, c - 0.08, x1, 3.2, c + 0.08, { collide: false }); else solid('darkWood', c - 0.08, 2.99, z0, c + 0.08, 3.2, z1, { collide: false }); }
    if (h.table) { const cx = (h.table[0] + h.table[2]) / 2, cz = (h.table[1] + h.table[3]) / 2; solid('metalBurnt', cx - 0.008, 2.25, cz - 0.008, cx + 0.008, 3.2, cz + 0.008, { collide: false, near: true }); const g = new THREE.CylinderGeometry(0.03, 0.2, 0.15, 12, 1); g.translate(cx, 2.2, cz); deco('metalOlive', g); }
  }
  if (h.table && h.ruin < 0.6) { // alfombra y mesa puesta
    const [a, b, c, d] = h.table, tx = (a + c) / 2, tz = (b + d) / 2, y = 0.8; solid('cloth', Math.max(x0 + 0.05, tx - 1.25), 0.06, Math.max(z0 + 0.05, tz - 0.95), Math.min(x1 - 0.05, tx + 1.25), 0.075, Math.min(z1 - 0.05, tz + 0.95), { collide: false, color: cols[seed & 1].map(v => v * 0.8) });
    const T = at({ axis: 'x', fixed: -TH / 2, out: -1 }, 0); bottle(T, tx + 0.15, y, tz + 0.05); pot(T, tx - 0.35, y, tz + 0.1, 0.045);
    for (const [px, pz] of [[-0.2, -0.22], [0.25, 0.26]]) T.G('cloth', new THREE.CylinderGeometry(0.115, 0.075, 0.02, 12), tx + px, y + 0.01, tz + pz, { color: cloth.china, near: true });
  }
}
