// Geometría estática por celdas: todo lo que comparte material va en un solo búfer y en una sola llamada de dibujo,
// pero en cada pase (cámara, sombra cercana, sombra lejana) solo se envían a la GPU las celdas que se ven, ordenadas
// de cerca a lejos para que la prueba de profundidad descarte lo tapado antes de sombrearlo.
import * as THREE from 'three';

// las celdas ya están en coordenadas del mundo: la matriz por elemento de BatchedMesh sobra
THREE.ShaderChunk.batching_pars_vertex = '';
THREE.ShaderChunk.batching_vertex = '#ifdef USE_BATCHING\n const mat4 batchingMatrix = mat4( 1.0 );\n#endif';

const _m = new THREE.Matrix4(), _f = new THREE.Frustum(), _p = new THREE.Vector3();
const depthMat = new THREE.MeshDepthMaterial();
const byKey = (a, b) => a.k - b.k;

export class CellMesh extends THREE.Mesh {
  // ranges: [{ start, count, box }] en índices
  constructor(geometry, material, ranges) {
    super(geometry, material);
    this.isBatchedMesh = true; this._colorsTexture = this._matricesTexture = this._indirectTexture = null;
    this.cells = ranges.map(r => ({ start: r.start, count: r.count, bx: r.box.min.x, by: r.box.min.y, bz: r.box.min.z, tx: r.box.max.x, ty: r.box.max.y, tz: r.box.max.z, cx: (r.box.min.x + r.box.max.x) / 2, cy: (r.box.min.y + r.box.max.y) / 2, cz: (r.box.min.z + r.box.max.z) / 2, k: 0, s0: 0, n0: 0, lo: r.lo }));
    this._multiDrawStarts = new Int32Array(ranges.length); this._multiDrawCounts = new Int32Array(ranges.length); this._multiDrawCount = 0;
    this.customDepthMaterial = depthMat; // propio: compartir el de serie con mallas normales hacía cambiar de variante en cada sombra
    this._vis = []; this.lod2 = 35 * 35; this.bytes = geometry.index.array.BYTES_PER_ELEMENT;
    const bb = new THREE.Box3(); for (const r of ranges) bb.union(r.box); geometry.boundingBox = bb; geometry.boundingSphere = bb.getBoundingSphere(new THREE.Sphere());
  }
  // lo: versión de pocos polígonos de la celda; se usa a partir de lodDist y en las sombras
  select(renderer, cam, shadow) {
    _m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); _f.setFromProjectionMatrix(_m, cam.coordinateSystem, cam.reversedDepth);
    const P = _f.planes, C = this.cells, V = this._vis; V.length = 0; _p.setFromMatrixPosition(cam.matrixWorld);
    out: for (let i = 0; i < C.length; i++) {
      const c = C[i];
      for (let j = 0; j < 6; j++) { const pl = P[j], n = pl.normal; if (n.x * (n.x > 0 ? c.tx : c.bx) + n.y * (n.y > 0 ? c.ty : c.by) + n.z * (n.z > 0 ? c.tz : c.bz) + pl.constant < 0) continue out; }
      const dx = c.cx - _p.x, dy = c.cy - _p.y, dz = c.cz - _p.z; c.k = dx * dx + dy * dy + dz * dz; const lo = c.lo && (shadow || c.k > this.lod2) ? c.lo : c; c.s0 = lo.start; c.n0 = lo.count; V.push(c);
    }
    const S = this._multiDrawStarts, N = this._multiDrawCounts; let n = 0;
    if (renderer.extensions.has('WEBGL_multi_draw')) { V.sort(byKey); for (const c of V) { S[n] = c.s0 * this.bytes; N[n++] = c.n0; } }
    // sin multidibujo (Firefox): cada tramo es una llamada, así que se unen los tramos contiguos
    else for (const c of V) { const s = c.s0 * this.bytes; if (n && S[n - 1] + N[n - 1] * this.bytes === s) N[n - 1] += c.n0; else { S[n] = s; N[n++] = c.n0; } }
    this._multiDrawCount = n;
  }
  onBeforeRender(r, scene, cam) { this.select(r, cam); }
  onBeforeShadow(r, o, cam, shadowCam) { this.select(r, shadowCam, true); }
}

// une geometrías (con o sin índice) agrupadas por celdas de `size` metros y funde los vértices repetidos, que en las
// piezas sin índice se procesaban dos o tres veces
export function buildCells(geos, size, names, lows) {
  const map = new Map(), c = new THREE.Vector3(), low = new Map();
  let nTri = 0;
  for (let i = 0; i < geos.length; i++) {
    const g = geos[i];
    if (!g.boundingBox) g.computeBoundingBox(); g.boundingBox.getCenter(c);
    const k = Math.floor(c.x / size) * 4096 + Math.floor(c.z / size); (map.get(k) || map.set(k, []).get(k)).push(g); if (lows) { const l = lows[i]; nTri += l.index.count; low.set(g, l); } nTri += (g.index ? g.index.count : g.attributes.position.count);
  }
  const sizes = names.map(n => geos[0].attributes[n].itemSize), stride = sizes.reduce((a, b) => a + b, 0);
  let cap = 4096, data = new Float32Array(cap * stride), nv = 0;
  const index = new Uint32Array(nTri), ranges = []; let ni = 0;
  let HN = 1 << 12, table = new Int32Array(HN); const tmp = new Float32Array(stride), tmpI = new Int32Array(tmp.buffer);
  for (const [, list] of [...map.entries()].sort((a, b) => a[0] - b[0])) {
    let want = 0; for (const g of list) want += g.attributes.position.count; if (lows) want *= 2; while (HN < want * 2) HN <<= 1; if (table.length !== HN) table = new Int32Array(HN); table.fill(0);
    const box = new THREE.Box3(), emit = (list) => { const start = ni; for (const g of list) {
      const at = names.map(n => g.attributes[n]), idx = g.index, n = idx ? idx.count : at[0].count, seen = idx ? new Int32Array(at[0].count).fill(-1) : null; if (g.boundingBox) box.union(g.boundingBox);
      for (let i = 0; i < n; i++) {
        const v = idx ? idx.array[i] : i; if (seen && seen[v] >= 0) { index[ni++] = seen[v]; continue; }
        let o = 0; for (let a = 0; a < at.length; a++) { const A = at[a], s = sizes[a]; for (let q = 0; q < s; q++) tmp[o++] = A.array[v * s + q] + 0; }
        let h = 17; for (let q = 0; q < stride; q++) h = Math.imul(h ^ tmpI[q], 0x01000193) ^ (h >>> 15); h = (h ^ (h >>> 13)) & (HN - 1);
        let id = -1;
        for (;;) { const e = table[h]; if (!e) break; let same = true; const b = (e - 1) * stride; for (let q = 0; q < stride; q++) if (data[b + q] !== tmp[q]) { same = false; break; } if (same) { id = e - 1; break; } h = (h + 1) & (HN - 1); }
        if (id < 0) { if (nv === cap) { cap *= 2; const d = new Float32Array(cap * stride); d.set(data); data = d; } data.set(tmp, nv * stride); id = nv++; table[h] = id + 1; }
        if (seen) seen[v] = id; index[ni++] = id;
      }
    } return { start, count: ni - start }; };
    const hi = emit(list), lo = lows ? emit(list.map(g => low.get(g))) : null;
    ranges.push({ ...hi, lo, box });
  }
  const out = new THREE.BufferGeometry(); let o = 0;
  names.forEach((n, a) => { const s = sizes[a];
    // las normales van en 4 bytes en vez de 12: una cuarta parte menos de datos por vértice
    if (n === 'normal') { const q8 = new Int8Array(nv * 4); for (let i = 0; i < nv; i++) for (let q = 0; q < 3; q++) q8[i * 4 + q] = Math.round(127 * Math.max(-1, Math.min(1, data[i * stride + o + q]))); out.setAttribute(n, new THREE.BufferAttribute(q8, 4, true)); o += s; return; }
    const arr = new Float32Array(nv * s); for (let i = 0; i < nv; i++) for (let q = 0; q < s; q++) arr[i * s + q] = data[i * stride + o + q]; out.setAttribute(n, new THREE.BufferAttribute(arr, s)); o += s; });
  out.setIndex(new THREE.BufferAttribute(nv < 65536 ? new Uint16Array(index) : index, 1));
  return { geometry: out, ranges };
}
export const cellMesh = (geos, mat, size, names, lows) => { const { geometry, ranges } = buildCells(geos, size, names, lows); return new CellMesh(geometry, mat, ranges); };
