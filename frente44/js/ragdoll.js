// Caída física de los soldados: 14 puntos unidos por distancias (Verlet), con choque contra suelo y muros.
// Trabaja en unidades del modelo y en el espacio del soldado; al quedarse quieto se duerme y no cuesta nada
import * as THREE from 'three';

// pelvis, hombros, cintura, cabeza, rodillas, tobillos, codos y manos
const HL = 0, HR = 1, SL = 2, SR = 3, M = 4, H = 5, KL = 6, KR = 7, FL = 8, FR = 9, EL = 10, ER = 11, WL = 12, WR = 13, N = 14;
const REST = [[0, 28, -4.4], [0, 28, 4.4], [0, 50.2, -9.1], [0, 50.2, 9.1], [0, 36, 0], [0.5, 61, 0]];
const RAD = [5, 5, 5.6, 5.6, 5.5, 5.6, 3.6, 3.6, 3, 3, 2.6, 2.6, 1.8, 1.8], INV = [0.5, 0.5, 0.5, 0.5, 0.7, 1, 1, 1, 1.3, 1.3, 1.3, 1.3, 2, 2];
const rest = (a, b) => Math.hypot(REST[a][0] - REST[b][0], REST[a][1] - REST[b][1], REST[a][2] - REST[b][2]);
// [a, b, longitud, rigidez, tipo]: tipo 0 fija, 1 mínima (límites de las articulaciones)
const C = [];
for (const [a, b, k] of [[HL, HR, 1], [SL, SR, 1], [HL, M, 1], [HR, M, 1], [SL, M, 1], [SR, M, 1], [HL, SL, 0.35], [HR, SR, 0.35], [HL, SR, 0.25], [HR, SL, 0.25], [H, SL, 0.9], [H, SR, 0.9]]) C.push([a, b, rest(a, b), k, 0]);
for (const [a, b, l] of [[HL, KL, 13.5], [HR, KR, 13.5], [KL, FL, 12.2], [KR, FR, 12.2], [SL, EL, 11.5], [SR, ER, 11.5], [EL, WL, 12.4], [ER, WR, 12.4]]) C.push([a, b, l, 1, 0]);
for (const [a, b, l, k] of [[H, M, 21, 0.6], [HL, FL, 12, 0.5], [HR, FR, 12, 0.5], [SL, KL, 18, 0.4], [SR, KR, 18, 0.4], [SL, WL, 9, 0.5], [SR, WR, 9, 0.5], [KL, KR, 7, 0.5], [FL, FR, 6, 0.5], [EL, M, 11, 0.5], [ER, M, 11, 0.5], [WL, M, 9, 0.5], [WR, M, 9, 0.5], [WL, H, 9, 0.5], [WR, H, 9, 0.5]]) C.push([a, b, l, k, 1]);

const STEP = 1 / 60, G = 366; // 9,8 m/s² en unidades del modelo
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _a = new THREE.Vector3(), _o = new THREE.Vector3(), _m = new THREE.Matrix4();
const _qp = new THREE.Quaternion(), _qs = new THREE.Quaternion(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const DOWN = new THREE.Vector3(0, -1, 0), rnd = (k) => (Math.random() - 0.5) * 2 * k;

export class Ragdoll {
  // hit: { x, z (dirección del golpe en el mundo), zone: head|body|legs, how: gun|melee|grenade }; vx, vz: velocidad que llevaba
  constructor(S, world, hit, vx, vz, U) {
    this.S = S; this.U = U; this.t = 0; this.acc = 0; this.calm = 0; this.done = false;
    const g = S.g, P = this.p = new Float32Array(N * 3), Q = this.q = new Float32Array(N * 3), yaw = S.yaw, c = this.c = Math.cos(yaw), s = this.s = Math.sin(yaw);
    this.gx = g.position.x; this.gy = g.position.y; this.gz = g.position.z; this.world = world;
    this.boxes = world ? world.boxesNear(this.gx, this.gz, 4).filter(b => b.max.y > this.gy + 0.1 && b.min.y < this.gy + 2.2) : [];
    this.floor = new Float32Array(N); this.up = new Uint8Array(N);
    // parte de la postura en la que estaba
    g.updateMatrixWorld(true); const inv = _m.copy(S.root.matrixWorld).invert();
    const put = (i, b, x, y, z) => { _a.set(x, y, z).applyMatrix4(b.matrixWorld).applyMatrix4(inv); P[i * 3] = _a.x; P[i * 3 + 1] = _a.y; P[i * 3 + 2] = _a.z; };
    put(HL, S.hipL, 0, 0, 0); put(HR, S.hipR, 0, 0, 0); put(SL, S.shL, 0, 0, 0); put(SR, S.shR, 0, 0, 0); put(M, S.spine, 0, 5, 0); put(H, S.head, 0.5, 6, 0);
    put(KL, S.kneeL, 0, 0, 0); put(KR, S.kneeR, 0, 0, 0); put(FL, S.ankL, 0, 0, 0); put(FR, S.ankR, 0, 0, 0); put(EL, S.elL, 0, 0, 0); put(ER, S.elR, 0, 0, 0); put(WL, S.elL, 0, -12.4, 0); put(WR, S.elR, 0, -12.4, 0);
    // impulso: lo que llevaba corriendo más el golpe (en m/s, pasado al espacio del soldado)
    const k = 1 / U, V = [], lx = (hit.x * c + hit.z * s), lz = (-hit.x * s + hit.z * c), L = Math.hypot(lx, lz) || 1, fx = lx / L, fz = lz / L, mx = vx * c + vz * s, mz = -vx * s + vz * c;
    for (let i = 0; i < N; i++) { const low = i === FL || i === FR ? 0.25 : i === KL || i === KR ? 0.6 : 0.85; V.push([mx * low, 0, mz * low]); }
    const push = (i, v, up = 0) => { V[i][0] += fx * v; V[i][1] += up; V[i][2] += fz * v; };
    const blast = hit.how === 'grenade' || hit.how === 'tank' || hit.how === 'blast', side = Math.random() < 0.5;
    this.stiffL = this.stiffR = 0; this.clutch = 0;
    if (blast) { const f = 2.6 + Math.random() * 1.8, u = 1.7 + Math.random() * 1.3; for (let i = 0; i < N; i++) { push(i, f, u + rnd(0.5)); V[i][0] += rnd(1.2); V[i][2] += rnd(1.2); } push(side ? KL : KR, 1.5, 1.5); }
    else if (hit.zone === 'head') { push(H, 3.4, 0.4); push(SL, 0.9); push(SR, 0.9); push(side ? SL : SR, 0.5); this.stiffL = this.stiffR = 0.08; }
    else if (hit.zone === 'legs') { push(side ? KL : KR, 2.6); push(side ? FL : FR, 2.2); V[SL][0] += 0.6; V[SR][0] += 0.6; if (side) this.stiffR = 0.35; else this.stiffL = 0.35; }
    else { const f = hit.how === 'melee' ? 2.6 : 1.7 + Math.random() * 0.8; push(SL, f * (side ? 1.25 : 0.7)); push(SR, f * (side ? 0.7 : 1.25)); push(M, f * 0.7); push(H, f * 0.6); push(HL, f * 0.4); push(HR, f * 0.4);
      // una pierna aguanta más que la otra: gira al caer
      const st = 0.18 + Math.random() * 0.4; this.stiffL = side ? st : st * 0.3; this.stiffR = side ? st * 0.3 : st; this.clutch = Math.random() < 0.6 ? 0.55 : 0; }
    for (let i = 0; i < N; i++) for (let a = 0; a < 3; a++) Q[i * 3 + a] = P[i * 3 + a] - V[i][a] * k * STEP;
    this.legL = this.dist(HL, FL); this.legR = this.dist(HR, FR);
    // el casco puede salir despedido
    if (hit.zone === 'head' ? Math.random() < 0.7 : blast ? Math.random() < 0.5 : false) {
      const b = S.helm; S.root.attach(b); this.helm = { b, v: [fx * (1.5 + Math.random() * 1.5) * k, (1.8 + Math.random() * 1.4) * k, (fz * 1.6 + rnd(0.7)) * k], w: new THREE.Vector3(rnd(9), rnd(5), rnd(9)), rest: false };
    }
  }
  dist(a, b) { const p = this.p; a *= 3; b *= 3; return Math.hypot(p[a] - p[b], p[a + 1] - p[b + 1], p[a + 2] - p[b + 2]); }
  // altura del suelo (en unidades del modelo) bajo un punto
  ground(x, y, z) {
    if (!this.world) return 0;
    const U = this.U, wx = this.gx + (x * this.c - z * this.s) * U, wz = this.gz + (x * this.s + z * this.c) * U, wy = this.gy + y * U; let h = this.world.heightAt(wx, wz);
    for (const b of this.boxes) if (wx > b.min.x && wx < b.max.x && wz > b.min.z && wz < b.max.z && b.max.y <= wy + 0.12 && b.max.y > h) h = b.max.y;
    return (h - this.gy) / U;
  }
  // saca un punto de los muros
  walls(o, r) {
    const p = this.p, U = this.U; let hit = false;
    for (const b of this.boxes) {
      const wy = this.gy + p[o + 1] * U; if (wy > b.max.y + 0.02 || wy < b.min.y) continue;
      let wx = this.gx + (p[o] * this.c - p[o + 2] * this.s) * U, wz = this.gz + (p[o] * this.s + p[o + 2] * this.c) * U; const R = r * U;
      const a = wx - b.min.x + R, e = b.max.x + R - wx, d = wz - b.min.z + R, f = b.max.z + R - wz; if (a <= 0 || e <= 0 || d <= 0 || f <= 0) continue;
      const t = b.max.y - wy, m = Math.min(a, e, d, f); if (t < 0.12 && t < m) continue; // (por arriba lo resuelve el suelo)
      if (m === a) wx -= a; else if (m === e) wx += e; else if (m === d) wz -= d; else wz += f;
      const lx = (wx - this.gx) / U, lz = (wz - this.gz) / U; p[o] = lx * this.c + lz * this.s; p[o + 2] = -lx * this.s + lz * this.c; hit = true;
    }
    return hit;
  }
  pull(a, b, l, k, type) {
    const p = this.p, wa = INV[a], wb = INV[b]; a *= 3; b *= 3; const x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2], d = Math.sqrt(x * x + y * y + z * z) || 1e-3;
    if (type === 1 && d >= l) return;
    const f = (d - l) / d * k / (wa + wb), fa = f * wa, fb = f * wb; p[a] += x * fa; p[a + 1] += y * fa; p[a + 2] += z * fa; p[b] -= x * fb; p[b + 1] -= y * fb; p[b + 2] -= z * fb;
  }
  frame() { // ejes de la pelvis: hacia arriba, a la derecha y al frente
    const p = this.p; _z.set(p[3] - p[0], p[4] - p[1], p[5] - p[2]).normalize(); _o.set((p[0] + p[3]) / 2, (p[1] + p[4]) / 2, (p[2] + p[5]) / 2);
    _y.set(p[12], p[13], p[14]).sub(_o); _y.addScaledVector(_z, -_y.dot(_z)); if (_y.lengthSq() < 1e-4) _y.set(0, 1, 0); _y.normalize(); _x.crossVectors(_y, _z);
  }
  step() {
    const p = this.p, q = this.q, t = this.t += STEP; let mv = 0;
    for (let i = 0, o = 0; i < N; i++, o += 3) {
      const vx = (p[o] - q[o]) * 0.995, vy = (p[o + 1] - q[o + 1]) * 0.995, vz = (p[o + 2] - q[o + 2]) * 0.995; mv = Math.max(mv, vx * vx + vy * vy + vz * vz);
      q[o] = p[o]; q[o + 1] = p[o + 1]; q[o + 2] = p[o + 2]; p[o] += vx; p[o + 1] += vy - G * STEP * STEP; p[o + 2] += vz;
      this.floor[i] = this.ground(p[o], p[o + 1], p[o + 2]);
    }
    if (t < this.clutch) { this.pull(WL, M, 9, 0.05, 0); this.pull(WR, M, 9, 0.05, 0); } // se lleva las manos al pecho
    const kl = t < this.stiffL ? 0.7 * (1 - t / this.stiffL) : 0, kr = t < this.stiffR ? 0.7 * (1 - t / this.stiffR) : 0;
    for (let it = 0; it < 7; it++) {
      for (let i = 0; i < C.length; i++) { const c = C[i]; this.pull(c[0], c[1], c[2], c[3], c[4]); }
      if (kl) this.pull(HL, FL, this.legL, kl, 1); if (kr) this.pull(HR, FR, this.legR, kr, 1);
      if (it % 2 === 0) { // las rodillas solo doblan hacia delante y la cadera no se dobla del revés
        this.frame();
        for (let k = 0; k < 2; k++) { const h = k * 3, n = (KL + k) * 3, f = (FL + k) * 3;
          let d = (p[n] - (p[h] + p[f]) / 2) * _x.x + (p[n + 1] - (p[h + 1] + p[f + 1]) / 2) * _x.y + (p[n + 2] - (p[h + 2] + p[f + 2]) / 2) * _x.z;
          if (d < 0.6) { d = (0.6 - d) * 0.4; for (let a = 0; a < 3; a++) { const e = _x.getComponent(a) * d; p[n + a] += e; p[f + a] -= e * 0.7; p[h + a] -= e * 0.3; } }
          d = (p[n] - p[h]) * _x.x + (p[n + 1] - p[h + 1]) * _x.y + (p[n + 2] - p[h + 2]) * _x.z; if (d < -5) { d = (-5 - d) * 0.4; for (let a = 0; a < 3; a++) p[n + a] += _x.getComponent(a) * d; } }
      }
      for (let i = 0, o = 0; i < N; i++, o += 3) { const y = this.floor[i] + RAD[i]; if (p[o + 1] < y) { p[o + 1] = y; this.up[i] = 1; } }
      if (this.boxes.length && it % 3 === 0) for (let i = 0; i < N; i++) if (this.walls(i * 3, RAD[i] * 0.8)) this.up[i] = 1;
    }
    // rozamiento y golpe contra el suelo (sin rebotes)
    const mu = t > 1.6 ? 0.6 : 0.3;
    for (let i = 0, o = 0; i < N; i++, o += 3) if (this.up[i]) { this.up[i] = 0; q[o] += (p[o] - q[o]) * mu; q[o + 2] += (p[o + 2] - q[o + 2]) * mu; q[o + 1] += (p[o + 1] - q[o + 1]) * 0.7; }
    if (t > 2.5) for (let i = 0; i < N * 3; i++) q[i] += (p[i] - q[i]) * 0.12; // se va apagando
    this.calm = mv < 0.03 ? this.calm + 1 : 0; if ((this.calm > 14 && t > 0.8) || t > 5) this.done = true;
    const h = this.helm; if (h && !h.rest) { const b = h.b.position; h.v[1] -= G * STEP; b.x += h.v[0] * STEP; b.y += h.v[1] * STEP; b.z += h.v[2] * STEP; _a.copy(h.w).multiplyScalar(STEP); const an = _a.length(); if (an > 1e-5) h.b.quaternion.premultiply(_q.setFromAxisAngle(_a.divideScalar(an), an));
      const y = this.ground(b.x, b.y + 4, b.z) + 1.2; if (b.y < y && h.v[1] < 0) { b.y = y; h.v[1] *= -0.35; h.v[0] *= 0.6; h.v[2] *= 0.6; h.w.multiplyScalar(0.55); if (Math.abs(h.v[1]) < 14) { h.rest = true; _a.set(0, 1, 0).applyQuaternion(h.b.quaternion); _q.setFromUnitVectors(_a, _y.set(0, _a.y < -0.2 ? -1 : 1, 0)); h.b.quaternion.premultiply(_q); if (_a.y < -0.2) b.y += 5; } } }
  }
  // pasa los puntos a los huesos
  pose() {
    const p = this.p, S = this.S, V = (i, out) => out.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
    this.frame(); _qp.setFromRotationMatrix(_m.makeBasis(_x, _y, _z)); S.body.quaternion.copy(_qp); S.body.position.copy(_o).addScaledVector(_y, -28);
    const px = this.px || (this.px = new THREE.Vector3()), pz = this.pz || (this.pz = new THREE.Vector3()); pz.copy(_z); px.copy(_x);
    const base = _o.addScaledVector(_y, 3); // pivote de la columna
    _z.set(p[SR * 3] - p[SL * 3], p[SR * 3 + 1] - p[SL * 3 + 1], p[SR * 3 + 2] - p[SL * 3 + 2]).normalize();
    _y.set((p[SR * 3] + p[SL * 3]) / 2, (p[SR * 3 + 1] + p[SL * 3 + 1]) / 2, (p[SR * 3 + 2] + p[SL * 3 + 2]) / 2); const neckX = _y.x, neckY = _y.y, neckZ = _y.z;
    _y.sub(base); _y.addScaledVector(_z, -_y.dot(_z)).normalize(); _x.crossVectors(_y, _z); _qs.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
    S.spine.quaternion.copy(_qp).invert().multiply(_qs);
    // cabeza: mira hacia donde queda, con el cuello limitado
    _a.copy(_y).multiplyScalar(4); const hx = p[H * 3] - neckX - _a.x, hy = p[H * 3 + 1] - neckY - _a.y, hz = p[H * 3 + 2] - neckZ - _a.z;
    _a.set(hx, hy, hz).normalize().applyQuaternion(_q.copy(_qs).invert()); S.head.quaternion.setFromUnitVectors(DOWN, _a.negate()); S.head.quaternion.multiply(_q.setFromAxisAngle(_a.set(0, 1, 0), this.turn ??= rnd(0.9)));
    for (const [sh, el, a, b, c] of [[S.shL, S.elL, SL, EL, WL], [S.shR, S.elR, SR, ER, WR]]) {
      V(b, _a).sub(V(a, _o)).normalize().applyQuaternion(_q.copy(_qs).invert()); sh.quaternion.setFromUnitVectors(DOWN, _a);
      _q2.copy(_qs).multiply(sh.quaternion).invert(); V(c, _a).sub(V(b, _o)).normalize().applyQuaternion(_q2); el.quaternion.setFromUnitVectors(DOWN, _a);
    }
    for (const [hip, kn, an, a, b, c] of [[S.hipL, S.kneeL, S.ankL, HL, KL, FL], [S.hipR, S.kneeR, S.ankR, HR, KR, FR]]) {
      const bone = (from, to, q) => { V(from, _y).sub(V(to, _o)).normalize(); _z.copy(pz).addScaledVector(_y, -pz.dot(_y)); if (_z.lengthSq() < 0.05) _z.crossVectors(px, _y); _z.normalize(); _x.crossVectors(_y, _z); return q.setFromRotationMatrix(_m.makeBasis(_x, _y, _z)); };
      bone(a, b, _q2); hip.quaternion.copy(_qp).invert().multiply(_q2); bone(b, c, _q); kn.quaternion.copy(_q2.invert()).multiply(_q);
      an.rotation.set(0, 0, an.rotation.z + (-0.5 - an.rotation.z) * 0.08); // el pie queda caído
    }
    S.skin.boundingSphere.center.set(p[M * 3], p[M * 3 + 1], p[M * 3 + 2]);
  }
  update(dt) {
    if (this.done) return;
    this.acc = Math.min(this.acc + dt, STEP * 4); let n = 0;
    while (this.acc >= STEP && !this.done) { this.acc -= STEP; this.step(); n++; }
    if (n) this.pose();
  }
}
