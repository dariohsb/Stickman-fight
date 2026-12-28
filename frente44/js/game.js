// Partida: combate, granadas, recogida de armas, misión por fases y HUD
import * as THREE from 'three';
import { Player } from './player.js';
import { Squad } from './squad.js';
import { Bot } from './ai.js';
import { WEAPONS, ViewModel } from './weapons.js';
import { gunModel, SOLDIER_SCALE, _flashMat } from './soldier.js';
import { Input } from './input.js';
import { Conquest } from './conquest.js';
import { Survival } from './survival.js';
import { Campaign, CHECKPOINTS } from './campaign.js';
import { Tips } from './tips.js';
import { popScore } from './cqui.js';

export const DIFFS = {
  recluta: { name: 'Recluta', aiSpread: 0.075, dmgTaken: 0.55, tokens: 1, react: 0.7, reactDelay: 1.5, sight: 0.85 },
  veterano: { name: 'Veterano', aiSpread: 0.05, dmgTaken: 1, tokens: 2, react: 1, reactDelay: 1, sight: 1 },
  leyenda: { name: 'Leyenda', aiSpread: 0.034, dmgTaken: 1.5, tokens: 4, react: 1.35, reactDelay: 0.7, sight: 1.15 }
};
const TAU = Math.PI * 2;
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3();

// rayo contra esfera y contra cápsula (segmento con radio)
function raySphere(o, d, c, r) { const ox = o.x - c.x, oy = o.y - c.y, oz = o.z - c.z; const b = ox * d.x + oy * d.y + oz * d.z, cc = ox * ox + oy * oy + oz * oz - r * r, h = b * b - cc; if (h < 0) return -1; const t = -b - Math.sqrt(h); return t > 0 ? t : -1; }
function rayCapsule(o, d, a, b, r) {
  // aproximación: varias esferas a lo largo del segmento
  let best = -1; const n = Math.max(2, Math.ceil(a.distanceTo(b) / r));
  for (let k = 0; k <= n; k++) { _v4.lerpVectors(a, b, k / n); const t = raySphere(o, d, _v4, r); if (t > 0 && (best < 0 || t < best)) best = t; }
  return best;
}

const _qd = new THREE.Quaternion(), _yd = new THREE.Vector3(0, 1, 0);
export class Game {
  constructor(app, o) {
    this.app = app; this.engine = app.engine; this.scene = app.engine.scene; this.level = app.level; this.world = app.level.world;
    this.fx = app.fx; this.audio = app.audio; this.settings = app.settings; this.hud = app.hud;
    this.diff = DIFFS[o.diff] || DIFFS.veterano; this.time = 0; this.lastShotT = -9;
    this.squad = new Squad(this); this.bots = []; this.grenades = []; this.pickups = []; this.timers = []; this.hurtFlash = 0; this.shake = 0; this.flash = 0;
    this.vm = app.vm; this.vm.reset(); this.vm.set(o.loadout[0]);
    const sx = -122, sz = this.level.roadZ(-122) + 3;
    this.p = new Player(this, sx, sz, o.loadout, o.grenades); this.p.yaw = 0;
    const self = this;
    // el jugador como "actor" para la IA
    this.player = {
      isPlayer: true, team: 'ally', get p() { return self.p; }, // (al reaparecer, el jugador es otro objeto)
      get alive() { return !self.p.dead; }, get dead() { return self.p.dead; }, get pos() { return self.p.pos; }, get yaw() { return self.p.yaw; },
      eye(out) { return self.p.eyePos(out); }, aimPoint(out) { self.p.eyePos(out); out.y -= self.p.crouch ? 0.3 : 0.45; return out; }
    };
    this.makeArc();
    this.phase = 0; this.phaseT = 0; this.ended = false; this.msgs = [];
    this.grenadeTeamT = { ally: 0, axis: 0 };
    this.sunVis = true; this.sunT = 0;
    this.objective = null;
    // modo: campaña (misión por fases) o campo de batalla (conquista con reaparición)
    this.mode = o.mode === 'conquest' || o.mode === 'survival' ? o.mode : 'campaign';
    if (this.mode === 'conquest') { this.phase = 1; this.triggers = []; this.interacts = []; this.bf = this.cq = new Conquest(this); }
    else if (this.mode === 'survival') { this.phase = 1; this.triggers = []; this.interacts = []; this.bf = this.sv = new Survival(this); }
    else this.setupMission(o.checkpoint);
    this.tips = new Tips(this);
  }
  get actors() { return [this.player, ...this.bots]; }
  spawn(o) { const b = new Bot(this, o); this.bots.push(b); return b; }
  // ---------------- misión ----------------
  setupMission(cp) {
    const L = this.level, rz = L.roadZ, C = cp && CHECKPOINTS[cp.n];
    // pelotón aliado
    const names = ['Sgto. Kowalski', 'Cabo Reyes', 'Soldado Miller'];
    if (C) return this.resumeAt(cp, C, names);
    names.forEach((n, i) => this.spawn({ team: 'ally', role: i === 1 ? 'smg' : 'rifle', x: -124 + i * 1.5, z: rz(-124) + 1 + i * 1.8, name: n, follow: i - 1, yaw: 0 }));
    // puesto avanzado
    const A = { x: -62, z: 0, r: 14 };
    this.spawn({ team: 'axis', role: 'mg', static: true, crouch: true, x: -63.5, z: -1, yaw: Math.PI, anchor: A });
    for (const [x, z, role] of [[-61, -5, 'rifle'], [-59.5, 4, 'rifle'], [-66, 13, 'rifle'], [-60, -15, 'rifle'], [-57, -1, 'smg'], [-69, -26, 'rifle']]) this.spawn({ team: 'axis', role, x, z, yaw: Math.PI + (Math.random() - 0.5), anchor: A });
    this.setObjective('Neutraliza el nido de ametralladora', 'El puesto avanzado alemán bloquea el camino al pueblo.', { x: -63, z: 0 });
    this.radio('Sgto. Kowalski', 'Ese puesto tiene una MG 42. No vayas por la carretera: rodéalo por el seto del norte o del sur.');
    this.setTriggers();
  }
  setTriggers() {
    const L = this.level, rz = L.roadZ;
    this.triggers = [
      { when: () => this.phase === 0 && this.areaClear(-62, 0, 26), run: () => { this.phase = 1; this.spawnVillage(); this.setObjective('Avanza por el pueblo', 'Despeja la calle principal de Le Mesnil-Sauveur hasta la plaza.', { x: 6, z: -6 }); this.radio('Sgto. Kowalski', 'Puesto despejado. Al pueblo. Ojo con las ventanas.'); } },
      { when: () => this.phase === 1 && this.p.pos.x > -12 && this.areaClear(-28, 0, 26), run: () => { this.phase = 2; this.spawnSquare(); this.setObjective('Destruye el cañón antiaéreo', 'Coloca la carga explosiva en el antiaéreo de la plaza [F].', L.flak); this.radio('Sgto. Kowalski', 'Ahí está el antiaéreo. Cuidado con el campanario: tienen un tirador.'); } },
      { when: () => this.phase === 4, run: () => { this.phase = 5; this.spawnCP(); this.setObjective('Recupera los planos', 'Registra el puesto de mando, al sur de la plaza.', this.docs); this.radio('Sgto. Kowalski', 'El cañón ya no disparará. Los planos de defensa están en el puesto de mando, cruzando la calle.'); } },
      { when: () => this.phase === 6, run: () => { this.phase = 7; this.startCounter(); } },
      { when: () => this.phase === 7 && this.waveI >= this.waves.length && this.waveLeft() === 0, run: () => { this.phase = 8; this.spawnEast(); this.setObjective('Llega al punto de extracción', 'Reúnete con la columna aliada en el cruce del este.', { x: 122, z: rz(122) }); this.radio('Sgto. Kowalski', 'Los hemos frenado. ¡Al cruce del este, nos recogen allí!'); } },
      { when: () => this.phase === 8 && Math.hypot(this.p.pos.x - 122, this.p.pos.z - rz(122)) < 7, run: () => this.finish(true) }
    ];
    // carga del antiaéreo y documentos
    this.docs = { x: 28.5, z: 10, y: 0.82 };
    const dm = new THREE.Group();
    const paper = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.03, 0.3), new THREE.MeshStandardMaterial({ color: 0x6a5a3a, roughness: 0.8 })); dm.add(paper);
    const sheet = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.01, 0.22), new THREE.MeshStandardMaterial({ color: 0xe8e0c8, roughness: 0.9 })); sheet.position.set(0.05, 0.02, 0.02); sheet.rotation.y = 0.2; dm.add(sheet);
    dm.position.set(this.docs.x, this.docs.y, this.docs.z); this.scene.add(dm); this.docsMesh = dm;
    // mesa bajo los documentos
    this.interacts = [
      { x: L.flak.x + 1.4, z: L.flak.z, r: 2.6, label: 'Colocar carga explosiva', hold: 2.2, ok: () => this.phase === 2, done: () => this.plantCharge() },
      { x: this.docs.x, z: this.docs.z, r: 2.0, label: 'Coger los planos', hold: 0.6, ok: () => this.phase === 5, done: () => { this.scene.remove(this.docsMesh); this.phase = 6; this.radio('Tú', 'Tengo los planos.'); } }
    ];
  }
  // se retoma la misión en un punto de control: lo anterior se da por hecho y se lanza el disparador de esa fase
  resumeAt(cp, C, names) {
    const p = this.p, s = this.openSpot(C.x, C.z); p.pos.set(s.x, this.world.groundAt(s.x, s.z, this.world.heightAt(s.x, s.z) + 0.5), s.z); p.yaw = C.yaw;
    p.slots = cp.slots.map(q => ({ ...q })); p.grenades = cp.grenades; Object.assign(p.stats, cp.stats); this.time = cp.time; this.statBase = { ...cp.stats }; this.vm.set(p.weapon.key); p.protT = 2.5;
    names.forEach((n, i) => { if (!cp.allies.includes(n)) return; const q = this.openSpot(s.x - Math.cos(C.yaw) * 2.5 + (i - 1) * 1.4 * Math.sin(C.yaw), s.z - Math.sin(C.yaw) * 2.5 + (i - 1) * 1.4 * Math.cos(C.yaw)); this.spawn({ team: 'ally', role: i === 1 ? 'smg' : 'rifle', x: q.x, z: q.z, name: n, follow: i - 1, yaw: C.yaw }); });
    this.setTriggers(); for (let i = 0; i <= C.t; i++) this.triggers[i].done = true;
    if (cp.n >= 5) this.burnFlak(); if (cp.n >= 7) this.scene.remove(this.docsMesh);
    this.triggers[C.t].run(); this.lastCp = cp.n;
  }
  // el sitio libre más cercano a un punto (en la rejilla por la que anda la IA)
  openSpot(x, z) {
    const w = this.world; let best = null, bd = 1e9;
    for (let dz = -5; dz <= 5; dz++) for (let dx = -5; dx <= 5; dx++) { const i = Math.floor(x + dx - w.b.x0), j = Math.floor(z + dz - w.b.z0); if (i < 0 || j < 0 || i >= w.nw || j >= w.nh || w.nblk[j * w.nw + i]) continue; const px = w.b.x0 + i + 0.5, pz = w.b.z0 + j + 0.5, d = Math.hypot(px - x, pz - z); if (d < bd) { bd = d; best = { x: px, z: pz }; } }
    return best || { x, z };
  }
  burnFlak() { const f = this.level.flak; this.fx.addFire(f.x, f.y + 1.5, f.z, 1.4); this.fx.addSmoke(f.x, f.y + 2.5, f.z, 1.4); }
  // objetivo cumplido: se repone algo de munición y se guarda el progreso
  checkpoint() {
    if (this.bf || !Object.hasOwn(CHECKPOINTS, this.phase) || this.lastCp >= this.phase) return; this.lastCp = this.phase;
    const p = this.p; for (const s of p.slots) s.reserve = Math.max(s.reserve, Math.round(WEAPONS[s.key].reserve * 0.6)); p.grenades = Math.max(p.grenades, 2);
    Campaign.save({ n: this.phase, slots: p.slots.map(s => ({ ...s })), grenades: p.grenades, time: this.time, stats: { ...p.stats }, allies: this.bots.filter(b => b.team === 'ally' && b.alive && b.name).map(b => b.name) });
    this.hud.toast('Punto de control', 'Munición repuesta'); this.audio.notes([523, 784]);
  }
  areaClear(x, z, r) { return !this.bots.some(b => b.alive && b.team === 'axis' && Math.hypot(b.pos.x - x, b.pos.z - z) < r); }
  aliveAxis() { return this.bots.filter(b => b.alive && b.team === 'axis').length; }
  // solo los del contraataque: un rezagado de antes (el tirador del campanario, alguien en una casa) no debe frenarlo
  waveLeft() { return this.bots.filter(b => b.alive && b.wv).length; }
  windowSpots(f) { return this.level.windows.filter(f); }
  spawnVillage() {
    const A = { x: -28, z: 0, r: 26 };
    const ws = this.windowSpots(w => w.x > -50 && w.x < -4 && Math.abs(w.nz) > 0 && ((w.z < 0 && w.nz > 0) || (w.z > 0 && w.nz < 0)));
    const pick = ws.sort(() => Math.random() - 0.5).slice(0, 5);
    for (const w of pick) this.spawn({ team: 'axis', role: Math.random() < 0.3 ? 'smg' : 'rifle', x: w.x - w.nx * 0.3, z: w.z - w.nz * 0.3, yaw: Math.atan2(w.nz, w.nx), anchor: { x: w.x, z: w.z, r: 6 } });
    for (const [x, z, role] of [[-6, -4.2, 'smg'], [-16.5, 3.6, 'rifle'], [-20, -4.5, 'rifle'], [-33, 2.5, 'rifle']]) this.spawn({ team: 'axis', role, x, z, yaw: Math.PI, anchor: A });
    // patrulla que viene de la plaza
    const pb = this.spawn({ team: 'axis', role: 'rifle', x: 4, z: -2, yaw: Math.PI, anchor: A }); pb.patrol = [{ x: 4, z: -2 }, { x: -30, z: -1.5 }];
  }
  spawnSquare() {
    const L = this.level, f = L.flak, A = { x: 17, z: -22, r: 16 };
    for (const [dx, dz, role] of [[-3, 2.5, 'rifle'], [3, -3, 'smg'], [3.5, 3, 'rifle'], [-3.5, -2.5, 'rifle'], [-6, 9, 'rifle'], [8, 10, 'smg']]) this.spawn({ team: 'axis', role, x: f.x + dx, z: f.z + dz, yaw: Math.PI * 0.75, anchor: A });
    const s = L.sniperSpot; this.spawn({ team: 'axis', role: 'sniper', static: true, x: s.x, y: s.y, z: s.z, yaw: Math.PI / 2 + 0.6, anchor: { x: s.x, z: s.z, r: 1 }, weapon: 'kar98' });
    for (const [x, z] of [[15, -37], [19, -37]]) this.spawn({ team: 'axis', role: 'rifle', x, z, yaw: Math.PI / 2, anchor: { x: 17, z: -40, r: 12 } });
    const ws = this.windowSpots(w => w.x > 34 && w.x < 46 && w.z < 0 && w.nz > 0).slice(0, 2);
    for (const w of ws) this.spawn({ team: 'axis', role: 'rifle', x: w.x - w.nx * 0.3, z: w.z - w.nz * 0.3, yaw: Math.atan2(w.nz, w.nx), anchor: { x: w.x, z: w.z, r: 6 } });
  }
  spawnCP() {
    const A = { x: 28.5, z: 9.5, r: 7 };
    for (const [x, z, role] of [[25.5, 8, 'smg'], [31.5, 11.5, 'rifle'], [30, 7.2, 'rifle']]) this.spawn({ team: 'axis', role, x, z, yaw: -Math.PI / 2, anchor: A });
  }
  startCounter() {
    this.setObjective('Resiste el contraataque', 'Los alemanes vuelven desde el noreste. Defiende la plaza.', { x: 20, z: -12 });
    this.radio('Sgto. Kowalski', '¡Vienen del noreste! ¡Todos a cubierto alrededor de la plaza!');
    this.waves = [5, 6, 7]; this.waveI = 0; this.waveT = 4;
  }
  spawnWave(n) {
    const src = [[96, -58], [112, -44], [80, -66], [118, -30]];
    for (let i = 0; i < n; i++) {
      const [sx, sz] = src[(i + this.waveI) % src.length];
      const b = this.spawn({ team: 'axis', role: Math.random() < 0.35 ? 'smg' : 'rifle', x: sx + (Math.random() - 0.5) * 6, z: sz + (Math.random() - 0.5) * 6, anchor: { x: 22, z: -14, r: 34 } });
      b.wv = true; b.state = 'combat'; b.last = this.p.pos.clone(); b.lastSeenT = this.time - 10; b.aware = 0.8; b.target = this.player;
    }
  }
  spawnEast() {
    const A = { x: 100, z: -8, r: 22 };
    for (const [x, z, role] of [[100, -18, 'rifle'], [104, -21, 'smg'], [93, 1.5, 'rifle'], [108, 2, 'rifle'], [96, -16, 'rifle']]) this.spawn({ team: 'axis', role, x, z, yaw: Math.PI, anchor: A });
  }
  plantCharge() {
    this.phase = 3; const f = this.level.flak; this.chargeT = 8;
    this.radio('Tú', '¡Carga colocada! ¡Atrás!'); this.setObjective('Aléjate del cañón', 'La carga explotará en 8 segundos.', f);
  }
  setObjective(title, text, target) { if (Input.touch) text = text.replace(' [F]', ''); // en móvil hay un botón
    this.objective = { title, text, target }; this.hud.objective(this.objective); this.audio.click(0, 0.15, 700); }
  radio(who, text, enemy) { this.hud.radio(who, text, enemy); }
  alertNear(p, team, r, threatPos) { for (const b of this.bots) if (b.alive && b.team === team && b.state !== 'combat' && b.pos.distanceTo(p) < r) b.hear(p, r, threatPos); }
  noise(p, r) { for (const b of this.bots) if (b.alive && b.team === 'axis' && b.state === 'idle' && b.pos.distanceTo(p) < r) { b.suspect(p); b.aware = Math.max(b.aware, 0.5); } }
  grenadeOk(team) { if (this.time < this.grenadeTeamT[team]) return false; this.grenadeTeamT[team] = this.time + 7; return true; }
  // ---------------- combate ----------------
  playerFire(p, d) {
    const e = p.eyePos(_v.clone()), f = p.forward(_v2.clone());
    // ayuda táctil: una bala que iba a pasar rozando se corrige un poco hacia el cuerpo
    const as = p.aid ? p.assistT : null; if (as && as.b.alive && as.ang < as.size * (1 + 0.8 * p.aid)) f.lerp(as.b.aimPoint(new THREE.Vector3()).setY(e.y + Math.tan(p.pitch + as.dv) * as.dist).sub(e).normalize(), Math.min(0.7, 0.45 * p.aid)).normalize();
    const s = p.spread(), dir = f.clone();
    // dispersión en cono
    const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * s; const up = new THREE.Vector3(0, 1, 0), right = new THREE.Vector3().crossVectors(f, up).normalize(), u2 = new THREE.Vector3().crossVectors(right, f);
    dir.addScaledVector(right, Math.cos(a) * r).addScaledVector(u2, Math.sin(a) * r).normalize();
    this.lastShotT = this.time;
    // fogonazo en la boca del arma (en el mundo, aproximado)
    const mz = e.clone().addScaledVector(f, 0.9).addScaledVector(right, p.ads ? 0 : 0.12).addScaledVector(u2, p.ads ? -0.04 : -0.1);
    this.fx.muzzle(mz, f, false); this.audio.shot(d.sound, 0, 0, 0, true);
    this.fireBullet(this.player, e, dir, d, { tracer: false, fromPlayer: true, tracerFrom: mz });
    this.shake = Math.min(1, this.shake + 0.08);
  }
  // culatazo: el enemigo más centrado a menos de 2,2 m y sin pared en medio
  melee(p) {
    const e = p.eyePos(_v.clone()); let best = null, bs = 0;
    for (const b of this.bots) {
      if (!b.alive || b.team === 'ally' || Math.abs(b.pos.y - p.pos.y) > 1.5) continue;
      const dx = b.pos.x - p.pos.x, dz = b.pos.z - p.pos.z, d = Math.hypot(dx, dz); if (d > 2.2) continue;
      const c = d < 0.5 ? 1 : (dx * Math.cos(p.yaw) + dz * Math.sin(p.yaw)) / d; if (c < 0.5 || c - d * 0.1 <= bs) continue;
      if (this.world.los(e, b.aimPoint(_v2))) { best = b; bs = c - d * 0.1; }
    }
    if (!best) return;
    const dx = Math.cos(p.yaw), dz = Math.sin(p.yaw), killed = best.damage(130, this.player, dx, dz, 'body', 'melee');
    this.audio.thud(); this.shake = Math.min(1, this.shake + 0.35); this.hud.hit(false, killed); if (killed) this.audio.killmark();
    if (killed) this.onKill(best, this.player, 'body', 'melee');
  }
  fireBullet(shooter, o, dir, d, opts = {}) {
    const W = this.world; let far = 450, start = o.clone(), travelled = 0, wh = null;
    for (let k = 0; k < 3; k++) {
      wh = W.raycast(start, dir, far - travelled);
      if (wh && wh.mat === 'foliage') { this.fx.impact(wh.point, wh.normal, 'foliage'); travelled += wh.dist + 0.3; start.copy(o).addScaledVector(dir, travelled); continue; }
      break;
    }
    let wd = wh ? travelled + wh.dist : far;
    // impacto en soldados
    let best = null, bt = wd, zone = null;
    for (const a of this.actors) {
      if (!a.alive || a === shooter || a.team === shooter.team) continue;
      const ap = a.pos; const dx = ap.x - o.x, dz = ap.z - o.z; const along = dx * dir.x + dz * dir.z; if (along < 0 || along > bt + 1) continue;
      const lat = Math.abs(dx * dir.z - dz * dir.x) / Math.hypot(dir.x, dir.z); if (lat > 0.9) continue;
      if (a.isPlayer) {
        const ey = a.eye(_v3); let t = raySphere(o, dir, ey, 0.16); let z = 'head';
        const t2 = rayCapsule(o, dir, _v.set(ap.x, ap.y + 0.3, ap.z), _v2.set(ap.x, ey.y - 0.3, ap.z), 0.27); if (t2 > 0 && (t < 0 || t2 < t)) { t = t2; z = 'body'; }
        if (t > 0 && t < bt) { bt = t; best = a; zone = z; }
        // bala que pasa cerca: chasquido y supresión
        if (!best) { const c = ey.clone().sub(o); const tt = c.dot(dir); if (tt > 0 && tt < bt) { const miss = c.addScaledVector(dir, -tt).length(); if (miss < 1.8) { const side = Math.sign((dir.x * Math.sin(this.p.yaw) - dir.z * Math.cos(this.p.yaw))); this.audio.crack(-side * 0.7); this.p.suppress = Math.min(1, this.p.suppress + 0.25); this.shake = Math.min(1, this.shake + 0.05); } } }
        continue;
      }
      const m = a.model;
      const tests = [['head', m.headPos(_v3), 0.14], ['body', m.chestPos(_v.clone()), 0.25], ['body', m.pelvisPos(_v2.clone()), 0.22]];
      for (const [z, c, r] of tests) { const t = raySphere(o, dir, c, r); if (t > 0 && t < bt) { bt = t; best = a; zone = z; } }
      const pel = m.pelvisPos(_v.clone());
      for (const side of [0, 1]) { const kn = m.kneePos(_v2.clone(), side); const ft = kn.clone(); ft.y = a.pos.y + 0.05; let t = rayCapsule(o, dir, pel, kn, 0.11); if (t < 0) t = rayCapsule(o, dir, kn, ft, 0.1); if (t > 0 && t < bt) { bt = t; best = a; zone = 'legs'; } }
    }
    const end = o.clone().addScaledVector(dir, best ? bt : wd);
    if (opts.tracer || (shooter.isPlayer && Math.random() < 0)) this.fx.tracer(opts.tracerFrom || o, end, 500);
    else if (!shooter.isPlayer && Math.random() < 0.25) this.fx.tracer(o, end, 700);
    if (best) {
      const mult = zone === 'head' ? 2.6 : zone === 'legs' ? 0.6 : 1;
      let dmg = d.dmg * mult * Math.max(0.55, 1 - bt * d.falloff);
      if (best.isPlayer) {
        // la IA hace un daño fijo por arma (más jugable)
        const base = shooter.role === 'sniper' ? 70 : d.mode === 'auto' ? (shooter.role === 'mg' ? 17 : 13) : 34;
        this.p.lastHit = shooter; this.p.lastZone = zone; this.p.lastHow = 'gun';
        this.p.damage(base * (zone === 'head' ? 1.4 : 1), shooter.pos);
        return;
      }
      const n = dir.clone().negate();
      this.fx.impact(end, n, 'flesh'); this.audio.impact('flesh', end.x, end.y, end.z);
      const killed = best.damage(dmg, shooter, dir.x, dir.z, zone);
      if (shooter.isPlayer) { this.p.stats.hits++; this.hud.hit(zone === 'head', killed); this.audio.hitmark(zone === 'head'); if (killed) this.audio.killmark(); }
      if (killed) this.onKill(best, shooter, zone);
      // sangre en el suelo detrás
      if (Math.random() < 0.6) { const g = this.world.raycast(end, _v.set(dir.x * 0.6, -1, dir.z * 0.6).normalize(), 3); if (g) this.fx.blood(g.point); }
    } else if (wh) {
      this.fx.impact(wh.point, wh.normal, wh.mat); this.audio.impact(wh.mat, wh.point.x, wh.point.y, wh.point.z);
      // las balas que pasan cerca de un enemigo lo suprimen
      for (const b of this.bots) if (b.alive && b.team !== shooter.team && b.pos.distanceTo(wh.point) < 2.5) b.suppress = Math.min(1.5, b.suppress + 0.35);
    }
    // ruido del disparo
    // (en el campo de batalla se oye a menos distancia: si no, con tantos disparos nadie dejaría de combatir para ir a los puntos)
    for (const b of this.bots) if (b.alive && b.team !== shooter.team) b.hear(o, (shooter.isPlayer ? 90 : 60) * (this.cq ? 0.45 : 1), shooter.pos);
    if (!shooter.isPlayer) { this.fx.muzzle(o, dir, d.sound === 'mg42'); this.audio.shot(d.sound, o.x, o.y, o.z, false); }
  }
  onKill(b, by, zone, how) {
    if (by.isPlayer) { this.p.stats.kills++; if (zone === 'head') this.p.stats.heads++; }
    if (b.team === 'ally' && b.name) this.radio(null, b.name + ' ha caído.', true);
    if (this.bf) this.bf.onKill(b, by, zone, how);
    else if (by.isPlayer && b.team !== 'ally') popScore(zone === 'head' ? 'Tiro a la cabeza' : how === 'melee' ? 'Culatazo' : how === 'grenade' ? 'Granada' : 'Baja', zone === 'head' ? 125 : 100);
    // deja su arma en el suelo
    const key = b.weapon === 'mg42' ? null : b.weapon;
    if (key) this.dropWeapon(key, b.pos.x + Math.cos(b.yaw) * 0.6, b.pos.z + Math.sin(b.yaw) * 0.6, Math.floor(WEAPONS[key].mag * (2 + Math.random() * 1.5)), 1.15);
    this.hud.kill(by.isPlayer, zone === 'head', b.team);
  }
  dropMatGet() { return this.dropMat || (this.dropMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.3 })); }
  // compila de antemano los sombreadores de lo que aparece a mitad de partida (fogonazos, trazadoras, granadas,
  // armas caídas): sin esto, la primera vez que salen se compilan en ese fotograma y el juego da un tirón
  warmShaders() {
    const r = this.app.engine.renderer, cam = this.app.engine.camera, grp = new THREE.Group(), fx = this.app.fx, G = grenRes(), box = new THREE.BoxGeometry(0.01, 0.01, 0.01);
    const geoC = new THREE.BufferGeometry().copy(box); geoC.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(box.attributes.position.count * 3).fill(1), 3));
    grp.add(new THREE.Sprite(_flashMat()), new THREE.Mesh(fx.trGeo, fx.trMat), new THREE.Mesh(geoC, this.dropMatGet()));
    for (const k of Object.keys(G)) if (G[k] && G[k].isMaterial) grp.add(new THREE.Mesh(box, G[k]));
    grp.traverse(o => { o.frustumCulled = false; o.castShadow = o.isMesh; });
    // se compilan para el búfer intermedio donde se dibuja la escena (espacio de color lineal), no para la pantalla:
    // si no, son otra variante y se volvían a compilar en mitad de la partida
    const comp = this.app.engine.composer, prevRT = r.getRenderTarget();
    try { if (comp) r.setRenderTarget(comp.readBuffer); r.compile(grp, cam, this.scene); } catch (e) { }
    r.setRenderTarget(prevRT);
    box.dispose(); geoC.dispose();
  }
  // drop: altura desde la que cae (se le escapa de las manos)
  dropWeapon(key, x, z, ammo, drop = 0) {
    const gm = gunModel(key); const m = new THREE.Mesh(gm.geo, this.dropMatGet());
    m.scale.setScalar(SOLDIER_SCALE); const y = this.world.groundAt(x, z, 50);
    m.position.set(x, y + 0.05, z); m.rotation.set(0, Math.random() * 6, 0); m.rotateX(Math.PI / 2); m.castShadow = true;
    this.scene.add(m); const pk = { key, x, z, y, ammo, m }; if (drop) { pk.fall = drop; pk.vy = 0.6; pk.q = m.quaternion.clone(); pk.spin = Math.random() < 0.5 ? 1 : -1; m.position.y += drop; } this.pickups.push(pk);
    if (this.pickups.length > 24) { const o = this.pickups.shift(); this.scene.remove(o.m); }
  }
  // ---------------- granadas ----------------
  throwGrenade(who, kind, target) {
    let o, v;
    if (who === this.p) { o = this.p.eyePos(new THREE.Vector3()); const f = this.p.forward(new THREE.Vector3()); o.addScaledVector(f, 0.4); v = f.multiplyScalar(15).add(new THREE.Vector3(0, 3.5, 0)).add(this.p.vel.clone().multiplyScalar(0.5)); kind = 'mk2'; }
    else { o = who.eye(new THREE.Vector3()); const t = 1.1 + Math.random() * 0.4; const tx = target.x + (Math.random() - 0.5) * 3, tz = target.z + (Math.random() - 0.5) * 3, ty = this.world.heightAt(tx, tz); v = new THREE.Vector3((tx - o.x) / t, (ty - o.y + 0.5 * 14 * t * t) / t, (tz - o.z) / t); }
    let m;
    // geometrías y materiales compartidos (antes se creaban en cada lanzamiento y nunca se liberaban)
    const GR = grenRes();
    if (kind === 'stick') { m = new THREE.Group(); const h = new THREE.Mesh(GR.hg, GR.hm), hd = new THREE.Mesh(GR.dg, GR.dm); h.castShadow = hd.castShadow = true; m.add(h, hd); }
    else m = new THREE.Mesh(GR.sg, GR.sm);
    m.castShadow = true; m.position.copy(o); this.scene.add(m);
    this.grenades.push({ pos: o, vel: v, fuse: kind === 'stick' ? 4.2 : 3.6, m, team: who === this.p ? 'ally' : who.team, owner: who === this.p ? this.player : who, spin: new THREE.Vector3(Math.random() * 10, Math.random() * 10, 0) });
  }
  // trayectoria prevista de la granada mientras se mantiene el botón: mismos cálculos que el lanzamiento
  makeArc() {
    const N = 26, geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const o = { color: 0xffd27a, transparent: true, depthTest: false, depthWrite: false, fog: false, opacity: 0.9 };
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ ...o, size: 5 * (this.engine.scenePr || 1), sizeAttenuation: false })), ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.72, 28), new THREE.MeshBasicMaterial({ ...o, side: THREE.DoubleSide }));
    pts.visible = ring.visible = false; pts.frustumCulled = ring.frustumCulled = false; pts.renderOrder = ring.renderOrder = 6; this.scene.add(pts, ring); this.arc = { pts, ring, N };
  }
  updateArc() {
    const A = this.arc, p = this.p, on = p.grenAim > 0.12 && !p.dead && !this.ended; if (A.pts.visible !== on) A.pts.visible = A.ring.visible = on; if (!on) return;
    A.pts.material.size = 5 * (this.engine.scenePr || 1);
    const o = p.eyePos(_v), f = p.forward(_v2), a = A.pts.geometry.attributes.position; o.addScaledVector(f, 0.4); const v = _v3.copy(f).multiplyScalar(15); v.y += 3.5; v.addScaledVector(p.vel, 0.5);
    let n = 0, hit = null; const dt = 0.07, d = _v4;
    for (; n < A.N && !hit; n++) {
      a.setXYZ(n, o.x, o.y, o.z); v.y -= 14 * dt; d.copy(v).multiplyScalar(dt); const L = d.length(); d.divideScalar(L);
      const h = this.world.raycast(o, d, L); if (h && h.mat !== 'foliage') hit = h.point; else { o.addScaledVector(d, L); const gy = this.world.heightAt(o.x, o.z); if (o.y < gy) { o.y = gy; hit = o; } }
    }
    A.pts.geometry.setDrawRange(1, Math.max(0, n - 1)); a.needsUpdate = true; const e = hit || o, gy = this.world.groundAt(e.x, e.z, e.y + 0.3);
    A.ring.position.set(e.x, gy + 0.08, e.z); A.ring.rotation.x = -Math.PI / 2;
  }
  updateGrenades(dt) {
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i]; g.fuse -= dt;
      if (g.fuse <= 0) { this.scene.remove(g.m); this.grenades.splice(i, 1); this.explode(g.pos, 1, g.owner); continue; }
      g.vel.y -= 14 * dt;
      const step = g.vel.clone().multiplyScalar(dt), L = step.length();
      if (L > 1e-5) {
        const h = this.world.raycast(g.pos, step.clone().divideScalar(L), L + 0.05);
        if (h && h.mat !== 'foliage') { g.pos.copy(h.point).addScaledVector(h.normal, 0.05); const vn = h.normal.clone().multiplyScalar(g.vel.dot(h.normal)); g.vel.sub(vn.multiplyScalar(1.45)).multiplyScalar(0.55); if (g.vel.length() > 2) this.audio.click(0, 0.08, 500); }
        else g.pos.add(step);
      }
      const gy = this.world.heightAt(g.pos.x, g.pos.z); if (g.pos.y < gy + 0.04) { g.pos.y = gy + 0.04; g.vel.y = Math.abs(g.vel.y) * 0.3; g.vel.x *= 0.6; g.vel.z *= 0.6; }
      g.m.position.copy(g.pos); g.m.rotation.x += g.spin.x * dt * Math.min(1, g.vel.length() / 3); g.m.rotation.z += g.spin.y * dt * Math.min(1, g.vel.length() / 3);
      // la IA huye de las granadas
      for (const b of this.bots) if (b.alive && b.fleeT <= 0 && b.pos.distanceTo(g.pos) < 6.5 && g.fuse < (b.react ??= 2 + Math.random() * 1.4)) b.flee(g.pos);
    }
  }
  // o.how: con qué se hizo la baja; o.spare: bando al que no daña (el jugador nunca se libra)
  explode(p, big = 1, owner, o = {}) {
    this.fx.explosion(p, big); this.audio.explosion(p.x, p.y, p.z, big);
    const R = 7.5 * big;
    const c = _v.set(p.x, p.y + 0.4, p.z);
    for (const a of this.actors) {
      if (!a.alive || (o.spare === a.team && !a.isPlayer)) continue; const ap = a.aimPoint(_v2); const d = ap.distanceTo(c); if (d > R) continue;
      if (!this.world.los(c, ap)) continue;
      const dmg = 200 * big * Math.pow(1 - d / R, 1.4);
      if (a.isPlayer) { this.p.lastHit = owner && owner.isPlayer ? null : owner; this.p.lastZone = 'body'; this.p.lastHow = o.how || 'grenade'; this.p.damage(dmg * 0.7, p); }
      else { const dir = ap.clone().sub(c).normalize(); const mine = owner && owner.isPlayer && a.team !== 'ally', k = a.damage(dmg, owner || null, dir.x, dir.z, 'body', 'grenade'); if (mine) this.hud.hit(false, k); if (k) { if (mine) this.audio.killmark(); this.onKill(a, owner || {}, 'body', o.how || 'grenade'); } }
    }
    const dp = this.p.pos.distanceTo(p);
    this.shake = Math.min(1.5, this.shake + Math.max(0, 1.3 - dp / 25) * big);
    if (dp < 14) { this.audio.deafen(1 - dp / 14); this.flash = Math.max(this.flash, 0.4 * (1 - dp / 14)); }
    for (const b of this.bots) if (b.alive) { if (!owner || owner.team !== b.team) b.hear(p, 70, owner && owner.pos); if (b.pos.distanceTo(p) < 12) b.suppress = 1.5; }
  }
  // ---------------- bucle ----------------
  // acciones diferidas en tiempo de juego: se congelan en pausa y desaparecen con la partida (no como setTimeout)
  later(t, fn) { this.timers.push({ t, fn }); }
  update(dt) {
    if (this.ended) { this.updateVisuals(dt); return; }
    this.time += dt;
    if (this.timers.length) { const due = []; this.timers = this.timers.filter(x => (x.t -= dt) > 0 || (due.push(x), false)); for (const x of due) x.fn(); }
    if (!this.bf && this.p.protT > 0) this.p.protT -= dt;
    this.p.update(dt); this.tips.update(dt);
    this.squad.update(dt);
    for (const b of this.bots) b.update(dt);
    // retirar cadáveres antiguos lejanos
    if (this.bf) this.bf.update(dt);
    else for (let i = this.bots.length - 1; i >= 0; i--) { const b = this.bots[i]; if (!b.alive && b.deadT > 30 && b.pos.distanceTo(this.p.pos) > 40) { b.dispose(); this.bots.splice(i, 1); } }
    this.updateGrenades(dt);
    // interacción y recogida
    this.interactLogic(dt);
    // fases
    if (!this.p.dead) for (const t of this.triggers) if (!t.done && t.when()) { t.done = true; t.run(); this.checkpoint(); }
    if (this.phase === 3) { this.chargeT -= dt; if (this.chargeT <= 0) { const f = this.level.flak; this.explode(new THREE.Vector3(f.x, f.y + 1.5, f.z), 2.2, this.player); this.burnFlak(); this.phase = 4; } }
    if (this.phase === 7) { this.waveT -= dt; if (this.waveI < this.waves.length && this.waveT <= 0 && this.waveLeft() < 4) { this.spawnWave(this.waves[this.waveI]); this.waveI++; this.waveT = 18; if (this.waveI > 1) this.radio('Cabo Reyes', '¡Más por el noreste!'); } }
    this.updateVisuals(dt);
  }
  interactLogic(dt) {
    if (this.p.dead) return this.hud.prompt(null);
    let prompt = null; const P = this.p.pos;
    for (const it of this.interacts) {
      if (!it.ok() || Math.hypot(P.x - it.x, P.z - it.z) > it.r) { it.prog = 0; continue; }
      prompt = { label: it.label, k: 0 };
      if (Input.down('KeyF') || Input.down('Use')) { it.prog = (it.prog || 0) + dt; prompt.k = it.prog / it.hold; if (it.prog >= it.hold) { it.prog = 0; it.done(); } }
      else it.prog = 0;
    }
    if (!prompt) {
      // la munición del arma que llevas se recoge al pasar por encima
      for (const pk of this.pickups) { if (Math.hypot(P.x - pk.x, P.z - pk.z) > 1.5) continue; const s = this.p.slots.find(s => s.key === pk.key); if (!s || s.reserve >= WEAPONS[pk.key].reserve * 1.5) continue; s.reserve += pk.ammo; this.scene.remove(pk.m); this.pickups.splice(this.pickups.indexOf(pk), 1); this.audio.click(0, 0.25, 1300); this.hud.vibe(12); popScore('balas · ' + WEAPONS[pk.key].short, pk.ammo); break; }
      let best = null, bd = 2.2;
      for (const pk of this.pickups) { const d = Math.hypot(P.x - pk.x, P.z - pk.z); if (d < bd) { bd = d; best = pk; } }
      if (best) {
        const same = this.p.slots.findIndex(s => s.key === best.key);
        prompt = { label: same >= 0 ? `Coger munición (${WEAPONS[best.key].short})` : `Coger ${WEAPONS[best.key].name}`, k: 0 };
        if (Input.hit('KeyF') || Input.hit('Use')) {
          if (same >= 0) { this.p.slots[same].reserve += best.ammo; popScore('balas · ' + WEAPONS[best.key].short, best.ammo); }
          else { const old = this.p.slots[0]; const n = Math.min(WEAPONS[best.key].mag, best.ammo); this.p.slots[0] = { key: best.key, ammo: n, reserve: best.ammo - n }; this.p.letGo(); this.p.reloadT = 0; this.p.fireT = 0.45; if (old.ammo + old.reserve > 0) this.dropWeapon(old.key, P.x, P.z, old.ammo + old.reserve); this.p.cur = 0; this.vm.set(best.key); }
          this.scene.remove(best.m); this.pickups.splice(this.pickups.indexOf(best), 1); this.audio.reload('x');
        }
      }
    }
    this.hud.prompt(this.p.scoped ? null : prompt); // (con el visor puesto, el aviso taparía el blanco)
  }
  updateVisuals(dt) {
    const e = this.engine, cam = e.camera, p = this.p;
    // cámara
    const eye = p.eyePos(_v);
    const bob = Math.sin(p.walk * 2) * 0.035 * p.bobAmp * (p.ads ? 0.3 : 1), side = Math.cos(p.walk) * 0.025 * p.bobAmp * (p.ads ? 0.3 : 1);
    const cy = Math.cos(p.yaw), sy = Math.sin(p.yaw);
    this.shake = Math.max(0, this.shake - dt * 2.5);
    const sh = this.shake * this.shake * 0.08 * (this.settings.shake === false ? 0.2 : 1);
    cam.position.set(eye.x - sy * side + (Math.random() - 0.5) * sh, eye.y + bob - p.landDip + (Math.random() - 0.5) * sh, eye.z + cy * side + (Math.random() - 0.5) * sh);
    cam.rotation.order = 'YXZ';
    const strafe = (p.vel.x * -sy + p.vel.z * cy);
    this.roll = (this.roll || 0) + ((-p.lean * 0.16 - strafe * 0.006) - (this.roll || 0)) * Math.min(1, dt * 8);
    cam.rotation.set(p.pitch + (Math.random() - 0.5) * sh * 0.3, -p.yaw - Math.PI / 2, this.roll);
    // campo de visión: zoom al apuntar, apertura al esprintar
    const zoom = p.ads ? p.def.zoom : 1; this.zoomK = (this.zoomK || 1) + (zoom - (this.zoomK || 1)) * Math.min(1, dt * 12);
    this.sprK = (this.sprK || 0) + ((p.sprint ? 1 : 0) - (this.sprK || 0)) * Math.min(1, dt * 6);
    const base = this.settings.fov || 72; cam.fov = (base + this.sprK * 5) / this.zoomK; cam.updateProjectionMatrix();
    e.vmCam.fov = 52 / Math.sqrt(this.zoomK); e.vmCam.updateProjectionMatrix();
    for (const k of this.pickups) if (k.fall > 0) { k.vy -= 9.8 * dt; k.fall += k.vy * dt; if (k.fall <= 0) { k.fall = 0; } k.m.quaternion.copy(k.q).multiply(_qd.setFromAxisAngle(_yd, k.fall * k.spin)); k.m.position.y = k.y + 0.05 + k.fall; }
    for (const b of this.bots) b.model.lod(Math.hypot(b.pos.x - eye.x, b.pos.z - eye.z));
    // escucha
    this.audio.listener.x = eye.x; this.audio.listener.y = eye.y; this.audio.listener.z = eye.z; this.audio.listener.yaw = p.yaw;
    // ¿le da el sol al arma?
    this.sunT -= dt; if (this.sunT <= 0) { this.sunT = 0.25; this.sunVis = !this.world.raycast(eye, e.sunDir, 200); this.eyeAmb = this.level.ambient(eye.x, eye.y, eye.z); }
    this.vm.light(dt, this.eyeAmb);
    this.updateArc(); cam.updateMatrixWorld();
    const sdc = (this._sdc || (this._sdc = new THREE.Vector3())).copy(e.sunDir).transformDirection(cam.matrixWorldInverse);
    this.vm.update(dt, { ads: p.ads, sprint: p.sprint && p.bobAmp > 0.3, dYaw: Input.mdx * 0.002, dPitch: -Input.mdy * 0.002, bobPh: p.walk, bobAmp: p.bobAmp, t: this.time, sunDirCam: sdc, sunVis: this.sunVis, adsSpeed: p.def.mode === 'bolt' ? 9 : 12 });
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 0.6);
    this.flash = Math.max(0, this.flash - dt * 1.2);
    this.hud.update(this, dt);
  }
  playerDied() { if (this.bf) return this.bf.playerDied(); const by = this.p.lastHit; this.killer = by && by.pos ? { role: by.role, how: this.p.lastHow, d: Math.round(by.pos.distanceTo(this.p.pos)) } : null; this.radio(null, 'Has caído.', true); this.later(2.2, () => this.finish(false)); this.vm.root.visible = false; }
  finish(win) {
    if (this.ended || this.disposed) return; this.ended = true;
    const s = this.p.stats;
    if (win && !this.bf) Campaign.clear(); this.app.endMission({ killer: this.killer, mode: this.mode, cq: this.cq && this.cq.result(), sv: this.sv && this.sv.result(), win, time: this.time, kills: s.kills, heads: s.heads, acc: s.shots ? Math.round(s.hits / s.shots * 100) : 0, allies: this.bots.filter(b => b.team === 'ally' && b.alive).length, diff: this.diff.name });
  }
  dispose() {
    this.disposed = true; this.timers.length = 0; this.tips.dispose();
    for (const o of [this.arc.pts, this.arc.ring]) { this.scene.remove(o); o.geometry.dispose(); o.material.dispose(); }
    for (const b of this.bots) b.dispose(); for (const g of this.grenades) this.scene.remove(g.m); for (const p of this.pickups) this.scene.remove(p.m);
    if (this.docsMesh) this.scene.remove(this.docsMesh);
    if (this.bf) this.bf.dispose();
    this.vm.root.visible = true;
  }
}
let _gren = null;
const grenRes = () => _gren || (_gren = { hg: new THREE.CylinderGeometry(0.03, 0.03, 0.28, 8).translate(0, -0.1, 0), hm: new THREE.MeshStandardMaterial({ color: 0x6a4a2a, roughness: 0.8 }), dg: new THREE.CylinderGeometry(0.035, 0.035, 0.1, 10).translate(0, 0.08, 0), dm: new THREE.MeshStandardMaterial({ color: 0x4a5040, roughness: 0.5, metalness: 0.5 }), sg: new THREE.SphereGeometry(0.04, 10, 8).scale(1, 1.3, 1), sm: new THREE.MeshStandardMaterial({ color: 0x3a4030, roughness: 0.6, metalness: 0.3 }) });
