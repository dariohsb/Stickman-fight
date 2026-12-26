// Armas: datos y modelos en primera persona (manos incluidas) con animaciones de puntería, retroceso y recarga
import * as THREE from 'three';
import { buildCells } from './cells.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const WEAPONS = {
  garand: { name: 'Fusil M1 Garand', short: 'M1 Garand', mode: 'semi', dmg: 105, rpm: 330, mag: 8, reserve: 64, reload: 2.4, hip: 0.045, ads: 0.0018, rec: [0.034, 0.008], zoom: 1.45, falloff: 0.0008, sound: 'garand', slot: 0 },
  thompson: { name: 'Subfusil Thompson M1A1', short: 'Thompson', mode: 'auto', dmg: 31, rpm: 700, mag: 30, reserve: 150, reload: 2.7, hip: 0.038, ads: 0.011, rec: [0.011, 0.007], zoom: 1.22, falloff: 0.006, sound: 'thompson', slot: 0 },
  kar98: { name: 'Fusil Kar98k', short: 'Kar98k', mode: 'bolt', dmg: 115, rpm: 52, mag: 5, reserve: 40, reload: 2.9, hip: 0.05, ads: 0.0014, rec: [0.045, 0.01], zoom: 1.5, falloff: 0.0006, sound: 'kar98', slot: 0 },
  mp40: { name: 'Subfusil MP 40', short: 'MP 40', mode: 'auto', dmg: 28, rpm: 540, mag: 32, reserve: 128, reload: 2.5, hip: 0.034, ads: 0.01, rec: [0.01, 0.006], zoom: 1.22, falloff: 0.006, sound: 'mp40', slot: 0 },
  spring: { name: 'Fusil de precisión Springfield', short: 'Springfield', mode: 'bolt', dmg: 135, rpm: 50, mag: 5, reserve: 40, reload: 3.1, hip: 0.07, ads: 0.0006, rec: [0.05, 0.01], zoom: 3.4, scope: true, falloff: 0.0004, sound: 'kar98', slot: 0 },
  bar: { name: 'Fusil ametrallador BAR', short: 'BAR', mode: 'auto', dmg: 46, rpm: 480, mag: 20, reserve: 160, reload: 3.1, hip: 0.052, ads: 0.0055, rec: [0.018, 0.009], zoom: 1.35, falloff: 0.0018, sound: 'mg42', slot: 0 },
  colt: { name: 'Pistola Colt M1911', short: 'M1911', mode: 'semi', dmg: 42, rpm: 420, mag: 7, reserve: 35, reload: 1.7, hip: 0.03, ads: 0.009, rec: [0.026, 0.01], zoom: 1.15, falloff: 0.012, sound: 'colt', slot: 1 },
  mg42: { name: 'Ametralladora MG 42', short: 'MG 42', mode: 'auto', dmg: 34, rpm: 1100, mag: 50, reserve: 0, reload: 4, hip: 0.05, ads: 0.02, rec: [0.01, 0.01], zoom: 1.1, falloff: 0.002, sound: 'mg42', slot: 0 }
};

// ---------- construcción de modelos en primera persona (metros; el cañón mira hacia -z) ----------
function partsBuilder() {
  const L = { wood: [], metal: [], dark: [], brass: [], cloth: [], skin: [] };
  // cajas con aristas redondeadas: los brillos recorren los bordes como en una pieza mecanizada
  const B = (k, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) => { const g = new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * 0.28); if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); if (rz) g.rotateZ(rz); g.translate(x, y, z); L[k].push(g); return g; };
  const C = (k, r0, r1, len, x, y, z, seg = 14, rx = Math.PI / 2) => { const g = new THREE.CylinderGeometry(r0, r1, len, seg); g.rotateX(rx); g.translate(x, y, z); L[k].push(g); return g; };
  return { L, B, C };
}
// coordenadas de textura de la madera: la veta corre a lo largo del arma (eje z)
function gunUV(g) {
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (az > ax && az > ay) { uv[i * 2] = x * 4; uv[i * 2 + 1] = y * 4; } else { uv[i * 2] = z * 1.3; uv[i * 2 + 1] = (ax > ay ? y : x) * 3 + (ax > ay ? 0 : 0.37); }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g;
}
// el arma se dibuja directamente en pantalla, sin pasar por la gradación final: la misma curva (contraste, saturación y
// tonos partidos) se aplica en su sombreador; sin ella salía desvaída y rosada, como de plástico
export function gradeVM(m, wear) {
  if (m.userData.graded) return m; m.userData.graded = true;
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', `
      { vec3 c = gl_FragColor.rgb; float l = dot(c, vec3(0.299, 0.587, 0.114)); c = mix(vec3(l), c, 1.3); c = max(c - 0.018, 0.0) * 1.018; c = mix(c, c * c * (3.0 - 2.0 * c), 0.5);
        c *= mix(vec3(0.975, 1.0, 1.04), vec3(1.035, 1.0, 0.945), smoothstep(0.05, 0.75, l)); gl_FragColor.rgb = c; }`);
    // aristas gastadas: el acero asoma pulido donde más roza la mano
    if (wear) sh.fragmentShader = sh.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n { float e = smoothstep(1.05, 1.5, vColor.r) * smoothstep(0.2, 0.42, dot(texture2D(map, vMapUv * 3.0).rgb, vec3(0.5))); roughnessFactor = mix(roughnessFactor, 0.3, e); }');
  };
  m.customProgramCacheKey = () => 'vm' + (wear ? 'w' : ''); return m;
}
const wearCol = (g, on) => { const n = g.attributes.normal, c = new Float32Array(n.count * 3).fill(1); if (on) for (let i = 0; i < n.count; i++) { const m = Math.max(Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))); const v = m < 0.93 ? 1.75 : 1; c[i * 3] = v; c[i * 3 + 1] = v; c[i * 3 + 2] = v * 1.02; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; };
function finish(L, mats) {
  L.wood = L.wood.map(x => gunUV(x.index ? x.toNonIndexed() : x));
  for (const k of ['metal', 'dark']) L[k] = L[k].map(x => { const box = x.type === 'RoundedBoxGeometry' || x instanceof RoundedBoxGeometry; return wearCol(gunUV(x.index ? x.toNonIndexed() : x), box); });
  const grp = new THREE.Group();
  for (const k in L) if (L[k].length) { const g = buildCells(L[k], 1e6, ['position', 'normal', 'uv', ...(L[k][0].attributes.color ? ['color'] : [])]).geometry; const m = new THREE.Mesh(g, mats[k]); grp.add(m); }
  // silueta para descartar de antemano lo que el arma tapa (ver Pipeline.render): solo las piezas gruesas, que se pueden encoger
  const sz = new THREE.Vector3(), thick = Object.values(L).flat().filter(x => { x.computeBoundingBox(); x.boundingBox.getSize(sz); return Math.min(sz.x, sz.y, sz.z) > 0.026; });
  if (thick.length) {
    const g = mergeGeometries(thick.map(x => { const y = x.index ? x.toNonIndexed() : x, o = new THREE.BufferGeometry(); o.setAttribute('position', y.attributes.position); o.setAttribute('normal', y.attributes.normal); return o; }));
    const m = grp.userData.mask = new THREE.Mesh(g, new THREE.MeshBasicMaterial()); m.visible = false; m.frustumCulled = false; grp.add(m);
  }
  return grp;
}
// culata con perfil (extrusión lateral)
function stockShape(pts, thick) {
  const s = new THREE.Shape(); s.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 2 });
  g.translate(0, 0, -thick / 2); g.rotateY(-Math.PI / 2); // perfil en el plano z/y
  return g;
}
// manos y mangas: la derecha en la empuñadura, la izquierda bajo el guardamanos
function arms(P, lh, rh, short) {
  const { L, B, C } = P;
  // mano que rodea la pieza: palma, cuatro dedos de tres falanges doblados alrededor, nudillos y pulgar
  const bone = (a, b, r) => { const d = b.clone().sub(a), g = new THREE.CapsuleGeometry(r, d.length(), 4, 9); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); L.skin.push(g); };
  const hand = (x, y, z, grip, left) => {
    const m = left ? -1 : 1, V = (a, b, c) => new THREE.Vector3(x + a * m, y + b, z + c);
    // dorso y palma
    const p = new RoundedBoxGeometry(0.034, 0.066, 0.084, 4, 0.016); p.rotateZ(m * (left ? 0.75 : 0.35)); p.translate(x + m * 0.024, y - 0.004, z + 0.004); L.skin.push(p);
    const heel = new THREE.SphereGeometry(0.03, 12, 9); heel.scale(0.85, 1, 1.15); heel.translate(x + m * 0.02, y - 0.02, z + 0.034); L.skin.push(heel);
    const R0 = [0.0098, 0.0103, 0.01, 0.0086], len = [0.92, 1, 0.96, 0.8];
    for (let f = 0; f < 4; f++) {
      const fz = -0.034 + f * 0.0205, l = len[f], sag = f * 0.0015;
      // de los nudillos, por debajo de la pieza, hasta asomar por el otro lado
      const a = V(0.036, 0.012 - sag, fz), b = V(0.03, -0.024 * l - sag, fz - 0.003), c = V(0.002, -0.036 * l - sag, fz - 0.005), d = V(-0.026 * l, -0.02 - sag, fz - 0.004), e = V(-0.031 * l, 0.002 - sag, fz - 0.002);
      if (left) { bone(b, c, R0[f] * 1.08); bone(c, d, R0[f]); bone(d, e, R0[f] * 0.92); bone(a, b, R0[f] * 1.12); }
      else { bone(a, b, R0[f] * 1.12); bone(b, c, R0[f] * 1.05); bone(c, d, R0[f] * 0.95); }
    }
    bone(V(0.03, 0.012, 0.03), V(0.03, 0.034, 0.004), 0.0125); bone(V(0.03, 0.034, 0.004), V(left ? 0.024 : 0.012, 0.042, -0.024), 0.0108);
  };
  // antebrazos (manga y puño) hacia la cámara: tela con pliegues que se acumulan junto al puño
  const arm = (hx, hy, hz, ex, ey, ez) => {
    const a = new THREE.Vector3(hx, hy, hz), b = new THREE.Vector3(ex, ey, ez), d = b.clone().sub(a), len = d.length();
    const cuff = new THREE.CylinderGeometry(0.0405, 0.043, 0.036, 18, 1); cuff.translate(0, 0.068, 0);
    const sl = new THREE.CylinderGeometry(0.064, 0.042, len, 26, 30, true); sl.translate(0, len / 2 + 0.076, 0);
    const p = sl.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const yy = p.getY(i) - 0.076, an = Math.atan2(p.getZ(i), p.getX(i)), near = Math.exp(-yy * 7);
      const fold = Math.sin(yy * 95 + Math.sin(an * 2 + 1.3) * 2.2 + an) * (0.0012 + near * 0.0032) + Math.sin(yy * 38 - an * 2) * 0.0022 + Math.sin(an * 3 + yy * 20) * 0.0016, k = 1 + (fold + 0.003 * near) / Math.hypot(p.getX(i), p.getZ(i));
      p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k);
    }
    sl.computeVertexNormals(); { const uv = sl.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1.6, uv.getY(i) * len * 4.5); }
    const wr = new THREE.CylinderGeometry(0.031, 0.026, 0.09, 14); wr.translate(0, 0.03, 0);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    for (const [k, g] of [['cloth', sl], ['cloth', cuff], ['skin', wr]]) { g.applyQuaternion(q); g.translate(hx, hy, hz); L[k].push(g); }
  };
  hand(rh[0], rh[1], rh[2], true, false); arm(rh[0], rh[1] - 0.01, rh[2] + 0.03, rh[0] + 0.1, rh[1] - 0.2, rh[2] + 0.55);
  hand(lh[0], lh[1], lh[2], true, true); arm(lh[0], lh[1] - 0.02, lh[2] + 0.02, lh[0] - 0.22, lh[1] - 0.24, lh[2] + 0.5);
}

export function buildViewmodels(T) {
  // nogal barnizado (capa de laca con su propio brillo), acero fosfatado y pavonado
  const wood = new THREE.MeshStandardMaterial({ map: T.gunWood.map, normalMap: T.gunWood.normalMap, roughnessMap: T.gunWood.roughnessMap, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 1, metalness: 0, envMapIntensity: 0.3, color: 0xc08a6a });
  const mats = {
    // acero fosfatado (gris mate, se ve su forma con cualquier luz) y pavonado (más oscuro y con algo de brillo)
    wood, metal: new THREE.MeshStandardMaterial({ vertexColors: true, map: T.metalGrey.map, normalMap: T.metalGrey.normalMap, normalScale: new THREE.Vector2(0.4, 0.4), color: 0x4c545e, roughness: 0.46, metalness: 0.5 }),
    dark: new THREE.MeshStandardMaterial({ vertexColors: true, map: T.metalGrey.map, color: 0x343a42, roughness: 0.42, metalness: 0.55 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xc8a050, roughness: 0.3, metalness: 1 }),
    cloth: new THREE.MeshStandardMaterial({ map: T.sack.map, normalMap: T.sack.normalMap, normalScale: new THREE.Vector2(0.35, 0.35), color: 0x8f8a62, roughness: 0.95 }),
    skin: new THREE.MeshStandardMaterial({ color: 0x9c6b4c, roughness: 0.62 })
  };
  for (const k in mats) gradeVM(mats[k], k === 'metal' || k === 'dark');
  const out = {};
  // ---- M1 Garand ----
  {
    const P = partsBuilder(), { L, B, C } = P;
    const st = stockShape([[0.34, -0.03], [0.34, 0.03], [0.12, 0.012], [0.04, 0.0], [-0.02, -0.005], [-0.02, -0.035], [0.05, -0.05], [0.12, -0.045], [0.34, -0.11]], 0.044); L.wood.push(st);
    B('wood', 0.04, 0.035, 0.42, 0, -0.012, -0.24); B('wood', 0.034, 0.025, 0.2, 0, 0.016, -0.5);
    B('metal', 0.034, 0.038, 0.2, 0, 0.014, -0.06); C('metal', 0.0085, 0.0085, 0.62, 0, 0.028, -0.44); C('dark', 0.012, 0.012, 0.22, 0, 0.0, -0.58);
    B('metal', 0.02, 0.012, 0.02, 0, 0.042, -0.745); B('metal', 0.003, 0.02, 0.004, 0, 0.054, -0.745); B('metal', 0.003, 0.016, 0.012, -0.008, 0.05, -0.745); B('metal', 0.003, 0.016, 0.012, 0.008, 0.05, -0.745);
    // alza de diópter
    B('metal', 0.03, 0.022, 0.018, 0, 0.042, 0.025); { const r = new THREE.TorusGeometry(0.0078, 0.0028, 6, 18); r.translate(0, 0.064, 0.025); L.metal.push(r); }
    B('brass', 0.022, 0.006, 0.05, 0, 0.036, -0.06); // peine
    B('metal', 0.01, 0.01, 0.06, 0.02, 0.03, -0.03); // palanca de cerrojo
    B('dark', 0.006, 0.01, 0.5, -0.026, -0.03, -0.2); // correa
    // guardamonte y gatillo
    { const g = new THREE.TorusGeometry(0.022, 0.0035, 6, 16, Math.PI); g.rotateY(Math.PI / 2); g.rotateX(Math.PI); g.translate(0, -0.03, 0.0); L.metal.push(g); }
    B('dark', 0.006, 0.02, 0.006, 0, -0.035, 0.0, -0.3);
    // guardamanos superior trasero, abrazaderas, varilla de gases (operating rod) y tetón de bayoneta
    B('wood', 0.032, 0.022, 0.15, 0, 0.026, -0.245);
    B('metal', 0.044, 0.052, 0.014, 0, 0.004, -0.33); B('metal', 0.04, 0.046, 0.014, 0, 0.008, -0.605);
    B('metal', 0.009, 0.011, 0.38, 0.021, 0.012, -0.3); B('metal', 0.012, 0.014, 0.05, 0.021, 0.02, -0.11);
    B('dark', 0.012, 0.022, 0.03, 0, -0.012, -0.64);
    // receptor redondeado por arriba, con las orejas que protegen el alza; cantonera metálica
    C('metal', 0.016, 0.016, 0.15, 0, 0.022, -0.085, 16); B('metal', 0.006, 0.02, 0.03, -0.017, 0.05, 0.022); B('metal', 0.006, 0.02, 0.03, 0.017, 0.05, 0.022);
    B('metal', 0.048, 0.15, 0.012, 0, -0.04, 0.343, 0.08);
    arms(P, [0, -0.05, -0.33], [0.005, -0.06, 0.035]);
    out.garand = { model: finish(L, mats), hip: new THREE.Vector3(0.13, -0.15, -0.34), ads: new THREE.Vector3(0, -0.064, -0.33), muzzle: new THREE.Vector3(0, 0.028, -0.78) };
  }
  // ---- Kar98k y, con mira telescópica, el fusil del tirador ----
  for (const scoped of [false, true]) {
    const P = partsBuilder(), { L, B, C } = P;
    const st = stockShape([[0.34, -0.035], [0.34, 0.025], [0.12, 0.01], [0.03, 0.0], [-0.02, -0.01], [-0.02, -0.04], [0.06, -0.05], [0.12, -0.045], [0.34, -0.11]], 0.042); L.wood.push(st);
    B('wood', 0.038, 0.04, 0.5, 0, -0.01, -0.27); C('metal', 0.009, 0.0085, 0.62, 0, 0.026, -0.44);
    B('metal', 0.03, 0.034, 0.18, 0, 0.016, -0.05); B('metal', 0.07, 0.01, 0.01, 0.04, 0.03, -0.02);
    const knob = new THREE.SphereGeometry(0.011, 8, 6); knob.translate(0.075, 0.028, -0.02); L.metal.push(knob);
    B('metal', 0.026, 0.012, 0.015, 0, 0.044, -0.18); B('metal', 0.007, 0.012, 0.015, -0.0075, 0.055, -0.18); B('metal', 0.007, 0.012, 0.015, 0.0075, 0.055, -0.18);
    B('metal', 0.014, 0.012, 0.02, 0, 0.04, -0.745); B('metal', 0.003, 0.018, 0.004, 0, 0.052, -0.745);
    B('metal', 0.004, 0.016, 0.02, -0.008, 0.048, -0.745); B('metal', 0.004, 0.016, 0.02, 0.008, 0.048, -0.745);
    B('metal', 0.012, 0.012, 0.06, 0, -0.02, -0.52);
    if (scoped) {
      C('dark', 0.0135, 0.0135, 0.26, 0, 0.084, -0.03, 20); C('dark', 0.02, 0.0145, 0.05, 0, 0.084, -0.175, 20); C('dark', 0.0145, 0.019, 0.045, 0, 0.084, 0.115, 20);
      for (const z of [-0.09, 0.04]) { C('metal', 0.0175, 0.0175, 0.016, 0, 0.084, z, 20); B('metal', 0.014, 0.04, 0.016, 0, 0.055, z); }
      C('metal', 0.008, 0.008, 0.016, 0, 0.102, -0.03, 12, 0); C('metal', 0.008, 0.008, 0.016, 0.018, 0.084, -0.03, 12, 0);
    }
    arms(P, [0, -0.045, -0.3], [0.005, -0.06, 0.04]);
    out[scoped ? 'spring' : 'kar98'] = { model: finish(L, mats), hip: new THREE.Vector3(0.13, -0.15, -0.34), ads: new THREE.Vector3(0, scoped ? -0.084 : -0.061, scoped ? -0.26 : -0.33), muzzle: new THREE.Vector3(0, 0.026, -0.78) };
  }
  // ---- Thompson ----
  {
    const P = partsBuilder(), { L, B, C } = P;
    const st = stockShape([[0.36, -0.03], [0.36, 0.03], [0.12, 0.012], [0.08, 0.005], [0.08, -0.04], [0.36, -0.12]], 0.04); L.wood.push(st);
    B('metal', 0.04, 0.045, 0.27, 0, 0.012, -0.05); C('metal', 0.011, 0.011, 0.3, 0, 0.02, -0.33); C('dark', 0.016, 0.016, 0.06, 0, 0.02, -0.46);
    B('wood', 0.032, 0.07, 0.035, 0, -0.04, 0.03, 0.25); B('wood', 0.03, 0.05, 0.06, 0, -0.025, -0.2);
    B('dark', 0.025, 0.14, 0.045, 0, -0.07, -0.1); // cargador
    B('metal', 0.02, 0.008, 0.008, 0, 0.036, 0.06); { const r = new THREE.TorusGeometry(0.0072, 0.0026, 6, 16); r.translate(0, 0.046, 0.06); L.metal.push(r); } B('metal', 0.003, 0.016, 0.004, 0, 0.038, -0.47);
    B('metal', 0.012, 0.012, 0.02, 0.022, 0.03, -0.06);
    arms(P, [0, -0.06, -0.2], [0.005, -0.07, 0.04]);
    out.thompson = { model: finish(L, mats), hip: new THREE.Vector3(0.12, -0.14, -0.31), ads: new THREE.Vector3(0, -0.046, -0.3), muzzle: new THREE.Vector3(0, 0.02, -0.5) };
  }
  // ---- BAR ----
  {
    const P = partsBuilder(), { L, B, C } = P;
    L.wood.push(stockShape([[0.36, -0.03], [0.36, 0.028], [0.12, 0.014], [0.07, 0.008], [0.07, -0.04], [0.13, -0.05], [0.36, -0.115]], 0.044));
    B('metal', 0.042, 0.062, 0.25, 0, 0.004, -0.05); B('wood', 0.046, 0.048, 0.2, 0, -0.002, -0.27); B('dark', 0.05, 0.012, 0.19, 0, 0.026, -0.27);
    C('metal', 0.0105, 0.0095, 0.42, 0, 0.026, -0.55); C('metal', 0.0085, 0.0085, 0.2, 0, -0.004, -0.46); C('dark', 0.015, 0.015, 0.07, 0, 0.026, -0.77);
    B('dark', 0.028, 0.11, 0.075, 0, -0.075, -0.1, 0.06); // cargador de 20
    B('wood', 0.03, 0.085, 0.036, 0, -0.06, 0.05, 0.3);
    { const g = new THREE.TorusGeometry(0.022, 0.0035, 6, 16, Math.PI); g.rotateY(Math.PI / 2); g.rotateX(Math.PI); g.translate(0, -0.032, 0.005); L.metal.push(g); }
    B('metal', 0.028, 0.02, 0.03, 0, 0.042, 0.05); { const r = new THREE.TorusGeometry(0.0085, 0.003, 6, 18); r.translate(0, 0.066, 0.05); L.metal.push(r); }
    B('metal', 0.012, 0.02, 0.012, 0, 0.044, -0.72); B('metal', 0.003, 0.018, 0.004, 0, 0.058, -0.72);
    B('metal', 0.014, 0.01, 0.03, -0.026, 0.018, -0.1);
    for (const s of [-1, 1]) C('dark', 0.005, 0.005, 0.24, s * 0.016, 0.0, -0.6, 8); // bípode plegado
    arms(P, [0, -0.045, -0.29], [0.005, -0.06, 0.05]);
    out.bar = { model: finish(L, mats), hip: new THREE.Vector3(0.13, -0.15, -0.34), ads: new THREE.Vector3(0, -0.066, -0.33), muzzle: new THREE.Vector3(0, 0.026, -0.81) };
  }
  // ---- MP 40 ----
  {
    const P = partsBuilder(), { L, B, C } = P;
    C('metal', 0.02, 0.02, 0.3, 0, 0.01, -0.08); C('metal', 0.009, 0.009, 0.2, 0, 0.012, -0.32); B('dark', 0.022, 0.012, 0.03, 0, -0.006, -0.42);
    B('dark', 0.026, 0.06, 0.04, 0, -0.03, 0.05, 0.25); B('dark', 0.03, 0.2, 0.03, 0, -0.1, -0.12); // cargador vertical
    B('metal', 0.008, 0.008, 0.25, -0.015, 0.0, 0.2); B('metal', 0.008, 0.008, 0.25, 0.015, 0.0, 0.2); B('metal', 0.04, 0.04, 0.01, 0, -0.01, 0.32);
    B('metal', 0.004, 0.018, 0.004, 0, 0.038, -0.4); B('metal', 0.004, 0.016, 0.01, -0.005, 0.039, 0.02); B('metal', 0.004, 0.016, 0.01, 0.005, 0.039, 0.02);
    B('metal', 0.04, 0.008, 0.012, 0.025, 0.02, -0.04);
    arms(P, [0, -0.07, -0.13], [0.005, -0.06, 0.04]);
    out.mp40 = { model: finish(L, mats), hip: new THREE.Vector3(0.12, -0.14, -0.31), ads: new THREE.Vector3(0, -0.047, -0.3), muzzle: new THREE.Vector3(0, 0.012, -0.43) };
  }
  // ---- Colt M1911 ----
  {
    const P = partsBuilder(), { L, B, C } = P;
    B('metal', 0.028, 0.032, 0.2, 0, 0.02, -0.08); B('dark', 0.026, 0.02, 0.16, 0, -0.004, -0.06);
    B('wood', 0.03, 0.11, 0.045, 0, -0.06, 0.0, 0.22); B('metal', 0.006, 0.01, 0.006, 0, 0.04, -0.175); B('metal', 0.007, 0.008, 0.008, -0.0065, 0.04, 0.01); B('metal', 0.007, 0.008, 0.008, 0.0065, 0.04, 0.01);
    C('dark', 0.006, 0.006, 0.01, 0, 0.022, -0.182);
    arms(P, [-0.02, -0.06, 0.01], [0.004, -0.055, 0.01]);
    out.colt = { model: finish(L, mats), hip: new THREE.Vector3(0.11, -0.12, -0.3), ads: new THREE.Vector3(0, -0.045, -0.31), muzzle: new THREE.Vector3(0, 0.02, -0.19) };
  }
  // granada en la mano
  {
    const P = partsBuilder(), { L, B, C } = P;
    const g = new THREE.SphereGeometry(0.03, 12, 10); g.scale(1, 1.3, 1); g.translate(0, 0.0, -0.02); L.dark.push(g);
    B('metal', 0.012, 0.03, 0.012, 0, 0.045, -0.02); C('metal', 0.012, 0.012, 0.005, 0.015, 0.05, -0.02, 10, 0);
    arms(P, [-0.25, -0.15, 0.05], [0.004, -0.02, 0.01]);
    out.grenade = { model: finish(L, mats), hip: new THREE.Vector3(0.18, -0.16, -0.34), ads: new THREE.Vector3(0.18, -0.16, -0.34), muzzle: new THREE.Vector3() };
  }
  for (const k in out) out[k].model.traverse(o => { if (o.isMesh) { o.frustumCulled = false; } });
  out.mats = mats;
  return out;
}

// estado y animación del arma en primera persona
export class ViewModel {
  constructor(engine, models) {
    this.e = engine; this.models = models; this.root = new THREE.Group(); engine.vmCam.add(this.root);
    this.cur = null; this.key = null;
    this.ads = 0; this.sway = new THREE.Vector2(); this.kick = 0; this.kickRot = 0; this.reloadT = -1; this.reloadDur = 1;
    this.switchK = 0; this.sprintK = 0; this.boltT = -1; this.bob = 0; this.throwT = -1; this.meleeT = -1;
    // luz de relleno para el arma (escena aparte)
    const hemi = new THREE.HemisphereLight(0xbfcde0, 0x5a4e3e, 1.25); engine.vmScene.add(hemi); this.hemi = hemi; this.amb = 1;
    this.sun = new THREE.DirectionalLight(0xffd2a0, 2.2); engine.vmScene.add(this.sun, this.sun.target);
    engine.vmScene.environment = engine.scene.environment; engine.vmScene.environmentIntensity = 0.5; this.engine = engine;
    this.flash = new THREE.PointLight(0xffb060, 0, 2, 2); this.root.add(this.flash);
  }
  // animaciones a medias fuera (vida nueva, partida nueva)
  reset() { this.reloadT = this.boltT = this.throwT = this.meleeT = -1; this.ads = this.kick = this.kickRot = 0; }
  set(key) {
    this.reloadT = this.boltT = -1; // la recarga del arma anterior no sigue con la nueva
    if (this.key === key) return; if (this.cur) this.root.remove(this.cur.model);
    this.key = key; this.cur = this.models[key]; this.e.vmMask = this.cur && this.cur.model.userData.mask; if (this.cur) this.root.add(this.cur.model); this.switchK = 1;
  }
  fire(def) { this.kick = 1; this.kickRot = 1 + Math.random() * 0.3; this.flash.intensity = 4; this.flashT = 0.05; if (def.mode === 'bolt') this.boltT = 0; }
  reload(dur) { this.reloadT = 0; this.reloadDur = dur; }
  // bajo techo el arma recibe la misma penumbra que la habitación
  light(dt, amb) { if (Math.abs(amb - this.amb) < 0.004) return; this.amb += (amb - this.amb) * Math.min(1, dt * 5); const k = 0.35 + 0.65 * this.amb; this.hemi.intensity = 1.25 * k; this.engine.vmScene.environmentIntensity = 0.5 * k; }
  update(dt, st) {
    if (!this.cur) return;
    const k = (r) => 1 - Math.exp(-dt * r);
    this.ads += ((st.ads ? 1 : 0) - this.ads) * k(st.adsSpeed || 12);
    this.sprintK += ((st.sprint ? 1 : 0) - this.sprintK) * k(8);
    this.switchK = Math.max(0, this.switchK - dt * 3.5);
    this.sway.x += (Math.max(-1, Math.min(1, -st.dYaw * 3)) - this.sway.x) * k(10); this.sway.y += (Math.max(-1, Math.min(1, st.dPitch * 3)) - this.sway.y) * k(10);
    this.kick *= Math.exp(-dt * 16); this.kickRot *= Math.exp(-dt * 11);
    if (this.flashT > 0) { this.flashT -= dt; if (this.flashT <= 0) this.flash.intensity = 0; }
    const c = this.cur, a = this.ads, m = c.model;
    const p = new THREE.Vector3().lerpVectors(c.hip, c.ads, a);
    const bobA = (1 - a * 0.85) * st.bobAmp;
    p.x += Math.cos(st.bobPh) * 0.012 * bobA + this.sway.x * 0.012 * (1 - a * 0.7);
    p.y += -Math.abs(Math.sin(st.bobPh)) * 0.014 * bobA + this.sway.y * 0.01 * (1 - a * 0.7) + Math.sin(st.t * 1.6) * 0.0015 * (1 - a);
    p.z += this.kick * (a > 0.5 ? 0.035 : 0.06);
    let rx = this.kickRot * (a > 0.5 ? 0.035 : 0.09) + this.sway.y * 0.03, ry = this.sway.x * 0.04 * (1 - a * 0.6) + 0.05 * (1 - a), rz = this.sway.x * 0.03 - 0.06 * (1 - a);
    // carrera: el arma se cruza
    const sp = this.sprintK * (1 - a);
    p.x -= sp * 0.06; p.y -= sp * 0.05; ry += sp * 0.75; rx -= sp * 0.2; rz += sp * 0.35;
    // cambio de arma
    p.y -= this.switchK * 0.3; rx -= this.switchK * 0.8;
    // recarga: baja, gira y vuelve
    if (this.reloadT >= 0) {
      this.reloadT += dt; const t = Math.min(1, this.reloadT / this.reloadDur), e = Math.sin(t * Math.PI);
      p.y -= e * 0.07; p.x -= e * 0.03; rx += e * 0.3; rz += e * 0.55; ry -= e * 0.15;
      if (t > 0.45 && t < 0.62) p.y += Math.sin((t - 0.45) / 0.17 * Math.PI) * 0.015;
      if (this.reloadT >= this.reloadDur) this.reloadT = -1;
    }
    // cerrojo
    if (this.boltT >= 0) { this.boltT += dt; const t = this.boltT / 0.9; const e = t < 1 ? Math.sin(Math.min(1, t) * Math.PI) : 0; rz += e * 0.4; p.x += e * 0.02; rx += e * 0.08; if (t >= 1) this.boltT = -1; }
    // lanzamiento de granada
    if (this.throwT >= 0) { this.throwT += dt; const t = this.throwT / 0.55; const e = t < 0.5 ? t * 2 : 1 - (t - 0.5) * 2; p.y += e * 0.12; p.z += e * 0.15; rx -= e * 1.2; if (t >= 1) this.throwT = -1; }
    // culatazo: el arma se cruza y sale hacia delante
    if (this.meleeT >= 0) {
      this.meleeT += dt; const t = this.meleeT / 0.5, w = t < 0.22 ? t / 0.22 : 1, h = t < 0.22 ? 0 : t < 0.42 ? (t - 0.22) / 0.2 : Math.max(0, 1 - (t - 0.42) / 0.58), b = t < 0.42 ? w : Math.max(0, 1 - (t - 0.42) / 0.58);
      ry += b * 1.15; rz += b * 0.5; p.x += b * 0.05 - h * 0.17; p.y += b * 0.03 + h * 0.03; p.z += b * 0.05 - h * 0.2;
      if (t >= 1) this.meleeT = -1;
    }
    m.position.copy(p); m.rotation.set(rx, ry, rz);
    this.flash.position.copy(c.muzzle).applyEuler(m.rotation).add(m.position);
    // el sol de la escena del arma sigue la dirección real del sol respecto a la cámara
    if (st.sunDirCam) { this.sun.position.copy(st.sunDirCam).multiplyScalar(5); this.sun.intensity = st.sunVis ? 2.4 : 0.6; }
  }
}
