// Ruido precalculado. Fachadas, tejados, barro, uniformes y manos usan ruido de valor para que nada se vea uniforme; antes cada
// píxel lo calculaba entero (4 u 8 valores aleatorios por muestra). Aquí se hornea una vez en dos texturas pequeñas que se
// repiten: una lectura filtrada da el mismo resultado y, a lo lejos, los mipmaps evitan el centelleo.
import * as THREE from 'three';

const S = 4, lattice = (n) => { let s = 4711; const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = (s = (s * 16807) % 2147483647) / 2147483647; return a; };
let t2 = null, t3 = null;

// 2D: 64 celdas de periodo, 4 muestras por celda
export function noise2() {
  if (t2) return t2;
  const P = 64, N = P * S, L = lattice(P * P), d = new Uint8Array(N * N), at = (x, y) => L[(y % P) * P + x % P];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const px = (x + 0.5) / S, py = (y + 0.5) / S, i = Math.floor(px), j = Math.floor(py); let u = px - i, v = py - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    d[y * N + x] = 255 * ((at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v) + 0.5;
  }
  t2 = new THREE.DataTexture(d, N, N, THREE.RedFormat); t2.wrapS = t2.wrapT = THREE.RepeatWrapping; t2.magFilter = THREE.LinearFilter; t2.minFilter = THREE.LinearMipmapLinearFilter; t2.generateMipmaps = true; t2.needsUpdate = true;
  return t2;
}

// 3D con su gradiente (valor en x, gradiente en yzw): 16 celdas de periodo, 4 muestras por celda
export function noise3() {
  if (t3) return t3;
  const P = 16, N = P * S, L = lattice(P * P * P), d = new Uint8Array(N * N * N * 4), at = (x, y, z) => L[((z % P) * P + y % P) * P + x % P], enc = (g) => Math.max(0, Math.min(255, Math.round((g / 3 + 0.5) * 255)));
  const f = [], u = [], du = []; for (let k = 0; k < S; k++) { const q = (k + 0.5) / S; f.push(q); u.push(q * q * (3 - 2 * q)); du.push(6 * q * (1 - q)); }
  for (let cz = 0; cz < P; cz++) for (let cy = 0; cy < P; cy++) for (let cx = 0; cx < P; cx++) {
    const a = at(cx, cy, cz), b = at(cx + 1, cy, cz), c = at(cx, cy + 1, cz), e = at(cx + 1, cy + 1, cz), g = at(cx, cy, cz + 1), h = at(cx + 1, cy, cz + 1), i = at(cx, cy + 1, cz + 1), j = at(cx + 1, cy + 1, cz + 1);
    const k1 = b - a, k2 = c - a, k3 = g - a, k4 = a - b - c + e, k5 = a - c - g + i, k6 = a - b - g + h, k7 = -a + b + c - e + g - h - i + j;
    for (let z = 0; z < S; z++) for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const X = u[x], Y = u[y], Z = u[z], o = (((cz * S + z) * N + cy * S + y) * N + cx * S + x) * 4;
      d[o] = 255 * Math.max(0, Math.min(1, a + k1 * X + k2 * Y + k3 * Z + k4 * X * Y + k5 * Y * Z + k6 * Z * X + k7 * X * Y * Z)) + 0.5;
      d[o + 1] = enc(du[x] * (k1 + k4 * Y + k6 * Z + k7 * Y * Z)); d[o + 2] = enc(du[y] * (k2 + k5 * Z + k4 * X + k7 * Z * X)); d[o + 3] = enc(du[z] * (k3 + k6 * X + k5 * Y + k7 * X * Y));
    }
  }
  t3 = new THREE.Data3DTexture(d, N, N, N); t3.format = THREE.RGBAFormat; t3.wrapS = t3.wrapT = t3.wrapR = THREE.RepeatWrapping; t3.magFilter = t3.minFilter = THREE.LinearFilter; t3.needsUpdate = true;
  return t3;
}
export const N3 = 'uniform highp sampler3D tN3; vec4 cN(vec3 p) { vec4 t = texture(tN3, p * 0.0625); return vec4(t.x, t.yzw * 3.0 - 1.5); }';
