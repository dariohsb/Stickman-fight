// Vida del pueblo: fachadas (canalones, bajantes, rótulos, toldos, jardineras), plaza (farolas, bancos, puesto de
// mercado), ropa tendida sobre la calle y el interior en ruinas de la iglesia.
// K: { solid, deco, tint, world, rng, houses, heightAt, tree } del nivel
import * as THREE from 'three';
import { cloth } from './interior.js';

const TH = 0.5;
export const CHURCH = { x0: 9, x1: 25, z0: -62, z1: -38 };
const NAMES = ['BOULANGERIE', 'CAFÉ DU COMMERCE', 'ÉPICERIE', 'TABAC · JOURNAUX', 'QUINCAILLERIE', 'BOUCHERIE', 'COIFFEUR', 'LE MESNIL-SAUVEUR'];
const PAPER = [['#5a1f17', '#ead9ae'], ['#20352b', '#e8d8a8'], ['#22324a', '#ecdfbd'], ['#ab9668', '#2a180e'], ['#33302a', '#dcc68e'], ['#6b2018', '#efe2c4'], ['#b3a786', '#1c2a3a'], ['#a79b7e', '#141c30']];

function signTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 96 * NAMES.length; const g = c.getContext('2d'); let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  NAMES.forEach((n, i) => {
    const y = i * 96, [bg, fg] = PAPER[i]; g.fillStyle = bg; g.fillRect(0, y, 512, 96); g.strokeStyle = fg; g.lineWidth = 4; g.strokeRect(9, y + 9, 494, 78); g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    let px = 54; do g.font = `bold ${px}px Georgia, 'Times New Roman', serif`; while (g.measureText(n).width > 450 && px-- > 20); g.fillText(n, 256, y + 51);
    // pintura saltada, óxido y chorreones
    for (let k = 0; k < 90; k++) { g.fillStyle = r() < 0.6 ? `rgba(95,78,58,${0.1 + r() * 0.5})` : `rgba(20,14,9,${r() * 0.3})`; g.beginPath(); g.ellipse(r() * 512, y + r() * 96, 1 + r() * r() * 16, 1 + r() * 5, r() * 3, 0, 7); g.fill(); }
    for (let k = 0; k < 14; k++) { g.fillStyle = `rgba(30,20,12,${0.05 + r() * 0.13})`; g.fillRect(r() * 512, y + 6, 1 + r() * 5, 30 + r() * 60); }
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

// devuelve las geometrías de los rótulos (van aparte, con su propia textura) y el material
export function dressVillage(K) {
  const { solid, deco, tint, world, rng, houses, heightAt } = K, signs = [], NC = { collide: false }, near = { collide: false, near: true };
  const sign = (i, w, h, x, y, z, ry) => { const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv; for (let k = 0; k < 4; k++) uv.setY(k, 1 - (i + 1 - uv.getY(k)) / NAMES.length); g.rotateY(ry); g.translate(x, y, z); signs.push(g); };
  const cyl = (mat, r0, r1, h, x, y, z, seg = 8, o = {}) => { const g = new THREE.CylinderGeometry(r0, r1, h, seg); if (o.rx) g.rotateX(o.rx); if (o.rz) g.rotateZ(o.rz); if (o.ry) g.rotateY(o.ry); g.translate(x, y, z); if (o.color) tint(g, o.color); if (o.near) g.vis = 'near'; deco(mat, g); };

  // ---------- fachadas ----------
  let shop = 0;
  houses.forEach((h, hi) => {
    const r = rng(hi * 97 + 41), x1 = h.x0 + h.w, z1 = h.z0 + h.d, along = h.w >= h.d ? 'x' : 'z', town = h.x0 > -52 && h.x0 < 58;
    if (h.roofK === 'intact') for (const m of [-1, 1]) { // canalón en cada alero y bajante en una esquina
      const y = h.H - 0.34, L = (along === 'x' ? h.w : h.d) + 0.8, off = 0.46;
      if (along === 'x') cyl('metalGrey', 0.075, 0.075, L, h.x0 + h.w / 2, y, m < 0 ? h.z0 - off : z1 + off, 6, { rz: Math.PI / 2 }); else cyl('metalGrey', 0.075, 0.075, L, m < 0 ? h.x0 - off : x1 + off, y, h.z0 + h.d / 2, 6, { rx: Math.PI / 2 });
      const e = m < 0 ? 0.35 : -0.35, [px, pz, nx, nz] = along === 'x' ? [m < 0 ? h.x0 + 0.35 : x1 - 0.35, m < 0 ? h.z0 : z1, 0, m] : [m < 0 ? h.x0 : x1, m < 0 ? h.z0 + 0.35 : z1 - 0.35, m, 0];
      cyl('metalGrey', 0.045, 0.045, y - 0.75, px + nx * 0.13, (y - 0.75) / 2 + 0.12, pz + nz * 0.13, 6);
      const a = new THREE.CylinderGeometry(0.045, 0.045, 0.72, 6); a.rotateX(nz * 0.5); a.rotateZ(-nx * 0.5); a.translate(px + nx * 0.29, y - 0.34, pz + nz * 0.29); deco('metalGrey', a);
      for (const q of [0.7, 2.3, 4.2]) if (q < y - 1) solid('metalBurnt', px - 0.06 + (nx ? 0.06 * nx : 0), q, pz - 0.06 + (nz ? 0.06 * nz : 0), px + 0.06 + nx * 0.13, q + 0.05, pz + 0.06 + nz * 0.13, near);
    }
    for (const s of h.walls) {
      const X = s.axis === 'x', f = s.fixed + s.out * TH / 2, S = s.out, top = (a, b) => { let t = 99; for (let i = Math.max(0, Math.floor((a - s.a0) / 0.4)); i <= Math.min(s.pf.length - 1, (b - s.a0) / 0.4); i++) t = Math.min(t, s.pf[i] * 0.4); return t; };
      const B = (mat, a, y0, v0, b, y1, v1, o = NC) => X ? solid(mat, a, y0, f + S * v0, b, y1, f + S * v1, o) : solid(mat, f + S * v0, y0, a, f + S * v1, y1, b, o);
      const door = s.ops.find(o => o.door), ry = X ? (S > 0 ? 0 : Math.PI) : (S > 0 ? Math.PI / 2 : -Math.PI / 2);
      // comercio: rótulo sobre la puerta y toldo sobre la ventana de al lado
      if (door && town && h.ruin < 0.5 && shop < 7 && top(door.a - 0.7, door.a + door.w + 0.7) > 3.3) {
        const i = shop++, c = door.a + door.w / 2, w = 2.3; B('darkWood', c - w / 2 - 0.05, 2.57, 0.03, c + w / 2 + 0.05, 3.08, 0.1); sign(i, w, 0.43, X ? c : f + S * 0.108, 2.825, X ? f + S * 0.108 : c, ry);
        const win = s.ops.filter(o => o.win && o.y0 < 2 && top(o.a - 0.4, o.a + o.w + 0.4) > 2.9).sort((a, b) => Math.abs(a.a - c) - Math.abs(b.a - c))[0];
        if (win) { // toldo de rayas, algo combado y con faldón
          const col = [cloth.red, cloth.blue, cloth.green, [0.42, 0.24, 0.09]][i % 4], A = win.a - 0.35, W = win.w + 0.7, n = 8, D = 1.05;
          for (let k = 0; k < n; k++) { const u0 = A + W * k / n, u1 = A + W * (k + 1) / n, P = [], prof = [[0.02, 2.86], [0.5, 2.6], [D, 2.38], [D + 0.01, 2.16 + (k % 2) * 0.03]];
            for (const [v, y] of prof) for (const u of [u0, u1]) P.push(...(X ? [u, y, f + S * v] : [f + S * v, y, u]));
            const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); const I = []; for (let j = 0; j < 3; j++) { const a = j * 2; if ((S > 0) === X) I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); else I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setIndex(I); g.computeVertexNormals(); deco('cloth', tint(g, k % 2 ? cloth.white.map(v => v * 0.8) : col)); }
          for (const u of [A + 0.02, A + W - 0.05]) B('metalBurnt', u, 2.36, 0, u + 0.03, 2.39, D, near);
        }
      }
      // jardineras bajo algunas ventanas
      if (h.ruin < 0.5) for (const o of s.ops) if (o.win && o.y0 > 2 && r() < 0.45 && top(o.a - 0.3, o.a + o.w + 0.3) > o.y1) {
        B('darkWood', o.a + 0.02, o.y0 - 0.02, 0.14, o.a + o.w - 0.02, o.y0 + 0.16, 0.34);
        for (let k = 0; k < 9; k++) { const u = o.a + 0.1 + k * (o.w - 0.2) / 8, v = 0.24 + (r() - 0.5) * 0.12, fl = k % 2, g = new THREE.IcosahedronGeometry(fl ? 0.055 : 0.1 + r() * 0.04, 0); g.rotateY(r() * 6); g.translate(X ? u : f + S * (v + fl * 0.06), o.y0 + 0.2 + (fl ? 0.08 + r() * 0.05 : r() * 0.04), X ? f + S * (v + fl * 0.06) : u); if (fl) g.vis = 'near'; deco('cloth', tint(g, fl ? (hi % 2 ? [0.5, 0.05, 0.05] : [0.6, 0.5, 0.42]) : [0.09, 0.16, 0.045])); }
      }
    }
  });
  // cartel del pueblo a la entrada
  { const x = -53.5, z = 4.6, y = heightAt(x, z); for (const s of [-0.95, 0.95]) solid('metalGrey', x - 0.04, y, z + s - 0.04, x + 0.04, y + 1.95, z + s + 0.04, NC); solid('metalGrey', x - 0.03, y + 1.4, z - 1.12, x + 0.03, y + 1.9, z + 1.12, NC); sign(7, 2.2, 0.46, x - 0.036, y + 1.65, z, -Math.PI / 2); world.addBox({ x: x - 0.08, y, z: z - 1 }, { x: x + 0.08, y: y + 1.9, z: z + 1 }, 'metal', { ray: false }); }

  // ---------- ropa tendida de lado a lado de la calle ----------
  for (const [x, za, zb, y, n, sd] of [[-33.2, -5.05, 5.05, 4.9, 7, 3], [13.2, 12.0, 5.05, 0, 0, 0], [-10.6, -5.05, 5.05, 5.1, 6, 9]]) {
    if (!n) continue; const r = rng(sd), sag = (t) => y - 0.55 * 4 * t * (1 - t);
    for (let k = 0; k < 10; k++) { const t0 = k / 10, t1 = (k + 1) / 10, a = new THREE.Vector3(x, sag(t0), za + (zb - za) * t0), b = new THREE.Vector3(x, sag(t1), za + (zb - za) * t1), L = a.distanceTo(b), g = new THREE.BoxGeometry(0.012, 0.012, L); g.rotateX(-Math.atan2(b.y - a.y, b.z - a.z)); g.translate(x, (a.y + b.y) / 2, (a.z + b.z) / 2); deco('darkWood', g); }
    for (let k = 0; k < n; k++) { const t = (k + 0.8) / (n + 0.6), w = 0.45 + r() * 0.55, H = 0.55 + r() * 0.5, g = new THREE.PlaneGeometry(w, H, 4, 3), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const q = 0.5 - p.getY(i) / H; p.setZ(i, Math.sin(p.getX(i) * 9 + k) * 0.05 * q + q * q * 0.1); } g.computeVertexNormals(); g.rotateY(Math.PI / 2); g.translate(x, sag(t) - H / 2, za + (zb - za) * t); deco('cloth', tint(g, [cloth.white, cloth.cream, cloth.white, cloth.blue, cloth.red][Math.floor(r() * 5)])); }
  }

  // ---------- plaza ----------
  const lamp = (x, z) => { const y = heightAt(x, z), L = 'metalBurnt'; cyl(L, 0.13, 0.17, 0.5, x, y + 0.25, z, 8); cyl(L, 0.045, 0.075, 2.7, x, y + 1.8, z, 8); cyl(L, 0.09, 0.09, 0.07, x, y + 0.62, z, 8, { near: true }); cyl(L, 0.08, 0.05, 0.1, x, y + 3.15, z, 8); solid(L, x - 0.32, y + 2.83, z - 0.015, x + 0.32, y + 2.86, z + 0.015, near);
    const gl = new THREE.CylinderGeometry(0.17, 0.11, 0.36, 4); gl.rotateY(Math.PI / 4); gl.translate(x, y + 3.38, z); deco('cloth', tint(gl, [0.75, 0.68, 0.5])); cyl(L, 0.02, 0.23, 0.17, x, y + 3.64, z, 4, { ry: Math.PI / 4 }); cyl(L, 0.015, 0.03, 0.12, x, y + 3.78, z, 6, { near: true });
    for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) solid(L, x + a * 0.1 - 0.012, y + 3.2, z + b * 0.1 - 0.012, x + a * 0.1 + 0.012, y + 3.56, z + b * 0.1 + 0.012, near);
    world.addBox({ x: x - 0.12, y, z: z - 0.12 }, { x: x + 0.12, y: y + 3.2, z: z + 0.12 }, 'metal', {}); };
  for (const [x, z] of [[3.2, -5.2], [30.6, -5.2], [3.2, -35.6], [30.6, -35.6], [-20.4, 4.3], [-43, -4.4], [35, 4.3]]) lamp(x, z);
  const bench = (x, z, alongX, back) => { const y = heightAt(x, z), P = (mat, a, y0, b, c, y1, d) => alongX ? solid(mat, x + a, y + y0, z + b * back, x + c, y + y1, z + d * back, NC) : solid(mat, x + b * back, y + y0, z + a, x + d * back, y + y1, z + c, NC);
    for (const b of [0, 0.15, 0.3]) P('wood', -0.8, 0.43, b, 0.8, 0.47, b + 0.12); for (const q of [0.58, 0.76]) P('wood', -0.8, q, -0.09, 0.8, q + 0.12, -0.05); for (const a of [-0.68, 0.62]) { P('metalBurnt', a, 0, 0, a + 0.06, 0.43, 0.06); P('metalBurnt', a, 0, 0.34, a + 0.06, 0.43, 0.4); P('metalBurnt', a, 0.38, -0.05, a + 0.06, 0.92, 0); }
    world.addBox(alongX ? { x: x - 0.8, y, z: z - 0.42 } : { x: x - 0.42, y, z: z - 0.8 }, alongX ? { x: x + 0.8, y: y + 0.85, z: z + 0.42 } : { x: x + 0.42, y: y + 0.85, z: z + 0.8 }, 'wood', { cover: true }); };
  bench(4, -15, false, 1); bench(4, -25.5, false, 1); bench(30, -20, false, -1);
  // plátanos de la plaza, con su alcorque
  for (const [x, z] of [[4.6, -20], [29.6, -24.6]]) { K.tree(x, z, 0.95); for (const [a, b, c, d] of [[-0.8, -0.8, 0.8, -0.62], [-0.8, 0.62, 0.8, 0.8], [-0.8, -0.62, -0.62, 0.62], [0.62, -0.62, 0.8, 0.62]]) solid('trim', x + a, -0.1, z + b, x + c, 0.13, z + d, NC); }
  // puesto de mercado con toldo de lona
  { const x = 25.2, z = -16.4, w = 2.6, d = 1.3; for (const [a, b] of [[0, 0], [w, 0], [0, d], [w, d]]) solid('darkWood', x + a - 0.04, 0, z + b - 0.04, x + a + 0.04, b ? 2.05 : 2.45, z + b + 0.04, NC);
    solid('wood', x - 0.05, 0.78, z + 0.1, x + w + 0.05, 0.84, z + d, NC); solid('wood', x - 0.03, 0.3, z + d - 0.05, x + w + 0.03, 0.78, z + d - 0.02, NC); solid('wood', x, 0.25, z + 0.15, x + w, 0.29, z + d - 0.1, NC);
    for (let k = 0; k < 10; k++) { const g = new THREE.PlaneGeometry(w * 1.12 / 10, 1.72, 1, 5), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, -0.09 * Math.cos(p.getY(i) * 1.8)); g.computeVertexNormals(); g.rotateX(-Math.PI / 2 + 0.24); g.translate(x + w / 2 + (k - 4.5) * w * 1.12 / 10, 2.33, z + d / 2 + 0.05); deco('cloth', tint(g, k % 2 ? cloth.white.map(v => v * 0.85) : cloth.green)); }
    const r = rng(5), box = (bx, bz, col) => { solid('wood', bx, 0.84, bz, bx + 0.5, 0.98, bz + 0.38, NC); for (let k = 0; k < 12; k++) { const g = new THREE.IcosahedronGeometry(0.055, 1); g.translate(bx + 0.08 + (k % 4) * 0.115, 0.99 + r() * 0.03, bz + 0.08 + Math.floor(k / 4) * 0.11); g.vis = 'near'; deco('cloth', tint(g, col.map(v => v * (0.7 + r() * 0.5)))); } };
    box(x + 0.15, z + 0.55, [0.45, 0.06, 0.03]); box(x + 0.8, z + 0.55, [0.3, 0.36, 0.07]); box(x + 1.75, z + 0.55, [0.42, 0.2, 0.05]);
    world.addBox({ x: x, y: 0, z: z + 0.1 }, { x: x + w, y: 0.95, z: z + d }, 'wood', { cover: true }); }

  // ---------- iglesia ----------
  { const { x0, x1, z0, z1 } = CHURCH, a = x0 + 0.8, b = x1 - 0.8, r = rng(612), cx = (x0 + x1) / 2;
    // losas gastadas, con huecos por donde asoma la tierra
    for (let x = a; x < b - 0.1; x += 1.2) for (let z = z0 + 0.8; z < z1 - 0.85; z += 1.12) { const ed = Math.min(x - a, b - 1.2 - x), aisle = Math.abs(x + 0.6 - cx) < 1.3; if (r() < (ed < 1 ? 0.3 : aisle ? 0.03 : 0.12)) continue; const g = new THREE.PlaneGeometry(1.17, 1.09); g.rotateX(-Math.PI / 2); g.translate(0, 0.025, 0); g.rotateX((r() - 0.5) * 0.02); g.rotateZ((r() - 0.5) * 0.02); g.translate(x + 0.6, 0.03 + r() * 0.012, z + 0.56); deco('trim', g); }
    const rubble = (x, z, R, n) => { for (let k = 0; k < n; k++) { const s = 0.1 + r() * r() * 0.38, d = Math.sqrt(r()) * R, t = r() * 6.28, g = new THREE.DodecahedronGeometry(s, 0); g.scale(1.25, 0.7, 1); g.rotateY(r() * 6); g.translate(x + Math.cos(t) * d, s * 0.35 + Math.max(0, 1 - d / R) * R * 0.28, z + Math.sin(t) * d); if (s < 0.24) g.vis = 'near'; deco('stone', g); } };
    // pilares: unos en pie con el arranque del arco, otros partidos y con los tambores por el suelo
    const HP = [[6.1, 2.4, 6.1, 1.3], [5.2, 6.1, 1.7, 3.6]];
    [12.4, 21.6].forEach((px, s) => HP[s].forEach((H, k) => { const z = z0 + 5.6 + k * 4.9; solid('trim', px - 0.6, 0, z - 0.6, px + 0.6, 0.28, z + 0.6, NC); cyl('trim', 0.5, 0.56, 0.16, px, 0.36, z, 14); cyl('stone', 0.4, 0.43, H - 0.4, px, 0.4 + (H - 0.4) / 2, z, 14);
      if (H > 5) { cyl('trim', 0.62, 0.42, 0.42, px, H + 0.2, z, 12); solid('trim', px - 0.62, H + 0.4, z - 0.62, px + 0.62, H + 0.6, z + 0.62, NC); for (const d of [-1, 1]) for (let q = 0; q < 3; q++) { const g = new THREE.BoxGeometry(0.62, 0.5, 0.62); g.rotateX(d * (0.16 + q * 0.2)); g.translate(px, H + 0.85 + q * 0.44, z + d * (0.32 + q * 0.13 + q * q * 0.05)); if (q === 2 && r() < 0.5) continue; deco('stone', g); } }
      else { const g = new THREE.CylinderGeometry(0.41, 0.41, 0.85 + r() * 0.5, 14); g.rotateZ(Math.PI / 2); g.rotateY(r() * 3); g.translate(px + (s ? -1.3 : 1.3), 0.42, z + 1.4); if (s === 0) deco('stone', g); rubble(px, z, 1, 14); }
      world.addBox({ x: px - 0.45, y: 0, z: z - 0.45 }, { x: px + 0.45, y: H, z: z + 0.45 }, 'stone', { cover: true }); }));
    // bancos de verdad a los dos lados del pasillo
    for (let k = 0; k < 6; k++) for (const s of [-1, 1]) { const z = z1 - 4.6 - k * 2.15, x = cx + s * 2.65, over = r() < 0.22; if (r() < 0.16) continue; const L = 3, ry = (r() - 0.5) * (over ? 0.7 : 0.1), rx = over ? 1.35 : 0;
      for (const [w, h, d, y, v, u] of [[L, 0.05, 0.4, 0.45, 0, 0], [L, 0.42, 0.045, 0.78, 0.2, 0], [L, 0.07, 0.07, 1.0, 0.2, 0], [0.06, 0.98, 0.5, 0.49, 0, -L / 2], [0.06, 0.98, 0.5, 0.49, 0, L / 2], [L, 0.04, 0.16, 0.16, 0.42, 0]]) { const g = new THREE.BoxGeometry(w, h, d); g.translate(u, y, v); if (over) { g.rotateX(rx); g.translate(0, 0.22, -0.5); } g.rotateY(ry); g.translate(x, 0.05, z); deco(w === 0.06 ? 'darkWood' : 'wood', g); }
      world.addBox({ x: x - L / 2, y: 0, z: z - 0.3 }, { x: x + L / 2, y: over ? 0.6 : 1.0, z: z + 0.3 }, 'wood', { cover: true }); }
    // altar sobre dos gradas, mantel, candelabros y cruz
    solid('trim', cx - 4, 0, z0 + 0.8, cx + 4, 0.18, z0 + 4.2, NC); solid('trim', cx - 3.2, 0.18, z0 + 0.8, cx + 3.2, 0.34, z0 + 3.5, NC); solid('stone', cx - 1.2, 0.34, z0 + 1.6, cx + 1.2, 1.25, z0 + 2.4, NC); solid('trim', cx - 1.4, 1.25, z0 + 1.5, cx + 1.4, 1.37, z0 + 2.5, NC); solid('cloth', cx - 0.75, 0.75, z0 + 1.485, cx + 0.75, 1.385, z0 + 2.515, { collide: false, color: cloth.white });
    for (const s of [-1, 1]) { cyl('metalGrey', 0.02, 0.07, 0.42, cx + s * 1, 1.58, z0 + 2, 8, { near: true }); cyl('cloth', 0.025, 0.025, 0.22, cx + s * 1, 1.9, z0 + 2, 6, { near: true, color: cloth.white }); }
    solid('darkWood', cx - 0.07, 1.37, z0 + 1.62, cx + 0.07, 2.75, z0 + 1.72, NC); solid('darkWood', cx - 0.42, 2.2, z0 + 1.625, cx + 0.42, 2.33, z0 + 1.715, NC);
    world.addBox({ x: cx - 1.4, y: 0, z: z0 + 1.5 }, { x: cx + 1.4, y: 1.37, z: z0 + 2.5 }, 'stone', { cover: true });
    // vigas del tejado hundido, apoyadas en el muro y caídas sobre los bancos
    for (const [ax, ay, az, bx, by, bz] of [[a, 5.6, z0 + 9, 15.6, 0.3, z0 + 11.4], [a, 6.3, z0 + 13.5, 14.6, 0.4, z0 + 12.6], [b, 4.2, z0 + 17, 19.2, 0.3, z0 + 15.4], [cx - 2, 0.25, z0 + 7, cx + 1.8, 0.5, z0 + 5.2]]) { const A = new THREE.Vector3(ax, ay, az), D = new THREE.Vector3(bx, by, bz).sub(A), L = D.length(), g = new THREE.BoxGeometry(0.24, L, 0.26); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), D.clone().divideScalar(L))); g.translate(ax + D.x / 2, ay + D.y / 2, az + D.z / 2); deco('darkWood', g); }
    for (const [x, z, R, n] of [[a + 0.9, z0 + 3, 1.6, 34], [b - 0.9, z0 + 8.4, 1.7, 40], [b - 0.8, z1 - 4, 1.4, 30], [a + 0.8, z1 - 6, 1.2, 22], [15.4, z0 + 11.6, 1, 16]]) rubble(x, z, R, n);
    // tracería de los ventanales
    for (let k = 0; k < 4; k++) { const z = z0 + (k + 0.5) / 4 * (z1 - z0); solid('trim', x0 + 0.36, 2.6, z - 0.045, x0 + 0.46, 6.3, z + 0.045, NC); for (const y of [3.7, 4.8]) solid('metalBurnt', x0 + 0.39, y, z - 0.6, x0 + 0.43, y + 0.03, z + 0.6, near); }
  }
  return { signs, material: new THREE.MeshStandardMaterial({ map: signTexture(), roughness: 0.75, metalness: 0 }) };
}
