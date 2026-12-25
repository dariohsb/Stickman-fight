// Mundo físico: suelo, cajas de colisión, rayos (BVH), rejilla de navegación y coberturas
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';

export const MAT_ID = { ground: 0, stone: 1, wood: 2, metal: 3, sand: 4, dirt: 5, foliage: 6, flesh: 7 };
export const MAT_NAME = Object.fromEntries(Object.entries(MAT_ID).map(([k, v]) => [v, k]));

export class World {
  constructor(bounds) {
    this.b = bounds; // {x0,x1,z0,z1}
    this.boxes = [];
    this.grid = new Map(); this.cell = 4;
    this.heightFn = () => 0;
    this.rayParts = []; // geometrías para la BVH
    this.covers = [];
    this.navW = 1.5; // peso de la heurística del A*: explora ~4 veces menos y las rutas salen de media un 1 % más largas
  }
  heightAt(x, z) { return this.heightFn(x, z); }
  // caja de colisión alineada a los ejes; move: bloquea movimiento; ray: bloquea balas/visión
  addBox(min, max, mat = 'stone', o = {}) {
    const b = { min: new THREE.Vector3(min.x, min.y, min.z), max: new THREE.Vector3(max.x, max.y, max.z), mat, move: o.move !== false, ray: o.ray !== false, cover: o.cover, id: this.boxes.length };
    this.boxes.push(b);
    if (b.move) {
      const c = this.cell;
      for (let gx = Math.floor(b.min.x / c); gx <= Math.floor(b.max.x / c); gx++) for (let gz = Math.floor(b.min.z / c); gz <= Math.floor(b.max.z / c); gz++) {
        const k = gx * 100003 + gz; let a = this.grid.get(k); if (!a) this.grid.set(k, a = []); a.push(b);
      }
    }
    if (b.ray) { const g = new THREE.BoxGeometry(max.x - min.x, max.y - min.y, max.z - min.z); g.translate((min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2); this.addRayGeo(g, mat); }
    return b;
  }
  addRayGeo(g, mat) {
    g = g.index ? g.toNonIndexed() : g;
    const n = g.attributes.position.count, m = new Float32Array(n).fill(MAT_ID[mat] ?? 1);
    const pos = g.attributes.position; this.rayParts.push({ pos: pos.array.slice(0, n * 3), mat: m });
  }
  boxesNear(x, z, r) {
    const c = this.cell, out = this._near || (this._near = []), seen = this._seen || (this._seen = new Set());
    out.length = 0; seen.clear();
    for (let gx = Math.floor((x - r) / c); gx <= Math.floor((x + r) / c); gx++) for (let gz = Math.floor((z - r) / c); gz <= Math.floor((z + r) / c); gz++) {
      const a = this.grid.get(gx * 100003 + gz); if (!a) continue;
      for (const b of a) if (!seen.has(b)) { seen.add(b); out.push(b); }
    }
    return out;
  }
  // suelo bajo un punto: terreno o la cara superior de una caja a la que se puede subir
  groundAt(x, z, feet, step = 0.45, r = 0.3) {
    let g = this.heightAt(x, z);
    for (const b of this.boxesNear(x, z, r + 0.1)) {
      if (x + r * 0.5 < b.min.x || x - r * 0.5 > b.max.x || z + r * 0.5 < b.min.z || z - r * 0.5 > b.max.z) continue;
      if (b.max.y <= feet + step && b.max.y > g) g = b.max.y;
    }
    return g;
  }
  // empuja un círculo fuera de las cajas que se cruzan con [y0,y1]
  collideCircle(p, r, y0, y1) {
    let hit = false;
    for (let it = 0; it < 3; it++) {
      let moved = false;
      for (const b of this.boxesNear(p.x, p.z, r + 0.1)) {
        if (b.max.y <= y0 || b.min.y >= y1) continue;
        const cx = Math.max(b.min.x, Math.min(p.x, b.max.x)), cz = Math.max(b.min.z, Math.min(p.z, b.max.z));
        let dx = p.x - cx, dz = p.z - cz; const d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        if (d2 < 1e-8) { // centro dentro: sale por el lado más cercano
          const l = p.x - b.min.x, rr = b.max.x - p.x, t = p.z - b.min.z, bb = b.max.z - p.z, m = Math.min(l, rr, t, bb);
          if (m === l) p.x = b.min.x - r; else if (m === rr) p.x = b.max.x + r; else if (m === t) p.z = b.min.z - r; else p.z = b.max.z + r;
        } else { const d = Math.sqrt(d2); p.x = cx + dx / d * r; p.z = cz + dz / d * r; }
        moved = hit = true;
      }
      if (!moved) break;
    }
    const B = this.b; p.x = Math.max(B.x0 + 1, Math.min(B.x1 - 1, p.x)); p.z = Math.max(B.z0 + 1, Math.min(B.z1 - 1, p.z));
    return hit;
  }
  // ---- rayos ----
  buildBVH(terrainGeo) {
    if (terrainGeo) { const g = terrainGeo.toNonIndexed(); const n = g.attributes.position.count; this.rayParts.push({ pos: g.attributes.position.array, mat: new Float32Array(n).fill(MAT_ID.ground) }); }
    let total = 0; for (const p of this.rayParts) total += p.pos.length;
    const pos = new Float32Array(total), mat = new Float32Array(total / 3);
    let o = 0; for (const p of this.rayParts) { pos.set(p.pos, o); mat.set(p.mat, o / 3); o += p.pos.length; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('mat', new THREE.BufferAttribute(mat, 1));
    this.rayGeo = g; this.bvh = new MeshBVH(g, { maxLeafSize: 8 }); this.rayParts = [];
    this._ray = new THREE.Ray();
  }
  // devuelve {dist, point, normal, mat} o null
  raycast(o, d, far = 500) {
    const ray = this._ray; ray.origin.copy(o); ray.direction.copy(d);
    const h = this.bvh.raycastFirst(ray, THREE.DoubleSide, 0, far);
    if (!h || h.distance > far) return null;
    const ia = this.rayGeo.index ? this.rayGeo.index.getX(h.faceIndex * 3) : h.faceIndex * 3;
    const n = h.face.normal.clone(); if (n.dot(d) > 0) n.negate();
    return { dist: h.distance, point: h.point, normal: n, mat: MAT_NAME[this.rayGeo.attributes.mat.getX(h.face.a ?? ia)] || 'stone' };
  }
  los(a, b) { const d = _v.subVectors(b, a); const L = d.length(); if (L < 0.01) return true; d.divideScalar(L); return !this.raycast(a, d, L - 0.05); }
  // ---- navegación ----
  buildNav(cs = 1) {
    const B = this.b; this.ncs = cs; this.nw = Math.ceil((B.x1 - B.x0) / cs); this.nh = Math.ceil((B.z1 - B.z0) / cs);
    const N = this.nw * this.nh, blk = this.nblk = new Uint8Array(N), hgt = this.nhgt = new Float32Array(N); // altura de cada celda (la usa el mapa)
    for (let j = 0; j < this.nh; j++) for (let i = 0; i < this.nw; i++) {
      const x = B.x0 + (i + 0.5) * cs, z = B.z0 + (j + 0.5) * cs, gy = hgt[j * this.nw + i] = this.heightAt(x, z);
      let bad = !i || !j || i === this.nw - 1 || j === this.nh - 1; // (al borde del mapa no se puede llegar)
      for (const b of this.boxesNear(x, z, 0.6)) {
        if (x + 0.42 < b.min.x || x - 0.42 > b.max.x || z + 0.42 < b.min.z || z - 0.42 > b.max.z) continue;
        if (b.max.y > gy + 0.5 && b.min.y < gy + 1.7) { bad = true; break; }
      }
      // pendiente excesiva
      if (!bad) { const s = Math.abs(this.heightAt(x + 0.5, z) - this.heightAt(x - 0.5, z)) + Math.abs(this.heightAt(x, z + 0.5) - this.heightAt(x, z - 0.5)); if (s > 1.2) bad = true; }
      blk[j * this.nw + i] = bad ? 1 : 0;
    }
    // zonas conectadas (mismos movimientos que el A*): una ruta entre zonas distintas no existe y se descarta al
    // momento, en vez de explorar 9000 celdas para nada (y repetirlo cada segundo)
    { const W = this.nw, H = this.nh, comp = this.ncomp = new Int32Array(N).fill(-1), q = new Int32Array(N); let id = 0;
      for (let s = 0; s < N; s++) {
        if (blk[s] || comp[s] >= 0) continue;
        let h = 0, t = 0; q[t++] = s; comp[s] = id;
        while (h < t) { const k = q[h++], i = k % W, j = (k / W) | 0;
          for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
            if (!di && !dj) continue; const ni = i + di, nj = j + dj; if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue;
            const nk = nj * W + ni; if (blk[nk] || comp[nk] >= 0) continue;
            if (di && dj && (blk[j * W + ni] || blk[nj * W + i])) continue;
            comp[nk] = id; q[t++] = nk;
          } }
        id++;
      } }
    // coste extra cerca de obstáculos para que no rocen las paredes
    this.ncost = new Uint8Array(N);
    for (let j = 1; j < this.nh - 1; j++) for (let i = 1; i < this.nw - 1; i++) { const k = j * this.nw + i; if (blk[k]) continue; let c = 0; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) c += blk[k + dj * this.nw + di]; this.ncost[k] = c; }
  }
  cellOf(x, z) { const B = this.b; return [Math.floor((x - B.x0) / this.ncs), Math.floor((z - B.z0) / this.ncs)]; }
  // sin crear arrays: se llama miles de veces al trazar rutas
  walkable(x, z) { const B = this.b, i = Math.floor((x - B.x0) / this.ncs), j = Math.floor((z - B.z0) / this.ncs); if (i < 0 || j < 0 || i >= this.nw || j >= this.nh) return false; return !this.nblk[j * this.nw + i]; }
  // ¿se puede ir andando de un punto a otro? (las casas cerradas son zonas aparte; en celda ocupada no se sabe: vale)
  sameZone(ax, az, bx, bz) {
    const z = (x, y) => { const [i, j] = this.cellOf(x, y); return i < 0 || j < 0 || i >= this.nw || j >= this.nh ? -1 : this.ncomp[j * this.nw + i]; }, a = z(ax, az), b = z(bx, bz);
    return a < 0 || b < 0 || a === b;
  }
  nearestWalkable(x, z, R = 6) {
    if (this.walkable(x, z)) return { x, z };
    for (let r = 1; r <= R; r++) for (let a = 0; a < 16; a++) { const px = x + Math.cos(a / 16 * Math.PI * 2) * r, pz = z + Math.sin(a / 16 * Math.PI * 2) * r; if (this.walkable(px, pz)) return { x: px, z: pz }; }
    return null;
  }
  // A* con 8 vecinos; devuelve puntos simplificados
  path(sx, sz, tx, tz, maxIter = 14000) {
    const s0 = this.nearestWalkable(sx, sz, 3), t0 = this.nearestWalkable(tx, tz, 6); if (!s0 || !t0) return null;
    const W = this.nw, H = this.nh, B = this.b, cs = this.ncs;
    const [si, sj] = this.cellOf(s0.x, s0.z), [ti, tj] = this.cellOf(t0.x, t0.z);
    const N = W * H; if (!this._g || this._g.length !== N) { this._g = new Float64Array(N); this._from = new Int32Array(N); this._stamp = new Uint32Array(N); this._st = 0; }
    const s = sj * W + si, t = tj * W + ti;
    if (this.ncomp && this.ncomp[s] !== this.ncomp[t]) return null;
    const g = this._g, from = this._from, stamp = this._stamp; const st = ++this._st;
    const heap = new Heap();
    g[s] = 0; stamp[s] = st; from[s] = -1; heap.push(s, 0);
    const HW = this.navW, hfun = (k) => { const i = k % W, j = (k / W) | 0, dx = Math.abs(i - ti), dz = Math.abs(j - tj); return ((dx + dz) + (1.414 - 2) * Math.min(dx, dz)) * HW; };
    let it = 0, found = false;
    while (heap.size && it++ < maxIter) {
      const k = heap.pop(); if (k === t) { found = true; break; }
      // entrada obsoleta (la celda ya se expandió con menor coste): volver a expandirla no cambia nada
      if (heap.lastP > g[k] + hfun(k) + 1e-4) continue;
      const i = k % W, j = (k / W) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue; const ni = i + di, nj = j + dj; if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue;
        const nk = nj * W + ni; if (this.nblk[nk]) continue;
        if (di && dj && (this.nblk[j * W + ni] || this.nblk[nj * W + i])) continue;
        const ng = g[k] + (di && dj ? 1.414 : 1) + this.ncost[nk] * 0.35;
        if (stamp[nk] !== st || ng < g[nk]) { stamp[nk] = st; g[nk] = ng; from[nk] = k; heap.push(nk, ng + hfun(nk)); }
      }
    }
    if (!found) return null;
    const pts = []; for (let k = t; k !== -1; k = from[k]) pts.push({ x: B.x0 + ((k % W) + 0.5) * cs, z: B.z0 + (((k / W) | 0) + 0.5) * cs });
    pts.reverse(); pts[pts.length - 1] = { x: t0.x, z: t0.z };
    // simplificación por línea de paso libre en la rejilla
    const out = [pts[0]]; let a = 0;
    while (a < pts.length - 1) { let b = pts.length - 1; while (b > a + 1 && !this.gridClear(pts[a], pts[b])) b--; out.push(pts[b]); a = b; }
    return out;
  }
  gridClear(a, b) {
    const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d / (this.ncs * 0.5)), B = this.b, cs = this.ncs, W = this.nw, H = this.nh, blk = this.nblk;
    for (let k = 1; k < n; k++) { const t = k / n, i = Math.floor((a.x + (b.x - a.x) * t - B.x0) / cs), j = Math.floor((a.z + (b.z - a.z) * t - B.z0) / cs); if (i < 0 || j < 0 || i >= W || j >= H || blk[j * W + i]) return false; }
    return true;
  }
  // puntos de cobertura: celdas libres junto a cajas de entre 0,8 y 1,4 m o paredes altas
  buildCovers() {
    const out = this.covers = [];
    const B = this.b, cs = this.ncs;
    for (let j = 1; j < this.nh - 1; j += 1) for (let i = 1; i < this.nw - 1; i += 1) {
      const k = j * this.nw + i; if (this.nblk[k]) continue;
      const x = B.x0 + (i + 0.5) * cs, z = B.z0 + (j + 0.5) * cs, gy = this.heightAt(x, z);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (!this.nblk[(j + dz) * this.nw + i + dx]) continue;
        // altura del obstáculo
        let top = -1; for (const b of this.boxesNear(x + dx * 0.9, z + dz * 0.9, 0.3)) { if (x + dx * 0.9 < b.min.x - 0.05 || x + dx * 0.9 > b.max.x + 0.05 || z + dz * 0.9 < b.min.z - 0.05 || z + dz * 0.9 > b.max.z + 0.05) continue; top = Math.max(top, b.max.y - gy); }
        if (top < 0.85) continue;
        if ((i * 7 + j * 13) % 2) continue; // menos densidad
        out.push({ x, z, y: gy, nx: -dx, nz: -dz, low: top < 1.5, taken: null });
        break;
      }
    }
    this.coverGrid = new Map();
    for (const c of out) { const k = Math.floor(c.x / 8) * 1009 + Math.floor(c.z / 8); let a = this.coverGrid.get(k); if (!a) this.coverGrid.set(k, a = []); a.push(c); }
  }
  coversNear(x, z, r) { const out = []; for (let gx = Math.floor((x - r) / 8); gx <= Math.floor((x + r) / 8); gx++) for (let gz = Math.floor((z - r) / 8); gz <= Math.floor((z + r) / 8); gz++) { const a = this.coverGrid.get(gx * 1009 + gz); if (a) for (const c of a) if (Math.hypot(c.x - x, c.z - z) < r) out.push(c); } return out; }
}
const _v = new THREE.Vector3();

class Heap {
  constructor() { this.k = []; this.p = []; }
  get size() { return this.k.length; }
  push(k, p) { const K = this.k, P = this.p; K.push(k); P.push(p); let i = K.length - 1; while (i > 0) { const q = (i - 1) >> 1; if (P[q] <= p) break; K[i] = K[q]; P[i] = P[q]; i = q; } K[i] = k; P[i] = p; }
  pop() {
    const K = this.k, P = this.p, top = K[0], lk = K.pop(), lp = P.pop(); this.lastP = P.length ? P[0] : lp;
    if (K.length) { let i = 0; const n = K.length; while (true) { let l = 2 * i + 1, r = l + 1, m = i; let mp = lp; if (l < n && P[l] < mp) { m = l; mp = P[l]; } if (r < n && P[r] < mp) { m = r; mp = P[r]; } if (m === i) break; K[i] = K[m]; P[i] = P[m]; i = m; } K[i] = lk; P[i] = lp; }
    return top;
  }
}
