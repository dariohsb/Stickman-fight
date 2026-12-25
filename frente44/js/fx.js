// Efectos: partículas (humo, fuego, chispas, polvo, sangre), trazadoras, marcas de impacto y luces dinámicas
import * as THREE from 'three';
import { puffTex, flameTex, holeTex, scorchTex, bloodTex } from './tex.js';

// sistema de partículas en una sola malla instanciada orientada a cámara
class Particles {
  constructor(scene, max, tex, additive, sun) {
    this.max = max; this.n = 0;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.pos = new Float32Array(max * 3); this.sz = new Float32Array(max * 2); this.col = new Float32Array(max * 4);
    g.setAttribute('ip', new THREE.InstancedBufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('isz', new THREE.InstancedBufferAttribute(this.sz, 2).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('ic', new THREE.InstancedBufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.instanceCount = 0;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: tex }, sunCol: { value: new THREE.Color(1, 0.85, 0.7) }, amb: { value: new THREE.Color(0.45, 0.45, 0.5) }, fogColor: { value: new THREE.Color() }, fogDensity: { value: 0 }, sunDir: { value: sun || new THREE.Vector3(0, 1, 0) } },
      vertexShader: `attribute vec3 ip; attribute vec2 isz; attribute vec4 ic; uniform vec3 sunDir; varying vec2 vUv; varying vec4 vC; varying float vFog; varying vec3 vS, vU;
        void main(){ vUv = uv; vC = ic; vec4 mv = modelViewMatrix * vec4(ip, 1.0);
          float c = cos(isz.y), s = sin(isz.y); vec2 p = vec2(position.x * c - position.y * s, position.x * s + position.y * c) * isz.x;
          ${additive ? '' : '// sol y cenit en los ejes de la bocanada (que gira)\n vec3 S = (viewMatrix * vec4(sunDir, 0.0)).xyz, U = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz; vS = vec3(S.x * c + S.y * s, S.y * c - S.x * s, S.z); vU = vec3(U.x * c + U.y * s, U.y * c - U.x * s, U.z);'}
          mv.xy += p; gl_Position = projectionMatrix * mv; vFog = -mv.z; }`,
      fragmentShader: `uniform sampler2D map; uniform vec3 sunCol, amb, fogColor; uniform float fogDensity; varying vec2 vUv; varying vec4 vC; varying float vFog; varying vec3 vS, vU;
        void main(){ vec4 t = texture2D(map, vUv); vec3 c = vC.rgb; ${additive ? '' : 'vec3 n = vec3(t.rg * 2.0 - 1.0, 0.0); n.z = sqrt(max(0.0, 1.0 - dot(n.xy, n.xy))); float w = clamp(dot(n, vS) * 0.6 + 0.4, 0.0, 1.0), back = max(0.0, -vS.z); c *= (amb * (0.75 + 0.35 * dot(n, vU)) * (0.55 + 0.6 * t.b) + sunCol * (w * w * 1.25 + back * back * (1.0 - t.a) * 0.5));'} float a = t.a * vC.a * smoothstep(0.5, 0.28, length(vUv - 0.5));
          ${additive ? 'gl_FragColor = vec4(c * t.rgb * a, a);' : 'float f = 1.0 - exp(-fogDensity * fogDensity * vFog * vFog); c = mix(c, fogColor, f); gl_FragColor = vec4(c, a);'}
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending
    });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = additive ? 3 : 2; scene.add(this.mesh);
    this.p = []; this.free = []; this.lastN = 0; // {x,y,z,vx,vy,vz,life,max,s0,s1,rot,vr,r,g,b,a,drag,grav,fade}
  }
  // las partículas se reciclan (el humo vive 10-15 s: sin reciclar, el recolector de basura de los móviles
  // acababa haciendo pausas largas); si el búfer está lleno se reemplaza la más antigua sin desplazar la lista
  emit(o) {
    const P = this.p; let q;
    if (P.length >= this.max) { q = P[this.rr = ((this.rr || 0) + 1) % P.length]; }
    else { q = this.free.pop() || {}; P.push(q); }
    q.x = o.x; q.y = o.y; q.z = o.z; q.vx = o.vx || 0; q.vy = o.vy || 0; q.vz = o.vz || 0; q.life = o.life || 0; q.max = o.max;
    q.s0 = o.s0; q.s1 = o.s1; q.rot = o.rot || 0; q.vr = o.vr || 0; q.r = o.r; q.g = o.g; q.b = o.b; q.a = o.a;
    q.drag = o.drag || 0; q.grav = o.grav || 0; q.fade = o.fade || 1.5; q.fin = o.fin || 0; q.floor = o.floor != null ? o.floor : null;
    return q;
  }
  update(dt) {
    const P = this.p; let w = 0;
    for (let i = 0; i < P.length; i++) {
      const p = P[i]; p.life += dt; if (p.life >= p.max) { this.free.push(p); continue; }
      const d = p.drag ? Math.exp(-p.drag * dt) : 1; p.vx *= d; p.vy *= d; p.vz *= d; p.vy -= p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.vr * dt;
      if (p.floor != null && p.y < p.floor) { p.y = p.floor; p.vy *= -0.3; p.vx *= 0.6; p.vz *= 0.6; }
      P[w++] = p;
    }
    P.length = w;
    for (let i = 0; i < w; i++) {
      const p = P[i], t = p.life / p.max;
      this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
      this.sz[i * 2] = p.s0 + (p.s1 - p.s0) * Math.sqrt(t); this.sz[i * 2 + 1] = p.rot;
      const fi = p.fin ? Math.min(1, t / p.fin) : 1;
      this.col[i * 4] = p.r; this.col[i * 4 + 1] = p.g; this.col[i * 4 + 2] = p.b; this.col[i * 4 + 3] = p.a * fi * (1 - Math.pow(t, p.fade));
    }
    const g = this.mesh.geometry; g.instanceCount = w;
    // solo se sube a la GPU la parte usada del búfer (antes, el búfer entero en cada fotograma)
    if (w || this.lastN) { const n = Math.max(w, 1), A = g.attributes; for (const a of [A.ip, A.isz, A.ic]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; } }
    this.lastN = w;
  }
}

// marcas en un búfer circular instanciado: una sola llamada de dibujo por tipo, haya las que haya
const _o = new THREE.Object3D();
class DecalPool {
  constructor(scene, geo, mat, max) {
    this.max = max; this.i = 0;
    const m = this.mesh = new THREE.InstancedMesh(geo, mat, max); m.count = 0; m.visible = false; m.frustumCulled = false; m.receiveShadow = true; m.renderOrder = 1; // vacío no se dibuja
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m);
  }
  add(point, normal, size, spin = Math.random() * 6.28) {
    _o.position.copy(point).addScaledVector(normal, 0.01); _o.scale.setScalar(size);
    _o.lookAt(point.x + normal.x, point.y + normal.y, point.z + normal.z); _o.rotateZ(spin); _o.updateMatrix();
    const m = this.mesh; m.setMatrixAt(this.i, _o.matrix);
    m.instanceMatrix.addUpdateRange(this.i * 16, 16); m.instanceMatrix.needsUpdate = true;
    this.i = (this.i + 1) % this.max; m.count = Math.min(this.max, m.count + 1); m.visible = true;
  }
}

export class FX {
  constructor(engine, quality) {
    const s = this.scene = engine.scene; this.engine = engine; this.qp = quality.particles;
    this.smoke = new Particles(s, Math.round(900 * this.qp), puffTex(), false, engine.sunDir);
    this.glow = new Particles(s, Math.round(700 * this.qp), flameTex(), true);
    // luces dinámicas reutilizables (número fijo: no recompila sombreadores)
    this.lights = [];
    for (let i = 0; i < 3; i++) { const l = new THREE.PointLight(0xffa850, 0, 14, 2); l.castShadow = false; l.position.set(0, -500, 0); s.add(l); this.lights.push({ l, t: 0, max: 0, i0: 0 }); }
    // trazadoras
    this.tracers = [];
    const tm = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 2.6, 1.2), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    this.trGeo = new THREE.CylinderGeometry(0.012, 0.012, 1, 4, 1, true); this.trGeo.rotateX(Math.PI / 2); this.trGeo.translate(0, 0, 0.5); this.trMat = tm;
    // marcas
    this.decals = {};
    const dm = (t, o = {}) => new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, roughness: 0.9, ...o });
    this.holeMat = dm(holeTex()); this.scorchMat = dm(scorchTex()); this.bloodMat = dm(bloodTex(), { roughness: 0.4 });
    this.decalGeo = new THREE.PlaneGeometry(1, 1);
    this.dirtMat = dm(scorchTex(), { color: 0x6a5a48, opacity: 0.85 });
    for (const [k, m, n] of [['hole', this.holeMat, 160], ['scorch', this.scorchMat, 12], ['blood', this.bloodMat, 40], ['dirt', this.dirtMat, 60]]) this.decals[k] = new DecalPool(s, this.decalGeo, m, n);
    this.fires = []; this.smokers = [];
    // dos luces fijas que se asignan a los fuegos más cercanos (número de luces constante: sin recompilar)
    this.fireLights = [0, 1].map(() => { const l = new THREE.PointLight(0xff8a3a, 0, 12, 2); l.position.set(0, -500, 0); s.add(l); return l; });
    this.time = 0;
    this.shell = [];
  }
  light(x, y, z, color, intensity, dur, range = 14) {
    let best = this.lights[0]; for (const L of this.lights) if (L.t >= L.max) { best = L; break; } else if (L.max - L.t < best.max - best.t) best = L;
    best.l.position.set(x, y, z); best.l.color.set(color); best.l.distance = range; best.i0 = intensity; best.t = 0; best.max = dur; best.l.intensity = intensity;
  }
  // incendios y humo propios del escenario: los que se añaden durante una partida se van con ella
  setBase() { this.nFires = this.fires.length; this.nSmokers = this.smokers.length; }
  // limpia marcas, partículas, trazadoras y luces de la partida anterior
  reset() {
    this.fires.length = Math.min(this.fires.length, this.nFires); this.smokers.length = Math.min(this.smokers.length, this.nSmokers);
    for (const d of Object.values(this.decals)) { d.mesh.count = 0; d.i = 0; d.mesh.visible = false; }
    this.smoke.p.length = 0; this.glow.p.length = 0; this.smoke.update(0); this.glow.update(0);
    for (const t of this.tracers) this.scene.remove(t.m); this.tracers.length = 0;
    for (const L of this.lights) { L.t = L.max = 0; L.l.intensity = 0; L.l.position.set(0, -500, 0); }
  }
  decal(point, normal, kind, size) { this.decals[kind].add(point, normal, size); }
  // impacto de bala según el material
  impact(p, n, mat) {
    const S = this.smoke, G = this.glow, r = Math.random;
    if (mat === 'flesh') {
      for (let k = 0; k < 6; k++) S.emit({ x: p.x, y: p.y, z: p.z, vx: n.x * 1.5 + (r() - 0.5) * 2, vy: n.y * 1.5 + r() * 1.2, vz: n.z * 1.5 + (r() - 0.5) * 2, life: 0, max: 0.35 + r() * 0.3, s0: 0.08, s1: 0.45, rot: r() * 6, r: 0.42, g: 0.03, b: 0.03, a: 0.75, drag: 3, grav: 3 });
      return;
    }
    const dusty = mat === 'stone' || mat === 'ground' || mat === 'dirt' || mat === 'sand';
    const col = mat === 'ground' || mat === 'dirt' ? [0.42, 0.34, 0.24] : mat === 'stone' ? [0.62, 0.58, 0.5] : mat === 'wood' ? [0.45, 0.33, 0.2] : mat === 'sand' ? [0.55, 0.48, 0.34] : mat === 'foliage' ? [0.25, 0.32, 0.15] : [0.4, 0.4, 0.4];
    const nP = dusty ? 7 : 4;
    for (let k = 0; k < nP; k++) S.emit({ x: p.x, y: p.y, z: p.z, vx: n.x * (1 + r() * 2.5) + (r() - 0.5) * 1.2, vy: n.y * (1 + r() * 2) + r() * 1.4, vz: n.z * (1 + r() * 2.5) + (r() - 0.5) * 1.2, life: 0, max: 0.6 + r() * 0.9, s0: 0.1, s1: 0.7 + r() * 0.6, rot: r() * 6, vr: (r() - 0.5), r: col[0], g: col[1], b: col[2], a: 0.6, drag: 3.5, grav: -0.15 });
    // esquirlas
    for (let k = 0; k < (dusty ? 5 : 2); k++) S.emit({ x: p.x, y: p.y, z: p.z, vx: n.x * 4 + (r() - 0.5) * 5, vy: n.y * 4 + r() * 4, vz: n.z * 4 + (r() - 0.5) * 5, life: 0, max: 0.6, s0: 0.03, s1: 0.03, rot: 0, r: col[0] * 0.6, g: col[1] * 0.6, b: col[2] * 0.6, a: 1, grav: 12, fade: 4, floor: p.y - 2 });
    if (mat === 'metal' || (mat === 'stone' && r() < 0.35)) for (let k = 0; k < 8; k++) G.emit({ x: p.x, y: p.y, z: p.z, vx: n.x * 5 + (r() - 0.5) * 7, vy: n.y * 5 + r() * 5, vz: n.z * 5 + (r() - 0.5) * 7, life: 0, max: 0.15 + r() * 0.25, s0: 0.05, s1: 0.02, rot: 0, r: 3, g: 1.8, b: 0.7, a: 1, grav: 9, fade: 2 });
    // detalles según el material: astillas de madera, polvo blanco del yeso, terrones de tierra
    if (mat === 'wood') for (let k = 0; k < 6; k++) S.emit({ x: p.x, y: p.y, z: p.z, vx: n.x * 3 + (r() - 0.5) * 4, vy: n.y * 3 + r() * 3, vz: n.z * 3 + (r() - 0.5) * 4, life: 0, max: 0.9, s0: 0.05, s1: 0.04, rot: r() * 6, vr: (r() - 0.5) * 30, r: 0.62, g: 0.46, b: 0.28, a: 1, grav: 11, fade: 5, floor: p.y - 2 });
    if (mat === 'stone' || mat === 'plaster') S.emit({ x: p.x + n.x * 0.1, y: p.y, z: p.z + n.z * 0.1, vx: n.x * 0.6, vy: 0.1, vz: n.z * 0.6, life: 0, max: 2.2 + r(), s0: 0.25, s1: 1.4, rot: r() * 6, vr: (r() - 0.5) * 0.4, r: 0.78, g: 0.75, b: 0.68, a: 0.35, drag: 1.5, grav: -0.05, fin: 0.05 });
    if (mat === 'ground' || mat === 'dirt' || mat === 'sand') for (let k = 0; k < 5; k++) S.emit({ x: p.x, y: p.y + 0.05, z: p.z, vx: n.x * 1.5 + (r() - 0.5) * 2.5, vy: 3 + r() * 3.5, vz: n.z * 1.5 + (r() - 0.5) * 2.5, life: 0, max: 0.8, s0: 0.06, s1: 0.05, rot: 0, r: col[0] * 0.5, g: col[1] * 0.5, b: col[2] * 0.5, a: 1, grav: 12, fade: 5, floor: p.y });
    if (mat === 'ground' || mat === 'dirt' || mat === 'sand') this.decal(p, n, 'dirt', 0.22 + r() * 0.12);
    else if (mat !== 'foliage') this.decal(p, n, 'hole', 0.09 + r() * 0.05);
  }
  muzzle(p, dir, big) {
    const G = this.glow, S = this.smoke, r = Math.random;
    G.emit({ x: p.x, y: p.y, z: p.z, vx: dir.x * 2, vy: dir.y * 2, vz: dir.z * 2, life: 0, max: 0.05, s0: big ? 0.7 : 0.45, s1: big ? 0.9 : 0.6, rot: r() * 6, r: 3, g: 2.2, b: 1.2, a: 1, fade: 1 });
    for (let k = 0; k < 3; k++) S.emit({ x: p.x + dir.x * 0.2, y: p.y + dir.y * 0.2, z: p.z + dir.z * 0.2, vx: dir.x * (1.5 + r() * 2) + (r() - 0.5) * 0.4, vy: dir.y * 2 + 0.4 + r() * 0.4, vz: dir.z * (1.5 + r() * 2) + (r() - 0.5) * 0.4, life: 0, max: 0.9 + r() * 0.8, s0: 0.12, s1: 0.9, rot: r() * 6, vr: (r() - 0.5), r: 0.75, g: 0.73, b: 0.7, a: 0.28, drag: 2.5, grav: -0.25 });
    this.light(p.x + dir.x * 0.4, p.y + dir.y * 0.4, p.z + dir.z * 0.4, 0xffb060, big ? 30 : 18, 0.06, 10);
  }
  tracer(a, b, speed = 600) {
    const m = new THREE.Mesh(this.trGeo, this.trMat); m.position.copy(a); m.lookAt(b); const L = a.distanceTo(b);
    m.scale.set(1, 1, Math.min(L, 6)); this.scene.add(m);
    this.tracers.push({ m, a: a.clone(), dir: b.clone().sub(a).normalize(), L, d: 0, speed });
  }
  explosion(p, big = 1) {
    const S = this.smoke, G = this.glow, r = Math.random;
    // bola de fuego, humo negro que la envuelve, surtidor de tierra y anillo de polvo a ras de suelo
    for (let k = 0; k < 24 * big; k++) G.emit({ x: p.x, y: p.y + 0.3, z: p.z, vx: (r() - 0.5) * 14 * big, vy: r() * 12 * big, vz: (r() - 0.5) * 14 * big, life: 0, max: 0.28 + r() * 0.42, s0: 1.3 * big, s1: 2.1 * big, rot: r() * 6, vr: (r() - 0.5) * 3, r: 1.5, g: 0.5 + r() * 0.25, b: 0.1, a: 0.9, drag: 5, fade: 1.4 });
    for (let k = 0; k < 9 * big; k++) S.emit({ x: p.x + (r() - 0.5) * 0.6, y: p.y + 0.2, z: p.z + (r() - 0.5) * 0.6, vx: (r() - 0.5) * 3.4, vy: 7 + r() * 9 * big, vz: (r() - 0.5) * 3.4, life: 0, max: 1.3 + r() * 1.2, s0: 0.5 * big, s1: 2.3 * big, rot: r() * 6, vr: (r() - 0.5), r: 0.2, g: 0.155, b: 0.11, a: 0.95, drag: 1.5, grav: 6, fade: 2 });
    for (let k = 0; k < 10 * big; k++) { const a = r() * 6.28, v = 7 + r() * 5; S.emit({ x: p.x, y: p.y + 0.3, z: p.z, vx: Math.cos(a) * v, vy: 0.5, vz: Math.sin(a) * v, life: 0, max: 1.6 + r() * 1.4, s0: 0.6, s1: 3.2 * big, rot: r() * 6, vr: (r() - 0.5) * 0.5, r: 0.42, g: 0.36, b: 0.28, a: 0.36, drag: 2.6, grav: -0.05, fade: 1.2 }); }
    for (let k = 0; k < 18 * big; k++) S.emit({ x: p.x + (r() - 0.5), y: p.y + 0.4, z: p.z + (r() - 0.5), vx: (r() - 0.5) * 9 * big, vy: 2 + r() * 7 * big, vz: (r() - 0.5) * 9 * big, life: 0, max: 2.5 + r() * 3.5, s0: 0.8 * big, s1: 4.5 * big, rot: r() * 6, vr: (r() - 0.5) * 0.6, r: 0.12 + r() * 0.08, g: 0.11 + r() * 0.06, b: 0.1, a: 0.75, drag: 2.2, grav: -0.35 });
    for (let k = 0; k < 24 * big; k++) S.emit({ x: p.x, y: p.y + 0.3, z: p.z, vx: (r() - 0.5) * 16, vy: 4 + r() * 10, vz: (r() - 0.5) * 16, life: 0, max: 1.6, s0: 0.08, s1: 0.06, rot: r(), r: 0.2, g: 0.16, b: 0.12, a: 1, grav: 14, fade: 6, floor: p.y });
    this.light(p.x, p.y + 1.5, p.z, 0xff9a40, 260 * big, 0.35, 30);
    this.decal(_v.set(p.x, p.y + 0.02, p.z), _up, 'scorch', 4.5 * big);
  }
  blood(p) { this.decal(p, _up, 'blood', 0.6 + Math.random() * 0.6); }
  // fuegos y columnas de humo permanentes del escenario
  addFire(x, y, z, s) { this.fires.push({ x, y, z, s, acc: 0 }); }
  addSmoke(x, y, z, s) { this.smokers.push({ x, y, z, s, acc: Math.random() }); }
  update(dt, cam, wind) {
    this.time += dt; const r = Math.random;
    for (const f of this.fires) {
      if (cam.position.distanceToSquared(_v.set(f.x, f.y, f.z)) > 150 * 150) continue;
      f.acc += dt * 30 * f.s * this.qp;
      while (f.acc > 1) { f.acc--; this.glow.emit({ x: f.x + (r() - 0.5) * f.s, y: f.y, z: f.z + (r() - 0.5) * f.s, vx: wind.x * 0.3 + (r() - 0.5) * 0.4, vy: 1.4 + r() * 1.6, vz: wind.z * 0.3 + (r() - 0.5) * 0.4, life: 0, max: 0.5 + r() * 0.5, s0: 0.6 * f.s, s1: 0.1, rot: r() * 6, vr: (r() - 0.5) * 2, r: 2.4, g: 1.0 + r() * 0.4, b: 0.25, a: 0.9, fade: 1.2 });
        if (r() < 0.12) this.glow.emit({ x: f.x, y: f.y + 0.5, z: f.z, vx: (r() - 0.5) * 1.5 + wind.x, vy: 2 + r() * 3, vz: (r() - 0.5) * 1.5 + wind.z, life: 0, max: 1.5 + r(), s0: 0.04, s1: 0.03, rot: 0, r: 3, g: 1.4, b: 0.4, a: 1, drag: 0.6 });
        if (r() < 0.25) this.smoke.emit({ x: f.x, y: f.y + 1, z: f.z, vx: wind.x * 0.6, vy: 1.6 + r(), vz: wind.z * 0.6, life: 0, max: 3 + r() * 2, s0: 0.6, s1: 3, rot: r() * 6, vr: 0.2, r: 0.12, g: 0.11, b: 0.1, a: 0.5, drag: 0.3, fin: 0.15 }); }
    }
    // las luces de fuego van a los dos incendios más cercanos a la cámara
    // (sin arrays nuevos por fotograma: se reutiliza la lista y se recalcula la distancia en cada fuego)
    const near = this._near || (this._near = []);
    if (this._nearSrc !== this.fires || near.length !== this.fires.length) { this._nearSrc = this.fires; near.length = 0; for (const f of this.fires) near.push([f, 0]); }
    for (const e of near) e[1] = cam.position.distanceToSquared(_v.set(e[0].x, e[0].y, e[0].z));
    near.sort((a, b) => a[1] - b[1]);
    this.fireLights.forEach((l, i) => { const e = near[i]; if (!e || e[1] > 45 * 45) { l.intensity = 0; l.position.set(0, -500, 0); return; } const f = e[0]; l.position.set(f.x, f.y + 0.8, f.z); l.intensity = (6 + Math.sin(this.time * 17 + f.x) * 1.5 + Math.sin(this.time * 31) * 1) * f.s; });
    for (const s of this.smokers) {
      s.acc += dt * 4 * s.s * this.qp;
      while (s.acc > 1) { s.acc--; this.smoke.emit({ x: s.x + (r() - 0.5) * 2, y: s.y, z: s.z + (r() - 0.5) * 2, vx: wind.x, vy: 1.2 + r() * 0.8, vz: wind.z, life: 0, max: 9 + r() * 6, s0: 1.2 * s.s, s1: 6.5 * s.s, rot: r() * 6, vr: (r() - 0.5) * 0.15, r: 0.2, g: 0.19, b: 0.18, a: 0.4, drag: 0.08, fin: 0.1, fade: 1.2 }); }
    }
    this.smoke.update(dt); this.glow.update(dt);
    for (const L of this.lights) { if (L.t < L.max) { L.t += dt; L.l.intensity = L.i0 * Math.max(0, 1 - L.t / L.max); } else if (L.l.intensity) { L.l.intensity = 0; L.l.position.set(0, -500, 0); } } // luces sin uso: lejos y apagadas
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i]; t.d += t.speed * dt;
      if (t.d > t.L) { this.scene.remove(t.m); this.tracers.splice(i, 1); continue; }
      t.m.position.copy(t.a).addScaledVector(t.dir, t.d); t.m.scale.z = Math.min(6, t.L - t.d);
    }
  }
  syncFog(scene) { for (const P of [this.smoke]) { P.mat.uniforms.fogColor.value.copy(scene.fog.color); P.mat.uniforms.fogDensity.value = scene.fog.density; } }
}
const _v = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
