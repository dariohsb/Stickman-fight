// Todos los soldados en una sola llamada de dibujo. Antes cada uno era una malla con su material y su esqueleto: con veinte en
// pantalla, preparar esos envíos (y los de sus sombras) costaba más procesador que toda la lógica del juego. Aquí comparten un
// búfer con todas las variantes, un material y una textura de datos con una fila por soldado (huesos y matices de color).
import * as THREE from 'three';

const BONES = 15, W = BONES * 3 + 1;
const _m = new THREE.Matrix4(), _f = new THREE.Frustum(), _c = new THREE.Vector3();
const ATTR = [['position', Float32Array, 3, false], ['normal', Int16Array, 4, true], ['color', Uint8Array, 4, true], ['skin', Uint8Array, 4, false]];

// matriz del hueso de cada vértice, en lugar de la matriz por elemento de three.js (gl_DrawID = fila del soldado)
export const SKIN_PARS = `attribute vec4 skin; uniform highp sampler2D tSoldier;
  #if ! defined( GL_ANGLE_multi_draw )
  #define gl_DrawID _gl_DrawID
  uniform int _gl_DrawID;
  #endif`;
export const SKIN_MAIN = `int sB = int(skin.x) * 3; mat4 batchingMatrix = transpose(mat4(texelFetch(tSoldier, ivec2(sB, gl_DrawID), 0), texelFetch(tSoldier, ivec2(sB + 1, gl_DrawID), 0), texelFetch(tSoldier, ivec2(sB + 2, gl_DrawID), 0), vec4(0.0, 0.0, 0.0, 1.0)));`;

export class SoldierBatch extends THREE.Mesh {
  // (caben las 42 variantes con sus tres niveles: ampliar el búfer en plena partida daría un tirón)
  constructor(material, maxV = 640000, maxI = 2700000) {
    super(new THREE.BufferGeometry(), material);
    this.isBatchedMesh = true; this._colorsTexture = this._matricesTexture = this._indirectTexture = null; this._multiDrawCount = 0; // tramos a la manera de BatchedMesh (ver cells.js)
    this.castShadow = this.receiveShadow = true; this.matrixAutoUpdate = false; this.nv = this.ni = 0; this.slots = []; this.tex = { value: null };
    this.reserve(maxV, maxI); this.rows(32);
    const dm = this.customDepthMaterial = new THREE.MeshDepthMaterial(); dm.customProgramCacheKey = () => 'soldierDepth';
    dm.onBeforeCompile = (sh) => this.patch(sh);
  }
  patch(sh) { sh.uniforms.tSoldier = this.tex; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + SKIN_PARS).replace('#include <batching_vertex>', SKIN_MAIN); }
  reserve(V, I) {
    const old = this.geometry, g = new THREE.BufferGeometry();
    for (const [n, T, k, norm] of ATTR) { const a = new T(V * k); if (old.attributes[n]) a.set(old.attributes[n].array.subarray(0, this.nv * k)); g.setAttribute(n, new THREE.BufferAttribute(a, k, norm)); }
    const ix = new Uint32Array(I); if (old.index) ix.set(old.index.array.subarray(0, this.ni)); g.setIndex(new THREE.BufferAttribute(ix, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    old.dispose(); this.geometry = g; this.maxV = V; this.maxI = I;
  }
  rows(n) {
    const old = this.data; this.data = new Float32Array(W * n * 4); if (old) this.data.set(old); if (this.tex.value) this.tex.value.dispose();
    const t = this.tex.value = new THREE.DataTexture(this.data, W, n, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; this.nRows = n; this._multiDrawStarts = new Int32Array(n); this._multiDrawCounts = new Int32Array(n);
  }
  // añade una variante (cuerpo + arma a un nivel de detalle); devuelve su tramo de índices
  addGeometry(arrays, index) {
    const nv = arrays.position.length / 3, ni = index.length;
    if (this.nv + nv > this.maxV || this.ni + ni > this.maxI) this.reserve(Math.max(this.maxV * 1.5 | 0, this.nv + nv), Math.max(this.maxI * 1.5 | 0, this.ni + ni));
    const g = this.geometry, up = (a, o, n) => { a.addUpdateRange(o, n); a.needsUpdate = true; };
    for (const [n, , k] of ATTR) { const a = g.attributes[n]; a.array.set(arrays[n], this.nv * k); up(a, this.nv * k, nv * k); }
    const ix = g.index.array; for (let i = 0; i < ni; i++) ix[this.ni + i] = index[i] + this.nv; up(g.index, this.ni, ni);
    const r = { start: this.ni * 4, count: ni }; this.nv += nv; this.ni += ni; return r;
  }
  add(s) { let i = this.slots.indexOf(null); if (i < 0) i = this.slots.length; this.slots[i] = s; if (i >= this.nRows) this.rows(this.nRows * 2); return i; }
  remove(s) { const i = this.slots.indexOf(s); if (i >= 0) this.slots[i] = null; while (this.slots.length && !this.slots[this.slots.length - 1]) this.slots.pop(); }
  // huesos de todos a la textura; una vez por fotograma, con las matrices del mundo ya al día
  sync() {
    const D = this.data, S = this.slots; let any = false;
    for (let i = 0; i < S.length; i++) {
      const s = S[i]; if (!s || !s.g.visible) continue; any = true; let o = i * W * 4;
      for (let b = 0; b < BONES; b++) {
        const A = s.bones[b].matrixWorld.elements, B = s.bindK[b].elements;
        for (let r = 0; r < 3; r++) { const a0 = A[r], a1 = A[r + 4], a2 = A[r + 8]; D[o++] = a0 * B[0] + a1 * B[1] + a2 * B[2]; D[o++] = a0 * B[4] + a1 * B[5] + a2 * B[6]; D[o++] = a0 * B[8] + a1 * B[9] + a2 * B[10]; D[o++] = a0 * B[12] + a1 * B[13] + a2 * B[14] + A[r + 12]; }
      }
      D[o++] = s.tone[0]; D[o++] = s.tone[1]; D[o++] = s.tone[2]; D[o] = s.tone[3];
    }
    if (any) this.tex.value.needsUpdate = true;
  }
  select(cam, shadow) {
    _m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); _f.setFromProjectionMatrix(_m, cam.coordinateSystem, cam.reversedDepth);
    const S = this.slots, A = this._multiDrawStarts, N = this._multiDrawCounts, P = _f.planes; let last = 0;
    out: for (let i = 0; i < S.length; i++) {
      const s = S[i]; N[i] = 0; if (!s || !s.g.visible || (shadow && !s.shadowOn)) continue;
      _c.copy(s.mid).applyMatrix4(s.root.matrixWorld); for (let j = 0; j < 6; j++) if (P[j].distanceToPoint(_c) < -s.reach) continue out;
      const r = shadow ? s.lods[2] : s.lods[s.lowOn]; A[i] = r.start; N[i] = r.count; last = i + 1;
    }
    this._multiDrawCount = last;
  }
  intersectsFrustum(f) { return f.phase !== 1; } // nunca en la parte fija de la sombra (ver FitSunShadow)
  onBeforeRender(r, scene, cam) { this.select(cam, false); }
  onBeforeShadow(r, o, cam, shadowCam) { this.select(shadowCam, true); }
}
