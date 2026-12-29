// Hierba: decenas de miles de matas guardadas por celdas de unos metros. Cuando la cámara se mueve o gira un poco se copian a la
// GPU solo las que pueden verse (con margen, para no repetirlo en cada fotograma), de cerca a lejos y con la densidad que toca
// a cada distancia. Todo el campo son dos llamadas de dibujo en vez de una por zona, y la mitad de vértices.
import * as THREE from 'three';

const FMT = [['iA', Float32Array, 4, false], ['iB', Int16Array, 4, true], ['iC', Uint8Array, 4, true]];
const ANG = 0.12, MOVE = 1.5, NEAR = 36, ROT = 3; // márgenes de giro (rad) y de desplazamiento (m); hasta dónde llevan tres planos; juegos de búferes
const ss = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
const _m = new THREE.Matrix4(), _w = new THREE.Matrix4(), _one = new THREE.Vector3(1, 1, 1), _f = new THREE.Frustum(), _d = new THREE.Vector3();

export class GrassField {
  constructor(size) { this.size = size; this.map = new Map(); this.pos = new THREE.Vector3(1e9, 0, 0); this.dir = new THREE.Vector3(); this.tan = 0; this.gd = 0; this.turn = 0; }
  add(x, y, z, s, yaw, tall, c, nx, nz) {
    const S = this.size, i = Math.floor(x / S), j = Math.floor(z / S), k = i * 4096 + j; let q = this.map.get(k); if (!q) this.map.set(k, q = { x: (i + 0.5) * S, z: (j + 0.5) * S, lo: Infinity, hi: -Infinity, a: [] });
    q.a.push([x, y, z, s, yaw, tall, c.r, c.g, c.b, nx, nz]); if (y < q.lo) q.lo = y; if (y > q.hi) q.hi = y;
  }
  build(tuft, mat, min) {
    this.min = min; let n = 0; for (const q of this.map.values()) n += q.a.length;
    const src = this.src = FMT.map(([, T, k]) => new T(n * k)); let o = 0; this.cells = []; const u8 = (v) => Math.round(255 * Math.min(1, Math.max(0, v))), i16 = (v) => Math.round(32767 * Math.min(1, Math.max(-1, v)));
    for (const q of this.map.values()) {
      const N = q.a.length; this.cells.push({ x: q.x, y: (q.lo + q.hi) / 2, z: q.z, r: Math.hypot(this.size * 0.71, (q.hi - q.lo) / 2) + 1.2 + MOVE, o, n: N, d: 0 });
      // dentro de cada celda van en orden aleatorio: dibujar solo las primeras es bajar la densidad por igual
      q.a.forEach(([x, y, z, s, yaw, tall, r, g, b, nx, nz], i) => { const p = (o + i) * 4; src[0].set([x, y, z, s], p); src[1].set([i16(i / N), i16((yaw > Math.PI ? yaw - 2 * Math.PI : yaw) / Math.PI), i16(nx), i16(nz)], p); src[2].set([u8(r / 2), u8(g / 2), u8(b / 2), u8(tall / 2)], p); }); o += N;
    }
    this.map = null; this.total = n;
    this.sets = [18, 12].map(idx => { const cap = Math.min(n, Math.ceil(n * 0.25) + 2000); return Array.from({ length: ROT }, () => {
      const g = new THREE.InstancedBufferGeometry(); for (const [k, a] of Object.entries(tuft.attributes)) g.setAttribute(k, a); g.setIndex(tuft.index); g.setDrawRange(0, idx); g.instanceCount = 0; g.cap = cap;
      for (const [k, T, w, norm] of FMT) { const a = new THREE.InstancedBufferAttribute(new T(cap * w), w, norm); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); } return g; }); });
    this.meshes = this.sets.map(s => { const m = new THREE.Mesh(s[0], mat); m.frustumCulled = false; m.receiveShadow = true; m.matrixAutoUpdate = false; return m; }); this.vis = [];
  }
  update(cam, gd) {
    const t = Math.tan(cam.fov * Math.PI / 360) / (cam.zoom || 1); _d.set(0, 0, -1).applyQuaternion(cam.quaternion);
    if (gd === this.gd && Math.abs(t - this.tan) < 0.02 && cam.aspect === this.asp && cam.position.distanceToSquared(this.pos) < MOVE * MOVE && _d.dot(this.dir) > Math.cos(ANG)) return;
    this.gd = gd; this.tan = t; this.asp = cam.aspect; this.pos.copy(cam.position); this.dir.copy(_d);
    // pirámide de visión ensanchada con el margen de giro
    const g = ANG + 0.04, ty = Math.tan(Math.atan(t) + g), tx = Math.tan(Math.atan(t * cam.aspect) + g), n = 0.1; _m.makePerspective(-tx * n, tx * n, ty * n, -ty * n, n, 400);
    _w.compose(cam.position, cam.quaternion, _one).invert(); _f.setFromProjectionMatrix(_m.multiply(_w));
    const P = _f.planes, V = this.vis, p = cam.position, h = this.size / 2; V.length = 0;
    out: for (const c of this.cells) {
      const dx = Math.max(0, Math.abs(c.x - p.x) - h), dz = Math.max(0, Math.abs(c.z - p.z) - h), d = c.d = Math.max(0, Math.sqrt(dx * dx + dz * dz) - MOVE); if (d > gd * 0.9) continue;
      for (let i = 0; i < 5; i++) { const q = P[i], m = q.normal; if (m.x * c.x + m.y * c.y + m.z * c.z + q.constant < -c.r) continue out; } V.push(c);
    }
    V.sort((a, b) => a.d - b.d); const k = this.turn = (this.turn + 1) % ROT, geo = this.sets.map(s => s[k]), cnt = [0, 0];
    for (const c of V) {
      const l = c.d > NEAR ? 1 : 0, G = geo[l], w = Math.min(G.cap - cnt[l], Math.ceil(c.n * (1 + (this.min - 1) * ss(12, 55, c.d)))); if (w <= 0) continue;
      for (let i = 0; i < 3; i++) G.attributes[FMT[i][0]].array.set(this.src[i].subarray(c.o * 4, (c.o + w) * 4), cnt[l] * 4); cnt[l] += w;
    }
    geo.forEach((G, l) => { G.instanceCount = cnt[l]; for (const [a] of FMT) { const A = G.attributes[a]; A.clearUpdateRanges(); A.addUpdateRange(0, cnt[l] * 4); A.needsUpdate = cnt[l] > 0; } this.meshes[l].geometry = G; this.meshes[l].visible = cnt[l] > 0; });
  }
}
