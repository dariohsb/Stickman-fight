// Nivel: Le Mesnil-Sauveur, Normandía, junio de 1944. Terreno, pueblo en ruinas, setos, árboles y atrezo
import { roomLight, gridPlane, furnish, WASH } from './interior.js';
import { dressVillage, CHURCH } from './village.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { World } from './world.js';
import { CellMesh, cellMesh } from './cells.js';
import { vnoise, rng, leafTex, grassTuftTex } from './tex.js';

const B = { x0: -140, x1: 140, z0: -90, z1: 90 };
const hash2 = (a, b) => { let h = (a * 374761393 + b * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// carretera: recta en el pueblo, ondulada fuera
export function roadZ(x) { return x < -50 ? Math.sin((x + 50) * 0.035) * 6 : x > 58 ? Math.sin((x - 58) * 0.04) * 5 : 0; }
const TRENCH = [[60, -9], [64, -16], [60, -24], [65, -32], [61, -41], [64, -50]];
const CRATERS = [[-84, 18, 4, 1.1], [-78, -22, 5, 1.3], [-66, 30, 3.5, 0.9], [-104, -12, 3, 0.8], [-58, -14, 3, 0.8], [-30, 10.5, 2.2, 0.5], [12, 2, 2.5, 0.6], [38, -14, 2.4, 0.6], [80, -18, 4.5, 1.2], [96, 10, 4, 1], [88, -42, 5, 1.3], [110, -20, 3.5, 0.9], [74, 28, 3, 0.8], [-112, 40, 4, 1.0], [52, 24, 3, 0.8]];
function segDist(px, pz, ax, az, bx, bz) { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz))); const ex = px - ax - dx * t, ez = pz - az - dz * t; return Math.sqrt(ex * ex + ez * ez); }
function trenchDist(x, z) { let d = 1e9; for (let i = 0; i < TRENCH.length - 1; i++) d = Math.min(d, segDist(x, z, TRENCH[i][0], TRENCH[i][1], TRENCH[i + 1][0], TRENCH[i + 1][1])); return d; }

export function heightAt(x, z) {
  // el pueblo y la carretera son llanos; los campos ondulan
  const rz = roadZ(x), dr = Math.abs(z - rz);
  const chx = Math.max(CHURCH.x0 - x, x - CHURCH.x1, CHURCH.z0 - z, z - CHURCH.z1); // el solar de la iglesia es llano
  const inVillage = chx < 6 ? Math.max(ss(6, 1, chx), ss(46, 38, Math.abs(z + 10))) : ss(62, 52, x) * ss(-58, -48, x) * ss(46, 38, Math.abs(z + 10));
  let amp = 1.9 * ss(4, 26, dr) * (1 - inVillage);
  let h = (vnoise(x * 0.018 + 50, z * 0.018 + 50, 1e6, 3) - 0.5) * 2 * amp + (vnoise(x * 0.07 + 9, z * 0.07 + 9, 1e6, 5) - 0.5) * 0.5 * amp;
  // colinas al fondo, fuera de la zona jugable
  const edge = Math.max(0, Math.abs(z) - 75) + Math.max(0, Math.abs(x) - 128);
  h += 18 * ss(0, 45, edge) + (vnoise(x * 0.03 + 7, z * 0.03 + 3, 1e6, 11) - 0.5) * 9 * ss(0, 30, edge);
  // (bucle por índice y sin Math.hypot: se llama cada fotograma por cada soldado y no debe crear basura)
  for (let i = 0; i < CRATERS.length; i++) { const C = CRATERS[i], dx = x - C[0], dz = z - C[1], r = C[2], d = C[3], q = Math.sqrt(dx * dx + dz * dz) / r; if (q < 1.35) h += q < 1 ? -d * (1 - q * q) : d * 0.35 * Math.sin((q - 1) / 0.35 * Math.PI); }
  const td = trenchDist(x, z); if (td < 1.6) h -= 1.55 * ss(1.6, 0.85, td);
  return h;
}

// alfa recortado que no desaparece a lo lejos: compensa la pérdida de cobertura de los mipmaps
// detalle de cerca: la propia textura repetida a escala fina modula el color (normalizada por su media,
// que da el último nivel de mipmap), y se desvanece con la distancia; da definición sin más memoria
function detailMap(sh, k = 4.7, amt = 0.4, tex = null) {
  // la media de la textura viene precalculada (uniforme por material); si no la hay, se lee del último mipmap
  const t = tex; sh.uniforms.dAvgInv = { value: t && t.userData.avgL ? 1 / t.userData.avgL : 0 };
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float dAvgInv;').replace('#include <map_fragment>', `#include <map_fragment>
    #ifdef USE_MAP
    { float dz = length(vViewPosition); float df = (1.0 - smoothstep(3.0, 13.0, dz)) * ${amt.toFixed(2)};
      vec2 dgx = dFdx(vMapUv), dgy = dFdy(vMapUv); // nivel de mipmap a mano: es un matiz suave y no merece filtrado anisótropo
      if (df > 0.01) { vec2 du = vMapUv * ${k.toFixed(2)} + vec2(0.37, 0.61);
        float dl = dot(textureLod(map, du, 0.5 * log2(max(1e-12, min(dot(dgx, dgx), dot(dgy, dgy)) * 0.4 + max(dot(dgx, dgx), dot(dgy, dgy)) * 0.6)) + log2(${k.toFixed(2)} * float(textureSize(map, 0).x))).rgb, vec3(0.3, 0.55, 0.15));
        float ia = dAvgInv > 0.0 ? dAvgInv : 1.0 / max(dot(textureLod(map, du, 12.0).rgb, vec3(0.3, 0.55, 0.15)), 0.02);
        diffuseColor.rgb *= mix(1.0, clamp(dl * ia, 0.55, 1.5), df); } }
    #endif`);
}
function packRough(sh) {
  sh.fragmentShader = sh.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness; vec4 nrmS = texture2D( normalMap, vNormalMapUv ); roughnessFactor *= nrmS.a;')
    .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace('vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;', 'vec3 mapN = nrmS.xyz * 2.0 - 1.0;'));
}
function mipAlpha(sh, size = 512, k = 0.3) {
  sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
    { vec2 mdx = dFdx(vMapUv * ${size}.0), mdy = dFdy(vMapUv * ${size}.0); float ml = max(0.0, 0.5 * log2(max(dot(mdx, mdx), dot(mdy, mdy)))); diffuseColor.a *= 1.0 + ml * ${k}; }`);
}
// luz de hojas y hierba: difusa más la que atraviesa la hoja (a contraluz se encienden), sin brillo especular. Dentro de una
// tarjeta de metro y medio la luz del sol, la del cielo, las de explosiones y la niebla apenas cambian: se calculan por
// vértice, y por píxel solo quedan la textura, la sombra (una lectura, ya filtrada por la tarjeta) y la mezcla.
// normal: expresión GLSL de la normal en espacio de cámara
function foliageLight(sh, k, normal, size, mipK) {
  const C = THREE.ShaderChunk, tap = /shadow = \( texture\( shadowMap[\s\S]*?\* 0\.25;/;
  const fog = C.fog_fragment.replace('gl_FragColor.rgb = mix(gl_FragColor.rgb, fCol, fogFactor);', 'vFogC = vec4(fCol, fogFactor);').replace('gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);', 'vFogC = vec4(fogColor, fogFactor);');
  sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
    varying vec3 vSunL, vAmbL; varying vec4 vFogC; uniform vec3 fogColor; uniform float fogDensity; uniform samplerCube envMap; uniform mat3 envMapRotation; uniform float envMapIntensity;
    #include <lights_pars_begin>`)
    .replace('#include <fog_vertex>', `#include <fog_vertex>
    {
    ${fog}
    }
    { vec3 upV = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz, N = ${normal}, V = normalize(-mvPosition.xyz); IncidentLight dl; vSunL = vec3(0.0);
      vAmbL = textureLod(envMap, envMapRotation * normalize(transpose(mat3(viewMatrix)) * N), 20.0).rgb * envMapIntensity * 1.15;
      #define LEAF(L) (dl.color * RECIPROCAL_PI * (saturate(dot(N, L)) + ${k.toFixed(2)} * (0.35 + saturate(-dot(N, L)) * 0.5 + pow3(saturate(dot(V, -L))) * 1.6) * vec3(0.98, 1.0, 0.56)))
      #if NUM_SUN_LIGHTS > 0
        getSunLightInfo(sunLights[0], dl); vSunL = LEAF(dl.direction) * vCloud;
      #endif
      #if NUM_POINT_LIGHTS > 0
        for (int i = 0; i < NUM_POINT_LIGHTS; i++) { getPointLightInfo(pointLights[i], mvPosition.xyz, dl); if (dl.visible) vAmbL += LEAF(dl.direction); }
      #endif
    }`);
  sh.fragmentShader = `uniform sampler2D map; varying vec2 vMapUv; varying vec3 vSunL, vAmbL; varying vec4 vFogC;
    #include <common>
    #include <color_pars_fragment>
    #include <alphatest_pars_fragment>
    #include <lights_pars_begin>
    ${C.shadowmap_pars_fragment.replace(tap, 'shadow = texture( shadowMap, shadowCoord.xyz );').replace(/return mix\( 1\.0, \( texture\( shadowMap, vec3\( c\.xy \+ o[\s\S]*?intensity \);/, 'return mix( 1.0, texture( shadowMap, c.xyz ), intensity );')}
    void main() {
      vec4 diffuseColor = texture2D(map, vMapUv);
      { vec2 mdx = dFdx(vMapUv * ${size}.0), mdy = dFdy(vMapUv * ${size}.0); float ml = max(0.0, 0.5 * log2(max(dot(mdx, mdx), dot(mdy, mdy)))); diffuseColor.a *= 1.0 + ml * ${mipK}; }
      #include <color_fragment>
      #include <alphatest_fragment>
      vec3 L = vSunL;
      #if defined( USE_SHADOWMAP ) && NUM_SUN_LIGHT_SHADOWS > 0
        if (receiveShadow) { SunLightShadow sl = sunLightShadows[0]; L *= getSunShadow(sunShadowMap[0], sl, 0); }
      #endif
      vec3 outgoingLight = mix(diffuseColor.rgb * (L + vAmbL), vFogC.rgb, vFogC.a);
      #include <opaque_fragment>
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`;
}
// ---------- utilidades de geometría ----------
// coordenadas de textura en metros del mundo, según hacia dónde mira cada cara
function worldUV(g, sc = 0.5) {
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv || new THREE.BufferAttribute(new Float32Array(p.count * 2), 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v;
    if (ay >= ax && ay >= az) { u = p.getX(i); v = p.getZ(i); } else if (ax >= az) { u = p.getZ(i); v = p.getY(i); } else { u = p.getX(i); v = p.getY(i); }
    uv.setXY(i, u * sc, v * sc);
  }
  g.setAttribute('uv', uv); return g;
}
function boxGeo(x0, y0, z0, x1, y1, z1, sc) { const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); return worldUV(g, sc); }

export function buildLevel(engine, T, q) {
  const scene = engine.scene, world = new World(B); world.heightFn = heightAt;
  const before = new Set(scene.children);
  const R = rng(1944);
  const parts = {}; // material -> geometrías
  const add = (mat, g) => { (parts[mat] || (parts[mat] = [])).push(g.index ? g : g); };
  const UVS = { stone: 0.5, plaster: 0.33, inner: 0.4, cloth: 1.4, roof: 0.5, wood: 0.5, cobble: 0.33, sack: 1, metalOlive: 0.5, metalGrey: 0.5, metalBurnt: 0.5, bark: 0.5, dirt: 0.25, darkWood: 0.5, bank: 0.25, shutter: 0.5 };
  const MATKIND = { trim: 'stone', slate: 'stone', stone: 'stone', plaster: 'stone', roof: 'stone', wood: 'wood', darkWood: 'wood', shutter: 'wood', cobble: 'stone', sack: 'sand', metalOlive: 'metal', metalGrey: 'metal', metalBurnt: 'metal', bark: 'wood', dirt: 'dirt', bank: 'dirt' };
  // caja visible + colisión
  const solid = (mat, x0, y0, z0, x1, y1, z1, o = {}) => {
    // cajas con los extremos al revés salían con las caras invertidas (negras) y con colisión vacía
    if (x0 > x1) [x0, x1] = [x1, x0]; if (y0 > y1) [y0, y1] = [y1, y0]; if (z0 > z1) [z0, z1] = [z1, z0];
    if (o.visual !== false) { const g = boxGeo(x0, y0, z0, x1, y1, z1, UVS[mat] ?? 0.5);
      if (o.cull && o.cull.length) { const ix = g.index.array, keep = []; for (const gr of g.groups) if (!o.cull.includes(gr.materialIndex)) for (let t = gr.start; t < gr.start + gr.count; t++) keep.push(ix[t]); g.setIndex(keep); g.clearGroups(); }
      if (o.color) { const n = g.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.set(o.color, i * 3); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); }
      if (o.near) g.vis = 'near'; add(mat, g); }
    if (o.collide !== false) world.addBox({ x: x0, y: y0, z: z0 }, { x: x1, y: y1, z: z1 }, MATKIND[mat] || 'stone', o);
  };
  const deco = (mat, g) => add(mat, worldUV(g, UVS[mat] ?? 0.5));
  const tint = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  const glassGeos = [];
  const info = { spawns: {}, fires: [], smokes: [], doors: [], items: [], zones: {}, mgNests: [], windows: [] };

  // ================= terreno =================
  const TW = B.x1 - B.x0 + 160, TD = B.z1 - B.z0 + 160;
  const segX = 220 + 80, segZ = 140 + 60;
  const tg = new THREE.PlaneGeometry(TW, TD, segX, segZ); tg.rotateX(-Math.PI / 2);
  const tp = tg.attributes.position, splat = new Float32Array(tp.count * 3);
  for (let i = 0; i < tp.count; i++) {
    const x = tp.getX(i), z = tp.getZ(i); tp.setY(i, heightAt(x, z));
    const rz = roadZ(x), dr = Math.abs(z - rz);
    let cob = (x > -49 && x < 57) ? ss(3.6, 3.0, dr) : 0;
    if (x > 2 && x < 32 && z < -3 && z > -37) cob = Math.max(cob, ss(0, 1.2, Math.min(x - 2, 32 - x, -3 - z, z + 37)));
    let dirt = (x <= -49 || x >= 57) ? ss(3.4, 2.2, dr) : 0;
    // rodadas y barro alrededor
    dirt = Math.max(dirt, ss(5.5, 3.3, dr) * 0.6 * (1 - cob));
    for (const [cx, cz, r] of CRATERS) dirt = Math.max(dirt, ss(r * 1.5, r * 0.8, Math.hypot(x - cx, z - cz)));
    dirt = Math.max(dirt, ss(3, 1.2, trenchDist(x, z)));
    const pn = vnoise(x * 0.06, z * 0.06, 1e6, 11); dirt = Math.max(dirt, ss(0.68, 0.8, pn) * 0.8);
    // el suelo del pueblo, fuera de calles: tierra pisada
    const inV = x > -52 && x < 58 && Math.abs(z) < 30 ? 0.5 : 0; dirt = Math.max(dirt, inV * (1 - cob));
    if (x > CHURCH.x0 && x < CHURCH.x1 && z > CHURCH.z0 && z < CHURCH.z1) { dirt = 1; cob = 0; }
    dirt *= 1 - cob;
    splat[i * 3] = Math.max(0, 1 - dirt - cob); splat[i * 3 + 1] = dirt; splat[i * 3 + 2] = cob;
  }
  tg.setAttribute('splat', new THREE.BufferAttribute(splat, 3)); tg.computeVertexNormals();
  // variación de color a gran escala (hierba seca, zonas húmedas, tono del barro): longitudes de onda de 9 m o más,
  // así que se calcula una vez por vértice en vez de en cada píxel
  const mac = new Float32Array(tp.count * 3);
  for (let i = 0; i < tp.count; i++) {
    const x = tp.getX(i), z = tp.getZ(i);
    mac[i * 3] = ss(0.5, 0.78, vnoise(x * 0.03 + 1.7, z * 0.03, 1e6, 21) * 0.7 + vnoise(x * 0.11, z * 0.11, 1e6, 22) * 0.3);
    mac[i * 3 + 1] = ss(0.55, 0.8, vnoise(x * 0.07 + 9.1, z * 0.07, 1e6, 23));
    mac[i * 3 + 2] = vnoise(x * 0.09 + 3, z * 0.09, 1e6, 24);
  }
  tg.setAttribute('mac', new THREE.BufferAttribute(mac, 3));
  // parcelas: prados de distinto verde, heno segado y tierra arada fuera de la zona de juego; de lejos
  // el paisaje deja de ser una alfombra verde uniforme y se lee la escala
  const fld = new Float32Array(tp.count * 3), FT = [[1, 1, 1], [0.8, 0.95, 0.78], [1.32, 1.12, 0.68], [1.12, 1.08, 0.86], [0.9, 1.04, 0.9]];
  for (let i = 0; i < tp.count; i++) {
    const x = tp.getX(i), z = tp.getZ(i), ca = Math.cos(0.32), sa = Math.sin(0.32);
    const u = (x * ca - z * sa) / 52, v = (x * sa + z * ca) / 38, row = Math.floor(v), col = Math.floor(u + hash2(row, 3) * 0.9);
    const id = hash2(col * 7 + 11, row * 13 + 5);
    let t = FT[Math.floor(id * FT.length)];
    const out = Math.max(x - B.x1, B.x0 - x, z - B.z1, B.z0 - z);
    if (id > 0.86 && out > 6 && splat[i * 3] > 0.5) { const k = ss(6, 14, out) * 0.9; splat[i * 3] *= 1 - k; splat[i * 3 + 1] = Math.min(1, splat[i * 3 + 1] + k); }
    const amp = 0.55 + 0.45 * ss(-30, 10, out);
    fld[i * 3] = 1 + (t[0] - 1) * amp; fld[i * 3 + 1] = 1 + (t[1] - 1) * amp; fld[i * 3 + 2] = 1 + (t[2] - 1) * amp;
  }
  // (y un moteado suave de varios metros, que antes era una lectura de textura más por píxel)
  for (let i = 0; i < tp.count; i++) { const k = 0.79 + 0.14 * vnoise(tp.getX(i) * 0.3 + 4, tp.getZ(i) * 0.3, 1e6, 25); for (let j = 0; j < 3; j++) fld[i * 3 + j] *= k; }
  tg.setAttribute('fld', new THREE.BufferAttribute(fld, 3));
  const tAO = new Float32Array(tp.count).fill(1); tg.setAttribute('tAO', new THREE.BufferAttribute(tAO, 1));
  // el suelo se ve en ángulo muy rasante: el color lleva el filtrado anisótropo más alto de cada calidad; el relieve, la
  // mitad (iba todo a 16x en todas las calidades y era la mitad del coste del suelo, que es la mitad de la imagen)
  { const mx = engine.renderer.capabilities.getMaxAnisotropy(), a = Math.min(mx, q.groundAniso || 8); for (const k of ['grass', 'dirt', 'cobble']) for (const [t, n] of [[T[k].map, a], [T[k].normalMap, Math.max(1, a / 2)]]) if (t) { t.anisotropy = n; t.needsUpdate = true; } }
  const tm = new THREE.MeshStandardMaterial({ map: T.grass.map, normalMap: T.grass.normalMap, roughness: 1, metalness: 0 });
  tm.onBeforeCompile = (sh) => {
    sh.uniforms.mapB = { value: T.dirt.map }; sh.uniforms.mapC = { value: T.cobble.map };
    sh.uniforms.nB = { value: T.dirt.normalMap }; sh.uniforms.nC = { value: T.cobble.normalMap };
    // luminancia media de cada textura (antes un textureLod al último mipmap por píxel y material)
    const Lw = new THREE.Vector3(0.3, 0.55, 0.15), lum = (t) => Math.max(t.avg ? t.avg.dot(Lw) : 0.3, 0.02);
    sh.uniforms.avgL = { value: new THREE.Vector3(1 / lum(T.grass), 1 / lum(T.dirt), 1 / lum(T.cobble)) };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 splat; attribute vec3 mac, fld; varying vec3 vSplat, vMac, vFld; varying vec2 vW; varying float vAO;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvSplat = splat.rgb; vMac = mac; vFld = fld * 2.0; vAO = splat.a; vW = (modelMatrix * vec4(position,1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D mapB, mapC, nB, nC; uniform vec3 avgL; varying vec3 vSplat, vMac, vFld; varying vec2 vW; varying float vAO;')
      .replace('#include <map_fragment>', `
        // cada fragmento solo lee las texturas de los materiales que realmente pesan en él (casi siempre uno):
        // los gradientes se calculan fuera de las ramas para que el filtrado y los mipmaps sigan siendo correctos
        vec2 uA = vW / 4.0, uC = vW / 3.0;
        vec2 gx = dFdx(vW), gy = dFdy(vW), gxA = gx / 4.0, gyA = gy / 4.0, gxC = gx / 3.0, gyC = gy / 3.0;
        vec3 w = max(vSplat, 0.0); w /= max(w.x + w.y + w.z, 1e-3);
        bool hA = w.x > 0.01, hB = w.y > 0.01, hC = w.z > 0.01;
        vec4 cT = vec4(0.0);
        if (hA) {
          vec4 cA = texture2D(map, uA);
          // variación de gran escala: claros de hierba seca y zonas húmedas más oscuras (se nota sobre todo de lejos)
          float dry = vMac.x, damp = vMac.y;
          cA.rgb *= vFld * vec3(1.3, 1.16, 0.8) * mix(vec3(1.0), vec3(1.28, 1.14, 0.72), dry * 0.75) * (1.0 - damp * 0.18);
          cT += cA * w.x;
        }
        float wet = 0.0, pud = 0.0;
        if (hB) {
          vec4 cB = texture2D(mapB, uA); cB.rgb *= 1.0 + (vMac.z - 0.5) * 0.3;
          cT += cB * w.y;
          // charcos en el barro: más oscuros, lisos y reflejan el cielo
          float dW = smoothstep(0.55, 0.9, w.y);
          if (dW > 0.0) { // (sin barro de sobra no hay charco: se ahorran los dos ruidos)
          float pn = atmN(vW * 0.21) * 0.65 + atmN(vW * 0.63 + 5.3) * 0.35;
          dW *= smoothstep(0.985, 0.998, dot(normalize(vNormal), (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)); // el agua no se queda en las cuestas
          wet = smoothstep(0.5, 0.62, pn) * dW; pud = smoothstep(0.61, 0.69, pn) * dW; }
        }
        if (hC) cT += texture2D(mapC, uC) * w.z;
        diffuseColor *= cT;
        diffuseColor.rgb *= (1.0 - wet * 0.3 - pud * 0.3) * vAO;
        // detalle fino de cerca (granos de tierra, briznas, juntas de los adoquines)
        { float dz = length(vViewPosition); float df = (1.0 - smoothstep(2.5, 12.0, dz)) * 0.45 * (1.0 - pud);
          if (df > 0.01) { vec2 dA = vW * 1.37 + 0.31, dC = vW * 1.13 + 0.77; float a2 = dot(gx, gx), b2 = dot(gy, gy), ld = 0.5 * log2(max(1e-12, min(a2, b2) * 0.4 + max(a2, b2) * 0.6)) + log2(1.37 * float(textureSize(map, 0).x)); // sin filtrado anisótropo: es un matiz
            vec3 L = vec3(0.3, 0.55, 0.15); float dl = 0.0;
            if (hA) dl += dot(textureLod(map, dA, ld).rgb, L) * avgL.x * w.x;
            if (hB) dl += dot(textureLod(mapB, dA, ld).rgb, L) * avgL.y * w.y;
            // en los adoquines el detalle es grano de tierra (la propia textura repetiría juntas dentro de cada piedra)
            if (hC) dl += dot(textureLod(mapB, dC, ld).rgb, L) * avgL.y * w.z;
            diffuseColor.rgb *= mix(1.0, clamp(dl, 0.55, 1.5), df); } }`)
      // normal y rugosidad salen de la misma lectura (la rugosidad va en el alfa del mapa de normales)
      .replace('#include <roughnessmap_fragment>', `vec4 nT = vec4(0.0);
        // a lo lejos el relieve ya es plano en los mipmaps: ni se lee
        float nd = length(vViewPosition), nk = 1.0 - smoothstep(40.0, 60.0, nd);
        if (nk <= 0.0) nT = vec4(0.5, 0.5, 1.0, 0.92); else {
        if (hA) nT += texture2D(normalMap, uA) * w.x;
        if (hB) nT += texture2D(nB, uA) * w.y;
        if (hC) nT += texture2D(nC, uC) * w.z; nT = mix(vec4(0.5, 0.5, 1.0, 0.92), nT, nk); }
        float roughnessFactor = mix(mix(roughness * nT.a, 0.45, wet), 0.06, pud);`)
      // el agua turbia de un charco refleja un cielo apagado, no el azul puro
      .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n if (pud > 0.0) { float rl = dot(radiance, vec3(0.3, 0.55, 0.15)); radiance = mix(radiance, vec3(rl) * vec3(1.06, 1.0, 0.9), pud * 0.72); }\n if (hC) { float il = dot(iblIrradiance, vec3(0.3, 0.55, 0.15)), rl = dot(radiance, vec3(0.3, 0.55, 0.15)); iblIrradiance = mix(iblIrradiance, vec3(il) * vec3(1.02, 1.0, 0.95), w.z * 0.6); radiance = mix(radiance, vec3(rl) * vec3(1.02, 1.0, 0.95), w.z * 0.6); } // las juntas de los adoquines salían de un azul irreal')
      .replace('#include <normal_fragment_maps>', `
        vec3 mapN = nT.xyz * 2.0 - 1.0;
        mapN.xy *= normalScale * (1.0 - pud * 0.92) * (1.0 - 0.45 * w.x); // el césped es blando: con todo el relieve parecía plástico ondulado
        normal = normalize( tbn * mapN );`);
  };
  // la geometría usa uv = coordenadas de mundo (para tangentes del mapa de normales)
  { const uv = tg.attributes.uv; for (let i = 0; i < tp.count; i++) uv.setXY(i, tp.getX(i) / 4, tp.getZ(i) / 4); }
  // el terreno se divide en sectores que comparten vértices: solo se dibujan los que se ven, de cerca a lejos
  {
    // de lejos cada sector usa la mitad de resolución; el borde conserva todos sus vértices, así que no se abren grietas
    const coarse = (cx, cz) => { const o = [], nx = segX + 1, V = (i, j) => (cz * TQ + j) * nx + cx * TQ + i;
      for (let j = 0; j < TQ; j += 2) for (let i = 0; i < TQ; i += 2) {
        const a = V(i, j), b = V(i, j + 2), c = V(i + 2, j + 2), d = V(i + 2, j), L = i === 0, R = i + 2 === TQ, U = j === 0, D = j + 2 === TQ;
        if (!L && !R && !U && !D) { o.push(a, b, d, b, c, d); continue; }
        const m = V(i + 1, j + 1), p = [a]; if (L) p.push(V(i, j + 1)); p.push(b); if (D) p.push(V(i + 1, j + 2)); p.push(c); if (R) p.push(V(i + 2, j + 1)); p.push(d); if (U) p.push(V(i + 1, j));
        for (let q = 0; q < p.length; q++) o.push(m, p[q], p[(q + 1) % p.length]);
      } return o; };
    const TQ = 20, TX = Math.ceil(segX / TQ), TZ = Math.ceil(segZ / TQ), idx = tg.index.array;
    const tiles = Array.from({ length: TX * TZ }, () => []);
    for (let t = 0; t < idx.length; t += 6) { const q = t / 6, k = ((((q / segX) | 0) / TQ) | 0) * TX + (((q % segX) / TQ) | 0); for (let j = 0; j < 6; j++) tiles[k].push(idx[t + j]); }
    const g = info.terrGeo = new THREE.BufferGeometry(), all = new Uint32Array(idx.length * 2), ranges = [], v = new THREE.Vector3(); let n = 0;
    for (const [k, a] of Object.entries(tg.attributes)) g.setAttribute(k, a);
    for (let k = 0; k < tiles.length; k++) { const list = tiles[k]; if (!list.length) continue; const box = new THREE.Box3(); for (const i of list) box.expandByPoint(v.fromBufferAttribute(tp, i)); all.set(list, n); const r = { start: n, count: list.length, box }; n += list.length; const lo = coarse(k % TX, (k / TX) | 0); all.set(lo, n); r.lo = { start: n, count: lo.length }; n += lo.length; ranges.push(r); }
    g.setIndex(new THREE.BufferAttribute(all.slice(0, n), 1));
    // se dibuja después de edificios, vegetación y soldados: la prueba de profundidad descarta de antemano
    // todo el suelo tapado, que es el sombreador más caro de la escena
    const m = new CellMesh(g, tm, ranges); m.lod2 = 45 * 45; m.receiveShadow = true; m.renderOrder = 1; scene.add(m); info.terrain = [m];
  }

  // ================= casas =================
  // pared con huecos (puertas/ventanas) y daños; construida por celdas de 0,4 m y fusionada en rectángulos
  const CELL = 0.4;
  const wallBoxes = [], pendingSides = [], pendingMain = [];
  function wall(mat, axis, fixed, a0, a1, y0, H, thick, openings, damage, seed, out = 0) {
    const nA = Math.round((a1 - a0) / CELL), nY = Math.round(H / CELL), r = rng(seed);
    const solidC = new Uint8Array(nA * nY);
    // perfil superior roto
    const prof = new Float32Array(nA); const hole = damage > 0 ? { c: r() * nA, w: nA * (0.25 + damage * 0.5), d: nY * damage * (0.6 + r() * 0.5) } : null;
    for (let i = 0; i < nA; i++) {
      let h = nY;
      if (hole) { const q = Math.abs(i - hole.c) / (hole.w / 2); if (q < 1) h -= hole.d * (1 - q * q) + (r() - 0.5) * 3 * damage; }
      if (damage > 0) h -= Math.floor(r() * r() * 3 * damage);
      prof[i] = Math.max(damage > 0.6 ? 2 : 4, Math.min(nY, Math.round(h)));
    }
    for (let i = 0; i < nA; i++) for (let j = 0; j < nY; j++) {
      const a = a0 + (i + 0.5) * CELL, y = (j + 0.5) * CELL;
      let s = j < prof[i];
      for (const o of openings) if (a > o.a && a < o.a + o.w && y > o.y0 && y < o.y1) s = false;
      solidC[j * nA + i] = s ? 1 : 0;
    }
    // rectángulos codiciosos
    const used = new Uint8Array(nA * nY);
    for (let j = 0; j < nY; j++) for (let i = 0; i < nA; i++) {
      const k = j * nA + i; if (!solidC[k] || used[k]) continue;
      let w = 1; while (i + w < nA && solidC[k + w] && !used[k + w]) w++;
      let h = 1; outer: while (j + h < nY) { for (let q = 0; q < w; q++) { const kk = (j + h) * nA + i + q; if (!solidC[kk] || used[kk]) break outer; } h++; }
      for (let jj = 0; jj < h; jj++) for (let q = 0; q < w; q++) used[(j + jj) * nA + i + q] = 1;
      // caras de canto: solo donde de verdad dan a un hueco (ventana, borde roto, extremo del muro). Entre bloques
      // macizos no se ven nunca y, vistas casi de filo, dejaban una línea de un píxel iluminada por el sol en las
      // fachadas en sombra; además son triángulos de más
      const sol = (ii, jj) => ii >= 0 && ii < nA && jj >= 0 && jj < nY && solidC[jj * nA + ii];
      const A0 = a0 + i * CELL, A1 = a0 + (i + w) * CELL, Y0 = y0 + j * CELL, Y1 = y0 + (j + h) * CELL, t0 = fixed - thick / 2, t1 = fixed + thick / 2;
      // grupos de BoxGeometry: 0 +x, 1 -x, 2 +y, 3 -y, 4 +z, 5 -z
      const gL = axis === 'x' ? 1 : 5, gR = axis === 'x' ? 0 : 4;
      pendingMain.push({ mat, ai: axis === 'x' ? 0 : 2, s0: i === 0, s1: i + w === nA, out, wash: houseWash, lim: axis === 'x' ? [a0 + thick, a1 - thick] : [a0, a1], a0, cull: [gL, gR, 2, 3], bx: axis === 'x' ? [A0, Y0, t0, A1, Y1, t1] : [t0, Y0, A0, t1, Y1, A1] });
      const th = 0.002;
      // tramos expuestos de cada lado (agrupando celdas seguidas)
      const runs = (n, open) => { const r = []; let s0 = -1; for (let k = 0; k <= n; k++) { const o = k < n && open(k); if (o && s0 < 0) s0 = k; if (!o && s0 >= 0) { r.push([s0, k]); s0 = -1; } } return r; };
      wallBoxes.push(pendingMain[pendingMain.length - 1].bx);
      // las caras de canto quedan pendientes: al final se descartan las que tapa otro muro (p. ej. donde dos tramos se tocan)
      const side = (a0_, y0_, a1_, y1_, g) => pendingSides.push({ mat, g, bx: axis === 'x' ? [a0_, y0_, t0, a1_, y1_, t1] : [t0, y0_, a0_, t1, y1_, a1_] });
      for (const [p0, p1] of runs(h, k => !sol(i - 1, j + k))) side(A0, y0 + (j + p0) * CELL, A0 + th, y0 + (j + p1) * CELL, gL);
      for (const [p0, p1] of runs(h, k => !sol(i + w, j + k))) side(A1 - th, y0 + (j + p0) * CELL, A1, y0 + (j + p1) * CELL, gR);
      for (const [p0, p1] of runs(w, k => !sol(i + k, j - 1))) side(a0 + (i + p0) * CELL, Y0, a0 + (i + p1) * CELL, Y0 + th, 3);
      for (const [p0, p1] of runs(w, k => !sol(i + k, j + h))) side(a0 + (i + p0) * CELL, Y1 - th, a0 + (i + p1) * CELL, Y1, 2);
    }
    // escombros al pie de las zonas rotas
    if (damage > 0.15) for (let i = 0; i < nA; i += 2) if (prof[i] < nY - 3 && r() < 0.6) {
      const a = a0 + i * CELL + r() * 0.4, out = (r() - 0.3) * 1.6;
      for (let k = 0; k < 3; k++) {
        const s = 0.18 + r() * 0.3, px = axis === 'x' ? a + (r() - 0.5) * 0.8 : fixed + out + (r() - 0.5) * 0.6, pz = axis === 'x' ? fixed + out + (r() - 0.5) * 0.6 : a + (r() - 0.5) * 0.8;
        const g = new THREE.DodecahedronGeometry(s, 0); g.scale(1, 0.6, 1.2); g.rotateY(r() * 6); g.translate(px, heightAt(px, pz) + s * 0.4, pz); deco(mat === 'plaster' ? 'stone' : mat, g);
      }
    }
    return prof;
  }
  // pintura de las contraventanas, una por casa (lineal): verde, azul, rojo almagre, gris y verde oliva desvaídos
  const PAINTS = [[0.13, 0.21, 0.14], [0.12, 0.18, 0.27], [0.32, 0.1, 0.06], [0.23, 0.23, 0.2], [0.19, 0.2, 0.09]];
  let housePaint = PAINTS[0], houseWash = WASH[0];
  // ventana: marco de madera y contraventanas
  function windowDeco(axis, fixed, a, w, y0, y1, side, thick, seed, dmg = 0) {
    const r = rng(seed), fw = 0.07;
    const P = (A0, Y0, A1, Y1, t0, t1, mat = 'darkWood') => { const o = { collide: false, color: mat === 'shutter' ? housePaint : null }; if (axis === 'x') solid(mat, A0, Y0, fixed + t0, A1, Y1, fixed + t1, o); else solid(mat, fixed + t0, Y0, A0, fixed + t1, Y1, A1, o); };
    const t = thick / 2;
    P(a, y0, a + w, y0 + fw, -t - 0.06, t + 0.06); P(a, y1 - fw, a + w, y1, -t, t);
    P(a, y0, a + fw, y1, -t, t); P(a + w - fw, y0, a + w, y1, -t, t);
    // cristales en las ventanas altas (las bajas quedan abiertas para disparar y saltar): enteros,
    // medio rotos o ya sin cristal; con el parteluz y el travesaño de madera
    if (y0 > 2) {
      const g = r() + dmg * 0.9;
      if (g < 0.8) {
        const am = a + w / 2, ym = (y0 + y1) / 2, bw = 0.045;
        P(am - bw / 2, y0, am + bw / 2, y1, -0.03, 0.03); P(a, ym - bw / 2, a + w, ym + bw / 2, -0.03, 0.03);
        const top = g < 0.55 ? y1 : ym + (r() - 0.3) * 0.3;
        const q = new THREE.PlaneGeometry(w - 2 * fw, top - y0 - fw); q.translate(0, (top + y0 + fw) / 2 - fw / 2, 0);
        if (axis === 'x') q.translate(am, 0, fixed); else { q.rotateY(Math.PI / 2); q.translate(fixed, 0, am); }
        glassGeos.push(q);
      }
    }
    // contraventanas abiertas o rotas
    if (r() < 0.75) {
      const o = side * (t + 0.05);
      if (r() < 0.8) P(a - w / 2 - 0.02, y0 + 0.05, a - 0.02, y1 - 0.05, o, o + side * 0.04, 'shutter');
      if (r() < 0.6) P(a + w + 0.02, y0 + 0.05, a + w + w / 2 + 0.02, y1 - 0.05, o, o + side * 0.04, 'shutter');
    }
  }
  function house(o) {
    const { x0, z0, w, d } = o, floors = o.floors || 1, H = floors * 3.2 + 0.4, th = 0.5, mat = o.mat || 'stone';
    const x1 = x0 + w, z1 = z0 + d, gy = 0, seed = Math.floor(x0 * 31 + z0 * 7);
    const r = rng(seed);
    { const rp = rng(seed * 7919 + 1013); rp(); rp(); housePaint = PAINTS[Math.floor(rp() * PAINTS.length)]; houseWash = WASH[Math.floor(rp() * WASH.length)]; }
    Object.assign(o, { floors, H, ruin: o.ruin || 0, roofK: o.roof ?? ((o.ruin || 0) < 0.3 ? 'intact' : o.ruin < 0.6 ? 'broken' : 'none'), open: [], walls: [] });
    const mkOpen = (len, doorAt) => {
      const ops = [];
      const nW = Math.max(1, Math.floor((len - 1.2) / 2.8));
      for (let f = 0; f < floors; f++) for (let k = 0; k < nW; k++) {
        const c = (k + 0.5) / nW * len, base = f * 3.2;
        if (f === 0 && doorAt != null && Math.abs(c - doorAt) < 1.6) continue;
        ops.push({ a: c - 0.55, w: 1.1, y0: base + 0.95, y1: base + 2.25, win: true });
      }
      if (doorAt != null) ops.push({ a: doorAt - 0.65, w: 1.3, y0: -1, y1: 2.3, door: true });
      return ops;
    };
    const dmg = o.ruin || 0;
    const sides = [
      { axis: 'x', fixed: z0 + th / 2, a0: x0, a1: x1, out: -1, door: o.door === 'n' ? (o.doorAt ?? w / 2) : null },
      { axis: 'x', fixed: z1 - th / 2, a0: x0, a1: x1, out: 1, door: o.door === 's' ? (o.doorAt ?? w / 2) : null },
      { axis: 'z', fixed: x0 + th / 2, a0: z0 + th, a1: z1 - th, out: -1, door: o.door === 'w' ? (o.doorAt ?? d / 2) - th : null },
      { axis: 'z', fixed: x1 - th / 2, a0: z0 + th, a1: z1 - th, out: 1, door: o.door === 'e' ? (o.doorAt ?? d / 2) - th : null }
    ];
    // la puerta se corre unos centímetros hasta que su hueco cuadre con una columna de la rejilla de navegación (celdas de
    // 1 m con el centro en .5); si no, en dos de cada tres casas los soldados no tenían camino para entrar
    for (const s of sides) if (s.door != null) {
      const base = s.door; let best = -1; for (let q = 0; q <= 24; q++) { const c = base + (q % 2 ? 1 : -1) * Math.ceil(q / 2) * 0.05; const i0 = Math.ceil((c - 0.65) / CELL - 0.5 + 1e-6), i1 = Math.floor((c + 0.65) / CELL - 0.5 - 1e-6), A = s.a0 + i0 * CELL, Z = s.a0 + (i1 + 1) * CELL;
        const m = Math.floor((A + Z) / 2) + 0.5, room = Math.min(m - A, Z - m) - q * 0.004; if (room > best + 1e-6) { best = room; s.door = c; } }
    }
    const profs = [];
    sides.forEach((s, si) => {
      const len = s.a1 - s.a0;
      const ops = mkOpen(len, s.door).map(p => ({ ...p, a: p.a + s.a0 }));
      // brecha extra en casas muy dañadas
      if (dmg > 0.5 && si === (seed & 3)) ops.push({ a: s.a0 + len * 0.3, w: 1.8, y0: -1, y1: 2.1 + r() * 0.8 });
      const sd = dmg * (0.5 + r() * 0.8) * (si === (seed >> 2 & 3) ? 1.3 : 0.7);
      profs.push(wall(mat, s.axis, s.fixed, s.a0, s.a1, gy, H, th, ops, Math.min(0.95, sd), seed + si * 101, s.out));
      o.walls.push({ axis: s.axis, fixed: s.fixed, out: s.out, a0: s.a0, ops, pf: profs[profs.length - 1] });
      for (const p of ops) { const y0 = Math.max(0, p.y0), c = p.a + p.w / 2, X = s.axis === 'x'; o.open.push({ x: X ? c : s.fixed, y: (y0 + p.y1) / 2, z: X ? s.fixed : c, nx: X ? 0 : -s.out, nz: X ? -s.out : 0, area: p.w * (p.y1 - y0), door: !p.win }); }
      // recercado de piedra (jambas, dintel y alféizar) donde el muro sigue en pie
      const pf = profs[profs.length - 1], tr = th / 2, T0 = s.out * (tr - 0.02), T1 = s.out * (tr + 0.045);
      const Tq = (A0, Y0, A1, Y1, ex = 0) => { const lo = s.fixed + T0, hi = s.fixed + T1 + s.out * ex; if (s.axis === 'x') solid('trim', A0, Y0, lo, A1, Y1, hi, { collide: false }); else solid('trim', lo, Y0, A0, hi, Y1, A1, { collide: false }); };
      for (const p of ops) {
        if (!p.win && !p.door) continue;
        let top = 99; for (let i = Math.max(0, Math.floor((p.a - 0.2 - s.a0) / CELL)); i <= Math.min(pf.length - 1, Math.floor((p.a + p.w + 0.2 - s.a0) / CELL)); i++) top = Math.min(top, pf[i] * CELL);
        if (top < p.y1 + 0.35) continue;
        const b = p.door ? 0 : p.y0, jw = 0.17;
        Tq(p.a - jw, b, p.a, p.y1); Tq(p.a + p.w, b, p.a + p.w + jw, p.y1); Tq(p.a - jw - 0.06, p.y1, p.a + p.w + jw + 0.06, p.y1 + 0.24, 0.01);
        if (p.win) Tq(p.a - jw - 0.06, p.y0 - 0.12, p.a + p.w + jw + 0.06, p.y0, 0.09);
      }
      // cornisa bajo el tejado e imposta entre plantas, solo en fachadas enteras
      { const lowest = Math.min(...pf) * CELL, e0 = s.axis === 'x' ? s.a0 - 0.07 : s.a0 - th, e1 = s.axis === 'x' ? s.a1 + 0.07 : s.a1 + th;
        if (lowest > H - 0.5) { Tq(e0, H - 0.3, e1, H - 0.12, 0.03); Tq(e0, H - 0.12, e1, H, 0.1); }
        if (floors > 1 && lowest > 3.6) Tq(e0, 3.02, e1, 3.18, 0); }
      for (const p of ops) if (p.win) {
        windowDeco(s.axis, s.fixed, p.a, p.w, p.y0, p.y1, s.out, th, seed + p.a * 13, dmg);
        if (p.y0 < 2) info.windows.push({ x: s.axis === 'x' ? p.a + p.w / 2 : s.fixed - s.out * 0.7, z: s.axis === 'x' ? s.fixed - s.out * 0.7 : p.a + p.w / 2, nx: s.axis === 'z' ? s.out : 0, nz: s.axis === 'x' ? s.out : 0, house: o });
      }
      if (s.door != null) info.doors.push({ x: s.axis === 'x' ? s.a0 + s.door : s.fixed, z: s.axis === 'x' ? s.fixed : s.a0 + s.door + th, house: o });
    });
    // esquinas reforzadas con sillares
    if (mat === 'plaster') for (const [cx, cz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) {
      const hh = H * (dmg > 0.4 ? 0.55 : 0.95);
      for (let y = 0; y < hh; y += 0.42) { const l = (Math.floor(y / 0.42) % 2) ? 0.55 : 0.3; const sx = cx === x0 ? 1 : -1, sz = cz === z0 ? 1 : -1; solid('stone', Math.min(cx, cx + sx * l) - 0.02, y, Math.min(cz, cz + sz * 0.12) - 0.02, Math.max(cx, cx + sx * l) + 0.02, y + 0.4, Math.max(cz, cz + sz * 0.12) + 0.02, { collide: false }); }
    }
    // zócalo
    // (solo por fuera, y cortado en puertas y boquetes: antes cruzaba el umbral como un escalón de medio metro)
    for (const s of o.walls) { const f = s.fixed + s.out * th / 2, A = s.out > 0 ? f - 0.03 : f - 0.06, Z = s.out > 0 ? f + 0.06 : f + 0.03, X = s.axis === 'x', e = X ? 0.06 : 0; let c = (X ? x0 : z0) - e; const end = (X ? x1 : z1) + e;
      const put = (b) => { if (b - c > 0.05) { if (X) solid('stone', c, 0, A, b, 0.5, Z, { collide: false }); else solid('stone', A, 0, c, Z, 0.5, b, { collide: false }); } };
      if (X || mat === 'stone') { for (const p of s.ops.filter(p => !p.win).sort((a, b) => a.a - b.a)) { put(p.a - (p.door ? 0.17 : 0)); c = p.a + p.w + (p.door ? 0.17 : 0); } put(end); } }
    // suelo interior de tablas
    solid('wood', x0 + th, 0, z0 + th, x1 - th, 0.06, z1 - th, { move: true, ray: true, visual: false });
    const slab = (sg, y) => { const g = gridPlane(1, sg, y, x0 + th, x1 - th, z0 + th, z1 - th, 0.8, x0, z0); deco('wood', g); };
    slab(1, 0.06);
    // forjado del piso superior
    if (floors > 1) {
      if (dmg < 0.55) { solid('wood', x0 + th, 3.2, z0 + th, x1 - th, 3.4, z1 - th, { move: false, cull: [2, 3] }); slab(-1, 3.2); slab(1, 3.4); }
      else { solid('wood', x0 + th, 3.2, z0 + th, x0 + w * 0.45, 3.4, z1 - th, { move: false }); for (let k = 0; k < 4; k++) { const bx = x0 + w * 0.45 + k * 0.6; solid('darkWood', bx, 3.15, z0 + th, bx + 0.18, 3.35, z0 + th + d * (0.3 + r() * 0.6), { move: false }); } }
    }
    // tejado a dos aguas (intacto, roto o inexistente)
    const roof = o.roofK;
    if (roof === 'intact') slab(-1, H - 0.02); // techo de tablas: desde la calle ya no se ven las tejas por dentro
    if (roof !== 'none') {
      const along = w >= d ? 'x' : 'z', span = along === 'x' ? d : w, len = along === 'x' ? w : d, rise = span * 0.42, ov = 0.45;
      const slope = Math.atan2(rise, span / 2), sl = Math.hypot(rise, span / 2) + ov;
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      const pieces = roof === 'intact' ? [[0, 1]] : [[0, 0.35], [0.75, 1]];
      for (const side of [-1, 1]) for (const [p0, p1] of pieces) {
        if (roof === 'broken' && side === 1 && p0 > 0) continue;
        const L = len * (p1 - p0) + (p0 === 0 ? ov : 0) + (p1 === 1 ? ov : 0);
        const g = new THREE.BoxGeometry(along === 'x' ? L : 0.14, 0.14, along === 'x' ? 0.14 : L);
        const plank = new THREE.BoxGeometry(along === 'x' ? L : sl, 0.12, along === 'x' ? sl : L);
        plank.rotateX(along === 'x' ? side * slope : 0); plank.rotateZ(along === 'z' ? -side * slope : 0);
        const mid = (p0 + p1) / 2 * len - len / 2 + (p0 === 0 ? -ov / 2 : 0) + (p1 === 1 ? ov / 2 : 0);
        const off = (span / 4 + ov / 4);
        plank.translate(along === 'x' ? cx + mid : cx + side * off, H + rise / 2 - ov * Math.tan(slope) / 2 + 0.05, along === 'x' ? cz + side * off : cz + mid);
        deco('roof', plank); g.dispose();
        world.addRayGeo(plank.clone(), 'stone');
      }
      // cumbrera de tejas
      for (const [p0, p1] of pieces) { if (roof === 'broken' && p0 > 0) continue; const L = len * (p1 - p0) + ov * 2 * (roof === 'intact' ? 1 : 0.5), mid = (p0 + p1) / 2 * len - len / 2 - (roof === 'intact' ? 0 : ov / 2), g = new THREE.CylinderGeometry(0.15, 0.15, L, 8, 1); g.rotateZ(Math.PI / 2); if (along === 'z') g.rotateY(Math.PI / 2); g.translate(along === 'x' ? cx + mid : cx, H + rise + 0.09, along === 'z' ? cz + mid : cz); deco('roof', g); }
      // vigas del tejado roto
      if (roof === 'broken') for (let k = 0; k < Math.floor(len / 1.2); k++) {
        if (r() < 0.3) continue;
        const t = (k + 0.5) / Math.floor(len / 1.2) * len;
        for (const side of [-1, 1]) {
          const g = new THREE.BoxGeometry(0.16, 0.16, Math.hypot(rise, span / 2) * (0.6 + r() * 0.4)); g.translate(0, 0, side * g.parameters.depth / 2);
          g.rotateX(-side * (Math.PI / 2 - slope) + Math.PI / 2 * side); g.rotateX(0);
          const bg = new THREE.BoxGeometry(0.16, 0.16, Math.hypot(rise, span / 2));
          bg.rotateX(side * slope); bg.translate(0, 0, 0);
          if (along === 'x') bg.translate(x0 + t, H + rise / 2, cz + side * span / 4); else { bg.rotateY(Math.PI / 2); bg.translate(cx + side * span / 4, H + rise / 2, z0 + t); }
          deco('darkWood', bg); g.dispose();
        }
      }
      // piñones triangulares
      for (const end of [0, 1]) {
        const sh = new THREE.Shape(); sh.moveTo(-span / 2, 0); sh.lineTo(span / 2, 0); sh.lineTo(0, rise * (roof === 'intact' ? 1 : 0.6 + r() * 0.3)); sh.closePath();
        const g = new THREE.ExtrudeGeometry(sh, { depth: th, bevelEnabled: false });
        if (along === 'x') { g.rotateY(Math.PI / 2); g.translate(end ? x1 - th : x0, H, cz); } else { g.translate(cx, H, end ? z1 - th : z0); }
        g.deleteAttribute('uv'); g.computeVertexNormals(); deco(mat, g);
      }
      // chimenea
      if (r() < 0.7) { const chx = x0 + w * (0.2 + r() * 0.6), chz = z0 + d * (0.25 + r() * 0.5); solid('stone', chx - 0.35, H, chz - 0.35, chx + 0.35, H + rise + 0.9, chz + 0.35, { move: false }); solid('trim', chx - 0.43, H + rise + 0.72, chz - 0.43, chx + 0.43, H + rise + 0.86, chz + 0.43, { collide: false }); for (const q of [-0.16, 0.16]) { const g = new THREE.CylinderGeometry(0.1, 0.12, 0.36, 10); g.translate(chx + q, H + rise + 1.06, chz); deco('roof', g); } }
    } else {
      // vigas carbonizadas sueltas sobre los muros
      for (let k = 0; k < 3; k++) { const y = H - 0.6 - r() * 1.2; const g = new THREE.BoxGeometry(w * (0.5 + r() * 0.4), 0.18, 0.18); g.rotateZ((r() - 0.5) * 0.5); g.translate(x0 + w / 2, y, z0 + d * (0.25 + k * 0.25)); deco('darkWood', g); }
    }
    // muebles y escombros en el interior
    const fr = rng(seed + 5);
    const ix0 = x0 + th + 0.3, ix1 = x1 - th - 0.3, iz0 = z0 + th + 0.3, iz1 = z1 - th - 0.3;
    if (fr() < 0.8) { const tx = ix0 + 0.6 + fr() * (ix1 - ix0 - 2.2), tz = iz0 + 0.6 + fr() * (iz1 - iz0 - 2); table(tx, tz, fr() * 0.4 - 0.2); o.table = [tx - 0.1, tz - 0.75, tx + 1.5, tz + 1.3]; }
    if (fr() < 0.7) { fr(); fr(); }
    furnish(o, { solid, deco, world, rng, paint: housePaint }, Math.abs(seed));
    if (dmg > 0.3) for (let k = 0; k < 10 * dmg; k++) { const px = ix0 + fr() * (ix1 - ix0), pz = iz0 + fr() * (iz1 - iz0), s = 0.2 + fr() * 0.35; const g = new THREE.DodecahedronGeometry(s, 0); g.scale(1.2, 0.5, 1); g.rotateY(fr() * 6); g.translate(px, s * 0.25, pz); deco('stone', g); }
    o.bounds = { x0, z0, x1, z1 };
    if (dmg > 0.55 && r() < 0.8) info.fires.push({ x: x0 + w * (0.3 + r() * 0.4), y: 0.3, z: z0 + d * (0.3 + r() * 0.4), s: 0.8 });
    if (dmg > 0.4) info.smokes.push({ x: x0 + w / 2, y: H * 0.6, z: z0 + d / 2, s: 1 });
    return o;
  }
  function table(x, z, rot) {
    solid('wood', x, 0.74, z, x + 1.4, 0.8, z + 0.85, { move: false });
    for (const [a, b] of [[0.05, 0.05], [1.27, 0.05], [0.05, 0.72], [1.27, 0.72]]) solid('wood', x + a, 0, z + b, x + a + 0.08, 0.74, z + b + 0.08, { collide: false });
    world.addBox({ x: x, y: 0, z: z }, { x: x + 1.4, y: 0.8, z: z + 0.85 }, 'wood', { ray: false, cover: true });
    for (const s of [-1, 1]) { const cx = x + 0.7 + s * 0.2, cz = s < 0 ? z - 0.45 : z + 1.0; solid('wood', cx - 0.2, 0.44, cz - 0.2, cx + 0.2, 0.48, cz + 0.2, { collide: false }); solid('wood', cx - 0.2, 0.48, s < 0 ? cz - 0.2 : cz + 0.16, cx + 0.2, 0.95, s < 0 ? cz - 0.16 : cz + 0.2, { collide: false }); for (const [a, b] of [[-0.18, -0.18], [0.14, -0.18], [-0.18, 0.14], [0.14, 0.14]]) solid('wood', cx + a, 0, cz + b, cx + a + 0.04, 0.44, cz + b + 0.04, { collide: false }); }
  }
  const houses = [], aoPts = []; // aoPts: [x, z, radio, intensidad] para oscurecer el suelo
  const H_ = (x0, z0, w, d, o) => houses.push(house({ x0, z0, w, d, ...o }));
  // lado norte (puertas hacia la carretera, al sur)
  H_(-50, -13, 9, 8, { mat: 'plaster', floors: 2, ruin: 0.3, door: 's' });
  H_(-38, -12, 8, 7, { mat: 'stone', floors: 2, ruin: 0.1, door: 's' });
  H_(-27, -13, 10, 8, { mat: 'stone', floors: 1, ruin: 0.7, door: 's' });
  H_(-13, -13, 8, 8, { mat: 'plaster', floors: 2, ruin: 0.45, door: 's' });
  H_(36, -13, 9, 8, { mat: 'plaster', floors: 2, ruin: 0.25, door: 's' });
  H_(48, -12, 8, 7, { mat: 'stone', floors: 1, ruin: 0.55, door: 's' });
  // lado sur (puertas al norte)
  H_(-49, 5, 8, 8, { mat: 'stone', floors: 2, ruin: 0.15, door: 'n' });
  H_(-38, 5, 9, 7, { mat: 'plaster', floors: 1, ruin: 0.5, door: 'n' });
  H_(-26, 5, 8, 8, { mat: 'stone', floors: 2, ruin: 0.75, door: 'n' });
  H_(-14, 5, 10, 8, { mat: 'plaster', floors: 2, ruin: 0.05, door: 'n' });
  H_(-1, 5, 8, 7, { mat: 'stone', floors: 1, ruin: 0.35, door: 'n' });
  H_(10, 5, 9, 8, { mat: 'plaster', floors: 2, ruin: 0.2, door: 'n' });
  const cp = house({ x0: 23, z0: 5, w: 11, d: 9, mat: 'stone', floors: 2, ruin: 0.0, door: 'n', doorAt: 3 }); houses.push(cp); info.commandPost = cp;
  H_(38, 5, 8, 7, { mat: 'plaster', floors: 1, ruin: 0.8, door: 'n' });
  // granja en ruinas junto al puesto avanzado
  H_(-70, 12, 10, 7, { mat: 'stone', floors: 1, ruin: 0.6, door: 'n' });
  H_(-104, -32, 9, 7, { mat: 'stone', floors: 1, ruin: 0.85, door: 'w' });
  // granja del cruce (extracción)
  H_(112, 16, 10, 8, { mat: 'stone', floors: 2, ruin: 0.2, door: 'n' });
  H_(100, -24, 8, 7, { mat: 'plaster', floors: 1, ruin: 0.5, door: 's' });

  // ================= iglesia =================
  {
    const x0 = 9, x1 = 25, z0 = -62, z1 = -38, th = 0.8, H = 8.5, r = rng(77);
    const ops = (len, n, door) => { const o = []; for (let k = 0; k < n; k++) { const c = (k + 0.5) / n * len; o.push({ a: c - 0.6, w: 1.2, y0: 2.6, y1: 6.6 }); } if (door != null) o.push({ a: door - 1.2, w: 2.4, y0: -1, y1: 3.6 }); return o; };
    wall('stone', 'z', x0 + th / 2, z0, z1, 0, H, th, ops(z1 - z0, 4).map(p => ({ ...p, a: p.a + z0 })), 0.45, 901);
    wall('stone', 'z', x1 - th / 2, z0, z1, 0, H, th, ops(z1 - z0, 4).map(p => ({ ...p, a: p.a + z0 })), 0.7, 903);
    wall('stone', 'x', z1 - th / 2, x0 + th, x1 - th, 0, H + 2, th, ops(x1 - x0 - 2 * th, 0, (x1 - x0) / 2 - th).map(p => ({ ...p, a: p.a + x0 + th })), 0.25, 905);
    wall('stone', 'x', z0 + th / 2, x0 + th, x1 - th, 0, H + 3, th, [{ a: (x0 + x1) / 2 - 1, w: 2, y0: 3, y1: 8 }], 0.3, 907);
    // campanario (cuadrado, cerca de la fachada)
    const tx0 = x1 - 0.2, tz0 = z1 - 6, tw = 5, TH = 15;
    wall('stone', 'x', tz0 + th / 2, tx0, tx0 + tw, 0, TH, th, [{ a: tx0 + 1.9, w: 1.2, y0: 11, y1: 13.5 }], 0.15, 911);
    wall('stone', 'x', tz0 + tw - th / 2, tx0, tx0 + tw, 0, TH, th, [{ a: tx0 + 1.9, w: 1.2, y0: 11, y1: 13.5 }, { a: tx0 + 1.6, w: 1.6, y0: -1, y1: 2.6 }], 0.2, 913);
    wall('stone', 'z', tx0 + th / 2, tz0 + th, tz0 + tw - th, 0, TH, th, [{ a: tz0 + 1.6, w: 1.2, y0: 11, y1: 13.5 }], 0.1, 915);
    wall('stone', 'z', tx0 + tw - th / 2, tz0 + th, tz0 + tw - th, 0, TH, th, [{ a: tz0 + 1.6, w: 1.2, y0: 11, y1: 13.5 }], 0.3, 917);
    // contrafuertes con remate inclinado, arcos ojivales, impostas, rosetón, portada y chapitel de pizarra
    const butt = (cx, cz, dx, dz, h) => { const w = 0.75, d = 0.85, b = new THREE.BoxGeometry(dx ? d : w, h, dx ? w : d); const p = b.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0 && (dx ? p.getX(i) * dx : p.getZ(i) * dz) > 0) p.setY(i, p.getY(i) - 0.95); b.computeVertexNormals(); b.translate(cx + dx * d / 2, h / 2 - 0.1, cz + dz * d / 2); deco('stone', b);
      solid('trim', cx + (dx ? (dx > 0 ? 0 : -d - 0.06) : -w / 2 - 0.06), 0, cz + (dz ? (dz > 0 ? 0 : -d - 0.06) : -w / 2 - 0.06), cx + (dx ? (dx > 0 ? d + 0.06 : 0) : w / 2 + 0.06), 0.7, cz + (dz ? (dz > 0 ? d + 0.06 : 0) : w / 2 + 0.06), { collide: false });
      world.addBox({ x: cx - (dx ? (dx < 0 ? d : 0) : w / 2), y: 0, z: cz - (dz ? (dz < 0 ? d : 0) : w / 2) }, { x: cx + (dx ? (dx > 0 ? d : 0) : w / 2), y: h - 0.6, z: cz + (dz ? (dz > 0 ? d : 0) : w / 2) }, 'stone', { cover: true }); };
    for (let k = 0; k <= 4; k++) { const z = z0 + 0.4 + k * (z1 - z0 - 0.8) / 4; butt(x0, z, -1, 0, 5.4); if (z < z1 - 7) butt(x1, z, 1, 0, 4.2); }
    // enjutas del arco: rellenan las esquinas altas del hueco con una curva ojival
    const arch = (axis, fixed, a, w, yTop, rise2, depth) => { for (const m of [0, 1]) { const s = new THREE.Shape(); s.moveTo(0, 0.02); s.lineTo(0, -rise2); s.quadraticCurveTo(w * 0.06, -rise2 * 0.35, w / 2 + 0.01, 0.02); s.closePath(); const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 6 }); g.translate(0, yTop, -depth / 2);
      if (m) { g.scale(-1, 1, 1); g.translate(w, 0, 0); const P = g.attributes.position; for (let t = 0; t < P.count; t += 3) { const v = [0, 1, 2].map(q => [P.getX(t + q), P.getY(t + q), P.getZ(t + q)]); P.setXYZ(t + 1, ...v[2]); P.setXYZ(t + 2, ...v[1]); } }
      if (axis === 'z') { g.rotateY(-Math.PI / 2); g.translate(fixed, 0, a); } else g.translate(a, 0, fixed); g.computeVertexNormals(); deco('stone', g); } };
    const snap = (a, w, a0) => { const i0 = Math.ceil((a - a0) / CELL - 0.5 + 1e-6), i1 = Math.floor((a + w - a0) / CELL - 0.5 - 1e-6); return [a0 + i0 * CELL, (i1 - i0 + 1) * CELL]; };
    for (let k = 0; k < 4; k++) { const c = z0 + (k + 0.5) / 4 * (z1 - z0), [a, w] = snap(c - 0.6, 1.2, z0); arch('z', x0 + th / 2, a, w, 6.4, 1.1, th); for (const s of [-1, 1]) solid('trim', x0 - 0.05, 2.5, c + s * 0.72 - 0.12, x0 + 0.05, 6.6, c + s * 0.72 + 0.12, { collide: false }); solid('trim', x0 - 0.12, 2.35, a - 0.3, x0 + 0.1, 2.55, a + w + 0.3, { collide: false }); }
    { const c = (x0 + x1) / 2, [a, w] = snap(c - 1.2, 2.4, x0 + th); arch('x', z1 - th / 2, a, w, 3.6, 1.5, th);
      for (const s of [-1, 1]) for (let q = 0; q < 3; q++) { const g = new THREE.CylinderGeometry(0.1, 0.1, 3.3, 10); g.translate(a + w / 2 + s * (w / 2 + 0.14 + q * 0.22), 1.65, z1 + 0.26 - q * 0.09); deco('trim', g); }
      solid('trim', a - 0.75, 3.3, z1 - 0.02, a + w + 0.75, 3.52, z1 + 0.36, { collide: false }); solid('trim', x0 - 0.05, 4.75, z1 - 0.02, x1 - 0.2, 4.95, z1 + 0.14, { collide: false });
      // rosetón con tracería
      const rx = a + w / 2, ry = 6.7; for (const [r1, t1] of [[1.25, 0.14], [0.42, 0.07]]) { const g = new THREE.TorusGeometry(r1, t1, 8, 28); g.translate(rx, ry, z1 + 0.05); deco('trim', g); }
      for (let q = 0; q < 8; q++) { const g = new THREE.BoxGeometry(0.8, 0.09, 0.1); g.translate(0.82, 0, 0); g.rotateZ(q / 8 * 6.283); g.translate(rx, ry, z1 + 0.05); deco('trim', g); }
      const gl = new THREE.CircleGeometry(1.24, 24); gl.translate(rx, ry, z1 + 0.025); deco('metalBurnt', gl); }
    { const cx = tx0 + tw / 2, cz = tz0 + tw / 2; for (const y of [4.6, 9.9, 14.1]) { solid('trim', tx0 - 0.1, y, tz0 - 0.1, tx0 + tw + 0.1, y + 0.22, tz0 + 0.12, { collide: false }); solid('trim', tx0 - 0.1, y, tz0 + tw - 0.12, tx0 + tw + 0.1, y + 0.22, tz0 + tw + 0.1, { collide: false }); solid('trim', tx0 - 0.1, y, tz0, tx0 + 0.12, y + 0.22, tz0 + tw, { collide: false }); solid('trim', tx0 + tw - 0.12, y, tz0, tx0 + tw + 0.1, y + 0.22, tz0 + tw, { collide: false }); }
      const sp = new THREE.ConeGeometry(tw * 0.78, 7.5, 4, 1); sp.rotateY(Math.PI / 4); sp.translate(cx, 14.3 + 3.75, cz); const sn = sp.toNonIndexed(); sn.computeVertexNormals(); deco('slate', sn);
      solid('metalBurnt', cx - 0.04, 21.7, cz - 0.04, cx + 0.04, 23.2, cz + 0.04, { collide: false }); solid('metalBurnt', cx - 0.4, 22.6, cz - 0.04, cx + 0.4, 22.68, cz + 0.04, { collide: false }); }
    // pilastras en las esquinas de la torre
    for (const [px, pz] of [[tx0, tz0], [tx0 + tw, tz0], [tx0, tz0 + tw], [tx0 + tw, tz0 + tw]]) { const ax = px === tx0 ? -0.08 : -0.5, az = pz === tz0 ? -0.08 : -0.5; for (let y = 0; y < 13.6; y += 0.46) { const e = (Math.round(y / 0.46) % 2) * 0.16; solid('trim', px + ax + (ax < -0.2 ? -e : 0), y, pz + az + (az < -0.2 ? -e : 0), px + ax + 0.58 + (ax < -0.2 ? 0 : e), y + 0.44, pz + az + 0.58 + (az < -0.2 ? 0 : e), { collide: false }); } }
    // plataforma del francotirador en la torre
    solid('wood', tx0 + th, 10.9, tz0 + th, tx0 + tw - th, 11.05, tz0 + tw - th, { move: false });
    info.sniperSpot = { x: tx0 + tw / 2, y: 11.05, z: tz0 + tw / 2 };
    info.smokes.push({ x: (x0 + x1) / 2, y: 6, z: (z0 + z1) / 2 + 3, s: 1.4 });
    info.fires.push({ x: x0 + 4, y: 0.4, z: z0 + 7, s: 1.2 });
  }

  // ================= atrezo =================
  // sacos terreros en arco o recta
  const sackMk = (a, b) => { const g = new THREE.CapsuleGeometry(0.16, 0.42, a, b); g.rotateZ(Math.PI / 2); g.scale(1, 0.62, 1.15); return g; }, sackGeo = sackMk(3, 10), sackLo = sackMk(1, 6), sackLow = [];
  function sandbags(pts, layers = 3, height) {
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1], len = Math.hypot(bx - ax, bz - az), ang = Math.atan2(bz - az, bx - ax), n = Math.max(1, Math.round(len / 0.62));
      const gy = Math.min(heightAt(ax, az), heightAt(bx, bz));
      for (let L = 0; L < layers; L++) for (let k = 0; k < n; k++) {
        const t = (k + (L % 2) * 0.5 + 0.25) / n; if (t > 1) continue;
        const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
        const ry = -ang + (R() - 0.5) * 0.25, put = (o) => { const g = o.clone(); g.rotateY(ry); g.translate(x, gy + 0.11 + L * 0.21, z); return worldUV(g, 1); };
        add('sack', put(sackGeo)); sackLow.push(put(sackLo));
      }
      // colisión en tramos de 1 m
      const m = Math.ceil(len); for (let k = 0; k < m; k++) { const t0 = k / m, t1 = (k + 1) / m; const x0 = ax + (bx - ax) * t0, z0 = az + (bz - az) * t0, x1 = ax + (bx - ax) * t1, z1 = az + (bz - az) * t1; world.addBox({ x: Math.min(x0, x1) - 0.28, y: gy - 0.5, z: Math.min(z0, z1) - 0.28 }, { x: Math.max(x0, x1) + 0.28, y: gy + 0.2 + layers * 0.21, z: Math.max(z0, z1) + 0.28 }, 'sand', { cover: true }); }
    }
  }
  const arc = (cx, cz, r, a0, a1, n = 6) => { const p = []; for (let k = 0; k <= n; k++) { const a = a0 + (a1 - a0) * k / n; p.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]); } return p; };
  // alambre de espino
  const wireMat = new THREE.MeshStandardMaterial({ color: 0x3b3a36, roughness: 0.5, metalness: 0.7 });
  const wireGeos = [];
  function barbed(ax, az, bx, bz) {
    const len = Math.hypot(bx - ax, bz - az), n = Math.ceil(len / 2.4);
    for (let k = 0; k <= n; k++) { const x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n, y = heightAt(x, z); const g = new THREE.BoxGeometry(0.06, 1.1, 0.06); g.rotateZ((R() - 0.5) * 0.2); g.translate(x, y + 0.5, z); add('darkWood', worldUV(g)); }
    const pts = []; const turns = len * 2.2;
    for (let k = 0; k <= turns * 10; k++) { const t = k / (turns * 10), a = t * turns * Math.PI * 2; const x = ax + (bx - ax) * t, z = az + (bz - az) * t; const nx = -(bz - az) / len, nz = (bx - ax) / len; pts.push(new THREE.Vector3(x + nx * Math.cos(a) * 0.4, heightAt(x, z) + 0.5 + Math.sin(a) * 0.4, z + nz * Math.cos(a) * 0.4)); }
    wireGeos.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length, 0.008, 3, false));
    const m = Math.ceil(len); for (let k = 0; k < m; k++) { const t0 = k / m, t1 = (k + 1) / m; world.addBox({ x: Math.min(ax + (bx - ax) * t0, ax + (bx - ax) * t1) - 0.4, y: heightAt(ax, az) - 0.5, z: Math.min(az + (bz - az) * t0, az + (bz - az) * t1) - 0.4 }, { x: Math.max(ax + (bx - ax) * t0, ax + (bx - ax) * t1) + 0.4, y: heightAt(ax, az) + 0.95, z: Math.max(az + (bz - az) * t0, az + (bz - az) * t1) + 0.4 }, 'metal', { ray: false }); }
  }
  // erizo checo
  function hedgehog(x, z, rot) {
    const y = heightAt(x, z);
    for (let k = 0; k < 3; k++) { const g = new THREE.BoxGeometry(2, 0.14, 0.14); if (k === 1) g.rotateZ(Math.PI / 2.6); if (k === 2) { g.rotateY(Math.PI / 2); g.rotateX(Math.PI / 2.6); } g.rotateZ(k === 0 ? -0.6 : 0); g.rotateY(rot); g.translate(x, y + 0.65, z); add('metalGrey', worldUV(g)); }
    world.addBox({ x: x - 0.7, y, z: z - 0.7 }, { x: x + 0.7, y: y + 1.2, z: z + 0.7 }, 'metal', { cover: true });
  }
  function crate(x, z, s = 1, rot = 0, y) {
    y = y ?? heightAt(x, z);
    const g = new THREE.BoxGeometry(s, s * 0.8, s * 0.7); g.rotateY(rot); g.translate(x, y + s * 0.4, z); add('wood', worldUV(g));
    for (const dy of [0.08, s * 0.72]) { const b = new THREE.BoxGeometry(s + 0.02, 0.06, s * 0.7 + 0.02); b.rotateY(rot); b.translate(x, y + dy, z); add('darkWood', worldUV(b)); }
    for (const a of [-1, 1]) for (const c of [-1, 1]) { const b = new THREE.BoxGeometry(0.09, s * 0.8 - 0.02, 0.09); b.vis = 'near'; b.translate(a * (s / 2 - 0.035), y + s * 0.4, c * (s * 0.35 - 0.035)); b.rotateY(rot); b.translate(x, 0, z); add('darkWood', worldUV(b)); }
    const e = Math.max(s, s * 0.7) * 0.55; world.addBox({ x: x - e, y, z: z - e }, { x: x + e, y: y + s * 0.8, z: z + e }, 'wood', { cover: true });
  }
  function barrel(x, z, tipped) {
    const y = heightAt(x, z), g = new THREE.CylinderGeometry(0.3, 0.3, 0.9, 16, 1);
    for (const h of [-0.445, -0.15, 0.15, 0.445]) { const rg = new THREE.TorusGeometry(0.302, Math.abs(h) > 0.4 ? 0.02 : 0.014, 3, 14); rg.vis = 'near'; rg.rotateX(Math.PI / 2); rg.translate(0, h, 0); add('metalBurnt', worldUV(tipped ? rg.rotateZ(Math.PI / 2).translate(x, y + 0.3, z) : rg.translate(x, y + 0.45, z))); }
    if (tipped) { g.rotateZ(Math.PI / 2); g.translate(x, y + 0.3, z); } else g.translate(x, y + 0.45, z);
    add('metalOlive', worldUV(g)); world.addBox({ x: x - 0.35, y, z: z - 0.35 }, { x: x + 0.35, y: y + (tipped ? 0.6 : 0.9), z: z + 0.35 }, 'metal', { cover: true });
  }
  // carro de madera
  function cart(x, z, rot) {
    const y = heightAt(x, z), grp = [];
    const bed = new THREE.BoxGeometry(2.4, 0.12, 1.3); bed.translate(0, 0.75, 0); grp.push(['wood', bed]);
    for (const s of [-1, 1]) { const side = new THREE.BoxGeometry(2.4, 0.4, 0.06); side.translate(0, 0.98, s * 0.64); grp.push(['wood', side]); const wh = new THREE.TorusGeometry(0.5, 0.06, 6, 18); wh.translate(0.1, 0.5, s * 0.75); grp.push(['darkWood', wh]); }
    const sh = new THREE.BoxGeometry(2.2, 0.08, 0.08); sh.translate(2.1, 0.55, 0.3); sh.rotateZ(-0.25); grp.push(['wood', sh]);
    for (const [m, g] of grp) { g.rotateY(rot); g.translate(x, y, z); add(m, worldUV(g)); }
    world.addBox({ x: x - 1.3, y, z: z - 1.3 }, { x: x + 1.3, y: y + 1.2, z: z + 1.3 }, 'wood', { cover: true });
  }
  // pozo
  function well(x, z) {
    const y = heightAt(x, z), g = new THREE.CylinderGeometry(0.9, 0.95, 0.9, 20, 1, true); g.translate(x, y + 0.45, z); add('stone', worldUV(g));
    const rim = new THREE.TorusGeometry(0.92, 0.12, 6, 24); rim.rotateX(Math.PI / 2); rim.translate(x, y + 0.9, z); add('stone', worldUV(rim));
    for (const s of [-1, 1]) solid('darkWood', x + s * 0.85 - 0.06, y, z - 0.06, x + s * 0.85 + 0.06, y + 2.1, z + 0.06, { collide: false });
    solid('darkWood', x - 0.95, y + 2.0, z - 0.06, x + 0.95, y + 2.12, z + 0.06, { collide: false });
    world.addBox({ x: x - 0.95, y, z: z - 0.95 }, { x: x + 0.95, y: y + 1.0, z: z + 0.95 }, 'stone', { cover: true });
  }
  // postes de telégrafo con cables
  const poleWires = [];
  function poles(pts) {
    let prev = null;
    for (const [x, z] of pts) {
      const y = heightAt(x, z), tilt = (R() - 0.5) * 0.08;
      const g = new THREE.CylinderGeometry(0.1, 0.13, 7.5, 8); g.rotateZ(tilt); g.translate(x, y + 3.75, z); add('darkWood', worldUV(g));
      const cb = new THREE.BoxGeometry(0.12, 0.1, 1.4); cb.translate(x + tilt * -7, y + 7, z); add('darkWood', worldUV(cb));
      world.addBox({ x: x - 0.15, y, z: z - 0.15 }, { x: x + 0.15, y: y + 7.5, z: z + 0.15 }, 'wood');
      if (prev) for (const s of [-0.6, 0.6]) { const a = new THREE.Vector3(prev.x, prev.y + 7.05, prev.z + s), b = new THREE.Vector3(x, y + 7.05, z + s); const m = a.clone().lerp(b, 0.5); m.y -= 0.6; poleWires.push(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, m, b), 12, 0.012, 3, false)); }
      prev = { x, y, z };
    }
  }
  // cañón antiaéreo (objetivo)
  // ---- piezas de vehículos ----
  // perfil lateral [x, y] extruido a lo ancho (chapas en ángulo, sin cajas)
  const prof = (pts, w, z = 0) => { const s = new THREE.Shape(); pts.forEach(([a, b], i) => i ? s.lineTo(a, b) : s.moveTo(a, b)); s.closePath(); const g = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1 }); g.translate(0, 0, z - w / 2); return g; };
  const near = (g) => { g.vis = 'near'; return g; };
  const disc = (r, w, x, y, z, n = 14) => { const g = new THREE.CylinderGeometry(r, r, w, n); g.rotateX(Math.PI / 2); g.translate(x, y, z); return g; };
  const rod = (r0, r1, len, n = 12) => { const g = new THREE.CylinderGeometry(r1, r0, len, n); g.rotateZ(-Math.PI / 2); g.translate(len / 2, 0, 0); return g; }; // a lo largo de +x
  // oruga: eslabones a lo largo de una vuelta con extremos redondos
  const track = (P, x0, x1, y0, r, z, w) => {
    const L = x1 - x0, per = 2 * L + 2 * Math.PI * r, n = Math.round(per / 0.17);
    for (let k = 0; k < n; k++) {
      let d = k / n * per, px, py, a;
      if (d < L) { px = x0 + d; py = y0 + 2 * r - Math.sin(d / L * Math.PI) * 0.07; a = 0; } else if ((d -= L) < Math.PI * r) { a = -d / r; px = x1 + Math.sin(-a) * r; py = y0 + r + Math.cos(a) * r; } else if ((d -= Math.PI * r) < L) { px = x1 - d; py = y0; a = Math.PI; } else { d -= L; a = Math.PI - d / r; px = x0 - Math.sin(d / r) * r; py = y0 + r - Math.cos(d / r) * r; }
      const g = new THREE.BoxGeometry(0.14, 0.055, w); g.rotateZ(a); g.translate(px, py, z); g.vis = 'near'; P('metalGrey', g);
      if (k % 2) { const t = new THREE.BoxGeometry(0.05, 0.05, w * 0.9); t.translate(0, 0.04, 0); t.rotateZ(a); t.vis = 'near'; t.translate(px, py, z); P('metalGrey', t); }
    }
    const oval = (R) => { const p = []; for (let q = 0; q <= 5; q++) { const t = q / 5 * Math.PI; p.push([x1 + Math.sin(t) * R, y0 + r + Math.cos(t) * R]); } for (let q = 0; q <= 5; q++) { const t = q / 5 * Math.PI; p.push([x0 - Math.sin(t) * R, y0 + r - Math.cos(t) * R]); } return p; };
    const s = new THREE.Shape(oval(r + 0.02).map(([a, b]) => new THREE.Vector2(a, b))); s.holes.push(new THREE.Path(oval(r - 0.05).map(([a, b]) => new THREE.Vector2(a, b))));
    const f = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false }); f.translate(0, 0, z - w / 2); f.vis = 'far'; P('metalGrey', f);
  };
  function flak(x, z) {
    const y = heightAt(x, z), EL = 0.55;
    const P = (m, g) => { g.translate(x, y, z); add(m, worldUV(g)); }, up = (g, a, b, c = 0) => { g.rotateZ(EL); g.translate(a, b, c); return g; };
    // afuste en cruz con patas y husillos de nivelación
    for (const r of [0, Math.PI / 2]) { const g = prof([[-2.5, 0.28], [-2.3, 0.44], [-0.5, 0.56], [0.5, 0.56], [2.3, 0.44], [2.5, 0.28], [2.3, 0.22], [-2.3, 0.22]], 0.34); g.rotateY(r); P('metalOlive', g); }
    for (const [a, b] of [[2.4, 0], [-2.4, 0], [0, 2.4], [0, -2.4]]) { const g = new THREE.CylinderGeometry(0.28, 0.34, 0.1, 12); g.translate(a, 0.06, b); P('metalGrey', g); const h = new THREE.CylinderGeometry(0.06, 0.06, 0.62, 8); h.translate(a, 0.36, b); P('metalGrey', h); }
    const ped = new THREE.CylinderGeometry(0.42, 0.72, 0.85, 16); ped.translate(0, 0.95, 0); P('metalOlive', ped); const ring = new THREE.CylinderGeometry(0.62, 0.62, 0.12, 18); ring.translate(0, 1.4, 0); P('metalGrey', ring);
    for (const s of [-1, 1]) {
      P('metalOlive', prof([[-0.8, 1.45], [0.55, 1.45], [0.35, 2.35], [0, 2.6], [-0.35, 2.35]], 0.1, s * 0.42)); // gualderas
      P('metalOlive', prof([[0.78, 1.35], [0.84, 1.35], [0.62, 2.95], [0.56, 2.95]], 0.95, s * 0.72)); // escudo partido en dos, inclinado
      const wh = new THREE.TorusGeometry(0.19, 0.018, 6, 18); wh.rotateY(Math.PI / 2 * 0.2); wh.translate(-0.45, 1.95, s * 0.62); P('metalGrey', wh); P('metalGrey', disc(0.03, 0.2, -0.45, 1.95, s * 0.54, 8)); // volantes
      const st = new THREE.CylinderGeometry(0.2, 0.18, 0.05, 12); st.translate(-1.15, 1.25, s * 0.75); P('metalGrey', st); const ar = new THREE.BoxGeometry(0.8, 0.06, 0.08); ar.rotateZ(0.12); ar.translate(-0.8, 1.3, s * 0.6); P('metalOlive', ar);
    }
    P('metalGrey', disc(0.12, 1.05, 0, 2.38, 0)); // muñones
    P('metalOlive', up(prof([[-1.15, -0.2], [1.7, -0.14], [1.7, 0.02], [-1.15, 0.06]], 0.36), 0, 2.38)); const br = new THREE.BoxGeometry(0.55, 0.46, 0.44); br.translate(-1.1, 0.14, 0); P('metalGrey', up(br, 0, 2.38)); // cuna y cierre
    for (const [r, o, c] of [[0.075, 0.33, 0.1], [0.075, 0.33, -0.1]]) { const g = rod(r, r, 2.1, 10); g.translate(-0.7, o, c); P('metalOlive', up(g, 0, 2.38)); } // recuperadores
    for (const [r0, r1, a, l] of [[0.14, 0.13, -0.85, 1.5], [0.105, 0.09, 0.65, 1.9], [0.085, 0.075, 2.5, 2.1]]) { const g = rod(r0, r1, l, 14); g.translate(a, 0.14, 0); P('metalGrey', up(g, 0, 2.38)); }
    for (const [r, a, l] of [[0.115, 4.55, 0.16], [0.09, 4.7, 0.12], [0.115, 4.8, 0.14]]) { const g = rod(r, r, l, 12); g.translate(a, 0.14, 0); P('metalBurnt', up(g, 0, 2.38)); }
    world.addBox({ x: x - 0.9, y, z: z - 0.9 }, { x: x + 0.9, y: y + 2.8, z: z + 0.9 }, 'metal');
    world.addBox({ x: x - 2.6, y, z: z - 0.25 }, { x: x + 2.6, y: y + 0.5, z: z + 0.25 }, 'metal', { move: false }); world.addBox({ x: x - 0.25, y, z: z - 2.6 }, { x: x + 0.25, y: y + 0.5, z: z + 2.6 }, 'metal', { move: false });
    // munición apilada
    for (let k = 0; k < 4; k++) crate(x - 3.6 + k * 0.05, z + 2.4 - k * 0.7, 0.7, 0.1);
    return { x, y, z };
  }
  // vehículos destruidos
  function halftrack(x, z, rot) {
    const y = heightAt(x, z), list = [];
    const P = (m, g) => list.push([m, g]);
    // bañera, capó con rejilla y caja blindada de costados inclinados, abierta por arriba
    P('metalBurnt', prof([[-2.75, 0.62], [3.3, 0.62], [3.3, 0.85], [-2.75, 0.85]], 1.5));
    P('metalBurnt', prof([[1.55, 0.85], [3.75, 0.85], [3.7, 1.42], [1.9, 1.62], [1.55, 1.62]], 1.3));
    for (let k = 0; k < 5; k++) { const g = new THREE.BoxGeometry(0.03, 0.05, 1.0); g.translate(3.76 - k * 0.006, 0.95 + k * 0.1, 0); P('metalGrey', near(g)); }
    P('metalBurnt', prof([[1.5, 1.6], [1.56, 1.6], [1.2, 2.2], [1.14, 2.2]], 1.75)); for (const s of [-1, 1]) { const v = new THREE.BoxGeometry(0.05, 0.13, 0.5); v.rotateZ(0.54); v.translate(1.4, 1.93, s * 0.42); P('metalGrey', v); }
    for (const s of [-1, 1]) {
      const side = prof([[-2.8, 0], [1.5, 0], [1.15, 0.95], [-2.7, 0.95]], 0.05); side.rotateX(s * 0.2); side.translate(0, 1.15, s * 0.92); P('metalBurnt', side);
      const fl = new THREE.BoxGeometry(4.3, 0.05, 0.5); fl.translate(-0.65, 1.13, s * 0.98); P('metalBurnt', fl);
      const fen = prof([[2.0, 1.02], [2.2, 1.18], [3.2, 1.18], [3.55, 0.92], [3.5, 0.9], [3.15, 1.13], [2.25, 1.13], [2.04, 1.0]], 0.42, s * 0.92); P('metalBurnt', fen);
      const ty = new THREE.TorusGeometry(0.36, 0.13, 8, 20); ty.translate(2.85, 0.48, s * 0.95); P('metalBurnt', ty); P('metalGrey', disc(0.27, 0.14, 2.85, 0.48, s * 0.95)); P('metalGrey', disc(0.09, 0.24, 2.85, 0.48, s * 0.98, 8));
      track(P, -2.35, 0.55, 0.05, 0.4, s * 0.95, 0.36); for (let k = 0; k < 6; k++) { P('metalGrey', disc(k % 5 ? 0.3 : 0.36, 0.2, -2.35 + k * 0.58, 0.44, s * 0.95)); P('metalBurnt', near(disc(0.1, 0.27, -2.35 + k * 0.58, 0.44, s * 0.95, 8))); }
      const bn = new THREE.BoxGeometry(2.8, 0.06, 0.36); bn.translate(-1.1, 1.5, s * 0.6); P('metalGrey', bn);
    }
    const back = new THREE.BoxGeometry(0.05, 0.95, 1.7); back.rotateZ(-0.08); back.translate(-2.75, 1.6, 0); P('metalBurnt', back); const roll = disc(0.13, 1.3, 3.95, 0.72, 0, 12); P('metalGrey', roll);
    const post = new THREE.CylinderGeometry(0.03, 0.03, 0.6, 8); post.translate(1.05, 2.35, 0.1); P('metalGrey', post); const mg = rod(0.045, 0.03, 1.1, 8); mg.rotateZ(0.12); mg.translate(0.75, 2.66, 0.1); P('metalGrey', mg);
    for (const [m, g] of list) { g.rotateY(rot); g.translate(x, y, z); add(m, worldUV(g)); }
    const c = Math.cos(rot), s = Math.sin(rot), ex = Math.abs(c) * 3.4 + Math.abs(s) * 1.1, ez = Math.abs(s) * 3.4 + Math.abs(c) * 1.1;
    world.addBox({ x: x - ex, y, z: z - ez }, { x: x + ex, y: y + 2.1, z: z + ez }, 'metal', { cover: true });
    info.smokes.push({ x, y: y + 2, z, s: 0.7 });
  }
  function tank(x, z, rot) {
    const y = heightAt(x, z) - 0.15, list = [];
    const P = (m, g) => list.push([m, g]), T = (m, g) => { g.translate(-0.2, 0, 0); g.rotateY(0.5); list.push([m, g]); };
    // casco: bañera entre las orugas y barcaza superior de chapas en ángulo
    P('metalBurnt', prof([[-3.0, 0.55], [-3.2, 1.1], [3.25, 1.1], [3.35, 0.85], [2.9, 0.5]], 1.9));
    P('metalBurnt', prof([[-3.25, 1.12], [-3.05, 1.82], [1.75, 1.9], [3.4, 1.12]], 2.95));
    for (const s of [-1, 1]) {
      track(P, -2.75, 2.8, 0.06, 0.5, s * 1.32, 0.52);
      for (let k = 0; k < 6; k++) { const a = -2.1 + k * 0.84; P('metalGrey', disc(0.4, 0.34, a, 0.5, s * 1.32, 16)); P('metalBurnt', near(disc(0.25, 0.4, a, 0.5, s * 1.32, 12))); P('metalGrey', near(disc(0.09, 0.46, a, 0.5, s * 1.32, 8))); }
      for (const a of [-2.75, 2.8]) { P('metalGrey', disc(0.42, 0.3, a, 0.58, s * 1.32, 12)); for (let q = 0; q < 6; q++) { const g = disc(0.075, 0.33, Math.cos(q * 1.047) * 0.26, Math.sin(q * 1.047) * 0.26, 0, 8); g.translate(a, 0.58, s * 1.32); P('metalBurnt', near(g)); } }
      const sk = prof([[-2.9, 1.0], [0.6, 1.0], [0.5, 1.35], [-2.9, 1.35]], 0.03, s * 1.66); P('metalBurnt', sk); // faldones (faltan los delanteros)
      const box = new THREE.BoxGeometry(0.9, 0.28, 0.34); box.translate(-2.2, 1.98, s * 1.2); P('metalOlive', box);
      const ex = new THREE.CylinderGeometry(0.09, 0.09, 0.7, 10); ex.translate(-3.3, 1.65, s * 0.45); P('metalGrey', ex);
      const hk = new THREE.TorusGeometry(0.1, 0.03, 5, 12); hk.translate(3.4, 0.95, s * 0.7); P('metalGrey', hk);
    }
    for (let k = 0; k < 4; k++) { const g = new THREE.BoxGeometry(0.16, 0.05, 0.52); g.rotateZ(-0.44); g.translate(2.3 + k * 0.17, 1.68 - k * 0.08, -0.55); P('metalGrey', g); } // eslabones de repuesto en el frontal
    for (let k = 0; k < 7; k++) { const g = new THREE.BoxGeometry(0.05, 0.03, 1.5); g.translate(-2.9 + k * 0.16, 1.86, 0); P('metalGrey', near(g)); } // rejilla del motor
    P('metalGrey', disc(0.13, 0.25, 2.6, 1.55, 0.6, 10));
    // torre: planta alargada de paredes inclinadas, mantelete, cúpula con la trampilla abierta y cajón trasero
    const plan = [[1.3, 0.55], [1.3, -0.55], [0.7, -1.05], [-0.9, -1.05], [-1.35, -0.6], [-1.35, 0.6], [-0.9, 1.05], [0.7, 1.05]], sh = new THREE.Shape(); plan.forEach(([a, b], i) => i ? sh.lineTo(a, b) : sh.moveTo(a, b)); sh.closePath();
    const tur = new THREE.ExtrudeGeometry(sh, { depth: 0.82, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 1 }); { const p = tur.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 - 0.2 * p.getZ(i) / 0.82; p.setX(i, p.getX(i) * k); p.setY(i, p.getY(i) * k); } } tur.rotateX(-Math.PI / 2); tur.computeVertexNormals(); tur.translate(0, 1.94, 0); T('metalBurnt', tur);
    const rg = new THREE.CylinderGeometry(1.05, 1.05, 0.12, 20); rg.translate(0, 1.92, 0); T('metalGrey', rg);
    T('metalBurnt', disc(0.34, 1.0, 1.2, 2.36, 0, 14));
    for (const [m, r0, r1, a, l] of [['metalBurnt', 0.2, 0.16, 1.35, 0.55], ['metalGrey', 0.115, 0.095, 1.9, 1.7], ['metalGrey', 0.09, 0.08, 3.6, 1.0], ['metalBurnt', 0.14, 0.14, 4.6, 0.16], ['metalGrey', 0.1, 0.1, 4.76, 0.12], ['metalBurnt', 0.14, 0.14, 4.88, 0.16]]) { const g = rod(r0, r1, l, 14); g.translate(a - 1.2, 0, 0); g.rotateZ(-0.1); g.translate(1.2, 2.36, 0); T(m, g); }
    const cu = new THREE.CylinderGeometry(0.33, 0.37, 0.24, 14); cu.translate(-0.45, 2.9, 0.38); T('metalBurnt', cu); const ha = new THREE.CylinderGeometry(0.31, 0.31, 0.04, 14); ha.rotateZ(1.25); ha.translate(-0.88, 3.24, 0.38); T('metalGrey', ha);
    const h2 = new THREE.CylinderGeometry(0.26, 0.26, 0.05, 12); h2.translate(0.2, 2.82, -0.4); T('metalGrey', h2); const bin = new THREE.BoxGeometry(0.45, 0.42, 1.2); bin.translate(-1.5, 2.35, 0); T('metalOlive', bin);
    for (const [m, g] of list) { g.rotateY(rot); g.translate(x, y, z); add(m, worldUV(g)); }
    const c = Math.cos(rot), s = Math.sin(rot), ex = Math.abs(c) * 3.5 + Math.abs(s) * 1.9, ez = Math.abs(s) * 3.5 + Math.abs(c) * 1.9;
    world.addBox({ x: x - ex, y, z: z - ez }, { x: x + ex, y: y + 2.9, z: z + ez }, 'metal', { cover: true });
    info.smokes.push({ x, y: y + 2.8, z, s: 1.2 }); info.fires.push({ x: x - 0.3, y: y + 2.9, z, s: 0.6 });
  }
  // empalizada de madera
  function fence(ax, az, bx, bz) {
    const len = Math.hypot(bx - ax, bz - az), n = Math.ceil(len / 2);
    for (let k = 0; k <= n; k++) { if (R() < 0.15) continue; const x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n, y = heightAt(x, z); const g = new THREE.BoxGeometry(0.1, 1.1, 0.1); g.rotateZ((R() - 0.5) * 0.15); g.translate(x, y + 0.55, z); add('darkWood', worldUV(g)); }
    for (const h of [0.45, 0.9]) for (let k = 0; k < n; k++) { if (R() < 0.2) continue; const x0 = ax + (bx - ax) * k / n, z0 = az + (bz - az) * k / n, x1 = ax + (bx - ax) * (k + 1) / n, z1 = az + (bz - az) * (k + 1) / n; const g = new THREE.BoxGeometry(Math.hypot(x1 - x0, z1 - z0), 0.08, 0.04); g.rotateY(-Math.atan2(z1 - z0, x1 - x0)); g.rotateZ((R() - 0.5) * 0.1); g.translate((x0 + x1) / 2, heightAt(x0, z0) + h, (z0 + z1) / 2); add('wood', worldUV(g)); }
  }

  // ---- colocación ----
  // puesto avanzado alemán al oeste
  sandbags(arc(-63, -1, 5, Math.PI * 0.6, Math.PI * 1.4, 7), 4);
  sandbags([[-60, 7], [-66, 9], [-68, 14]], 3);
  sandbags(arc(-60, -16, 3.2, Math.PI * 0.5, Math.PI * 1.5, 6), 4);
  info.mgNests.push({ x: -63.5, z: -1, face: Math.PI });
  barbed(-80, -20, -80, -4); barbed(-80, 4, -80, 22); barbed(-72, 24, -86, 34);
  hedgehog(-77, -6, 0.3); hedgehog(-77, 5, 1.2); hedgehog(-86, 1, 0.7);
  crate(-58, -3, 1, 0.3); crate(-57.6, -1.8, 0.8, -0.2); barrel(-56, 3); barrel(-55.3, 3.8, true);
  // pueblo
  cart(-40, -2.6, 0.15); crate(-30, 3.6, 0.9, 0.4); crate(-29, 3.8, 0.7, 0.1); barrel(-24.6, -4.2); barrel(-25.3, -4.6); barrel(-7.5, 3.6, true);
  sandbags([[-8, -2.5], [-4, -3]], 3); sandbags([[-18, 1.5], [-15, 2.6]], 3);
  well(17, -14); halftrack(48, -2, 0.25);
  const flakPos = flak(17, -26);
  sandbags(arc(17, -26, 5, 0.2, Math.PI * 2 - 0.6, 12), 3);
  sandbags([[5, -10], [9, -8]], 3); sandbags([[27, -9], [30, -11]], 3); sandbags([[13, -34], [19, -34]], 3);
  crate(7, -30, 1, 0.5); crate(8, -31, 0.8, 0.1); crate(28, -31, 1, -0.3); barrel(29, -29); barrel(8.5, -17.5, true);
  crate(27, 3.5, 0.9, 0.2); crate(28.2, 3.4, 0.7, -0.3);
  hedgehog(56, -5, 0.4); hedgehog(56, 5, 1.1);
  sandbags([[52, -8], [55, -6], [55, -2]], 3);
  // este: trinchera, tanque, huerto
  tank(76, -6, 0.35); halftrack(92, 4, -0.5);
  for (let i = 0; i < TRENCH.length - 1; i++) {
    const [ax, az] = TRENCH[i], [bx, bz] = TRENCH[i + 1], len = Math.hypot(bx - ax, bz - az), ang = Math.atan2(bz - az, bx - ax);
    for (const s of [-1, 1]) for (let k = 0; k < Math.ceil(len / 1.4); k++) {
      const t = (k + 0.5) / Math.ceil(len / 1.4), x = ax + (bx - ax) * t - Math.sin(ang) * s * 0.8, z = az + (bz - az) * t + Math.cos(ang) * s * 0.8;
      const g = new THREE.BoxGeometry(1.45, 1.4, 0.06); g.rotateY(-ang); g.translate(x, heightAt(x, z) + 0.2, z); add('darkWood', worldUV(g));
    }
  }
  sandbags([[59, -6], [62, -6.5]], 2); sandbags([[63, -48], [66, -50]], 2);
  barbed(70, -14, 74, -40); fence(60, 12, 100, 12); fence(100, 12, 100, 44);
  crate(108, 3, 1, 0.2); barrel(106, 3.5); cart(116, 2, -1.2);
  poles([[-130, -6], [-108, -6.5], [-86, -7], [-64, -7.5], [-52, -5], [62, -5.5], [84, -6.5], [106, -6], [128, -5]]);
  info.flak = flakPos;

  // ================= setos (bocage) =================
  // una sola textura y un solo material para todas las hojas; la variedad de tono va por vértice (menos llamadas de dibujo)
  const leafTx = leafTex(3, [72, 102]);
  const leafMat = new THREE.MeshStandardMaterial({ map: leafTx, vertexColors: true, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.85, metalness: 0 }); leafMat.userData.wind = true;
  const leafDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leafTx, alphaTest: 0.45 });
  const TINT = [[0.86, 0.86, 0.9], [0.76, 0.84, 0.72], [0.96, 0.88, 0.74]];
  const cardGeos = [], cardFar = [], cardLow = [];
  // los árboles tienen su propio azar; del general se gastan los mismos números que antes, para no mover nada de lo que se coloca después
  const HEX = [0, 1, 2, 3, 4, 5].map(i => [Math.cos(i * Math.PI / 3) * 0.54, Math.sin(i * Math.PI / 3) * 0.54]), QUAD = [[-0.5, 0.5], [0.5, 0.5], [-0.5, -0.5], [0.5, -0.5]];
  let Rc = R; const burn = (n) => { while (n-- > 0) R(); };
  // tarjeta de hojas. c = [cx, cy, cz, R] centro y radio de la copa: las normales apuntan hacia fuera (la copa se ilumina
  // como un volumen) y el interior y la parte baja se oscurecen (sombra propia)
  const _v = new THREE.Vector3();
  function card(x, y, z, s, k, c, tone = 1) {
    const g = new THREE.PlaneGeometry(s, s); g.rotateX((Rc() - 0.5) * 1.2); g.rotateY(Rc() * Math.PI); g.rotateZ((Rc() - 0.5) * 0.6); g.translate(x, y, z);
    const t = TINT[k % 3], v = (0.93 + Rc() * 0.14) * tone, col = new Float32Array(12);
    const cc = c || [x, y - 0.6, z, 1.2], p = g.attributes.position, nr = g.attributes.normal;
    for (let i = 0; i < 4; i++) {
      _v.set(p.getX(i) - cc[0], (p.getY(i) - cc[1]) * 1.3, p.getZ(i) - cc[2]);
      const d = Math.min(1.2, _v.length() / cc[3]), up = (p.getY(i) - cc[1]) / cc[3];
      const ao = Math.max(0.5, Math.min(1.08, 0.46 + d * 0.42 + up * 0.2));
      _v.normalize(); _v.y += 0.35; _v.normalize(); nr.setXYZ(i, _v.x, _v.y, _v.z);
      col[i * 3] = t[0] * v * ao; col[i * 3 + 1] = t[1] * v * ao; col[i * 3 + 2] = t[2] * v * ao;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); cardFar.push(g);
    // la tarjeta que se ve gira en el sombreador para mirar siempre a la cámara (nunca se ve de canto: la copa queda
    // tupida con menos tarjetas): se guarda su centro y el desplazamiento de cada esquina, con un giro al azar
    // de cerca la tarjeta es un hexágono ceñido a las hojas: las esquinas del cuadrado eran transparentes y se calculaban para nada
    const ro = Rc() * 6.28, cr = Math.cos(ro) * s, sr = Math.sin(ro) * s, box = new THREE.Box3(new THREE.Vector3(x - s * 0.71, y - s * 0.71, z - s * 0.71), new THREE.Vector3(x + s * 0.71, y + s * 0.71, z + s * 0.71));
    const make = (pts, idx, k) => { const n = pts.length, G = new THREE.BufferGeometry(), A = { position: 3, normal: 3, uv: 2, color: 3, off: 2 }, F = {}; for (const q in A) F[q] = new Float32Array(n * A[q]);
      pts.forEach(([u, w], i) => { const W = [(0.5 - u) * (0.5 + w), (0.5 + u) * (0.5 + w), (0.5 - u) * (0.5 - w), (0.5 + u) * (0.5 - w)]; // mezcla de las cuatro esquinas
        F.position.set([x, y, z], i * 3); F.uv.set([u + 0.5, w + 0.5], i * 2); F.off.set([(u * cr - w * sr) * k, (u * sr + w * cr) * k], i * 2);
        for (let q = 0; q < 3; q++) { let a = 0, b = 0; for (let c = 0; c < 4; c++) { a += W[c] * nr.array[c * 3 + q]; b += W[c] * col[c * 3 + q]; } F.normal[i * 3 + q] = a; F.color[i * 3 + q] = b; } });
      for (const q in A) G.setAttribute(q, new THREE.BufferAttribute(F[q], A[q])); G.setIndex(idx); G.boundingBox = box; return G; };
    cardGeos.push(make(HEX, [0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5], 1));
    // de lejos: una tarjeta de cada dos, más grande
    cardLow.push(make(QUAD, cardGeos.length & 1 ? [0, 2, 1, 2, 3, 1] : [], 1.32));
  }
  function hedge(ax, az, bx, bz, gaps = []) {
    const len = Math.hypot(bx - ax, bz - az), n = Math.floor(len / 1.0);
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
      if (gaps.some(([gx, gz, gr]) => Math.hypot(x - gx, z - gz) < gr)) continue;
      const y = heightAt(x, z), hh = 2.2 + vnoise(x * 0.3, z * 0.3, 1e6, 21) * 1.6;
      aoPts.push([x, z, 1.6, 0.38]);
      // talud de tierra
      // talud con sección de trapecio, cubierto de hierba (los trozos se encadenan a lo largo del seto)
      const bank = new THREE.BoxGeometry(1.08 * len / n, 1.0, 1.9, 1, 1, 1), bp = bank.attributes.position;
      for (let i = 0; i < bp.count; i++) if (bp.getY(i) > 0) { bp.setZ(i, bp.getZ(i) * 0.42); bp.setY(i, bp.getY(i) + (R() - 0.5) * 0.04 + 0.1 * Math.sin((x + z) * 1.9 + (bp.getX(i) > 0 ? 1.9 * len / n : 0))); }
      bank.computeVertexNormals(); bank.rotateY(-Math.atan2(bz - az, bx - ax)); bank.translate(x, y + 0.15, z); worldUV(bank, 0.25);
      { const n = bank.attributes.normal; for (let i = 0; i < n.count; i++) { _v.set(n.getX(i) * 0.5, n.getY(i) + 0.75, n.getZ(i) * 0.5).normalize(); n.setXYZ(i, _v.x, _v.y, _v.z); } } add('bank', bank); // tierra con hierba: luz suave, sin cantos de caja
      const hc = [x, y + 0.9 + hh * 0.45, z, 1.1 + hh * 0.35];
      for (let c = 0; c < 6; c++) card(x + (R() - 0.5) * 1.7, y + 0.8 + (c + R()) / 6 * hh, z + (R() - 0.5) * 1.7, 1.4 + R() * 0.8, (k >> 2) % 3, hc);
      burn(9);
      world.addBox({ x: x - 0.6, y: y - 1, z: z - 0.6 }, { x: x + 0.6, y: y + 0.7, z: z + 0.6 }, 'dirt', { cover: true });
      world.addBox({ x: x - 0.6, y: y + 0.7, z: z - 0.6 }, { x: x + 0.6, y: y + hh + 0.8, z: z + 0.6 }, 'foliage', { ray: false });
      // los setos tapan la vista (pero las balas los atraviesan con suerte)
      if (k % 2 === 0) world.addRayGeo(new THREE.BoxGeometry(1.0, hh * 0.85, 1.0).translate(x, y + 0.8 + hh * 0.42, z), 'foliage');
    }
  }
  const rg = (x) => [x, roadZ(x), 5.5];
  hedge(-95, -75, -95, 75, [rg(-95), [-95, 26, 2.5], [-95, -40, 2.5]]);
  hedge(-118, -30, -95, -30); hedge(-118, 30, -95, 30, [[-108, 30, 2.5]]);
  hedge(-88, -32, -60, -32, [[-74, -32, 3]]); hedge(-90, 38, -58, 40);
  hedge(-58, -40, -58, -75); hedge(-58, 40, -58, 75);
  hedge(58, -60, 58, -20); hedge(58, 18, 58, 60, [[58, 30, 2.5]]);
  hedge(80, -60, 128, -60, [[100, -60, 3]]); hedge(128, -58, 128, -14); hedge(128, 24, 128, 70);

  // ================= árboles =================
  const barkMat = new THREE.MeshStandardMaterial({ map: T.bark.map, normalMap: T.bark.normalMap, roughness: 0.95 });
  const trunkGeos = [], trunkLow = [];
  function tree(x, z, s = 1, dead = false, poplar = false) {
    const y = heightAt(x, z), h = (5.5 + R() * 3) * s, r0 = 0.22 * s;
    if (!dead) aoPts.push([x, z, 3.2 * s, 0.3]); aoPts.push([x, z, 0.9 * s, 0.3]);
    const trunk = (sides, segs) => { const tr = new THREE.CylinderGeometry(r0 * 0.6, r0, h, sides, segs), tp = tr.attributes.position;
      for (let i = 0; i < tp.count; i++) { const yy = tp.getY(i) / h + 0.5; tp.setX(i, tp.getX(i) + Math.sin(yy * 3 + x) * 0.15 * yy); }
      for (let i = 0; i < tp.count; i++) { const yy = (tp.getY(i) / h + 0.5) * h, k = 1 + 1.1 * Math.exp(-yy / 0.28) * (0.75 + 0.25 * Math.sin(Math.atan2(tp.getZ(i), tp.getX(i)) * 3 + x)); tp.setX(i, tp.getX(i) * k); tp.setZ(i, tp.getZ(i) * k); } // raíces
      { const uv = tr.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * h * 0.45); }
      tr.computeVertexNormals(); return tr.translate(x, y + h / 2 - 0.08, z); };
    trunkGeos.push(trunk(9, 9)); trunkLow.push(trunk(5, 2));
    // ramas: en los árboles muertos, muñones al azar; en los vivos, una que sube del tronco a cada macizo de hojas (más abajo)
    for (let b = 0; b < 4; b++) { const a = R() * 6.28, bl = (1.2 + R() * 1.4) * s, rz = 0.9 + R() * 0.4, yb = y + h * (0.5 + R() * 0.35); if (!dead) continue; const bg = new THREE.CylinderGeometry(0.04 * s, 0.09 * s, bl, 6); bg.translate(0, bl / 2, 0); bg.rotateZ(rz); bg.rotateY(a); bg.translate(x, yb, z); worldUV(bg, 0.5); trunkGeos.push(bg); trunkLow.push(bg); }
    world.addBox({ x: x - r0, y, z: z - r0 }, { x: x + r0, y: y + h, z: z + r0 }, 'wood');
    if (dead) return;
    const cr = (2.4 + R() * 1.1) * s, tall = 1.15 + 0.35 * Math.abs(Math.sin(x * 7.3 + z * 3.1)), cy = y + h * 0.78, k0 = Math.floor(R() * 3), nC = 3 + Math.floor(R() * 3); burn(nC * 4 + Math.round(52 * s) * 9);
    const r = Rc = rng(1 + Math.floor(hash2(Math.round(x * 100), Math.round(z * 100)) * 1e9)), cl = [], low = y + 3.1 * Math.min(1, s), up = new THREE.Vector3(0, 1, 0);
    if (poplar) { // álamo: columna alta y estrecha
      const H = h * 1.35; for (let i = 0; i < 6; i++) { const t = i / 5, w = cr * (0.44 - 0.3 * Math.abs(t - 0.32) ** 1.2); cl.push([x + (r() - 0.5) * 0.5, y + h * 0.42 + t * (H - h * 0.42), z + (r() - 0.5) * 0.5, w]); }
    } else { // copa irregular: varios macizos alrededor del eje en lugar de una sola esfera
      for (let i = 0; i < nC; i++) { const a = i / nC * 6.28 + r() * 0.8, o = cr * (0.4 + r() * 0.4); cl.push([x + Math.cos(a) * o, cy + ((i + r()) / nC - 0.55) * cr * 1.3 * tall, z + Math.sin(a) * o, cr * (0.5 + r() * 0.22)]); }
      cl.push([x, cy + cr * 0.75 * tall, z, cr * 0.55], [x, cy, z, cr * 0.68]);
    }
    const canopy = [x, poplar ? y + h * 0.9 : cy, z, cr * 1.1], n = Math.round((poplar ? 38 : 40) * s);
    for (const C of cl) {
      C[1] = Math.max(C[1], low - 0.2 + C[3] * 0.72);
      if (poplar) continue;
      const f = 0.42 + r() * 0.24, y0 = y + h * f, bx = Math.sin(f * 3 + x) * 0.15 * f, d = new THREE.Vector3(C[0] - x - bx, C[1] - y0, C[2] - z), len = d.length(); if (Math.hypot(d.x, d.z) < 0.3) continue;
      const Q = new THREE.Quaternion().setFromUnitVectors(up, d.divideScalar(len)), limb = (sides, segs) => { const bg = new THREE.CylinderGeometry(0.035 * s, 0.1 * s, len, sides, segs), bp = bg.attributes.position; for (let i = 0; i < bp.count; i++) { const t = bp.getY(i) / len + 0.5; bp.setX(i, bp.getX(i) + Math.sin(t * Math.PI) * 0.12); } bg.translate(0, len / 2, 0); bg.applyQuaternion(Q); bg.translate(x + bx, y0, z); bg.computeVertexNormals(); return worldUV(bg, 0.5); };
      trunkGeos.push(limb(5, 2)); trunkLow.push(limb(3, 1));
    }
    for (let c = 0; c < n; c++) {
      // las hojas van en la superficie de cada macizo: las de dentro no se veían y se pagaban igual
      const C = cl[c % cl.length], u = r() * 6.28, v = Math.acos(2 * r() - 1), rr = C[3] * (0.55 + 0.45 * r());
      const px = C[0] + Math.sin(v) * Math.cos(u) * rr, py = Math.max(low, C[1] + Math.cos(v) * rr * (poplar ? 1.7 : 0.92)), /* nunca a la altura de los ojos: taparían a quien se acerca */ pz = C[2] + Math.sin(v) * Math.sin(u) * rr;
      card(px, py, pz, poplar ? 1.05 + r() * 0.5 : 1.35 + r() * 0.75, k0, [(C[0] + canopy[0]) / 2, poplar ? C[1] - 0.2 : (C[1] + canopy[1]) / 2 - 0.3, (C[2] + canopy[2]) / 2, (C[3] + canopy[3]) / 2]);
    }
    Rc = R;
    world.addRayGeo(new THREE.SphereGeometry(cr * 0.7, 6, 4).translate(x, cy, z), 'foliage');
  }
  const tq = q.trees;
  for (let i = 0; i < 26 * tq; i++) { const x = 64 + (i % 6) * 6 + R() * 1.5, z = 16 + Math.floor(i / 6) * 6 + R() * 1.5; if (x > 98) continue; tree(x, z, 0.75 + R() * 0.2); }
  for (let i = 0; i < 22 * tq; i++) tree(-95 + (R() - 0.5) * 2, -70 + i * 6.5 + R() * 2, 0.9 + R() * 0.5, R() < 0.1);
  for (let i = 0; i < 14 * tq; i++) tree(-58 + (R() - 0.5) * 2, (i < 7 ? -45 - i * 4.5 : 45 + (i - 7) * 4.5), 0.9 + R() * 0.4, false, true);
  for (let i = 0; i < 16 * tq; i++) tree(84 + i * 3 + R() * 2, -64 + R() * 3, 1 + R() * 0.4, R() < 0.15, i % 3 !== 1);
  for (let i = 0; i < 10 * tq; i++) { const x = -30 + R() * 70, z = -68 + R() * 10, k = 0.9 + R() * 0.5; if (x > CHURCH.x0 - 2.5 && x < CHURCH.x1 + 7 && z > CHURCH.z0 - 6) tree(x, CHURCH.z0 - 7 - R() * 4, k); else tree(x, z, k); }
  tree(14, -10, 0.85, true); tree(-46, -26, 1.1); tree(-20, -30, 1.0); tree(44, -30, 1.1); tree(46, 24, 1.0); tree(-36, 24, 1.1, true);
  const dress = dressVillage({ solid, deco, tint, world, rng, houses, heightAt, tree });
  // bosque lejano: masas de copas grandes en varias filas sobre las lomas (pocas tarjetas y muy grandes: cubre el
  // horizonte con menos triángulos que los árboles sueltos que había) y setos que parten los prados de las laderas
  const farTree = (x, z, s) => {
    const y = heightAt(x, z), k0 = Math.floor(R() * 3), c = [x, y + 3.2 * s, z, 3.9 * s];
    for (let k = 0; k < 9; k++) { const a = R() * 6.28, rr = Math.sqrt(R()) * 2.5 * s, py = y + (1.3 + R() * 4.6) * s; card(x + Math.cos(a) * rr, py, z + Math.sin(a) * rr, (3.1 + R() * 1.3) * s, (k0 + k) % 3, c); }
  };
  for (let row = 0; row < 3; row++) { const nF = Math.round((150 - row * 18) * Math.max(0.7, tq)); for (let i = 0; i < nF; i++) {
    const a = (i + R() * 0.8) / nF * Math.PI * 2, rx = 158 + row * 17 + R() * 9, rz = 110 + row * 15 + R() * 8, x = Math.cos(a) * rx, z = Math.sin(a) * rz;
    if (vnoise(x * 0.022 + 5, z * 0.022 + 2, 1e6, 31) < 0.4 - row * 0.06) continue; farTree(x, z, 0.95 + R() * 0.65);
  } }
  for (let i = 0; i < 7; i++) { const a = i / 7 * 6.28 + 0.35; for (let k = 0; k < 9; k++) { const t = k / 9, rx = 148 + t * 34, rz = 97 + t * 34; farTree(Math.cos(a + t * 0.12) * rx, Math.sin(a + t * 0.12) * rz, 0.42 + R() * 0.2); } }

  // hiedra que trepa por las esquinas de algunas casas en pie
  { const r = rng(4411); for (const h of houses) { if ((h.ruin || 0) > 0.36 || r() < 0.25) continue; for (let q = 0; q < 2; q++) {
    const cx = r() < 0.5 ? 0 : 1, cz = r() < 0.5 ? 0 : 1, ax = r() < 0.5, X = h.x0 + cx * h.w, Z = h.z0 + cz * h.d, sx = cx ? 1 : -1, sz = cz ? 1 : -1, top = 2.2 + r() * ((h.floors || 1) * 3 - 1.2), n = Math.round(top * 13);
    for (let k = 0; k < n; k++) { const t = Math.pow(r(), 1.25), al = r() * (0.72 - t * 0.42), y = 0.15 + t * top, sc = 0.42 + r() * 0.26; const x = ax ? X - sx * al : X + sx * 0.04, z = ax ? Z + sz * 0.04 : Z - sz * al; card(x, y, z, sc, k % 2, [ax ? x : x - sx * 0.8, y - 0.35, ax ? z - sz * 0.8 : z, 1.0], 0.5 + r() * 0.12); }
  } } }
  // cascotes y piedras sueltas junto a los muros y al borde de la calle
  { const r = rng(909); const rock = (x, z, s, m = 'stone') => { const g = new THREE.IcosahedronGeometry(s, 0), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = 0.75 + 0.5 * hash2(Math.round(p.getX(i) * 997 + p.getZ(i) * 313), Math.round(p.getY(i) * 709)); p.setXYZ(i, p.getX(i) * k * 1.2, p.getY(i) * k * 0.62, p.getZ(i) * k); } g.rotateY(r() * 6); g.computeVertexNormals(); g.translate(x, heightAt(x, z) + s * 0.22, z); deco(m, g); };
    for (const h of houses) { const n = Math.round(7 + (h.ruin || 0) * 34); for (let k = 0; k < n; k++) { const s = r() < 0.5, d = 0.15 + r() * r() * 1.7, e = r() < 0.5; const x = s ? h.x0 + r() * h.w : e ? h.x0 - d : h.x0 + h.w + d, z = s ? (e ? h.z0 - d : h.z0 + h.d + d) : h.z0 + r() * h.d; rock(x, z, 0.04 + r() * r() * 0.17); } }
    for (let k = 0; k < 90; k++) { const x = -130 + r() * 260, z = roadZ(x) + (r() < 0.5 ? -1 : 1) * (3.2 + r() * 1.6); rock(x, z, 0.04 + r() * 0.09); } }

  // caras de canto de los muros que dan a un hueco de verdad: se descartan las que tienen otro bloque de muro pegado
  {
    const inside = (x, y, z, self) => { for (const b of wallBoxes) if (b !== self && x > b[0] + 1e-4 && x < b[3] - 1e-4 && y > b[1] + 1e-4 && y < b[4] - 1e-4 && z > b[2] + 1e-4 && z < b[5] - 1e-4) return true; return false; };
    const ALL = [0, 1, 2, 3, 4, 5];
    // esquinas: el extremo de un muro que acaba metido dentro del muro perpendicular se acorta 2 cm (3 mm no bastaba para la precisión de profundidad), para que su cara
    // plana no llegue justo a la superficie exterior del otro (dejaba otra línea clara de un píxel en la esquina)
    for (const m of pendingMain) {
      const b = m.bx.slice(), a = m.ai, tk = 2 - a, mid = (k) => (b[k] + b[k + 3]) / 2;
      // basta con que parte del grosor quede dentro del otro muro (las esquinas solapan solo una parte)
      const buried = (A) => [0.1, 0.5, 0.9].some(f => { const P = [mid(0), mid(1), mid(2)]; P[a] = A; P[tk] = b[tk] + (b[tk + 3] - b[tk]) * f; return inside(P[0], P[1], P[2], m.bx); });
      if (m.s0 && buried(b[a] + 0.01)) b[a] += 0.02;
      if (m.s1 && buried(b[a + 3] - 0.01)) b[a + 3] -= 0.02;
      if (!m.out) { solid(m.mat, b[0], b[1], b[2], b[3], b[4], b[5], { cull: m.cull }); continue; }
      // la cara de dentro va encalada; de cerca en rejilla (lleva la luz de las ventanas) y de lejos en un solo tramo
      const gi = m.ai === 0 ? (m.out > 0 ? 5 : 4) : (m.out > 0 ? 1 : 0), sg = -m.out, plane = sg > 0 ? b[tk + 3] : b[tk];
      solid(m.mat, b[0], b[1], b[2], b[3], b[4], b[5], { cull: [...m.cull, gi] });
      const u0 = Math.max(b[a], m.lim[0]), u1 = Math.min(b[a + 3], m.lim[1]); if (u1 - u0 < 0.03) continue;
      for (const vis of ['near', 'far']) { const g = tint(gridPlane(tk, sg, plane, u0, u1, b[1], b[4], vis === 'near' ? 0.8 : 1e3, m.a0 - (vis === 'far' ? 500 : 0), vis === 'far' ? -500 : 0), m.wash); g.vis = vis; deco('inner', g); }
    }
    for (const f of pendingSides) {
      const b = f.bx, ax = f.g >> 1, sg = f.g & 1 ? -1 : 1, plane = sg > 0 ? b[ax + 3] : b[ax];
      // tres puntos de la cara (extremos y centro), 1 cm hacia fuera
      let hidden = true;
      for (const t of [0.1, 0.5, 0.9]) {
        const p = [0, 0, 0];
        for (let k = 0; k < 3; k++) p[k] = b[k] + (b[k + 3] - b[k]) * (k === ax ? 0.5 : t);
        p[ax] = plane + sg * 0.01;
        if (!inside(p[0], p[1], p[2])) { hidden = false; break; }
      }
      if (!hidden) solid(f.mat, b[0], b[1], b[2], b[3], b[4], b[5], { cull: ALL.filter(x => x !== f.g), collide: false });
    }
  }
  // ================= fusión y mallas =================
  const MATS = {
    stone: new THREE.MeshStandardMaterial({ ...T.stone, roughness: 1, metalness: 0 }),
    plaster: new THREE.MeshStandardMaterial({ ...T.plaster, color: 0xcfc6b4, roughness: 1, metalness: 0 }),
    inner: new THREE.MeshStandardMaterial({ ...T.plaster, color: 0xe2dccd, vertexColors: true, roughness: 1, metalness: 0 }),
    cloth: new THREE.MeshStandardMaterial({ ...T.sack, vertexColors: true, side: THREE.DoubleSide, roughness: 1, metalness: 0 }),
    trim: new THREE.MeshStandardMaterial({ ...T.trim, roughness: 1, metalness: 0 }),
    slate: new THREE.MeshStandardMaterial({ ...T.roof, color: 0x5d7488, roughness: 0.9, metalness: 0 }),
    roof: new THREE.MeshStandardMaterial({ ...T.roof, roughness: 1, metalness: 0 }),
    wood: new THREE.MeshStandardMaterial({ ...T.wood, roughness: 1, metalness: 0 }),
    darkWood: new THREE.MeshStandardMaterial({ ...T.wood, color: 0x5a4a3c, roughness: 1, metalness: 0 }),
    shutter: new THREE.MeshStandardMaterial({ ...T.wood, vertexColors: true, roughness: 1, metalness: 0 }),
    sack: new THREE.MeshStandardMaterial({ ...T.sack, roughness: 1, metalness: 0 }),
    dirt: new THREE.MeshStandardMaterial({ ...T.dirt, roughness: 1, metalness: 0 }),
    bank: new THREE.MeshStandardMaterial({ ...T.grass, color: new THREE.Color(0.8, 0.78, 0.5), roughness: 1, metalness: 0 }),
    metalOlive: new THREE.MeshStandardMaterial({ ...T.metalOlive, roughness: 1, metalness: 0.55 }),
    metalGrey: new THREE.MeshStandardMaterial({ ...T.metalGrey, roughness: 1, metalness: 0.65 }),
    metalBurnt: new THREE.MeshStandardMaterial({ ...T.metalBurnt, roughness: 1, metalness: 0.4 }),
    cobble: new THREE.MeshStandardMaterial({ ...T.cobble, roughness: 1, metalness: 0 })
  };
  for (const m of Object.values(MATS)) { delete m.metalnessMap; m.normalScale = new THREE.Vector2(1, 1); if (m.normalMap && m.roughnessMap) { m.roughnessMap = null; m.userData.packedRough = true; } }
  // suciedad y humedad que suben desde el suelo por la base de los muros
  for (const k of ['plaster', 'stone']) {
    MATS[k].customProgramCacheKey = () => 'wallbase';
    MATS[k].onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vWY;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWY = (modelMatrix * vec4(position, 1.0)).y;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vWY;').replace('#include <color_fragment>', `#include <color_fragment>\n diffuseColor.rgb *= mix(vec3(0.58, 0.55, 0.5), vec3(1.0), smoothstep(-0.1, 1.1, vWY));
        { float gr = atmN(vFogWP.xz * 0.9 + vWY * 0.35), st = atmN(vec2(dot(vFogWP.xz, vec2(1.0, 1.31)) * 3.1, vWY * 0.22)); // chorreones, manchas y musgo en la base
          diffuseColor.rgb *= 1.0 - 0.3 * smoothstep(0.5, 0.95, st * 0.7 + gr * 0.45);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.09, 0.115, 0.045) * (0.6 + gr), smoothstep(0.95, 0.0, vWY + gr * 0.9 - 0.1) * 0.55); }`);
      detailMap(sh, 3.9, 0.45, MATS[k].map);
    };
  }
  // fachadas: el tono de la cal cambia poco a poco por el pueblo (crema, ocre, gris); contraventanas pintadas
  // en verdes, azules y rojos desvaídos, con la pintura gastada donde la madera tiene más relieve
  const wpVS = (sh) => sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP3;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP3 = (modelMatrix * vec4(position, 1.0)).xyz;');
  { const prev = MATS.plaster.onBeforeCompile; MATS.plaster.customProgramCacheKey = () => 'plasterTint';
    MATS.plaster.onBeforeCompile = (sh) => { prev(sh); sh.vertexShader = wpVS(sh).replace('#include <common>', '#include <common>\nvarying vec2 vTone;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvTone = vec2(atmN(vWP3.xz * 0.045 + 2.3), atmN(vWP3.xz * 0.06 + 7.1));'); // el tono cambia cada 20 m: por vértice
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP3; varying vec2 vTone;').replace('#include <color_fragment>', `#include <color_fragment>
        { float n1 = vTone.x, n2 = vTone.y, hV = atmN(vWP3.xz * 0.21 + vWP3.y * 0.13);
          vec3 tint = mix(vec3(1.03, 0.98, 0.9), vec3(1.08, 0.94, 0.74), smoothstep(0.35, 0.75, n1));
          tint = mix(tint, vec3(0.95, 0.96, 0.96), smoothstep(0.55, 0.85, n2) * 0.85);
          diffuseColor.rgb *= tint * (0.94 + hV * 0.1); }`); }; }
  MATS.shutter.customProgramCacheKey = () => 'shutter';
  MATS.shutter.onBeforeCompile = (sh) => { sh.vertexShader = wpVS(sh);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP3;').replace('#include <color_fragment>', `
      { float wl = dot(diffuseColor.rgb, vec3(0.33)); float worn = smoothstep(0.6, 0.8, atmN(vWP3.xy * 4.0 + vWP3.z * 3.0) * 0.6 + atmN(vWP3.zy * 11.0) * 0.25 + wl * 1.2);
        diffuseColor.rgb = mix(vColor.rgb * (0.55 + wl * 3.0), diffuseColor.rgb * 0.75, worn * 0.7); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor *= 0.85;'); };
  // cal por dentro, con un zócalo pintado más oscuro y una raya; telas: el color manda y del saco queda solo la trama
  MATS.inner.customProgramCacheKey = () => 'inner';
  MATS.inner.onBeforeCompile = (sh) => { sh.vertexShader = wpVS(sh);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP3;').replace('#include <color_fragment>', `#include <color_fragment>
      { float hy = vWP3.y > 3.3 ? vWP3.y - 3.4 : vWP3.y, n = atmN(vWP3.xz * 1.7 + vWP3.y * 0.9), e = fwidth(vWP3.y);
        diffuseColor.rgb *= mix(vec3(0.62, 0.56, 0.5), vec3(1.0), smoothstep(0.86 - e, 0.86 + e, hy)) * mix(0.5, 1.0, smoothstep(0.0, e + 0.01, abs(hy - 0.87) - 0.018));
        diffuseColor.rgb *= 0.86 + 0.22 * n - 0.25 * smoothstep(0.35, 0.0, hy) * n; }`); detailMap(sh, 3.9, 0.35, MATS.inner.map); };
  // tejas: cada hilera cambia de tono, y con los años salen musgo, líquenes y manchas oscuras; cada casa tiene su color
  for (const k of ['roof', 'slate']) { MATS[k].customProgramCacheKey = () => 'roofOld';
    MATS[k].onBeforeCompile = (sh) => { sh.vertexShader = wpVS(sh).replace('#include <common>', '#include <common>\nvarying float vTone;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvTone = atmN(vWP3.xz * 0.055 + 3.7);'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP3; varying float vTone;').replace('#include <color_fragment>', `#include <color_fragment>
      { float big = vTone, mid = atmN(vWP3.xz * 0.8 + vWP3.y), fine = atmN(vWP3.xz * 4.3 + vWP3.y * 3.1);
        float g = dot(diffuseColor.rgb, vec3(0.35, 0.5, 0.15));
        diffuseColor.rgb = mix(vec3(g) * vec3(1.25, 0.98, 0.8), diffuseColor.rgb, 0.52 + big * 0.42) * (0.62 + 0.5 * fine) * (1.0 - 0.35 * smoothstep(0.5, 0.85, mid));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.10, 0.115, 0.05) * (0.6 + fine), smoothstep(0.52, 0.8, mid * 0.6 + fine * 0.42) * 0.6); }`); }; } // (sin detalle fino: un tejado nunca se ve a menos de tres metros)
  MATS.cloth.customProgramCacheKey = () => 'cloth';
  MATS.cloth.onBeforeCompile = (sh) => { sh.vertexShader = wpVS(sh); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP3;').replace('#include <color_fragment>', `
      { float wl = dot(diffuseColor.rgb, vec3(0.33)); diffuseColor.rgb = vColor.rgb * clamp(0.45 + wl * 2.6, 0.5, 1.2); }`); };
  for (const [k, m] of Object.entries(MATS)) if (!m.onBeforeCompile.toString().includes('vWY') && !m.onBeforeCompile.toString().includes('vWP3') && m.map) { m.customProgramCacheKey = () => 'detail'; m.onBeforeCompile = (sh) => detailMap(sh, undefined, undefined, m.map); }
  // rugosidad leída del alfa del mapa de normales (misma lectura que la normal): una textura filtrada menos por píxel
  for (const m of Object.values(MATS)) if (m.userData.packedRough) {
    const prev = m.onBeforeCompile, key = m.customProgramCacheKey();
    m.onBeforeCompile = (sh, r) => { prev(sh, r); packRough(sh); }; m.customProgramCacheKey = () => key + '+pr';
  }
  // luz ambiente de los interiores, por vértice (ver interior.js): dentro de una casa ya no entra la misma claridad que en la calle
  const LIT = ['stone', 'plaster', 'inner', 'cloth', 'trim', 'wood', 'darkWood', 'shutter', 'roof', 'metalOlive', 'metalBurnt'];
  for (const k of LIT) { const m = MATS[k], prev = m.onBeforeCompile, key = m.customProgramCacheKey();
    m.customProgramCacheKey = () => key + '+amb';
    m.onBeforeCompile = (sh, r) => { prev(sh, r);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float amb; varying float vAmb;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAmb = amb;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vAmb;').replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n if (vAmb < 0.995) { iblIrradiance = mix(0.5 * (iblIrradiance + getIBLIrradiance(-geometryNormal)), iblIrradiance, vAmb * vAmb) * vAmb; radiance *= vAmb; } // dentro la luz rebota: no depende tanto de hacia dónde mira el muro'); }; }
  const ambOf = (g) => { const p = g.attributes.position, n = g.attributes.normal, a = new Float32Array(p.count).fill(1); if (!g.boundingBox) g.computeBoundingBox(); const b = g.boundingBox;
    for (const h of houses) if (b.max.x > h.x0 && b.min.x < h.x0 + h.w && b.max.z > h.z0 && b.min.z < h.z0 + h.d) for (let i = 0; i < p.count; i++) { const v = roomLight(h, p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i)); if (v < a[i]) a[i] = Math.round(v * 255) / 255; }
    g.setAttribute('amb', new THREE.BufferAttribute(a, 1)); };
  const meshes = [], shadowParts = [], sunFr = (i) => engine.sun && engine.sun.shadow._frustums && engine.sun.shadow._frustums[i], nearFr = () => sunFr(0), farFr = () => sunFr(1);
  for (const [k, arr] of Object.entries(parts)) {
    const norm = arr.map(g => { let h = g.index ? g.toNonIndexed() : g; for (const a of Object.keys(h.attributes)) if (!['position', 'normal', 'uv'].includes(a) && !(a === 'color' && MATS[k].vertexColors)) h.deleteAttribute(a); if (!h.attributes.uv) worldUV(h); h.vis = g.vis; return h; });
    // piezas marcadas 'near' (eslabones, tornillería) solo se dibujan de cerca; las 'far' las sustituyen a distancia y en la sombra
    const lit = LIT.includes(k); if (lit) norm.forEach(ambOf);
    let lows = k === 'sack' ? sackLow : null;
    if (!lows && norm.some(g => g.vis)) {
      const wrap = (g, on) => { const o = new THREE.BufferGeometry(); for (const a in g.attributes) o.setAttribute(a, g.attributes[a]); o.setIndex(on ? [...Array(g.attributes.position.count).keys()] : new THREE.BufferAttribute(new Uint16Array(0), 1)); return o; };
      lows = norm.map(g => wrap(g, g.vis !== 'near')); norm.forEach((g, i) => { if (g.vis === 'far') norm[i] = Object.assign(wrap(g, false), { vis: 'far', full: lows[i] }); });
    }
    const m = cellMesh(norm, MATS[k], 20, ['position', 'normal', 'uv', ...(MATS[k].vertexColors ? ['color'] : []), ...(lit ? ['amb'] : [])], lows);
    m.receiveShadow = true; scene.add(m); meshes.push(m);
    if (k === 'inner' || k === 'cloth' || k === 'shutter') m.lod2 = 26 * 26;
    // lo de dentro de las casas se dibuja después de las fachadas: la prueba de profundidad descarta casi todo sin sombrearlo
    if (['inner', 'cloth', 'shutter', 'wood', 'darkWood'].includes(k)) m.renderOrder = 0.5;
    // para la sombra todos los materiales opacos son iguales: van juntos en un solo objeto de sombra (abajo), salvo los
    // sacos terreros: muchos triángulos y una sombra de un texel en la cascada lejana; solo proyectan en la cercana
    m.castShadow = k === 'sack';
    if (k === 'sack') m.intersectsFrustum = function (f) { return f !== farFr() && THREE.Mesh.prototype.intersectsFrustum.call(this, f); };
    else for (const g of norm) if (g.vis !== 'near') shadowParts.push(g.full || g);
  }
  // objeto solo de sombra (posiciones de todo el escenario opaco); la cámara no lo dibuja nunca
  if (shadowParts.length) {
    // en la cascada lejana un texel son unos 12 cm: las piezas menores (cascotes, molduras, tablillas) no llegan ni a uno
    const mat = new THREE.MeshBasicMaterial(), sz = new THREE.Vector3(), put = (list, fr) => { const m = cellMesh(list, mat, 20, ['position']); m.castShadow = true; m.userData.noAO = true; m.intersectsFrustum = (f) => f.phase === 1 && f === fr(); scene.add(m); };
    const big = shadowParts.filter(g => { if (!g.boundingBox) g.computeBoundingBox(); g.boundingBox.getSize(sz); const a = [sz.x, sz.y, sz.z].sort((p, q) => q - p); return a[0] > 0.3 && a[1] > 0.14; });
    put(shadowParts, nearFr); put(big, farFr);
  }
  { const m = new THREE.Mesh(mergeGeometries(dress.signs), dress.material); m.receiveShadow = true; scene.add(m); }
  if (glassGeos.length) {
    // vidrio: refleja el cielo del entorno y deja ver algo del interior
    const gm = new THREE.MeshStandardMaterial({ color: 0x1c2428, roughness: 0.06, metalness: 0.2, transparent: true, opacity: 0.62, envMapIntensity: 2.4, side: THREE.DoubleSide, depthWrite: false });
    const m = new THREE.Mesh(mergeGeometries(glassGeos.map(g => g.index ? g.toNonIndexed() : g)), gm); m.receiveShadow = true; m.renderOrder = 1; m.userData.noAO = true; scene.add(m);
  }
  if (trunkGeos.length) { const m = cellMesh(trunkGeos, barkMat, 24, ['position', 'normal', 'uv'], trunkLow.map(g => { if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]); return g; })); m.castShadow = m.receiveShadow = true; scene.add(m); }
  // hojas con viento
  const windU = { value: 0 }; info.windU = windU; const grassFar = info.grassFar = { value: 105 };
  const WIND = 'transformed.x += sin(uWind * 1.7 + position.x * 0.35 + position.y * 0.5) * 0.003 * position.y + sin(uWind * 2.3 + position.z) * 0.04; transformed.z += cos(uWind * 1.3 + position.z * 0.4) * 0.05;';
  leafMat.customProgramCacheKey = () => 'leaf'; leafMat.alphaToCoverage = !!q.msaa;
  // hojas al sol y hojas en sombra: cada hoja recibe la luz según su propio tono (así la copa brilla hoja a hoja y no por
  // tarjetas enteras), y a la sombra de otras ramas llega siempre algo de luz
  const leafLit = (sh, g) => { sh.fragmentShader = sh.fragmentShader.replace('vec3 L = vSunL;', `vec3 L = vSunL * clamp(0.3 + 0.7 * leafG * ${(1 / g).toFixed(2)}, 0.4, 1.8);`).replace('#include <color_fragment>', 'float leafG = diffuseColor.g;\n#include <color_fragment>').replace('L *= getSunShadow(sunShadowMap[0], sl, 0);', 'L *= 0.14 + 0.86 * getSunShadow(sunShadowMap[0], sl, 0);'); };
  leafMat.onBeforeCompile = (sh) => {
    foliageLight(sh, 0.36, 'normalize(normalize(vNormal) * 0.9 + upV * 0.25)', 512, 0.65); leafLit(sh, leafTx.userData.g); sh.uniforms.uWind = windU;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWind; attribute vec2 off;').replace('#include <begin_vertex>', `#include <begin_vertex>
      { vec3 f = normalize(cameraPosition - position + vec3(0.001, 0.0, 0.001)), rt = normalize(cross(vec3(0.0, 1.0, 0.0), f)), up = cross(f, rt); transformed += rt * off.x + up * off.y; } ${WIND}`);
  };
  // en la sombra las tarjetas miran al sol (la cámara de sombra)
  leafDepth.onBeforeCompile = (sh) => { mipAlpha(sh, 512, 0.65); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 off;').replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed += vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * off.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * off.y;`); };
  if (cardGeos.length) {
    // sombras de las copas: la cascada cercana usa las tarjetas recortadas (luz moteada entre las hojas); la lejana,
    // que abarca cientos de árboles, usa un núcleo opaco y más pequeño de cada tarjeta: sin recorte alfa la GPU
    // descarta por profundidad casi todo y esa pasada pasa a costar una fracción
    const m = cellMesh(cardGeos, leafMat, 24, Object.keys(cardGeos[0].attributes), cardLow); m.lod2 = 48 * 48; m.castShadow = true; m.receiveShadow = true; m.customDepthMaterial = leafDepth;
    m.intersectsFrustum = function (f) { return f !== farFr() && THREE.Mesh.prototype.intersectsFrustum.call(this, f); }; scene.add(m); info.leaves = m;
    const proxies = cardFar.map(g => {
      const pg = new THREE.BufferGeometry(), pp = g.attributes.position.clone(); pg.setAttribute('position', pp); if (g.index) pg.setIndex(g.index);
      for (let i = 0; i < pp.count; i += 4) {
        let cx = 0, cy = 0, cz = 0; for (let j = 0; j < 4; j++) { cx += pp.getX(i + j) / 4; cy += pp.getY(i + j) / 4; cz += pp.getZ(i + j) / 4; }
        for (let j = 0; j < 4; j++) pp.setXYZ(i + j, cx + (pp.getX(i + j) - cx) * 0.62, cy + (pp.getY(i + j) - cy) * 0.62, cz + (pp.getZ(i + j) - cz) * 0.62);
      }
      return pg;
    });
    const px = cellMesh(proxies, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), 24, ['position']); px.castShadow = true; px.userData.noAO = true;
    px.intersectsFrustum = (f) => f.phase === 1 && f === farFr(); scene.add(px);
  }
  if (wireGeos.length) scene.add(cellMesh(wireGeos, wireMat, 24, ['position', 'normal']));
  if (poleWires.length) { const m = new THREE.Mesh(mergeGeometries(poleWires), new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.6 })); scene.add(m); }

  // ================= hierba =================
  if (q.grass > 0) {
    const tuft = grassTuftTex(), GMIN = 0.16;
    const gm = new THREE.MeshStandardMaterial({ map: tuft, alphaTest: 0.5, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 1, metalness: 0 });
    gm.customProgramCacheKey = () => 'grass';
    gm.onBeforeCompile = (sh) => {
      foliageLight(sh, 0.34, 'normalize((viewMatrix * vec4(gi.z, sqrt(max(0.0, 1.0 - gi.z * gi.z - gi.w * gi.w)), gi.w, 0.0)).xyz)', 400, 0.4); // con la inclinación del terreno: en la ladera en sombra, la hierba también está en sombra
      sh.vertexShader = sh.vertexShader.replace('vSunL = LEAF(dl.direction) * vCloud;', 'vSunL = LEAF(dl.direction) * vCloud * smoothstep(-0.05, 0.2, dot(N, dl.direction));'); sh.uniforms.uWind = windU; sh.uniforms.uGrassFar = grassFar;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWind, uGrassFar; attribute vec4 gi; // orden, tipo, inclinación del suelo').replace('#include <uv_vertex>', '#include <uv_vertex>\n vMapUv.x = (0.01 + vMapUv.x * 0.98 + gi.y) * 0.5;').replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 wpg = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0); float gd = distance(wpg.xz, cameraPosition.xz);
        // ráfagas que recorren el campo más el temblor de cada mata
        float gust = sin(uWind * 1.1 + wpg.x * 0.09 + wpg.z * 0.06) * 0.5 + 0.5, sw = (sin(uWind * 2.0 + wpg.x * 0.25 + wpg.z * 0.18) * 0.1 + 0.12 * gust * gust + sin(uWind * 3.7 + wpg.x) * 0.035);
        // densidad según la distancia (ver updateGrass): las matas sobrantes se encogen hasta desaparecer y las que quedan se ensanchan
        float gk = mix(1.0, GRASS_MIN, smoothstep(12.0, 55.0, gd)), keep = 1.0 - smoothstep(gk * 0.8, gk, gi.x), gfd = (1.0 - smoothstep(uGrassFar * 0.5, uGrassFar * 0.9, gd)) * keep;
        transformed.y *= gfd; transformed.xz *= (0.5 + 0.5 * gfd) * mix(1.5, 1.0, gk);
        transformed.x += sw * transformed.y; transformed.z += sw * 0.6 * transformed.y;`.replace('GRASS_MIN', GMIN.toFixed(2)));
    };
    // normales hacia arriba para iluminar la hierba como el suelo
    const tg2 = new THREE.PlaneGeometry(1.5, 0.62); tg2.translate(0, 0.29, 0); const tg3 = tg2.clone().rotateY(Math.PI / 3), tg4 = tg2.clone().rotateY(-Math.PI / 3);
    const tuftG = mergeGeometries([tg2, tg3, tg4]); { const n = tuftG.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0); }
    const N = q.grass, cells = new Map(), CS = 30; const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(), Col = new THREE.Color();
    let n = 0, tries = 0;
    while (n < N && tries++ < N * 6) {
      const x = B.x0 + R() * (B.x1 - B.x0), z = B.z0 + R() * (B.z1 - B.z0);
      const rz = roadZ(x); if (Math.abs(z - rz) < 4.5) continue;
      if (x > -54 && x < 58 && z > -40 && z < 20 && !(x > 30 && x < 58 && z < -25)) { if (R() < 0.85) continue; }
      if (x > 0.5 && x < 33.5 && z < -2 && z > -38.5) continue; // la plaza está adoquinada
      if (x > CHURCH.x0 && x < CHURCH.x1 && z > CHURCH.z0 && z < CHURCH.z1) continue;
      if (houses.some(h => x > h.x0 - 0.3 && x < h.x0 + h.w + 0.3 && z > h.z0 - 0.3 && z < h.z0 + h.d + 0.3)) continue;
      if (x > 8 && x < 26 && z > -63 && z < -37) continue;
      if (trenchDist(x, z) < 1.8) continue;
      // manchas: zonas altas y zonas ralas, en vez de matas repartidas por igual
      const pt = vnoise(x * 0.09 + 31, z * 0.09 + 17, 1e6, 5); if (R() > 0.35 + pt * 1.2) continue;
      const s = (0.6 + R() * 0.5) * (0.7 + pt * 0.7); P.set(x, heightAt(x, z) - 0.03, z); Q.setFromAxisAngle(S.set(0, 1, 0), R() * 6.28); S.set(s, s * (0.8 + R() * 0.6), s);
      M4.compose(P, Q, S);
      // el mismo tono que el suelo que pisan (parcela, zonas secas y húmedas), para que mata y suelo se fundan
      const ti = Math.round((z + TD / 2) / TD * segZ) * (segX + 1) + Math.round((x + TW / 2) / TW * segX), dk = Math.min(1, Math.max(0, mac[ti * 3] * 0.75 + (R() - 0.5) * 0.35)), v = (0.98 + R() * 0.4) * (1 - mac[ti * 3 + 1] * 0.18); Col.setRGB(v * fld[ti * 3] * (1 + dk * 0.4), v * fld[ti * 3 + 1] * (1 + dk * 0.1), v * fld[ti * 3 + 2] * (0.86 - dk * 0.2));
      const nX = tg.attributes.normal.getX(ti), nZ = tg.attributes.normal.getZ(ti);
      const key = Math.floor(x / CS) + ':' + Math.floor(z / CS); let c = cells.get(key); if (!c) cells.set(key, c = { m: [], c: [], k: [], n: [], x: (Math.floor(x / CS) + 0.5) * CS, z: (Math.floor(z / CS) + 0.5) * CS });
      // flores: corros en los prados y alguna suelta
      const fl = R() < (vnoise(x * 0.055 + 70, z * 0.055 + 12, 1e6, 41) > 0.6 ? 0.34 : 0.025); if (fl) Col.setScalar(0.95 + R() * 0.25);
      c.m.push(M4.clone()); c.c.push(Col.clone()); c.k.push(fl ? 1 : 0); c.n.push(nX, nZ);
      n++;
    }
    // hierba por zonas de 30 m; dentro de cada una las matas van en orden aleatorio, así que dibujar solo las primeras
    // es bajar la densidad por igual: a lo lejos basta una de cada seis
    info.grass = [];
    for (const c of cells.values()) {
      const N = c.m.length, g = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(tuftG.attributes)) g.setAttribute(k, a); g.setIndex(tuftG.index);
      const gi = new Float32Array(N * 4); for (let i = 0; i < N; i++) { gi[i * 4] = i / N; gi[i * 4 + 1] = c.k[i]; gi[i * 4 + 2] = c.n[i * 2]; gi[i * 4 + 3] = c.n[i * 2 + 1]; }
      g.setAttribute('gi', new THREE.InstancedBufferAttribute(gi, 4));
      const im = new THREE.InstancedMesh(g, gm, N);
      c.m.forEach((m, i) => { im.setMatrixAt(i, m); im.setColorAt(i, c.c[i]); });
      im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im); info.grass.push({ mesh: im, x: c.x, z: c.z, n: N });
    }
    info.updateGrass = (p, gd) => {
      for (const g of info.grass) {
        const dx = Math.max(0, Math.abs(g.x - p.x) - CS / 2), dz = Math.max(0, Math.abs(g.z - p.z) - CS / 2), d = Math.sqrt(dx * dx + dz * dz);
        g.mesh.visible = d < gd * 0.9; g.mesh.geometry.setDrawRange(0, d > 26 ? 12 : 18); /* a lo lejos, dos planos por mata bastan */ g.mesh.count = Math.ceil(g.n * (1 + (GMIN - 1) * ss(12, 55, d)));
      }
    };
  }

  // suelo lejano (más allá del terreno)
  const far = new THREE.Mesh(new THREE.RingGeometry(178, 1500, 48, 1), new THREE.MeshStandardMaterial({ color: 0x3c4429, roughness: 1 })); far.rotation.x = -Math.PI / 2; far.position.y = 12.5; scene.add(far);

  // oclusión del suelo precalculada: pie de muros, taludes y sombra de copa bajo los árboles (coste cero por fotograma)
  {
    const nx = segX + 1, x0 = -TW / 2, z0 = -TD / 2, dx = TW / segX, dz = TD / segZ;
    const splatAO = (minX, maxX, minZ, maxZ, f) => {
      const i0 = Math.max(0, Math.floor((minX - x0) / dx)), i1 = Math.min(segX, Math.ceil((maxX - x0) / dx));
      const j0 = Math.max(0, Math.floor((minZ - z0) / dz)), j1 = Math.min(segZ, Math.ceil((maxZ - z0) / dz));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * nx + i; tAO[k] *= f(x0 + i * dx, z0 + j * dz); }
    };
    for (const h of houses) {
      const R0 = 2.2;
      splatAO(h.x0 - R0, h.x0 + h.w + R0, h.z0 - R0, h.z0 + h.d + R0, (x, z) => {
        const ddx = Math.max(h.x0 - x, 0, x - h.x0 - h.w), ddz = Math.max(h.z0 - z, 0, z - h.z0 - h.d), d = Math.hypot(ddx, ddz);
        return 1 - 0.42 * Math.exp(-d / 0.9);
      });
    }
    for (const [px, pz, r, k] of aoPts) splatAO(px - r * 1.5, px + r * 1.5, pz - r * 1.5, pz + r * 1.5, (x, z) => 1 - k * Math.exp(-((x - px) ** 2 + (z - pz) ** 2) / (r * r)));
    for (let i = 0; i < tAO.length; i++) tAO[i] = Math.max(0.45, tAO[i]);
    // en la GPU, los datos del terreno van comprimidos (40 bytes por vértice en vez de 72)
    const N = tp.count, u8 = (f) => { const a = new Uint8Array(N * 4); for (let i = 0; i < N * 4; i++) a[i] = Math.round(255 * Math.min(1, Math.max(0, f(i >> 2, i & 3)))); return new THREE.BufferAttribute(a, 4, true); }, G = info.terrGeo;
    G.setAttribute('splat', u8((i, k) => k < 3 ? splat[i * 3 + k] : tAO[i])); G.setAttribute('mac', u8((i, k) => k < 3 ? mac[i * 3 + k] : 0)); G.setAttribute('fld', u8((i, k) => k < 3 ? fld[i * 3 + k] / 2 : 0)); G.deleteAttribute('tAO');
    const nn = tg.attributes.normal, na = new Int16Array(N * 4); for (let i = 0; i < N; i++) { na[i * 4] = nn.getX(i) * 32767; na[i * 4 + 1] = nn.getY(i) * 32767; na[i * 4 + 2] = nn.getZ(i) * 32767; } G.setAttribute('normal', new THREE.BufferAttribute(na, 4, true));
  }
  world.buildBVH(tg);
  world.buildNav(1);
  world.buildCovers();
  info.ambient = (x, y, z) => { for (const h of houses) if (x > h.x0 && x < h.x0 + h.w && z > h.z0 && z < h.z0 + h.d) return roomLight(h, x, y, z, 0, 0, 0); return 1; };
  info.houses = houses; info.world = world; info.meshes = meshes; info.MATS = MATS;
  info.roadZ = roadZ;
  // todo lo construido aquí es estático: se fijan sus matrices y three.js deja de recalcularlas cada fotograma
  for (const o of scene.children) if (!before.has(o)) o.traverse(c => { c.staticShadow = true; c.updateMatrix(); c.updateMatrixWorld(true); c.matrixAutoUpdate = false; });
  return info;
}
